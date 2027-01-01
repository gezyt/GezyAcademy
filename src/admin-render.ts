import { formatRupiah, LIMITS, resolveInfo, resolveSections, sortedFaqs, sortedPrograms, type SiteContent } from "./content";
import { displayWa, enrollmentFinalPrice, formatTanggal, type ParticipantRow } from "./users";
import type { BonusClaim, Certificate, PaymentProof } from "./fase3";
import { animatedBackground, avatarHtml, bellButton, brandMark, esc, faviconLink, passwordInput, themeInitScript, themeToggleButton } from "./render";

export function adminLayout(title: string, body: string, headerLogo = ""): string {
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} — Admin Gezy Academy</title>
${faviconLink(headerLogo)}
${themeInitScript()}
<link rel="stylesheet" href="/styles.css?v=0.10.5">
</head>
<body class="admin-body">
${animatedBackground()}
${body}
<script src="/app.js?v=0.10.5" defer></script>
</body>
</html>`;
}

export function adminNav(csrf: string, active: string, lmsLink = ""): string {
  const item = (href: string, icon: string, label: string, key: string) =>
    `<a class="admin-side-item ${active === key ? "is-active" : ""}" href="${href}"><span class="admin-side-icon" aria-hidden="true">${icon}</span><span>${label}</span></a>`;
  // Tombol "Buka LMS" admin (0.9.8): hijau timbul 3D gaya tombol peserta
  // (.btn-lms), pasangan tombol "Kembali ke Academy" di LMS. Href dari
  // field Tautan LMS privat kartu penawaran terbit (firstLmsLink);
  // kosong = tombol sembunyi. Sesi admin yang sedang login membuat
  // authorize di LMS masuk sebagai admin.
  const lmsButton = lmsLink.trim()
    ? `<a class="btn btn-lms admin-lms-btn" href="${esc(lmsLink.trim())}" rel="noopener"><span class="admin-side-icon" aria-hidden="true">🎓</span><span>Buka LMS</span></a>`
    : "";
  return `<aside class="admin-sidebar" aria-label="Navigasi admin"><nav>
    ${item("/admin/ringkasan", "📊", "Ringkasan", "ringkasan")}
    ${item("/admin", "📝", "Isi Penawaran", "konten")}
    ${item("/admin/peserta", "👥", "Peserta", "peserta")}
    ${item("/admin/klaim-bonus", "🎁", "Klaim Bonus", "klaim")}
    ${item("/admin/kupon", "🎟️", "Kupon Promo", "kupon")}
    ${item("/admin/referral", "🤝", "Referral & Poin", "referral")}
    ${item("/admin/backup", "💾", "Backup & Restore", "backup")}
    ${item("/admin/penghubung-lms", "🔗", "Penghubung LMS", "penghubung")}
    ${lmsButton}
  </nav></aside>`;
}

export function renderAdminLogin(opts: { configured: boolean; error?: string; headerLogo?: string }): string {
  const body = `<main class="login-main">
  <article class="glass login-card">
    <div class="login-card-top"><div class="brand">${brandMark(opts.headerLogo)}<span class="brand-text">Gezy<em>Academy</em></span></div>${themeToggleButton()}</div>
    <h1>Panel Admin</h1>
    ${
      opts.configured
        ? `<p>Masuk untuk mengubah isi penawaran Gezy Academy.</p>
           ${opts.error ? `<p class="form-error" role="alert">${esc(opts.error)}</p>` : ""}
           <form method="post" action="/admin/login" class="admin-form">
             <label>Kata sandi admin
               ${passwordInput('name="password" autocomplete="current-password" required autofocus')}
             </label>
             <button class="btn btn-primary btn-large" type="submit">Masuk</button>
           </form>`
        : `<p class="form-error" role="alert">Panel admin masih tertutup karena kata sandi admin belum diatur di server.</p>
           <p>Atur variabel lingkungan <code>GEZY_ACADEMY_ADMIN_PASSWORD</code> pada server, lalu jalankan ulang aplikasi. Demi keamanan, tidak ada kata sandi bawaan.</p>`
    }
    <p><a href="/">← Kembali ke halaman penawaran</a></p>
  </article>
</main>`;
  return adminLayout("Masuk", body, opts.headerLogo);
}

function field(label: string, input: string, hint = ""): string {
  return `<label class="form-field"><span>${esc(label)}</span>${input}${hint ? `<small>${esc(hint)}</small>` : ""}</label>`;
}

function textInput(name: string, value: string, max: number): string {
  return `<input type="text" name="${esc(name)}" value="${esc(value)}" maxlength="${max}">`;
}

function textArea(name: string, value: string, max: number, rows = 3): string {
  return `<textarea name="${esc(name)}" maxlength="${max}" rows="${rows}">${esc(value)}</textarea>`;
}

export function renderAdmin(content: SiteContent, opts: { csrf: string; draftDirty: boolean; message?: string; error?: string; lmsLink?: string }): string {
  const programs = sortedPrograms(content);
  // Kolom judul/pengantar + info terisi teks yang sedang berlaku
  // (isian admin, atau bawaan bila kosong) supaya tinggal diedit,
  // bukan menulis ulang dari placeholder abu-abu (kata Pak Gun
  // 1 Jan 2027). Mengosongkan lalu Simpan Draft tetap kembali bawaan.
  const sections = resolveSections(content);
  const info = resolveInfo(content);
  const bonus = [...content.bonusCatalog].sort((a, b) => a.order - b.order);
  const faqs = sortedFaqs(content);

  // Satu kartu penawaran (0.9.5, tombol hapus 0.9.6): dipakai kartu
  // tersimpan dan template kartu kosong tombol +. Tiap kartu punya status
  // terbit sendiri Draf/Terbitkan; publik hanya melihat Terbitkan + bukan
  // Belum dibuka. Hapus lewat tombol merah di kanan atas kartu + panel
  // konfirmasi dua langkah (klik kedua benar-benar bisa ditekan); flag
  // delete/delete_confirm diisi JS, berlaku saat Simpan Draft ->
  // Terbitkan Draft. Dua centang lama sudah digantikan tombol ini.
  const programCard = (
    prefix: string,
    values: {
      slug?: string; name: string; tagline: string; price: number | null;
      compareAtPrice: number | null; scheduleText: string; quota: number | null;
      status: string; published: boolean; order: number | ""; kind: string;
      description: string; features: string; bonusNote: string;
      classLink: string; lmsLink: string; highlight: boolean; bonusEligible: boolean;
    },
    opts: { legend: string; isNew: boolean },
  ) => `<fieldset class="admin-fieldset program-card admin-program-card" data-program-card>
      <legend>${esc(opts.legend)}${values.published ? "" : " · Draf"}</legend>
      ${values.slug ? `<input type="hidden" name="${prefix}slug" value="${esc(values.slug)}">` : ""}
      ${
        opts.isNew
          ? `<button class="btn btn-danger btn-small program-delete-btn" type="button" data-cancel-program-card aria-label="Hapus kartu penawaran baru ini">🗑 Hapus kartu</button>`
          : `<button class="btn btn-danger btn-small program-delete-btn" type="button" data-delete-program-card aria-label="Hapus kartu ${esc(values.name)}">🗑 Hapus kartu</button>
      <input type="hidden" name="${prefix}delete" value="" data-delete-flag>
      <input type="hidden" name="${prefix}delete_confirm" value="" data-delete-confirm-flag>
      <div class="program-delete-confirm" data-delete-confirm-panel hidden>
        <p><strong>Hapus kartu “${esc(values.name)}”?</strong> Kartu ini ditandai hapus dan benar-benar hilang sesudah Simpan Draft lalu Terbitkan Draft. Kartu yang sudah punya peserta/pembayaran akan ditolak server berpesan jelas.</p>
        <div class="inline-actions">
          <button class="btn btn-danger btn-small" type="button" data-delete-yes>Ya, hapus kartu ini</button>
          <button class="btn btn-ghost btn-small" type="button" data-delete-no>Batal</button>
        </div>
      </div>
      <div class="program-delete-marked" data-delete-marked hidden>
        <p><strong>Kartu ini ditandai hapus.</strong> Berlaku saat Simpan Draft lalu Terbitkan Draft.</p>
        <button class="btn btn-ghost btn-small" type="button" data-delete-undo>Urungkan hapus</button>
      </div>`
      }
      <div class="form-grid">
        ${field("Nama program", textInput(`${prefix}name`, values.name, LIMITS.programName))}
        ${field("Tagline", textInput(`${prefix}tagline`, values.tagline, LIMITS.tagline))}
        ${field("Harga (Rp, kosongkan untuk konsultasi)", `<input type="number" name="${prefix}price" value="${values.price ?? ""}" min="0" step="1000">`)}
        ${field("Harga coret (Rp, opsional)", `<input type="number" name="${prefix}compare" value="${values.compareAtPrice ?? ""}" min="0" step="1000">`)}
        ${field("Jadwal (teks)", textInput(`${prefix}schedule`, values.scheduleText, LIMITS.scheduleText))}
        ${field("Kuota peserta (opsional)", `<input type="number" name="${prefix}quota" value="${values.quota ?? ""}" min="0" step="1">`)}
        ${field(
          "Status terbit",
          `<select name="${prefix}published">
            <option value="draf" ${values.published ? "" : "selected"}>Draf (tidak tampil di halaman publik)</option>
            <option value="terbitkan" ${values.published ? "selected" : ""}>Terbitkan (tampil di halaman publik)</option>
          </select>`,
        )}
        ${field(
          "Status pendaftaran",
          `<select name="${prefix}status">
            <option value="aktif" ${values.status === "aktif" ? "selected" : ""}>Aktif</option>
            <option value="penuh" ${values.status === "penuh" ? "selected" : ""}>Kuota penuh</option>
            <option value="nonaktif" ${values.status === "nonaktif" ? "selected" : ""}>Belum dibuka (tidak tampil di halaman publik)</option>
          </select>`,
        )}
        ${field(opts.isNew ? "Urutan tampil (kosongkan = paling akhir)" : "Urutan tampil", `<input type="number" name="${prefix}order" value="${values.order}" step="1">`)}
        ${field(
          "Jenis kartu",
          `<select name="${prefix}kind">
            <option value="level" ${values.kind === "level" ? "selected" : ""}>Penawaran biasa</option>
            <option value="paket" ${values.kind === "paket" ? "selected" : ""}>Paket</option>
            <option value="mentoring" ${values.kind === "mentoring" ? "selected" : ""}>Mentoring / konsultasi (strip lebar)</option>
          </select>`,
        )}
      </div>
      ${field("Deskripsi", textArea(`${prefix}description`, values.description, LIMITS.description))}
      ${field("Fitur / materi (satu per baris)", textArea(`${prefix}features`, values.features, LIMITS.featureLine * LIMITS.maxFeatures, 6))}
      ${field("Catatan bonus (opsional)", textInput(`${prefix}bonus`, values.bonusNote, LIMITS.bonusNote))}
      <div class="form-grid">
        ${field("Tautan kelas live Meet/Zoom (privat)", textInput(`${prefix}class_link`, values.classLink, LIMITS.classLink), "Hanya tampil di dashboard peserta yang sudah lunas. Kosongkan bila belum ada.")}
        ${field("Tautan LMS (privat)", textInput(`${prefix}lms_link`, values.lmsLink, LIMITS.classLink), "Hanya tampil di dashboard peserta yang sudah lunas. Tautan pertama yang terisi (sesudah diterbitkan) juga menjadi tombol Buka LMS di sidebar panel admin. Kosongkan bila belum ada.")}
      </div>
      <label class="check-field"><input type="checkbox" name="${prefix}highlight" value="1" ${values.highlight ? "checked" : ""}> Tonjolkan kartu ini</label>
      <label class="check-field"><input type="checkbox" name="${prefix}bonus_eligible" value="1" ${values.bonusEligible ? "checked" : ""}> Peserta lunas berhak klaim 1 aplikasi bonus</label>
      ${
        opts.isNew
          ? `<small>Kartu baru bawaan Draf: tidak tampil di halaman publik sampai status terbitnya diubah menjadi Terbitkan, lalu Simpan Draft dan Terbitkan Draft. Tombol 🗑 Hapus kartu di kanan atas membuang kartu kosong ini sebelum disimpan.</small>`
          : `<small>Mau menghapus kartu ini? Klik tombol 🗑 Hapus kartu di kanan atas kartu. Hapus berlaku saat Simpan Draft lalu Terbitkan Draft. Kartu yang sudah punya peserta/pembayaran tidak bisa dihapus; ubah status terbitnya menjadi Draf agar tidak tampil di halaman publik.</small>`
      }
    </fieldset>`;

  const programFields = programs
    .map((p, i) =>
      programCard(
        `prog_${i}_`,
        { ...p, features: p.features.join("\n") },
        { legend: p.name, isNew: false },
      ),
    )
    .join("");

  // Template kartu kosong untuk tombol + (di-clone JS, __N__ diganti nomor).
  const newProgramTemplate = programCard(
    "prog_new___N___",
    {
      name: "", tagline: "", price: null, compareAtPrice: null, scheduleText: "",
      quota: null, status: "aktif", published: false, order: "", kind: "level",
      description: "", features: "", bonusNote: "", classLink: "", lmsLink: "",
      highlight: false, bonusEligible: false,
    },
    { legend: "Kartu penawaran baru", isNew: true },
  );

  const bonusFields = bonus
    .map(
      (b, i) => `<fieldset class="admin-fieldset">
      <legend>${esc(b.name)}</legend>
      <input type="hidden" name="bonus_${i}_id" value="${esc(b.id)}">
      <div class="form-grid">
        ${field("Nama aplikasi", textInput(`bonus_${i}_name`, b.name, LIMITS.bonusName))}
        ${field("Kategori", textInput(`bonus_${i}_category`, b.category, LIMITS.category))}
        ${field("Urutan tampil", `<input type="number" name="bonus_${i}_order" value="${b.order}" step="1">`)}
      </div>
      ${field("Deskripsi", textArea(`bonus_${i}_description`, b.description, LIMITS.bonusDescription, 2))}
      <label class="check-field"><input type="checkbox" name="bonus_${i}_visible" value="1" ${b.visible ? "checked" : ""}> Tampilkan di katalog bonus</label>
    </fieldset>`,
    )
    .join("");

  const faqFields = faqs
    .map(
      (f, i) => `<fieldset class="admin-fieldset">
      <legend>FAQ ${i + 1}</legend>
      <input type="hidden" name="faq_${i}_id" value="${esc(f.id)}">
      ${field("Pertanyaan", textInput(`faq_${i}_question`, f.question, LIMITS.question))}
      ${field("Jawaban", textArea(`faq_${i}_answer`, f.answer, LIMITS.answer, 3))}
      <div class="form-grid">
        ${field("Urutan tampil", `<input type="number" name="faq_${i}_order" value="${f.order}" step="1">`)}
      </div>
      <label class="check-field"><input type="checkbox" name="faq_${i}_delete" value="1"> Hapus FAQ ini</label>
    </fieldset>`,
    )
    .join("");

  const body = `<header class="site-header admin-header">
    <a class="brand" href="/">${brandMark(sections.headerLogo)}<span class="brand-text">Gezy<em>Academy</em></span></a>
    <span class="admin-title">Panel Admin — Isi Penawaran</span>
    ${bellButton()}
    ${themeToggleButton()}
    <form method="post" action="/admin/logout">
      <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
      <button class="btn btn-ghost btn-small" type="submit">Keluar</button>
    </form>
  </header>
  <main class="admin-main">
    ${opts.message ? `<p class="form-success" role="status">${esc(opts.message)}</p>` : ""}
    ${opts.error ? `<p class="form-error" role="alert">${esc(opts.error)}</p>` : ""}
    <p class="draft-status ${opts.draftDirty ? "is-dirty" : ""}">
      ${
        opts.draftDirty
          ? "Ada perubahan draft yang belum diterbitkan. Pengunjung masih melihat versi terbit sebelumnya."
          : "Draft sama dengan versi terbit. Belum ada perubahan yang menunggu."
      }
    </p>
    ${adminNav(opts.csrf, "konten", opts.lmsLink)}
    <div class="admin-actions">
      <a class="btn btn-ghost" href="/?pratinjau=1" target="_blank" rel="noopener">Pratinjau Draft</a>
      <form method="post" action="/admin/terbitkan">
        <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
        <button class="btn btn-primary" type="submit">Terbitkan Draft</button>
      </form>
      <a class="btn btn-ghost" href="/" target="_blank" rel="noopener">Lihat Halaman Terbit</a>
    </div>

    <form method="post" action="/admin/simpan" enctype="multipart/form-data" class="admin-form">
      <input type="hidden" name="csrf" value="${esc(opts.csrf)}">

      <section class="admin-section">
        <h2>Hero &amp; Promo</h2>
        <div class="form-grid">
          ${field("Label kecil di atas judul", textInput("hero_badge", content.hero.badge, LIMITS.badge))}
          ${field("Teks tombol utama", textInput("hero_cta", content.hero.ctaText, LIMITS.ctaText))}
          ${field("Teks tombol kedua (kosongkan untuk menyembunyikan)", textInput("hero_cta2", content.hero.secondaryCtaText, LIMITS.ctaText))}
        </div>
        ${field("Chip di bawah tombol hero (satu chip per baris, maks. 6)", textArea("hero_chips", content.hero.chips.join("\n"), LIMITS.chipLine * LIMITS.maxChips + LIMITS.maxChips, 4), "Chip harga \u201cMulai Rp\u2026\u201d otomatis dari program termurah, tidak perlu ditulis di sini.")}
        ${field("Judul besar", textInput("hero_title", content.hero.title, LIMITS.title))}
        ${field("Subjudul", textArea("hero_subtitle", content.hero.subtitle, LIMITS.subtitle))}
        ${field("Banner promo (kosongkan untuk menyembunyikan)", textInput("hero_promo", content.hero.promoBanner, LIMITS.promoBanner))}
        <label class="check-field"><input type="checkbox" name="hero_open" value="1" ${content.hero.registrationOpen ? "checked" : ""}> Pendaftaran dibuka</label>
      </section>

      <section class="admin-section">
        <h2>Judul &amp; Pengantar Bagian Halaman Utama</h2>
        <p class="table-muted">Kolom sudah terisi teks yang sedang berlaku, tinggal edit yang mau diganti. Mengosongkan kolom lalu Simpan Draft mengembalikannya ke teks bawaan; semua ikut alur Simpan Draft → Pratinjau → Terbitkan.</p>
        <div class="form-field"><span>Logo header (sudut kiri atas) &amp; favicon</span>
          ${brandMark(sections.headerLogo)}
          <input type="file" name="section_header_logo" accept="image/png,image/jpeg,image/webp">
          <small>${sections.headerLogo ? "Logo unggahan Anda yang sedang dipakai draft. " : "Masih tanda G bawaan. "}Pilih berkas JPG/PNG/WebP maks 2 MB (persegi paling bagus) untuk mengganti logo sudut kiri atas; favicon tab browser mengikuti logo ini. Kosongkan bila tidak diganti. Logo baru tampil di Pratinjau Draft dan berlaku publik sesudah Terbitkan.</small>
          ${sections.headerLogo ? `<label class="check-field"><input type="checkbox" name="section_header_logo_reset" value="1"> Kembali ke tanda G bawaan</label>` : ""}
        </div>
        <div class="form-grid">
          ${field("Judul bagian penawaran", textInput("section_offer_title", sections.offerTitle, LIMITS.sectionTitle), "Juga tampil sebagai judul panel penawaran di hero.")}
          ${field("Judul bagian masalah", textInput("section_problem_title", sections.problemTitle, LIMITS.sectionTitle))}
        </div>
        ${field("Kalimat pengantar bagian penawaran", textArea("section_offer_lead", sections.offerLead, LIMITS.sectionLead, 2))}
        <div class="form-grid">
          ${field("Judul bagian bukti", textInput("section_proof_title", sections.proofTitle, LIMITS.sectionTitle))}
          ${field("Judul bagian bonus", textInput("section_bonus_title", sections.bonusTitle, LIMITS.sectionTitle))}
        </div>
        ${field("Kalimat pengantar bagian bukti", textArea("section_proof_lead", sections.proofLead, LIMITS.sectionLead, 2))}
        ${field("Kalimat pengantar bagian bonus", textArea("section_bonus_lead", sections.bonusLead, LIMITS.sectionLead, 2))}
        <div class="form-grid">
          ${field("Judul bagian cara belajar", textInput("section_how_title", sections.howTitle, LIMITS.sectionTitle))}
          ${field("Judul bagian FAQ", textInput("section_faq_title", sections.faqTitle, LIMITS.sectionTitle))}
          ${field("Judul ajakan penutup", textInput("section_cta_title", sections.ctaTitle, LIMITS.sectionTitle))}
        </div>
        ${field("Kalimat ajakan penutup", textArea("section_cta_text", sections.ctaText, LIMITS.sectionLead, 2))}
        <div class="form-grid">
          ${field("Judul bagian biaya tambahan", textInput("section_cost_title", sections.costTitle, LIMITS.sectionTitle))}
          ${field("Judul bagian jadwal batch", textInput("section_schedule_title", sections.scheduleTitle, LIMITS.sectionTitle))}
          ${field("Judul bagian testimoni", textInput("section_testimonial_title", sections.testimonialTitle, LIMITS.sectionTitle))}
        </div>
        ${field("Kalimat pengantar bagian biaya tambahan", textArea("section_cost_lead", sections.costLead, LIMITS.sectionLead, 2))}
        ${field("Kalimat pengantar bagian jadwal batch", textArea("section_schedule_lead", sections.scheduleLead, LIMITS.sectionLead, 2))}
        ${field("Judul bagian mentor", textInput("section_mentor_title", sections.mentorTitle, LIMITS.sectionTitle))}
        ${field("Paragraf bagian mentor", textArea("section_mentor_text", sections.mentorText, LIMITS.mentorText, 4), "Apit teks dengan tanda bintang, misalnya *judul buku*, untuk tampil miring.")}
        <div class="form-grid">
          ${field("Butir centang mentor 1", textInput("section_mentor_point1", sections.mentorPoint1, LIMITS.mentorPoint))}
          ${field("Butir centang mentor 2", textInput("section_mentor_point2", sections.mentorPoint2, LIMITS.mentorPoint))}
        </div>
        <div class="form-field"><span>Logo bagian mentor</span>
          <img class="mentor-logo" src="${sections.mentorLogo ? `/logo-mentor/${esc(sections.mentorLogo)}` : "/logo-gezytech.png?v=0.10.5"}" alt="Logo mentor saat ini" width="104" height="104">
          <input type="file" name="section_mentor_logo" accept="image/png,image/jpeg,image/webp">
          <small>${sections.mentorLogo ? "Logo unggahan Anda yang sedang dipakai draft. " : "Masih logo GezyTech bawaan. "}Pilih berkas JPG/PNG/WebP maks 2 MB untuk menggantinya; kosongkan bila tidak diganti. Logo baru tampil di Pratinjau Draft dan berlaku publik sesudah Terbitkan.</small>
          ${sections.mentorLogo ? `<label class="check-field"><input type="checkbox" name="section_mentor_logo_reset" value="1"> Kembali ke logo GezyTech bawaan</label>` : ""}
        </div>
      </section>

      <section class="admin-section">
        <h2>Biaya Tambahan, Jadwal Batch, Testimoni &amp; Dokumen Legal</h2>
        <p class="table-muted">Kolom sudah terisi teks yang sedang berlaku (bawaan keputusan 31 Desember 2026 bila belum pernah diganti), tinggal edit. Mengosongkan kolom lalu Simpan Draft mengembalikannya ke teks bawaan. Dokumen legal tampil di halaman Syarat &amp; Ketentuan, Kebijakan Privasi, dan Kebijakan Refund; pisahkan paragraf dengan baris kosong.</p>
        <div class="form-grid">
          ${field("Estimasi biaya VPS", textInput("info_vps_cost", info.vpsCost, LIMITS.infoLine))}
          ${field("Estimasi biaya domain", textInput("info_domain_cost", info.domainCost, LIMITS.infoLine))}
          ${field("Estimasi biaya layanan AI", textInput("info_ai_cost", info.aiCost, LIMITS.infoLine))}
          ${field("Periode batch", textInput("info_batch_period", info.batchPeriod, LIMITS.infoLine))}
          ${field("Sesi live", textInput("info_live_sessions", info.liveSessions, LIMITS.infoLine))}
          ${field("Durasi per sesi", textInput("info_session_duration", info.sessionDuration, LIMITS.infoLine))}
          ${field("Rekaman sesi", textInput("info_recording", info.recording, LIMITS.infoLine))}
          ${field("Sertifikat", textInput("info_certificate", info.certificate, LIMITS.infoLine))}
        </div>
        ${field("Teks testimoni", textArea("info_testimonial", info.testimonialText, LIMITS.testimonialText, 3))}
        ${field("Syarat & Ketentuan", textArea("info_terms", info.termsText, LIMITS.legalText, 8))}
        ${field("Kebijakan Privasi", textArea("info_privacy", info.privacyText, LIMITS.legalText, 6))}
        ${field("Kebijakan Refund", textArea("info_refund", info.refundText, LIMITS.legalText, 6))}
      </section>

      <section class="admin-section">
        <div class="admin-section-head">
          <h2>Kartu Penawaran</h2>
          <button class="btn btn-primary" type="button" id="add-program-card" aria-label="Tambah kartu penawaran baru">+ Tambah kartu</button>
        </div>
        <p class="table-muted">Klik <strong>+ Tambah kartu</strong> untuk memunculkan kartu penawaran kosong, isi, lalu atur status terbitnya. Tombol merah <strong>🗑 Hapus kartu</strong> di kanan atas tiap kartu untuk menghapus kartu itu, termasuk kartu Draf dan kartu lama yang tidak tampil di publik. Halaman publik hanya menampilkan kartu berstatus <strong>Terbitkan</strong> yang status pendaftarannya bukan Belum dibuka; kartu Draf hanya terlihat di sini. Urutan tampil diatur angka "Urutan tampil" tiap kartu. Semua perubahan ikut alur Simpan Draft → Pratinjau → Terbitkan Draft.</p>
        <div id="program-cards">
        ${programFields}
        </div>
        <template id="program-card-template">${newProgramTemplate}</template>
      </section>

      <section class="admin-section">
        <h2>Katalog Bonus Aplikasi</h2>
        ${bonusFields}
        <fieldset class="admin-fieldset">
          <legend>Tambah aplikasi bonus baru</legend>
          <div class="form-grid">
            ${field("Nama aplikasi", textInput("bonus_new_name", "", LIMITS.bonusName))}
            ${field("Kategori", textInput("bonus_new_category", "", LIMITS.category))}
          </div>
          ${field("Deskripsi", textArea("bonus_new_description", "", LIMITS.bonusDescription, 2))}
          <small>Kosongkan jika tidak menambah. Aplikasi baru langsung tampil di katalog setelah diterbitkan.</small>
        </fieldset>
      </section>

      <section class="admin-section">
        <h2>FAQ</h2>
        ${faqFields}
        <fieldset class="admin-fieldset">
          <legend>Tambah FAQ baru</legend>
          ${field("Pertanyaan", textInput("faq_new_question", "", LIMITS.question))}
          ${field("Jawaban", textArea("faq_new_answer", "", LIMITS.answer, 3))}
          <small>Kosongkan jika tidak menambah.</small>
        </fieldset>
      </section>

      <section class="admin-section" id="referral">
        <h2>Referral Ajak Teman &amp; Poin</h2>
        <p class="table-muted">Peserta membagikan tautan khusus mereka. Poin masuk setelah teman yang diajak lunas membayar. Teks promosi di bawah ini yang tampil siap salin di halaman Ajak Teman peserta; gunakan placeholder <code>{nama}</code> untuk nama peserta dan <code>{tautan}</code> untuk tautan referral mereka. Ikut alur Simpan Draft → Pratinjau → Terbitkan seperti isi penawaran lain.</p>
        <div class="form-grid">
          ${field("Persen poin dari harga final teman yang lunas (%)", `<input type="number" name="referral_percent" value="${content.referral.percent}" min="0" max="100" step="1">`)}
          ${field("Minimal penukaran poin (Rp)", `<input type="number" name="referral_min_redeem" value="${content.referral.minRedeem}" min="0" step="500">`)}
          ${field("Potongan poin maksimal (% harga sesudah kupon)", `<input type="number" name="referral_max_discount" value="${content.referral.maxDiscountPercent}" min="0" max="100" step="1">`)}
        </div>
        ${field("Teks promosi siap salin (wajib memuat {tautan})", textArea("referral_promo_text", content.referral.promoText, LIMITS.referralPromoText, 6), "Placeholder {nama} dan {tautan} diganti otomatis per peserta.")}
        <div class="referral-preview">
          <strong>Contoh hasil teks promosi (draft):</strong>
          <p>${esc(content.referral.promoText.replaceAll("{nama}", "Nama Peserta").replaceAll("{tautan}", "https://contoh.gezyacademy.id/r/GA-8K2P9X"))}</p>
        </div>
      </section>

      <section class="admin-section">
        <h2>Pengaturan</h2>
        ${field("Nomor WhatsApp admin (kosongkan untuk menyembunyikan tombol WA)", textInput("settings_wa", content.settings.adminWhatsapp, LIMITS.adminWhatsapp), "Contoh format: 62812xxxxxxx. Nomor ini akan tampil sebagai tautan publik.")}
        ${field("Info pembayaran (tampil di dashboard peserta)", textArea("settings_payment", content.settings.paymentInfo, LIMITS.paymentInfo))}
        ${field("Pengumuman di atas halaman (kosongkan untuk menyembunyikan)", textInput("settings_announcement", content.settings.announcement, LIMITS.announcement))}
      </section>

      <div class="admin-savebar">
        <button class="btn btn-primary btn-large" type="submit">Simpan sebagai Draft</button>
        <span>Simpan belum mengubah halaman publik. Periksa lewat Pratinjau, lalu Terbitkan.</span>
      </div>
    </form>
  </main>`;
  return adminLayout("Isi Penawaran", body, sections.headerLogo);
}

export interface PesertaFilterView {
  q: string;
  program: string;
  status: string;
}

export function renderAdminPeserta(
  content: SiteContent,
  rows: ParticipantRow[],
  opts: {
    csrf: string;
    filter: PesertaFilterView;
    message?: string;
    error?: string;
    proofs?: Map<number, PaymentProof>;
    claims?: Map<number, BonusClaim>;
    certificates?: Map<number, Certificate>;
    lmsLink?: string;
  },
): string {
  const programs = sortedPrograms(content);
  const csvParams = new URLSearchParams();
  if (opts.filter.q) csvParams.set("q", opts.filter.q);
  if (opts.filter.program) csvParams.set("program", opts.filter.program);
  if (opts.filter.status) csvParams.set("status", opts.filter.status);
  const csvHref = `/admin/peserta.csv${csvParams.toString() ? `?${csvParams.toString()}` : ""}`;

  const rowHtml = rows
    .map((row) => {
      const paid = row.payment_status === "paid";
      return `<tr>
        <td data-label="Peserta">
          <span class="participant-name">${avatarHtml({ id: row.user_id, nama: row.user_nama, photo_name: row.user_photo_name, photo_updated_at: row.user_photo_updated_at }, "participant-avatar")}<strong>${esc(row.user_nama)}</strong></span><br>
          <span class="table-muted">${esc(displayWa(row.wa_normalized))}</span>
          ${row.user_status === "disabled" ? `<br><span class="status-badge is-disabled">Akun nonaktif</span>` : ""}${row.user_lms_access !== 1 ? `<br><span class="status-badge is-disabled">Tidak bisa masuk LMS</span>` : ""}
        </td>
        <td data-label="Program">${esc(row.program_name)}</td>
        <td data-label="Harga">
          ${enrollmentFinalPrice(row) === null ? "Konsultasi" : esc(formatRupiah(enrollmentFinalPrice(row)))}
          ${row.coupon_code ? `<br><span class="table-muted">Kupon ${esc(row.coupon_code)} −${esc(formatRupiah(row.discount_amount))} dari ${esc(formatRupiah(row.original_price))}</span>` : ""}
        </td>
        <td data-label="Status bayar">
          ${paid ? `<span class="status-badge is-paid">Lunas</span>` : `<span class="status-badge is-unpaid">${enrollmentFinalPrice(row) === null ? "Menunggu konsultasi" : "Belum lunas"}</span>`}
          ${row.paid_at ? `<br><span class="table-muted">${esc(formatTanggal(row.paid_at))}</span>` : ""}
          ${(() => {
            const proof = opts.proofs?.get(row.id);
            if (!proof) return "";
            const label =
              proof.status === "pending"
                ? "Bukti menunggu pemeriksaan"
                : proof.status === "approved"
                  ? "Bukti disetujui"
                  : "Bukti ditolak";
            return `<br><span class="status-badge ${proof.status === "pending" ? "is-review" : proof.status === "approved" ? "is-paid" : "is-disabled"}">${label}</span>
              <br><a href="/bukti/${proof.id}" target="_blank" rel="noopener">Lihat bukti bayar</a>
              <span class="table-muted">(${esc(proof.original_name)})</span>
              ${proof.admin_note ? `<br><span class="table-muted">Catatan: ${esc(proof.admin_note)}</span>` : ""}`;
          })()}
          ${(() => {
            const claim = opts.claims?.get(row.id);
            return claim
              ? `<br><span class="table-muted">Bonus: ${esc(claim.bonus_name)} (${esc(claim.status)})</span>`
              : "";
          })()}
          ${(() => {
            const cert = opts.certificates?.get(row.id);
            return cert
              ? `<br><span class="table-muted">Sertifikat ${esc(cert.number)}</span>`
              : row.completed_at
                ? `<br><span class="table-muted">Selesai ${esc(formatTanggal(row.completed_at))}</span>`
                : "";
          })()}
          ${row.last_reminded_at ? `<br><span class="table-muted">Terakhir diingatkan ${esc(formatTanggal(row.last_reminded_at))}</span>` : ""}
          ${row.points_used > 0 ? `<br><span class="table-muted">Dipotong poin referral ${esc(formatRupiah(row.points_used))}</span>` : ""}
          ${row.referrer_code ? `<br><span class="table-muted">Diajak lewat referral ${esc(row.referrer_code)}</span>` : ""}
          ${row.referral_code ? `<br><span class="table-muted">Kode referral peserta: ${esc(row.referral_code)}</span>` : ""}
        </td>
        <td data-label="Terdaftar">${esc(formatTanggal(row.created_at))}</td>
        <td data-label="Aksi" class="participant-actions">
          <form method="post" action="/admin/peserta/lunas">
            <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
            <input type="hidden" name="enrollment_id" value="${row.id}">
            <input type="hidden" name="paid" value="${paid ? "0" : "1"}">
            <button class="btn ${paid ? "btn-ghost" : "btn-primary"} btn-small" type="submit">${paid ? "Tandai Belum Lunas" : "Tandai Lunas"}</button>
          </form>
          ${(() => {
            const proof = opts.proofs?.get(row.id);
            if (!proof || proof.status !== "pending") return "";
            return `<form method="post" action="/admin/peserta/bukti" class="admin-form compact-form">
              <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
              <input type="hidden" name="proof_id" value="${proof.id}">
              <label class="form-field"><span>Catatan untuk peserta (wajib bila menolak)</span>
                <input type="text" name="note" maxlength="300" placeholder="Contoh: nominal belum sesuai">
              </label>
              <div class="inline-actions">
                <button class="btn btn-primary btn-small" type="submit" name="action" value="approve">Setujui Bukti &amp; Lunas</button>
                <button class="btn btn-danger btn-small" type="submit" name="action" value="reject">Tolak Bukti</button>
              </div>
            </form>`;
          })()}
          ${
            !paid && enrollmentFinalPrice(row) !== null
              ? `<a class="btn btn-wa btn-small" target="_blank" rel="noopener" href="https://wa.me/${esc(row.wa_normalized)}?text=${encodeURIComponent(
                  `Halo ${row.user_nama}, ini pengingat dari Gezy Academy. Pembayaran program ${row.program_name} sebesar ${formatRupiah(enrollmentFinalPrice(row))} masih kami tunggu. Setelah membayar, silakan unggah bukti pembayaran di dashboard Anda agar tautan kelas terbuka. Terima kasih.`,
                )}">Kirim Pengingat via WA</a>
                 <form method="post" action="/admin/peserta/ingatkan">
                   <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
                   <input type="hidden" name="enrollment_id" value="${row.id}">
                   <button class="btn btn-ghost btn-small" type="submit">Tandai Sudah Diingatkan</button>
                 </form>`
              : ""
          }
          ${
            paid
              ? `<form method="post" action="/admin/peserta/sertifikat" class="admin-form compact-form">
                   <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
                   <input type="hidden" name="enrollment_id" value="${row.id}">
                   <div class="inline-actions">
                     <button class="btn btn-ghost btn-small" type="submit" name="action" value="issue">${opts.certificates?.get(row.id) ? "Terbitkan Ulang Sertifikat" : "Selesai & Terbitkan Sertifikat"}</button>
                     ${opts.certificates?.get(row.id) ? `<button class="btn btn-danger btn-small" type="submit" name="action" value="revoke">Cabut Sertifikat</button>` : ""}
                   </div>
                 </form>`
              : ""
          }
          <form method="post" action="/admin/peserta/status-akun">
            <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
            <input type="hidden" name="user_id" value="${row.user_id}">
            <input type="hidden" name="status" value="${row.user_status === "disabled" ? "active" : "disabled"}">
            <button class="btn btn-ghost btn-small" type="submit">${row.user_status === "disabled" ? "Aktifkan Akun" : "Nonaktifkan Akun"}</button>
          </form>
          <form method="post" action="/admin/peserta/akses-lms">
            <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
            <input type="hidden" name="user_id" value="${row.user_id}">
            <input type="hidden" name="lms_access" value="${row.user_lms_access === 1 ? "0" : "1"}">
            <button class="btn btn-ghost btn-small" type="submit">${row.user_lms_access === 1 ? "Tutup Akses LMS" : "Buka Akses LMS"}</button>
          </form>
          <details class="participant-more">
            <summary>Reset password / hapus</summary>
            <form method="post" action="/admin/peserta/reset-password" class="admin-form compact-form">
              <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
              <input type="hidden" name="user_id" value="${row.user_id}">
              <label class="form-field"><span>Password baru peserta (minimal 8 karakter)</span>
                ${passwordInput('name="password_new" minlength="8" maxlength="128" autocomplete="new-password" required')}
              </label>
              <button class="btn btn-ghost btn-small" type="submit">Reset Password</button>
              <small>Sesi login peserta yang lama langsung dicabut. Sampaikan password baru ini ke peserta lewat jalur aman.</small>
            </form>
            <form method="post" action="/admin/peserta/hapus-enrollment" class="admin-form compact-form danger-zone">
              <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
              <input type="hidden" name="enrollment_id" value="${row.id}">
              <label class="check-field"><input type="checkbox" name="confirm" value="1" required> Saya yakin menghapus pendaftaran program ini saja</label>
              <button class="btn btn-danger btn-small" type="submit">Hapus Pendaftaran Program Ini</button>
              <small>Bila belum lunas, poin yang dipakai peserta dikembalikan. Reward referral dari pendaftaran ini ditarik.</small>
            </form>
            <form method="post" action="/admin/peserta/hapus" class="admin-form compact-form danger-zone">
              <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
              <input type="hidden" name="user_id" value="${row.user_id}">
              <label class="check-field"><input type="checkbox" name="confirm" value="1" required> Saya yakin menghapus akun ${esc(row.user_nama)} (${esc(displayWa(row.wa_normalized))}) beserta semua programnya</label>
              <button class="btn btn-danger btn-small" type="submit">Hapus Akun Peserta</button>
            </form>
          </details>
        </td>
      </tr>`;
    })
    .join("");

  const body = `<header class="site-header admin-header">
    <a class="brand" href="/">${brandMark(resolveSections(content).headerLogo)}<span class="brand-text">Gezy<em>Academy</em></span></a>
    <span class="admin-title">Panel Admin — Peserta</span>
    ${bellButton()}
    ${themeToggleButton()}
    <form method="post" action="/admin/logout">
      <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
      <button class="btn btn-ghost btn-small" type="submit">Keluar</button>
    </form>
  </header>
  <main class="admin-main admin-main-wide">
    ${opts.message ? `<p class="form-success" role="status">${esc(opts.message)}</p>` : ""}
    ${opts.error ? `<p class="form-error" role="alert">${esc(opts.error)}</p>` : ""}
    ${adminNav(opts.csrf, "peserta", opts.lmsLink)}
    <div class="admin-actions">
      <a class="btn btn-primary" href="${esc(csvHref)}">Ekspor CSV</a>
    </div>
    <form method="get" action="/admin/peserta" class="participant-filter">
      <label class="form-field"><span>Cari nama atau nomor WA</span>
        <input type="search" name="q" value="${esc(opts.filter.q)}" maxlength="80" placeholder="Nama atau 0812…">
      </label>
      <label class="form-field"><span>Program</span>
        <select name="program">
          <option value="">Semua program</option>
          ${programs.map((p) => `<option value="${esc(p.slug)}" ${opts.filter.program === p.slug ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
        </select>
      </label>
      <label class="form-field"><span>Status bayar</span>
        <select name="status">
          <option value="">Semua status</option>
          <option value="unpaid" ${opts.filter.status === "unpaid" ? "selected" : ""}>Belum lunas</option>
          <option value="paid" ${opts.filter.status === "paid" ? "selected" : ""}>Lunas</option>
        </select>
      </label>
      <button class="btn btn-primary" type="submit">Saring</button>
    </form>
    <p class="table-muted">${rows.length} baris peserta/program ditampilkan.</p>
    ${
      rows.length
        ? `<div class="table-wrap"><table class="participant-table">
            <thead><tr><th>Peserta</th><th>Program</th><th>Harga</th><th>Status bayar</th><th>Terdaftar</th><th>Aksi</th></tr></thead>
            <tbody>${rowHtml}</tbody>
          </table></div>`
        : `<article class="glass daftar-card"><p>Belum ada peserta yang cocok dengan saringan ini.</p></article>`
    }
  </main>`;
  return adminLayout("Peserta", body, resolveSections(content).headerLogo);
}

export function renderAdminPenghubungLms(opts: {
  csrf: string; enabled: boolean; source: "database" | "env" | "belum";
  redirectUri: string; updatedAt?: string; newSecret?: string;
  message?: string; error?: string; lmsLink?: string; headerLogo?: string;
}): string {
  const status = opts.enabled
    ? `Aktif — sumber pengaturan: ${opts.source === "database" ? "database (diatur dari halaman ini)" : "variabel lingkungan (.env)"}`
    : "Belum aktif — peserta belum bisa masuk LMS dengan akun Academy.";
  const body = `<header class="site-header admin-header"><a class="brand" href="/">${brandMark(opts.headerLogo)}<span class="brand-text">Gezy<em>Academy</em></span></a><span class="admin-title">Panel Admin — Penghubung LMS</span>${bellButton()}${themeToggleButton()}<form method="post" action="/admin/logout"><input type="hidden" name="csrf" value="${esc(opts.csrf)}"><button class="btn btn-ghost btn-small" type="submit">Keluar</button></form></header>
  <main class="admin-main">
    ${opts.message ? `<p class="form-success" role="status">${esc(opts.message)}</p>` : ""}
    ${opts.error ? `<p class="form-error" role="alert">${esc(opts.error)}</p>` : ""}
    ${adminNav(opts.csrf, "penghubung", opts.lmsLink)}
    <section class="admin-section">
      <h2>Penghubung LMS Pelatihan</h2>
      <p>Status: <strong>${esc(status)}</strong></p>
      <p>Client ID: <code>gezylms-pelatihan</code>${opts.updatedAt ? ` · Terakhir diubah ${esc(opts.updatedAt)}` : ""}</p>
      <p>Peserta lunas masuk LMS dengan akun Academy yang sama. Admin yang sedang login panel ini juga bisa masuk LMS sebagai admin lewat tombol hijau <strong>Buka LMS</strong> di sidebar — tombol itu muncul bila field <strong>Tautan LMS (privat)</strong> di Isi Penawaran sudah terisi dan diterbitkan.</p>
      ${opts.newSecret ? `<div class="form-success" role="alert">
        <p><strong>Secret baru — salin sekarang, hanya ditampilkan sekali ini.</strong>
        Academy hanya menyimpan hash-nya, jadi secret ini tidak bisa dilihat lagi.
        Tempel nilai yang sama persis ke <code>.env</code> LMS pelatihan sebagai
        <code>GEZYLOGIN_CLIENT_SECRET</code> dan <code>ACADEMY_LMS_SECRET</code>, lalu restart LMS.</p>
        <p><code>${esc(opts.newSecret)}</code></p></div>` : ""}
      <form method="post" action="/admin/penghubung-lms" class="admin-form">
        <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
        <label class="form-field"><span>Alamat callback LMS</span>
          <input type="url" name="redirect_uri" value="${esc(opts.redirectUri)}"
            placeholder="https://lms.gezytech.web.id/auth/callback" required></label>
        <p class="form-hint">Harus alamat https persis seperti <code>GEZYLOGIN_REDIRECT_URI</code> di LMS.</p>
        <button class="btn btn-ghost" type="submit" name="action" value="simpan">Simpan Alamat Callback</button>
        <label class="check-field"><input type="checkbox" name="konfirmasi" value="1">
          Saya paham secret lama berhenti berlaku dan LMS harus diperbarui dengan secret baru.</label>
        <button class="btn btn-primary" type="submit" name="action" value="secret">${opts.source === "database" ? "Ganti Secret" : "Buat Secret"}</button>
      </form>
      ${opts.source === "database" ? `<form method="post" action="/admin/penghubung-lms" class="admin-form">
        <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
        <label class="check-field"><input type="checkbox" name="konfirmasi" value="1" required>
          Saya paham peserta tidak bisa lagi masuk LMS sampai penghubung dibuat lagi.</label>
        <button class="btn btn-danger" type="submit" name="action" value="matikan">Matikan Penghubung</button>
      </form>` : ""}
    </section>
  </main>`;
  return adminLayout("Penghubung LMS", body, opts.headerLogo);
}
