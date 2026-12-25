import type { Database } from "bun:sqlite";
import { randomBytes } from "node:crypto";
import type { ReferralSettings } from "./content";
import { enrollmentFinalPrice, getEnrollmentById, getUserById, type User } from "./users";

/* ---------- Kode referral ---------- */

// Tanpa huruf/angka yang mudah tertukar (I, O, 0, 1).
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateReferralCode(): string {
  const bytes = randomBytes(6);
  let suffix = "";
  for (const byte of bytes) suffix += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  return `GA-${suffix}`;
}

/** Normalisasi kode yang diketik peserta; menerima juga 6 karakter tanpa awalan GA-. */
export function normalizeReferralCode(input: string): string {
  const cleaned = input.trim().toUpperCase().replace(/\s+/g, "");
  if (/^[A-Z2-9]{6}$/.test(cleaned)) return `GA-${cleaned}`;
  return cleaned;
}

export function isReferralCodeFormat(code: string): boolean {
  return /^GA-[A-HJ-NP-Z2-9]{6}$/.test(code);
}

export function getUserByReferralCode(db: Database, rawCode: string): User | null {
  const code = normalizeReferralCode(rawCode);
  if (!isReferralCodeFormat(code)) return null;
  return db.query("SELECT * FROM users WHERE referral_code = ?").get(code) as User | null;
}

/** Pastikan peserta punya kode referral (peserta lama di-backfill saat migrasi). */
export function ensureReferralCode(db: Database, user: User): string {
  if (user.referral_code) return user.referral_code;
  for (let attempt = 0; attempt < 20; attempt++) {
    const code = generateReferralCode();
    try {
      db.query("UPDATE users SET referral_code = ? WHERE id = ?").run(code, user.id);
      user.referral_code = code;
      return code;
    } catch {
      // Kode bentrok dengan peserta lain; coba kode acak berikutnya.
    }
  }
  throw new Error("Kode referral gagal dibuat. Silakan coba lagi.");
}

export function recordReferralClick(db: Database, referrerUserId: number): void {
  // Hanya mencatat siapa yang tautannya dibuka dan kapan; tanpa IP/user-agent pengunjung.
  db.query("INSERT INTO referral_clicks (referrer_user_id, clicked_at) VALUES (?, ?)").run(
    referrerUserId,
    new Date().toISOString(),
  );
}

/* ---------- Saldo & riwayat poin ---------- */

export type PointKind = "reward" | "redeem" | "refund" | "cancel" | "adjust";

export interface PointTransaction {
  id: number;
  user_id: number;
  kind: PointKind;
  amount: number;
  enrollment_id: number | null;
  reward_id: number | null;
  note: string;
  created_at: string;
}

export interface ReferralReward {
  id: number;
  referrer_user_id: number;
  referred_user_id: number | null;
  enrollment_id: number | null;
  amount: number;
  percent: number;
  status: "active" | "cancelled";
  created_at: string;
  cancelled_at: string | null;
  cancel_note: string;
}

export function pointBalance(db: Database, userId: number): number {
  const row = db
    .query("SELECT COALESCE(SUM(amount), 0) AS n FROM point_transactions WHERE user_id = ?")
    .get(userId) as { n: number };
  return row.n;
}

function addTransaction(
  db: Database,
  input: {
    userId: number;
    kind: PointKind;
    amount: number;
    enrollmentId?: number | null;
    rewardId?: number | null;
    note: string;
  },
): void {
  db.query(
    `INSERT INTO point_transactions (user_id, kind, amount, enrollment_id, reward_id, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.userId,
    input.kind,
    input.amount,
    input.enrollmentId ?? null,
    input.rewardId ?? null,
    input.note,
    new Date().toISOString(),
  );
}

export interface ReferralStats {
  code: string;
  clicks: number;
  referees: number;
  paidEnrollments: number;
  balance: number;
  totalEarned: number;
  history: PointTransaction[];
}

export function referralStats(db: Database, user: User): ReferralStats {
  const code = ensureReferralCode(db, user);
  const one = (sql: string, ...params: (string | number)[]) =>
    (db.query(sql).get(...params) as { n: number }).n;
  return {
    code,
    clicks: one("SELECT COUNT(*) AS n FROM referral_clicks WHERE referrer_user_id = ?", user.id),
    referees: one("SELECT COUNT(*) AS n FROM users WHERE referred_by = ?", user.id),
    paidEnrollments: one(
      `SELECT COUNT(*) AS n FROM enrollments e JOIN users u ON u.id = e.user_id
       WHERE u.referred_by = ? AND e.payment_status = 'paid' AND e.status != 'cancelled'`,
      user.id,
    ),
    balance: pointBalance(db, user.id),
    totalEarned: one(
      "SELECT COALESCE(SUM(amount), 0) AS n FROM referral_rewards WHERE referrer_user_id = ? AND status = 'active'",
      user.id,
    ),
    history: db
      .query("SELECT * FROM point_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 50")
      .all(user.id) as PointTransaction[],
  };
}

/* ---------- Reward poin saat teman lunas ---------- */

/**
 * Samakan reward dengan status pembayaran enrollment:
 * lunas -> poin 10% (sesuai pengaturan) masuk ke perekrut, sekali saja per enrollment;
 * belum lunas/dibatalkan -> reward aktif ditarik sejauh belum ditukar.
 * Aman dipanggil berulang (idempoten).
 */
export function syncReferralReward(
  db: Database,
  enrollmentId: number,
  settings: ReferralSettings,
): void {
  const enrollment = getEnrollmentById(db, enrollmentId);
  if (!enrollment) return;
  const active = db
    .query("SELECT * FROM referral_rewards WHERE enrollment_id = ? AND status = 'active'")
    .get(enrollmentId) as ReferralReward | null;

  const finalPrice = enrollmentFinalPrice(enrollment);
  const isPaid = enrollment.payment_status === "paid" && enrollment.status !== "cancelled";
  if (!isPaid || finalPrice === null || finalPrice <= 0) {
    if (active) cancelRewardRow(db, active, "Pembayaran teman belum lunas lagi, poin ditarik.");
    return;
  }
  if (active) return; // Sudah pernah diberi poin untuk enrollment ini.

  const referred = getUserById(db, enrollment.user_id);
  const referrerId = referred?.referred_by ?? null;
  if (!referred || !referrerId || referrerId === referred.id) return;
  if (!getUserById(db, referrerId)) return;

  const amount = Math.floor((finalPrice * settings.percent) / 100);
  if (amount <= 0) return;
  const result = db
    .query(
      `INSERT INTO referral_rewards
         (referrer_user_id, referred_user_id, enrollment_id, amount, percent, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?)`,
    )
    .run(referrerId, referred.id, enrollment.id, amount, settings.percent, new Date().toISOString());
  addTransaction(db, {
    userId: referrerId,
    kind: "reward",
    amount,
    enrollmentId: enrollment.id,
    rewardId: Number(result.lastInsertRowid),
    note: `Poin ${settings.percent}% dari teman yang lunas program ${enrollment.program_name}.`,
  });
}

function cancelRewardRow(db: Database, reward: ReferralReward, note: string): void {
  if (reward.status !== "active") return;
  // Tarik sejauh saldo yang belum ditukar; saldo tidak dibuat negatif.
  const deduction = Math.max(0, Math.min(pointBalance(db, reward.referrer_user_id), reward.amount));
  db.query(
    "UPDATE referral_rewards SET status = 'cancelled', cancelled_at = ?, cancel_note = ? WHERE id = ?",
  ).run(new Date().toISOString(), note, reward.id);
  if (deduction > 0) {
    addTransaction(db, {
      userId: reward.referrer_user_id,
      kind: "cancel",
      amount: -deduction,
      enrollmentId: reward.enrollment_id,
      rewardId: reward.id,
      note,
    });
  }
}

/** Admin membatalkan satu reward. Mengembalikan true bila ada yang dibatalkan. */
export function cancelReferralReward(db: Database, rewardId: number, note: string): boolean {
  const reward = db.query("SELECT * FROM referral_rewards WHERE id = ?").get(rewardId) as
    | ReferralReward
    | null;
  if (!reward || reward.status !== "active") return false;
  cancelRewardRow(db, reward, note || "Reward dibatalkan admin.");
  return true;
}

/** Sebelum akun peserta dihapus: batalkan reward yang ia hasilkan untuk perekrutnya. */
export function prepareDeleteUserReferral(db: Database, userId: number): void {
  const rewards = db
    .query("SELECT * FROM referral_rewards WHERE referred_user_id = ? AND status = 'active'")
    .all(userId) as ReferralReward[];
  for (const reward of rewards) {
    cancelRewardRow(db, reward, "Akun teman yang diajak dihapus admin, poin ditarik.");
  }
  db.query("UPDATE users SET referred_by = NULL WHERE referred_by = ?").run(userId);
}

/* ---------- Penukaran poin ---------- */

/**
 * Hitung poin yang boleh dipakai. Melempar Error berbahasa Indonesia bila tidak sah.
 * priceAfterCoupon null = program konsultasi (tidak bisa dipotong poin).
 */
export function computePointsUse(
  balance: number,
  priceAfterCoupon: number | null,
  requested: number,
  settings: ReferralSettings,
): number {
  if (!Number.isFinite(requested) || requested <= 0) return 0;
  const points = Math.floor(requested);
  if (priceAfterCoupon === null) {
    throw new Error("Poin tidak bisa dipakai untuk program konsultasi. Kosongkan kolom poin.");
  }
  if (balance < settings.minRedeem) {
    throw new Error(
      `Saldo poin Anda belum mencapai minimal penukaran. Kumpulkan dulu dari mengajak rekan.`,
    );
  }
  if (points < settings.minRedeem) {
    throw new Error("Poin yang dipakai belum mencapai minimal penukaran.");
  }
  if (points > balance) {
    throw new Error("Poin yang dipakai melebihi saldo poin Anda.");
  }
  const maxUse = Math.floor((priceAfterCoupon * settings.maxDiscountPercent) / 100);
  if (points > maxUse) {
    throw new Error(
      `Poin maksimal yang bisa dipakai untuk program ini sudah terlampaui (maksimal ${settings.maxDiscountPercent}% harga). Kurangi jumlah poinnya.`,
    );
  }
  return points;
}

export function recordPointsRedeem(
  db: Database,
  userId: number,
  enrollmentId: number,
  points: number,
  programName: string,
): void {
  if (points <= 0) return;
  addTransaction(db, {
    userId,
    kind: "redeem",
    amount: -points,
    enrollmentId,
    note: `Poin dipakai sebagai potongan program ${programName}.`,
  });
}

/** Kembalikan poin bila enrollment belum lunas dihapus admin. Sekali saja. */
export function refundPointsForEnrollment(db: Database, enrollmentId: number): void {
  const enrollment = getEnrollmentById(db, enrollmentId);
  if (!enrollment || enrollment.points_used <= 0) return;
  const already = db
    .query(
      "SELECT id FROM point_transactions WHERE enrollment_id = ? AND kind = 'refund'",
    )
    .get(enrollmentId);
  if (already) return;
  addTransaction(db, {
    userId: enrollment.user_id,
    kind: "refund",
    amount: enrollment.points_used,
    enrollmentId,
    note: `Poin dikembalikan karena pendaftaran program ${enrollment.program_name} dihapus sebelum lunas.`,
  });
}

/** Hapus satu enrollment peserta (admin), dengan urusan poin/reward dibereskan. */
export function deleteEnrollment(db: Database, enrollmentId: number): boolean {
  const enrollment = getEnrollmentById(db, enrollmentId);
  if (!enrollment) return false;
  const tx = db.transaction(() => {
    const active = db
      .query("SELECT * FROM referral_rewards WHERE enrollment_id = ? AND status = 'active'")
      .get(enrollmentId) as ReferralReward | null;
    if (active) cancelRewardRow(db, active, "Pendaftaran teman dihapus admin, poin ditarik.");
    if (enrollment.payment_status !== "paid") refundPointsForEnrollment(db, enrollmentId);
    db.query("DELETE FROM payment_proofs WHERE enrollment_id = ?").run(enrollmentId);
    db.query("DELETE FROM bonus_claims WHERE enrollment_id = ?").run(enrollmentId);
    db.query("DELETE FROM certificates WHERE enrollment_id = ?").run(enrollmentId);
    db.query("DELETE FROM enrollments WHERE id = ?").run(enrollmentId);
  });
  tx();
  return true;
}

/** Penyesuaian poin manual oleh admin, terekam di riwayat. */
export function adjustPoints(db: Database, userId: number, amount: number, note: string): void {
  if (!Number.isFinite(amount) || amount === 0) {
    throw new Error("Jumlah penyesuaian poin tidak boleh nol.");
  }
  const signed = Math.floor(amount);
  if (pointBalance(db, userId) + signed < 0) {
    throw new Error("Penyesuaian membuat saldo poin peserta negatif. Kurangi jumlahnya.");
  }
  addTransaction(db, {
    userId,
    kind: "adjust",
    amount: signed,
    note: note || "Penyesuaian poin oleh admin.",
  });
}

/* ---------- Laporan admin ---------- */

export interface TopReferrer {
  user_id: number;
  nama: string;
  wa_normalized: string;
  referral_code: string | null;
  clicks: number;
  referees: number;
  paid_enrollments: number;
  balance: number;
  total_earned: number;
}

export function topReferrers(db: Database, limit = 20): TopReferrer[] {
  return db
    .query(
      `SELECT u.id AS user_id, u.nama, u.wa_normalized, u.referral_code,
              (SELECT COUNT(*) FROM referral_clicks c WHERE c.referrer_user_id = u.id) AS clicks,
              (SELECT COUNT(*) FROM users r WHERE r.referred_by = u.id) AS referees,
              (SELECT COUNT(*) FROM enrollments e JOIN users r ON r.id = e.user_id
               WHERE r.referred_by = u.id AND e.payment_status = 'paid' AND e.status != 'cancelled') AS paid_enrollments,
              (SELECT COALESCE(SUM(amount), 0) FROM point_transactions t WHERE t.user_id = u.id) AS balance,
              (SELECT COALESCE(SUM(amount), 0) FROM referral_rewards w
               WHERE w.referrer_user_id = u.id AND w.status = 'active') AS total_earned
       FROM users u
       WHERE clicks > 0 OR referees > 0 OR balance != 0 OR total_earned > 0
       ORDER BY total_earned DESC, referees DESC, clicks DESC
       LIMIT ?`,
    )
    .all(limit) as TopReferrer[];
}

export interface RewardRow extends ReferralReward {
  referrer_nama: string;
  referred_nama: string | null;
  program_name: string | null;
}

export function recentRewards(db: Database, limit = 30): RewardRow[] {
  return db
    .query(
      `SELECT w.*, ru.nama AS referrer_nama, fu.nama AS referred_nama, e.program_name
       FROM referral_rewards w
       JOIN users ru ON ru.id = w.referrer_user_id
       LEFT JOIN users fu ON fu.id = w.referred_user_id
       LEFT JOIN enrollments e ON e.id = w.enrollment_id
       ORDER BY w.id DESC LIMIT ?`,
    )
    .all(limit) as RewardRow[];
}

export interface TransactionRow extends PointTransaction {
  user_nama: string;
}

export function recentTransactions(db: Database, limit = 30): TransactionRow[] {
  return db
    .query(
      `SELECT t.*, u.nama AS user_nama FROM point_transactions t
       JOIN users u ON u.id = t.user_id ORDER BY t.id DESC LIMIT ?`,
    )
    .all(limit) as TransactionRow[];
}

export function referralTotals(db: Database): {
  totalKlik: number;
  totalPendaftarReferral: number;
  totalPoinBeredar: number;
  totalRewardAktif: number;
} {
  const one = (sql: string) => (db.query(sql).get() as { n: number }).n;
  return {
    totalKlik: one("SELECT COUNT(*) AS n FROM referral_clicks"),
    totalPendaftarReferral: one("SELECT COUNT(*) AS n FROM users WHERE referred_by IS NOT NULL"),
    totalPoinBeredar: one("SELECT COALESCE(SUM(amount), 0) AS n FROM point_transactions"),
    totalRewardAktif: one(
      "SELECT COALESCE(SUM(amount), 0) AS n FROM referral_rewards WHERE status = 'active'",
    ),
  };
}

/* ---------- Teks promosi & tautan bagikan ---------- */

export function renderPromoText(template: string, input: { nama: string; tautan: string }): string {
  return template.replaceAll("{nama}", input.nama).replaceAll("{tautan}", input.tautan);
}

export interface ShareLinks {
  whatsapp: string;
  telegram: string;
  facebook: string;
  x: string;
}

export function shareLinks(promoText: string, url: string): ShareLinks {
  return {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(promoText)}`,
    telegram: `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(promoText)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
    x: `https://twitter.com/intent/tweet?text=${encodeURIComponent(promoText)}`,
  };
}
