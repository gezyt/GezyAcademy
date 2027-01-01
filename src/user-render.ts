import { formatRupiah, publicPrograms, sortedPrograms, type Program, type SiteContent } from "./content";
import { avatarHtml, esc, footer, header, layout, participantFooter, participantSidebar, passwordInput, priceHtml, waLink } from "./render";
import { displayWa, enrollmentFinalPrice, formatTanggal, type Enrollment, type User } from "./users";
import type { BonusClaim, Certificate, PaymentProof } from "./fase3";
import { resolveSections, visibleBonus } from "./content";

export interface DaftarValues {
  nama?: string;
  wa?: string;
  programSlug?: string;
  coupon?: string;
  referralCode?: string;
  points?: string;
}

function programOptions(
  content: SiteContent,
  selectedSlug: string | null,
  enrolledSlugs: Set<string>,
  quotaFullSlugs: Set<string>,
): string {
  return publicPrograms(content)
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
    referralCode?: string;
    pointBalance?: number;
  } = {},
): string {
  const programs = sortedPrograms(content);
  const selectedFound =
    programs.find((p) => p.slug === (opts.values?.programSlug ?? opts.selectedSlug)) ?? null;
  const selected =
    selectedFound && selectedFound.published && selectedFound.status !== "nonaktif" ? selectedFound : null;
  const loggedIn = Boolean(opts.user);
  const closed = !content.hero.registrationOpen;

  const form = closed
    ? `<article class="glass daftar-card">
        <h1>Pendaftaran sedang ditutup</h1>
        <p>Pendaftaran Gezy Academy saat ini sedang ditutup. Pantau pengumuman di halaman utama untuk batch berikutnya.</p>
        <a class="btn btn-ghost btn-large" href="/#level">Kembali ke Pilihan Penawaran</a>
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
                   ${passwordInput('name="password" minlength="8" maxlength="128" autocomplete="new-password" required')}
                   <small>Minimal 8 karakter. Jangan memakai password yang sama dengan akun penting lain.</small>
                 </label>
                 <label class="form-field"><span>Ulangi password</span>
                   ${passwordInput('name="password_confirm" minlength="8" maxlength="128" autocomplete="new-password" required')}
                 </label>`
          }
          ${
            loggedIn
              ? (opts.pointBalance ?? 0) > 0
                ? `<label class="form-field"><span>Pakai poin referral (saldo Anda ${esc(formatRupiah(opts.pointBalance ?? 0))})</span>
                     <input type="number" name="points" value="${esc(opts.values?.points ?? "")}" min="0" step="500" placeholder="Contoh: 25000">
                     <small>Kosongkan bila tidak memakai poin. Minimal penukaran ${esc(formatRupiah(content.referral.minRedeem))}, potongan maksimal ${esc(content.referral.maxDiscountPercent)}% harga sesudah kupon.</small>
                   </label>`
                : `<p class="program-meta">Saldo poin referral Anda masih kosong. <a href="/ajak-teman">Ajak rekan</a> untuk mengumpulkan poin ${esc(content.referral.percent)}% dari pembayaran mereka yang lunas.</p>`
              : `<label class="form-field"><span>Kode referral rekan (bila ada)</span>
                   <input type="text" name="referral_code" value="${esc(opts.values?.referralCode ?? opts.referralCode ?? "")}" maxlength="20" autocomplete="off" placeholder="Contoh: GA-8K2P9X" style="text-transform:uppercase">
                   <small>Kosongkan bila mendaftar sendiri. Kode ini mencatat rekan yang mengajak Anda.</small>
                 </label>`
          }
          <label class="form-field"><span>Kode kupon promo (bila ada)</span>
            <input type="text" name="coupon" value="${esc(opts.values?.coupon ?? "")}" maxlength="40" autocomplete="off" placeholder="Contoh: PROMO10" style="text-transform:uppercase">
            <small>Kosongkan bila tidak punya kupon. Potongan langsung mengurangi harga program ini.</small>
          </label>
          <button class="btn btn-primary btn-large" type="submit">${loggedIn ? "Ikuti Program Ini" : "Daftar dan Langsung Masuk"}</button>
        </form>
        ${loggedIn ? `<p><a href="/dashboard">← Kembali ke dashboard</a></p>` : `<p>Sudah punya akun? <a href="/masuk">Masuk di sini</a>.</p>`}
      </article>`;

  // Peserta login menambah program: shell sidebar yang sama seperti
  // dashboard (0.10.3), bukan halaman publik tanpa sidebar.
  const participant = Boolean(loggedIn && opts.csrf);
  const body = `
${header(content, { loggedIn, user: opts.user ?? null })}
${participant ? participantSidebar("dashboard", opts.csrf!) : ""}
<main class="daftar-main${participant ? " participant-page-main" : ""}">
  <div class="daftar-inner">
    ${selectedProgramCard(selected)}
    ${form}
  </div>
</main>
${footer(content, { participant })}`;
  return layout(loggedIn ? "Tambah Program — Gezy Academy" : "Daftar — Gezy Academy", body, {
    headerLogo: resolveSections(content).headerLogo,
  });
}

export function renderMasuk(
  content: SiteContent,
  opts: { error?: string; wa?: string; next?: string } = {},
): string {
  const body = `
${header(content)}
<main class="daftar-main">
  <div class="daftar-inner narrow-form">
    <article class="glass daftar-card">
      <h1>Masuk ke Gezy Academy</h1>
      <p>Masuk memakai nomor WhatsApp yang Anda daftarkan dan password buatan Anda sendiri.</p>
      ${opts.error ? `<p class="form-error" role="alert">${esc(opts.error)}</p>` : ""}
      <form method="post" action="/masuk${opts.next ? `?next=${encodeURIComponent(opts.next)}` : ""}" class="admin-form">
        <label class="form-field"><span>Nomor WhatsApp</span>
          <input type="tel" name="wa" value="${esc(opts.wa ?? "")}" maxlength="20" autocomplete="username" inputmode="tel" placeholder="Contoh: 08127654329" required autofocus>
        </label>
        <label class="form-field"><span>Password</span>
          ${passwordInput('name="password" maxlength="128" autocomplete="current-password" required')}
        </label>
        <button class="btn btn-primary btn-large" type="submit">Masuk</button>
      </form>
      <p>Lupa password? Hubungi admin Gezy Academy untuk dibantu reset.</p>
      <p>Belum punya akun? <a href="/daftar">Daftar di sini</a>.</p>
    </article>
  </div>
</main>
${footer(content)}`;
  return layout("Masuk — Gezy Academy", body, { headerLogo: resolveSections(content).headerLogo });
}

function statusBadge(enrollment: Enrollment, proof?: PaymentProof | null): string {
  if (enrollment.payment_status === "paid") {
    return `<span class="status-badge is-paid">Lunas · Aktif</span>`;
  }
  if (proof?.status === "pending") {
    return `<span class="status-badge is-review">Bukti menunggu pemeriksaan</span>`;
  }
  if (proof?.status === "rejected") {
    return `<span class="status-badge is-disabled">Bukti ditolak</span>`;
  }
  return enrollmentFinalPrice(enrollment) === null
    ? `<span class="status-badge is-unpaid">Menunggu konsultasi</span>`
    : `<span class="status-badge is-unpaid">Menunggu pembayaran</span>`;
}

function proofBox(enrollment: Enrollment, proof: PaymentProof | null | undefined, csrf: string): string {
  if (enrollment.payment_status === "paid" || enrollmentFinalPrice(enrollment) === null) return "";
  const statusLine =
    proof?.status === "pending"
      ? `<p class="form-success">Bukti pembayaran Anda sudah kami terima dan sedang menunggu pemeriksaan admin. <a href="/bukti/${proof.id}" target="_blank" rel="noopener">Lihat bukti yang diunggah</a></p>`
      : proof?.status === "rejected"
        ? `<p class="form-error">Bukti pembayaran ditolak admin${proof.admin_note ? `: ${esc(proof.admin_note)}` : "."} Silakan unggah bukti yang benar.</p>`
        : proof?.status === "approved"
          ? `<p class="program-meta">Bukti sebelumnya sudah disetujui. Bila diminta admin, unggah bukti baru di bawah ini.</p>`
          : "";
  const showForm = proof?.status !== "pending";
  return `<div class="proof-box">
    <h4>Unggah Bukti Pembayaran</h4>
    ${statusLine}
    ${
      showForm
        ? `<form method="post" action="/dashboard/bukti" enctype="multipart/form-data" class="admin-form">
             <input type="hidden" name="csrf" value="${esc(csrf)}">
             <input type="hidden" name="enrollment_id" value="${enrollment.id}">
             <label class="form-field"><span>Berkas bukti transfer (JPG/PNG/WebP/PDF, maks 5 MB)</span>
               <input type="file" name="proof" accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf" required>
             </label>
             <button class="btn btn-primary" type="submit">Kirim Bukti Pembayaran</button>
           </form>`
        : ""
    }
  </div>`;
}

function bonusClaimBox(
  content: SiteContent,
  enrollment: Enrollment,
  claim: BonusClaim | null | undefined,
  csrf: string,
): string {
  const program = content.programs.find((p) => p.slug === enrollment.program_slug);
  if (!program?.bonusEligible) return "";
  if (enrollment.payment_status !== "paid") {
    return `<div class="bonus-claim-box"><h4>Bonus Aplikasi Gezy</h4>
      <p>Setelah pembayaran lunas, Anda bisa memilih 1 aplikasi bonus dari katalog di sini.</p></div>`;
  }
  const catalog = visibleBonus(content);
  const statusLabel =
    claim?.status === "diproses"
      ? "Sedang diproses admin"
      : claim?.status === "selesai"
        ? "Selesai diserahkan"
        : "Pilihan tercatat, menunggu diproses admin";
  const locked = claim && claim.status !== "dipilih";
  return `<div class="bonus-claim-box">
    <h4>Bonus Aplikasi Gezy</h4>
    ${
      claim
        ? `<p>Pilihan Anda: <strong>${esc(claim.bonus_name)}</strong> · <span class="status-badge is-review">${esc(statusLabel)}</span></p>
           ${claim.admin_note ? `<p class="program-meta">Catatan admin: ${esc(claim.admin_note)}</p>` : ""}`
        : `<p>Anda berhak memilih 1 aplikasi bonus. Pilihan masih bisa diganti selama belum diproses admin.</p>`
    }
    ${
      locked
        ? `<p class="program-meta">Pilihan sudah terkunci karena sedang/sudah diproses admin.</p>`
        : catalog.length
          ? `<form method="post" action="/dashboard/klaim-bonus" class="admin-form">
               <input type="hidden" name="csrf" value="${esc(csrf)}">
               <input type="hidden" name="enrollment_id" value="${enrollment.id}">
               <label class="form-field"><span>${claim ? "Ganti pilihan aplikasi bonus" : "Pilih aplikasi bonus"}</span>
                 <select name="bonus_id" required>
                   ${catalog.map((b) => `<option value="${esc(b.id)}" ${claim?.bonus_id === b.id ? "selected" : ""}>${esc(b.name)} — ${esc(b.category)}</option>`).join("")}
                 </select>
               </label>
               <button class="btn btn-primary" type="submit">${claim ? "Simpan Pilihan Baru" : "Klaim Bonus Ini"}</button>
             </form>`
          : `<p class="program-meta">Katalog bonus sedang disiapkan admin.</p>`
    }
  </div>`;
}

function enrollmentCard(
  content: SiteContent,
  user: User,
  enrollment: Enrollment,
  extras: { csrf: string; proof?: PaymentProof | null; claim?: BonusClaim | null; certificate?: Certificate | null },
): string {
  const program = content.programs.find((p) => p.slug === enrollment.program_slug);
  const paid = enrollment.payment_status === "paid" && enrollment.status === "active";
  const finalPrice = enrollmentFinalPrice(enrollment);
  const nominal = finalPrice === null ? "konsultasi (belum disepakati)" : formatRupiah(finalPrice);
  const wa = waLink(
    content.settings.adminWhatsapp,
    `Halo admin Gezy Academy, saya ${user.nama} (${displayWa(user.wa_normalized)}) ingin konfirmasi pembayaran ${enrollment.program_name} sebesar ${nominal}.`,
  );
  const links =
    paid && program && (program.classLink || program.lmsLink)
      ? `<div class="class-links">
           ${program.classLink ? `<a class="btn btn-primary" href="${esc(program.classLink)}" rel="noopener">Masuk Kelas Live (Meet/Zoom)</a>` : ""}
           ${program.lmsLink ? `<a class="btn btn-lms" href="${esc(program.lmsLink)}" rel="noopener">Buka LMS</a>` : ""}
         </div>`
      : paid
        ? `<p class="program-meta">Tautan kelas live dan LMS akan tampil di sini setelah admin mengisinya.</p>`
        : "";

  return `<article class="glass enrollment-card">
    <div class="enrollment-head">
      <h3>${esc(enrollment.program_name)}</h3>
      ${statusBadge(enrollment, extras.proof)}
    </div>
    <p class="enrollment-price">${finalPrice === null ? "Harga konsultasi" : esc(formatRupiah(finalPrice))}</p>
    ${
      enrollment.coupon_code && enrollment.discount_amount > 0
        ? `<p class="program-meta">Harga awal ${esc(formatRupiah(enrollment.original_price))} · Kupon ${esc(enrollment.coupon_code)} −${esc(formatRupiah(enrollment.discount_amount))}</p>`
        : ""
    }
    ${enrollment.points_used > 0 ? `<p class="program-meta">Dipotong poin referral ${esc(formatRupiah(enrollment.points_used))}.</p>` : ""}
    <p class="program-meta">Terdaftar ${esc(formatTanggal(enrollment.created_at))}${enrollment.paid_at ? ` · Lunas ${esc(formatTanggal(enrollment.paid_at))}` : ""}${program ? ` · ${esc(program.scheduleText)}` : ""}</p>
    ${
      paid
        ? links
        : `<div class="payment-box">
             <h4>${finalPrice === null ? "Langkah berikutnya" : "Cara membayar"}</h4>
             ${
               content.settings.paymentInfo
                 ? `<p>${esc(content.settings.paymentInfo)}</p>`
                 : `<p>Info pembayaran belum ditampilkan di sini. Silakan hubungi admin Gezy Academy untuk langkah ${finalPrice === null ? "konsultasi" : "pembayaran"}.</p>`
             }
             ${wa ? `<a class="btn btn-wa" href="${esc(wa)}" rel="noopener">Konfirmasi via WhatsApp Admin</a>` : ""}
             <p class="program-meta">Setelah pembayaran disetujui admin, tautan kelas live dan LMS tampil di kartu ini.</p>
           </div>`
    }
    ${proofBox(enrollment, extras.proof, extras.csrf)}
    ${bonusClaimBox(content, enrollment, extras.claim, extras.csrf)}
    ${
      extras.certificate
        ? `<div class="certificate-box"><h4>Sertifikat Anda</h4>
             <p>Nomor ${esc(extras.certificate.number)} · Terbit ${esc(formatTanggal(extras.certificate.issued_at))}</p>
             <a class="btn btn-primary" href="/sertifikat/${esc(extras.certificate.verify_code)}" target="_blank" rel="noopener">Lihat / Cetak Sertifikat</a>
           </div>`
        : enrollment.completed_at
          ? `<p class="program-meta">Program selesai ${esc(formatTanggal(enrollment.completed_at))}. Sertifikat diterbitkan admin.</p>`
          : ""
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
    proofs?: Map<number, PaymentProof>;
    claims?: Map<number, BonusClaim>;
    certificates?: Map<number, Certificate>;
    referral?: { balance: number; clicks: number; referees: number; paidEnrollments: number };
  },
): string {
  const { user, enrollments } = opts;
  const body = `
${header(content, { loggedIn: true, user })}
${participantSidebar("dashboard", opts.csrf)}
<main class="dashboard-main user-main">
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
    ${
      enrollments.some((e) => e.payment_status !== "paid" && enrollmentFinalPrice(e) !== null)
        ? `<div class="unpaid-banner" role="alert"><strong>Pengingat pembayaran:</strong> ada program Anda yang belum lunas. Selesaikan pembayaran lalu unggah buktinya di kartu program di bawah, agar tautan kelas live dan LMS terbuka.</div>`
        : ""
    }

    <section>
      <div class="dashboard-section-head">
        <h2>Program Saya</h2>
        <a class="btn btn-primary btn-small" href="/daftar">+ Tambah Program</a>
      </div>
      ${
        enrollments.length
          ? `<div class="enrollment-grid">${enrollments
              .map((e) =>
                enrollmentCard(content, user, e, {
                  csrf: opts.csrf,
                  proof: opts.proofs?.get(e.id) ?? null,
                  claim: opts.claims?.get(e.id) ?? null,
                  certificate: opts.certificates?.get(e.id) ?? null,
                }),
              )
              .join("")}</div>`
          : `<article class="glass daftar-card"><p>Anda belum mengikuti program apa pun.</p><a class="btn btn-primary" href="/daftar">Pilih Program</a></article>`
      }
    </section>

    <section class="glass daftar-card referral-dashboard-card">
      <h2>Ajak Rekan, Dapat Bonus</h2>
      <p>Saldo poin Anda <strong>${(opts.referral?.balance ?? 0) > 0 ? esc(formatRupiah(opts.referral!.balance)) : "0 poin"}</strong> · ${esc(opts.referral?.clicks ?? 0)} klik tautan · ${esc(opts.referral?.referees ?? 0)} pendaftar dari tautan Anda · ${esc(opts.referral?.paidEnrollments ?? 0)} enrollment teman sudah lunas.</p>
      <p class="program-meta">Setiap rekan yang mendaftar lewat tautan Anda dan lunas membayar memberi Anda poin ${esc(content.referral.percent)}% dari harga final programnya.</p>
      <a class="btn btn-primary" href="/ajak-teman">Buka Halaman Ajak Teman</a>
    </section>

    <section class="glass daftar-card password-card">
      <h2>Ganti Password</h2>
      <form method="post" action="/dashboard/ganti-password" class="admin-form">
        <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
        <label class="form-field"><span>Password saat ini</span>
          ${passwordInput('name="password_current" maxlength="128" autocomplete="current-password" required')}
        </label>
        <label class="form-field"><span>Password baru (minimal 8 karakter)</span>
          ${passwordInput('name="password_new" minlength="8" maxlength="128" autocomplete="new-password" required')}
        </label>
        <label class="form-field"><span>Ulangi password baru</span>
          ${passwordInput('name="password_confirm" minlength="8" maxlength="128" autocomplete="new-password" required')}
        </label>
        <button class="btn btn-ghost" type="submit">Simpan Password Baru</button>
      </form>
    </section>
  </div>
</main>
${participantFooter()}`;
  return layout("Dashboard Saya — Gezy Academy", body, {
    headerLogo: resolveSections(content).headerLogo,
  });
}

// Profil peserta (0.9.2): ubah nama + unggah/ganti/hapus foto profil.
// Foto dipotong persegi di browser (app.js) sebelum terkirim; server
// memvalidasi isi berkas dan batas ukuran yang dinyatakan di form.
export function renderProfil(
  content: SiteContent,
  opts: { user: User; csrf: string; message?: string; error?: string },
): string {
  const { user } = opts;
  const body = `
${header(content, { loggedIn: true, user })}
${participantSidebar("profil", opts.csrf)}
<main class="dashboard-main user-main">
  <div class="dashboard-inner narrow-form">
    <section class="dashboard-head">
      <div>
        <p class="hero-badge">Profil Peserta</p>
        <h1>Profil Saya</h1>
        <p class="program-meta">Username WhatsApp: ${esc(displayWa(user.wa_normalized))} (tidak bisa diubah di sini)</p>
      </div>
      <a class="btn btn-ghost" href="/dashboard">← Dashboard</a>
    </section>
    ${opts.message ? `<p class="form-success" role="status">${esc(opts.message)}</p>` : ""}
    ${opts.error ? `<p class="form-error" role="alert">${esc(opts.error)}</p>` : ""}
    <section class="glass daftar-card">
      <h2>Foto Profil</h2>
      <div class="profile-photo-row">
        ${avatarHtml(user, "profile-avatar")}
        <div>
          <form method="post" action="/profil/foto" enctype="multipart/form-data" class="admin-form">
            <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
            <label class="form-field"><span>${user.photo_name ? "Ganti foto" : "Unggah foto"} (JPG/PNG/WebP, maks 2 MB)</span>
              <input type="file" name="foto" accept="image/jpeg,image/png,image/webp" required data-photo-input>
              <small>Foto dipotong persegi otomatis dari tengah dan diperkecil sebelum terkirim.</small>
            </label>
            <button class="btn btn-primary" type="submit">${user.photo_name ? "Simpan Foto Baru" : "Simpan Foto"}</button>
          </form>
          ${
            user.photo_name
              ? `<form method="post" action="/profil/foto/hapus" class="profile-delete-form">
                   <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
                   <button class="btn btn-ghost btn-small" type="submit">Hapus Foto</button>
                 </form>`
              : ""
          }
        </div>
      </div>
    </section>
    <section class="glass daftar-card">
      <h2>Nama</h2>
      <form method="post" action="/profil/nama" class="admin-form">
        <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
        <label class="form-field"><span>Nama lengkap</span>
          <input type="text" name="nama" value="${esc(user.nama)}" maxlength="80" autocomplete="name" required>
          <small>Nama baru tampil di dashboard dan header. Sertifikat yang sudah terbit tetap memakai nama saat diterbitkan.</small>
        </label>
        <button class="btn btn-primary" type="submit">Simpan Nama</button>
      </form>
    </section>
  </div>
</main>
${participantFooter()}`;
  return layout("Profil Saya — Gezy Academy", body, {
    headerLogo: resolveSections(content).headerLogo,
  });
}
