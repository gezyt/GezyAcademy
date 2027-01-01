import { formatRupiah, resolveSections, sortedPrograms, type SiteContent } from "./content";
import { adminLayout, adminNav } from "./admin-render";
import { bellButton, brandMark, esc, layout, themeToggleButton } from "./render";
import { displayWa, enrollmentFinalPrice, formatTanggal, type ParticipantRow } from "./users";
import type { AdminSummary, Certificate, ClaimRow, Coupon } from "./fase3";

function adminHeader(title: string, csrf: string, headerLogo = ""): string {
  return `<header class="site-header admin-header">
    <a class="brand" href="/">${brandMark(headerLogo)}<span class="brand-text">Gezy<em>Academy</em></span></a>
    <span class="admin-title">Panel Admin — ${esc(title)}</span>
    ${bellButton()}
    ${themeToggleButton()}
    <form method="post" action="/admin/logout">
      <input type="hidden" name="csrf" value="${esc(csrf)}">
      <button class="btn btn-ghost btn-small" type="submit">Keluar</button>
    </form>
  </header>`;
}

export function renderAdminRingkasan(
  summary: AdminSummary,
  unpaid: ParticipantRow[],
  opts: { csrf: string; message?: string; error?: string; lmsLink?: string; headerLogo?: string },
): string {
  const cards: [string, string][] = [
    ["Total peserta", String(summary.totalPeserta)],
    ["Total enrollment", String(summary.totalEnrollment)],
    ["Sudah lunas", String(summary.lunas)],
    ["Belum bayar", String(summary.belumBayar)],
    ["Bukti menunggu pemeriksaan", String(summary.menungguPemeriksaan)],
    ["Klaim bonus berjalan", String(summary.klaimBerjalan)],
    ["Total pendapatan (lunas)", formatRupiah(summary.totalPendapatan)],
  ];
  const unpaidRows = unpaid
    .map((row) => {
      const nominal = formatRupiah(enrollmentFinalPrice(row));
      const text = `Halo ${row.user_nama}, ini pengingat dari Gezy Academy. Pembayaran program ${row.program_name} sebesar ${nominal} masih kami tunggu. Setelah membayar, silakan unggah bukti pembayaran di dashboard Anda agar tautan kelas terbuka. Terima kasih.`;
      return `<tr>
        <td data-label="Peserta"><strong>${esc(row.user_nama)}</strong><br><span class="table-muted">${esc(displayWa(row.wa_normalized))}</span></td>
        <td data-label="Program">${esc(row.program_name)}</td>
        <td data-label="Tagihan">${esc(nominal)}${row.coupon_code ? `<br><span class="table-muted">Kupon ${esc(row.coupon_code)}</span>` : ""}</td>
        <td data-label="Terdaftar">${esc(formatTanggal(row.created_at))}</td>
        <td data-label="Terakhir diingatkan">${row.last_reminded_at ? esc(formatTanggal(row.last_reminded_at)) : "Belum pernah"}</td>
        <td data-label="Aksi" class="participant-actions">
          <a class="btn btn-wa btn-small" target="_blank" rel="noopener" href="https://wa.me/${esc(row.wa_normalized)}?text=${encodeURIComponent(text)}">Kirim Pengingat via WA</a>
          <form method="post" action="/admin/peserta/ingatkan">
            <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
            <input type="hidden" name="enrollment_id" value="${row.id}">
            <input type="hidden" name="back" value="ringkasan">
            <button class="btn btn-ghost btn-small" type="submit">Tandai Sudah Diingatkan</button>
          </form>
        </td>
      </tr>`;
    })
    .join("");

  const body = `${adminHeader("Ringkasan", opts.csrf, opts.headerLogo)}
  <main class="admin-main admin-main-wide">
    ${opts.message ? `<p class="form-success" role="status">${esc(opts.message)}</p>` : ""}
    ${opts.error ? `<p class="form-error" role="alert">${esc(opts.error)}</p>` : ""}
    ${adminNav(opts.csrf, "ringkasan", opts.lmsLink)}
    <section class="summary-grid">
      ${cards
        .map(
          ([label, value]) => `<article class="glass summary-card"><span>${esc(label)}</span><strong>${esc(value)}</strong></article>`,
        )
        .join("")}
    </section>

    <section class="admin-section">
      <h2>Rincian per Program</h2>
      ${
        summary.perProgram.length
          ? `<div class="table-wrap"><table class="participant-table">
              <thead><tr><th>Program</th><th>Enrollment</th><th>Lunas</th><th>Pendapatan</th></tr></thead>
              <tbody>${summary.perProgram
                .map(
                  (r) => `<tr><td data-label="Program">${esc(r.program_name)}</td>
                    <td data-label="Enrollment">${r.total}</td>
                    <td data-label="Lunas">${r.lunas}</td>
                    <td data-label="Pendapatan">${esc(formatRupiah(r.pendapatan))}</td></tr>`,
                )
                .join("")}</tbody></table></div>`
          : `<p class="table-muted">Belum ada enrollment.</p>`
      }
    </section>

    <section class="admin-section">
      <h2>Pengingat Peserta Belum Bayar</h2>
      <p class="table-muted">Tombol WA membuka WhatsApp admin dengan pesan pengingat terisi. Pengiriman tetap manual oleh admin, bukan otomatis.</p>
      ${
        unpaid.length
          ? `<div class="table-wrap"><table class="participant-table">
              <thead><tr><th>Peserta</th><th>Program</th><th>Tagihan</th><th>Terdaftar</th><th>Terakhir diingatkan</th><th>Aksi</th></tr></thead>
              <tbody>${unpaidRows}</tbody></table></div>`
          : `<article class="glass daftar-card"><p>Tidak ada peserta yang belum bayar. Kerja bagus.</p></article>`
      }
    </section>
  </main>`;
  return adminLayout("Ringkasan", body, opts.headerLogo);
}

export function renderAdminKupon(
  content: SiteContent,
  coupons: Coupon[],
  opts: { csrf: string; message?: string; error?: string; lmsLink?: string },
): string {
  const programs = sortedPrograms(content);
  const programName = (slug: string | null) =>
    slug ? (programs.find((p) => p.slug === slug)?.name ?? slug) : "Semua program";
  const rows = coupons
    .map(
      (c) => `<tr>
        <td data-label="Kode"><strong>${esc(c.code)}</strong>${c.active ? "" : `<br><span class="status-badge is-disabled">Nonaktif</span>`}</td>
        <td data-label="Potongan">${c.kind === "percent" ? `${c.value}%` : esc(formatRupiah(c.value))}</td>
        <td data-label="Berlaku untuk">${esc(programName(c.program_slug))}</td>
        <td data-label="Kuota">${c.used} terpakai${c.quota > 0 ? ` dari ${c.quota}` : " (tak terbatas)"}</td>
        <td data-label="Kedaluwarsa">${c.expires_at ? esc(c.expires_at) : "—"}</td>
        <td data-label="Aksi" class="participant-actions">
          <form method="post" action="/admin/kupon/status">
            <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
            <input type="hidden" name="coupon_id" value="${c.id}">
            <input type="hidden" name="active" value="${c.active ? "0" : "1"}">
            <button class="btn btn-ghost btn-small" type="submit">${c.active ? "Nonaktifkan" : "Aktifkan"}</button>
          </form>
          <form method="post" action="/admin/kupon/hapus">
            <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
            <input type="hidden" name="coupon_id" value="${c.id}">
            <button class="btn btn-danger btn-small" type="submit">Hapus</button>
          </form>
        </td>
      </tr>`,
    )
    .join("");

  const body = `${adminHeader("Kupon Promo", opts.csrf, resolveSections(content).headerLogo)}
  <main class="admin-main admin-main-wide">
    ${opts.message ? `<p class="form-success" role="status">${esc(opts.message)}</p>` : ""}
    ${opts.error ? `<p class="form-error" role="alert">${esc(opts.error)}</p>` : ""}
    ${adminNav(opts.csrf, "kupon", opts.lmsLink)}
    <section class="admin-section">
      <h2>Buat Kupon Baru</h2>
      <form method="post" action="/admin/kupon" class="admin-form glass daftar-card">
        <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
        <div class="form-grid">
          <label class="form-field"><span>Kode kupon</span>
            <input type="text" name="code" maxlength="40" required placeholder="Contoh: BATCHPERDANA" style="text-transform:uppercase">
            <small>Huruf besar, tanpa spasi. Peserta mengetik kode ini saat mendaftar.</small>
          </label>
          <label class="form-field"><span>Jenis potongan</span>
            <select name="kind">
              <option value="percent">Persen (%)</option>
              <option value="nominal">Nominal (Rp)</option>
            </select>
          </label>
          <label class="form-field"><span>Nilai potongan</span>
            <input type="number" name="value" min="1" step="1" required placeholder="10 untuk 10%, atau 25000 untuk Rp25.000">
          </label>
          <label class="form-field"><span>Berlaku untuk</span>
            <select name="program_slug">
              <option value="">Semua program</option>
              ${programs.map((p) => `<option value="${esc(p.slug)}">${esc(p.name)}</option>`).join("")}
            </select>
          </label>
          <label class="form-field"><span>Kuota pakai (0 = tak terbatas)</span>
            <input type="number" name="quota" min="0" step="1" value="0">
          </label>
          <label class="form-field"><span>Tanggal kedaluwarsa (opsional)</span>
            <input type="date" name="expires_at">
          </label>
        </div>
        <button class="btn btn-primary btn-large" type="submit">Buat Kupon</button>
      </form>
    </section>
    <section class="admin-section">
      <h2>Daftar Kupon</h2>
      ${
        coupons.length
          ? `<div class="table-wrap"><table class="participant-table">
              <thead><tr><th>Kode</th><th>Potongan</th><th>Berlaku untuk</th><th>Kuota</th><th>Kedaluwarsa</th><th>Aksi</th></tr></thead>
              <tbody>${rows}</tbody></table></div>`
          : `<article class="glass daftar-card"><p>Belum ada kupon. Buat kupon pertama di atas bila ingin memberi promo.</p></article>`
      }
    </section>
  </main>`;
  return adminLayout("Kupon Promo", body, resolveSections(content).headerLogo);
}

export function renderAdminKlaimBonus(
  claims: ClaimRow[],
  opts: { csrf: string; message?: string; error?: string; lmsLink?: string; headerLogo?: string },
): string {
  const rows = claims
    .map((c) => {
      const label =
        c.status === "selesai" ? "Selesai diserahkan" : c.status === "diproses" ? "Sedang diproses" : "Dipilih peserta";
      return `<tr>
        <td data-label="Peserta"><strong>${esc(c.user_nama)}</strong><br><span class="table-muted">${esc(displayWa(c.wa_normalized))}</span></td>
        <td data-label="Program">${esc(c.program_name)}</td>
        <td data-label="Aplikasi bonus"><strong>${esc(c.bonus_name)}</strong></td>
        <td data-label="Status"><span class="status-badge ${c.status === "selesai" ? "is-paid" : "is-review"}">${esc(label)}</span>
          <br><span class="table-muted">Sejak ${esc(formatTanggal(c.created_at))}</span>
          ${c.admin_note ? `<br><span class="table-muted">Catatan: ${esc(c.admin_note)}</span>` : ""}</td>
        <td data-label="Aksi" class="participant-actions">
          <form method="post" action="/admin/klaim-bonus/status" class="admin-form compact-form">
            <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
            <input type="hidden" name="claim_id" value="${c.id}">
            <label class="form-field"><span>Status klaim</span>
              <select name="status">
                <option value="dipilih" ${c.status === "dipilih" ? "selected" : ""}>Dipilih peserta</option>
                <option value="diproses" ${c.status === "diproses" ? "selected" : ""}>Sedang diproses</option>
                <option value="selesai" ${c.status === "selesai" ? "selected" : ""}>Selesai diserahkan</option>
              </select>
            </label>
            <label class="form-field"><span>Catatan penyerahan (tampil ke peserta)</span>
              <input type="text" name="note" maxlength="300" value="${esc(c.admin_note)}" placeholder="Contoh: source dikirim via WA admin">
            </label>
            <button class="btn btn-primary btn-small" type="submit">Simpan Status</button>
          </form>
        </td>
      </tr>`;
    })
    .join("");

  const body = `${adminHeader("Klaim Bonus", opts.csrf, opts.headerLogo)}
  <main class="admin-main admin-main-wide">
    ${opts.message ? `<p class="form-success" role="status">${esc(opts.message)}</p>` : ""}
    ${opts.error ? `<p class="form-error" role="alert">${esc(opts.error)}</p>` : ""}
    ${adminNav(opts.csrf, "klaim", opts.lmsLink)}
    <p class="table-muted">Peserta program berbonus (Penawaran 2) yang sudah lunas memilih 1 aplikasi bonus dari dashboard mereka. Ubah statusnya di sini sampai selesai diserahkan.</p>
    ${
      claims.length
        ? `<div class="table-wrap"><table class="participant-table">
            <thead><tr><th>Peserta</th><th>Program</th><th>Aplikasi bonus</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>${rows}</tbody></table></div>`
        : `<article class="glass daftar-card"><p>Belum ada klaim bonus dari peserta.</p></article>`
    }
  </main>`;
  return adminLayout("Klaim Bonus", body, opts.headerLogo);
}

export function renderSertifikat(cert: Certificate | null, headerLogo = ""): string {
  if (!cert) {
    const body = `<main class="daftar-main"><div class="daftar-inner">
      <article class="glass daftar-card">
        <h1>Sertifikat tidak ditemukan</h1>
        <p>Kode verifikasi ini tidak cocok dengan sertifikat Gezy Academy mana pun. Periksa kembali tautan atau kode yang Anda terima.</p>
        <a class="btn btn-primary btn-large" href="/">Kembali ke Beranda</a>
      </article>
    </div></main>`;
    return layout("Sertifikat Tidak Ditemukan — Gezy Academy", body, { headerLogo });
  }
  const revoked = Boolean(cert.revoked_at);
  const body = `<main class="certificate-main">
    <div class="certificate-actions no-print">
      <a class="btn btn-ghost" href="/">← Gezy Academy</a>
      ${themeToggleButton()}
      <button class="btn btn-primary" type="button" id="print-certificate">Cetak / Simpan PDF</button>
    </div>
    ${
      revoked
        ? `<p class="form-error no-print" role="alert">Sertifikat ini sudah dicabut oleh admin Gezy Academy dan tidak berlaku lagi.</p>`
        : `<p class="form-success no-print" role="status">Sertifikat terverifikasi asli dari Gezy Academy.</p>`
    }
    <article class="certificate ${revoked ? "is-revoked" : ""}">
      <div class="certificate-inner">
        <div class="brand certificate-brand">
          ${brandMark(headerLogo)}
          <span class="brand-text">Gezy<em>Academy</em></span>
        </div>
        <p class="certificate-kicker">Sertifikat Penyelesaian</p>
        <p class="certificate-lead">Diberikan kepada</p>
        <h1 class="certificate-name">${esc(cert.participant_name)}</h1>
        <p class="certificate-lead">atas penyelesaian program pelatihan</p>
        <h2 class="certificate-program">${esc(cert.program_name)}</h2>
        <p class="certificate-meta">
          Nomor sertifikat <strong>${esc(cert.number)}</strong> ·
          Diterbitkan ${esc(formatTanggal(cert.issued_at))} ·
          Status <strong>${revoked ? "Dicabut" : "Berlaku"}</strong>
        </p>
        <p class="certificate-verify">Verifikasi keaslian: buka tautan sertifikat ini dan cocokkan nomor serta nama di atas.</p>
        <div class="certificate-sign">
          <span></span>
          <div>
            <strong>PakGun</strong>
            <small>Mentor Gezy Academy</small>
          </div>
        </div>
      </div>
    </article>
  </main>`;
  return layout(`Sertifikat ${cert.number} — Gezy Academy`, body, { headerLogo });
}
