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
    "Halo, saya {nama}. Saya baru daftar Gezy Academy, pelatihan online untuk guru dan umum: belajar memanfaatkan Muse, lalu membangun aplikasi sendiri lewat ngobrol. Ada 3 level mulai Rp75.000, online/live via GMeet, Zoom, dan LMS. Level 3 ada bonus 1 aplikasi Gezy siap pakai dan siap oprek. Daftar lewat tautan saya ya: {tautan}",
};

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
} as const;

export function seedContent(): SiteContent {
  return {
    hero: {
      badge: "Pelatihan online/live untuk guru dan umum",
      title: "Dari Ngobrol, Jadi Aplikasi.",
      subtitle:
        "Gezy Academy adalah pelatihan pemanfaatan Muse dan membangun aplikasi, dibimbing langsung dari pengalaman nyata membangun ekosistem Gezy. Belajar live lewat Google Meet/Zoom, materi dan tugas di LMS, praktik dari masalah kerja Anda sendiri.",
      ctaText: "Daftar Sekarang",
      secondaryCtaText: "Lihat Bonus Aplikasi",
      chips: ["Online/live Google Meet & Zoom", "Materi & tugas di LMS", "Untuk guru dan umum"],
      promoBanner: "Batch perdana Gezy Academy — harga perkenalan, kuota dan jadwal diumumkan menyusul.",
      registrationOpen: true,
    },
    programs: [
      {
        slug: "level-1-kenal-mahir-muse",
        kind: "level",
        name: "Level 1 — Kenal & Mahir Muse",
        tagline: "Untuk pemula yang ingin Muse jadi asisten kerja harian.",
        description:
          "Belajar cara ngobrol yang benar dengan Muse, memberi konteks, dan mengolah dokumen, foto, dan file menjadi hasil kerja yang siap pakai.",
        features: [
          "Cara memberi perintah dan konteks yang jelas",
          "Membuat surat, laporan, dan dokumen kerja",
          "Mengolah spreadsheet dan presentasi",
          "Riset dan merangkum bahan dengan cepat",
          "Menjaga keamanan data saat memakai AI",
          "Praktik: satu pekerjaan nyata Anda selesai dibantu Muse",
        ],
        price: 75000,
        compareAtPrice: null,
        scheduleText: "Jadwal batch perdana diumumkan menyusul",
        quota: null,
        status: "aktif",
        order: 1,
        highlight: false,
        bonusNote: "",
        classLink: "",
        lmsLink: "",
        bonusEligible: false,
      },
      {
        slug: "level-2-ngobrol-jadi-aplikasi",
        kind: "level",
        name: "Level 2 — Ngobrol Jadi Aplikasi",
        tagline: "Untuk yang ingin membangun aplikasi web sendiri.",
        description:
          "Dari ide menjadi aplikasi web yang online: merancang kebutuhan, membangun dengan Bun, Elysia, dan bun:sqlite, lalu menerbitkannya ke server.",
        features: [
          "Mengubah ide menjadi rencana aplikasi yang jelas",
          "Membangun aplikasi web dengan Bun + Elysia + bun:sqlite",
          "Login pengguna dan pengelolaan data (CRUD)",
          "Tampilan responsif untuk HP, tablet, dan laptop",
          "GitHub dan deploy ke VPS sampai aplikasi online",
          "Praktik: satu aplikasi Anda online dan bisa dibuka orang lain",
        ],
        price: 199000,
        compareAtPrice: null,
        scheduleText: "Jadwal batch perdana diumumkan menyusul",
        quota: null,
        status: "aktif",
        order: 2,
        highlight: false,
        bonusNote: "",
        classLink: "",
        lmsLink: "",
        bonusEligible: false,
      },
      {
        slug: "level-3-bangun-ekosistem",
        kind: "level",
        name: "Level 3 — Bangun Ekosistem",
        tagline: "Untuk yang ingin menghubungkan banyak aplikasi menjadi satu sistem.",
        description:
          "Melanjutkan aplikasi tunggal menjadi ekosistem: login terpusat (SSO), API, sinkronisasi data antar-aplikasi, keamanan, audit, dan backup, mencontoh pola ekosistem Gezy.",
        features: [
          "Login terpusat (SSO) untuk banyak aplikasi",
          "API dan sinkronisasi data antar-aplikasi",
          "Keamanan: sesi, hak akses, dan audit",
          "Backup dan perawatan aplikasi jangka panjang",
          "Praktik: rancangan ekosistem aplikasi Anda sendiri",
        ],
        price: 399000,
        compareAtPrice: null,
        scheduleText: "Jadwal batch perdana diumumkan menyusul",
        quota: null,
        status: "aktif",
        order: 3,
        highlight: false,
        bonusNote: "Bonus: pilih 1 aplikasi Gezy siap pakai dan siap oprek dari katalog bonus.",
        classLink: "",
        lmsLink: "",
        bonusEligible: true,
      },
      {
        slug: "paket-lengkap-3-level",
        kind: "paket",
        name: "Paket Lengkap 3 Level",
        tagline: "Jalur penuh dari pemula sampai membangun ekosistem.",
        description:
          "Ikuti Level 1, Level 2, dan Level 3 dalam satu paket. Bonus aplikasi Gezy dari Level 3 tetap Anda dapatkan.",
        features: [
          "Semua materi Level 1, 2, dan 3",
          "Bonus pilih 1 aplikasi Gezy siap pakai dan siap oprek",
          "Belajar live lewat Google Meet/Zoom + LMS",
          "Praktik bertahap dari pekerjaan nyata sampai aplikasi online",
        ],
        price: 499000,
        compareAtPrice: 673000,
        scheduleText: "Jadwal batch perdana diumumkan menyusul",
        quota: null,
        status: "aktif",
        order: 4,
        highlight: true,
        bonusNote: "Bonus aplikasi Gezy tetap dapat, sama seperti Level 3.",
        classLink: "",
        lmsLink: "",
        bonusEligible: true,
      },
      {
        slug: "mentoring-proyek",
        kind: "mentoring",
        name: "Mentoring Proyek / In-house",
        tagline: "Pendampingan 1-on-1 atau pelatihan khusus satu instansi.",
        description:
          "Untuk kebutuhan khusus: mendampingi proyek aplikasi Anda, atau pelatihan in-house untuk sekolah dan instansi. Materi dan jadwal disesuaikan kebutuhan.",
        features: [
          "Pendampingan proyek secara personal",
          "Materi disesuaikan masalah nyata Anda",
          "Bisa untuk individu, sekolah, atau instansi",
        ],
        price: null,
        compareAtPrice: null,
        scheduleText: "Jadwal disepakati bersama",
        quota: null,
        status: "aktif",
        order: 5,
        highlight: false,
        bonusNote: "",
        classLink: "",
        lmsLink: "",
        bonusEligible: false,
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
          "Untuk guru dan umum, termasuk yang belum bisa pemrograman. Level 1 mulai dari dasar memakai Muse, Level 2 dan 3 untuk yang ingin membangun aplikasi.",
        order: 1,
      },
      {
        id: "faq-format",
        question: "Belajarnya bagaimana?",
        answer:
          "Online dan live lewat Google Meet/Zoom bersama mentor, dengan materi dan tugas di LMS. Setiap level ada praktik dari masalah nyata peserta.",
        order: 2,
      },
      {
        id: "faq-bonus",
        question: "Bonus aplikasi Gezy itu maksudnya apa?",
        answer:
          "Peserta Level 3 dan Paket Lengkap boleh memilih 1 aplikasi dari katalog bonus Gezy Academy. Aplikasi boleh dipakai dan dioprek untuk kebutuhan sendiri atau instansinya, tidak untuk dijual ulang atau disebarluaskan source-nya. Biaya VPS dan domain ditanggung peserta, dan lisensi asal aplikasi tetap berlaku.",
        order: 3,
      },
      {
        id: "faq-mulai",
        question: "Saya pemula, mulai dari level mana?",
        answer:
          "Mulai dari Level 1. Kalau sudah terbiasa memakai Muse dan ingin langsung membangun aplikasi, Anda bisa langsung mengambil Level 2 atau Paket Lengkap.",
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
  for (const program of content.programs ?? []) {
    program.classLink = typeof program.classLink === "string" ? program.classLink : "";
    program.lmsLink = typeof program.lmsLink === "string" ? program.lmsLink : "";
    if (typeof program.bonusEligible !== "boolean") {
      // Konten lama (Fase 1-2): Level 3 dan Paket Lengkap berhak atas bonus.
      program.bonusEligible =
        program.slug === "level-3-bangun-ekosistem" || program.slug === "paket-lengkap-3-level";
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

export function visibleBonus(content: SiteContent): BonusApp[] {
  return content.bonusCatalog.filter((b) => b.visible).sort((a, b) => a.order - b.order);
}

export function sortedFaqs(content: SiteContent): Faq[] {
  return [...content.faqs].sort((a, b) => a.order - b.order);
}
