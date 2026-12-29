import type { Database } from "bun:sqlite";

// Notifikasi lonceng pola keluarga Gezy (0.9.0, kata Pak Gun 29 Des 2026):
// tersimpan di database, dedup_key unik anti-spam (peristiwa yang sama
// tidak menotifikasi dua kali), pelaku tidak menotifikasi dirinya sendiri.
// Penerima: admin (pendaftar baru, bukti pembayaran, klaim bonus) dan
// peserta (lunas, sertifikat, akses LMS, status klaim/bukti).

export interface NotificationRow {
  id: number;
  recipient_kind: "admin" | "user";
  recipient_user_id: number | null;
  kind: string;
  title: string;
  body: string;
  href: string;
  read_at: string | null;
  created_at: string;
}

interface NotifyInput {
  kind: string;
  title: string;
  body: string;
  href: string;
  dedupKey: string;
}

export function notifyAdmin(db: Database, input: NotifyInput): void {
  db.query(
    `INSERT OR IGNORE INTO notifications
       (recipient_kind, recipient_user_id, kind, title, body, href, dedup_key, created_at)
     VALUES ('admin', NULL, ?, ?, ?, ?, ?, ?)`,
  ).run(input.kind, input.title, input.body, input.href, input.dedupKey, new Date().toISOString());
}

export function notifyUser(
  db: Database,
  userId: number,
  input: NotifyInput,
  actorUserId?: number | null,
): void {
  if (actorUserId != null && actorUserId === userId) return;
  db.query(
    `INSERT OR IGNORE INTO notifications
       (recipient_kind, recipient_user_id, kind, title, body, href, dedup_key, created_at)
     VALUES ('user', ?, ?, ?, ?, ?, ?, ?)`,
  ).run(userId, input.kind, input.title, input.body, input.href, input.dedupKey, new Date().toISOString());
}

export type Recipient = { kind: "admin" } | { kind: "user"; userId: number };

function recipientWhere(recipient: Recipient): { sql: string; params: number[] } {
  return recipient.kind === "admin"
    ? { sql: "recipient_kind = 'admin'", params: [] }
    : { sql: "recipient_kind = 'user' AND recipient_user_id = ?", params: [recipient.userId] };
}

export function listNotifications(db: Database, recipient: Recipient, limit = 30): NotificationRow[] {
  const where = recipientWhere(recipient);
  return db
    .query(`SELECT * FROM notifications WHERE ${where.sql} ORDER BY id DESC LIMIT ?`)
    .all(...where.params, limit) as NotificationRow[];
}

export function unreadCount(db: Database, recipient: Recipient): number {
  const where = recipientWhere(recipient);
  const row = db
    .query(`SELECT COUNT(*) AS n FROM notifications WHERE ${where.sql} AND read_at IS NULL`)
    .get(...where.params) as { n: number };
  return row.n;
}

export function markNotificationRead(db: Database, recipient: Recipient, id: number): boolean {
  const where = recipientWhere(recipient);
  const result = db
    .query(`UPDATE notifications SET read_at = ? WHERE id = ? AND ${where.sql} AND read_at IS NULL`)
    .run(new Date().toISOString(), id, ...where.params);
  return result.changes > 0;
}

export function markAllNotificationsRead(db: Database, recipient: Recipient): number {
  const where = recipientWhere(recipient);
  const result = db
    .query(`UPDATE notifications SET read_at = ? WHERE ${where.sql} AND read_at IS NULL`)
    .run(new Date().toISOString(), ...where.params);
  return result.changes;
}
