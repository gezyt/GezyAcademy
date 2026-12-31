// Backup & restore database Academy (0.6.0, kata Pak Gun 28 Des 2026).
// Backup: VACUUM INTO berkas sementara lalu unduh.
// Restore: validasi header SQLite + tabel inti, simpan salinan
// pra-restore, lalu salin isi tabel dari berkas unggahan dalam satu
// transaksi. Sesi admin/peserta ikut terganti isi backup.
import type { Database } from "bun:sqlite";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function backupBytes(db: Database): Uint8Array {
  const dir = mkdtempSync(join(tmpdir(), "gezy-academy-backup-"));
  const path = join(dir, "backup.db");
  try {
    db.exec(`VACUUM INTO '${path.replaceAll("'", "''")}'`);
    return readFileSync(path);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const REQUIRED_TABLES = ["users", "enrollments", "site_content"];

export function restoreFromBytes(db: Database, bytes: Uint8Array): { tables: number } {
  const header = new TextDecoder().decode(bytes.slice(0, 16));
  if (!header.startsWith("SQLite format 3")) throw new Error("Berkas bukan database SQLite Gezy Academy.");
  const dir = mkdtempSync(join(tmpdir(), "gezy-academy-restore-"));
  const path = join(dir, "restore.db");
  writeFileSync(path, bytes);
  try {
    db.exec(`ATTACH DATABASE '${path.replaceAll("'", "''")}' AS restore_src`);
    try {
      const tables = (db.query(
        "SELECT name FROM restore_src.sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
      ).all() as { name: string }[]).map((r) => r.name);
      for (const t of REQUIRED_TABLES) {
        if (!tables.includes(t)) throw new Error(`Berkas backup tidak memuat tabel ${t}; restore dibatalkan.`);
      }
      // Salinan pra-restore di samping database utama bila berkas nyata.
      const main = db.query("PRAGMA database_list").all() as { name: string; file: string }[];
      const mainFile = main.find((r) => r.name === "main")?.file;
      if (mainFile) {
        const stamp = new Date().toISOString().replaceAll(/[:.]/g, "-");
        const pre = join(mainFile, "..", `pre-restore-${stamp}.db`);
        db.exec(`VACUUM INTO '${pre.replaceAll("'", "''")}'`);
      }
      db.exec("PRAGMA foreign_keys = OFF");
      db.exec("BEGIN");
      try {
        for (const t of tables) {
          const exists = db.query(
            "SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(t);
          if (!exists) continue;
          const cols = (db.query(`PRAGMA restore_src.table_info(${t})`).all() as { name: string }[])
            .map((c) => c.name)
            .filter((c) => (db.query(`PRAGMA table_info(${t})`).all() as { name: string }[])
              .some((m) => m.name === c));
          if (!cols.length) continue;
          db.exec(`DELETE FROM ${t}`);
          db.exec(`INSERT INTO ${t} (${cols.join(",")}) SELECT ${cols.join(",")} FROM restore_src.${t}`);
        }
        // Backup lama (sebelum 0.9.7) tidak memuat kode/token admin LMS;
        // jangan biarkan token admin lama tetap hidup sesudah restore.
        if (!tables.includes("oauth_admin_tokens")
            && db.query("SELECT name FROM sqlite_master WHERE type='table' AND name='oauth_admin_tokens'").get()) {
          db.exec("DELETE FROM oauth_admin_codes");
          db.exec("DELETE FROM oauth_admin_tokens");
        }
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      } finally {
        db.exec("PRAGMA foreign_keys = ON");
      }
      return { tables: tables.length };
    } finally {
      db.exec("DETACH DATABASE restore_src");
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
