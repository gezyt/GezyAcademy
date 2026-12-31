// Penyedia login+data untuk GezyLMS pelatihan (28 Des 2026, kata Pak Gun).
// Academy jadi induk akun peserta; LMS masuk dengan akun yang sama,
// tanpa GezyID/GezyLogin. Satu klien: LMS pelatihan.
// Admin Academy (0.9.7, kata Pak Gun 31 Des 2026): sesi panel admin
// (/admin kata sandi) juga bisa masuk LMS lewat klien yang sama dengan
// klaim kontrak tetap di bawah; LMS memetakannya jadi ADMIN lokal hanya
// di mode pelatihan. Admin BUKAN peserta: tidak masuk Directory API,
// dan kode/tokennya disimpan di tabel oauth_admin_* terpisah karena
// oauth_codes/oauth_tokens ber-FK ke users (admin tidak punya baris
// users, dan membuatkan baris peserta palsu akan mengotori data).
// Pengaturan dari /admin (0.8.0, kata Pak Gun 29 Des 2026): secret di-hash
// sha256 di tabel lms_client_settings, tampil sekali saat dibuat/diganti.
// Bila DB kosong, fallback env LMS_CLIENT_SECRET + LMS_REDIRECT_URI
// (pisah koma) seperti semula. Kosong dua-duanya = mati.
import type { Database } from "bun:sqlite";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { getContent } from "./db";
import { getUserById } from "./users";

export const LMS_CLIENT_ID = "gezylms-pelatihan";

export interface LmsClientSettings { secret_hash: string; redirect_uri: string; updated_at: string }
export function getLmsSettings(db: Database): LmsClientSettings | null {
  try {
    return db.query("SELECT secret_hash,redirect_uri,updated_at FROM lms_client_settings WHERE id=1")
      .get() as LmsClientSettings | null;
  } catch { return null; }
}
export function saveLmsRedirect(db: Database, redirectUri: string): void {
  db.query(`INSERT INTO lms_client_settings (id,secret_hash,redirect_uri,updated_at) VALUES (1,'',?,?)
    ON CONFLICT(id) DO UPDATE SET redirect_uri=excluded.redirect_uri, updated_at=excluded.updated_at`)
    .run(redirectUri, new Date().toISOString());
}
/** Buat/ganti secret: simpan hash saja, kembalikan teks polos untuk ditampilkan sekali. */
export function rotateLmsSecret(db: Database, redirectUri: string): string {
  const secret = randomBytes(32).toString("base64url");
  db.query(`INSERT INTO lms_client_settings (id,secret_hash,redirect_uri,updated_at) VALUES (1,?,?,?)
    ON CONFLICT(id) DO UPDATE SET secret_hash=excluded.secret_hash,
      redirect_uri=excluded.redirect_uri, updated_at=excluded.updated_at`)
    .run(sha256(secret), redirectUri, new Date().toISOString());
  return secret;
}
export function disableLmsClient(db: Database): void {
  db.query("DELETE FROM lms_client_settings WHERE id=1").run();
}

export function oauthConfig(db?: Database) {
  const row = db ? getLmsSettings(db) : null;
  if (row?.secret_hash && row.redirect_uri) {
    return { redirects: [row.redirect_uri], enabled: true, source: "database" as const,
      verifySecret: (candidate: string) => row.secret_hash.length === 64 &&
        timingSafeEqual(Buffer.from(sha256(candidate)), Buffer.from(row.secret_hash)) };
  }
  const secret = process.env.LMS_CLIENT_SECRET ?? "";
  const redirects = (process.env.LMS_REDIRECT_URI ?? "")
    .split(",").map((s) => s.trim()).filter(Boolean);
  const enabled = secret.length >= 16 && redirects.length > 0;
  return { redirects, enabled, source: enabled ? "env" as const : "belum" as const,
    verifySecret: (candidate: string) => enabled && safeEqual(candidate, secret) };
}

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
const b64url = (b: Buffer) => b.toString("base64url");
function safeEqual(a: string, b: string) {
  return timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export function paidPrograms(db: Database, userId: number): string[] {
  const rows = db.query(
    "SELECT program_slug FROM enrollments WHERE user_id=? AND payment_status='paid' AND status!='cancelled'",
  ).all(userId) as { program_slug: string }[];
  return rows.map((r) => r.program_slug);
}

export function claimsFor(db: Database, userId: number) {
  const user = getUserById(db, userId);
  if (!user || user.status !== "active" || user.lms_access !== 1) return null;
  const programs = paidPrograms(db, user.id);
  // Peserta belum lunas ditolak (0.9.7): sebelumnya authorize peserta
  // belum lunas lolos dengan programs=[] dan hanya Directory yang
  // menyaring; kini authorize/token/userinfo menolaknya langsung.
  if (programs.length === 0) return null;
  return {
    sub: String(user.id), name: user.nama, username: user.wa_normalized,
    roles: ["student"], programs,
  };
}

/** Klaim kontrak admin Academy untuk LMS pelatihan: admin
 * sekaligus guru (0.9.9, kata Pak Gun 1 Jan 2027) supaya bisa
 * membuat kelas/materi/tugas/kuis di LMS pelatihan. */
export function adminClaims() {
  return {
    sub: "admin", name: "Admin Gezy Academy", username: "admin",
    roles: ["admin", "teacher"], programs: [] as string[],
  };
}

export function authorize(
  db: Database, request: Request, userId: number | null, isAdmin = false,
): Response {
  const cfg = oauthConfig(db);
  if (!cfg.enabled) return json({ error: "oauth_disabled" }, 404);
  const q = new URL(request.url).searchParams;
  const redirectUri = q.get("redirect_uri") ?? "";
  if (q.get("response_type") !== "code" || q.get("client_id") !== LMS_CLIENT_ID
      || !cfg.redirects.includes(redirectUri)
      || q.get("code_challenge_method") !== "S256" || !q.get("code_challenge")) {
    return json({ error: "invalid_request" }, 400);
  }
  // Sesi admin menang atas sesi peserta di browser yang sama: tombol
  // "Buka LMS" di panel admin harus selalu masuk sebagai admin, bukan
  // tertolak/tertukar akun peserta yang kebetulan ikut login.
  if (!isAdmin && !userId) {
    const next = `/oauth/authorize?${q.toString()}`;
    return new Response(null, { status: 302, headers: { location: `/masuk?next=${encodeURIComponent(next)}` } });
  }
  if (!isAdmin && !claimsFor(db, userId!)) return json({ error: "access_denied" }, 403);
  const code = b64url(randomBytes(32));
  if (isAdmin) {
    db.query("INSERT INTO oauth_admin_codes (code_hash,redirect_uri,code_challenge,nonce,expires_at) VALUES (?,?,?,?,?)")
      .run(sha256(code), redirectUri, q.get("code_challenge"), q.get("nonce") ?? "",
        new Date(Date.now() + 5 * 60_000).toISOString());
  } else {
    db.query("INSERT INTO oauth_codes (code_hash,user_id,redirect_uri,code_challenge,nonce,expires_at) VALUES (?,?,?,?,?,?)")
      .run(sha256(code), userId, redirectUri, q.get("code_challenge"), q.get("nonce") ?? "",
        new Date(Date.now() + 5 * 60_000).toISOString());
  }
  const url = new URL(redirectUri);
  url.searchParams.set("code", code);
  if (q.get("state")) url.searchParams.set("state", q.get("state")!);
  return new Response(null, { status: 302, headers: { location: url.toString() } });
}

export async function token(db: Database, request: Request): Promise<Response> {
  const cfg = oauthConfig(db);
  if (!cfg.enabled) return json({ error: "oauth_disabled" }, 404);
  const form = new URLSearchParams(await request.text());
  if (!cfg.verifySecret(form.get("client_secret") ?? "")
      || form.get("client_id") !== LMS_CLIENT_ID) return json({ error: "invalid_client" }, 401);

  if (form.get("grant_type") === "refresh_token") {
    const refreshHash = sha256(form.get("refresh_token") ?? "");
    const row = db.query("SELECT user_id,expires_at FROM oauth_tokens WHERE refresh_hash=?")
      .get(refreshHash) as { user_id: number; expires_at: string } | null;
    if (row) {
      if (new Date(row.expires_at).getTime() < Date.now()) return json({ error: "invalid_grant" }, 400);
      return issueTokens(claimsFor(db, row.user_id), "", request,
        (access, refresh, expiresAt) => db.query(
          "INSERT INTO oauth_tokens (access_hash,refresh_hash,user_id,expires_at) VALUES (?,?,?,?)",
        ).run(sha256(access), sha256(refresh), row.user_id, expiresAt));
    }
    const adminRow = db.query("SELECT expires_at FROM oauth_admin_tokens WHERE refresh_hash=?")
      .get(refreshHash) as { expires_at: string } | null;
    if (!adminRow || new Date(adminRow.expires_at).getTime() < Date.now())
      return json({ error: "invalid_grant" }, 400);
    return issueTokens(adminClaims(), "", request,
      (access, refresh, expiresAt) => db.query(
        "INSERT INTO oauth_admin_tokens (access_hash,refresh_hash,expires_at) VALUES (?,?,?)",
      ).run(sha256(access), sha256(refresh), expiresAt));
  }
  if (form.get("grant_type") !== "authorization_code") return json({ error: "unsupported_grant_type" }, 400);
  const codeHash = sha256(form.get("code") ?? "");
  const row = db.query("SELECT * FROM oauth_codes WHERE code_hash=?").get(codeHash) as
    { user_id: number; redirect_uri: string; code_challenge: string; nonce: string; expires_at: string } | null;
  const adminRow = row ? null : db.query("SELECT * FROM oauth_admin_codes WHERE code_hash=?").get(codeHash) as
    { redirect_uri: string; code_challenge: string; nonce: string; expires_at: string } | null;
  db.query("DELETE FROM oauth_codes WHERE code_hash=?").run(codeHash);
  db.query("DELETE FROM oauth_admin_codes WHERE code_hash=?").run(codeHash);
  const codeRow = row ?? adminRow;
  if (!codeRow || new Date(codeRow.expires_at).getTime() < Date.now()
      || codeRow.redirect_uri !== form.get("redirect_uri")) return json({ error: "invalid_grant" }, 400);
  const verifier = form.get("code_verifier") ?? "";
  if (b64url(createHash("sha256").update(verifier).digest()) !== codeRow.code_challenge)
    return json({ error: "invalid_grant" }, 400);
  if (adminRow) {
    return issueTokens(adminClaims(), adminRow.nonce, request,
      (access, refresh, expiresAt) => db.query(
        "INSERT INTO oauth_admin_tokens (access_hash,refresh_hash,expires_at) VALUES (?,?,?)",
      ).run(sha256(access), sha256(refresh), expiresAt));
  }
  return issueTokens(claimsFor(db, row!.user_id), row!.nonce, request,
    (access, refresh, expiresAt) => db.query(
      "INSERT INTO oauth_tokens (access_hash,refresh_hash,user_id,expires_at) VALUES (?,?,?,?)",
    ).run(sha256(access), sha256(refresh), row!.user_id, expiresAt));
}

function issueTokens(
  claims: ReturnType<typeof claimsFor> | ReturnType<typeof adminClaims>,
  nonce: string,
  request: Request,
  store: (access: string, refresh: string, expiresAt: string) => void,
): Response {
  if (!claims) return json({ error: "access_denied" }, 403);
  const access = b64url(randomBytes(32));
  const refresh = b64url(randomBytes(32));
  store(access, refresh, new Date(Date.now() + 7 * 86400_000).toISOString());
  const now = Math.floor(Date.now() / 1000);
  const fwdHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const fwdProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const origin = fwdHost ? `${fwdProto || "https"}://${fwdHost}` : new URL(request.url).origin;
  const iss = (process.env.ACADEMY_ISSUER ?? origin).replace(/\/$/, "");
  const payload = { ...claims, iss, aud: LMS_CLIENT_ID, iat: now, exp: now + 900, nonce };
  const idToken = `${b64url(Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })))}.${b64url(Buffer.from(JSON.stringify(payload)))}.`;
  return json({ access_token: access, id_token: idToken, refresh_token: refresh, token_type: "Bearer", expires_in: 900 });
}

/** Klaim pemilik access token (peserta lunas atau admin), null bila tidak sah. */
function claimsForAccessToken(db: Database, accessToken: string) {
  const accessHash = sha256(accessToken);
  const row = db.query("SELECT user_id,expires_at FROM oauth_tokens WHERE access_hash=?")
    .get(accessHash) as { user_id: number; expires_at: string } | null;
  if (row) {
    return new Date(row.expires_at).getTime() >= Date.now() ? claimsFor(db, row.user_id) : null;
  }
  const adminRow = db.query("SELECT expires_at FROM oauth_admin_tokens WHERE access_hash=?")
    .get(accessHash) as { expires_at: string } | null;
  return adminRow && new Date(adminRow.expires_at).getTime() >= Date.now() ? adminClaims() : null;
}

export function userinfo(db: Database, request: Request): Response {
  const auth = request.headers.get("authorization") ?? "";
  const claims = auth.startsWith("Bearer ") ? claimsForAccessToken(db, auth.slice(7)) : null;
  return claims ? json(claims) : json({ error: "invalid_token" }, 401);
}

export async function verify(db: Database, request: Request): Promise<Response> {
  const body = await request.json().catch(() => ({})) as { token?: string };
  const claims = body.token ? claimsForAccessToken(db, body.token) : null;
  return claims ? json({ active: true, ...claims }) : json({ active: false }, 401);
}

/**
 * Directory pelatihan: program aktif + peserta lunas per program.
 * Admin Academy sengaja TIDAK dimasukkan sebagai peserta (0.9.7).
 */
export function directory(db: Database, request: Request): Response {
  const cfg = oauthConfig(db);
  const auth = request.headers.get("authorization") ?? "";
  if (!cfg.enabled || !auth.startsWith("Bearer ") || !cfg.verifySecret(auth.slice(7)))
    return json({ error: "unauthorized" }, 401);
  const { published } = getContent(db);
  const programs = (published.programs ?? []).filter((p) => p.status === "aktif" && p.published)
    .map((p) => ({ slug: p.slug, name: p.name }));
  const rows = db.query(`SELECT u.id,u.nama,u.wa_normalized,e.program_slug
    FROM enrollments e JOIN users u ON u.id=e.user_id
    WHERE e.payment_status='paid' AND e.status!='cancelled' AND u.status='active' AND u.lms_access=1`).all() as
    { id: number; nama: string; wa_normalized: string; program_slug: string }[];
  return json({ programs, participants: rows.map((r) => ({
    sub: String(r.id), name: r.nama, username: r.wa_normalized, program: r.program_slug })) });
}
