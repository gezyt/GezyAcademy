import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { normalizeContent, seedContent, type SiteContent } from "./content";
import { generateReferralCode } from "./referral";

export function openDb(path: string): Database {
  if (path !== ":memory:") {
    mkdirSync(dirname(path) || ".", { recursive: true });
  }
  const db = new Database(path, { create: true });
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS site_content (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      draft_json TEXT NOT NULL,
      published_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      published_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS admin_sessions (
      token_hash TEXT PRIMARY KEY,
      csrf_token TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nama TEXT NOT NULL,
      wa_normalized TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      program_slug TEXT NOT NULL,
      program_name TEXT NOT NULL,
      price INTEGER,
      status TEXT NOT NULL DEFAULT 'awaiting_payment'
        CHECK (status IN ('awaiting_payment', 'active', 'cancelled')),
      payment_status TEXT NOT NULL DEFAULT 'unpaid'
        CHECK (payment_status IN ('unpaid', 'paid')),
      created_at TEXT NOT NULL,
      paid_at TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_enrollments_user_program
      ON enrollments (user_id, program_slug) WHERE status != 'cancelled';
    CREATE TABLE IF NOT EXISTS user_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      csrf_token TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  migrateFase3(db);
  migrateFase4(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS oauth_codes (
      code_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      redirect_uri TEXT NOT NULL, code_challenge TEXT NOT NULL, nonce TEXT NOT NULL DEFAULT '',
      expires_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS lms_client_settings (
      id INTEGER PRIMARY KEY CHECK (id=1), secret_hash TEXT NOT NULL DEFAULT '',
      redirect_uri TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS oauth_tokens (
      access_hash TEXT PRIMARY KEY, refresh_hash TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL);
    -- Kode/token admin Academy untuk LMS pelatihan (0.9.7): terpisah dari
    -- tabel peserta karena admin tidak punya baris users (FK di atas).
    CREATE TABLE IF NOT EXISTS oauth_admin_codes (
      code_hash TEXT PRIMARY KEY,
      redirect_uri TEXT NOT NULL, code_challenge TEXT NOT NULL, nonce TEXT NOT NULL DEFAULT '',
      expires_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS oauth_admin_tokens (
      access_hash TEXT PRIMARY KEY, refresh_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recipient_kind TEXT NOT NULL CHECK (recipient_kind IN ('admin', 'user')),
      recipient_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
      href TEXT NOT NULL DEFAULT '/', dedup_key TEXT NOT NULL UNIQUE,
      read_at TEXT, created_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS idx_notifications_recipient
      ON notifications (recipient_kind, recipient_user_id, id);
  `);
  // Profil peserta (0.9.2): foto profil tersimpan lokal di uploads.
  addColumnIfMissing(db, "users", "photo_name", "TEXT");
  addColumnIfMissing(db, "users", "photo_updated_at", "TEXT");
  seedIfEmpty(db);
  return db;
}

/** Tambah kolom bila belum ada (migrasi aman untuk database Fase 1-2). */
function addColumnIfMissing(db: Database, table: string, column: string, definition: string): void {
  const cols = db.query(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

/** Fase 3: bukti bayar, klaim bonus, sertifikat, kupon, pengingat. */
function migrateFase3(db: Database): void {
  addColumnIfMissing(db, "users", "lms_access", "INTEGER NOT NULL DEFAULT 1");
  addColumnIfMissing(db, "enrollments", "original_price", "INTEGER");
  addColumnIfMissing(db, "enrollments", "coupon_code", "TEXT");
  addColumnIfMissing(db, "enrollments", "discount_amount", "INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing(db, "enrollments", "final_price", "INTEGER");
  addColumnIfMissing(db, "enrollments", "completed_at", "TEXT");
  addColumnIfMissing(db, "enrollments", "last_reminded_at", "TEXT");
  // Enrollment lama: harga awal = harga final = harga snapshot Fase 2.
  db.exec(
    "UPDATE enrollments SET original_price = price, final_price = price WHERE original_price IS NULL AND final_price IS NULL",
  );
  db.exec(`
    CREATE TABLE IF NOT EXISTS payment_proofs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      enrollment_id INTEGER NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
      stored_name TEXT NOT NULL UNIQUE,
      original_name TEXT NOT NULL,
      mime TEXT NOT NULL,
      size INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
      admin_note TEXT NOT NULL DEFAULT '',
      uploaded_at TEXT NOT NULL,
      reviewed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_proofs_enrollment ON payment_proofs (enrollment_id, id);
    CREATE TABLE IF NOT EXISTS bonus_claims (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      enrollment_id INTEGER NOT NULL UNIQUE REFERENCES enrollments(id) ON DELETE CASCADE,
      bonus_id TEXT NOT NULL,
      bonus_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'dipilih' CHECK (status IN ('dipilih', 'diproses', 'selesai')),
      admin_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS certificates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      enrollment_id INTEGER NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
      number TEXT NOT NULL UNIQUE,
      verify_code TEXT NOT NULL UNIQUE,
      participant_name TEXT NOT NULL,
      program_name TEXT NOT NULL,
      issued_at TEXT NOT NULL,
      revoked_at TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_certificates_active
      ON certificates (enrollment_id) WHERE revoked_at IS NULL;
    CREATE TABLE IF NOT EXISTS coupons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL CHECK (kind IN ('percent', 'nominal')),
      value INTEGER NOT NULL,
      program_slug TEXT,
      quota INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}

/** Fase 4: referral ajak teman + poin. */
function migrateFase4(db: Database): void {
  addColumnIfMissing(db, "users", "referral_code", "TEXT");
  addColumnIfMissing(db, "users", "referred_by", "INTEGER REFERENCES users(id) ON DELETE SET NULL");
  addColumnIfMissing(db, "enrollments", "points_used", "INTEGER NOT NULL DEFAULT 0");
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_referral_code
      ON users (referral_code) WHERE referral_code IS NOT NULL;
    CREATE TABLE IF NOT EXISTS referral_clicks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      referrer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      clicked_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_referral_clicks_referrer ON referral_clicks (referrer_user_id);
    CREATE TABLE IF NOT EXISTS referral_rewards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      referrer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      referred_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      enrollment_id INTEGER REFERENCES enrollments(id) ON DELETE SET NULL,
      amount INTEGER NOT NULL,
      percent INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
      created_at TEXT NOT NULL,
      cancelled_at TEXT,
      cancel_note TEXT NOT NULL DEFAULT ''
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_rewards_active_enrollment
      ON referral_rewards (enrollment_id) WHERE status = 'active' AND enrollment_id IS NOT NULL;
    CREATE TABLE IF NOT EXISTS point_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('reward', 'redeem', 'refund', 'cancel', 'adjust')),
      amount INTEGER NOT NULL,
      enrollment_id INTEGER REFERENCES enrollments(id) ON DELETE SET NULL,
      reward_id INTEGER REFERENCES referral_rewards(id) ON DELETE SET NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_point_tx_user ON point_transactions (user_id, id);
  `);
  // Backfill kode referral peserta lama.
  const missing = db
    .query("SELECT id FROM users WHERE referral_code IS NULL OR referral_code = ''")
    .all() as { id: number }[];
  for (const row of missing) {
    for (let attempt = 0; attempt < 20; attempt++) {
      try {
        db.query("UPDATE users SET referral_code = ? WHERE id = ?").run(generateReferralCode(), row.id);
        break;
      } catch {
        // Bentrok kode acak; coba lagi.
      }
    }
  }
}

/** Seed hanya jika tabel kosong. Restart tidak pernah menimpa editan admin. */
export function seedIfEmpty(db: Database): boolean {
  const row = db.query("SELECT id FROM site_content WHERE id = 1").get();
  if (row) return false;
  const now = new Date().toISOString();
  const json = JSON.stringify(seedContent());
  db.query(
    "INSERT INTO site_content (id, draft_json, published_json, updated_at, published_at) VALUES (1, ?, ?, ?, ?)",
  ).run(json, json, now, now);
  return true;
}

export interface ContentRow {
  draft: SiteContent;
  published: SiteContent;
  updatedAt: string;
  publishedAt: string;
  draftDirty: boolean;
}

export function getContent(db: Database): ContentRow {
  const row = db
    .query("SELECT draft_json, published_json, updated_at, published_at FROM site_content WHERE id = 1")
    .get() as { draft_json: string; published_json: string; updated_at: string; published_at: string };
  return {
    draft: normalizeContent(JSON.parse(row.draft_json) as SiteContent),
    published: normalizeContent(JSON.parse(row.published_json) as SiteContent),
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
    draftDirty: row.draft_json !== row.published_json,
  };
}

export function saveDraft(db: Database, content: SiteContent): void {
  db.query("UPDATE site_content SET draft_json = ?, updated_at = ? WHERE id = 1").run(
    JSON.stringify(content),
    new Date().toISOString(),
  );
}

export function publishDraft(db: Database): void {
  const now = new Date().toISOString();
  db.query(
    "UPDATE site_content SET published_json = draft_json, published_at = ?, updated_at = ? WHERE id = 1",
  ).run(now, now);
}
