import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { normalizeContent, seedContent, type SiteContent } from "./content";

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
  seedIfEmpty(db);
  return db;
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
