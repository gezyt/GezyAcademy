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
 * Judul + kalimat pengantar bagian-bagian landing (0.9.4, mentor 0.10.1, logo header 0.10.2, kata Pak Gun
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
  costTitle: string;
  costLead: string;
  scheduleTitle: string;
  scheduleLead: string;
  testimonialTitle: string;
  faqTitle: string;
  mentorTitle: string;
  mentorText: string;
  mentorPoint1: string;
  mentorPoint2: string;
  /** Nama berkas logo mentor unggahan admin; kosong = logo GezyTech bawaan. */
  mentorLogo: string;
  /** Nama berkas logo header unggahan admin; kosong = tanda G bawaan. Favicon mengikuti logo ini. */
  headerLogo: string;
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
  costTitle: "Soal biaya tambahan, biar tidak kaget di tengah jalan",
  costLead:
    "Harga penawaran adalah biaya pelatihannya. Untuk menjalankan aplikasi Anda sendiri nanti ada biaya VPS, domain, dan layanan AI yang ditanggung peserta. Estimasi kasarnya:",
  scheduleTitle: "Jadwal batch 1",
  scheduleLead:
    "Empat sesi live bersama mentor, selebihnya pendampingan dan diskusi lewat WhatsApp dan LMS sampai aplikasi Anda online.",
  testimonialTitle: "Testimoni peserta",
  faqTitle: "Sering ditanyakan",
  mentorTitle: "Belajar langsung dari PakGun",
  mentorText:
    "PakGun adalah penulis buku *Ngobrol, Jadi Aplikasi* dan pembangun ekosistem Gezy: GezyID, GezyTeach, GezyCBT, GezyLMS, dan GezyService. Pelatihan ini membagikan cara kerja yang sama dengan yang dipakai membangun aplikasi-aplikasi tersebut, dengan bahasa sehari-hari yang mudah diikuti, termasuk untuk yang belum pernah coding.",
  mentorPoint1: "Penulis buku *Ngobrol, Jadi Aplikasi*",
  mentorPoint2: "Pembangun ekosistem aplikasi Gezy yang dipakai sungguhan di sekolah",
  mentorLogo: "",
  headerLogo: "",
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
  costTitle: "",
  costLead: "",
  scheduleTitle: "",
  scheduleLead: "",
  testimonialTitle: "",
  faqTitle: "",
  mentorTitle: "",
  mentorText: "",
  mentorPoint1: "",
  mentorPoint2: "",
  mentorLogo: "",
  headerLogo: "",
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
    costTitle: pick(raw.costTitle, DEFAULT_SECTIONS.costTitle),
    costLead: pick(raw.costLead, DEFAULT_SECTIONS.costLead),
    scheduleTitle: pick(raw.scheduleTitle, DEFAULT_SECTIONS.scheduleTitle),
    scheduleLead: pick(raw.scheduleLead, DEFAULT_SECTIONS.scheduleLead),
    testimonialTitle: pick(raw.testimonialTitle, DEFAULT_SECTIONS.testimonialTitle),
    faqTitle: pick(raw.faqTitle, DEFAULT_SECTIONS.faqTitle),
    mentorTitle: pick(raw.mentorTitle, DEFAULT_SECTIONS.mentorTitle),
    mentorText: pick(raw.mentorText, DEFAULT_SECTIONS.mentorText),
    mentorPoint1: pick(raw.mentorPoint1, DEFAULT_SECTIONS.mentorPoint1),
    mentorPoint2: pick(raw.mentorPoint2, DEFAULT_SECTIONS.mentorPoint2),
    mentorLogo: typeof raw.mentorLogo === "string" ? raw.mentorLogo : "",
    headerLogo: typeof raw.headerLogo === "string" ? raw.headerLogo : "",
    ctaTitle: pick(raw.ctaTitle, DEFAULT_SECTIONS.ctaTitle),
    ctaText: pick(raw.ctaText, DEFAULT_SECTIONS.ctaText),
  };
}


/**
 * Info biaya tambahan, jadwal batch, testimoni, dan dokumen legal
 * (0.9.8, keputusan Pak Gun 31 Des 2026 dari mockup diperbarui).
 * Kosong = teks bawaan DEFAULT_INFO berisi keputusan itu; admin
 * mengisi hanya yang mau diganti di /admin Isi Penawaran.
 */
export interface InfoTexts {
  vpsCost: string;
  domainCost: string;
  aiCost: string;
  batchPeriod: string;
  liveSessions: string;
  sessionDuration: string;
  recording: string;
  certificate: string;
  testimonialText: string;
  termsText: string;
  privacyText: string;
  refundText: string;
}

export const DEFAULT_INFO: InfoTexts = {
  vpsCost: "Rp200.000–Rp1.200.000 per tahun",
  domainCost: "Rp10.000–Rp50.000 per tahun",
  aiCost: "Rp0 (gratis) – Rp400.000 per bulan, sesuai kebutuhan",
  batchPeriod: "15 Januari – 15 April 2027",
  liveSessions: "4 kali sesi live; sisanya pendampingan di WhatsApp dan LMS",
  sessionDuration: "Rata-rata 90 menit per sesi live",
  recording: "Ada, rekaman sesi live tersedia untuk peserta",
  certificate: "Ada, sertifikat untuk peserta yang menyelesaikan pelatihan",
  testimonialText:
    "Testimoni peserta pertama akan tampil di sini setelah batch perdana selesai. Kami tidak mengarang testimoni — yang tampil nanti adalah kata peserta sungguhan, dengan izin mereka.",
  termsText: [
    "Gezy Academy adalah pelatihan vibe-coding membuat aplikasi berbasis web untuk guru dan umum, diselenggarakan oleh PakGun (GezyTech). Kontak resmi penyelenggara adalah admin Gezy Academy melalui WhatsApp yang tertera di halaman ini.",
    "Batch 1 berjalan 15 Januari – 15 April 2027: 4 kali sesi live rata-rata 90 menit, selebihnya pendampingan lewat WhatsApp dan LMS. Rekaman sesi live tersedia untuk peserta, dan sertifikat diberikan kepada peserta yang menyelesaikan pelatihan.",
    "Biaya pelatihan sesuai penawaran yang dipilih saat mendaftar. Instruksi pembayaran disampaikan admin sesudah pendaftaran; akses kelas dan LMS dibuka setelah pembayaran terkonfirmasi.",
    "Peserta Penawaran 2 boleh memilih 1 aplikasi dari katalog bonus. Aplikasi bonus boleh dipakai dan dioprek untuk kebutuhan sendiri atau instansi peserta, dan disesuaikan dengan kebutuhan kelas, sekolah, atau tempat kerja. Tidak boleh dijual ulang atau menyebarluaskan source-nya. Katalog bonus dapat berubah mengikuti kesiapan aplikasi, dan lisensi asal aplikasi tetap berlaku dan disampaikan apa adanya.",
    "Biaya tambahan untuk menjalankan aplikasi peserta sendiri — VPS (estimasi Rp200.000–Rp1.200.000 per tahun), domain (Rp10.000–Rp50.000 per tahun), dan layanan AI (Rp0–Rp400.000 per bulan) — ditanggung peserta dan tidak termasuk biaya pelatihan.",
    "Gezy Academy adalah pelatihan independen dan bukan program resmi Meta. Nama dan merek lain yang disebut adalah milik pemiliknya masing-masing.",
  ].join("\n\n"),
  privacyText: [
    "Data yang dikumpulkan saat pendaftaran adalah nama, nomor WhatsApp, dan data akun yang Anda buat sendiri.",
    "Data dipakai untuk akses LMS dan kelas, info jadwal dan pendampingan, serta komunikasi pembayaran.",
    "Nomor WhatsApp peserta tidak dibagikan ke pihak lain untuk pemasaran.",
    "Peserta dapat meminta perbaikan atau penghapusan datanya dengan menghubungi admin Gezy Academy melalui WhatsApp.",
  ].join("\n\n"),
  refundText: [
    "Apabila pelatihan dibatalkan oleh penyelenggara, biaya pelatihan yang sudah dibayar dikembalikan 100%.",
    "Apabila peserta membatalkan keikutsertaannya sebelum kegiatan dimulai sama sekali, biaya pelatihan yang sudah dibayar dikembalikan 50%.",
    "Pengajuan pengembalian dana disampaikan ke admin Gezy Academy melalui WhatsApp dengan menyertakan nama dan nomor WhatsApp yang dipakai saat mendaftar.",
  ].join("\n\n"),
};

export const EMPTY_INFO: InfoTexts = {
  vpsCost: "",
  domainCost: "",
  aiCost: "",
  batchPeriod: "",
  liveSessions: "",
  sessionDuration: "",
  recording: "",
  certificate: "",
  testimonialText: "",
  termsText: "",
  privacyText: "",
  refundText: "",
};

/** Info yang tampil: isian admin, kosong jatuh ke bawaan keputusan. */
export function resolveInfo(content: SiteContent): InfoTexts {
  const raw = (content.info ?? {}) as Partial<InfoTexts>;
  const pick = (value: unknown, fallback: string) =>
    typeof value === "string" && value.trim() !== "" ? value.trim() : fallback;
  return {
    vpsCost: pick(raw.vpsCost, DEFAULT_INFO.vpsCost),
    domainCost: pick(raw.domainCost, DEFAULT_INFO.domainCost),
    aiCost: pick(raw.aiCost, DEFAULT_INFO.aiCost),
    batchPeriod: pick(raw.batchPeriod, DEFAULT_INFO.batchPeriod),
    liveSessions: pick(raw.liveSessions, DEFAULT_INFO.liveSessions),
    sessionDuration: pick(raw.sessionDuration, DEFAULT_INFO.sessionDuration),
    recording: pick(raw.recording, DEFAULT_INFO.recording),
    certificate: pick(raw.certificate, DEFAULT_INFO.certificate),
    testimonialText: pick(raw.testimonialText, DEFAULT_INFO.testimonialText),
    termsText: pick(raw.termsText, DEFAULT_INFO.termsText),
    privacyText: pick(raw.privacyText, DEFAULT_INFO.privacyText),
    refundText: pick(raw.refundText, DEFAULT_INFO.refundText),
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
  info: InfoTexts;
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
  mentorText: 600,
  mentorPoint: 160,
  infoLine: 160,
  testimonialText: 600,
  legalText: 4000,
} as const;

export function seedContent(): SiteContent {
  return {
    hero: {
      badge: "Pelatihan online/live untuk guru dan umum",
      title: "Dari Ngobrol, Jadi Aplikasi.",
      subtitle:
        "Gezy Academy adalah pelatihan vibe-coding membuat aplikasi berbasis web — contohnya CBT, LMS, administrasi pembelajaran, Blog, dan MPI — untuk guru dan umum, dibimbing langsung dari pengalaman membangun ekosistem aplikasi Gezy. Pilih Penawaran 1 (Rp199.000), atau Penawaran 2 (Rp399.000) dengan bonus 1 aplikasi Gezy.",
      ctaText: "Daftar Sekarang",
      secondaryCtaText: "Lihat Bonus Aplikasi",
      chips: ["Online/live Google Meet & Zoom", "Materi & tugas di LMS", "Untuk guru dan umum"],
      promoBanner: "Batch 1: 15 Januari – 15 April 2027 — harga perkenalan, 4 kali sesi live, sisanya pendampingan di WhatsApp dan LMS.",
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
          "Difasilitasi membuat akun Muse dan agentic AI sampai punya",
          "Praktik: satu aplikasi web Anda online, termasuk membuat jadwal KBM via vibe-coding",
        ],
        price: 199000,
        compareAtPrice: null,
        scheduleText: "Batch 1: 15 Januari – 15 April 2027 · 4x sesi live",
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
        scheduleText: "Batch 1: 15 Januari – 15 April 2027 · 4x sesi live",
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
        id: "gezyid",
        name: "GezyID",
        description: "Identitas dan login terpusat (SSO) serta direktori pengguna untuk menghubungkan banyak aplikasi Gezy.",
        category: "Ekosistem",
        visible: true,
        order: 4,
      },
      {
        id: "gezyservice",
        name: "GezyService",
        description: "Layanan aplikasi sekolah siap pakai tanpa urus server: katalog layanan, pemesanan, dan tagihan.",
        category: "Layanan",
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
      {
        id: "faq-biaya-lain",
        question: "Selain biaya pelatihan, ada biaya lain tidak?",
        answer:
          "Ada, dan kami sampaikan dari awal supaya tidak kaget: biaya VPS, domain, dan layanan AI untuk menjalankan aplikasi Anda sendiri ditanggung peserta. Estimasi kasarnya VPS Rp200.000–Rp1.200.000 per tahun, domain Rp10.000–Rp50.000 per tahun, dan layanan AI Rp0 (gratis) sampai Rp400.000 per bulan sesuai kebutuhan.",
        order: 6,
      },
      {
        id: "faq-rekaman-sertifikat",
        question: "Belajarnya lewat apa? Ada rekaman dan sertifikat?",
        answer:
          "Batch 1 berjalan 15 Januari – 15 April 2027: 4 kali sesi live lewat Google Meet/Zoom rata-rata 90 menit, selebihnya pendampingan dan diskusi di WhatsApp dan LMS. Rekaman sesi live tersedia untuk peserta, dan ada sertifikat untuk peserta yang menyelesaikan pelatihan.",
        order: 7,
      },
      {
        id: "faq-cara-membayar",
        question: "Bagaimana cara membayar dan kapan akses dibuka?",
        answer:
          "Setelah mendaftar, instruksi pembayaran disampaikan admin. Akses kelas dan LMS dibuka setelah pembayaran terkonfirmasi. Ketentuan pengembalian dana ada di halaman Kebijakan Refund di bagian bawah halaman ini.",
        order: 8,
      },
    ],
    settings: {
      adminWhatsapp: "",
      paymentInfo: "",
      announcement: "",
    },
    referral: { ...DEFAULT_REFERRAL },
    sections: { ...EMPTY_SECTIONS },
    info: { ...EMPTY_INFO },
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
    costTitle: cleanSection(rawSections.costTitle, LIMITS.sectionTitle),
    costLead: cleanSection(rawSections.costLead, LIMITS.sectionLead),
    scheduleTitle: cleanSection(rawSections.scheduleTitle, LIMITS.sectionTitle),
    scheduleLead: cleanSection(rawSections.scheduleLead, LIMITS.sectionLead),
    testimonialTitle: cleanSection(rawSections.testimonialTitle, LIMITS.sectionTitle),
    faqTitle: cleanSection(rawSections.faqTitle, LIMITS.sectionTitle),
    mentorTitle: cleanSection(rawSections.mentorTitle, LIMITS.sectionTitle),
    mentorText: cleanSection(rawSections.mentorText, LIMITS.mentorText),
    mentorPoint1: cleanSection(rawSections.mentorPoint1, LIMITS.mentorPoint),
    mentorPoint2: cleanSection(rawSections.mentorPoint2, LIMITS.mentorPoint),
    mentorLogo:
      typeof rawSections.mentorLogo === "string" &&
      /^[a-f0-9]{32}\.(png|jpg|webp)$/.test(rawSections.mentorLogo)
        ? rawSections.mentorLogo
        : "",
    headerLogo:
      typeof rawSections.headerLogo === "string" &&
      /^[a-f0-9]{32}\.(png|jpg|webp)$/.test(rawSections.headerLogo)
        ? rawSections.headerLogo
        : "",
    ctaTitle: cleanSection(rawSections.ctaTitle, LIMITS.sectionTitle),
    ctaText: cleanSection(rawSections.ctaText, LIMITS.sectionLead),
  };
  const rawInfo = (content.info ?? {}) as Partial<InfoTexts>;
  content.info = {
    vpsCost: cleanSection(rawInfo.vpsCost, LIMITS.infoLine),
    domainCost: cleanSection(rawInfo.domainCost, LIMITS.infoLine),
    aiCost: cleanSection(rawInfo.aiCost, LIMITS.infoLine),
    batchPeriod: cleanSection(rawInfo.batchPeriod, LIMITS.infoLine),
    liveSessions: cleanSection(rawInfo.liveSessions, LIMITS.infoLine),
    sessionDuration: cleanSection(rawInfo.sessionDuration, LIMITS.infoLine),
    recording: cleanSection(rawInfo.recording, LIMITS.infoLine),
    certificate: cleanSection(rawInfo.certificate, LIMITS.infoLine),
    testimonialText: cleanSection(rawInfo.testimonialText, LIMITS.testimonialText),
    termsText: cleanSection(rawInfo.termsText, LIMITS.legalText),
    privacyText: cleanSection(rawInfo.privacyText, LIMITS.legalText),
    refundText: cleanSection(rawInfo.refundText, LIMITS.legalText),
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
