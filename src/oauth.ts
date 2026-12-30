// Penyedia login+data untuk GezyLMS pelatihan (28 Des 2026, kata Pak Gun).
// Academy jadi induk akun peserta; LMS masuk dengan akun yang sama,
// tanpa GezyID/GezyLogin. Satu klien: LMS pelatihan.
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
  return {
    sub: String(user.id), name: user.nama, username: user.wa_normalized,
    roles: ["student"], programs: paidPrograms(db, user.id),
  };
}

export function authorize(db: Database, request: Request, userId: number | null): Response {
  const cfg = oauthConfig(db);
  if (!cfg.enabled) return json({ error: "oauth_disabled" }, 404);
  const q = new URL(request.url).searchParams;
  const redirectUri = q.get("redirect_uri") ?? "";
  if (q.get("response_type") !== "code" || q.get("client_id") !== LMS_CLIENT_ID
      || !cfg.redirects.includes(redirectUri)
      || q.get("code_challenge_method") !== "S256" || !q.get("code_challenge")) {
    return json({ error: "invalid_request" }, 400);
  }
  if (!userId) {
    const next = `/oauth/authorize?${q.toString()}`;
    return new Response(null, { status: 302, headers: { location: `/masuk?next=${encodeURIComponent(next)}` } });
  }
  const claims = claimsFor(db, userId);
  if (!claims) return json({ error: "access_denied" }, 403);
  const code = b64url(randomBytes(32));
  db.query("INSERT INTO oauth_codes (code_hash,user_id,redirect_uri,code_challenge,nonce,expires_at) VALUES (?,?,?,?,?,?)")
    .run(sha256(code), userId, redirectUri, q.get("code_challenge"), q.get("nonce") ?? "",
      new Date(Date.now() + 5 * 60_000).toISOString());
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
    const row = db.query("SELECT user_id,expires_at FROM oauth_tokens WHERE refresh_hash=?")
      .get(sha256(form.get("refresh_token") ?? "")) as { user_id: number; expires_at: string } | null;
    if (!row || new Date(row.expires_at).getTime() < Date.now()) return json({ error: "invalid_grant" }, 400);
    return issueTokens(db, row.user_id, "", request);
  }
  if (form.get("grant_type") !== "authorization_code") return json({ error: "unsupported_grant_type" }, 400);
  const codeHash = sha256(form.get("code") ?? "");
  const row = db.query("SELECT * FROM oauth_codes WHERE code_hash=?").get(codeHash) as
    { user_id: number; redirect_uri: string; code_challenge: string; nonce: string; expires_at: string } | null;
  db.query("DELETE FROM oauth_codes WHERE code_hash=?").run(codeHash);
  if (!row || new Date(row.expires_at).getTime() < Date.now()
      || row.redirect_uri !== form.get("redirect_uri")) return json({ error: "invalid_grant" }, 400);
  const verifier = form.get("code_verifier") ?? "";
  if (b64url(createHash("sha256").update(verifier).digest()) !== row.code_challenge)
    return json({ error: "invalid_grant" }, 400);
  return issueTokens(db, row.user_id, row.nonce, request);
}

function issueTokens(db: Database, userId: number, nonce: string, request: Request): Response {
  const claims = claimsFor(db, userId);
  if (!claims) return json({ error: "access_denied" }, 403);
  const access = b64url(randomBytes(32));
  const refresh = b64url(randomBytes(32));
  db.query("INSERT INTO oauth_tokens (access_hash,refresh_hash,user_id,expires_at) VALUES (?,?,?,?)")
    .run(sha256(access), sha256(refresh), userId, new Date(Date.now() + 7 * 86400_000).toISOString());
  const now = Math.floor(Date.now() / 1000);
  const fwdHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const fwdProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const origin = fwdHost ? `${fwdProto || "https"}://${fwdHost}` : new URL(request.url).origin;
  const iss = (process.env.ACADEMY_ISSUER ?? origin).replace(/\/$/, "");
  const payload = { ...claims, iss, aud: LMS_CLIENT_ID, iat: now, exp: now + 900, nonce };
  const idToken = `${b64url(Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })))}.${b64url(Buffer.from(JSON.stringify(payload)))}.`;
  return json({ access_token: access, id_token: idToken, refresh_token: refresh, token_type: "Bearer", expires_in: 900 });
}

function bearerUser(db: Database, request: Request): number | null {
  const auth = request.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  const row = db.query("SELECT user_id,expires_at FROM oauth_tokens WHERE access_hash=?")
    .get(sha256(auth.slice(7))) as { user_id: number; expires_at: string } | null;
  if (!row || new Date(row.expires_at).getTime() < Date.now()) return null;
  return row.user_id;
}

export function userinfo(db: Database, request: Request): Response {
  const userId = bearerUser(db, request);
  const claims = userId ? claimsFor(db, userId) : null;
  return claims ? json(claims) : json({ error: "invalid_token" }, 401);
}

export async function verify(db: Database, request: Request): Promise<Response> {
  const body = await request.json().catch(() => ({})) as { token?: string };
  const row = body.token ? db.query("SELECT user_id,expires_at FROM oauth_tokens WHERE access_hash=?")
    .get(sha256(body.token)) as { user_id: number; expires_at: string } | null : null;
  const claims = row && new Date(row.expires_at).getTime() >= Date.now() ? claimsFor(db, row.user_id) : null;
  return claims ? json({ active: true, ...claims }) : json({ active: false }, 401);
}

/** Directory pelatihan: program aktif + peserta lunas per program. */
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
