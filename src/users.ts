import type { Database } from "bun:sqlite";

export interface User {
  id: number;
  nama: string;
  wa_normalized: string;
  password_hash: string;
  status: "active" | "disabled";
  lms_access: number;
  created_at: string;
  referral_code: string | null;
  referred_by: number | null;
  photo_name: string | null;
  photo_updated_at: string | null;
}

export interface Enrollment {
  id: number;
  user_id: number;
  program_slug: string;
  program_name: string;
  price: number | null;
  status: "awaiting_payment" | "active" | "cancelled";
  payment_status: "unpaid" | "paid";
  created_at: string;
  paid_at: string | null;
  original_price: number | null;
  coupon_code: string | null;
  discount_amount: number;
  final_price: number | null;
  completed_at: string | null;
  last_reminded_at: string | null;
  points_used: number;
}

export interface ParticipantRow extends Enrollment {
  user_nama: string;
  wa_normalized: string;
  user_status: "active" | "disabled";
  user_lms_access: number;
  user_created_at: string;
  referral_code: string | null;
  referred_by: number | null;
  referrer_code: string | null;
  user_photo_name: string | null;
  user_photo_updated_at: string | null;
}

/**
 * Normalisasi nomor WA Indonesia ke format 628… .
 * Menerima 08…, 628…, +628…, dengan spasi/strip/titik/kurung.
 * Mengembalikan null bila bukan nomor HP Indonesia yang masuk akal.
 */
export function normalizeWa(input: string): string | null {
  let digits = input.trim().replace(/[\s.\-()]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (!/^\d+$/.test(digits)) return null;
  if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  if (!digits.startsWith("628")) return null;
  // 628 + 7..11 digit berikutnya (nomor tampil 08… sepanjang 10..14 digit).
  if (digits.length < 10 || digits.length > 14) return null;
  return digits;
}

/** Tampilkan nomor tersimpan 628… sebagai 08… yang akrab bagi peserta. */
export function displayWa(waNormalized: string): string {
  return waNormalized.startsWith("62") ? "0" + waNormalized.slice(2) : waNormalized;
}

export function getUserByWa(db: Database, waNormalized: string): User | null {
  return db.query("SELECT * FROM users WHERE wa_normalized = ?").get(waNormalized) as User | null;
}

export function getUserById(db: Database, id: number): User | null {
  return db.query("SELECT * FROM users WHERE id = ?").get(id) as User | null;
}

export function createUser(
  db: Database,
  input: {
    nama: string;
    waNormalized: string;
    passwordHash: string;
    referralCode?: string;
    referredBy?: number | null;
  },
): User {
  const now = new Date().toISOString();
  const result = db
    .query(
      `INSERT INTO users (nama, wa_normalized, password_hash, status, created_at, referral_code, referred_by)
       VALUES (?, ?, ?, 'active', ?, ?, ?)`,
    )
    .run(
      input.nama,
      input.waNormalized,
      input.passwordHash,
      now,
      input.referralCode ?? null,
      input.referredBy ?? null,
    );
  return getUserById(db, Number(result.lastInsertRowid))!;
}

export function createEnrollment(
  db: Database,
  input: {
    userId: number;
    programSlug: string;
    programName: string;
    price: number | null;
    couponCode?: string | null;
    discountAmount?: number;
    finalPrice?: number | null;
    pointsUsed?: number;
  },
): Enrollment {
  const now = new Date().toISOString();
  const finalPrice = input.finalPrice !== undefined ? input.finalPrice : input.price;
  const result = db
    .query(
      `INSERT INTO enrollments
         (user_id, program_slug, program_name, price, original_price, coupon_code,
          discount_amount, final_price, points_used, status, payment_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'awaiting_payment', 'unpaid', ?)`,
    )
    .run(
      input.userId,
      input.programSlug,
      input.programName,
      finalPrice,
      input.price,
      input.couponCode ?? null,
      input.discountAmount ?? 0,
      finalPrice,
      input.pointsUsed ?? 0,
      now,
    );
  return db.query("SELECT * FROM enrollments WHERE id = ?").get(Number(result.lastInsertRowid)) as Enrollment;
}

export function getEnrollmentsForUser(db: Database, userId: number): Enrollment[] {
  return db
    .query("SELECT * FROM enrollments WHERE user_id = ? AND status != 'cancelled' ORDER BY created_at, id")
    .all(userId) as Enrollment[];
}

export function getActiveEnrollment(db: Database, userId: number, programSlug: string): Enrollment | null {
  return db
    .query("SELECT * FROM enrollments WHERE user_id = ? AND program_slug = ? AND status != 'cancelled'")
    .get(userId, programSlug) as Enrollment | null;
}

/** Jumlah peserta yang menempati kuota program (belum lunas pun sudah menempati kursi). */
export function countEnrollments(db: Database, programSlug: string): number {
  const row = db
    .query("SELECT COUNT(*) AS n FROM enrollments WHERE program_slug = ? AND status != 'cancelled'")
    .get(programSlug) as { n: number };
  return row.n;
}

export interface ParticipantFilter {
  q?: string;
  program?: string;
  paymentStatus?: string;
}

export function listParticipants(db: Database, filter: ParticipantFilter = {}): ParticipantRow[] {
  const where: string[] = ["e.status != 'cancelled'"];
  const params: (string | number)[] = [];
  if (filter.q) {
    const digits = filter.q.replace(/\D/g, "");
    if (digits) {
      const waNeedle = normalizeWa(filter.q) ?? digits;
      where.push("(u.nama LIKE ? OR u.wa_normalized LIKE ?)");
      params.push(`%${filter.q}%`, `%${waNeedle}%`);
    } else {
      where.push("u.nama LIKE ?");
      params.push(`%${filter.q}%`);
    }
  }
  if (filter.program) {
    where.push("e.program_slug = ?");
    params.push(filter.program);
  }
  if (filter.paymentStatus === "paid" || filter.paymentStatus === "unpaid") {
    where.push("e.payment_status = ?");
    params.push(filter.paymentStatus);
  }
  return db
    .query(
      `SELECT e.*, u.nama AS user_nama, u.wa_normalized, u.status AS user_status, u.lms_access AS user_lms_access,
              u.created_at AS user_created_at, u.referral_code, u.referred_by,
              u.photo_name AS user_photo_name, u.photo_updated_at AS user_photo_updated_at,
              ru.referral_code AS referrer_code
       FROM enrollments e JOIN users u ON u.id = e.user_id
       LEFT JOIN users ru ON ru.id = u.referred_by
       WHERE ${where.join(" AND ")}
       ORDER BY e.created_at DESC, e.id DESC`,
    )
    .all(...params) as ParticipantRow[];
}

export function setEnrollmentPaid(db: Database, enrollmentId: number, paid: boolean): void {
  if (paid) {
    db.query(
      "UPDATE enrollments SET payment_status = 'paid', status = 'active', paid_at = ? WHERE id = ?",
    ).run(new Date().toISOString(), enrollmentId);
  } else {
    db.query(
      "UPDATE enrollments SET payment_status = 'unpaid', status = 'awaiting_payment', paid_at = NULL WHERE id = ?",
    ).run(enrollmentId);
  }
}

export function setUserStatus(db: Database, userId: number, status: "active" | "disabled"): void {
  db.query("UPDATE users SET status = ? WHERE id = ?").run(status, userId);
  if (status === "disabled") {
    db.query("DELETE FROM user_sessions WHERE user_id = ?").run(userId);
  }
}

export function resetUserPassword(db: Database, userId: number, passwordHash: string): void {
  db.query("UPDATE users SET password_hash = ? WHERE id = ?").run(passwordHash, userId);
  // Semua sesi lama peserta dicabut agar password baru benar-benar berlaku.
  db.query("DELETE FROM user_sessions WHERE user_id = ?").run(userId);
}

export function deleteUser(db: Database, userId: number): void {
  // Urusan referral: peserta lain tidak lagi menunjuk ke akun ini,
  // klik/riwayat poin/reward miliknya dibersihkan (reward untuk perekrut
  // dibatalkan lebih dulu oleh prepareDeleteUserReferral di app).
  db.query("UPDATE users SET referred_by = NULL WHERE referred_by = ?").run(userId);
  db.query("DELETE FROM referral_clicks WHERE referrer_user_id = ?").run(userId);
  db.query("DELETE FROM point_transactions WHERE user_id = ?").run(userId);
  db.query("DELETE FROM referral_rewards WHERE referrer_user_id = ?").run(userId);
  db.query("UPDATE referral_rewards SET referred_user_id = NULL WHERE referred_user_id = ?").run(userId);
  db.query("DELETE FROM user_sessions WHERE user_id = ?").run(userId);
  db.query(
    "DELETE FROM payment_proofs WHERE enrollment_id IN (SELECT id FROM enrollments WHERE user_id = ?)",
  ).run(userId);
  db.query(
    "DELETE FROM bonus_claims WHERE enrollment_id IN (SELECT id FROM enrollments WHERE user_id = ?)",
  ).run(userId);
  db.query(
    "DELETE FROM certificates WHERE enrollment_id IN (SELECT id FROM enrollments WHERE user_id = ?)",
  ).run(userId);
  db.query("DELETE FROM enrollments WHERE user_id = ?").run(userId);
  db.query("DELETE FROM users WHERE id = ?").run(userId);
}

export function formatTanggal(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}

export function getEnrollmentById(db: Database, id: number): Enrollment | null {
  return db.query("SELECT * FROM enrollments WHERE id = ?").get(id) as Enrollment | null;
}

/** Harga yang benar-benar ditagih (sesudah kupon); null = konsultasi. */
export function enrollmentFinalPrice(e: Enrollment): number | null {
  return e.final_price !== undefined && e.final_price !== null ? e.final_price : e.price;
}
