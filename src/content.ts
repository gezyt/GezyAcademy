export type ProgramKind = "level" | "paket" | "mentoring";
export type ProgramStatus = "aktif" | "nonaktif" | "penuh";

export interface Program {
  slug: string;
  kind: ProgramKind;
  name: string;
  tagline: string;
  description: string;
  features: string[];
  price: number | null;
  compareAtPrice: number | null;
  scheduleText: string;
  quota: number | null;
  status: ProgramStatus;
  /**
   * Status terbit kartu (0.9.5, kata Pak Gun 31 Des 2026): true =
   * Terbitkan, false = Draf. Publik hanya melihat kartu Terbitkan yang
   * status pendaftarannya bukan Belum dibuka. Kartu baru bawaan Draf.
   */
  published: boolean;
  order: number;
  highlight: boolean;
  bonusNote: string;
  /** Tautan privat: hanya tampil di dashboard peserta yang sudah lunas. */
  classLink: string;
  lmsLink: string;
  /** Peserta lunas program ini boleh mengklaim 1 aplikasi bonus. */
  bonusEligible: boolean;
}

export interface BonusApp {
  id: string;
  name: string;
  description: string;
  category: string;
  visible: boolean;
  order: number;
}

export interface Faq {
  id: string;
  question: string;
  answer: string;
  order: number;
}

export interface ReferralSettings {
  /** Persen poin dari harga final teman yang lunas. */
  percent: number;
  /** Minimal saldo/penukaran poin (senilai rupiah). */
  minRedeem: number;
  /** Potongan poin maksimal, persen dari harga sesudah kupon. */
  maxDiscountPercent: number;
  /** Teks promosi siap salin; placeholder {nama} dan {tautan}. */
  promoText: string;
}

export const DEFAULT_REFERRAL: ReferralSettings = {
  percent: 10,
  minRedeem: 25000,
  maxDiscountPercent: 50,
  promoText:
    "Halo, saya {nama}. Saya baru daftar Gezy Academy, pelatihan vibe-coding membuat aplikasi berbasis web untuk guru dan umum. Ada 2 penawaran mulai Rp199.000, online/live via GMeet, Zoom, dan LMS. Penawaran 2 ada bonus 1 aplikasi Gezy siap pakai dan siap oprek. Daftar lewat tautan saya ya: {tautan}",
};

/**
 * Judul + kalimat pengantar bagian-bagian landing (0.9.4, kata Pak Gun
 * 31 Des 2026). Kosong = teks bawaan DEFAULT_SECTIONS persis seperti
 * tampilan sebelumnya; admin mengisi hanya yang mau diganti.
 */
export interface SectionTexts {
  offerTitle: string;
  offerLead: string;
  problemTitle: string;
  proofTitle: string;
  proofLead: string;
  bonusTitle: string;
  bonusLead: string;
  howTitle: string;
  faqTitle: string;
  ctaTitle: string;
  ctaText: string;
}

export const DEFAULT_SECTIONS: SectionTexts = {
  offerTitle: "Pilih penawaran Anda",
  offerLead:
    "Dua penawaran saja. Belajar online/live dan praktik dari masalah nyata peserta sampai aplikasi online.",
  problemTitle: "Dari pekerjaan menumpuk, menjadi sistem yang bekerja",
  proofTitle: "Bukti nyata, bukan janji",
  proofLead:
    "Mentor membangun dan menjalankan ekosistem aplikasi Gezy yang dipakai sungguhan. Di pelatihan ini Anda belajar cara yang sama, langkah demi langkah.",
  bonusTitle: "Bonus aplikasi Gezy untuk Penawaran 2",
  bonusLead:
    "Peserta boleh memilih 1 aplikasi dari katalog bonus untuk dipakai dan dioprek. Katalog dapat berubah mengikuti kesiapan aplikasi.",
  howTitle: "Cara belajar",
  faqTitle: "Sering ditanyakan",
  ctaTitle: "Siap mulai dari ngobrol, jadi aplikasi?",
  ctaText:
    "Pilih Penawaran 1 untuk belajarnya, atau Penawaran 2 sekalian mendapat bonus 1 aplikasi Gezy siap pakai dan siap oprek.",
};

export const EMPTY_SECTIONS: SectionTexts = {
  offerTitle: "",
  offerLead: "",
  problemTitle: "",
  proofTitle: "",
  proofLead: "",
  bonusTitle: "",
  bonusLead: "",
  howTitle: "",
  faqTitle: "",
  ctaTitle: "",
  ctaText: "",
};

/** Teks bagian yang tampil: isian admin, kosong jatuh ke bawaan. */
export function resolveSections(content: SiteContent): SectionTexts {
  const raw = (content.sections ?? {}) as Partial<SectionTexts>;
  const pick = (value: unknown, fallback: string) =>
    typeof value === "string" && value.trim() !== "" ? value.trim() : fallback;
  return {
    offerTitle: pick(raw.offerTitle, DEFAULT_SECTIONS.offerTitle),
    offerLead: pick(raw.offerLead, DEFAULT_SECTIONS.offerLead),
    problemTitle: pick(raw.problemTitle, DEFAULT_SECTIONS.problemTitle),
    proofTitle: pick(raw.proofTitle, DEFAULT_SECTIONS.proofTitle),
    proofLead: pick(raw.proofLead, DEFAULT_SECTIONS.proofLead),
    bonusTitle: pick(raw.bonusTitle, DEFAULT_SECTIONS.bonusTitle),
    bonusLead: pick(raw.bonusLead, DEFAULT_SECTIONS.bonusLead),
    howTitle: pick(raw.howTitle, DEFAULT_SECTIONS.howTitle),
    faqTitle: pick(raw.faqTitle, DEFAULT_SECTIONS.faqTitle),
    ctaTitle: pick(raw.ctaTitle, DEFAULT_SECTIONS.ctaTitle),
    ctaText: pick(raw.ctaText, DEFAULT_SECTIONS.ctaText),
  };
}

export interface SiteContent {
  hero: {
    badge: string;
    title: string;
    subtitle: string;
    ctaText: string;
    /** Teks tombol kedua di hero; kosong = tombol disembunyikan. */
    secondaryCtaText: string;
    /** Chip kecil di bawah tombol hero, satu teks per chip. */
    chips: string[];
    promoBanner: string;
    registrationOpen: boolean;
  };
  programs: Program[];
  bonusCatalog: BonusApp[];
  faqs: Faq[];
  settings: {
    adminWhatsapp: string;
    paymentInfo: string;
    announcement: string;
  };
  referral: ReferralSettings;
  sections: SectionTexts;
}

export const LIMITS = {
  badge: 80,
  title: 120,
  subtitle: 320,
  ctaText: 40,
  chipLine: 60,
  maxChips: 6,
  promoBanner: 200,
  programName: 80,
  tagline: 120,
  description: 600,
  featureLine: 160,
  maxFeatures: 12,
  scheduleText: 160,
  bonusNote: 240,
  classLink: 500,
  bonusName: 80,
  bonusDescription: 400,
  category: 60,
  question: 200,
  answer: 800,
  adminWhatsapp: 30,
  paymentInfo: 600,
  announcement: 240,
  referralPromoText: 1000,
  sectionTitle: 120,
  sectionLead: 320,
} as const;

export function seedContent(): SiteContent {
  return {
    hero: {
      badge: "Pelatihan online/live untuk guru dan umum",
      title: "Dari Ngobrol, Jadi Aplikasi.",
      subtitle:
        "Gezy Academy adalah pelatihan vibe-coding membuat aplikasi berbasis web, dibimbing langsung dari pengalaman nyata membangun ekosistem Gezy. Belajar live lewat Google Meet/Zoom, materi dan tugas di LMS, praktik dari masalah kerja Anda sendiri.",
      ctaText: "Daftar Sekarang",
      secondaryCtaText: "Lihat Bonus Aplikasi",
      chips: ["Online/live Google Meet & Zoom", "Materi & tugas di LMS", "Untuk guru dan umum"],
      promoBanner: "Batch perdana Gezy Academy — harga perkenalan, kuota dan jadwal diumumkan menyusul.",
      registrationOpen: true,
    },
    programs: [
      {
        slug: "penawaran-1-vibe-coding-aplikasi-web",
        kind: "level",
        name: "Penawaran 1 — Vibe-Coding Membuat Aplikasi Berbasis Web",
        tagline: "Belajar membangun aplikasi web sendiri ala vibe-coding, dari ide sampai online.",
        description:
          "Kita jadi mandornya, AI yang menulis, kita yang memutuskan dan memeriksa. Dari rancangan, bangun, uji, sampai aplikasi terbit online dan bisa dibuka orang lain.",
        features: [
          "Cara develop aplikasi ala vibe-coding: memberi perintah yang baik dan memeriksa hasil AI",
          "Alur kerja satu aplikasi: rancangan, bangun bertahap, uji, perbaiki, terbitkan",
          "Alat yang dibutuhkan: laptop, VPS, editor, dan terminal secukupnya",
          "Akun yang harus punya: GitHub, Cloudflare, domain, VPS, dan AI",
          "Menggunakan GitHub: repo, commit, push, kunci deploy, dan riwayat perubahan",
          "Menggunakan Cloudflare: domain, DNS, subdomain, HTTPS, cache, dan proxy",
          "Stack aplikasi pilihan: Bun + Elysia + MariaDB",
          "Pasang aplikasi di VPS dengan Nginx (domain + HTTPS) dan PM2 (tetap hidup, lihat log)",
          "Praktik: satu aplikasi web Anda online",
        ],
        price: 199000,
        compareAtPrice: null,
        scheduleText: "Jadwal batch diumumkan menyusul",
        quota: null,
        status: "aktif",
        published: true,
        order: 1,
        highlight: false,
        bonusNote: "",
        classLink: "",
        lmsLink: "",
        bonusEligible: false,
      },
      {
        slug: "penawaran-2-vibe-coding-bonus-aplikasi-gezy",
        kind: "paket",
        name: "Penawaran 2 — Vibe-Coding Membuat Aplikasi Berbasis Web + Bonus 1 Aplikasi Gezy",
        tagline: "Semua isi Penawaran 1, pulang membawa bonus 1 aplikasi Gezy.",
        description:
          "Mendapat semua materi di Penawaran 1, ditambah bonus 1 aplikasi Gezy siap pakai dan siap oprek.",
        features: [
          "Semua materi Penawaran 1 — Vibe-Coding Membuat Aplikasi Berbasis Web",
          "Bonus pilih 1 aplikasi Gezy siap pakai dan siap oprek",
          "Belajar live lewat Google Meet/Zoom + LMS",
          "Praktik sampai aplikasi Anda online",
        ],
        price: 399000,
        compareAtPrice: null,
        scheduleText: "Jadwal batch diumumkan menyusul",
        quota: null,
        status: "aktif",
        published: true,
        order: 2,
        highlight: true,
        bonusNote: "Bonus: pilih 1 aplikasi Gezy siap pakai dan siap oprek dari katalog bonus.",
        classLink: "",
        lmsLink: "",
        bonusEligible: true,
      },
    ],
    bonusCatalog: [
      {
        id: "gezycbt",
        name: "GezyCBT",
        description: "Aplikasi ujian berbasis komputer (CBT) untuk sekolah, siap pakai dan siap dioprek sesuai kebutuhan.",
        category: "Ujian",
        visible: true,
        order: 1,
      },
      {
        id: "gezylms",
        name: "GezyLMS",
        description: "Learning Management System untuk kelas online: materi, tugas, dan pembelajaran jarak jauh.",
        category: "Pembelajaran",
        visible: true,
        order: 2,
      },
      {
        id: "gezyteach",
        name: "GezyTeach",
        description: "Aplikasi pendamping guru: jurnal mengajar, absensi, dan pengelolaan kelas.",
        category: "Guru",
        visible: true,
        order: 3,
      },
      {
        id: "gezylogin",
        name: "GezyLogin",
        description: "Login terpusat (SSO) dan direktori pengguna untuk menghubungkan banyak aplikasi.",
        category: "Ekosistem",
        visible: true,
        order: 4,
      },
      {
        id: "gezybrand",
        name: "GezyBrand",
        description: "Situs profil dan katalog produk untuk menampilkan layanan atau produk Anda.",
        category: "Profil & Katalog",
        visible: true,
        order: 5,
      },
    ],
    faqs: [
      {
        id: "faq-untuk-siapa",
        question: "Pelatihan ini untuk siapa?",
        answer:
          "Untuk guru dan umum, termasuk yang belum bisa pemrograman. Materinya mulai dari cara vibe-coding sampai aplikasi web Anda online.",
        order: 1,
      },
      {
        id: "faq-format",
        question: "Belajarnya bagaimana?",
        answer:
          "Online dan live lewat Google Meet/Zoom bersama mentor, dengan materi dan tugas di LMS. Ada praktik dari masalah nyata peserta sampai aplikasi online.",
        order: 2,
      },
      {
        id: "faq-bonus",
        question: "Bonus aplikasi Gezy itu maksudnya apa?",
        answer:
          "Peserta Penawaran 2 boleh memilih 1 aplikasi dari katalog bonus Gezy Academy. Aplikasi boleh dipakai dan dioprek untuk kebutuhan sendiri atau instansinya, tidak untuk dijual ulang atau disebarluaskan source-nya. Biaya VPS dan domain ditanggung peserta, dan lisensi asal aplikasi tetap berlaku.",
        order: 3,
      },
      {
        id: "faq-mulai",
        question: "Saya pemula, pilih penawaran yang mana?",
        answer:
          "Penawaran 1 cukup untuk belajar vibe-coding membuat aplikasi web. Ambil Penawaran 2 bila sekalian ingin bonus 1 aplikasi Gezy siap pakai dan siap oprek.",
        order: 4,
      },
      {
        id: "faq-resmi",
        question: "Apakah ini program resmi Meta?",
        answer:
          "Bukan. Gezy Academy adalah pelatihan independen yang mengajarkan pemanfaatan Muse berdasarkan pengalaman praktik mentor, bukan program resmi Meta.",
        order: 5,
      },
    ],
    settings: {
      adminWhatsapp: "",
      paymentInfo: "",
      announcement: "",
    },
    referral: { ...DEFAULT_REFERRAL },
    sections: { ...EMPTY_SECTIONS },
  };
}

/** Lengkapi kolom baru pada konten lama (database Fase 1) agar tidak rusak. */
export const DEFAULT_HERO_SECONDARY_CTA = "Lihat Bonus Aplikasi";
export const DEFAULT_HERO_CHIPS = [
  "Online/live Google Meet & Zoom",
  "Materi & tugas di LMS",
  "Untuk guru dan umum",
];

export function normalizeContent(content: SiteContent): SiteContent {
  // Konten lama belum punya tombol kedua & chip hero: isi bawaan yang sama
  // dengan tampilan sebelumnya. String/array kosong yang disengaja admin
  // (menyembunyikan tombol/chip) tetap dihormati.
  if (typeof content.hero.secondaryCtaText !== "string") {
    content.hero.secondaryCtaText = DEFAULT_HERO_SECONDARY_CTA;
  }
  if (!Array.isArray(content.hero.chips)) {
    content.hero.chips = [...DEFAULT_HERO_CHIPS];
  } else {
    content.hero.chips = content.hero.chips
      .filter((chip): chip is string => typeof chip === "string" && chip.trim() !== "")
      .map((chip) => chip.trim().slice(0, LIMITS.chipLine))
      .slice(0, LIMITS.maxChips);
  }
  const ref = (content.referral ?? {}) as Partial<ReferralSettings>;
  const clampInt = (value: unknown, fallback: number, min: number, max: number) =>
    typeof value === "number" && Number.isFinite(value)
      ? Math.min(max, Math.max(min, Math.floor(value)))
      : fallback;
  content.referral = {
    percent: clampInt(ref.percent, DEFAULT_REFERRAL.percent, 0, 100),
    minRedeem: clampInt(ref.minRedeem, DEFAULT_REFERRAL.minRedeem, 0, 100_000_000),
    maxDiscountPercent: clampInt(ref.maxDiscountPercent, DEFAULT_REFERRAL.maxDiscountPercent, 0, 100),
    promoText:
      typeof ref.promoText === "string" && ref.promoText.trim()
        ? ref.promoText.slice(0, LIMITS.referralPromoText)
        : DEFAULT_REFERRAL.promoText,
  };
  const rawSections = (content.sections ?? {}) as Partial<SectionTexts>;
  const cleanSection = (value: unknown, max: number) =>
    typeof value === "string" ? value.trim().slice(0, max) : "";
  content.sections = {
    offerTitle: cleanSection(rawSections.offerTitle, LIMITS.sectionTitle),
    offerLead: cleanSection(rawSections.offerLead, LIMITS.sectionLead),
    problemTitle: cleanSection(rawSections.problemTitle, LIMITS.sectionTitle),
    proofTitle: cleanSection(rawSections.proofTitle, LIMITS.sectionTitle),
    proofLead: cleanSection(rawSections.proofLead, LIMITS.sectionLead),
    bonusTitle: cleanSection(rawSections.bonusTitle, LIMITS.sectionTitle),
    bonusLead: cleanSection(rawSections.bonusLead, LIMITS.sectionLead),
    howTitle: cleanSection(rawSections.howTitle, LIMITS.sectionTitle),
    faqTitle: cleanSection(rawSections.faqTitle, LIMITS.sectionTitle),
    ctaTitle: cleanSection(rawSections.ctaTitle, LIMITS.sectionTitle),
    ctaText: cleanSection(rawSections.ctaText, LIMITS.sectionLead),
  };
  for (const program of content.programs ?? []) {
    if (typeof program.published !== "boolean") {
      // Konten lama belum punya status terbit per kartu: kartu yang dulu
      // tampil publik (Aktif/Kuota penuh) dianggap Terbitkan, kartu Belum
      // dibuka dianggap Draf, jadi tampilan publik tidak berubah.
      program.published = program.status !== "nonaktif";
    }
    program.classLink = typeof program.classLink === "string" ? program.classLink : "";
    program.lmsLink = typeof program.lmsLink === "string" ? program.lmsLink : "";
    if (typeof program.bonusEligible !== "boolean") {
      // Konten lama (Fase 1-2): Level 3 dan Paket Lengkap berhak atas bonus;
      // penawaran baru: Penawaran 2 yang berhak.
      program.bonusEligible =
        program.slug === "penawaran-2-vibe-coding-bonus-aplikasi-gezy" ||
        program.slug === "level-3-bangun-ekosistem" ||
        program.slug === "paket-lengkap-3-level";
    }
  }
  return content;
}

export function formatRupiah(value: number | null): string {
  if (value === null) return "Konsultasi";
  return "Rp" + value.toLocaleString("id-ID");
}

export function sortedPrograms(content: SiteContent): Program[] {
  return [...content.programs].sort((a, b) => a.order - b.order);
}

/**
 * Tautan LMS untuk tombol "Buka LMS" di panel admin (0.9.7): field
 * "Tautan LMS (privat)" per kartu penawaran di Isi Penawaran — sumber
 * yang sama dengan tombol peserta lunas. Alamat callback di Penghubung
 * LMS bukan tautan buka (itu alamat balik OAuth), jadi tidak dipakai.
 * Diambil yang pertama terisi menurut urutan tampil; semua kosong =
 * "" dan tombol admin disembunyikan.
 */
export function firstLmsLink(content: SiteContent): string {
  for (const program of sortedPrograms(content)) {
    const link = (program.lmsLink ?? "").trim();
    if (link) return link;
  }
  return "";
}

/**
 * Program yang tampil di halaman publik (landing + pilihan daftar):
 * hanya kartu berstatus Terbitkan (published) DAN status pendaftarannya
 * bukan Belum dibuka (nonaktif). Kartu Draf dan kartu lama Belum dibuka
 * tidak tampil; admin tetap melihat dan bisa menerbitkannya lagi.
 * "penuh" tetap tampil berlabel Kuota Penuh.
 */
export function publicPrograms(content: SiteContent): Program[] {
  return sortedPrograms(content).filter((p) => p.published && p.status !== "nonaktif");
}

export function visibleBonus(content: SiteContent): BonusApp[] {
  return content.bonusCatalog.filter((b) => b.visible).sort((a, b) => a.order - b.order);
}

export function sortedFaqs(content: SiteContent): Faq[] {
  return [...content.faqs].sort((a, b) => a.order - b.order);
}
