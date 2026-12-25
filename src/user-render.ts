import { formatRupiah, sortedPrograms, type Program, type SiteContent } from "./content";
import { esc, footer, header, layout, priceHtml, waLink } from "./render";
import { displayWa, formatTanggal, type Enrollment, type User } from "./users";

export interface DaftarValues {
  nama?: string;
  wa?: string;
  programSlug?: string;
}

function programOptions(
  content: SiteContent,
  selectedSlug: string | null,
  enrolledSlugs: Set<string>,
  quotaFullSlugs: Set<string>,
): string {
  return sortedPrograms(content)
    .map((p) => {
      const enrolled = enrolledSlugs.has(p.slug);
      const full = quotaFullSlugs.has(p.slug) || p.status === "penuh";
      const inactive = p.status === "nonaktif";
      const disabled = enrolled || full || inactive;
      const suffix = enrolled
        ? " — sudah Anda ikuti"
        : full
          ? " — kuota penuh"
          : inactive
            ? " — belum dibuka"
            : "";
      return `<option value="${esc(p.slug)}" ${p.slug === selectedSlug ? "selected" : ""} ${disabled ? "disabled" : ""}>${esc(p.name)} · ${esc(formatRupiah(p.price))}${esc(suffix)}</option>`;
    })
    .join("");
}

function selectedProgramCard(program: Program | null): string {
  if (!program) return "";
  return `<article class="glass daftar-card">
    <p class="hero-badge">Pilihan Anda</p>
    <h2>${esc(program.name)}</h2>
    <p class="program-tagline">${esc(program.tagline)}</p>
    ${priceHtml(program)}
    ${program.bonusNote ? `<p class="bonus-note">${esc(program.bonusNote)}</p>` : ""}
    <p class="program-meta">${esc(program.scheduleText)}${program.quota ? ` · Kuota ${esc(program.quota)} peserta` : ""}</p>
  </article>`;
}

export function renderDaftarForm(
  content: SiteContent,
  opts: {
    selectedSlug?: string | null;
    values?: DaftarValues;
    error?: string;
    user?: User | null;
    csrf?: string;
    enrolledSlugs?: Set<string>;
    quotaFullSlugs?: Set<string>;
  } = {},
): string {
  const programs = sortedPrograms(content);
  const selected =
    programs.find((p) => p.slug === (opts.values?.programSlug ?? opts.selectedSlug)) ?? null;
  const loggedIn = Boolean(opts.user);
  const closed = !content.hero.registrationOpen;

  const form = closed
    ? `<article class="glass daftar-card">
        <h1>Pendaftaran sedang ditutup</h1>
        <p>Pendaftaran Gezy Academy saat ini sedang ditutup. Pantau pengumuman di halaman utama untuk batch berikutnya.</p>
        <a class="btn btn-ghost btn-large" href="/#level">Kembali ke Pilihan Level</a>
      </article>`
    : `<article class="glass daftar-card">
        <h1>${loggedIn ? "Tambah Program" : "Daftar Gezy Academy"}</h1>
        <p>${
          loggedIn
            ? `Anda masuk sebagai <strong>${esc(opts.user!.nama)}</strong> (${esc(displayWa(opts.user!.wa_normalized))}). Pilih program tambahan, tanpa perlu membuat akun lagi.`
            : "Isi nama, nomor WhatsApp, pilih program, dan buat password Anda sendiri. Nomor WhatsApp menjadi username untuk masuk, dan akun Anda langsung aktif."
        }</p>
        ${opts.error ? `<p class="form-error" role="alert">${esc(opts.error)}</p>` : ""}
        <form method="post" action="/daftar" class="admin-form">
          ${loggedIn && opts.csrf ? `<input type="hidden" name="csrf" value="${esc(opts.csrf)}">` : ""}
          ${
            loggedIn
              ? ""
              : `<label class="form-field"><span>Nama lengkap</span>
                   <input type="text" name="nama" value="${esc(opts.values?.nama ?? "")}" maxlength="80" autocomplete="name" required>
                 </label>
                 <label class="form-field"><span>Nomor WhatsApp (menjadi username)</span>
                   <input type="tel" name="wa" value="${esc(opts.values?.wa ?? "")}" maxlength="20" autocomplete="tel" inputmode="tel" placeholder="Contoh: 08127654329" required>
                   <small>Gunakan nomor WhatsApp aktif Anda, format 08…</small>
                 </label>`
          }
          <label class="form-field"><span>Pilih program</span>
            <select name="program" required>
              <option value="" ${selected ? "" : "selected"} disabled>— Pilih program —</option>
              ${programOptions(content, selected?.slug ?? null, opts.enrolledSlugs ?? new Set(), opts.quotaFullSlugs ?? new Set())}
            </select>
          </label>
          ${
            loggedIn
              ? ""
              : `<label class="form-field"><span>Buat password</span>
                   <input type="password" name="password" minlength="8" maxlength="128" autocomplete="new-password" required>
                   <small>Minimal 8 karakter. Jangan memakai password yang sama dengan akun penting lain.</small>
                 </label>
                 <label class="form-field"><span>Ulangi password</span>
                   <input type="password" name="password_confirm" minlength="8" maxlength="128" autocomplete="new-password" required>
                 </label>`
          }
          <button class="btn btn-primary btn-large" type="submit">${loggedIn ? "Ikuti Program Ini" : "Daftar dan Langsung Masuk"}</button>
        </form>
        ${loggedIn ? `<p><a href="/dashboard">← Kembali ke dashboard</a></p>` : `<p>Sudah punya akun? <a href="/masuk">Masuk di sini</a>.</p>`}
      </article>`;

  const body = `
${header(content, { loggedIn })}
<main class="daftar-main">
  <div class="daftar-inner">
    ${selectedProgramCard(selected)}
    ${form}
  </div>
</main>
${footer(content)}`;
  return layout(loggedIn ? "Tambah Program — Gezy Academy" : "Daftar — Gezy Academy", body);
}

export function renderMasuk(
  content: SiteContent,
  opts: { error?: string; wa?: string } = {},
): string {
  const body = `
${header(content)}
<main class="daftar-main">
  <div class="daftar-inner narrow-form">
    <article class="glass daftar-card">
      <h1>Masuk ke Gezy Academy</h1>
      <p>Masuk memakai nomor WhatsApp yang Anda daftarkan dan password buatan Anda sendiri.</p>
      ${opts.error ? `<p class="form-error" role="alert">${esc(opts.error)}</p>` : ""}
      <form method="post" action="/masuk" class="admin-form">
        <label class="form-field"><span>Nomor WhatsApp</span>
          <input type="tel" name="wa" value="${esc(opts.wa ?? "")}" maxlength="20" autocomplete="username" inputmode="tel" placeholder="Contoh: 08127654329" required autofocus>
        </label>
        <label class="form-field"><span>Password</span>
          <input type="password" name="password" maxlength="128" autocomplete="current-password" required>
        </label>
        <button class="btn btn-primary btn-large" type="submit">Masuk</button>
      </form>
      <p>Lupa password? Hubungi admin Gezy Academy untuk dibantu reset.</p>
      <p>Belum punya akun? <a href="/daftar">Daftar di sini</a>.</p>
    </article>
  </div>
</main>
${footer(content)}`;
  return layout("Masuk — Gezy Academy", body);
}

function statusBadge(enrollment: Enrollment): string {
  if (enrollment.payment_status === "paid") {
    return `<span class="status-badge is-paid">Lunas · Aktif</span>`;
  }
  return enrollment.price === null
    ? `<span class="status-badge is-unpaid">Menunggu konsultasi</span>`
    : `<span class="status-badge is-unpaid">Menunggu pembayaran</span>`;
}

function enrollmentCard(content: SiteContent, user: User, enrollment: Enrollment): string {
  const program = content.programs.find((p) => p.slug === enrollment.program_slug);
  const paid = enrollment.payment_status === "paid" && enrollment.status === "active";
  const nominal = enrollment.price === null ? "konsultasi (belum disepakati)" : formatRupiah(enrollment.price);
  const wa = waLink(
    content.settings.adminWhatsapp,
    `Halo admin Gezy Academy, saya ${user.nama} (${displayWa(user.wa_normalized)}) ingin konfirmasi pembayaran ${enrollment.program_name} sebesar ${nominal}.`,
  );
  const links =
    paid && program && (program.classLink || program.lmsLink)
      ? `<div class="class-links">
           ${program.classLink ? `<a class="btn btn-primary" href="${esc(program.classLink)}" rel="noopener">Masuk Kelas Live (Meet/Zoom)</a>` : ""}
           ${program.lmsLink ? `<a class="btn btn-ghost" href="${esc(program.lmsLink)}" rel="noopener">Buka LMS</a>` : ""}
         </div>`
      : paid
        ? `<p class="program-meta">Tautan kelas live dan LMS akan tampil di sini setelah admin mengisinya.</p>`
        : "";

  return `<article class="glass enrollment-card">
    <div class="enrollment-head">
      <h3>${esc(enrollment.program_name)}</h3>
      ${statusBadge(enrollment)}
    </div>
    <p class="enrollment-price">${enrollment.price === null ? "Harga konsultasi" : esc(formatRupiah(enrollment.price))}</p>
    <p class="program-meta">Terdaftar ${esc(formatTanggal(enrollment.created_at))}${enrollment.paid_at ? ` · Lunas ${esc(formatTanggal(enrollment.paid_at))}` : ""}${program ? ` · ${esc(program.scheduleText)}` : ""}</p>
    ${
      paid
        ? links
        : `<div class="payment-box">
             <h4>${enrollment.price === null ? "Langkah berikutnya" : "Cara membayar"}</h4>
             ${
               content.settings.paymentInfo
                 ? `<p>${esc(content.settings.paymentInfo)}</p>`
                 : `<p>Info pembayaran belum ditampilkan di sini. Silakan hubungi admin Gezy Academy untuk langkah ${enrollment.price === null ? "konsultasi" : "pembayaran"}.</p>`
             }
             ${wa ? `<a class="btn btn-wa" href="${esc(wa)}" rel="noopener">Konfirmasi via WhatsApp Admin</a>` : ""}
             <p class="program-meta">Setelah admin menandai lunas, tautan kelas live dan LMS tampil di kartu ini.</p>
           </div>`
    }
  </article>`;
}

export function renderDashboard(
  content: SiteContent,
  opts: {
    user: User;
    enrollments: Enrollment[];
    csrf: string;
    message?: string;
    error?: string;
  },
): string {
  const { user, enrollments } = opts;
  const body = `
${header(content, { loggedIn: true })}
<main class="dashboard-main">
  <div class="dashboard-inner">
    <section class="dashboard-head">
      <div>
        <p class="hero-badge">Dashboard Peserta</p>
        <h1>Halo, ${esc(user.nama)}</h1>
        <p class="program-meta">Username WhatsApp: ${esc(displayWa(user.wa_normalized))}</p>
      </div>
      <form method="post" action="/keluar">
        <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
        <button class="btn btn-ghost" type="submit">Keluar</button>
      </form>
    </section>
    ${opts.message ? `<p class="form-success" role="status">${esc(opts.message)}</p>` : ""}
    ${opts.error ? `<p class="form-error" role="alert">${esc(opts.error)}</p>` : ""}
    ${content.settings.announcement ? `<div class="announcement dashboard-announcement">${esc(content.settings.announcement)}</div>` : ""}

    <section>
      <div class="dashboard-section-head">
        <h2>Program Saya</h2>
        <a class="btn btn-primary btn-small" href="/daftar">+ Tambah Program</a>
      </div>
      ${
        enrollments.length
          ? `<div class="enrollment-grid">${enrollments.map((e) => enrollmentCard(content, user, e)).join("")}</div>`
          : `<article class="glass daftar-card"><p>Anda belum mengikuti program apa pun.</p><a class="btn btn-primary" href="/daftar">Pilih Program</a></article>`
      }
    </section>

    <section class="glass daftar-card password-card">
      <h2>Ganti Password</h2>
      <form method="post" action="/dashboard/ganti-password" class="admin-form">
        <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
        <label class="form-field"><span>Password saat ini</span>
          <input type="password" name="password_current" maxlength="128" autocomplete="current-password" required>
        </label>
        <label class="form-field"><span>Password baru (minimal 8 karakter)</span>
          <input type="password" name="password_new" minlength="8" maxlength="128" autocomplete="new-password" required>
        </label>
        <label class="form-field"><span>Ulangi password baru</span>
          <input type="password" name="password_confirm" minlength="8" maxlength="128" autocomplete="new-password" required>
        </label>
        <button class="btn btn-ghost" type="submit">Simpan Password Baru</button>
      </form>
    </section>
  </div>
</main>
${footer(content)}`;
  return layout("Dashboard Saya — Gezy Academy", body);
}
