import { LIMITS, sortedFaqs, sortedPrograms, type SiteContent } from "./content";
import { esc } from "./render";

function adminLayout(title: string, body: string): string {
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} — Admin Gezy Academy</title>
<link rel="stylesheet" href="/styles.css">
</head>
<body class="admin-body">
${body}
</body>
</html>`;
}

export function renderAdminLogin(opts: { configured: boolean; error?: string }): string {
  const body = `<main class="login-main">
  <article class="glass login-card">
    <div class="brand"><span class="brand-mark" aria-hidden="true">G</span><span class="brand-text">Gezy<em>Academy</em></span></div>
    <h1>Panel Admin</h1>
    ${
      opts.configured
        ? `<p>Masuk untuk mengubah isi penawaran Gezy Academy.</p>
           ${opts.error ? `<p class="form-error" role="alert">${esc(opts.error)}</p>` : ""}
           <form method="post" action="/admin/login" class="admin-form">
             <label>Kata sandi admin
               <input type="password" name="password" autocomplete="current-password" required autofocus>
             </label>
             <button class="btn btn-primary btn-large" type="submit">Masuk</button>
           </form>`
        : `<p class="form-error" role="alert">Panel admin masih tertutup karena kata sandi admin belum diatur di server.</p>
           <p>Atur variabel lingkungan <code>GEZY_ACADEMY_ADMIN_PASSWORD</code> pada server, lalu jalankan ulang aplikasi. Demi keamanan, tidak ada kata sandi bawaan.</p>`
    }
    <p><a href="/">← Kembali ke halaman penawaran</a></p>
  </article>
</main>`;
  return adminLayout("Masuk", body);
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

export function renderAdmin(content: SiteContent, opts: { csrf: string; draftDirty: boolean; message?: string; error?: string }): string {
  const programs = sortedPrograms(content);
  const bonus = [...content.bonusCatalog].sort((a, b) => a.order - b.order);
  const faqs = sortedFaqs(content);

  const programFields = programs
    .map(
      (p, i) => `<fieldset class="admin-fieldset">
      <legend>${esc(p.name)}</legend>
      <input type="hidden" name="prog_${i}_slug" value="${esc(p.slug)}">
      <div class="form-grid">
        ${field("Nama program", textInput(`prog_${i}_name`, p.name, LIMITS.programName))}
        ${field("Tagline", textInput(`prog_${i}_tagline`, p.tagline, LIMITS.tagline))}
        ${field("Harga (Rp, kosongkan untuk konsultasi)", `<input type="number" name="prog_${i}_price" value="${p.price ?? ""}" min="0" step="1000">`)}
        ${field("Harga coret (Rp, opsional)", `<input type="number" name="prog_${i}_compare" value="${p.compareAtPrice ?? ""}" min="0" step="1000">`)}
        ${field("Jadwal (teks)", textInput(`prog_${i}_schedule`, p.scheduleText, LIMITS.scheduleText))}
        ${field("Kuota peserta (opsional)", `<input type="number" name="prog_${i}_quota" value="${p.quota ?? ""}" min="0" step="1">`)}
        ${field(
          "Status",
          `<select name="prog_${i}_status">
            <option value="aktif" ${p.status === "aktif" ? "selected" : ""}>Aktif</option>
            <option value="penuh" ${p.status === "penuh" ? "selected" : ""}>Kuota penuh</option>
            <option value="nonaktif" ${p.status === "nonaktif" ? "selected" : ""}>Belum dibuka</option>
          </select>`,
        )}
        ${field("Urutan tampil", `<input type="number" name="prog_${i}_order" value="${p.order}" step="1">`)}
      </div>
      ${field("Deskripsi", textArea(`prog_${i}_description`, p.description, LIMITS.description))}
      ${field("Fitur / materi (satu per baris)", textArea(`prog_${i}_features`, p.features.join("\n"), LIMITS.featureLine * LIMITS.maxFeatures, 6))}
      ${field("Catatan bonus (opsional)", textInput(`prog_${i}_bonus`, p.bonusNote, LIMITS.bonusNote))}
      <label class="check-field"><input type="checkbox" name="prog_${i}_highlight" value="1" ${p.highlight ? "checked" : ""}> Tonjolkan kartu ini</label>
    </fieldset>`,
    )
    .join("");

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
    <a class="brand" href="/"><span class="brand-mark" aria-hidden="true">G</span><span class="brand-text">Gezy<em>Academy</em></span></a>
    <span class="admin-title">Panel Admin — Isi Penawaran</span>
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
    <div class="admin-actions">
      <a class="btn btn-ghost" href="/?pratinjau=1" target="_blank" rel="noopener">Pratinjau Draft</a>
      <form method="post" action="/admin/terbitkan">
        <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
        <button class="btn btn-primary" type="submit">Terbitkan Draft</button>
      </form>
      <a class="btn btn-ghost" href="/" target="_blank" rel="noopener">Lihat Halaman Terbit</a>
    </div>

    <form method="post" action="/admin/simpan" class="admin-form">
      <input type="hidden" name="csrf" value="${esc(opts.csrf)}">

      <section class="admin-section">
        <h2>Hero &amp; Promo</h2>
        <div class="form-grid">
          ${field("Label kecil di atas judul", textInput("hero_badge", content.hero.badge, LIMITS.badge))}
          ${field("Teks tombol utama", textInput("hero_cta", content.hero.ctaText, LIMITS.ctaText))}
        </div>
        ${field("Judul besar", textInput("hero_title", content.hero.title, LIMITS.title))}
        ${field("Subjudul", textArea("hero_subtitle", content.hero.subtitle, LIMITS.subtitle))}
        ${field("Banner promo (kosongkan untuk menyembunyikan)", textInput("hero_promo", content.hero.promoBanner, LIMITS.promoBanner))}
        <label class="check-field"><input type="checkbox" name="hero_open" value="1" ${content.hero.registrationOpen ? "checked" : ""}> Pendaftaran dibuka</label>
      </section>

      <section class="admin-section">
        <h2>Program, Level &amp; Paket</h2>
        ${programFields}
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

      <section class="admin-section">
        <h2>Pengaturan</h2>
        ${field("Nomor WhatsApp admin (kosongkan untuk menyembunyikan tombol WA)", textInput("settings_wa", content.settings.adminWhatsapp, LIMITS.adminWhatsapp), "Contoh format: 62812xxxxxxx. Nomor ini akan tampil sebagai tautan publik.")}
        ${field("Info pembayaran (tampil di halaman daftar)", textArea("settings_payment", content.settings.paymentInfo, LIMITS.paymentInfo))}
        ${field("Pengumuman di atas halaman (kosongkan untuk menyembunyikan)", textInput("settings_announcement", content.settings.announcement, LIMITS.announcement))}
      </section>

      <div class="admin-savebar">
        <button class="btn btn-primary btn-large" type="submit">Simpan sebagai Draft</button>
        <span>Simpan belum mengubah halaman publik. Periksa lewat Pratinjau, lalu Terbitkan.</span>
      </div>
    </form>
  </main>`;
  return adminLayout("Isi Penawaran", body);
}
