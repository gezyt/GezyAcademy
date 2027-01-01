import { describe, expect, test } from "bun:test";
import { createApp } from "../src/app";
import { getContent, openDb, saveDraft, seedIfEmpty } from "../src/db";

const ADMIN_PASSWORD = "kata-sandi-tes-saja";

function makeApp(adminPassword = ADMIN_PASSWORD) {
  const db = openDb(":memory:");
  const app = createApp({ db, adminPassword, publicDir: `${import.meta.dir}/../public` });
  return { db, app };
}

async function get(app: ReturnType<typeof createApp>, path: string, cookie?: string) {
  return app.handle(
    new Request(`http://localhost${path}`, {
      headers: cookie ? { cookie } : {},
    }),
  );
}

async function postForm(
  app: ReturnType<typeof createApp>,
  path: string,
  fields: Record<string, string>,
  cookie?: string,
) {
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

async function login(app: ReturnType<typeof createApp>): Promise<{ cookie: string; csrf: string }> {
  const res = await postForm(app, "/admin/login", { password: ADMIN_PASSWORD });
  expect(res.status).toBe(302);
  const setCookie = res.headers.get("set-cookie") ?? "";
  const cookie = setCookie.split(";")[0]!;
  expect(cookie).toContain("gezy_admin_session=");
  expect(setCookie).toContain("HttpOnly");
  const adminPage = await get(app, "/admin", cookie);
  expect(adminPage.status).toBe(200);
  const html = await adminPage.text();
  const csrf = html.match(/name="csrf" value="([^"]+)"/)?.[1] ?? "";
  expect(csrf.length).toBeGreaterThan(10);
  return { cookie, csrf };
}

describe("Gezy Academy Fase 1", () => {
  test("GET /health menjawab ok", async () => {
    const { app } = makeApp();
    const res = await get(app, "/health");
    expect(res.status).toBe(200);
    const json = (await res.json()) as { status: string; version: string };
    expect(json.status).toBe("ok");
    expect(json.version).toBe("0.10.0");
  });

  test("landing menampilkan penawaran, harga, dan disclaimer", async () => {
    const { app } = makeApp();
    const res = await get(app, "/");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Gezy");
    expect(html).toContain("Dari Ngobrol, Jadi Aplikasi.");
    expect(html).toContain("Penawaran 1");
    expect(html).toContain("Rp199.000");
    expect(html).toContain("Penawaran 2");
    expect(html).toContain("Rp399.000");
    expect(html).not.toContain("Rp499.000");
    expect(html).not.toContain("Paket Lengkap");
    expect(html).toContain("bukan program resmi Meta");
    expect(html).not.toContain("puluhan");
    // Nomor WA admin belum diisi: tombol WA tidak boleh muncul.
    expect(html).not.toContain("wa.me");
  });

  test("seed tidak menimpa editan admin saat restart", () => {
    const db = openDb(":memory:");
    const { draft } = getContent(db);
    draft.hero.title = "Judul Hasil Editan Admin";
    saveDraft(db, draft);
    const seededAgain = seedIfEmpty(db);
    expect(seededAgain).toBe(false);
    expect(getContent(db).draft.hero.title).toBe("Judul Hasil Editan Admin");
  });

  test("halaman daftar menampilkan formulir peserta", async () => {
    const { app } = makeApp();
    const res = await get(app, "/daftar?level=penawaran-2-vibe-coding-bonus-aplikasi-gezy");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Penawaran 2");
    expect(html).toContain("Rp399.000");
    expect(html).toContain("Nomor WhatsApp (menjadi username)");
    expect(html).toContain("Daftar dan Langsung Masuk");
    expect(html).not.toContain("wa.me");
  });

  test("admin tertutup jika kata sandi env kosong", async () => {
    const { app } = makeApp("");
    const loginPage = await get(app, "/admin/login");
    expect(loginPage.status).toBe(200);
    expect(await loginPage.text()).toContain("GEZY_ACADEMY_ADMIN_PASSWORD");
    const adminPage = await get(app, "/admin");
    expect(adminPage.status).toBe(503);
  });

  test("login salah ditolak, /admin tanpa sesi dialihkan", async () => {
    const { app } = makeApp();
    const wrong = await postForm(app, "/admin/login", { password: "salah" });
    expect(wrong.status).toBe(401);
    const adminPage = await get(app, "/admin");
    expect(adminPage.status).toBe(302);
    expect(adminPage.headers.get("location")).toBe("/admin/login");
  });

  test("edit harga draft tidak mengubah landing sebelum terbit, berubah sesudah terbit", async () => {
    const { app } = makeApp();
    const { cookie, csrf } = await login(app);

    const save = await postForm(
      app,
      "/admin/simpan",
      { csrf, prog_0_slug: "penawaran-1-vibe-coding-aplikasi-web", prog_0_price: "80000" },
      cookie,
    );
    expect(save.status).toBe(302);

    const landingBefore = await (await get(app, "/")).text();
    expect(landingBefore).toContain("Rp199.000");
    expect(landingBefore).not.toContain("Rp80.000");

    // Pratinjau tanpa login tetap versi terbit.
    const previewAnon = await (await get(app, "/?pratinjau=1")).text();
    expect(previewAnon).not.toContain("Rp80.000");
    expect(previewAnon).not.toContain("Mode pratinjau");

    // Pratinjau admin menampilkan draft.
    const previewAdmin = await (await get(app, "/?pratinjau=1", cookie)).text();
    expect(previewAdmin).toContain("Rp80.000");
    expect(previewAdmin).toContain("Mode pratinjau");

    const publish = await postForm(app, "/admin/terbitkan", { csrf }, cookie);
    expect(publish.status).toBe(302);

    const landingAfter = await (await get(app, "/")).text();
    expect(landingAfter).toContain("Rp80.000");
  });

  test("konten admin di-escape (anti-XSS)", async () => {
    const { app } = makeApp();
    const { cookie, csrf } = await login(app);
    const payload = `<script>alert("xss")</script>`;
    await postForm(app, "/admin/simpan", { csrf, hero_title: payload }, cookie);
    await postForm(app, "/admin/terbitkan", { csrf }, cookie);
    const html = await (await get(app, "/")).text();
    expect(html).not.toContain(payload);
    expect(html).toContain("&lt;script&gt;");
  });

  test("POST admin tanpa CSRF ditolak", async () => {
    const { app } = makeApp();
    const { cookie } = await login(app);
    const res = await postForm(app, "/admin/terbitkan", {}, cookie);
    expect(res.status).toBe(403);
  });

  test("tombol WA muncul hanya setelah nomor admin diisi dan diterbitkan", async () => {
    const { app } = makeApp();
    const { cookie, csrf } = await login(app);
    await postForm(app, "/admin/simpan", { csrf, settings_wa: "6281200000000" }, cookie);
    const before = await (await get(app, "/")).text();
    expect(before).not.toContain("wa.me");
    await postForm(app, "/admin/terbitkan", { csrf }, cookie);
    const after = await (await get(app, "/")).text();
    expect(after).toContain("https://wa.me/6281200000000");
  });

  test("halaman tidak ditemukan berbahasa Indonesia", async () => {
    const { app } = makeApp();
    const res = await get(app, "/tidak-ada");
    expect(res.status).toBe(404);
    expect(await res.text()).toContain("Halaman tidak ditemukan");
  });
});

import { normalizeWa, displayWa } from "../src/users";
import { publishDraft } from "../src/db";

const PESERTA = {
  nama: "Peserta Contoh Fiktif",
  wa: "08127654329",
  program: "penawaran-1-vibe-coding-aplikasi-web",
  password: "password-contoh-123",
  password_confirm: "password-contoh-123",
};

async function daftarPeserta(
  app: ReturnType<typeof createApp>,
  overrides: Record<string, string> = {},
) {
  return postForm(app, "/daftar", { ...PESERTA, ...overrides });
}

function cookieOf(res: Response, name: string): string {
  const setCookie = res.headers.get("set-cookie") ?? "";
  const part = setCookie.split(";")[0] ?? "";
  expect(part).toContain(`${name}=`);
  return part;
}

async function csrfDariDashboard(app: ReturnType<typeof createApp>, cookie: string): Promise<string> {
  const res = await get(app, "/dashboard", cookie);
  expect(res.status).toBe(200);
  const html = await res.text();
  const csrf = html.match(/name="csrf" value="([^"]+)"/)?.[1] ?? "";
  expect(csrf.length).toBeGreaterThan(10);
  return csrf;
}

describe("Gezy Academy Fase 2 — peserta", () => {
  test("normalisasi WA menerima varian format", () => {
    expect(normalizeWa("08127654329")).toBe("628127654329");
    expect(normalizeWa("628127654329")).toBe("628127654329");
    expect(normalizeWa("+628127654329")).toBe("628127654329");
    expect(normalizeWa("0812-7654-329")).toBe("628127654329");
    expect(normalizeWa("+62 812 7654 329")).toBe("628127654329");
    expect(normalizeWa("021123456")).toBeNull();
    expect(normalizeWa("08123")).toBeNull();
    expect(normalizeWa("bukan-nomor")).toBeNull();
    expect(displayWa("628127654329")).toBe("08127654329");
  });

  test("daftar sukses langsung aktif, halaman ajak teman, lalu dashboard", async () => {
    const { app, db } = makeApp();
    const res = await daftarPeserta(app);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toContain("/ajak-teman");
    const cookie = cookieOf(res, "gezy_user_session");
    expect(res.headers.get("set-cookie")).toContain("HttpOnly");

    const dash = await get(app, "/dashboard", cookie);
    expect(dash.status).toBe(200);
    const html = await dash.text();
    expect(html).toContain("Halo, Peserta Contoh Fiktif");
    expect(html).toContain("08127654329");
    expect(html).toContain("Penawaran 1");
    expect(html).toContain("Rp199.000");
    expect(html).toContain("Menunggu pembayaran");
    expect(html).not.toContain("password-contoh-123");

    const user = db.query("SELECT * FROM users").get() as { wa_normalized: string; password_hash: string; status: string };
    expect(user.wa_normalized).toBe("628127654329");
    expect(user.status).toBe("active");
    expect(user.password_hash).not.toContain("password-contoh-123");
    expect(user.password_hash.startsWith("$argon2id$")).toBe(true);
  });

  test("nomor ganda ditolak walau format berbeda, diarahkan masuk", async () => {
    const { app } = makeApp();
    await daftarPeserta(app);
    const res = await daftarPeserta(app, { wa: "+62 812-7654-329", nama: "Orang Lain" });
    expect(res.status).toBe(400);
    const html = await res.text();
    expect(html).toContain("sudah terdaftar");
    expect(html).toContain("Silakan masuk");
  });

  test("validasi daftar: nomor salah, password pendek, konfirmasi beda", async () => {
    const { app } = makeApp();
    expect((await daftarPeserta(app, { wa: "12345" })).status).toBe(400);
    expect((await daftarPeserta(app, { password: "pendek", password_confirm: "pendek" })).status).toBe(400);
    const beda = await daftarPeserta(app, { password_confirm: "password-lain-123" });
    expect(beda.status).toBe(400);
    expect(await beda.text()).toContain("tidak sama");
  });

  test("masuk benar dan salah; error tidak membocorkan nomor terdaftar", async () => {
    const { app } = makeApp();
    await daftarPeserta(app);
    const salah = await postForm(app, "/masuk", { wa: PESERTA.wa, password: "password-salah-123" });
    expect(salah.status).toBe(401);
    const htmlSalah = await salah.text();
    expect(htmlSalah).toContain("Nomor WhatsApp atau password salah");

    const tidakAda = await postForm(app, "/masuk", { wa: "089999999999", password: "password-salah-123" });
    expect(tidakAda.status).toBe(401);
    expect(await tidakAda.text()).toContain("Nomor WhatsApp atau password salah");

    const benar = await postForm(app, "/masuk", { wa: "+628127654329", password: PESERTA.password });
    expect(benar.status).toBe(302);
    expect(benar.headers.get("location")).toBe("/dashboard");
  });

  test("dashboard wajib masuk", async () => {
    const { app } = makeApp();
    const res = await get(app, "/dashboard");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/masuk");
  });

  test("peserta login bisa tambah program tanpa password; enrollment ganda dicegah", async () => {
    const { app, db } = makeApp();
    const res = await daftarPeserta(app);
    const cookie = cookieOf(res, "gezy_user_session");
    const csrf = await csrfDariDashboard(app, cookie);

    const tambah = await postForm(
      app,
      "/daftar",
      { csrf, program: "penawaran-2-vibe-coding-bonus-aplikasi-gezy" },
      cookie,
    );
    expect(tambah.status).toBe(302);

    const ganda = await postForm(
      app,
      "/daftar",
      { csrf, program: "penawaran-2-vibe-coding-bonus-aplikasi-gezy" },
      cookie,
    );
    expect(ganda.status).toBe(400);
    expect(await ganda.text()).toContain("sudah terdaftar pada program ini");

    const rows = db.query("SELECT program_slug, price FROM enrollments ORDER BY id").all() as {
      program_slug: string;
      price: number;
    }[];
    expect(rows).toEqual([
      { program_slug: "penawaran-1-vibe-coding-aplikasi-web", price: 199000 },
      { program_slug: "penawaran-2-vibe-coding-bonus-aplikasi-gezy", price: 399000 },
    ]);
  });

  test("kuota penuh dan pendaftaran ditutup ditolak", async () => {
    const { app, db } = makeApp();
    const { draft } = getContent(db);
    draft.programs[0]!.quota = 1;
    saveDraft(db, draft);
    publishDraft(db);
    expect((await daftarPeserta(app)).status).toBe(302);
    const penuh = await daftarPeserta(app, { wa: "081300000001", nama: "Peserta Kedua" });
    expect(penuh.status).toBe(400);
    expect(await penuh.text()).toContain("Kuota program ini sudah penuh");

    const { draft: draft2 } = getContent(db);
    draft2.hero.registrationOpen = false;
    saveDraft(db, draft2);
    publishDraft(db);
    const tutup = await daftarPeserta(app, {
      wa: "081300000002",
      nama: "Peserta Ketiga",
      program: "penawaran-2-vibe-coding-bonus-aplikasi-gezy",
    });
    expect(tutup.status).toBe(400);
    expect(await tutup.text()).toContain("sedang ditutup");
  });

  test("harga enrollment snapshot: ubah harga admin tidak mengubah tagihan lama", async () => {
    const { app } = makeApp();
    const res = await daftarPeserta(app);
    const cookie = cookieOf(res, "gezy_user_session");

    const { cookie: adminCookie, csrf } = await login(app);
    await postForm(
      app,
      "/admin/simpan",
      { csrf, prog_0_slug: "penawaran-1-vibe-coding-aplikasi-web", prog_0_price: "99000" },
      adminCookie,
    );
    await postForm(app, "/admin/terbitkan", { csrf }, adminCookie);

    const html = await (await get(app, "/dashboard", cookie)).text();
    expect(html).toContain("Rp199.000");
    expect(html).not.toContain("Rp99.000");
  });

  test("mentoring konsultasi: daftar bisa, tidak tampil Rp0", async () => {
    const { app, db } = makeApp();
    const { draft } = getContent(db);
    draft.programs.push({
      ...draft.programs[0]!, slug: "mentoring-proyek", kind: "mentoring",
      name: "Mentoring Proyek / In-house", price: null, compareAtPrice: null,
      order: 99, highlight: false, bonusEligible: false,
    });
    saveDraft(db, draft);
    publishDraft(db);
    const res = await daftarPeserta(app, { program: "mentoring-proyek" });
    expect(res.status).toBe(302);
    const cookie = cookieOf(res, "gezy_user_session");
    const html = await (await get(app, "/dashboard", cookie)).text();
    expect(html).toContain("Menunggu konsultasi");
    expect(html).toContain("Harga konsultasi");
    expect(html).not.toContain("Rp0");
  });

  test("ganti password dan keluar memakai CSRF", async () => {
    const { app } = makeApp();
    const res = await daftarPeserta(app);
    const cookie = cookieOf(res, "gezy_user_session");
    const csrf = await csrfDariDashboard(app, cookie);

    const tanpaCsrf = await postForm(
      app,
      "/dashboard/ganti-password",
      { password_current: PESERTA.password, password_new: "password-baru-456", password_confirm: "password-baru-456" },
      cookie,
    );
    expect(tanpaCsrf.status).toBe(403);

    const ganti = await postForm(
      app,
      "/dashboard/ganti-password",
      { csrf, password_current: PESERTA.password, password_new: "password-baru-456", password_confirm: "password-baru-456" },
      cookie,
    );
    expect(ganti.status).toBe(302);

    const keluar = await postForm(app, "/keluar", { csrf }, cookie);
    expect(keluar.status).toBe(302);
    expect((await get(app, "/dashboard", cookie)).status).toBe(302);

    const masukBaru = await postForm(app, "/masuk", { wa: PESERTA.wa, password: "password-baru-456" });
    expect(masukBaru.status).toBe(302);
  });
});

describe("Gezy Academy Fase 2 — admin peserta", () => {
  async function adminDanPeserta() {
    const { app, db } = makeApp();
    const res = await daftarPeserta(app);
    const userCookie = cookieOf(res, "gezy_user_session");
    const { cookie: adminCookie, csrf } = await login(app);
    const enrollment = db.query("SELECT id, user_id FROM enrollments").get() as { id: number; user_id: number };
    return { app, db, userCookie, adminCookie, csrf, enrollment };
  }

  test("tautan kelas hanya tampil untuk peserta lunas", async () => {
    const { app, db, userCookie, adminCookie, csrf, enrollment } = await adminDanPeserta();
    const { draft } = getContent(db);
    draft.programs[0]!.classLink = "https://meet.example.com/kelas-rahasia";
    draft.programs[0]!.lmsLink = "https://lms.example.com/kelas-rahasia";
    saveDraft(db, draft);
    publishDraft(db);

    const landing = await (await get(app, "/")).text();
    expect(landing).not.toContain("kelas-rahasia");

    const sebelum = await (await get(app, "/dashboard", userCookie)).text();
    expect(sebelum).not.toContain("kelas-rahasia");

    const lunas = await postForm(
      app,
      "/admin/peserta/lunas",
      { csrf, enrollment_id: String(enrollment.id), paid: "1" },
      adminCookie,
    );
    expect(lunas.status).toBe(302);

    const sesudah = await (await get(app, "/dashboard", userCookie)).text();
    expect(sesudah).toContain("https://meet.example.com/kelas-rahasia");
    expect(sesudah).toContain("https://lms.example.com/kelas-rahasia");
    expect(sesudah).toContain("Lunas");
  });

  test("tautan kelas tidak sah ditolak admin", async () => {
    const { app } = makeApp();
    const { cookie, csrf } = await login(app);
    const res = await postForm(
      app,
      "/admin/simpan",
      { csrf, prog_0_slug: "penawaran-1-vibe-coding-aplikasi-web", prog_0_class_link: "javascript:alert(1)" },
      cookie,
    );
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("Tautan kelas/LMS");
  });

  test("daftar peserta admin: cari, saring, ekspor CSV hanya admin", async () => {
    const { app, adminCookie } = await adminDanPeserta();
    const page = await get(app, "/admin/peserta", adminCookie);
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain("Peserta Contoh Fiktif");
    expect(html).toContain("08127654329");
    expect(html).toContain("Belum lunas");

    const cari = await (await get(app, "/admin/peserta?q=tidak-ada-orang-ini", adminCookie)).text();
    expect(cari).toContain("Belum ada peserta");

    const csvAnon = await get(app, "/admin/peserta.csv");
    expect(csvAnon.status).toBe(302);
    const csv = await get(app, "/admin/peserta.csv", adminCookie);
    expect(csv.status).toBe(200);
    expect(csv.headers.get("content-type")).toContain("text/csv");
    const text = await csv.text();
    expect(text).toContain("nomor_wa");
    expect(text).toContain("08127654329");
    expect(text).not.toContain("password-contoh");
  });

  test("aksi admin peserta tanpa CSRF ditolak", async () => {
    const { app, adminCookie, enrollment } = await adminDanPeserta();
    const res = await postForm(
      app,
      "/admin/peserta/lunas",
      { enrollment_id: String(enrollment.id), paid: "1" },
      adminCookie,
    );
    expect(res.status).toBe(403);
  });

  test("akun nonaktif tidak bisa masuk dan sesi lama dicabut", async () => {
    const { app, userCookie, adminCookie, csrf, enrollment } = await adminDanPeserta();
    await postForm(
      app,
      "/admin/peserta/status-akun",
      { csrf, user_id: String(enrollment.user_id), status: "disabled" },
      adminCookie,
    );
    expect((await get(app, "/dashboard", userCookie)).status).toBe(302);
    const masuk = await postForm(app, "/masuk", { wa: PESERTA.wa, password: PESERTA.password });
    expect(masuk.status).toBe(403);
    expect(await masuk.text()).toContain("dinonaktifkan");
  });

  test("reset password admin mencabut sesi lama", async () => {
    const { app, userCookie, adminCookie, csrf, enrollment } = await adminDanPeserta();
    const res = await postForm(
      app,
      "/admin/peserta/reset-password",
      { csrf, user_id: String(enrollment.user_id), password_new: "password-reset-789" },
      adminCookie,
    );
    expect(res.status).toBe(302);
    expect((await get(app, "/dashboard", userCookie)).status).toBe(302);
    expect(
      (await postForm(app, "/masuk", { wa: PESERTA.wa, password: PESERTA.password })).status,
    ).toBe(401);
    expect(
      (await postForm(app, "/masuk", { wa: PESERTA.wa, password: "password-reset-789" })).status,
    ).toBe(302);
  });

  test("hapus akun peserta dengan konfirmasi", async () => {
    const { app, db, adminCookie, csrf, enrollment } = await adminDanPeserta();
    const tanpaKonfirmasi = await postForm(
      app,
      "/admin/peserta/hapus",
      { csrf, user_id: String(enrollment.user_id) },
      adminCookie,
    );
    expect(tanpaKonfirmasi.headers.get("location")).toContain("gagal=konfirmasi");
    expect(db.query("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 1 });

    const hapus = await postForm(
      app,
      "/admin/peserta/hapus",
      { csrf, user_id: String(enrollment.user_id), confirm: "1" },
      adminCookie,
    );
    expect(hapus.status).toBe(302);
    expect(db.query("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 0 });
    expect(db.query("SELECT COUNT(*) AS n FROM enrollments").get()).toEqual({ n: 0 });

    // Nomor yang sama bisa mendaftar lagi sesudah akun lama dihapus.
    expect((await daftarPeserta(app)).status).toBe(302);
  });
});
