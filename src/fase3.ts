import type { Database } from "bun:sqlite";
import { randomBytes } from "node:crypto";
import type { Program } from "./content";
import { enrollmentFinalPrice, type Enrollment } from "./users";

/* ---------- Bukti pembayaran ---------- */

export type ProofStatus = "pending" | "approved" | "rejected";

export interface PaymentProof {
  id: number;
  enrollment_id: number;
  stored_name: string;
  original_name: string;
  mime: string;
  size: number;
  status: ProofStatus;
  admin_note: string;
  uploaded_at: string;
  reviewed_at: string | null;
}

export const PROOF_MAX_BYTES = 5 * 1024 * 1024;

const PROOF_TYPES: { ext: string; mime: string; magic: (b: Uint8Array) => boolean }[] = [
  {
    ext: "jpg",
    mime: "image/jpeg",
    magic: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    ext: "png",
    mime: "image/png",
    magic: (b) =>
      b.length > 8 &&
      b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
      b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a,
  },
  {
    ext: "webp",
    mime: "image/webp",
    magic: (b) =>
      b.length > 12 &&
      String.fromCharCode(...b.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...b.slice(8, 12)) === "WEBP",
  },
  {
    ext: "pdf",
    mime: "application/pdf",
    magic: (b) => b.length > 5 && String.fromCharCode(...b.slice(0, 5)) === "%PDF-",
  },
];

export interface ValidatedProof {
  ext: string;
  mime: string;
  bytes: Uint8Array;
}

/** Validasi ekstensi + MIME + magic bytes. Mengembalikan pesan error atau hasil sah. */
export function validateProofFile(
  originalName: string,
  declaredMime: string,
  bytes: Uint8Array,
): ValidatedProof | { error: string } {
  if (bytes.length === 0) return { error: "Berkas bukti pembayaran kosong." };
  if (bytes.length > PROOF_MAX_BYTES) {
    return { error: "Bukti pembayaran maksimal 5 MB. Perkecil ukuran berkas lalu unggah lagi." };
  }
  const rawExt = originalName.split(".").pop()?.toLowerCase() ?? "";
  const ext = rawExt === "jpeg" ? "jpg" : rawExt;
  const type = PROOF_TYPES.find((t) => t.ext === ext);
  if (!type) {
    return { error: "Format bukti harus JPG, PNG, WebP, atau PDF." };
  }
  if (declaredMime && declaredMime !== type.mime && !(ext === "jpg" && declaredMime === "image/jpg")) {
    return { error: "Isi berkas tidak sesuai formatnya. Unggah berkas JPG, PNG, WebP, atau PDF yang asli." };
  }
  if (!type.magic(bytes)) {
    return { error: "Isi berkas tidak sesuai formatnya. Unggah berkas JPG, PNG, WebP, atau PDF yang asli." };
  }
  return { ext: type.ext, mime: type.mime, bytes };
}

export function latestProof(db: Database, enrollmentId: number): PaymentProof | null {
  return db
    .query("SELECT * FROM payment_proofs WHERE enrollment_id = ? ORDER BY id DESC LIMIT 1")
    .get(enrollmentId) as PaymentProof | null;
}

export function getProof(db: Database, proofId: number): PaymentProof | null {
  return db.query("SELECT * FROM payment_proofs WHERE id = ?").get(proofId) as PaymentProof | null;
}

export function latestProofsByEnrollment(db: Database): Map<number, PaymentProof> {
  const rows = db
    .query(
      `SELECT p.* FROM payment_proofs p
       WHERE p.id = (SELECT MAX(id) FROM payment_proofs WHERE enrollment_id = p.enrollment_id)`,
    )
    .all() as PaymentProof[];
  return new Map(rows.map((r) => [r.enrollment_id, r]));
}

/* ---------- Klaim bonus ---------- */

export type ClaimStatus = "dipilih" | "diproses" | "selesai";

export interface BonusClaim {
  id: number;
  enrollment_id: number;
  bonus_id: string;
  bonus_name: string;
  status: ClaimStatus;
  admin_note: string;
  created_at: string;
  updated_at: string;
}

export function getClaimForEnrollment(db: Database, enrollmentId: number): BonusClaim | null {
  return db
    .query("SELECT * FROM bonus_claims WHERE enrollment_id = ?")
    .get(enrollmentId) as BonusClaim | null;
}

export function claimsByEnrollment(db: Database): Map<number, BonusClaim> {
  const rows = db.query("SELECT * FROM bonus_claims").all() as BonusClaim[];
  return new Map(rows.map((r) => [r.enrollment_id, r]));
}

export interface ClaimRow extends BonusClaim {
  user_nama: string;
  wa_normalized: string;
  program_name: string;
}

export function listClaims(db: Database): ClaimRow[] {
  return db
    .query(
      `SELECT c.*, u.nama AS user_nama, u.wa_normalized, e.program_name
       FROM bonus_claims c
       JOIN enrollments e ON e.id = c.enrollment_id
       JOIN users u ON u.id = e.user_id
       ORDER BY CASE c.status WHEN 'dipilih' THEN 0 WHEN 'diproses' THEN 1 ELSE 2 END, c.created_at`,
    )
    .all() as ClaimRow[];
}

/* ---------- Sertifikat ---------- */

export interface Certificate {
  id: number;
  enrollment_id: number;
  number: string;
  verify_code: string;
  participant_name: string;
  program_name: string;
  issued_at: string;
  revoked_at: string | null;
}

export function activeCertificate(db: Database, enrollmentId: number): Certificate | null {
  return db
    .query("SELECT * FROM certificates WHERE enrollment_id = ? AND revoked_at IS NULL ORDER BY id DESC LIMIT 1")
    .get(enrollmentId) as Certificate | null;
}

export function certificatesByEnrollment(db: Database): Map<number, Certificate> {
  const rows = db
    .query("SELECT * FROM certificates WHERE revoked_at IS NULL")
    .all() as Certificate[];
  return new Map(rows.map((r) => [r.enrollment_id, r]));
}

export function getCertificateByCode(db: Database, code: string): Certificate | null {
  return db
    .query("SELECT * FROM certificates WHERE verify_code = ?")
    .get(code) as Certificate | null;
}

/** Terbitkan sertifikat baru; sertifikat aktif lama (bila ada) dicabut lebih dulu. */
export function issueCertificate(
  db: Database,
  enrollment: Enrollment,
  participantName: string,
): Certificate {
  const now = new Date();
  const issuedAt = now.toISOString();
  const verifyCode = randomBytes(18).toString("base64url");
  const tx = db.transaction(() => {
    db.query(
      "UPDATE certificates SET revoked_at = ? WHERE enrollment_id = ? AND revoked_at IS NULL",
    ).run(issuedAt, enrollment.id);
    db.query(
      "UPDATE enrollments SET completed_at = COALESCE(completed_at, ?) WHERE id = ?",
    ).run(issuedAt, enrollment.id);
    const result = db
      .query(
        `INSERT INTO certificates
           (enrollment_id, number, verify_code, participant_name, program_name, issued_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(enrollment.id, `PENDING-${verifyCode}`, verifyCode, participantName, enrollment.program_name, issuedAt);
    const id = Number(result.lastInsertRowid);
    const number = `GA-${now.getFullYear()}-${String(id).padStart(4, "0")}`;
    db.query("UPDATE certificates SET number = ? WHERE id = ?").run(number, id);
    return db.query("SELECT * FROM certificates WHERE id = ?").get(id) as Certificate;
  });
  return tx();
}

export function revokeCertificate(db: Database, enrollmentId: number): void {
  db.query(
    "UPDATE certificates SET revoked_at = ? WHERE enrollment_id = ? AND revoked_at IS NULL",
  ).run(new Date().toISOString(), enrollmentId);
}

/* ---------- Kupon promo ---------- */

export interface Coupon {
  id: number;
  code: string;
  kind: "percent" | "nominal";
  value: number;
  program_slug: string | null;
  quota: number;
  expires_at: string | null;
  active: number;
  created_at: string;
  updated_at: string;
  used: number;
}

export function listCoupons(db: Database): Coupon[] {
  return db
    .query(
      `SELECT c.*,
              (SELECT COUNT(*) FROM enrollments e
               WHERE e.coupon_code = c.code AND e.status != 'cancelled') AS used
       FROM coupons c ORDER BY c.created_at DESC, c.id DESC`,
    )
    .all() as Coupon[];
}

export function normalizeCouponCode(input: string): string {
  return input.trim().toUpperCase().replace(/\s+/g, "");
}

export interface CouponResult {
  coupon: Coupon;
  discount: number;
  finalPrice: number;
}

/**
 * Validasi kupon untuk sebuah program. Dipanggil di dalam transaksi
 * pendaftaran agar kuota tidak kebobolan pendaftaran bersamaan.
 */
export function validateCoupon(
  db: Database,
  rawCode: string,
  program: Program,
): CouponResult | { error: string } {
  const code = normalizeCouponCode(rawCode);
  if (!code) return { error: "Kode kupon kosong." };
  if (program.price === null) {
    return { error: "Kupon tidak berlaku untuk program konsultasi. Kosongkan kolom kupon." };
  }
  const coupon = db
    .query(
      `SELECT c.*,
              (SELECT COUNT(*) FROM enrollments e
               WHERE e.coupon_code = c.code AND e.status != 'cancelled') AS used
       FROM coupons c WHERE c.code = ?`,
    )
    .get(code) as Coupon | null;
  if (!coupon) return { error: `Kupon ${code} tidak ditemukan. Periksa lagi kodenya.` };
  if (!coupon.active) return { error: `Kupon ${code} sedang tidak aktif.` };
  if (coupon.expires_at) {
    // expires_at disimpan sebagai tanggal YYYY-MM-DD; berlaku sampai akhir hari itu (WIB kasar: UTC+7).
    const end = new Date(`${coupon.expires_at}T23:59:59+07:00`).getTime();
    if (Number.isFinite(end) && Date.now() > end) {
      return { error: `Kupon ${code} sudah kedaluwarsa.` };
    }
  }
  if (coupon.program_slug && coupon.program_slug !== program.slug) {
    return { error: `Kupon ${code} tidak berlaku untuk program ini.` };
  }
  if (coupon.quota > 0 && coupon.used >= coupon.quota) {
    return { error: `Kuota kupon ${code} sudah habis.` };
  }
  const discount =
    coupon.kind === "percent"
      ? Math.min(program.price, Math.floor((program.price * coupon.value) / 100))
      : Math.min(program.price, coupon.value);
  return { coupon, discount, finalPrice: Math.max(0, program.price - discount) };
}

/* ---------- Ringkasan admin ---------- */

export interface AdminSummary {
  totalPeserta: number;
  totalEnrollment: number;
  lunas: number;
  belumBayar: number;
  menungguPemeriksaan: number;
  klaimBerjalan: number;
  totalPendapatan: number;
  perProgram: {
    program_name: string;
    program_slug: string;
    total: number;
    lunas: number;
    pendapatan: number;
  }[];
}

export function adminSummary(db: Database): AdminSummary {
  const one = (sql: string) => (db.query(sql).get() as { n: number }).n;
  const enrollments = db
    .query("SELECT * FROM enrollments WHERE status != 'cancelled'")
    .all() as Enrollment[];
  const paid = enrollments.filter((e) => e.payment_status === "paid");
  const perProgramMap = new Map<string, AdminSummary["perProgram"][number]>();
  for (const e of enrollments) {
    const row =
      perProgramMap.get(e.program_slug) ??
      { program_name: e.program_name, program_slug: e.program_slug, total: 0, lunas: 0, pendapatan: 0 };
    row.total += 1;
    if (e.payment_status === "paid") {
      row.lunas += 1;
      row.pendapatan += enrollmentFinalPrice(e) ?? 0;
    }
    perProgramMap.set(e.program_slug, row);
  }
  return {
    totalPeserta: one("SELECT COUNT(*) AS n FROM users"),
    totalEnrollment: enrollments.length,
    lunas: paid.length,
    belumBayar: enrollments.filter(
      (e) => e.payment_status !== "paid" && enrollmentFinalPrice(e) !== null,
    ).length,
    menungguPemeriksaan: one(
      `SELECT COUNT(*) AS n FROM payment_proofs p
       WHERE p.status = 'pending'
         AND p.id = (SELECT MAX(id) FROM payment_proofs WHERE enrollment_id = p.enrollment_id)`,
    ),
    klaimBerjalan: one("SELECT COUNT(*) AS n FROM bonus_claims WHERE status != 'selesai'"),
    totalPendapatan: paid.reduce((sum, e) => sum + (enrollmentFinalPrice(e) ?? 0), 0),
    perProgram: [...perProgramMap.values()].sort((a, b) => b.total - a.total),
  };
}
