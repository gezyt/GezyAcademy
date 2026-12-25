import { Elysia } from "elysia";
import type { Database } from "bun:sqlite";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { LIMITS, type ProgramStatus, type SiteContent } from "./content";
import { getContent, publishDraft, saveDraft } from "./db";
import { renderAdmin, renderAdminLogin } from "./admin-render";
import { renderDaftar, renderLanding, renderNotFound } from "./render";

export const VERSION = "0.1.0";
const SESSION_COOKIE = "gezy_admin_session";
const SESSION_DAYS = 7;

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
      return htmlResponse(renderLanding(isAdmin ? draft : published, { preview: isAdmin }));
    })
    .get("/daftar", ({ query }) => {
      const { published } = getContent(db);
      return htmlResponse(renderDaftar(published, typeof query.level === "string" ? query.level : null));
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
      const { draft } = getContent(db);
      saveDraft(db, applyAdminForm(draft, form));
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
    .onError(({ code }) => {
      if (code === "NOT_FOUND") return htmlResponse(renderNotFound(), 404);
      return htmlResponse("Terjadi kesalahan di server. Silakan coba lagi.", 500);
    });

  return app;
}
