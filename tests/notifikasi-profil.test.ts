import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../src/app";
import { openDb } from "../src/db";
import { notifyAdmin, notifyUser } from "../src/notifications";

const ADMIN_PASSWORD = "admin-contoh-123";
const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64",
);

function makeApp() {
  const db = openDb(":memory:");
  const uploadDir = mkdtempSync(join(tmpdir(), "gezyacademy-test-"));
  return {
    db,
    app: createApp({ db, adminPassword: ADMIN_PASSWORD, publicDir: `${import.meta.dir}/../public`, uploadDir }),
  };
}

type App = ReturnType<typeof createApp>;

async function get(app: App, path: string, cookie?: string) {
  return app.handle(new Request(`http://localhost${path}`, { headers: cookie ? { cookie } : {} }));
}

async function postForm(app: App, path: string, fields: Record<string, string>, cookie?: string) {
  return app.handle(
    new Request(`http://localhost${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        ...(cookie ? { cookie } : {}),
      },
      body: new URLSearchParams(fields).toString(),
    }),
  );
}

function cookieOf(res: Response): string {
  return (res.headers.get("set-cookie") ?? "").split(";")[0]!;
}

function csrfOf(html: string): string {
  return html.match(/name="csrf" value="([^"]+)"/)?.[1] ?? "";
}

async function daftarPeserta(app: App, wa = "08127654329") {
  const res = await postForm(app, "/daftar", {
    nama: "Peserta Contoh Fiktif",
    wa,
    program: "penawaran-1-vibe-coding-aplikasi-web",
    password: "password-contoh-123",
    password_confirm: "password-contoh-123",
  });
  expect(res.status).toBe(302);
  return cookieOf(res);
}

async function loginAdmin(app: App) {
  const res = await postForm(app, "/admin/login", { password: ADMIN_PASSWORD });
  return cookieOf(res);
}

async function notifikasi(app: App, cookie: string) {
  const res = await get(app, "/api/notifikasi", cookie);
  expect(res.status).toBe(200);
  return (await res.json()) as {
    csrf: string;
    unread: number;
    items: { id: number; title: string; href: string; read: boolean }[];
  };
}

describe("notifikasi lonceng (0.9.3)", () => {
  test("pendaftar baru menotifikasi admin; lunas + akses LMS menotifikasi peserta; baca & tandai semua", async () => {
    const { app } = makeApp();
    const userCookie = await daftarPeserta(app);
    const adminCookie = await loginAdmin(app);

    // Belum masuk: API menolak, lonceng tetap tersembunyi di halaman publik.
    expect((await get(app, "/api/notifikasi")).status).toBe(401);
    const landing = await (await get(app, "/")).text();
    expect(landing).toContain("data-bell hidden");

    const adminNotif = await notifikasi(app, adminCookie);
    expect(adminNotif.unread).toBe(1);
    expect(adminNotif.items[0]!.title).toBe("Pendaftar baru");
    expect(adminNotif.items[0]!.href).toBe("/admin/peserta");

    // Admin menandai lunas lalu menutup akses LMS.
    const pesertaHtml = await (await get(app, "/admin/peserta", adminCookie)).text();
    expect(pesertaHtml).toContain("data-bell");
    const csrf = csrfOf(pesertaHtml);
    const enrollmentId = pesertaHtml.match(/name="enrollment_id" value="(\d+)"/)?.[1] ?? "";
    const userId = pesertaHtml.match(/name="user_id" value="(\d+)"/)?.[1] ?? "";
    await postForm(app, "/admin/peserta/lunas", { csrf, enrollment_id: enrollmentId, paid: "1" }, adminCookie);
    await postForm(app, "/admin/peserta/akses-lms", { csrf, user_id: userId, lms_access: "0" }, adminCookie);

    const userNotif = await notifikasi(app, userCookie);
    expect(userNotif.unread).toBe(2);
    expect(userNotif.items.map((i) => i.title)).toContain("Pembayaran lunas");
    expect(userNotif.items.map((i) => i.title)).toContain("Akses LMS ditutup");

    // Klik satu: tandai dibaca. CSRF salah ditolak.
    const first = userNotif.items[0]!;
    expect(
      (await postForm(app, `/api/notifikasi/${first.id}/baca`, { csrf: "salah" }, userCookie)).status,
    ).toBe(403);
    await postForm(app, `/api/notifikasi/${first.id}/baca`, { csrf: userNotif.csrf }, userCookie);
    expect((await notifikasi(app, userCookie)).unread).toBe(1);

    // Tandai semua dibaca.
    await postForm(app, "/api/notifikasi/baca-semua", { csrf: userNotif.csrf }, userCookie);
    expect((await notifikasi(app, userCookie)).unread).toBe(0);
  });

  test("dedup unik anti-spam dan pelaku tidak menotifikasi diri", async () => {
    const { db, app } = makeApp();
    const userCookie = await daftarPeserta(app);
    const userId = (db.query("SELECT id FROM users").get() as { id: number }).id;
    const input = {
      kind: "uji",
      title: "Uji dedup",
      body: "sekali saja",
      href: "/dashboard",
      dedupKey: "uji:1",
    };
    notifyUser(db, userId, input);
    notifyUser(db, userId, input);
    notifyUser(db, userId, { ...input, dedupKey: "uji:diri" }, userId);
    notifyAdmin(db, { ...input, dedupKey: "uji:admin" });
    notifyAdmin(db, { ...input, dedupKey: "uji:admin" });

    const userNotif = await notifikasi(app, userCookie);
    expect(userNotif.items.filter((i) => i.title === "Uji dedup").length).toBe(1);
    const adminNotif = await notifikasi(app, await loginAdmin(app));
    expect(adminNotif.items.filter((i) => i.title === "Uji dedup").length).toBe(1);
  });
});

describe("profil peserta (0.9.3)", () => {
  test("ubah nama, unggah/ganti/hapus foto, avatar header, akses foto terbatas", async () => {
    const { app } = makeApp();
    const userCookie = await daftarPeserta(app);
    const otherCookie = await daftarPeserta(app, "08127654330");
    const adminCookie = await loginAdmin(app);

    const profil = await (await get(app, "/profil", userCookie)).text();
    expect(profil).toContain("Profil Saya");
    expect(profil).toContain("maks 2 MB");
    expect(profil).toContain("profile-avatar");
    const csrf = csrfOf(profil);

    // Ubah nama.
    const namaRes = await postForm(app, "/profil/nama", { csrf, nama: "Nama Baru Fiktif" }, userCookie);
    expect(namaRes.headers.get("location")).toContain("pesan=nama");
    const dashboard = await (await get(app, "/dashboard", userCookie)).text();
    expect(dashboard).toContain("Halo, Nama Baru Fiktif");
    expect(dashboard).toContain("header-avatar");

    // Berkas bukan gambar ditolak berpesan jelas.
    const badForm = new FormData();
    badForm.set("csrf", csrf);
    badForm.set("foto", new File(["bukan gambar"], "foto.txt", { type: "text/plain" }));
    const badRes = await app.handle(
      new Request("http://localhost/profil/foto", {
        method: "POST",
        headers: { cookie: userCookie },
        body: badForm,
      }),
    );
    expect(decodeURIComponent(badRes.headers.get("location") ?? "")).toContain("Format foto harus");

    // Unggah foto PNG asli.
    const form = new FormData();
    form.set("csrf", csrf);
    form.set("foto", new File([PNG_1X1], "foto.png", { type: "image/png" }));
    const fotoRes = await app.handle(
      new Request("http://localhost/profil/foto", {
        method: "POST",
        headers: { cookie: userCookie },
        body: form,
      }),
    );
    expect(fotoRes.headers.get("location")).toContain("pesan=foto");

    const dashboard2 = await (await get(app, "/dashboard", userCookie)).text();
    const fotoUrl = dashboard2.match(/\/foto-profil\/\d+\?v=[^"]+/)?.[0] ?? "";
    expect(fotoUrl).not.toBe("");
    expect((await get(app, fotoUrl, userCookie)).status).toBe(200);
    expect((await get(app, fotoUrl, adminCookie)).status).toBe(200);
    expect((await get(app, fotoUrl, otherCookie)).status).toBe(403);
    expect((await get(app, fotoUrl)).status).toBe(403);

    // Hapus foto: avatar kembali inisial, berkas tidak lagi disajikan.
    const profil2 = await (await get(app, "/profil", userCookie)).text();
    expect(profil2).toContain("Hapus Foto");
    await postForm(app, "/profil/foto/hapus", { csrf: csrfOf(profil2) }, userCookie);
    expect((await get(app, fotoUrl, userCookie)).status).toBe(404);
    const dashboard3 = await (await get(app, "/dashboard", userCookie)).text();
    expect(dashboard3).not.toContain("/foto-profil/");
  });
});

describe("shell peserta (0.9.3)", () => {
  test("dashboard/profil/ajak-teman pakai sidebar + footer fixed", async () => {
    const { app } = makeApp();
    const userCookie = await daftarPeserta(app);
    for (const [path, active] of [
      ["/dashboard", "Program Saya"],
      ["/profil", "Profil"],
      ["/ajak-teman", "Ajak Teman"],
    ] as const) {
      const html = await (await get(app, path, userCookie)).text();
      expect(html).toContain('class="user-sidebar"');
      expect(html).toContain("Program Saya");
      expect(html).toContain("data-bell-open");
      expect(html).toContain("Keluar");
      expect(html).toContain('class="user-footer"');
      expect(html).toContain("© 2026 GezyTech App · Dikembangkan oleh PakGun");
      expect(html).toContain("Versi 0.10.6");
      expect(html).toContain(`is-active`);
      void active;
    }
    const css = await (await get(app, "/styles.css")).text();
    expect(css).toContain(".user-sidebar");
    expect(css).toContain(".user-footer");
  });

  // Kata Pak Gun 1 Jan 2027: dari Ajak Teman (bersidebar) klik menu
  // header Penawaran/Bonus/Cara Belajar/FAQ membuat sidebar hilang,
  // karena menu itu mengarah ke bagian landing yang tidak merender
  // sidebar. Semua tujuan menu header peserta kini bersidebar yang
  // sama; pengunjung umum tetap tanpa sidebar.
  test("semua tujuan menu header peserta tetap bersidebar; publik tidak (0.10.3)", async () => {
    const { app } = makeApp();
    const userCookie = await daftarPeserta(app);

    // Tujuan menu header: Penawaran/Bonus/Cara Belajar/FAQ = jangkar
    // landing, Dashboard Saya/Ajak Teman/Profil = halaman peserta.
    const landing = await (await get(app, "/", userCookie)).text();
    for (const anchor of ['href="/#level"', 'href="/#bonus"', 'href="/#cara-belajar"', 'href="/#faq"']) {
      expect(landing).toContain(anchor);
    }
    for (const path of ["/", "/dashboard", "/ajak-teman", "/profil"]) {
      const html = await (await get(app, path, userCookie)).text();
      expect(html).toContain('class="user-sidebar"');
      expect(html).toContain("Program Saya");
      expect(html).toContain("data-bell-open");
      // Tombol Keluar sidebar membawa csrf sesi yang berlaku.
      expect(html).toMatch(/action="\/keluar"[\s\S]*?name="csrf" value="[^"]+"/);
    }
    // Landing peserta: isi + footer bergeser selebar sidebar, sticky
    // CTA HP tidak menutupi bar ikon bawah sidebar.
    expect(landing).toContain('class="participant-page-main"');
    expect(landing).toContain("participant-site-footer");
    expect(landing).not.toContain("sticky-cta");
    expect(landing).toContain("Versi 0.10.6");

    // Sapuan sepolanya: Tambah Program + halaman legal dari footer.
    for (const path of ["/daftar", "/syarat", "/privasi", "/refund"]) {
      const html = await (await get(app, path, userCookie)).text();
      expect(html).toContain('class="user-sidebar"');
      expect(html).toContain("participant-page-main");
      expect(html).toContain("Dashboard Saya");
      expect(html).not.toContain('href="/masuk">Masuk</a>');
    }

    // Pengunjung umum: landing/legal/daftar tetap tanpa sidebar,
    // sticky CTA tetap ada, menu header tetap Masuk.
    for (const path of ["/", "/syarat", "/daftar"]) {
      const html = await (await get(app, path)).text();
      expect(html).not.toContain("user-sidebar");
      expect(html).not.toContain("participant-page-main");
    }
    const publik = await (await get(app, "/")).text();
    expect(publik).toContain("sticky-cta");
    expect(publik).toContain('href="/masuk">Masuk</a>');

    const css = await (await get(app, "/styles.css")).text();
    expect(css).toContain(".participant-page-main { margin-left: 212px; }");
    expect(css).toContain(".participant-site-footer { margin-left: 212px; }");
  });

  // Kata Pak Gun 1 Jan 2027: peserta sudah login dan membayar, tombol
  // Daftar Sekarang sudut kanan atas masih tampil, tidak wajar. CTA
  // header hanya untuk pengunjung umum; semua halaman berheader
  // peserta (bersidebar) tidak menampilkannya lagi.
  test("tombol Daftar Sekarang header hilang untuk peserta login; publik tetap (0.10.4)", async () => {
    const { app } = makeApp();
    const userCookie = await daftarPeserta(app);

    for (const path of ["/", "/dashboard", "/ajak-teman", "/profil", "/daftar", "/syarat", "/privasi", "/refund"]) {
      const html = await (await get(app, path, userCookie)).text();
      expect(html).toContain('class="user-sidebar"');
      expect(html).not.toContain("header-cta");
    }
    // Dashboard peserta tidak lagi diajak daftar sama sekali.
    const dashboard = await (await get(app, "/dashboard", userCookie)).text();
    expect(dashboard).not.toContain("Daftar Sekarang");

    // Pengunjung umum: CTA header tetap tampil di semua halaman publik.
    for (const path of ["/", "/daftar", "/masuk", "/syarat", "/privasi", "/refund"]) {
      const html = await (await get(app, path)).text();
      expect(html).toContain("header-cta");
      expect(html).toContain("Daftar Sekarang");
    }
  });

  // Kata Pak Gun 1 Jan 2027 sekalian: tombol hero + penutup landing
  // untuk peserta login jadi "Lihat Penawaran" (tetap ke #level),
  // pengunjung umum tetap "Daftar Sekarang".
  test("tombol hero + penutup peserta login jadi Lihat Penawaran; publik tetap Daftar Sekarang (0.10.5)", async () => {
    const { app } = makeApp();
    const userCookie = await daftarPeserta(app);

    const peserta = await (await get(app, "/", userCookie)).text();
    expect(peserta).not.toContain("Daftar Sekarang");
    // Tepat dua tombol besar (hero + penutup), keduanya ke #level.
    expect(peserta.match(/btn-primary btn-large" href="#level">Lihat Penawaran<\/a>/g)).toHaveLength(2);

    const publik = await (await get(app, "/")).text();
    expect(publik).not.toContain("Lihat Penawaran");
    expect(publik.match(/btn-primary btn-large" href="#level">Daftar Sekarang<\/a>/g)).toHaveLength(2);
  });

  // Kata Pak Gun 2 Jan 2027: nama peserta login tampil di header
  // sebelah kanan teks GezyAcademy (kotak merah screenshot dashboard).
  // Semua halaman berheader peserta kena; publik tidak berubah; di
  // HP sempit nama disembunyikan CSS supaya header tidak berdesakan.
  test("nama peserta login tampil di header kanan GezyAcademy; publik tidak (0.10.6)", async () => {
    const { app } = makeApp();
    const userCookie = await daftarPeserta(app);

    for (const path of ["/", "/dashboard", "/ajak-teman", "/profil", "/daftar", "/syarat", "/privasi", "/refund"]) {
      const html = await (await get(app, path, userCookie)).text();
      // Tepat sesudah brand GezyAcademy, sebelum menu navigasi.
      expect(html).toMatch(
        /brand-text">Gezy<em>Academy<\/em><\/span>\s*<\/a>\s*<a class="header-user-name" href="\/profil" title="Profil saya: Peserta Contoh Fiktif">Peserta Contoh Fiktif<\/a>\s*<nav class="site-nav"/,
      );
    }

    for (const path of ["/", "/daftar", "/masuk", "/syarat", "/privasi", "/refund"]) {
      const html = await (await get(app, path)).text();
      expect(html).not.toContain("header-user-name");
    }

    const css = await (await get(app, "/styles.css")).text();
    expect(css).toContain(".header-user-name {");
    expect(css).toContain("text-overflow: ellipsis;");
    expect(css).toContain("@media (max-width: 760px) { .header-user-name { display: none; } }");
  });
});
