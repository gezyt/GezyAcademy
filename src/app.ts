import { Elysia } from "elysia";
import type { Database } from "bun:sqlite";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { DEFAULT_INFO, DEFAULT_SECTIONS, firstLmsLink, LIMITS, visibleBonus, type Program, type ProgramStatus, type SiteContent } from "./content";
import { getContent, publishDraft, saveDraft } from "./db";
import { adminNav, renderAdmin, renderAdminLogin, renderAdminPenghubungLms, renderAdminPeserta } from "./admin-render";
import { animatedBackground, bellButton, brandMark, faviconLink, renderLanding, renderLegalPage, renderNotFound, themeInitScript, themeToggleButton } from "./render";
import { renderDashboard, renderDaftarForm, renderMasuk, renderProfil } from "./user-render";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notifyAdmin,
  notifyUser,
  unreadCount,
  type Recipient,
} from "./notifications";
import {
  adminSummary,
  certificatesByEnrollment,
  claimsByEnrollment,
  getCertificateByCode,
  getClaimForEnrollment,
  getProof,
  issueCertificate,
  latestProof,
  latestProofsByEnrollment,
  listClaims,
  listCoupons,
  normalizeCouponCode,
  revokeCertificate,
  validateCoupon,
  validateProofFile,
} from "./fase3";
import {
  adjustPoints,
  cancelReferralReward,
  computePointsUse,
  deleteEnrollment,
  ensureReferralCode,
  generateReferralCode,
  getUserByReferralCode,
  normalizeReferralCode,
  pointBalance,
  prepareDeleteUserReferral,
  recentRewards,
  recentTransactions,
  recordPointsRedeem,
  recordReferralClick,
  referralStats,
  referralTotals,
  syncReferralReward,
  topReferrers,
} from "./referral";
import { renderAdminReferral, renderAjakTeman } from "./referral-render";
import {
  renderAdminKlaimBonus,
  renderAdminKupon,
  renderAdminRingkasan,
  renderSertifikat,
} from "./fase3-render";
import { mkdirSync } from "node:fs";
import * as oauth from "./oauth";
import { backupBytes, restoreFromBytes } from "./backup";
import { basename, join } from "node:path";
import {
  countEnrollments,
  createEnrollment,
  createUser,
  deleteUser,
  displayWa,
  getActiveEnrollment,
  enrollmentFinalPrice,
  getEnrollmentById,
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

export const VERSION = "0.10.3";
const SESSION_COOKIE = "gezy_admin_session";
const SESSION_DAYS = 7;
const USER_COOKIE = "gezy_user_session";
const USER_SESSION_DAYS = 30;

export interface AppOptions {
  db: Database;
  adminPassword: string;
  publicDir: string;
  /** Folder bukti pembayaran (di luar public). Default: data/uploads/payment-proofs */
  uploadDir?: string;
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

/**
 * Kolom berteks bawaan (judul/pengantar bagian + info): form admin
 * kini terisi teks yang berlaku, jadi kiriman yang persis bawaan
 * (atau dikosongkan) disimpan kosong = tetap memakai bawaan dan
 * tidak membekukan teks bawaan hari ini ke database.
 */
function cleanWithDefault(value: string | undefined, fallback: string, defaultText: string, max: number): string {
  if (value === undefined) return fallback;
  const cleaned = value.replace(/\r\n?/g, "\n").trim().slice(0, max);
  return cleaned === "" || cleaned === defaultText ? "" : cleaned;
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
export function applyAdminForm(
  current: SiteContent,
  body: FormBody,
  protectedSlugs: ReadonlySet<string> = new Set(),
): SiteContent {
  const next: SiteContent = structuredClone(current);

  next.hero.badge = clean(str(body, "hero_badge"), next.hero.badge, LIMITS.badge);
  next.hero.title = clean(str(body, "hero_title"), next.hero.title, LIMITS.title) || next.hero.title;
  next.hero.subtitle = clean(str(body, "hero_subtitle"), next.hero.subtitle, LIMITS.subtitle);
  next.hero.ctaText = clean(str(body, "hero_cta"), next.hero.ctaText, LIMITS.ctaText) || next.hero.ctaText;
  next.hero.secondaryCtaText = clean(str(body, "hero_cta2"), next.hero.secondaryCtaText, LIMITS.ctaText);
  const chipsRaw = str(body, "hero_chips");
  if (chipsRaw !== undefined) {
    next.hero.chips = chipsRaw
      .split(/\r?\n/)
      .map((line) => line.trim().slice(0, LIMITS.chipLine))
      .filter((line) => line !== "")
      .slice(0, LIMITS.maxChips);
  }
  next.hero.promoBanner = clean(str(body, "hero_promo"), next.hero.promoBanner, LIMITS.promoBanner);

  // Judul + pengantar bagian landing (0.9.4): kosong/persis bawaan = teks bawaan.
  next.sections = {
    offerTitle: cleanWithDefault(str(body, "section_offer_title"), next.sections?.offerTitle ?? "", DEFAULT_SECTIONS.offerTitle, LIMITS.sectionTitle),
    offerLead: cleanWithDefault(str(body, "section_offer_lead"), next.sections?.offerLead ?? "", DEFAULT_SECTIONS.offerLead, LIMITS.sectionLead),
    problemTitle: cleanWithDefault(str(body, "section_problem_title"), next.sections?.problemTitle ?? "", DEFAULT_SECTIONS.problemTitle, LIMITS.sectionTitle),
    proofTitle: cleanWithDefault(str(body, "section_proof_title"), next.sections?.proofTitle ?? "", DEFAULT_SECTIONS.proofTitle, LIMITS.sectionTitle),
    proofLead: cleanWithDefault(str(body, "section_proof_lead"), next.sections?.proofLead ?? "", DEFAULT_SECTIONS.proofLead, LIMITS.sectionLead),
    bonusTitle: cleanWithDefault(str(body, "section_bonus_title"), next.sections?.bonusTitle ?? "", DEFAULT_SECTIONS.bonusTitle, LIMITS.sectionTitle),
    bonusLead: cleanWithDefault(str(body, "section_bonus_lead"), next.sections?.bonusLead ?? "", DEFAULT_SECTIONS.bonusLead, LIMITS.sectionLead),
    howTitle: cleanWithDefault(str(body, "section_how_title"), next.sections?.howTitle ?? "", DEFAULT_SECTIONS.howTitle, LIMITS.sectionTitle),
    faqTitle: cleanWithDefault(str(body, "section_faq_title"), next.sections?.faqTitle ?? "", DEFAULT_SECTIONS.faqTitle, LIMITS.sectionTitle),
    mentorTitle: cleanWithDefault(str(body, "section_mentor_title"), next.sections?.mentorTitle ?? "", DEFAULT_SECTIONS.mentorTitle, LIMITS.sectionTitle),
    mentorText: cleanWithDefault(str(body, "section_mentor_text"), next.sections?.mentorText ?? "", DEFAULT_SECTIONS.mentorText, LIMITS.mentorText),
    mentorPoint1: cleanWithDefault(str(body, "section_mentor_point1"), next.sections?.mentorPoint1 ?? "", DEFAULT_SECTIONS.mentorPoint1, LIMITS.mentorPoint),
    mentorPoint2: cleanWithDefault(str(body, "section_mentor_point2"), next.sections?.mentorPoint2 ?? "", DEFAULT_SECTIONS.mentorPoint2, LIMITS.mentorPoint),
    // Logo mentor: nama berkas unggahan diatur rute /admin/simpan;
    // form teks biasa mempertahankannya, centang reset mengosongkan
    // (= kembali logo GezyTech bawaan).
    mentorLogo:
      str(body, "section_mentor_logo_reset") === "1" ? "" : (next.sections?.mentorLogo ?? ""),
    // Logo header + favicon: pola sama seperti logo mentor.
    headerLogo:
      str(body, "section_header_logo_reset") === "1" ? "" : (next.sections?.headerLogo ?? ""),
    ctaTitle: cleanWithDefault(str(body, "section_cta_title"), next.sections?.ctaTitle ?? "", DEFAULT_SECTIONS.ctaTitle, LIMITS.sectionTitle),
    ctaText: cleanWithDefault(str(body, "section_cta_text"), next.sections?.ctaText ?? "", DEFAULT_SECTIONS.ctaText, LIMITS.sectionLead),
    costTitle: cleanWithDefault(str(body, "section_cost_title"), next.sections?.costTitle ?? "", DEFAULT_SECTIONS.costTitle, LIMITS.sectionTitle),
    costLead: cleanWithDefault(str(body, "section_cost_lead"), next.sections?.costLead ?? "", DEFAULT_SECTIONS.costLead, LIMITS.sectionLead),
    scheduleTitle: cleanWithDefault(str(body, "section_schedule_title"), next.sections?.scheduleTitle ?? "", DEFAULT_SECTIONS.scheduleTitle, LIMITS.sectionTitle),
    scheduleLead: cleanWithDefault(str(body, "section_schedule_lead"), next.sections?.scheduleLead ?? "", DEFAULT_SECTIONS.scheduleLead, LIMITS.sectionLead),
    testimonialTitle: cleanWithDefault(str(body, "section_testimonial_title"), next.sections?.testimonialTitle ?? "", DEFAULT_SECTIONS.testimonialTitle, LIMITS.sectionTitle),
  };
  // Biaya/jadwal/testimoni/legal (0.9.8): kosong/persis bawaan = bawaan keputusan.
  next.info = {
    vpsCost: cleanWithDefault(str(body, "info_vps_cost"), next.info?.vpsCost ?? "", DEFAULT_INFO.vpsCost, LIMITS.infoLine),
    domainCost: cleanWithDefault(str(body, "info_domain_cost"), next.info?.domainCost ?? "", DEFAULT_INFO.domainCost, LIMITS.infoLine),
    aiCost: cleanWithDefault(str(body, "info_ai_cost"), next.info?.aiCost ?? "", DEFAULT_INFO.aiCost, LIMITS.infoLine),
    batchPeriod: cleanWithDefault(str(body, "info_batch_period"), next.info?.batchPeriod ?? "", DEFAULT_INFO.batchPeriod, LIMITS.infoLine),
    liveSessions: cleanWithDefault(str(body, "info_live_sessions"), next.info?.liveSessions ?? "", DEFAULT_INFO.liveSessions, LIMITS.infoLine),
    sessionDuration: cleanWithDefault(str(body, "info_session_duration"), next.info?.sessionDuration ?? "", DEFAULT_INFO.sessionDuration, LIMITS.infoLine),
    recording: cleanWithDefault(str(body, "info_recording"), next.info?.recording ?? "", DEFAULT_INFO.recording, LIMITS.infoLine),
    certificate: cleanWithDefault(str(body, "info_certificate"), next.info?.certificate ?? "", DEFAULT_INFO.certificate, LIMITS.infoLine),
    testimonialText: cleanWithDefault(str(body, "info_testimonial"), next.info?.testimonialText ?? "", DEFAULT_INFO.testimonialText, LIMITS.testimonialText),
    termsText: cleanWithDefault(str(body, "info_terms"), next.info?.termsText ?? "", DEFAULT_INFO.termsText, LIMITS.legalText),
    privacyText: cleanWithDefault(str(body, "info_privacy"), next.info?.privacyText ?? "", DEFAULT_INFO.privacyText, LIMITS.legalText),
    refundText: cleanWithDefault(str(body, "info_refund"), next.info?.refundText ?? "", DEFAULT_INFO.refundText, LIMITS.legalText),
  };
  if (str(body, "hero_title") !== undefined) {
    next.hero.registrationOpen = str(body, "hero_open") === "1";
  }

  // Kartu penawaran (CRUD 0.9.3, tombol hapus 0.9.6): ubah per slug,
  // hapus lewat tombol Hapus kartu + konfirmasi (flag delete/delete_confirm),
  // tambah kartu baru. Kartu berpeserta tidak boleh dihapus keras.
  const programBySlug = new Map(next.programs.map((program) => [program.slug, program]));
  const seenSlugs = new Set<string>();
  const keptPrograms: typeof next.programs = [];
  for (let i = 0; i < 100; i += 1) {
    const prefix = `prog_${i}_`;
    const slug = str(body, `${prefix}slug`);
    if (slug === undefined) continue;
    const program = programBySlug.get(slug);
    if (!program || seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);
    if (str(body, `${prefix}delete`) === "1") {
      if (str(body, `${prefix}delete_confirm`) !== "1") {
        throw new Error(
          `Penghapusan kartu "${program.name}" belum dikonfirmasi. Klik tombol "Hapus kartu" di kanan atas kartu itu, lalu "Ya, hapus kartu ini" bila memang mau dihapus.`,
        );
      }
      if (protectedSlugs.has(slug)) {
        throw new Error(
          `Kartu "${program.name}" tidak bisa dihapus karena sudah ada peserta/pembayaran yang tercatat. Ubah status terbitnya menjadi Draf atau status pendaftarannya menjadi Belum dibuka agar tidak tampil di halaman publik.`,
        );
      }
      continue;
    }
    const statusRaw = str(body, `${prefix}status`);
    const status: ProgramStatus =
      statusRaw === "penuh" || statusRaw === "nonaktif" ? statusRaw : "aktif";
    const kindRaw = str(body, `${prefix}kind`);
    const featuresRaw = str(body, `${prefix}features`);
    const features =
      featuresRaw === undefined
        ? program.features
        : featuresRaw
            .split("\n")
            .map((line) => line.trim().slice(0, LIMITS.featureLine))
            .filter(Boolean)
            .slice(0, LIMITS.maxFeatures);
    keptPrograms.push({
      ...program,
      kind: kindRaw === "paket" || kindRaw === "mentoring" || kindRaw === "level" ? kindRaw : program.kind,
      name: clean(str(body, `${prefix}name`), program.name, LIMITS.programName) || program.name,
      tagline: clean(str(body, `${prefix}tagline`), program.tagline, LIMITS.tagline),
      description: clean(str(body, `${prefix}description`), program.description, LIMITS.description),
      features,
      price: parseMoney(str(body, `${prefix}price`), program.price),
      compareAtPrice: parseMoney(str(body, `${prefix}compare`), program.compareAtPrice),
      scheduleText: clean(str(body, `${prefix}schedule`), program.scheduleText, LIMITS.scheduleText),
      quota: parseIntOr(str(body, `${prefix}quota`), program.quota),
      status,
      published:
        str(body, `${prefix}published`) === undefined
          ? program.published
          : str(body, `${prefix}published`) === "terbitkan",
      order: parseIntOr(str(body, `${prefix}order`), program.order) ?? program.order,
      highlight: str(body, `${prefix}highlight`) === "1",
      bonusNote: clean(str(body, `${prefix}bonus`), program.bonusNote, LIMITS.bonusNote),
      bonusEligible: str(body, `${prefix}bonus_eligible`) === "1",
      classLink: cleanClassLink(str(body, `${prefix}class_link`), program.classLink ?? ""),
      lmsLink: cleanClassLink(str(body, `${prefix}lms_link`), program.lmsLink ?? ""),
    });
  }
  // Program yang tidak ikut terkirim form (mis. simpan sebagian) tetap utuh.
  for (const program of next.programs) {
    if (!seenSlugs.has(program.slug)) keptPrograms.push(program);
  }
  next.programs = keptPrograms;

  // Kartu baru dari tombol + (0.9.5): tiap kartu kosong yang dimunculkan
  // JS bernama prog_new_<n>_*, n mulai 1; nama prog_new_* lama tetap
  // diterima. Kartu baru bawaan Draf (published false) sampai admin
  // memilih Terbitkan. Kartu kosong (nama kosong) dilewati, jadi tombol
  // Batal di browser maupun kartu yang tidak diisi tidak menyimpan apa pun.
  const newPrefixes = ["prog_new_"];
  for (let n = 1; n <= 20; n += 1) newPrefixes.push(`prog_new_${n}_`);
  for (const prefix of newPrefixes) {
    const newProgramName = clean(str(body, `${prefix}name`), "", LIMITS.programName);
    if (!newProgramName) continue;
    let slug = slugify(newProgramName);
    if (next.programs.some((program) => program.slug === slug)) {
      slug = `${slug}-${randomBytes(2).toString("hex")}`;
    }
    const kindRaw = str(body, `${prefix}kind`);
    const statusRaw = str(body, `${prefix}status`);
    next.programs.push({
      slug,
      kind: kindRaw === "paket" || kindRaw === "mentoring" ? kindRaw : "level",
      name: newProgramName,
      tagline: clean(str(body, `${prefix}tagline`), "", LIMITS.tagline),
      description: clean(str(body, `${prefix}description`), "", LIMITS.description),
      features: (str(body, `${prefix}features`) ?? "")
        .split("\n")
        .map((line) => line.trim().slice(0, LIMITS.featureLine))
        .filter(Boolean)
        .slice(0, LIMITS.maxFeatures),
      price: parseMoney(str(body, `${prefix}price`), null),
      compareAtPrice: parseMoney(str(body, `${prefix}compare`), null),
      scheduleText: clean(str(body, `${prefix}schedule`), "Jadwal batch diumumkan menyusul", LIMITS.scheduleText),
      quota: parseIntOr(str(body, `${prefix}quota`), null),
      status: statusRaw === "penuh" || statusRaw === "nonaktif" ? statusRaw : "aktif",
      published: str(body, `${prefix}published`) === "terbitkan",
      order:
        parseIntOr(str(body, `${prefix}order`), null) ??
        Math.max(0, ...next.programs.map((program) => program.order)) + 1,
      highlight: str(body, `${prefix}highlight`) === "1",
      bonusNote: clean(str(body, `${prefix}bonus`), "", LIMITS.bonusNote),
      bonusEligible: str(body, `${prefix}bonus_eligible`) === "1",
      classLink: cleanClassLink(str(body, `${prefix}class_link`), ""),
      lmsLink: cleanClassLink(str(body, `${prefix}lms_link`), ""),
    });
  }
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

  if (str(body, "referral_promo_text") !== undefined) {
    const percent = parseIntOr(str(body, "referral_percent"), next.referral.percent) ?? next.referral.percent;
    const minRedeem = parseIntOr(str(body, "referral_min_redeem"), next.referral.minRedeem) ?? next.referral.minRedeem;
    const maxDiscount =
      parseIntOr(str(body, "referral_max_discount"), next.referral.maxDiscountPercent) ??
      next.referral.maxDiscountPercent;
    if (percent < 0 || percent > 100) throw new Error("Persen poin referral harus antara 0 sampai 100.");
    if (minRedeem < 0) throw new Error("Minimal penukaran poin tidak boleh negatif.");
    if (maxDiscount < 0 || maxDiscount > 100) {
      throw new Error("Potongan poin maksimal harus antara 0 sampai 100 persen.");
    }
    const promoText = clean(str(body, "referral_promo_text"), next.referral.promoText, LIMITS.referralPromoText);
    if (!promoText) throw new Error("Teks promosi referral tidak boleh kosong.");
    if (!promoText.includes("{tautan}")) {
      throw new Error("Teks promosi referral wajib memuat placeholder {tautan} agar tautan peserta ikut terbagikan.");
    }
    next.referral = { percent, minRedeem, maxDiscountPercent: maxDiscount, promoText };
  }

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

const REFERRAL_COOKIE = "gezy_ref";

function referralCookie(code: string, request: Request): string {
  const secure =
    process.env.COOKIE_SECURE === "1" || request.headers.get("x-forwarded-proto") === "https";
  return `${REFERRAL_COOKIE}=${encodeURIComponent(code)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 24 * 60 * 60}${secure ? "; Secure" : ""}`;
}

function clearReferralCookie(): string {
  return `${REFERRAL_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

/** Hitung harga final dengan kupon (bila ada). Melempar Error berbahasa Indonesia bila kupon tidak sah. */
function pricingWithCoupon(
  db: Database,
  program: Program,
  rawCoupon: string,
): { couponCode: string | null; discount: number; finalPrice: number | null } {
  const code = normalizeCouponCode(rawCoupon ?? "");
  if (!code) return { couponCode: null, discount: 0, finalPrice: program.price };
  const result = validateCoupon(db, code, program);
  if ("error" in result) throw new Error(result.error);
  return { couponCode: result.coupon.code, discount: result.discount, finalPrice: result.finalPrice };
}

export function createApp({ db, adminPassword, publicDir, uploadDir = "data/uploads/payment-proofs" }: AppOptions) {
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

  // Tautan tombol "Buka LMS" sidebar admin (0.9.7): field Tautan LMS
  // privat kartu terbit pertama yang terisi; kosong = tombol sembunyi.
  const adminLmsLink = () => firstLmsLink(getContent(db).published);
  // Logo header terbit untuk halaman admin/sertifikat yang tidak
  // membawa konten sendiri; draft hanya tampil di Isi Penawaran +
  // Pratinjau Draft.
  const publishedHeaderLogo = () => getContent(db).published.sections?.headerLogo ?? "";
  const serveUploadedLogo = async (dir: string, name: string) => {
    const base = basename(name);
    if (!/^[a-f0-9]{32}\.(png|jpg|webp)$/.test(base)) return htmlResponse(renderNotFound(), 404);
    const file = Bun.file(join(uploadDir, dir, base));
    if (!(await file.exists())) return htmlResponse(renderNotFound(), 404);
    const ext = base.split(".").pop();
    return new Response(file, {
      headers: {
        "content-type": ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg",
        "content-security-policy": "sandbox",
        "x-content-type-options": "nosniff",
        "cache-control": "public, max-age=86400",
      },
    });
  };

  const app = new Elysia()
    .get("/oauth/authorize", ({ request }) => oauth.authorize(db, request, getUserSession(db, request)?.user.id ?? null, getSession(db, request) !== null))
    .post("/oauth/token", ({ request }) => oauth.token(db, request))
    .get("/oauth/userinfo", ({ request }) => oauth.userinfo(db, request))
    .post("/oauth/verify", ({ request }) => oauth.verify(db, request))
    .get("/api/lms/directory", ({ request }) => oauth.directory(db, request))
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
    // Favicon mengikuti logo header terbit (0.10.2); halaman yang
    // tahu nama logonya menaut langsung /logo-header/<nama>, rute ini
    // menutup halaman lain (404, backup) yang menaut /favicon.svg.
    .get("/favicon.svg", async () => {
      const headerLogo = publishedHeaderLogo();
      if (/^[a-f0-9]{32}\.(png|jpg|webp)$/.test(headerLogo)) {
        const file = Bun.file(join(uploadDir, "logo-header", headerLogo));
        if (await file.exists()) {
          const ext = headerLogo.split(".").pop();
          return new Response(file, {
            headers: {
              "content-type": ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg",
              "cache-control": "no-cache",
              ...SECURITY_HEADERS,
            },
          });
        }
      }
      return new Response(Bun.file(`${publicDir}/favicon.svg`), {
        headers: { "content-type": "image/svg+xml", "cache-control": "no-cache", ...SECURITY_HEADERS },
      });
    })
    .get("/logo-gezytech.png", async () => new Response(Bun.file(`${publicDir}/logo-gezytech.png`), {
        headers: { "content-type": "image/png", "cache-control": "public, max-age=86400", ...SECURITY_HEADERS },
      }))
    .get("/logo-mentor/:name", ({ params }) => serveUploadedLogo("logo-mentor", params.name))
    .get("/logo-header/:name", ({ params }) => serveUploadedLogo("logo-header", params.name))
    .get("/syarat", ({ request }) => {
      const session = getUserSession(db, request);
      return htmlResponse(
        renderLegalPage(getContent(db).published, "syarat", { user: session?.user ?? null, csrf: session?.csrf }),
      );
    })
    .get("/privasi", ({ request }) => {
      const session = getUserSession(db, request);
      return htmlResponse(
        renderLegalPage(getContent(db).published, "privasi", { user: session?.user ?? null, csrf: session?.csrf }),
      );
    })
    .get("/refund", ({ request }) => {
      const session = getUserSession(db, request);
      return htmlResponse(
        renderLegalPage(getContent(db).published, "refund", { user: session?.user ?? null, csrf: session?.csrf }),
      );
    })
    .get("/theme-init.js", async () => {
      const file = Bun.file(`${publicDir}/theme-init.js`);
      return new Response(file, {
        headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=3600", ...SECURITY_HEADERS },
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
      const session = getUserSession(db, request);
      return htmlResponse(
        renderLanding(isAdmin ? draft : published, {
          preview: isAdmin,
          loggedIn: session !== null,
          user: session?.user ?? null,
          csrf: session?.csrf,
        }),
      );
    })
    .get("/r/:code", ({ request, params }) => {
      const referrer = getUserByReferralCode(db, params.code);
      if (!referrer || referrer.status !== "active") return redirect("/");
      recordReferralClick(db, referrer.id);
      return redirect("/", { "set-cookie": referralCookie(referrer.referral_code!, request) });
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
      const referralFromQuery = typeof query.ref === "string" ? normalizeReferralCode(query.ref) : "";
      const referralFromCookie = parseCookies(request)[REFERRAL_COOKIE] ?? "";
      return htmlResponse(
        renderDaftarForm(published, {
          selectedSlug: typeof query.level === "string" ? query.level : null,
          user: session?.user ?? null,
          csrf: session?.csrf,
          enrolledSlugs,
          quotaFullSlugs,
          referralCode: referralFromQuery || referralFromCookie,
          pointBalance: session ? pointBalance(db, session.user.id) : 0,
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
        coupon: str(form, "coupon") ?? "",
        referralCode: str(form, "referral_code") ?? parseCookies(request)[REFERRAL_COOKIE] ?? "",
        points: str(form, "points") ?? "",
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
            pointBalance: session ? pointBalance(db, session.user.id) : 0,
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
      if (!program.published) return fail("Program ini belum diterbitkan untuk pendaftaran.");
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
        ensureReferralCode(db, session.user);
        if (
          values.referralCode &&
          normalizeReferralCode(values.referralCode) === session.user.referral_code
        ) {
          return fail("Anda tidak bisa memakai kode referral sendiri untuk mendapat poin.");
        }
        if (getActiveEnrollment(db, session.user.id, program.slug)) {
          return fail("Anda sudah terdaftar pada program ini. Lihat di dashboard Anda.");
        }
        try {
          const addProgram = db.transaction(() => {
            if (
              program.quota !== null &&
              program.quota > 0 &&
              countEnrollments(db, program.slug) >= program.quota
            ) {
              throw new Error("Kuota program ini sudah penuh.");
            }
            const pricing = pricingWithCoupon(db, program, values.coupon);
            const requestedPoints = Number.parseInt(values.points || "0", 10);
            const pointsUsed = computePointsUse(
              pointBalance(db, session.user.id),
              pricing.finalPrice,
              Number.isFinite(requestedPoints) ? requestedPoints : 0,
              published.referral,
            );
            const enrollment = createEnrollment(db, {
              userId: session.user.id,
              programSlug: program.slug,
              programName: program.name,
              price: program.price,
              couponCode: pricing.couponCode,
              discountAmount: pricing.discount,
              finalPrice: pricing.finalPrice === null ? null : pricing.finalPrice - pointsUsed,
              pointsUsed,
            });
            recordPointsRedeem(db, session.user.id, enrollment.id, pointsUsed, program.name);
            notifyAdmin(db, {
              kind: "program-ditambah",
              title: "Peserta menambah program",
              body: `${session.user.nama} mendaftar ${program.name}.`,
              href: "/admin/peserta",
              dedupKey: `program-ditambah:${enrollment.id}`,
            });
          });
          addProgram();
        } catch (err) {
          return fail(err instanceof Error ? err.message : "Program gagal ditambahkan.");
        }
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

      let referrer: User | null = null;
      if (values.referralCode.trim()) {
        referrer = getUserByReferralCode(db, values.referralCode);
        if (!referrer || referrer.status !== "active") {
          return fail("Kode referral tidak ditemukan. Periksa lagi kodenya, atau kosongkan bila mendaftar sendiri.");
        }
      }
      // Kupon tidak valid: gagal sebelum akun dibuat, tidak ada akun setengah jadi.
      try {
        pricingWithCoupon(db, program, values.coupon);
      } catch (err) {
        return fail(err instanceof Error ? err.message : "Kupon tidak dapat dipakai.");
      }
      const passwordHash = await Bun.password.hash(password, { algorithm: "argon2id" });
      const createAll = db.transaction(() => {
        if (
          program.quota !== null &&
          program.quota > 0 &&
          countEnrollments(db, program.slug) >= program.quota
        ) {
          throw new Error("Kuota program ini sudah penuh.");
        }
        const pricing = pricingWithCoupon(db, program, values.coupon);
        let referralCode = generateReferralCode();
        while (getUserByReferralCode(db, referralCode)) referralCode = generateReferralCode();
        const user = createUser(db, {
          nama,
          waNormalized,
          passwordHash,
          referralCode,
          referredBy: referrer?.id ?? null,
        });
        const enrollment = createEnrollment(db, {
          userId: user.id,
          programSlug: program.slug,
          programName: program.name,
          price: program.price,
          couponCode: pricing.couponCode,
          discountAmount: pricing.discount,
          finalPrice: pricing.finalPrice,
        });
        notifyAdmin(db, {
          kind: "pendaftar-baru",
          title: "Pendaftar baru",
          body: `${nama} mendaftar ${program.name}.`,
          href: "/admin/peserta",
          dedupKey: `pendaftar-baru:${enrollment.id}`,
        });
        return user;
      });
      let user: User;
      try {
        user = createAll();
      } catch (err) {
        if (err instanceof Error && (err.message.includes("Kupon") || err.message.includes("Kuota"))) {
          return fail(err.message);
        }
        return fail("Pendaftaran gagal diproses. Nomor mungkin baru saja terdaftar, silakan coba masuk.");
      }
      const { token } = createUserSession(db, user.id);
      const headers = new Headers({
        location: "/ajak-teman?baru=1",
        ...SECURITY_HEADERS,
      });
      headers.append("set-cookie", userCookie(token, request));
      headers.append("set-cookie", clearReferralCookie());
      return new Response(null, { status: 302, headers });
    })
    .get("/masuk", ({ request, query }) => {
      const next = typeof query.next === "string" && query.next.startsWith("/oauth/authorize?") ? query.next : "";
      if (getUserSession(db, request)) return redirect(next || "/dashboard");
      const { published } = getContent(db);
      return htmlResponse(renderMasuk(published, { next }));
    })
    .post("/masuk", async ({ request, body, query }) => {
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
      const next = typeof query.next === "string" && query.next.startsWith("/oauth/authorize?") ? query.next : "/dashboard";
      return redirect(next, { "set-cookie": userCookie(token, request) });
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
              : query.pesan === "bukti-terkirim"
                ? "Bukti pembayaran terkirim dan menunggu pemeriksaan admin."
                : query.pesan === "klaim-bonus"
                  ? "Pilihan aplikasi bonus Anda tercatat. Admin akan memproses penyerahannya."
                  : undefined;
      return htmlResponse(
        renderDashboard(published, {
          user: session.user,
          enrollments: getEnrollmentsForUser(db, session.user.id),
          csrf: session.csrf,
          message,
          error: typeof query.gagal === "string" ? query.gagal.slice(0, 300) : undefined,
          proofs: latestProofsByEnrollment(db),
          claims: claimsByEnrollment(db),
          certificates: certificatesByEnrollment(db),
          referral: referralStats(db, session.user),
        }),
      );
    })
    .get("/ajak-teman", ({ request, query }) => {
      const session = getUserSession(db, request);
      if (!session) return redirect("/masuk");
      const { published } = getContent(db);
      return htmlResponse(
        renderAjakTeman(published, {
          user: session.user,
          stats: referralStats(db, session.user),
          origin: new URL(request.url).origin,
          csrf: session.csrf,
          baru: query.baru === "1",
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
            referral: referralStats(db, session.user),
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
    .get("/profil", ({ request, query }) => {
      const session = getUserSession(db, request);
      if (!session) return redirect("/masuk");
      const { published } = getContent(db);
      const message =
        query.pesan === "nama"
          ? "Nama berhasil disimpan."
          : query.pesan === "foto"
            ? "Foto profil berhasil disimpan."
            : query.pesan === "foto-hapus"
              ? "Foto profil dihapus. Avatar kembali memakai inisial nama."
              : undefined;
      return htmlResponse(
        renderProfil(published, {
          user: session.user,
          csrf: session.csrf,
          message,
          error: typeof query.gagal === "string" ? query.gagal.slice(0, 300) : undefined,
        }),
      );
    })
    .post("/profil/nama", ({ request, body }) => {
      const session = getUserSession(db, request);
      if (!session) return redirect("/masuk");
      const form = (body ?? {}) as FormBody;
      if (!originOk(request) || str(form, "csrf") !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      const nama = (str(form, "nama") ?? "").trim().slice(0, 80);
      if (nama.length < 3) {
        return redirect(`/profil?gagal=${encodeURIComponent("Nama lengkap minimal 3 karakter.")}`);
      }
      db.query("UPDATE users SET nama = ? WHERE id = ?").run(nama, session.user.id);
      return redirect("/profil?pesan=nama");
    })
    .post("/profil/foto", async ({ request, body }) => {
      const session = getUserSession(db, request);
      if (!session) return redirect("/masuk");
      const form = (body ?? {}) as Record<string, unknown>;
      const fail = (msg: string) => redirect(`/profil?gagal=${encodeURIComponent(msg)}`);
      if (!originOk(request) || form.csrf !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      const file = form.foto;
      if (!(file instanceof File)) return fail("Pilih berkas foto dulu.");
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.length === 0) return fail("Berkas foto kosong.");
      if (bytes.length > 2 * 1024 * 1024) return fail("Foto profil maksimal 2 MB. Perkecil ukuran berkas lalu unggah lagi.");
      const ext =
        bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
          ? "jpg"
          : bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
            ? "png"
            : bytes.length > 12 &&
                String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
                String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
              ? "webp"
              : null;
      if (!ext) return fail("Format foto harus JPG, PNG, atau WebP yang asli.");
      const fotoDir = join(uploadDir, "foto-profil");
      mkdirSync(fotoDir, { recursive: true });
      const storedName = `${randomBytes(16).toString("hex")}.${ext}`;
      await Bun.write(join(fotoDir, storedName), bytes);
      const oldName = session.user.photo_name;
      db.query("UPDATE users SET photo_name = ?, photo_updated_at = ? WHERE id = ?").run(
        storedName,
        new Date().toISOString(),
        session.user.id,
      );
      if (oldName) await Bun.file(join(fotoDir, basename(oldName))).delete().catch(() => {});
      return redirect("/profil?pesan=foto");
    })
    .post("/profil/foto/hapus", async ({ request, body }) => {
      const session = getUserSession(db, request);
      if (!session) return redirect("/masuk");
      const form = (body ?? {}) as FormBody;
      if (!originOk(request) || str(form, "csrf") !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      const oldName = session.user.photo_name;
      db.query("UPDATE users SET photo_name = NULL, photo_updated_at = ? WHERE id = ?").run(
        new Date().toISOString(),
        session.user.id,
      );
      if (oldName) {
        await Bun.file(join(uploadDir, "foto-profil", basename(oldName))).delete().catch(() => {});
      }
      return redirect("/profil?pesan=foto-hapus");
    })
    .get("/foto-profil/:id", async ({ request, params }) => {
      const userId = Number.parseInt(params.id, 10);
      const owner = Number.isFinite(userId) ? getUserById(db, userId) : null;
      if (!owner?.photo_name) return htmlResponse(renderNotFound(), 404);
      const isAdmin = getSession(db, request) !== null;
      const userSession = getUserSession(db, request);
      if (!isAdmin && userSession?.user.id !== owner.id) {
        return htmlResponse("Foto profil hanya bisa dilihat pemiliknya atau admin.", 403);
      }
      const file = Bun.file(join(uploadDir, "foto-profil", basename(owner.photo_name)));
      if (!(await file.exists())) return htmlResponse(renderNotFound(), 404);
      const ext = owner.photo_name.split(".").pop()?.toLowerCase();
      return new Response(file, {
        headers: {
          "content-type": ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg",
          "content-security-policy": "sandbox",
          "x-content-type-options": "nosniff",
          "cache-control": "private, max-age=3600",
        },
      });
    })
    .get("/api/notifikasi", ({ request }) => {
      const admin = getSession(db, request);
      const userSession = admin ? null : getUserSession(db, request);
      const recipient: Recipient | null = admin
        ? { kind: "admin" }
        : userSession
          ? { kind: "user", userId: userSession.user.id }
          : null;
      if (!recipient) {
        return new Response(JSON.stringify({ error: "unauthorized" }), {
          status: 401,
          headers: { "content-type": "application/json", ...SECURITY_HEADERS },
        });
      }
      return new Response(
        JSON.stringify({
          csrf: admin?.csrf ?? userSession!.csrf,
          unread: unreadCount(db, recipient),
          items: listNotifications(db, recipient).map((n) => ({
            id: n.id,
            title: n.title,
            body: n.body,
            href: n.href,
            read: n.read_at !== null,
            createdAt: n.created_at,
          })),
        }),
        { headers: { "content-type": "application/json", "cache-control": "private, no-store", ...SECURITY_HEADERS } },
      );
    })
    .post("/api/notifikasi/baca-semua", ({ request, body }) => {
      const admin = getSession(db, request);
      const userSession = admin ? null : getUserSession(db, request);
      const recipient: Recipient | null = admin
        ? { kind: "admin" }
        : userSession
          ? { kind: "user", userId: userSession.user.id }
          : null;
      const form = (body ?? {}) as FormBody;
      if (!recipient || !originOk(request) || str(form, "csrf") !== (admin?.csrf ?? userSession!.csrf)) {
        return new Response(JSON.stringify({ error: "forbidden" }), {
          status: 403,
          headers: { "content-type": "application/json", ...SECURITY_HEADERS },
        });
      }
      markAllNotificationsRead(db, recipient);
      return new Response(JSON.stringify({ ok: true, unread: 0 }), {
        headers: { "content-type": "application/json", ...SECURITY_HEADERS },
      });
    })
    .post("/api/notifikasi/:id/baca", ({ request, body, params }) => {
      const admin = getSession(db, request);
      const userSession = admin ? null : getUserSession(db, request);
      const recipient: Recipient | null = admin
        ? { kind: "admin" }
        : userSession
          ? { kind: "user", userId: userSession.user.id }
          : null;
      const form = (body ?? {}) as FormBody;
      if (!recipient || !originOk(request) || str(form, "csrf") !== (admin?.csrf ?? userSession!.csrf)) {
        return new Response(JSON.stringify({ error: "forbidden" }), {
          status: 403,
          headers: { "content-type": "application/json", ...SECURITY_HEADERS },
        });
      }
      const id = Number.parseInt(params.id, 10);
      if (Number.isFinite(id)) markNotificationRead(db, recipient, id);
      return new Response(JSON.stringify({ ok: true, unread: unreadCount(db, recipient) }), {
        headers: { "content-type": "application/json", ...SECURITY_HEADERS },
      });
    })
    .get("/admin/login", ({ request }) => {
      if (adminPassword && getSession(db, request)) return redirect("/admin");
      return htmlResponse(renderAdminLogin({ headerLogo: publishedHeaderLogo(), configured: Boolean(adminPassword) }));
    })
    .post("/admin/login", ({ request, body }) => {
      if (!adminPassword) {
        return htmlResponse(renderAdminLogin({ headerLogo: publishedHeaderLogo(), configured: false }), 503);
      }
      if (!originOk(request)) return htmlResponse(renderAdminLogin({ headerLogo: publishedHeaderLogo(), configured: true, error: "Permintaan ditolak." }), 403);
      if (loginRateLimited(request)) {
        return htmlResponse(
          renderAdminLogin({ headerLogo: publishedHeaderLogo(), configured: true, error: "Terlalu banyak percobaan masuk. Coba lagi beberapa menit lagi." }),
          429,
        );
      }
      const password = str((body ?? {}) as FormBody, "password") ?? "";
      if (!safeEqual(password, adminPassword)) {
        return htmlResponse(renderAdminLogin({ headerLogo: publishedHeaderLogo(), configured: true, error: "Kata sandi salah. Silakan coba lagi." }), 401);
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
      if (!adminPassword) return htmlResponse(renderAdminLogin({ headerLogo: publishedHeaderLogo(), configured: false }), 503);
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const { draft, draftDirty } = getContent(db);
      const message =
        query.pesan === "tersimpan"
          ? "Draft tersimpan. Periksa lewat Pratinjau, lalu Terbitkan agar pengunjung melihatnya."
          : query.pesan === "terbit"
            ? "Draft sudah diterbitkan. Halaman penawaran kini menampilkan versi terbaru."
            : undefined;
      return htmlResponse(renderAdmin(draft, { csrf: session.csrf, draftDirty, message, lmsLink: adminLmsLink() }));
    })
    .post("/admin/simpan", async ({ request, body }) => {
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const form = (body ?? {}) as FormBody;
      if (!originOk(request) || str(form, "csrf") !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      const { draft, draftDirty } = getContent(db);
      try {
        const protectedSlugs = new Set(
          (db.query("SELECT DISTINCT program_slug FROM enrollments").all() as { program_slug: string }[]).map(
            (row) => row.program_slug,
          ),
        );
        const next = applyAdminForm(draft, form, protectedSlugs);
        // Logo mentor (0.10.1) + logo header/favicon (0.10.2):
        // unggahan opsional di form yang sama, divalidasi magic bytes
        // seperti foto profil; nama acak masuk draft, jadi ikut alur
        // Pratinjau -> Terbitkan.
        const storeLogo = async (field: string, dir: string, label: string) => {
          const logoFile = (body as Record<string, unknown> | null)?.[field];
          if (!(logoFile instanceof File) || logoFile.size === 0) return null;
          const bytes = new Uint8Array(await logoFile.arrayBuffer());
          if (bytes.length > 2 * 1024 * 1024) {
            throw new Error(`${label} maksimal 2 MB. Perkecil ukuran berkas lalu unggah lagi.`);
          }
          const ext =
            bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
              ? "jpg"
              : bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
                ? "png"
                : bytes.length > 12 &&
                    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
                    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
                  ? "webp"
                  : null;
          if (!ext) throw new Error(`Format ${label.toLowerCase()} harus JPG, PNG, atau WebP yang asli.`);
          const logoDir = join(uploadDir, dir);
          mkdirSync(logoDir, { recursive: true });
          const storedName = `${randomBytes(16).toString("hex")}.${ext}`;
          await Bun.write(join(logoDir, storedName), bytes);
          return storedName;
        };
        const mentorLogoName = await storeLogo("section_mentor_logo", "logo-mentor", "Logo mentor");
        if (mentorLogoName) next.sections.mentorLogo = mentorLogoName;
        const headerLogoName = await storeLogo("section_header_logo", "logo-header", "Logo header");
        if (headerLogoName) next.sections.headerLogo = headerLogoName;
        saveDraft(db, next);
      } catch (err) {
        return htmlResponse(
          renderAdmin(draft, {
            csrf: session.csrf,
            draftDirty,
            error: err instanceof Error ? err.message : "Isian tidak sah.",
            lmsLink: adminLmsLink(),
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
      const { draft, published, draftDirty } = getContent(db);
      const draftSlugs = new Set(draft.programs.map((program) => program.slug));
      const removedProtected = published.programs.find(
        (program) =>
          !draftSlugs.has(program.slug) &&
          db.query("SELECT 1 FROM enrollments WHERE program_slug = ? LIMIT 1").get(program.slug),
      );
      if (removedProtected) {
        return htmlResponse(
          renderAdmin(draft, {
            csrf: session.csrf,
            draftDirty,
            lmsLink: adminLmsLink(),
            error: `Kartu "${removedProtected.name}" tidak bisa diterbitkan sebagai terhapus karena sudah ada peserta/pembayaran yang tercatat. Ubah status terbitnya menjadi Draf atau status pendaftarannya menjadi Belum dibuka agar tidak tampil di halaman publik.`,
          }),
          400,
        );
      }
      publishDraft(db);
      return redirect("/admin?pesan=terbit");
    })
    .get("/admin/peserta", ({ request, query }) => {
      if (!adminPassword) return htmlResponse(renderAdminLogin({ headerLogo: publishedHeaderLogo(), configured: false }), 503);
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
                : query.pesan === "lms-boleh"
                  ? "Peserta kini boleh masuk GezyLMS pelatihan."
                  : query.pesan === "lms-dilarang"
                    ? "Peserta kini tidak bisa masuk GezyLMS pelatihan; token LMS-nya dicabut."
                : query.pesan === "password-direset"
                  ? "Password peserta direset dan sesi lamanya dicabut."
                  : query.pesan === "akun-dihapus"
                    ? "Akun peserta sudah dihapus."
                    : query.pesan === "bukti-disetujui"
                      ? "Bukti pembayaran disetujui. Peserta lunas dan tautan kelas tampil di dashboardnya."
                      : query.pesan === "bukti-ditolak"
                        ? "Bukti pembayaran ditolak. Catatan Anda tampil di dashboard peserta."
                        : query.pesan === "diingatkan"
                          ? "Peserta ditandai sudah diingatkan."
                          : query.pesan === "sertifikat-terbit"
                            ? "Sertifikat diterbitkan dan tampil di dashboard peserta."
                            : query.pesan === "sertifikat-dicabut"
                              ? "Sertifikat peserta dicabut."
                              : query.pesan === "enrollment-dihapus"
                                ? "Pendaftaran program peserta dihapus. Poin yang belum lunas dikembalikan."
                                : undefined;
      const error =
        query.gagal === "password-pendek"
          ? "Password baru peserta minimal 8 karakter."
          : query.gagal === "konfirmasi"
            ? "Centang konfirmasi dulu sebelum menghapus akun peserta."
            : query.gagal === "catatan-bukti"
              ? "Isi catatan alasan penolakan bukti agar peserta tahu yang harus diperbaiki."
              : query.gagal === "sertifikat-belum-lunas"
                ? "Sertifikat hanya bisa diterbitkan untuk peserta yang sudah lunas."
                : undefined;
      return htmlResponse(
        renderAdminPeserta(published, listParticipants(db, { q: filter.q, program: filter.program, paymentStatus: filter.status }), {
          csrf: session.csrf,
          filter,
          message,
          error,
          proofs: latestProofsByEnrollment(db),
          claims: claimsByEnrollment(db),
          certificates: certificatesByEnrollment(db),
          lmsLink: adminLmsLink(),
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
      const proofMap = latestProofsByEnrollment(db);
      const claimMap = claimsByEnrollment(db);
      const certMap = certificatesByEnrollment(db);
      const lines = [
        ["nama", "nomor_wa", "program", "harga_awal", "kupon", "potongan", "poin_dipakai", "harga_final", "status_pembayaran", "status_bukti", "bonus_dipilih", "status_klaim_bonus", "nomor_sertifikat", "kode_referral", "diajak_oleh_kode", "terakhir_diingatkan", "status_program", "status_akun", "tanggal_daftar", "tanggal_lunas"].join(","),
        ...rows.map((row) =>
          [
            csvCell(row.user_nama),
            csvCell(displayWa(row.wa_normalized)),
            csvCell(row.program_name),
            csvCell(row.original_price === null ? "Konsultasi" : row.original_price),
            csvCell(row.coupon_code),
            csvCell(row.discount_amount),
            csvCell(row.points_used),
            csvCell(enrollmentFinalPrice(row) === null ? "Konsultasi" : enrollmentFinalPrice(row)),
            csvCell(row.payment_status === "paid" ? "Lunas" : "Belum lunas"),
            csvCell(proofMap.get(row.id)?.status ?? ""),
            csvCell(claimMap.get(row.id)?.bonus_name ?? ""),
            csvCell(claimMap.get(row.id)?.status ?? ""),
            csvCell(certMap.get(row.id)?.number ?? ""),
            csvCell(row.referral_code),
            csvCell(row.referrer_code),
            csvCell(row.last_reminded_at),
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
      if (Number.isFinite(enrollmentId)) {
        const before = getEnrollmentById(db, enrollmentId);
        const { published } = getContent(db);
        const tx = db.transaction(() => {
          setEnrollmentPaid(db, enrollmentId, paid);
          syncReferralReward(db, enrollmentId, published.referral);
        });
        tx();
        const after = getEnrollmentById(db, enrollmentId);
        if (before && after && paid && before.payment_status !== "paid") {
          notifyUser(db, after.user_id, {
            kind: "lunas",
            title: "Pembayaran lunas",
            body: `Program ${after.program_name} sudah lunas. Tautan kelas live dan LMS terbuka di dashboard Anda.`,
            href: "/dashboard",
            dedupKey: `lunas:${after.id}:${after.paid_at ?? ""}`,
          });
        } else if (before && after && !paid && before.payment_status === "paid") {
          notifyUser(db, after.user_id, {
            kind: "belum-lunas",
            title: "Pembayaran ditandai belum lunas",
            body: `Program ${after.program_name} ditandai belum lunas oleh admin. Hubungi admin bila ini keliru.`,
            href: "/dashboard",
            dedupKey: `belum-lunas:${after.id}:${before.paid_at ?? ""}`,
          });
        }
      }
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
    .post("/admin/peserta/akses-lms", ({ request, body }) => {
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const form = (body ?? {}) as FormBody;
      if (!originOk(request) || str(form, "csrf") !== session.csrf) return htmlResponse("Permintaan ditolak.", 403);
      const userId = Number.parseInt(str(form, "user_id") ?? "", 10);
      const boleh = str(form, "lms_access") === "1" ? 1 : 0;
      if (Number.isFinite(userId)) {
        const target = getUserById(db, userId);
        db.query("UPDATE users SET lms_access=? WHERE id=?").run(boleh, userId);
        if (!boleh) db.query("DELETE FROM oauth_tokens WHERE user_id=?").run(userId);
        if (target && target.lms_access !== boleh) {
          notifyUser(db, userId, {
            kind: boleh ? "akses-lms-dibuka" : "akses-lms-ditutup",
            title: boleh ? "Akses LMS dibuka" : "Akses LMS ditutup",
            body: boleh
              ? "Admin membuka akses LMS Anda. Silakan masuk LMS dengan akun Gezy Academy yang sama."
              : "Admin menutup akses LMS Anda. Akun Gezy Academy tetap bisa dipakai; hubungi admin untuk keterangan.",
            href: "/dashboard",
            dedupKey: `akses-lms:${userId}:${boleh}:${Date.now()}`,
          });
        }
      }
      return redirect(`/admin/peserta?pesan=${boleh ? "lms-boleh" : "lms-dilarang"}`);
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
      if (Number.isFinite(userId)) {
        const tx = db.transaction(() => {
          prepareDeleteUserReferral(db, userId);
          deleteUser(db, userId);
        });
        tx();
      }
      return redirect("/admin/peserta?pesan=akun-dihapus");
    })

    .post("/dashboard/bukti", async ({ request, body }) => {
      const session = getUserSession(db, request);
      if (!session) return redirect("/masuk");
      const form = (body ?? {}) as Record<string, unknown>;
      const fail = (msg: string) => redirect(`/dashboard?gagal=${encodeURIComponent(msg)}`);
      if (!originOk(request) || form.csrf !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      if (rateLimited(`bukti:${session.user.id}`, 10)) {
        return fail("Terlalu banyak unggahan bukti. Coba lagi beberapa menit lagi.");
      }
      const enrollmentId = Number.parseInt(String(form.enrollment_id ?? ""), 10);
      const enrollment = Number.isFinite(enrollmentId) ? getEnrollmentById(db, enrollmentId) : null;
      if (!enrollment || enrollment.user_id !== session.user.id) {
        return fail("Program tidak ditemukan di akun Anda.");
      }
      if (enrollment.payment_status === "paid") return fail("Program ini sudah lunas.");
      if (enrollmentFinalPrice(enrollment) === null) {
        return fail("Program konsultasi tidak memerlukan bukti pembayaran.");
      }
      const existing = latestProof(db, enrollment.id);
      if (existing?.status === "pending") {
        return fail("Bukti pembayaran Anda masih menunggu pemeriksaan admin.");
      }
      const file = form.proof;
      if (!(file instanceof File)) return fail("Pilih berkas bukti pembayaran dulu.");
      const bytes = new Uint8Array(await file.arrayBuffer());
      const validated = validateProofFile(file.name, file.type, bytes);
      if ("error" in validated) return fail(validated.error);
      mkdirSync(uploadDir, { recursive: true });
      const storedName = `${randomBytes(16).toString("hex")}.${validated.ext}`;
      const target = join(uploadDir, storedName);
      await Bun.write(target, validated.bytes);
      let proofId = 0;
      try {
        const inserted = db.query(
          `INSERT INTO payment_proofs
             (enrollment_id, stored_name, original_name, mime, size, status, uploaded_at)
           VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
        ).run(
          enrollment.id,
          storedName,
          basename(file.name).slice(0, 160),
          validated.mime,
          validated.bytes.length,
          new Date().toISOString(),
        );
        proofId = Number(inserted.lastInsertRowid);
      } catch {
        await Bun.file(target).delete().catch(() => {});
        return fail("Bukti gagal disimpan. Silakan coba lagi.");
      }
      notifyAdmin(db, {
        kind: "bukti-masuk",
        title: "Bukti pembayaran masuk",
        body: `${session.user.nama} mengunggah bukti pembayaran ${enrollment.program_name}.`,
        href: "/admin/peserta",
        dedupKey: `bukti-masuk:${proofId}`,
      });
      return redirect("/dashboard?pesan=bukti-terkirim");
    })
    .get("/bukti/:id", async ({ request, params }) => {
      const proofId = Number.parseInt(params.id, 10);
      const proof = Number.isFinite(proofId) ? getProof(db, proofId) : null;
      if (!proof) return htmlResponse(renderNotFound(), 404);
      const enrollment = getEnrollmentById(db, proof.enrollment_id);
      const isAdmin = getSession(db, request) !== null;
      const userSession = getUserSession(db, request);
      const isOwner = Boolean(enrollment && userSession && enrollment.user_id === userSession.user.id);
      if (!isAdmin && !isOwner) {
        return htmlResponse("Bukti pembayaran hanya bisa dilihat admin atau pemiliknya.", 403);
      }
      const file = Bun.file(join(uploadDir, basename(proof.stored_name)));
      if (!(await file.exists())) return htmlResponse(renderNotFound(), 404);
      return new Response(file, {
        headers: {
          "content-type": proof.mime,
          "content-disposition": `inline; filename="bukti-pembayaran.${basename(proof.stored_name).split(".").pop()}"`,
          "content-security-policy": "sandbox",
          "x-content-type-options": "nosniff",
          "cache-control": "private, no-store",
        },
      });
    })
    .post("/dashboard/klaim-bonus", ({ request, body }) => {
      const session = getUserSession(db, request);
      if (!session) return redirect("/masuk");
      const form = (body ?? {}) as FormBody;
      const fail = (msg: string) => redirect(`/dashboard?gagal=${encodeURIComponent(msg)}`);
      if (!originOk(request) || str(form, "csrf") !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      const enrollmentId = Number.parseInt(str(form, "enrollment_id") ?? "", 10);
      const enrollment = Number.isFinite(enrollmentId) ? getEnrollmentById(db, enrollmentId) : null;
      if (!enrollment || enrollment.user_id !== session.user.id) {
        return fail("Program tidak ditemukan di akun Anda.");
      }
      const { published } = getContent(db);
      const program = published.programs.find((p) => p.slug === enrollment.program_slug);
      if (!program?.bonusEligible) return fail("Program ini tidak termasuk bonus aplikasi.");
      if (enrollment.payment_status !== "paid") {
        return fail("Bonus aplikasi bisa dipilih setelah pembayaran lunas.");
      }
      const bonus = visibleBonus(published).find((b) => b.id === str(form, "bonus_id"));
      if (!bonus) return fail("Aplikasi bonus tidak ditemukan di katalog.");
      const existing = getClaimForEnrollment(db, enrollment.id);
      if (existing && existing.status !== "dipilih") {
        return fail("Pilihan bonus sudah terkunci karena sedang/sudah diproses admin.");
      }
      const now = new Date().toISOString();
      if (existing) {
        db.query(
          "UPDATE bonus_claims SET bonus_id = ?, bonus_name = ?, updated_at = ? WHERE id = ?",
        ).run(bonus.id, bonus.name, now, existing.id);
      } else {
        db.query(
          `INSERT INTO bonus_claims (enrollment_id, bonus_id, bonus_name, status, created_at, updated_at)
           VALUES (?, ?, ?, 'dipilih', ?, ?)`,
        ).run(enrollment.id, bonus.id, bonus.name, now, now);
      }
      notifyAdmin(db, {
        kind: "klaim-bonus",
        title: "Klaim bonus aplikasi",
        body: `${session.user.nama} memilih bonus ${bonus.name} (${enrollment.program_name}).`,
        href: "/admin/klaim-bonus",
        dedupKey: `klaim-bonus:${enrollment.id}:${bonus.id}`,
      });
      return redirect("/dashboard?pesan=klaim-bonus");
    })
    .get("/sertifikat/:code", ({ params }) => {
      const cert = getCertificateByCode(db, params.code);
      return htmlResponse(renderSertifikat(cert, publishedHeaderLogo()), cert ? 200 : 404);
    })
    .get("/admin/penghubung-lms", ({ request, query }) => {
      if (!adminPassword) return htmlResponse(renderAdminLogin({ headerLogo: publishedHeaderLogo(), configured: false }), 503);
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const cfg = oauth.oauthConfig(db);
      const row = oauth.getLmsSettings(db);
      return htmlResponse(renderAdminPenghubungLms({
        csrf: session.csrf, enabled: cfg.enabled, source: cfg.source, lmsLink: adminLmsLink(), headerLogo: publishedHeaderLogo(),
        redirectUri: row?.redirect_uri || cfg.redirects[0] || "",
        updatedAt: row?.updated_at,
        message: query.pesan === "tersimpan" ? "Alamat callback tersimpan."
          : query.pesan === "dimatikan" ? "Penghubung LMS dimatikan. Pengaturan database dihapus; bila .env masih berisi secret, penghubung kembali mengikuti .env."
          : undefined,
        error: typeof query.gagal === "string" ? query.gagal : undefined,
      }));
    })
    .post("/admin/penghubung-lms", ({ request, body }) => {
      if (!adminPassword) return htmlResponse(renderAdminLogin({ headerLogo: publishedHeaderLogo(), configured: false }), 503);
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const form = (body ?? {}) as FormBody;
      if (!originOk(request) || str(form, "csrf") !== session.csrf) return htmlResponse("Permintaan ditolak.", 403);
      const fail = (m: string) => redirect(`/admin/penghubung-lms?gagal=${encodeURIComponent(m)}`);
      const action = str(form, "action") ?? "";
      if (action === "matikan") {
        if (str(form, "konfirmasi") !== "1") return fail("Centang konfirmasi dulu sebelum mematikan penghubung.");
        oauth.disableLmsClient(db);
        return redirect("/admin/penghubung-lms?pesan=dimatikan");
      }
      const redirectUri = (str(form, "redirect_uri") ?? "").trim();
      let valid = false;
      try { valid = new URL(redirectUri).protocol === "https:"; } catch { valid = false; }
      if (!valid) return fail("Alamat callback harus URL https yang sah, mis. https://lms.gezytech.web.id/auth/callback");
      if (action === "simpan") {
        oauth.saveLmsRedirect(db, redirectUri);
        return redirect("/admin/penghubung-lms?pesan=tersimpan");
      }
      if (action === "secret") {
        if (str(form, "konfirmasi") !== "1") return fail("Centang konfirmasi dulu sebelum membuat/mengganti secret.");
        const secret = oauth.rotateLmsSecret(db, redirectUri);
        const cfg = oauth.oauthConfig(db);
        return htmlResponse(renderAdminPenghubungLms({
          csrf: session.csrf, enabled: cfg.enabled, source: cfg.source, lmsLink: adminLmsLink(), headerLogo: publishedHeaderLogo(),
          redirectUri, updatedAt: oauth.getLmsSettings(db)?.updated_at, newSecret: secret,
        }));
      }
      return fail("Aksi tidak dikenal.");
    })
    .get("/admin/backup", ({ request, query }) => {
      if (!adminPassword) return htmlResponse(renderAdminLogin({ headerLogo: publishedHeaderLogo(), configured: false }), 503);
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const msg = query.pesan === "restore-ok" ? "Restore selesai. Database kini berisi data dari berkas backup; salinan pra-restore tersimpan di samping database."
        : undefined;
      const err = typeof query.gagal === "string" ? query.gagal : undefined;
      return htmlResponse(`<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Backup & Restore — Admin Gezy Academy</title>${faviconLink(publishedHeaderLogo())}${themeInitScript()}<link rel="stylesheet" href="/styles.css?v=0.10.3"></head>
<body class="admin-body">${animatedBackground()}<header class="site-header admin-header"><a class="brand" href="/">${brandMark(publishedHeaderLogo())}<span class="brand-text">Gezy<em>Academy</em></span></a><span class="admin-title">Panel Admin — Backup & Restore</span>${bellButton()}${themeToggleButton()}<form method="post" action="/admin/logout"><input type="hidden" name="csrf" value="${session.csrf}"><button class="btn btn-ghost btn-small" type="submit">Keluar</button></form></header>
<main class="admin-main">${msg ? `<p class="form-success" role="status">${msg}</p>` : ""}${err ? `<p class="form-error" role="alert">${err}</p>` : ""}
${adminNav(session.csrf, "backup", adminLmsLink())}
<section class="admin-section"><h2>Backup</h2><p>Unduh salinan lengkap database (peserta, enrollment, pembayaran, sertifikat, kupon, referral, isi penawaran).</p>
<p><a class="btn btn-primary" href="/admin/backup/unduh">Unduh Backup Database</a></p></section>
<section class="admin-section"><h2>Restore</h2><p>Unggah berkas backup Gezy Academy. Isi database saat ini diganti isi backup; salinan pra-restore otomatis tersimpan di samping database. Sesi peserta dan admin ikut terganti.</p>
<form method="post" action="/admin/backup/restore" enctype="multipart/form-data" class="admin-form">
<input type="hidden" name="csrf" value="${session.csrf}">
<label class="form-field"><span>Berkas backup (.db)</span><input type="file" name="backup" accept=".db,.sqlite" required></label>
<label class="check-field"><input type="checkbox" name="konfirmasi" value="1" required> Saya paham isi database saat ini akan diganti isi berkas backup ini.</label>
<button class="btn btn-primary" type="submit">Restore Database</button></form></section>
</main><script src="/app.js?v=0.10.3" defer></script></body></html>`);
    })
    .get("/admin/backup/unduh", ({ request }) => {
      if (!adminPassword) return htmlResponse(renderAdminLogin({ headerLogo: publishedHeaderLogo(), configured: false }), 503);
      if (!getSession(db, request)) return redirect("/admin/login");
      const stamp = new Date().toISOString().slice(0, 19).replaceAll(/[:T]/g, "-");
      return new Response(backupBytes(db), { headers: {
        "content-type": "application/octet-stream",
        "content-disposition": `attachment; filename="gezy-academy-backup-${stamp}.db"`,
        ...SECURITY_HEADERS } });
    })
    .post("/admin/backup/restore", async ({ request, body }) => {
      if (!adminPassword) return htmlResponse(renderAdminLogin({ headerLogo: publishedHeaderLogo(), configured: false }), 503);
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const form = (body ?? {}) as Record<string, unknown>;
      if (!originOk(request) || form.csrf !== session.csrf) return htmlResponse("Permintaan ditolak.", 403);
      const fail = (m: string) => redirect(`/admin/backup?gagal=${encodeURIComponent(m)}`);
      if (form.konfirmasi !== "1") return fail("Centang konfirmasi dulu sebelum restore.");
      const file = form.backup;
      if (!(file instanceof File)) return fail("Pilih berkas backup dulu.");
      if (file.size > 100 * 1024 * 1024) return fail("Berkas backup terlalu besar (maks 100 MB).");
      try {
        restoreFromBytes(db, new Uint8Array(await file.arrayBuffer()));
      } catch (e) {
        return fail(e instanceof Error ? e.message : "Restore gagal.");
      }
      return redirect("/admin/backup?pesan=restore-ok");
    })
    .get("/admin/ringkasan", ({ request, query }) => {
      if (!adminPassword) return htmlResponse(renderAdminLogin({ headerLogo: publishedHeaderLogo(), configured: false }), 503);
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const unpaid = listParticipants(db, { paymentStatus: "unpaid" }).filter(
        (r) => enrollmentFinalPrice(r) !== null,
      );
      return htmlResponse(
        renderAdminRingkasan(adminSummary(db), unpaid, {
          csrf: session.csrf, lmsLink: adminLmsLink(), headerLogo: publishedHeaderLogo(),
          message: query.pesan === "diingatkan" ? "Peserta ditandai sudah diingatkan." : undefined,
        }),
      );
    })
    .get("/admin/kupon", ({ request, query }) => {
      if (!adminPassword) return htmlResponse(renderAdminLogin({ headerLogo: publishedHeaderLogo(), configured: false }), 503);
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const { published } = getContent(db);
      const message =
        query.pesan === "kupon-dibuat"
          ? "Kupon berhasil dibuat dan langsung bisa dipakai peserta."
          : query.pesan === "kupon-diperbarui"
            ? "Status kupon diperbarui."
            : query.pesan === "kupon-dihapus"
              ? "Kupon dihapus. Enrollment lama yang sudah memakai kupon tidak berubah."
              : undefined;
      const error =
        typeof query.gagal === "string" ? query.gagal.slice(0, 300) : undefined;
      return htmlResponse(
        renderAdminKupon(published, listCoupons(db), { csrf: session.csrf, message, error, lmsLink: adminLmsLink() }),
      );
    })
    .post("/admin/kupon", ({ request, body }) => {
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const form = (body ?? {}) as FormBody;
      if (!originOk(request) || str(form, "csrf") !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      const fail = (msg: string) => redirect(`/admin/kupon?gagal=${encodeURIComponent(msg)}`);
      const code = normalizeCouponCode(str(form, "code") ?? "");
      const kind = str(form, "kind") === "nominal" ? "nominal" : "percent";
      const value = Number.parseInt(str(form, "value") ?? "", 10);
      const quota = Number.parseInt(str(form, "quota") ?? "0", 10);
      const programSlug = (str(form, "program_slug") ?? "").trim() || null;
      const expiresAt = (str(form, "expires_at") ?? "").trim() || null;
      if (!/^[A-Z0-9][A-Z0-9_-]{2,39}$/.test(code)) {
        return fail("Kode kupon minimal 3 karakter, hanya huruf, angka, strip, atau garis bawah.");
      }
      if (!Number.isFinite(value) || value < 1) return fail("Nilai potongan harus lebih dari 0.");
      if (kind === "percent" && value > 100) return fail("Potongan persen maksimal 100%.");
      if (!Number.isFinite(quota) || quota < 0) return fail("Kuota kupon tidak sah.");
      if (expiresAt && (!/^\d{4}-\d{2}-\d{2}$/.test(expiresAt) || Number.isNaN(Date.parse(`${expiresAt}T00:00:00Z`)))) {
        return fail("Tanggal kedaluwarsa tidak sah.");
      }
      const { published } = getContent(db);
      if (programSlug && !published.programs.some((p) => p.slug === programSlug)) {
        return fail("Program tujuan kupon tidak ditemukan.");
      }
      const now = new Date().toISOString();
      try {
        db.query(
          `INSERT INTO coupons (code, kind, value, program_slug, quota, expires_at, active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        ).run(code, kind, value, programSlug, quota, expiresAt, now, now);
      } catch {
        return fail(`Kupon ${code} sudah ada. Gunakan kode lain.`);
      }
      return redirect("/admin/kupon?pesan=kupon-dibuat");
    })
    .post("/admin/kupon/status", ({ request, body }) => {
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const form = (body ?? {}) as FormBody;
      if (!originOk(request) || str(form, "csrf") !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      const id = Number.parseInt(str(form, "coupon_id") ?? "", 10);
      if (Number.isFinite(id)) {
        db.query("UPDATE coupons SET active = ?, updated_at = ? WHERE id = ?").run(
          str(form, "active") === "1" ? 1 : 0,
          new Date().toISOString(),
          id,
        );
      }
      return redirect("/admin/kupon?pesan=kupon-diperbarui");
    })
    .post("/admin/kupon/hapus", ({ request, body }) => {
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const form = (body ?? {}) as FormBody;
      if (!originOk(request) || str(form, "csrf") !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      const id = Number.parseInt(str(form, "coupon_id") ?? "", 10);
      if (Number.isFinite(id)) db.query("DELETE FROM coupons WHERE id = ?").run(id);
      return redirect("/admin/kupon?pesan=kupon-dihapus");
    })
    .get("/admin/klaim-bonus", ({ request, query }) => {
      if (!adminPassword) return htmlResponse(renderAdminLogin({ headerLogo: publishedHeaderLogo(), configured: false }), 503);
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      return htmlResponse(
        renderAdminKlaimBonus(listClaims(db), {
          csrf: session.csrf, lmsLink: adminLmsLink(), headerLogo: publishedHeaderLogo(),
          message: query.pesan === "klaim-diperbarui" ? "Status klaim bonus diperbarui." : undefined,
        }),
      );
    })
    .post("/admin/klaim-bonus/status", ({ request, body }) => {
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const form = (body ?? {}) as FormBody;
      if (!originOk(request) || str(form, "csrf") !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      const id = Number.parseInt(str(form, "claim_id") ?? "", 10);
      const statusRaw = str(form, "status");
      const status = statusRaw === "diproses" || statusRaw === "selesai" ? statusRaw : "dipilih";
      const note = (str(form, "note") ?? "").trim().slice(0, 300);
      if (Number.isFinite(id)) {
        const claim = db.query("SELECT * FROM bonus_claims WHERE id = ?").get(id) as
          | { enrollment_id: number; bonus_name: string; status: string }
          | null;
        db.query("UPDATE bonus_claims SET status = ?, admin_note = ?, updated_at = ? WHERE id = ?").run(
          status,
          note,
          new Date().toISOString(),
          id,
        );
        if (claim && claim.status !== status && status !== "dipilih") {
          const enrollment = getEnrollmentById(db, claim.enrollment_id);
          if (enrollment) {
            notifyUser(db, enrollment.user_id, {
              kind: "klaim-status",
              title: status === "selesai" ? "Bonus aplikasi selesai" : "Bonus aplikasi diproses",
              body: `Klaim bonus ${claim.bonus_name} ${status === "selesai" ? "sudah selesai diserahkan" : "sedang diproses admin"}.${note ? ` Catatan admin: ${note}` : ""}`,
              href: "/dashboard",
              dedupKey: `klaim-status:${id}:${status}`,
            });
          }
        }
      }
      return redirect("/admin/klaim-bonus?pesan=klaim-diperbarui");
    })
    .post("/admin/peserta/bukti", ({ request, body }) => {
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const form = (body ?? {}) as FormBody;
      if (!originOk(request) || str(form, "csrf") !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      const proofId = Number.parseInt(str(form, "proof_id") ?? "", 10);
      const proof = Number.isFinite(proofId) ? getProof(db, proofId) : null;
      if (!proof || proof.status !== "pending") return redirect("/admin/peserta");
      const action = str(form, "action");
      const note = (str(form, "note") ?? "").trim().slice(0, 300);
      const now = new Date().toISOString();
      if (action === "approve") {
        const { published } = getContent(db);
        const tx = db.transaction(() => {
          db.query(
            "UPDATE payment_proofs SET status = 'approved', admin_note = ?, reviewed_at = ? WHERE id = ?",
          ).run(note, now, proof.id);
          setEnrollmentPaid(db, proof.enrollment_id, true);
          syncReferralReward(db, proof.enrollment_id, published.referral);
        });
        tx();
        const after = getEnrollmentById(db, proof.enrollment_id);
        if (after) {
          notifyUser(db, after.user_id, {
            kind: "lunas",
            title: "Pembayaran lunas",
            body: `Bukti pembayaran ${after.program_name} disetujui dan program Anda lunas. Tautan kelas live dan LMS terbuka di dashboard Anda.`,
            href: "/dashboard",
            dedupKey: `lunas:${after.id}:${after.paid_at ?? ""}`,
          });
        }
        return redirect("/admin/peserta?pesan=bukti-disetujui");
      }
      if (!note) return redirect("/admin/peserta?gagal=catatan-bukti");
      db.query(
        "UPDATE payment_proofs SET status = 'rejected', admin_note = ?, reviewed_at = ? WHERE id = ?",
      ).run(note, now, proof.id);
      const rejectedEnrollment = getEnrollmentById(db, proof.enrollment_id);
      if (rejectedEnrollment) {
        notifyUser(db, rejectedEnrollment.user_id, {
          kind: "bukti-ditolak",
          title: "Bukti pembayaran belum diterima",
          body: `Bukti pembayaran ${rejectedEnrollment.program_name} belum diterima admin. Catatan: ${note} Silakan unggah bukti yang benar.`,
          href: "/dashboard",
          dedupKey: `bukti-ditolak:${proof.id}`,
        });
      }
      return redirect("/admin/peserta?pesan=bukti-ditolak");
    })
    .post("/admin/peserta/ingatkan", ({ request, body }) => {
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const form = (body ?? {}) as FormBody;
      if (!originOk(request) || str(form, "csrf") !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      const enrollmentId = Number.parseInt(str(form, "enrollment_id") ?? "", 10);
      if (Number.isFinite(enrollmentId)) {
        db.query("UPDATE enrollments SET last_reminded_at = ? WHERE id = ?").run(
          new Date().toISOString(),
          enrollmentId,
        );
      }
      return redirect(
        str(form, "back") === "ringkasan"
          ? "/admin/ringkasan?pesan=diingatkan"
          : "/admin/peserta?pesan=diingatkan",
      );
    })
    .post("/admin/peserta/sertifikat", ({ request, body }) => {
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const form = (body ?? {}) as FormBody;
      if (!originOk(request) || str(form, "csrf") !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      const enrollmentId = Number.parseInt(str(form, "enrollment_id") ?? "", 10);
      const enrollment = Number.isFinite(enrollmentId) ? getEnrollmentById(db, enrollmentId) : null;
      if (!enrollment) return redirect("/admin/peserta");
      if (str(form, "action") === "revoke") {
        const active = db
          .query("SELECT id FROM certificates WHERE enrollment_id = ? AND revoked_at IS NULL")
          .get(enrollment.id) as { id: number } | null;
        revokeCertificate(db, enrollment.id);
        if (active) {
          notifyUser(db, enrollment.user_id, {
            kind: "sertifikat-dicabut",
            title: "Sertifikat dicabut",
            body: `Sertifikat ${enrollment.program_name} dicabut oleh admin. Hubungi admin untuk keterangan.`,
            href: "/dashboard",
            dedupKey: `sertifikat-dicabut:${active.id}`,
          });
        }
        return redirect("/admin/peserta?pesan=sertifikat-dicabut");
      }
      if (enrollment.payment_status !== "paid") {
        return redirect("/admin/peserta?gagal=sertifikat-belum-lunas");
      }
      const user = getUserById(db, enrollment.user_id);
      if (!user) return redirect("/admin/peserta");
      const cert = issueCertificate(db, enrollment, user.nama);
      notifyUser(db, enrollment.user_id, {
        kind: "sertifikat-terbit",
        title: "Sertifikat terbit",
        body: `Sertifikat ${enrollment.program_name} nomor ${cert.number} sudah terbit. Klik untuk melihat dan mencetaknya.`,
        href: `/sertifikat/${cert.verify_code}`,
        dedupKey: `sertifikat-terbit:${cert.id}`,
      });
      return redirect("/admin/peserta?pesan=sertifikat-terbit");
    })
    .post("/admin/peserta/hapus-enrollment", ({ request, body }) => {
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const form = (body ?? {}) as FormBody;
      if (!originOk(request) || str(form, "csrf") !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      if (str(form, "confirm") !== "1") return redirect("/admin/peserta?gagal=konfirmasi");
      const enrollmentId = Number.parseInt(str(form, "enrollment_id") ?? "", 10);
      if (Number.isFinite(enrollmentId)) deleteEnrollment(db, enrollmentId);
      return redirect("/admin/peserta?pesan=enrollment-dihapus");
    })
    .get("/admin/referral", ({ request, query }) => {
      if (!adminPassword) return htmlResponse(renderAdminLogin({ headerLogo: publishedHeaderLogo(), configured: false }), 503);
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const { published } = getContent(db);
      const users = db
        .query("SELECT * FROM users ORDER BY nama")
        .all() as User[];
      for (const user of users) ensureReferralCode(db, user);
      const message =
        query.pesan === "reward-dibatalkan"
          ? "Reward referral dibatalkan dan poinnya ditarik sejauh belum ditukar."
          : query.pesan === "poin-disesuaikan"
            ? "Penyesuaian poin tersimpan dan terekam di riwayat peserta."
            : undefined;
      return htmlResponse(
        renderAdminReferral(
          published,
          {
            top: topReferrers(db),
            rewards: recentRewards(db),
            transactions: recentTransactions(db),
            users,
            totals: referralTotals(db),
          },
          {
            csrf: session.csrf,
            lmsLink: adminLmsLink(),
            message,
            error: typeof query.gagal === "string" ? query.gagal.slice(0, 300) : undefined,
          },
        ),
      );
    })
    .post("/admin/referral/batalkan", ({ request, body }) => {
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const form = (body ?? {}) as FormBody;
      if (!originOk(request) || str(form, "csrf") !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      const rewardId = Number.parseInt(str(form, "reward_id") ?? "", 10);
      const note = (str(form, "note") ?? "").trim().slice(0, 300);
      if (Number.isFinite(rewardId)) {
        cancelReferralReward(db, rewardId, note || "Reward dibatalkan admin.");
      }
      return redirect("/admin/referral?pesan=reward-dibatalkan");
    })
    .post("/admin/referral/sesuaikan", ({ request, body }) => {
      const session = getSession(db, request);
      if (!session) return redirect("/admin/login");
      const form = (body ?? {}) as FormBody;
      if (!originOk(request) || str(form, "csrf") !== session.csrf) {
        return htmlResponse("Permintaan ditolak.", 403);
      }
      const fail = (msg: string) => redirect(`/admin/referral?gagal=${encodeURIComponent(msg)}`);
      const userId = Number.parseInt(str(form, "user_id") ?? "", 10);
      const amount = Number.parseInt(str(form, "amount") ?? "", 10);
      const note = (str(form, "note") ?? "").trim().slice(0, 300);
      if (!Number.isFinite(userId) || !getUserById(db, userId)) return fail("Peserta tidak ditemukan.");
      if (!note) return fail("Catatan penyesuaian poin wajib diisi.");
      try {
        adjustPoints(db, userId, amount, note);
      } catch (err) {
        return fail(err instanceof Error ? err.message : "Penyesuaian poin gagal.");
      }
      return redirect("/admin/referral?pesan=poin-disesuaikan");
    })
    .onError(({ code }) => {
      if (code === "NOT_FOUND") return htmlResponse(renderNotFound(), 404);
      return htmlResponse("Terjadi kesalahan di server. Silakan coba lagi.", 500);
    });

  return app;
}
