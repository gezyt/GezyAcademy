import { describe, expect, test } from "bun:test";
import { backupBytes, restoreFromBytes } from "../src/backup";
import { openDb } from "../src/db";
import { createUser } from "../src/users";

describe("Backup & restore Academy", () => {
  test("backup lalu restore mengembalikan data", async () => {
    const db = openDb(":memory:");
    createUser(db, { nama: "Peserta A", waNormalized: "628111", passwordHash: "x" });
    const bytes = backupBytes(db);
    expect(new TextDecoder().decode(bytes.slice(0, 15))).toContain("SQLite format 3");
    createUser(db, { nama: "Peserta B", waNormalized: "628222", passwordHash: "x" });
    restoreFromBytes(db, bytes);
    const rows = db.query("SELECT nama FROM users ORDER BY id").all() as { nama: string }[];
    expect(rows.map((r) => r.nama)).toEqual(["Peserta A"]);
  });
  test("berkas bukan SQLite ditolak", () => {
    const db = openDb(":memory:");
    expect(() => restoreFromBytes(db, new TextEncoder().encode("bukan db"))).toThrow();
  });
});
