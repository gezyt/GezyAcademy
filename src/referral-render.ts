import { formatRupiah, resolveSections, type SiteContent } from "./content";
import { adminLayout, adminNav } from "./admin-render";
import { bellButton, brandMark, esc, header, layout, participantFooter, participantSidebar, themeToggleButton } from "./render";
import { displayWa, formatTanggal, type User } from "./users";
import {
  renderPromoText,
  shareLinks,
  type PointTransaction,
  type ReferralStats,
  type RewardRow,
  type TopReferrer,
  type TransactionRow,
} from "./referral";

function pointKindLabel(tx: PointTransaction): string {
  switch (tx.kind) {
    case "reward":
      return "Poin masuk";
    case "redeem":
      return "Poin dipakai";
    case "refund":
      return "Poin kembali";
    case "cancel":
      return "Poin ditarik";
    case "adjust":
      return "Penyesuaian admin";
  }
}

export function renderAjakTeman(
  content: SiteContent,
  opts: {
    user: User;
    stats: ReferralStats;
    origin: string;
    csrf: string;
    baru?: boolean;
    message?: string;
    error?: string;
  },
): string {
  const { user, stats } = opts;
  const link = `${opts.origin}/r/${stats.code}`;
  const promoText = renderPromoText(content.referral.promoText, { nama: user.nama, tautan: link });
  const share = shareLinks(promoText, link);
  const settings = content.referral;

  const historyRows = stats.history
    .map(
      (tx) => `<tr>
        <td data-label="Tanggal">${esc(formatTanggal(tx.created_at))}</td>
        <td data-label="Keterangan"><strong>${esc(pointKindLabel(tx))}</strong><br><span class="table-muted">${esc(tx.note)}</span></td>
        <td data-label="Poin" class="${tx.amount >= 0 ? "point-plus" : "point-minus"}">${tx.amount >= 0 ? "+" : "−"}${esc(formatRupiah(Math.abs(tx.amount)))}</td>
      </tr>`,
    )
    .join("");

  const body = `
${header(content, { loggedIn: true, user: opts.user })}
${participantSidebar("ajak-teman", opts.csrf)}
<main class="dashboard-main user-main">
  <div class="dashboard-inner referral-inner">
    <section class="dashboard-head">
      <div>
        <p class="hero-badge">${opts.baru ? "Pendaftaran Berhasil" : "Ajak Teman"}</p>
        <h1>Ajak Rekan, Dapat Bonus</h1>
        <p class="program-meta">Bagikan tautan khusus Anda. Setiap rekan yang mendaftar lewat tautan ini dan <strong>lunas membayar</strong>, Anda mendapat poin <strong>${esc(settings.percent)}%</strong> dari harga final programnya. Poin bisa ditukar potongan program berikutnya (minimal ${esc(formatRupiah(settings.minRedeem))}, maksimal ${esc(settings.maxDiscountPercent)}% harga).</p>
      </div>
      <a class="btn btn-ghost" href="/dashboard">${opts.baru ? "Lewati ke Dashboard" : "← Dashboard"}</a>
    </section>
    ${opts.message ? `<p class="form-success" role="status">${esc(opts.message)}</p>` : ""}
    ${opts.error ? `<p class="form-error" role="alert">${esc(opts.error)}</p>` : ""}

    <section class="summary-grid referral-stats">
      <article class="glass summary-card"><span>Saldo poin Anda</span><strong>${esc(formatRupiah(stats.balance))}</strong></article>
      <article class="glass summary-card"><span>Klik tautan Anda</span><strong>${esc(stats.clicks)}</strong></article>
      <article class="glass summary-card"><span>Pendaftar dari tautan Anda</span><strong>${esc(stats.referees)}</strong></article>
      <article class="glass summary-card"><span>Enrollment teman sudah lunas</span><strong>${esc(stats.paidEnrollments)}</strong></article>
    </section>

    <section class="glass daftar-card referral-card">
      <h2>Tautan Khusus Anda</h2>
      <p class="referral-link-row">
        <input type="text" readonly value="${esc(link)}" id="referral-link" aria-label="Tautan referral Anda">
        <button class="btn btn-primary" type="button" data-copy-target="referral-link">Salin Tautan</button>
      </p>
      <p class="program-meta">Kode referral Anda: <strong>${esc(stats.code)}</strong>. Rekan juga bisa mengetik kode ini di kolom kode referral saat mendaftar.</p>
      <h3>Bagikan ke rekan Anda</h3>
      <div class="share-grid">
        <a class="btn btn-wa" href="${esc(share.whatsapp)}" target="_blank" rel="noopener">WhatsApp</a>
        <a class="btn btn-ghost" href="${esc(share.telegram)}" target="_blank" rel="noopener">Telegram</a>
        <a class="btn btn-ghost" href="${esc(share.facebook)}" target="_blank" rel="noopener">Facebook</a>
        <a class="btn btn-ghost" href="${esc(share.x)}" target="_blank" rel="noopener">X</a>
        <button class="btn btn-ghost" type="button" data-share data-share-title="Gezy Academy" data-share-text="${esc(promoText)}" data-share-url="${esc(link)}">Bagikan Lainnya…</button>
      </div>
      <h3>Teks promosi siap salin</h3>
      <textarea id="promo-text" rows="6" readonly>${esc(promoText)}</textarea>
      <p><button class="btn btn-primary" type="button" data-copy-target="promo-text">Salin Teks Promosi</button>
      <span class="program-meta" data-copy-status role="status"></span></p>
      <p class="program-meta">Poin masuk otomatis setelah pembayaran rekan Anda disetujui admin. Mendaftar memakai tautan sendiri tidak mendapat poin.</p>
    </section>

    <section class="glass daftar-card">
      <h2>Riwayat Poin</h2>
      ${
        stats.history.length
          ? `<div class="table-wrap"><table class="participant-table referral-history">
              <thead><tr><th>Tanggal</th><th>Keterangan</th><th>Poin</th></tr></thead>
              <tbody>${historyRows}</tbody></table></div>`
          : `<p class="table-muted">Belum ada riwayat poin. Bagikan tautan Anda, poin pertama masuk setelah rekan yang diajak lunas membayar.</p>`
      }
    </section>
  </div>
</main>
${participantFooter()}`;
  return layout("Ajak Rekan, Dapat Bonus — Gezy Academy", body, {
    headerLogo: resolveSections(content).headerLogo,
  });
}

export function renderAdminReferral(
  content: SiteContent,
  data: {
    top: TopReferrer[];
    rewards: RewardRow[];
    transactions: TransactionRow[];
    users: User[];
    totals: {
      totalKlik: number;
      totalPendaftarReferral: number;
      totalPoinBeredar: number;
      totalRewardAktif: number;
    };
  },
  opts: { csrf: string; message?: string; error?: string; lmsLink?: string },
): string {
  const settings = content.referral;
  const topRows = data.top
    .map(
      (row) => `<tr>
        <td data-label="Perekrut"><strong>${esc(row.nama)}</strong><br><span class="table-muted">${esc(displayWa(row.wa_normalized))} · ${esc(row.referral_code ?? "—")}</span></td>
        <td data-label="Klik">${row.clicks}</td>
        <td data-label="Pendaftar">${row.referees}</td>
        <td data-label="Enrollment lunas">${row.paid_enrollments}</td>
        <td data-label="Total poin diperoleh">${esc(formatRupiah(row.total_earned))}</td>
        <td data-label="Saldo poin"><strong>${esc(formatRupiah(row.balance))}</strong></td>
      </tr>`,
    )
    .join("");

  const rewardRows = data.rewards
    .map(
      (row) => `<tr>
        <td data-label="Perekrut"><strong>${esc(row.referrer_nama)}</strong></td>
        <td data-label="Teman yang diajak">${esc(row.referred_nama ?? "(akun dihapus)")}<br><span class="table-muted">${esc(row.program_name ?? "")}</span></td>
        <td data-label="Poin">${esc(formatRupiah(row.amount))} <span class="table-muted">(${row.percent}%)</span></td>
        <td data-label="Status">${row.status === "active" ? `<span class="status-badge is-paid">Aktif</span>` : `<span class="status-badge is-disabled">Dibatalkan</span>`}
          <br><span class="table-muted">${esc(formatTanggal(row.created_at))}${row.cancel_note ? ` · ${esc(row.cancel_note)}` : ""}</span></td>
        <td data-label="Aksi" class="participant-actions">
          ${
            row.status === "active"
              ? `<form method="post" action="/admin/referral/batalkan" class="admin-form compact-form">
                   <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
                   <input type="hidden" name="reward_id" value="${row.id}">
                   <label class="form-field"><span>Alasan pembatalan</span>
                     <input type="text" name="note" maxlength="300" placeholder="Contoh: terindikasi akun palsu">
                   </label>
                   <button class="btn btn-danger btn-small" type="submit">Batalkan Reward</button>
                   <small>Poin ditarik sejauh belum ditukar peserta.</small>
                 </form>`
              : `<span class="table-muted">—</span>`
          }
        </td>
      </tr>`,
    )
    .join("");

  const txRows = data.transactions
    .map(
      (tx) => `<tr>
        <td data-label="Tanggal">${esc(formatTanggal(tx.created_at))}</td>
        <td data-label="Peserta"><strong>${esc(tx.user_nama)}</strong></td>
        <td data-label="Keterangan"><strong>${esc(pointKindLabel(tx))}</strong><br><span class="table-muted">${esc(tx.note)}</span></td>
        <td data-label="Poin" class="${tx.amount >= 0 ? "point-plus" : "point-minus"}">${tx.amount >= 0 ? "+" : "−"}${esc(formatRupiah(Math.abs(tx.amount)))}</td>
      </tr>`,
    )
    .join("");

  const body = `<header class="site-header admin-header">
    <a class="brand" href="/">${brandMark(resolveSections(content).headerLogo)}<span class="brand-text">Gezy<em>Academy</em></span></a>
    <span class="admin-title">Panel Admin — Referral &amp; Poin</span>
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
    ${adminNav(opts.csrf, "referral", opts.lmsLink)}
    <p class="table-muted">Pengaturan poin saat ini (versi terbit): <strong>${esc(settings.percent)}%</strong> dari harga final teman yang lunas · minimal tukar <strong>${esc(formatRupiah(settings.minRedeem))}</strong> · potongan maksimal <strong>${esc(settings.maxDiscountPercent)}%</strong> harga. Persentase, batas tukar, dan <strong>teks promosi siap salin</strong> diubah di <a href="/admin#referral">Isi Penawaran → Referral</a>, lalu Simpan Draft → Pratinjau → Terbitkan.</p>

    <section class="summary-grid">
      <article class="glass summary-card"><span>Total klik tautan referral</span><strong>${esc(data.totals.totalKlik)}</strong></article>
      <article class="glass summary-card"><span>Pendaftar lewat referral</span><strong>${esc(data.totals.totalPendaftarReferral)}</strong></article>
      <article class="glass summary-card"><span>Reward poin aktif</span><strong>${esc(formatRupiah(data.totals.totalRewardAktif))}</strong></article>
      <article class="glass summary-card"><span>Saldo poin beredar</span><strong>${esc(formatRupiah(data.totals.totalPoinBeredar))}</strong></article>
    </section>

    <section class="admin-section">
      <h2>Perekrut Teratas &amp; Saldo Poin</h2>
      ${
        data.top.length
          ? `<div class="table-wrap"><table class="participant-table">
              <thead><tr><th>Perekrut</th><th>Klik</th><th>Pendaftar</th><th>Enrollment lunas</th><th>Total poin diperoleh</th><th>Saldo poin</th></tr></thead>
              <tbody>${topRows}</tbody></table></div>`
          : `<article class="glass daftar-card"><p>Belum ada aktivitas referral dari peserta.</p></article>`
      }
    </section>

    <section class="admin-section">
      <h2>Reward Terbaru</h2>
      ${
        data.rewards.length
          ? `<div class="table-wrap"><table class="participant-table">
              <thead><tr><th>Perekrut</th><th>Teman yang diajak</th><th>Poin</th><th>Status</th><th>Aksi</th></tr></thead>
              <tbody>${rewardRows}</tbody></table></div>`
          : `<article class="glass daftar-card"><p>Belum ada reward poin. Reward masuk setelah teman yang diajak lunas membayar.</p></article>`
      }
    </section>

    <section class="admin-section">
      <h2>Penyesuaian Poin Manual</h2>
      <form method="post" action="/admin/referral/sesuaikan" class="admin-form glass daftar-card">
        <input type="hidden" name="csrf" value="${esc(opts.csrf)}">
        <div class="form-grid">
          <label class="form-field"><span>Peserta</span>
            <select name="user_id" required>
              <option value="" disabled selected>— Pilih peserta —</option>
              ${data.users.map((u) => `<option value="${u.id}">${esc(u.nama)} · ${esc(displayWa(u.wa_normalized))} · ${esc(u.referral_code ?? "")}</option>`).join("")}
            </select>
          </label>
          <label class="form-field"><span>Jumlah poin (positif menambah, negatif mengurangi)</span>
            <input type="number" name="amount" step="500" required placeholder="Contoh: 10000 atau -5000">
          </label>
        </div>
        <label class="form-field"><span>Catatan (terekam di riwayat peserta)</span>
          <input type="text" name="note" maxlength="300" required placeholder="Contoh: bonus membantu promosi batch perdana">
        </label>
        <button class="btn btn-primary" type="submit">Simpan Penyesuaian Poin</button>
      </form>
    </section>

    <section class="admin-section">
      <h2>Riwayat Poin Terbaru</h2>
      ${
        data.transactions.length
          ? `<div class="table-wrap"><table class="participant-table">
              <thead><tr><th>Tanggal</th><th>Peserta</th><th>Keterangan</th><th>Poin</th></tr></thead>
              <tbody>${txRows}</tbody></table></div>`
          : `<article class="glass daftar-card"><p>Belum ada transaksi poin.</p></article>`
      }
    </section>
  </main>`;
  return adminLayout("Referral & Poin", body, resolveSections(content).headerLogo);
}
