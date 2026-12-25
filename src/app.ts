import { Elysia } from "elysia";
import type { Database } from "bun:sqlite";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { LIMITS, type ProgramStatus, type SiteContent } from "./content";
import { getContent, publishDraft, saveDraft } from "./db";
import { renderAdmin, renderAdminLogin, renderAdminPeserta } from "./admin-render";
import { renderLanding, renderNotFound } from "./render";
import { renderDashboard, renderDaftarForm, renderMasuk } from "./user-render";
import {
  countEnrollments,
  createEnrollment,
  createUser,
  deleteUser,
  displayWa,
  getActiveEnrollment,
  getEnrollmentsForUser,
  getUserById,
  getUserByWa,
  listParticipants,
  normalizeWa,
  resetUserPassword,
  setEnrollmentPaid,
  setUserStatus,
  type User,
} from "./users";

export const VERSION = "0.2.0";
const SESSION_COOKIE = "gezy_admin_session";
const SESSION_DAYS = 7;
const USER_COOKIE = "gezy_user_session";
const USER_SESSION_DAYS = 30;

export interface AppOptions {
  db: Database;
  adminPassword: string;
  publicDir: string;
}

const SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "same-origin",
  "content-security-policy":
    "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
};

function htmlResponse(html: string, status = 200): Response {
  return new Response(html, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", ...SECURITY_HEADERS },
  });
}

function redirect(location: string, extraHeaders: Record<string, string> = {}): Response {
  return new Response(null, { status: 302, headers: { location, ...SECURITY_HEADERS, ...extraHeaders } });
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(sha256(a));
  const bb = Buffer.from(sha256(b));
  return timingSafeEqual(ba, bb);
}

function parseCookies(request: Request): Record<string, string> {
  const header = request.headers.get("cookie") ?? "";
  const out: Record<string, string> = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

interface AdminSession {
  csrf: string;
}

function getSession(db: Database, request: Request): AdminSession | null {
  const token = parseCookies(request)[SESSION_COOKIE];
  if (!token) return null;
  const row = db
    .query("SELECT csrf_token, expires_at FROM admin_sessions WHERE token_hash = ?")
    .get(sha256(token)) as { csrf_token: string; expires_at: string } | null;
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.query("DELETE FROM admin_sessions WHERE token_hash = ?").run(sha256(token));
    return null;
  }
  return { csrf: row.csrf_token };
}

function createSession(db: Database): { token: string; csrf: string } {
  const token = randomBytes(32).toString("base64url");
  const csrf = randomBytes(24).toString("base64url");
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  db.query("DELETE FROM admin_sessions WHERE expires_at < ?").run(now.toISOString());
  db.query("INSERT INTO admin_sessions (token_hash, csrf_token, expires_at, created_at) VALUES (?, ?, ?, ?)").run(
    sha256(token),
    csrf,
    expires.toISOString(),
    now.toISOString(),
  );
  return { token, csrf };
}

function sessionCookie(token: string, request: Request): string {
  const secure =
    process.env.COOKIE_SECURE === "1" || request.headers.get("x-forwarded-proto") === "https";
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 24 * 60 * 60}${secure ? "; Secure" : ""}`;
}

function clearCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

/** Tolak POST lintas situs bila header Origin ada dan host-nya berbeda. */
function originOk(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

type FormBody = Record<string, string | undefined>;

function str(body: FormBody, key: string): string | undefined {
  const v = body[key];
  return typeof v === "string" ? v : undefined;
}

function clean(value: string | undefined, fallback: string, max: number): string {
  if (value === undefined) return fallback;
  return value.trim().slice(0, max);
}

function parseMoney(value: string | undefined, fallback: number | null): number | null {
  if (value === undefined) return fallback;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const n = Number(trimmed.replace(/[^\d]/g, ""));
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.min(Math.floor(n), 1_000_000_000);
}

function parseIntOr(value: string | undefined, fallback: number | null): number | null {
  if (value === undefined) return fallback;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const n = Number.parseInt(trimmed, 10);
  return Number.isFinite(n) ? n : fallback;
}

/** Tautan kelas privat: kosong boleh, selain itu wajib URL http/https yang sah. */
function cleanClassLink(value: string | undefined, fallback: string): string {
  if (value === undefined) return fallback;
  const trimmed = value.trim().slice(0, LIMITS.classLink);
  if (trimmed === "") return "";
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error("Tautan kelas/LMS tidak sah. Gunakan alamat lengkap diawali https:// atau kosongkan.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Tautan kelas/LMS harus diawali https:// atau http://.");
  }
  return url.toString();
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || `item-${randomBytes(3).toString("hex")}`
  );
}

/** Terapkan kiriman form admin ke draft saat ini, dengan validasi & batas karakter. */
export function applyAdminForm(current: SiteContent, body: FormBody): SiteContent {
  const next: SiteContent = structuredClone(current);

  next.hero.badge = clean(str(body, "hero_badge"), next.hero.badge, LIMITS.badge);
  next.hero.title = clean(str(body, "hero_title"), next.hero.title, LIMITS.title) || next.hero.title;
  next.hero.subtitle = clean(str(body, "hero_subtitle"), next.hero.subtitle, LIMITS.subtitle);
  next.hero.ctaText = clean(str(body, "hero_cta"), next.hero.ctaText, LIMITS.ctaText) || next.hero.ctaText;
  next.hero.promoBanner = clean(str(body, "hero_promo"), next.hero.promoBanner, LIMITS.promoBanner);
  if (str(body, "hero_title") !== undefined) {
    next.hero.registrationOpen = str(body, "hero_open") === "1";
  }

  next.programs = next.programs.map((program, i) => {
    const prefix = `prog_${i}_`;
    if (str(body, `${prefix}slug`) === undefined) return program;
    const statusRaw = str(body, `${prefix}status`);
    const status: ProgramStatus =
      statusRaw === "penuh" || statusRaw === "nonaktif" ? statusRaw : "aktif";
    const featuresRaw = str(body, `${prefix}features`);
    const features =
      featuresRaw === undefined
        ? program.features
        : featuresRaw
            .split("\n")
            .map((line) => line.trim().slice(0, LIMITS.featureLine))
            .filter(Boolean)
            .slice(0, LIMITS.maxFeatures);
    return {
      ...program,
      name: clean(str(body, `${prefix}name`), program.name, LIMITS.programName) || program.name,
      tagline: clean(str(body, `${prefix}tagline`), program.tagline, LIMITS.tagline),
      description: clean(str(body, `${prefix}description`), program.description, LIMITS.description),
      features,
      price: parseMoney(str(body, `${prefix}price`), program.price),
      compareAtPrice: parseMoney(str(body, `${prefix}compare`), program.compareAtPrice),
      scheduleText: clean(str(body, `${prefix}schedule`), program.scheduleText, LIMITS.scheduleText),
      quota: parseIntOr(str(body, `${prefix}quota`), program.quota),
      status,
      order: parseIntOr(str(body, `${prefix}order`), program.order) ?? program.order,
      highlight: str(body, `${prefix}highlight`) === "1",
      bonusNote: clean(str(body, `${prefix}bonus`), program.bonusNote, LIMITS.bonusNote),
      classLink: cleanClassLink(str(body, `${prefix}class_link`), program.classLink ?? ""),
      lmsLink: cleanClassLink(str(body, `${prefix}lms_link`), program.lmsLink ?? ""),
    };
  });

  next.bonusCatalog = next.bonusCatalog.map((bonus, i) => {
    const prefix = `bonus_${i}_`;
    if (str(body, `${prefix}id`) === undefined) return bonus;
    return {
      ...bonus,
      name: clean(str(body, `${prefix}name`), bonus.name, LIMITS.bonusName) || bonus.name,
      category: clean(str(body, `${prefix}category`), bonus.category, LIMITS.category),
      description: clean(str(body, `${prefix}description`), bonus.description, LIMITS.bonusDescription),
      order: parseIntOr(str(body, `${prefix}order`), bonus.order) ?? bonus.order,
      visible: str(body, `${prefix}visible`) === "1",
    };
  });
  const newBonusName = clean(str(body, "bonus_new_name"), "", LIMITS.bonusName);
  if (newBonusName) {
    let id = slugify(newBonusName);
    if (next.bonusCatalog.some((b) => b.id === id)) id = `${id}-${randomBytes(2).toString("hex")}`;
    next.bonusCatalog.push({
      id,
      name: newBonusName,
      category: clean(str(body, "bonus_new_category"), "Bonus", LIMITS.category) || "Bonus",
      description: clean(str(body, "bonus_new_description"), "", LIMITS.bonusDescription),
      visible: true,
      order: Math.max(0, ...next.bonusCatalog.map((b) => b.order)) + 1,
    });
  }

  next.faqs = next.faqs
    .map((faq, i) => {
      const prefix = `faq_${i}_`;
      if (str(body, `${prefix}id`) === undefined) return faq;
      if (str(body, `${prefix}delete`) === "1") return null;
      return {
        ...faq,
        question: clean(str(body, `${prefix}question`), faq.question, LIMITS.question) || faq.question,
        answer: clean(str(body, `${prefix}answer`), faq.answer, LIMITS.answer),
        order: parseIntOr(str(body, `${prefix}order`), faq.order) ?? faq.order,
      };
    })
    .filter((f): f is NonNullable<typeof f> => f !== null);
  const newQuestion = clean(str(body, "faq_new_question"), "", LIMITS.question);
  if (newQuestion) {
    next.faqs.push({
      id: `faq-${randomBytes(4).toString("hex")}`,
      question: newQuestion,
      answer: clean(str(body, "faq_new_answer"), "", LIMITS.answer),
      order: Math.max(0, ...next.faqs.map((f) => f.order)) + 1,
    });
  }

  next.settings.adminWhatsapp = clean(str(body, "settings_wa"), next.settings.adminWhatsapp, LIMITS.adminWhatsapp).replace(/[^\d+]/g, "");
  next.settings.paymentInfo = clean(str(body, "settings_payment"), next.settings.paymentInfo, LIMITS.paymentInfo);
  next.settings.announcement = clean(str(body, "settings_announcement"), next.settings.announcement, LIMITS.announcement);

  return next;
}

interface UserSession {
  user: User;
  csrf: string;
  tokenHash: string;
}

function getUserSession(db: Database, request: Request): UserSession | null {
  const token = parseCookies(request)[USER_COOKIE];
  if (!token) return null;
  const tokenHash = sha256(token);
  const row = db
    .query("SELECT user_id, csrf_token, expires_at FROM user_sessions WHERE token_hash = ?")
    .get(tokenHash) as { user_id: number; csrf_token: string; expires_at: string } | null;
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.query("DELETE FROM user_sessions WHERE token_hash = ?").run(tokenHash);
    return null;
  }
  const user = getUserById(db, row.user_id);
  if (!user || user.status !== "active") return null;
  return { user, csrf: row.csrf_token, tokenHash };
}

function createUserSession(db: Database, userId: number): { token: string; csrf: string } {
  const token = randomBytes(32).toString("base64url");
  const csrf = randomBytes(24).toString("base64url");
  const now = new Date();
  const expires = new Date(now.getTime() + USER_SESSION_DAYS * 24 * 60 * 60 * 1000);
  db.query("DELETE FROM user_sessions WHERE expires_at < ?").run(now.toISOString());
  db.query(
    "INSERT INTO user_sessions (token_hash, user_id, csrf_token, expires_at, created_at) VALUES (?, ?, ?, ?, ?)",
  ).run(sha256(token), userId, csrf, expires.toISOString(), now.toISOString());
  return { token, csrf };
}

function userCookie(token: string, request: Request): string {
  const secure =
    process.env.COOKIE_SECURE === "1" || request.headers.get("x-forwarded-proto") === "https";
  return `${USER_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${USER_SESSION_DAYS * 24 * 60 * 60}${secure ? "; Secure" : ""}`;
}

function clearUserCookie(): string {
  return `${USER_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

export function createApp({ db, adminPassword, publicDir }: AppOptions) {
  const loginAttempts = new Map<string, { count: number; resetAt: number }>();

  function loginRateLimited(request: Request): boolean {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const now = Date.now();
    const entry = loginAttempts.get(ip);
    if (!entry || entry.resetAt < now) {
      loginAttempts.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
      return false;
    }
    entry.count += 1;
    return entry.count > 10;
  }

  const attempts = new Map<string, { count: number; resetAt: number }>();
  function rateLimited(key: string, max = 10): boolean {
    const now = Date.now();
    const entry = attempts.get(key);
    if (!entry || entry.resetAt < now) {
      attempts.set(key, { count: 1, resetAt: now + 10 * 60 * 1000 });
      return false;
    }
    entry.count += 1;
    return entry.count > max;
  }

  const app = new Elysia()
    .get("/health", () =>
      Response.json(
        { status: "ok", app: "gezy-academy", version: VERSION },
        { headers: SECURITY_HEADERS },
      ),
    )
    .get("/styles.css", async () => {
      const file = Bun.file(`${publicDir}/styles.css`);
      return new Response(file, {
        headers: { "content-type": "text/css; charset=utf-8", "cache-control": "public, max-age=3600", ...SECURITY_HEADERS },
      });
    })
    .get("/app.js", async () => {
      const file = Bun.file(`${publicDir}/app.js`);
      return new Response(file, {
        headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=3600", ...SECURITY_HEADERS },
      });
    })
    .get("/", ({ request, query }) => {
      const { draft, published } = getContent(db);
      const wantsPreview = query.pratinjau === "1";
      const isAdmin = wantsPreview && getSession(db, request) !== null;
      return htmlResponse(
        renderLanding(isAdmin ? draft : published, {
          preview: isAdmin,
          loggedIn: getUserSession(db, request) !== null,
        }),
      );
    })
    .get("/daftar", ({ request, query }) => {
      const { published } = getContent(db);
      const session = getUserSession(db, request);
      const enrolledSlugs = new Set(
        session ? getEnrollmentsForUser(db, session.user.id).map((e) => e.program_slug) : [],
      );
      const quotaFullSlugs = new Set(
        published.programs
          .filter((p) => p.quota !== null && p.quota > 0 && countEnrollments(db, p.slug) >= p.quota)
          .map((p) => p.slug),
      );
      return htmlResponse(
        renderDaftarForm(published, {
          selectedSlug: typeof query.level === "string" ? query.level : null,
          user: session?.user ?? null,
          csrf: session?.csrf,
          enrolledSlugs,
          quotaFullSlugs,
        }),
      );
    })
    .post("/daftar", async ({ request, body }) => {
      const { published } = getContent(db);
      const form = (body ?? {}) as FormBody;
      const session = getUserSession(db, request);
      const slug = str(form, "program") ?? "";
      const program = published.programs.find((p) => p.slug === slug) ?? null;
      const values = {
        nama: str(form, "nama") ?? "",
        wa: str(form, "wa") ?? "",
        programSlug: slug,
      };
      const fail = (error: string, status = 400) =>
        htmlResponse(
          renderDaftarForm(published, {
            selectedSlug: slug,
            values,
            error,
            user: session?.user ?? null,
            csrf: session?.csrf,
            enrolledSlugs: new Set(
              session ? getEnrollmentsForUser(db, session.user.id).map((e) => e.program_slug) : [],
            ),
          }),
          status,
        );

      if (!originOk(request)) return fail("Permintaan ditolak. Silakan muat ulang halaman.", 403);
      if (session && str(form, "csrf") !== session.csrf) {
        return fail("Permintaan ditolak. Silakan muat ulang halaman.", 403);
      }
      if (!published.hero.registrationOpen) {
        return fail("Pendaftaran Gezy Academy saat ini sedang ditutup.");
      }
      if (!program) return fail("Silakan pilih program yang ingin Anda ikuti.");
      if (program.status === "nonaktif") return fail("Program ini belum dibuka untuk pendaftaran.");
      if (program.status === "penuh") return fail("Kuota program ini sudah penuh.");
      if (
        program.quota !== null &&
        program.quota > 0 &&
        countEnrollments(db, program.slug) >= program.quota
      ) {
        return fail("Kuota program ini sudah penuh.");
      }

      // Peserta yang sudah masuk: langsung tambah program, tanpa password lagi.
      if (session) {
        if (getActiveEnrollment(db, session.user.id, program.slug)) {
          return fail("Anda sudah terdaftar pada program ini. Lihat di dashboard Anda.");
        }
        createEnrollment(db, {
          userId: session.user.id,
          programSlug: program.slug,
          programName: program.name,
          price: program.price,
        });
        return redirect("/dashboard?pesan=program-ditambah");
      }

      const nama = values.nama.trim().slice(0, 80);
      const waNormalized = normalizeWa(values.wa);
      const password = str(form, "password") ?? "";
      const passwordConfirm = str(form, "password_confirm") ?? "";
      if (rateLimited(`daftar:${clientIp(request)}:${waNormalized ?? values.wa}`)) {
        return fail("Terlalu banyak percobaan pendaftaran. Coba lagi beberapa menit lagi.", 429);
      }
      if (nama.length < 3) return fail("Nama lengkap minimal 3 karakter.");
      if (!waNormalized) {
        return fail("Nomor WhatsApp tidak sah. Gunakan nomor HP Indonesia format 08…, contoh 08127654329.");
      }
      if (password.length < 8) return fail("Password minimal 8 karakter.");
      if (password.length > 128) return fail("Password maksimal 128 karakter.");
      if (password !== passwordConfirm) return fail("Ulangi password tidak sama. Silakan periksa kembali.");
      if (getUserByWa(db, waNormalized)) {
        return fail(
          `Nomor ${displayWa(waNormalized)} sudah terdaftar. Silakan masuk memakai nomor dan password Anda, atau hubungi admin bila lupa password.`,
        );
      }

      const passwordHash = await Bun.password.hash(password, { algorithm: "argon2id" });
      const createAll = db.transaction(() => {
        const user = createUser(db, { nama, waNormalized, passwordHash });
        createEnrollment(db, {
          userId: user.id,
          programSlug: program.slug,
          programName: program.name,
          price: program.price,
        });
        return user;
      });
      let user: User;
      try {
        user = createAll();
      } catch {
        return fail("Pendaftaran gagal diproses. Nomor mungkin baru saja terdaftar, silakan coba masuk.");
      }
      const { token } = createUserSession(db, user.id);
      return redirect("/dashboard?pesan=selamat-datang", { "set-cookie": userCookie(token, request) });
    })
    .get("/masuk", ({ request }) => {
      if (getUserSession(db, request)) return redirect("/dashboard");
      const { published } = getContent(db);
      return htmlResponse(renderMasuk(published));
    })
    .post("/masuk", async ({ request, body }) => {
      const { published } = getContent(db);
      const form = (body ?? {}) as FormBody;
      const waInput = str(form, "wa") ?? "";
      const password = str(form, "password") ?? "";
      const waNormalized = normalizeWa(waInput);
      const fail = (error: string, status = 401) =>
        htmlResponse(renderMasuk(published, { error, wa: waInput }), status);

      if (!originOk(request)) return fail("Permintaan ditolak. Silakan muat ulang halaman.", 403);
      if (rateLimited(`masuk:${clientIp(request)}:${waNormalized ?? waInput}`)) {
        return fail("Terlalu banyak percobaan masuk. Coba lagi beberapa menit lagi.", 429);
      }
      const user = waNormalized ? getUserByWa(db, waNormalized) : null;
      // Verifikasi tetap dijalankan walau nomor tidak ditemukan, agar tidak membocorkan data.
      const hashToCheck =
        user?.password_hash ??
        "$argon2id$v=19$m=65536,t=2,p=1$ZHVtbXlzYWx0ZHVtbXlzYWx0$ZHVtbXloYXNoZHVtbXloYXNoZHVtbXloYXNoZHVtbXk";
      let passwordOk = false;
      try {
        passwordOk = await Bun.password.verify(password, hashToCheck);
      } catch {
        passwordOk = false;
      }
      if (!user || !passwordOk) {
        return fail("Nomor WhatsApp atau password salah. Silakan periksa kembali.");
      }
      if (user.status !== "active") {
        return fail("Akun Anda sedang dinonaktifkan. Silakan hubungi admin Gezy Academy.", 403);
      }
      const { token } = createUserSession(db, user.id);
      return redirect("/dashboard", { "set-cookie": userCookie(token, request) });
    })
    .post("/keluar", ({ request, body }) => {
      const session = getUserSession(db, request);
      if (session && str((body ?? {}) as FormBody, "csrf") === session.csrf) {
        db.query("DELETE FROM user_sessions WHERE token_hash = ?").run(session.tokenHash);
      }
      return redirect("/", { "set-cookie": clearUserCookie() });
    })
    .get("/dashboard", ({ request, query }) => {
      const session = getUserSession(db, request);
      if (!session) return redirect("/masuk");
      const { published } = getContent(db);
      const message =
        query.pesan === "selamat-datang"
          ? "Selamat datang di Gezy Academy. Akun Anda sudah aktif, silakan selesaikan pembayaran program Anda."
          : query.pesan === "program-ditambah"
            ? "Program berhasil ditambahkan ke akun Anda."
            : query.pesan === "password-diganti"
              ? "Password berhasil diganti."
              : undefined;
      return htmlResponse(
        renderDashboard(published, {
          user: session.user,
          enrollments: getEnrollmentsForUser(db, session.user.id),
          csrf: session.csrf,
          message,
        }),
      );
    })
    .post("/dashboard/ganti-password", async ({ request, body }) => {
      const session = getUserSession(db, request);
      if (!session) return redirect("/masuk");
      const { published } = getContent(db);
      const form = (body ?? {}) as FormBody;
      const fail = (error: string, status = 400) =>
        htmlResponse(
          renderDashboard(published, {
            user: session.user,
            enrollments: getEnrollmentsForUser(db, session.user.id),
            csrf: session.csrf,
            error,
          }),
          status,
        );
      if (!originOk(request) || str(form, "csrf") !== session.csrf) {
        return fail("Permintaan ditolak. Silakan muat ulang halaman.", 403);
      }
      const current = str(form, "password_current") ?? "";
      const next = str(form, "password_new") ?? "";
      const confirm = str(form, "password_confirm") ?? "";
      if (!(await Bun.password.verify(current, session.user.password_hash).catch(() => false))) {
        return fail("Password saat ini salah.");
      }
      if (next.length < 8) return fail("Password baru minimal 8 karakter.");
      if (next.length > 128) return fail("Password baru maksimal 128 karakter.");
      if (next !== confirm) return fail("Ulangi password baru tidak sama.");
      const passwordHash = await Bun.password.hash(next, { algorithm: "argon2id" });
      db.query("UPDATE users SET password_hash = ? WHERE id = ?").run(passwordHash, session.user.id);
      // Cabut sesi lain, sesi yang sedang dipakai tetap hidup.
      db.query("DELETE FROM user_sessions WHERE user_id = ? AND token_hash != ?").run(
        session.user.id,
        session.tokenHash,
      );
      return redirect("/dashboard?pesan=password-diganti");
    })
    .get("/admin/login", ({ request }) => {
      if (adminPassword && getSession(db, request)) return redirect("/admin");
      return htmlResponse(renderAdminLogin({ configured: Boolean(adminPassword) }));
    })
    .post("/admin/login", ({ request, body }) => {
      if (!adminPassword) {
        return htmlResponse(renderAdminLogin({ configured: false }), 503);
      }
      if (!originOk(request)) return htmlResponse(renderAdminLogin({ configured: true, error: "Permintaan ditolak." }), 403);
      if (loginRateLimited(request)) {
        return htmlResponse(
          renderAdminLogin({ configured: true, error: "Terlalu banyak percobaan masuk. Coba lagi beberapa menit lagi." }),
          429,
        );
      }
      const password = str((body ?? {}) as FormBody, "password") ?? "";
      if (!safeEqual(password, adminPassword)) {
        return htmlResponse(renderAdminLogin({ configured: true, error: "Kata sandi salah. Silakan coba lagi." }), 401);
      }
      const { token } = createSession(db);
      return redirect("/admin", { "set-cookie": sessionCookie(token, request) });
    })
    .post("/admin/logout", ({ request, body }) => {
      const session = getSession(db, request);
      if (session && str((body ?? {}) as FormBody, "csrf") === session.csrf) {
        const token = parseCookies(request)[SESSION_COOKIE];
        if (token) db.query("DELETE FROM admin_sessions WHERE token_hash = ?").run(sha256(token));
      }
      return redirect("/", { "set-cookie": clearCookie() });
    })
    .get("/admin", ({ request, query }) => {
      if (!adminPassword) return htmlResponse(renderAdminLogin({ configured: false }), 503);
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const { draft, draftDirty } = getContent(db);
      const message =
        query.pesan === "tersimpan"
          ? "Draft tersimpan. Periksa lewat Pratinjau, lalu Terbitkan agar pengunjung melihatnya."
          : query.pesan === "terbit"
            ? "Draft sudah diterbitkan. Halaman penawaran kini menampilkan versi terbaru."
            : undefined;
      return htmlResponse(renderAdmin(draft, { csrf: session.csrf, draftDirty, message }));
    })
    .post("/admin/simpan", ({ request, body }) => {
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const form = (body ?? {}) as FormBody;
      if (!originOk(request) || str(form, "csrf") !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      const { draft, draftDirty } = getContent(db);
      try {
        saveDraft(db, applyAdminForm(draft, form));
      } catch (err) {
        return htmlResponse(
          renderAdmin(draft, {
            csrf: session.csrf,
            draftDirty,
            error: err instanceof Error ? err.message : "Isian tidak sah.",
          }),
          400,
        );
      }
      return redirect("/admin?pesan=tersimpan");
    })
    .post("/admin/terbitkan", ({ request, body }) => {
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const form = (body ?? {}) as FormBody;
      if (!originOk(request) || str(form, "csrf") !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      publishDraft(db);
      return redirect("/admin?pesan=terbit");
    })
    .get("/admin/peserta", ({ request, query }) => {
      if (!adminPassword) return htmlResponse(renderAdminLogin({ configured: false }), 503);
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const filter = {
        q: typeof query.q === "string" ? query.q.slice(0, 80) : "",
        program: typeof query.program === "string" ? query.program : "",
        status: typeof query.status === "string" ? query.status : "",
      };
      const { published } = getContent(db);
      const message =
        query.pesan === "lunas"
          ? "Peserta ditandai lunas. Tautan kelas kini tampil di dashboard peserta."
          : query.pesan === "belum-lunas"
            ? "Peserta ditandai belum lunas."
            : query.pesan === "akun-nonaktif"
              ? "Akun peserta dinonaktifkan dan sesinya dicabut."
              : query.pesan === "akun-aktif"
                ? "Akun peserta diaktifkan kembali."
                : query.pesan === "password-direset"
                  ? "Password peserta direset dan sesi lamanya dicabut."
                  : query.pesan === "akun-dihapus"
                    ? "Akun peserta sudah dihapus."
                    : undefined;
      const error =
        query.gagal === "password-pendek"
          ? "Password baru peserta minimal 8 karakter."
          : query.gagal === "konfirmasi"
            ? "Centang konfirmasi dulu sebelum menghapus akun peserta."
            : undefined;
      return htmlResponse(
        renderAdminPeserta(published, listParticipants(db, { q: filter.q, program: filter.program, paymentStatus: filter.status }), {
          csrf: session.csrf,
          filter,
          message,
          error,
        }),
      );
    })
    .get("/admin/peserta.csv", ({ request, query }) => {
      if (!adminPassword) return new Response("Panel admin tertutup.", { status: 503, headers: SECURITY_HEADERS });
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const rows = listParticipants(db, {
        q: typeof query.q === "string" ? query.q.slice(0, 80) : "",
        program: typeof query.program === "string" ? query.program : "",
        paymentStatus: typeof query.status === "string" ? query.status : "",
      });
      const csvCell = (value: string | number | null) => {
        let text = value === null ? "" : String(value);
        if (/^[=+\-@]/.test(text)) text = "'" + text;
        return `"${text.replaceAll('"', '""')}"`;
      };
      const lines = [
        ["nama", "nomor_wa", "program", "harga", "status_pembayaran", "status_program", "status_akun", "tanggal_daftar", "tanggal_lunas"].join(","),
        ...rows.map((row) =>
          [
            csvCell(row.user_nama),
            csvCell(displayWa(row.wa_normalized)),
            csvCell(row.program_name),
            csvCell(row.price === null ? "Konsultasi" : row.price),
            csvCell(row.payment_status === "paid" ? "Lunas" : "Belum lunas"),
            csvCell(row.status),
            csvCell(row.user_status === "active" ? "Aktif" : "Nonaktif"),
            csvCell(row.created_at),
            csvCell(row.paid_at),
          ].join(","),
        ),
      ];
      return new Response("\uFEFF" + lines.join("\r\n"), {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": 'attachment; filename="peserta-gezy-academy.csv"',
          ...SECURITY_HEADERS,
        },
      });
    })
    .post("/admin/peserta/lunas", ({ request, body }) => {
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const form = (body ?? {}) as FormBody;
      if (!originOk(request) || str(form, "csrf") !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      const enrollmentId = Number.parseInt(str(form, "enrollment_id") ?? "", 10);
      const paid = str(form, "paid") === "1";
      if (Number.isFinite(enrollmentId)) setEnrollmentPaid(db, enrollmentId, paid);
      return redirect(`/admin/peserta?pesan=${paid ? "lunas" : "belum-lunas"}`);
    })
    .post("/admin/peserta/status-akun", ({ request, body }) => {
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const form = (body ?? {}) as FormBody;
      if (!originOk(request) || str(form, "csrf") !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      const userId = Number.parseInt(str(form, "user_id") ?? "", 10);
      const status = str(form, "status") === "disabled" ? "disabled" : "active";
      if (Number.isFinite(userId)) setUserStatus(db, userId, status);
      return redirect(`/admin/peserta?pesan=${status === "disabled" ? "akun-nonaktif" : "akun-aktif"}`);
    })
    .post("/admin/peserta/reset-password", async ({ request, body }) => {
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const form = (body ?? {}) as FormBody;
      if (!originOk(request) || str(form, "csrf") !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      const userId = Number.parseInt(str(form, "user_id") ?? "", 10);
      const passwordNew = str(form, "password_new") ?? "";
      if (passwordNew.length < 8 || passwordNew.length > 128) {
        return redirect("/admin/peserta?gagal=password-pendek");
      }
      if (Number.isFinite(userId) && getUserById(db, userId)) {
        const passwordHash = await Bun.password.hash(passwordNew, { algorithm: "argon2id" });
        resetUserPassword(db, userId, passwordHash);
      }
      return redirect("/admin/peserta?pesan=password-direset");
    })
    .post("/admin/peserta/hapus", ({ request, body }) => {
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const form = (body ?? {}) as FormBody;
      if (!originOk(request) || str(form, "csrf") !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      if (str(form, "confirm") !== "1") return redirect("/admin/peserta?gagal=konfirmasi");
      const userId = Number.parseInt(str(form, "user_id") ?? "", 10);
      if (Number.isFinite(userId)) deleteUser(db, userId);
      return redirect("/admin/peserta?pesan=akun-dihapus");
    })
    .onError(({ code }) => {
      if (code === "NOT_FOUND") return htmlResponse(renderNotFound(), 404);
      return htmlResponse("Terjadi kesalahan di server. Silakan coba lagi.", 500);
    });

  return app;
}
