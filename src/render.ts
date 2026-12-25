import {
  formatRupiah,
  sortedFaqs,
  sortedPrograms,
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

export function waLink(adminWhatsapp: string, text: string): string | null {
  const digits = adminWhatsapp.replace(/\D/g, "");
  if (digits.length < 9) return null;
  const normalized = digits.startsWith("0") ? "62" + digits.slice(1) : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

function layout(title: string, body: string, opts: { preview?: boolean } = {}): string {
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="Gezy Academy — pelatihan online/live pemanfaatan Muse dan membangun aplikasi untuk guru dan umum. Dari ngobrol, jadi aplikasi.">
<link rel="stylesheet" href="/styles.css">
</head>
<body>
${opts.preview ? `<div class="preview-banner">Mode pratinjau draft — pengunjung umum belum melihat perubahan ini. <a href="/admin">Kembali ke panel admin</a></div>` : ""}
${body}
<script src="/app.js" defer></script>
</body>
</html>`;
}

function header(content: SiteContent): string {
  return `<header class="site-header">
  <a class="brand" href="/">
    <span class="brand-mark" aria-hidden="true">G</span>
    <span class="brand-text">Gezy<em>Academy</em></span>
  </a>
  <nav class="site-nav" aria-label="Navigasi utama">
    <a href="/#level">Level</a>
    <a href="/#bonus">Bonus Aplikasi</a>
    <a href="/#cara-belajar">Cara Belajar</a>
    <a href="/#faq">FAQ</a>
  </nav>
  <a class="btn btn-primary btn-small header-cta" href="/#level">${esc(content.hero.ctaText)}</a>
</header>`;
}

function footer(content: SiteContent): string {
  const wa = waLink(content.settings.adminWhatsapp, "Halo admin Gezy Academy, saya ingin bertanya tentang pelatihan.");
  return `<footer class="site-footer">
  <div class="footer-inner">
    <div>
      <div class="brand"><span class="brand-mark" aria-hidden="true">G</span><span class="brand-text">Gezy<em>Academy</em></span></div>
      <p>Pelatihan online/live pemanfaatan Muse dan membangun aplikasi, untuk guru dan umum.</p>
      <p class="footer-note">Gezy Academy adalah pelatihan independen dan bukan program resmi Meta. Muse adalah produk Meta; pelatihan ini mengajarkan pemanfaatannya berdasarkan pengalaman praktik mentor.</p>
    </div>
    <nav aria-label="Tautan footer">
      <a href="/#level">Level &amp; Harga</a>
      <a href="/#bonus">Katalog Bonus</a>
      <a href="/#faq">FAQ</a>
      ${wa ? `<a href="${esc(wa)}" rel="noopener">Hubungi Admin via WhatsApp</a>` : ""}
      <a href="/admin">Panel Admin</a>
    </nav>
  </div>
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
  const label = program.kind === "mentoring" ? "Konsultasi Dulu" : "Pilih Level Ini";
  return `<a class="btn ${program.highlight ? "btn-primary" : "btn-ghost"}" href="/daftar?level=${encodeURIComponent(program.slug)}">${label}</a>`;
}

function priceHtml(program: Program): string {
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
  { name: "GezyLogin", desc: "Login terpusat (SSO) dan direktori pengguna untuk seluruh aplikasi Gezy." },
  { name: "GezyTeach", desc: "Pendamping guru: jurnal mengajar, absensi, dan pengelolaan kelas." },
  { name: "GezyCBT", desc: "Ujian berbasis komputer yang dipakai untuk penilaian di sekolah." },
  { name: "GezyKBM", desc: "LMS untuk pembelajaran online: materi, tugas, dan kelas jarak jauh." },
  { name: "GezyBrand", desc: "Situs profil dan katalog produk dengan panel admin sendiri." },
];

export function renderLanding(content: SiteContent, opts: { preview?: boolean } = {}): string {
  const programs = sortedPrograms(content);
  const mainPrograms = programs.filter((p) => p.kind !== "mentoring");
  const mentoring = programs.find((p) => p.kind === "mentoring");
  const bonus = visibleBonus(content);
  const faqs = sortedFaqs(content);
  const cheapest = mainPrograms
    .filter((p) => p.price !== null)
    .sort((a, b) => (a.price ?? 0) - (b.price ?? 0))[0];
  const wa = waLink(content.settings.adminWhatsapp, "Halo admin Gezy Academy, saya ingin bertanya tentang pelatihan.");

  const body = `
${header(content)}
<main>
  ${content.settings.announcement ? `<div class="announcement">${esc(content.settings.announcement)}</div>` : ""}
  <section class="hero">
    <canvas id="particles" aria-hidden="true"></canvas>
    <div class="hero-glow" aria-hidden="true"></div>
    <div class="hero-inner">
      <div class="hero-copy">
        <p class="hero-badge">${esc(content.hero.badge)}</p>
        <h1>${esc(content.hero.title)}</h1>
        <p class="hero-subtitle">${esc(content.hero.subtitle)}</p>
        ${content.hero.promoBanner ? `<p class="promo-banner">${esc(content.hero.promoBanner)}</p>` : ""}
        <div class="hero-actions">
          <a class="btn btn-primary btn-large" href="#level">${esc(content.hero.ctaText)}</a>
          <a class="btn btn-ghost btn-large" href="#bonus">Lihat Bonus Aplikasi</a>
        </div>
        <ul class="hero-chips">
          <li>Online/live Google Meet &amp; Zoom</li>
          <li>Materi &amp; tugas di LMS</li>
          <li>Untuk guru dan umum</li>
          ${cheapest ? `<li>Mulai ${esc(formatRupiah(cheapest.price))}</li>` : ""}
        </ul>
      </div>
      <aside class="hero-panel glass" aria-label="Pilih level pelatihan">
        <h2>Mulai dari level mana?</h2>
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
        <p class="hero-panel-note">Level 3 dan Paket Lengkap mendapat bonus pilih 1 aplikasi Gezy siap pakai dan siap oprek.</p>
        ${wa ? `<a class="btn btn-wa" href="${esc(wa)}" rel="noopener">Tanya Admin via WhatsApp</a>` : ""}
      </aside>
    </div>
  </section>

  <section class="section" id="masalah">
    <div class="section-inner">
      <h2>Dari pekerjaan menumpuk, menjadi sistem yang bekerja</h2>
      <div class="two-col">
        <article class="glass info-card">
          <h3>Yang sering dirasakan</h3>
          <ul class="plain-list">
            <li>Pekerjaan administrasi dan dokumen menyita waktu setiap hari.</li>
            <li>Sudah dengar AI, tapi bingung mulai dari mana dan takut salah.</li>
            <li>Punya ide aplikasi untuk sekolah atau usaha, tapi tidak bisa pemrograman.</li>
            <li>Aplikasi yang ada berdiri sendiri-sendiri, data harus diisi berulang kali.</li>
          </ul>
        </article>
        <article class="glass info-card">
          <h3>Setelah ikut Gezy Academy</h3>
          <ul class="check-list">
            <li>Muse menjadi asisten kerja yang memahami konteks Anda.</li>
            <li>Dokumen, laporan, dan spreadsheet selesai jauh lebih cepat.</li>
            <li>Anda membangun aplikasi web sendiri sampai online.</li>
            <li>Aplikasi terhubung menjadi ekosistem dengan login terpusat.</li>
          </ul>
        </article>
      </div>
    </div>
  </section>

  <section class="section" id="bukti">
    <div class="section-inner">
      <h2>Bukti nyata, bukan janji</h2>
      <p class="section-lead">Mentor membangun dan menjalankan ekosistem aplikasi Gezy yang dipakai sungguhan. Di pelatihan ini Anda belajar cara yang sama, langkah demi langkah.</p>
      <div class="proof-grid">
        ${PROOF_APPS.map((a) => `<article class="glass proof-card"><h3>${esc(a.name)}</h3><p>${esc(a.desc)}</p></article>`).join("")}
      </div>
    </div>
  </section>

  <section class="section" id="level">
    <div class="section-inner">
      <h2>Pilih level Anda</h2>
      <p class="section-lead">Harga batch perdana. Setiap level belajar online/live dan ada praktik dari masalah nyata peserta.</p>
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

  <section class="section" id="bonus">
    <div class="section-inner">
      <h2>Bonus aplikasi Gezy untuk Level 3 &amp; Paket Lengkap</h2>
      <p class="section-lead">Peserta boleh memilih 1 aplikasi dari katalog bonus untuk dipakai dan dioprek. Katalog dapat berubah mengikuti kesiapan aplikasi.</p>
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
        <h3>Syarat bonus, ringkas</h3>
        <ul class="plain-list">
          <li>Aplikasi boleh dipakai dan dioprek untuk kebutuhan sendiri atau instansi peserta.</li>
          <li>Tidak boleh dijual ulang atau menyebarluaskan source-nya.</li>
          <li>Biaya VPS dan domain ditanggung peserta.</li>
          <li>Lisensi asal aplikasi tetap berlaku dan disampaikan apa adanya.</li>
        </ul>
      </article>
    </div>
  </section>

  <section class="section" id="cara-belajar">
    <div class="section-inner">
      <h2>Cara belajar</h2>
      <div class="steps-grid">
        <article class="glass step-card"><span class="step-number">1</span><h3>Live bersama mentor</h3><p>Sesi online/live lewat Google Meet atau Zoom. Anda bisa bertanya dan menunjukkan pekerjaan Anda langsung.</p></article>
        <article class="glass step-card"><span class="step-number">2</span><h3>Materi &amp; tugas di LMS</h3><p>Materi, tugas, dan pengumuman tersimpan rapi di LMS, bisa dibuka kembali kapan saja.</p></article>
        <article class="glass step-card"><span class="step-number">3</span><h3>Praktik dari masalah nyata</h3><p>Setiap level diakhiri hasil nyata: pekerjaan selesai, aplikasi online, sampai rancangan ekosistem.</p></article>
      </div>
    </div>
  </section>

  <section class="section" id="mentor">
    <div class="section-inner">
      <article class="glass mentor-card">
        <div class="mentor-avatar" aria-hidden="true">PG</div>
        <div>
          <h2>Belajar langsung dari PakGun</h2>
          <p>PakGun adalah penulis buku <em>Ngobrol, Jadi Aplikasi</em> dan pembangun ekosistem Gezy: GezyLogin, GezyTeach, GezyCBT, GezyKBM, dan GezyBrand. Pelatihan ini membagikan cara kerja yang sama dengan yang dipakai membangun aplikasi-aplikasi tersebut, dengan bahasa sehari-hari yang mudah diikuti.</p>
        </div>
      </article>
    </div>
  </section>

  <section class="section" id="faq">
    <div class="section-inner narrow">
      <h2>Sering ditanyakan</h2>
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
        <h2>Siap mulai dari ngobrol, jadi aplikasi?</h2>
        <p>Pilih level yang sesuai, atau ambil Paket Lengkap dan hemat ${esc(formatRupiah(174000))} sekaligus mendapat bonus aplikasi Gezy.</p>
        <div class="hero-actions center">
          <a class="btn btn-primary btn-large" href="#level">${esc(content.hero.ctaText)}</a>
          ${wa ? `<a class="btn btn-wa btn-large" href="${esc(wa)}" rel="noopener">Tanya via WhatsApp</a>` : ""}
        </div>
      </article>
    </div>
  </section>
</main>
${footer(content)}
<div class="sticky-cta">
  <div class="sticky-cta-text"><strong>Gezy Academy</strong><span>${cheapest ? `Mulai ${esc(formatRupiah(cheapest.price))}` : "Pelatihan online/live"}</span></div>
  <a class="btn btn-primary" href="#level">${esc(content.hero.ctaText)}</a>
</div>`;
  return layout("Gezy Academy — Dari Ngobrol, Jadi Aplikasi", body, opts);
}

export function renderDaftar(content: SiteContent, slug: string | null): string {
  const programs = sortedPrograms(content);
  const program = programs.find((p) => p.slug === slug) ?? null;
  const wa = program
    ? waLink(
        content.settings.adminWhatsapp,
        `Halo admin Gezy Academy, saya ingin mendaftar ${program.name} (${formatRupiah(program.price)}). Mohon info langkah berikutnya.`,
      )
    : waLink(content.settings.adminWhatsapp, "Halo admin Gezy Academy, saya ingin mendaftar pelatihan.");

  const summary = program
    ? `<article class="glass daftar-card">
        <p class="hero-badge">Pilihan Anda</p>
        <h1>${esc(program.name)}</h1>
        <p class="program-tagline">${esc(program.tagline)}</p>
        ${priceHtml(program)}
        <ul class="check-list">${program.features.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
        ${program.bonusNote ? `<p class="bonus-note">${esc(program.bonusNote)}</p>` : ""}
        <p class="program-meta">${esc(program.scheduleText)}${program.quota ? ` · Kuota ${esc(program.quota)} peserta` : ""}</p>
      </article>`
    : `<article class="glass daftar-card">
        <h1>Pilih level dulu</h1>
        <p>Level yang Anda tuju belum dipilih. Silakan pilih salah satu program berikut.</p>
        <div class="hero-levels">
          ${programs
            .map(
              (p) => `<a class="hero-level" href="/daftar?level=${encodeURIComponent(p.slug)}"><span class="hero-level-name">${esc(p.name)}</span><span class="hero-level-price">${esc(formatRupiah(p.price))}</span></a>`,
            )
            .join("")}
        </div>
      </article>`;

  const body = `
${header(content)}
<main class="daftar-main">
  <div class="daftar-inner">
    ${summary}
    <article class="glass daftar-card">
      <h2>Pendaftaran online dibuka segera</h2>
      <p>Formulir pendaftaran online Gezy Academy sedang disiapkan. Nantinya Anda mendaftar memakai nomor WhatsApp sebagai username, membuat password sendiri, lalu memverifikasi nomor WhatsApp Anda.</p>
      ${
        content.settings.paymentInfo
          ? `<h3>Info pembayaran</h3><p>${esc(content.settings.paymentInfo)}</p>`
          : `<p>Info pembayaran akan disampaikan admin setelah pendaftaran dibuka.</p>`
      }
      <div class="hero-actions">
        ${wa ? `<a class="btn btn-wa btn-large" href="${esc(wa)}" rel="noopener">Daftar via WhatsApp Admin</a>` : ""}
        <a class="btn btn-ghost btn-large" href="/#level">Kembali ke Pilihan Level</a>
      </div>
    </article>
  </div>
</main>
${footer(content)}`;
  return layout(program ? `Daftar ${program.name} — Gezy Academy` : "Daftar — Gezy Academy", body);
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
