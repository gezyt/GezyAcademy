import {
  formatRupiah,
  sortedFaqs,
  publicPrograms,
  resolveInfo,
  resolveSections,
  visibleBonus,
  type Program,
  type SiteContent,
} from "./content";

export function esc(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Teks admin dengan penekanan miring *...* (bagian mentor): escape dulu, baru ubah penanda. */
export function escEm(value: unknown): string {
  return esc(value).replace(/\*([^*]+)\*/g, "<em>$1</em>");
}

// Kolom kata sandi dengan tombol mata lihat/sembunyikan (SVG inline).
export function passwordInput(attrs: string): string {
  const eye = `<svg class="icon-eye" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`;
  const eyeOff = `<svg class="icon-eye-off" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" hidden><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a13.2 13.2 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.5 13.5 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/></svg>`;
  return `<span class="password-wrap"><input type="password" ${attrs}><button type="button" class="password-toggle" data-password-toggle aria-label="Lihat kata sandi" aria-pressed="false" title="Lihat kata sandi">${eye}${eyeOff}</button></span>`;
}

export function waLink(adminWhatsapp: string, text: string): string | null {
  const digits = adminWhatsapp.replace(/\D/g, "");
  if (digits.length < 9) return null;
  const normalized = digits.startsWith("0") ? "62" + digits.slice(1) : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

// Background animasi gabungan GezyBG: jaringan partikel (canvas, digerakkan
// app.js) + tiga lapis gelombang SVG bergeser parallax di bagian bawah.
// Murni dekorasi: aria-hidden, tidak menerima klik, hilang saat cetak,
// dan diam untuk pengguna prefers-reduced-motion.
export function animatedBackground(): string {
  const wave = (cls: string, y: number, amp: number) => {
    const path = `M0 ${y} q90 ${-amp} 180 0 ${"t180 0 ".repeat(15)}L2880 320 L0 320 Z`;
    return `<svg class="bg-wave ${cls}" viewBox="0 0 2880 320" preserveAspectRatio="none" aria-hidden="true"><path d="${path}"/></svg>`;
  };
  return `<div class="bg-anim" aria-hidden="true">
<canvas id="bg-particles"></canvas>
${wave("bg-wave-1", 205, 80)}
${wave("bg-wave-2", 225, 65)}
${wave("bg-wave-3", 245, 50)}
</div>`;
}

// Tema gelap/terang pola keluarga Gezy (0.9.2, kata Pak Gun 29 Des 2026):
// bawaan gelap seperti identitas Academy; pilihan pengguna tersimpan di
// localStorage dan diterapkan script kecil di head sebelum CSS dirender
// supaya tidak berkedip.
export function themeInitScript(): string {
  // Berkas terpisah, bukan inline: CSP script-src 'self' memblokir inline.
  return `<script src="/theme-init.js?v=0.10.6"></script>`;
}

export function themeToggleButton(): string {
  return `<button type="button" class="theme-toggle" data-theme-toggle aria-label="Ganti ke tema terang" aria-pressed="false" title="Ganti tema gelap/terang"><span class="theme-sun" aria-hidden="true">☀️</span><span class="theme-moon" aria-hidden="true">🌙</span></button>`;
}

const LOGO_NAME = /^[a-f0-9]{32}\.(png|jpg|webp)$/;

/** Tanda brand sudut kiri atas: logo header unggahan admin, atau G bawaan. */
export function brandMark(headerLogo = ""): string {
  return LOGO_NAME.test(headerLogo)
    ? `<img class="brand-mark brand-mark-img" src="/logo-header/${esc(headerLogo)}" alt="" width="38" height="38">`
    : `<span class="brand-mark" aria-hidden="true">G</span>`;
}

/** Favicon mengikuti logo header; kosong = favicon.svg bawaan. */
export function faviconLink(headerLogo = ""): string {
  if (!LOGO_NAME.test(headerLogo)) {
    return `<link rel="icon" type="image/svg+xml" href="/favicon.svg">`;
  }
  const ext = headerLogo.split(".").pop();
  const type = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  return `<link rel="icon" type="${type}" href="/logo-header/${esc(headerLogo)}">`;
}

export function layout(
  title: string,
  body: string,
  opts: { preview?: boolean; headerLogo?: string } = {},
): string {
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="Gezy Academy — pelatihan online/live pemanfaatan Muse dan membangun aplikasi untuk guru dan umum. Dari ngobrol, jadi aplikasi.">
${faviconLink(opts.headerLogo)}
${themeInitScript()}
<link rel="stylesheet" href="/styles.css?v=0.10.6">
</head>
<body>
${animatedBackground()}
${opts.preview ? `<div class="preview-banner">Mode pratinjau draft — pengunjung umum belum melihat perubahan ini. <a href="/admin">Kembali ke panel admin</a></div>` : ""}
${body}
<script src="/app.js?v=0.10.6" defer></script>
</body>
</html>`;
}

// Lonceng notifikasi pola keluarga Gezy (0.9.2): ikon + angka belum
// dibaca + panel daftar, diisi app.js dari /api/notifikasi. Mulai
// tersembunyi; hanya tampil bila sesi admin/peserta dikenali server.
export function bellButton(): string {
  return `<span class="bell-wrap" data-bell hidden>
    <button type="button" class="bell-btn" data-bell-btn aria-label="Notifikasi" aria-haspopup="true" aria-expanded="false" title="Notifikasi">🔔<span class="bell-badge" data-bell-badge hidden></span></button>
    <span class="bell-panel" data-bell-panel hidden role="menu" aria-label="Daftar notifikasi">
      <span class="bell-panel-head"><strong>Notifikasi</strong><button type="button" class="bell-read-all" data-bell-read-all>Tandai semua dibaca</button></span>
      <span class="bell-list" data-bell-list></span>
    </span>
  </span>`;
}

export interface HeaderUser {
  id: number;
  nama: string;
  photo_name: string | null;
  photo_updated_at: string | null;
}

export function initialsOf(nama: string): string {
  const parts = nama.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0]![0]! + (parts.length > 1 ? parts[parts.length - 1]![0]! : "")).toUpperCase();
}

export function avatarHtml(user: HeaderUser, cls = "header-avatar"): string {
  if (user.photo_name) {
    const v = encodeURIComponent(user.photo_updated_at ?? "");
    return `<span class="${cls}"><img src="/foto-profil/${user.id}?v=${v}" alt="Foto profil ${esc(user.nama)}"></span>`;
  }
  return `<span class="${cls} is-initials" aria-hidden="true">${esc(initialsOf(user.nama))}</span>`;
}

// Header situs satu-satunya untuk publik + peserta. Tombol CTA
// "Daftar Sekarang" sudut kanan atas hanya untuk pengunjung umum:
// peserta yang sudah login (apalagi sudah membayar) tidak diajak
// daftar lagi (kata Pak Gun 1 Jan 2027, 0.10.4). Karena disembunyikan
// di sini, semua halaman berheader peserta kena sekaligus: landing,
// dashboard, profil, ajak-teman, Tambah Program, halaman legal.
// Nama peserta login tampil di sebelah kanan teks GezyAcademy
// (kata Pak Gun 2 Jan 2027, kotak merah di screenshot dashboard);
// pengunjung umum tidak berubah, di HP sempit nama disembunyikan
// supaya header tidak berdesakan (avatar inisial tetap tampil).
export function header(
  content: SiteContent,
  opts: { loggedIn?: boolean; user?: HeaderUser | null } = {},
): string {
  return `<header class="site-header">
  <a class="brand" href="/">
    ${brandMark(resolveSections(content).headerLogo)}
    <span class="brand-text">Gezy<em>Academy</em></span>
  </a>
  ${opts.user ? `<a class="header-user-name" href="/profil" title="Profil saya: ${esc(opts.user.nama)}">${esc(opts.user.nama)}</a>` : ""}
  <nav class="site-nav" aria-label="Navigasi utama">
    <a href="/#level">Penawaran</a>
    <a href="/#bonus">Bonus Aplikasi</a>
    <a href="/#cara-belajar">Cara Belajar</a>
    <a href="/#faq">FAQ</a>
    ${opts.loggedIn ? `<a href="/dashboard">Dashboard Saya</a><a href="/ajak-teman">Ajak Teman</a><a href="/profil">Profil</a>` : `<a href="/masuk">Masuk</a>`}
  </nav>
  ${bellButton()}
  ${themeToggleButton()}
  ${opts.user ? `<a class="header-avatar-link" href="/profil" title="Profil saya" aria-label="Profil saya">${avatarHtml(opts.user)}</a>` : ""}
  ${opts.loggedIn || opts.user ? "" : `<a class="btn btn-primary btn-small header-cta" href="/#level">${esc(content.hero.ctaText)}</a>`}
</header>`;
}

// Shell peserta pola keluarga Gezy (0.9.2): sidebar kiri fixed di
// laptop, bar ikon bawah di HP; footer dua baris fixed di tengah.
// Sejak 0.10.3 (kata Pak Gun 1 Jan 2027: klik menu header dari
// halaman peserta membuat sidebar hilang) landing + halaman legal +
// Tambah Program ikut memakai sidebar ini bila peserta sedang login,
// karena menu header Penawaran/Bonus/Cara Belajar/FAQ mengarah ke
// bagian-bagian landing; pengunjung umum tetap tanpa sidebar.
export function participantSidebar(active: string, csrf: string): string {
  const item = (href: string, icon: string, label: string, key: string) =>
    `<a class="admin-side-item ${active === key ? "is-active" : ""}" href="${href}"><span class="admin-side-icon" aria-hidden="true">${icon}</span><span>${label}</span></a>`;
  return `<aside class="user-sidebar" aria-label="Navigasi peserta"><nav>
    ${item("/dashboard", "📚", "Program Saya", "dashboard")}
    ${item("/profil", "👤", "Profil", "profil")}
    ${item("/ajak-teman", "🤝", "Ajak Teman", "ajak-teman")}
    <button type="button" class="admin-side-item user-side-bell" data-bell-open><span class="admin-side-icon" aria-hidden="true">🔔</span><span>Notifikasi</span><span class="bell-badge user-side-badge" data-bell-badge hidden></span></button>
    <form method="post" action="/keluar" class="user-side-logout">
      <input type="hidden" name="csrf" value="${esc(csrf)}">
      <button type="submit" class="admin-side-item user-side-bell"><span class="admin-side-icon" aria-hidden="true">🚪</span><span>Keluar</span></button>
    </form>
  </nav></aside>`;
}

export function participantFooter(): string {
  return `<footer class="user-footer"><p>© 2026 GezyTech App · Dikembangkan oleh PakGun</p><p>Versi 0.10.6</p></footer>`;
}

export function footer(content: SiteContent, opts: { participant?: boolean } = {}): string {
  const wa = waLink(content.settings.adminWhatsapp, "Halo admin Gezy Academy, saya ingin bertanya tentang pelatihan.");
  return `<footer class="site-footer${opts.participant ? " participant-site-footer" : ""}">
  <div class="footer-inner">
    <div>
      <div class="brand">${brandMark(resolveSections(content).headerLogo)}<span class="brand-text">Gezy<em>Academy</em></span></div>
      <p>Pelatihan online/live pemanfaatan Muse dan membangun aplikasi, untuk guru dan umum.</p>
      <p class="footer-note">Gezy Academy adalah pelatihan independen dan bukan program resmi Meta. Muse adalah produk Meta; pelatihan ini mengajarkan pemanfaatannya berdasarkan pengalaman praktik mentor.</p>
    </div>
    <nav aria-label="Tautan footer">
      <a href="/#level">Penawaran &amp; Harga</a>
      <a href="/#bonus">Katalog Bonus</a>
      <a href="/#faq">FAQ</a>
      <a href="/syarat">Syarat &amp; Ketentuan</a>
      <a href="/privasi">Kebijakan Privasi</a>
      <a href="/refund">Kebijakan Refund</a>
      ${wa ? `<a href="${esc(wa)}" rel="noopener">Hubungi Admin via WhatsApp</a>` : ""}
      <a href="/admin">Panel Admin</a>
    </nav>
  </div>
  <div class="family-footer"><p>© 2026 GezyTech App · Dikembangkan oleh PakGun</p><p>Versi 0.10.6</p></div>
</footer>`;
}

function programButton(content: SiteContent, program: Program): string {
  if (!content.hero.registrationOpen) {
    return `<span class="btn btn-disabled" aria-disabled="true">Pendaftaran Ditutup</span>`;
  }
  if (program.status === "penuh") {
    return `<span class="btn btn-disabled" aria-disabled="true">Kuota Penuh</span>`;
  }
  if (program.status === "nonaktif") {
    return `<span class="btn btn-disabled" aria-disabled="true">Belum Dibuka</span>`;
  }
  const label = program.kind === "mentoring" ? "Konsultasi Dulu" : "Pilih Penawaran Ini";
  return `<a class="btn ${program.highlight ? "btn-primary" : "btn-ghost"}" href="/daftar?level=${encodeURIComponent(program.slug)}">${label}</a>`;
}

export function priceHtml(program: Program): string {
  if (program.price === null) {
    return `<div class="price"><span class="price-now">Konsultasi</span><span class="price-note">harga disepakati via WhatsApp</span></div>`;
  }
  const compare =
    program.compareAtPrice && program.compareAtPrice > program.price
      ? `<span class="price-compare">${esc(formatRupiah(program.compareAtPrice))}</span>
         <span class="save-badge">Hemat ${esc(formatRupiah(program.compareAtPrice - program.price))}</span>`
      : "";
  return `<div class="price">${compare}<span class="price-now">${esc(formatRupiah(program.price))}</span><span class="price-note">per peserta</span></div>`;
}

function programCard(content: SiteContent, program: Program): string {
  return `<article class="program-card glass ${program.highlight ? "is-highlight" : ""}">
    ${program.highlight ? `<div class="highlight-tag">Paling lengkap</div>` : ""}
    <h3>${esc(program.name)}</h3>
    <p class="program-tagline">${esc(program.tagline)}</p>
    ${priceHtml(program)}
    <p>${esc(program.description)}</p>
    <ul class="check-list">
      ${program.features.map((f) => `<li>${esc(f)}</li>`).join("")}
    </ul>
    ${program.bonusNote ? `<p class="bonus-note">${esc(program.bonusNote)}</p>` : ""}
    <p class="program-meta">${esc(program.scheduleText)}${program.quota ? ` · Kuota ${esc(program.quota)} peserta` : ""}</p>
    ${programButton(content, program)}
  </article>`;
}

const PROOF_APPS = [
  { name: "GezyID", desc: "Identitas dan login terpusat (SSO) serta direktori pengguna untuk seluruh aplikasi Gezy." },
  { name: "GezyTeach", desc: "Pendamping guru: jurnal mengajar, absensi, dan pengelolaan kelas." },
  { name: "GezyCBT", desc: "Ujian berbasis komputer yang dipakai untuk penilaian di sekolah." },
  { name: "GezyLMS", desc: "LMS untuk pembelajaran online: materi, tugas, dan kelas jarak jauh." },
  { name: "GezyService", desc: "Layanan aplikasi sekolah siap pakai tanpa urus server, dengan katalog dan tagihan." },
];

export function renderLanding(
  content: SiteContent,
  opts: { preview?: boolean; loggedIn?: boolean; user?: HeaderUser | null; csrf?: string } = {},
): string {
  // Peserta login: sidebar tetap tampil di landing (tujuan menu
  // header Penawaran/Bonus/Cara Belajar/FAQ), isi + footer bergeser
  // selebar sidebar. Butuh csrf sesi untuk tombol Keluar di sidebar.
  const participant = Boolean(opts.loggedIn && opts.csrf);
  const programs = publicPrograms(content);
  const mainPrograms = programs.filter((p) => p.kind !== "mentoring");
  const mentoring = programs.find((p) => p.kind === "mentoring");
  const bonus = visibleBonus(content);
  const faqs = sortedFaqs(content);
  const cheapest = mainPrograms
    .filter((p) => p.price !== null)
    .sort((a, b) => (a.price ?? 0) - (b.price ?? 0))[0];
  const wa = waLink(content.settings.adminWhatsapp, "Halo admin Gezy Academy, saya ingin bertanya tentang pelatihan.");
  const sections = resolveSections(content);
  const info = resolveInfo(content);
  // Tombol hero + penutup: peserta login tidak diajak daftar lagi,
  // labelnya "Lihat Penawaran" (tetap menuju bagian penawaran, jalan
  // Tambah Program); pengunjung umum tetap teks CTA admin (bawaan
  // "Daftar Sekarang"). Kata Pak Gun 1 Jan 2027, 0.10.5, menyusul
  // CTA header yang disembunyikan peserta di 0.10.4.
  const ctaLabel = opts.loggedIn || opts.user ? "Lihat Penawaran" : content.hero.ctaText;

  const body = `
${header(content, { loggedIn: opts.loggedIn, user: opts.user ?? null })}
${participant ? participantSidebar("", opts.csrf!) : ""}
<main${participant ? ` class="participant-page-main"` : ""}>
  ${content.settings.announcement ? `<div class="announcement">${esc(content.settings.announcement)}</div>` : ""}
  <section class="hero">
    <div class="hero-glow" aria-hidden="true"></div>
    <div class="hero-inner">
      <div class="hero-copy">
        <p class="hero-badge">${esc(content.hero.badge)}</p>
        <h1>${esc(content.hero.title)}</h1>
        <p class="hero-subtitle">${esc(content.hero.subtitle)}</p>
        ${content.hero.promoBanner ? `<p class="promo-banner">${esc(content.hero.promoBanner)}</p>` : ""}
        <div class="hero-actions">
          <a class="btn btn-primary btn-large" href="#level">${esc(ctaLabel)}</a>
          ${content.hero.secondaryCtaText ? `<a class="btn btn-ghost btn-large" href="#bonus">${esc(content.hero.secondaryCtaText)}</a>` : ""}
        </div>
        <ul class="hero-chips">
          ${content.hero.chips.map((chip) => `<li>${esc(chip)}</li>`).join("\n          ")}
          ${cheapest ? `<li>Mulai ${esc(formatRupiah(cheapest.price))}</li>` : ""}
        </ul>
      </div>
      <aside class="hero-panel glass" aria-label="Pilih penawaran pelatihan">
        <h2>${esc(sections.offerTitle)}</h2>
        <p class="hero-panel-note">Pilih jalur yang paling dekat dengan kebutuhan Anda.</p>
        <div class="hero-levels">
          ${programs
            .map(
              (p) => `<a class="hero-level ${p.highlight ? "is-highlight" : ""}" href="/daftar?level=${encodeURIComponent(p.slug)}">
                <span class="hero-level-name">${esc(p.name)}</span>
                <span class="hero-level-price">${esc(formatRupiah(p.price))}</span>
              </a>`,
            )
            .join("")}
        </div>
        <p class="hero-panel-note">Penawaran 2 mendapat bonus pilih 1 aplikasi Gezy siap pakai dan siap oprek.</p>
        ${wa ? `<a class="btn btn-wa" href="${esc(wa)}" rel="noopener">Tanya Admin via WhatsApp</a>` : ""}
      </aside>
    </div>
  </section>

  <section class="section" id="masalah">
    <div class="section-inner">
      <h2>${esc(sections.problemTitle)}</h2>
      <div class="two-col">
        <article class="glass info-card">
          <h3>Yang sering dirasakan</h3>
          <ul class="plain-list">
            <li>Pekerjaan administrasi dan dokumen menyita waktu setiap hari.</li>
            <li>Sudah dengar AI, tapi bingung mulai dari mana dan takut salah.</li>
            <li>Punya ide aplikasi untuk sekolah atau usaha, tapi tidak bisa pemrograman.</li>
            <li>Punya kebutuhan aplikasi, tapi tidak tahu alat, akun, dan cara memasangnya sampai online.</li>
          </ul>
        </article>
        <article class="glass info-card">
          <h3>Setelah ikut Gezy Academy</h3>
          <ul class="check-list">
            <li>Anda jadi mandornya: memberi perintah yang baik dan memeriksa hasil AI.</li>
            <li>GitHub, Cloudflare, domain, dan VPS tidak lagi terasa asing.</li>
            <li>Anda membangun aplikasi web sendiri sampai online.</li>
            <li>Aplikasi terpasang rapi di VPS dengan Nginx dan PM2, siap dipakai.</li>
          </ul>
        </article>
      </div>
    </div>
  </section>

  <section class="section" id="bukti">
    <div class="section-inner">
      <h2>${esc(sections.proofTitle)}</h2>
      <p class="section-lead">${esc(sections.proofLead)}</p>
      <div class="proof-grid">
        ${PROOF_APPS.map((a) => `<article class="glass proof-card"><h3>${esc(a.name)}</h3><p>${esc(a.desc)}</p></article>`).join("")}
      </div>
    </div>
  </section>

  <section class="section" id="level">
    <div class="section-inner">
      <h2>${esc(sections.offerTitle)}</h2>
      <p class="section-lead">${esc(sections.offerLead)}</p>
      <div class="program-grid">
        ${mainPrograms.map((p) => programCard(content, p)).join("")}
      </div>
      ${
        mentoring
          ? `<article class="glass mentoring-strip">
              <div>
                <h3>${esc(mentoring.name)}</h3>
                <p>${esc(mentoring.description)}</p>
                <p class="program-meta">${esc(mentoring.scheduleText)} · Harga konsultasi</p>
              </div>
              ${programButton(content, mentoring)}
            </article>`
          : ""
      }
    </div>
  </section>

  <section class="section" id="biaya-jadwal">
    <div class="section-inner">
      <div class="two-col">
        <article class="glass info-card">
          <h2>${esc(sections.costTitle)}</h2>
          <p>${esc(sections.costLead)}</p>
          <ul class="plain-list">
            <li><strong>VPS:</strong> ${esc(info.vpsCost)}</li>
            <li><strong>Domain:</strong> ${esc(info.domainCost)}</li>
            <li><strong>Layanan AI:</strong> ${esc(info.aiCost)}</li>
          </ul>
        </article>
        <article class="glass info-card">
          <h2>${esc(sections.scheduleTitle)}</h2>
          <p>${esc(sections.scheduleLead)}</p>
          <ul class="plain-list">
            <li><strong>Periode:</strong> ${esc(info.batchPeriod)}</li>
            <li><strong>Sesi live:</strong> ${esc(info.liveSessions)}</li>
            <li><strong>Durasi:</strong> ${esc(info.sessionDuration)}</li>
            <li><strong>Rekaman:</strong> ${esc(info.recording)}</li>
            <li><strong>Sertifikat:</strong> ${esc(info.certificate)}</li>
          </ul>
        </article>
      </div>
    </div>
  </section>

  <section class="section" id="bonus">
    <div class="section-inner">
      <h2>${esc(sections.bonusTitle)}</h2>
      <p class="section-lead">${esc(sections.bonusLead)}</p>
      <div class="bonus-grid">
        ${bonus
          .map(
            (b) => `<article class="glass bonus-card">
              <p class="bonus-category">${esc(b.category)}</p>
              <h3>${esc(b.name)}</h3>
              <p>${esc(b.description)}</p>
            </article>`,
          )
          .join("")}
      </div>
      <article class="glass info-card bonus-terms">
        <h3>Syarat bonus</h3>
        <div class="two-col">
          <div>
            <h4>Boleh</h4>
            <ul class="check-list">
              <li>Dipakai dan dioprek untuk keperluan sendiri atau instansi Anda.</li>
              <li>Disesuaikan dengan kebutuhan kelas, sekolah, atau tempat kerja Anda.</li>
            </ul>
          </div>
          <div>
            <h4>Tidak boleh</h4>
            <ul class="plain-list">
              <li>Dijual ulang atau menyebarluaskan source-nya.</li>
              <li>Biaya VPS dan domain untuk menjalankannya ditanggung peserta.</li>
            </ul>
          </div>
        </div>
        <p>Katalog bonus dapat berubah mengikuti kesiapan aplikasi. Lisensi asal aplikasi tetap berlaku dan disampaikan apa adanya.</p>
      </article>
    </div>
  </section>

  <section class="section" id="cara-belajar">
    <div class="section-inner">
      <h2>${esc(sections.howTitle)}</h2>
      <div class="steps-grid">
        <article class="glass step-card"><span class="step-number">1</span><h3>Live bersama mentor</h3><p>Sesi online/live lewat Google Meet atau Zoom. Anda bisa bertanya dan menunjukkan pekerjaan Anda langsung.</p></article>
        <article class="glass step-card"><span class="step-number">2</span><h3>Materi &amp; tugas di LMS</h3><p>Materi, tugas, dan pengumuman tersimpan rapi di LMS, bisa dibuka kembali kapan saja.</p></article>
        <article class="glass step-card"><span class="step-number">3</span><h3>Praktik dari masalah nyata</h3><p>Diakhiri hasil nyata: aplikasi web Anda online dan bisa dibuka orang lain.</p></article>
      </div>
    </div>
  </section>

  <section class="section" id="mentor">
    <div class="section-inner">
      <article class="glass mentor-card">
        <img class="mentor-logo" src="${sections.mentorLogo ? `/logo-mentor/${esc(sections.mentorLogo)}` : "/logo-gezytech.png?v=0.10.6"}" alt="Logo mentor" width="104" height="104">
        <div>
          <h2>${esc(sections.mentorTitle)}</h2>
          <p>${escEm(sections.mentorText)}</p>
          <ul class="check-list mentor-credentials">
            <li>${escEm(sections.mentorPoint1)}</li>
            <li>${escEm(sections.mentorPoint2)}</li>
          </ul>
        </div>
      </article>
    </div>
  </section>

  <section class="section" id="testimoni">
    <div class="section-inner narrow">
      <article class="glass info-card testimonial-card">
        <h2>${esc(sections.testimonialTitle)}</h2>
        <p>${esc(info.testimonialText)}</p>
        <p class="program-meta">Nama &amp; asal peserta: menunggu peserta pertama · Aplikasi yang berhasil dibuat: menunggu peserta pertama</p>
      </article>
    </div>
  </section>

  <section class="section" id="faq">
    <div class="section-inner narrow">
      <h2>${esc(sections.faqTitle)}</h2>
      <div class="faq-list">
        ${faqs
          .map(
            (f) => `<details class="glass faq-item"><summary>${esc(f.question)}</summary><p>${esc(f.answer)}</p></details>`,
          )
          .join("")}
      </div>
    </div>
  </section>

  <section class="section cta-section">
    <div class="section-inner">
      <article class="glass cta-card">
        <h2>${esc(sections.ctaTitle)}</h2>
        <p>${esc(sections.ctaText)}</p>
        <div class="hero-actions center">
          <a class="btn btn-primary btn-large" href="#level">${esc(ctaLabel)}</a>
          ${wa ? `<a class="btn btn-wa btn-large" href="${esc(wa)}" rel="noopener">Tanya via WhatsApp</a>` : ""}
        </div>
      </article>
    </div>
  </section>
</main>
${footer(content, { participant })}
${
  // Sticky CTA HP disembunyikan untuk peserta login: tempatnya di
  // bawah dipakai bar ikon sidebar, dan ia sudah terdaftar.
  participant
    ? ""
    : `<div class="sticky-cta">
  <div class="sticky-cta-text"><strong>Gezy Academy</strong><span>${cheapest ? `Mulai ${esc(formatRupiah(cheapest.price))}` : "Pelatihan online/live"}</span></div>
  <a class="btn btn-primary" href="#level">${esc(content.hero.ctaText)}</a>
</div>`
}`;
  return layout("Gezy Academy — Dari Ngobrol, Jadi Aplikasi", body, {
    preview: opts.preview,
    headerLogo: sections.headerLogo,
  });
}

export type LegalKind = "syarat" | "privasi" | "refund";

export function renderLegalPage(
  content: SiteContent,
  kind: LegalKind,
  opts: { user?: HeaderUser | null; csrf?: string } = {},
): string {
  // Tautan footer Syarat/Privasi/Refund dari halaman peserta: shell
  // sidebar yang sama, header tetap menu peserta (bukan "Masuk").
  const participant = Boolean(opts.user && opts.csrf);
  const info = resolveInfo(content);
  const doc =
    kind === "syarat"
      ? { title: "Syarat & Ketentuan", text: info.termsText }
      : kind === "privasi"
        ? { title: "Kebijakan Privasi", text: info.privacyText }
        : { title: "Kebijakan Refund", text: info.refundText };
  const paragraphs = doc.text
    .split(/\n\s*\n/)
    .map((para) => para.trim())
    .filter(Boolean)
    .map((para) => `<p>${esc(para)}</p>`)
    .join("");
  const body = `
${header(content, { loggedIn: participant, user: opts.user ?? null })}
${participant ? participantSidebar("", opts.csrf!) : ""}
<main${participant ? ` class="participant-page-main"` : ""}>
  <section class="section">
    <div class="section-inner narrow">
      <article class="glass info-card legal-card">
        <h1>${esc(doc.title)}</h1>
        ${paragraphs}
        <p><a href="/">← Kembali ke beranda</a></p>
      </article>
    </div>
  </section>
</main>
${footer(content, { participant })}`;
  return layout(`${doc.title} — Gezy Academy`, body, {
    headerLogo: resolveSections(content).headerLogo,
  });
}

export function renderNotFound(): string {
  const body = `<main class="daftar-main"><div class="daftar-inner">
    <article class="glass daftar-card">
      <h1>Halaman tidak ditemukan</h1>
      <p>Halaman yang Anda tuju tidak ada atau sudah dipindahkan.</p>
      <a class="btn btn-primary btn-large" href="/">Kembali ke Beranda</a>
    </article>
  </div></main>`;
  return layout("Tidak Ditemukan — Gezy Academy", body);
}
