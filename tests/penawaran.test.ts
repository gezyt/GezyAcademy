import { describe, expect, test } from "bun:test";
import { createApp } from "../src/app";
import { getContent, openDb, publishDraft, saveDraft } from "../src/db";

const ADMIN_PASSWORD = "kata-sandi-admin-uji";

function makeApp() {
  const db = openDb(":memory:");
  const app = createApp({ db, adminPassword: ADMIN_PASSWORD, publicDir: `${import.meta.dir}/../public` });
  return { db, app };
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

async function loginAdmin(app: App): Promise<{ cookie: string; csrf: string }> {
  const res = await postForm(app, "/admin/login", { password: ADMIN_PASSWORD });
  expect(res.status).toBe(302);
  const cookie = (res.headers.get("set-cookie") ?? "").split(";")[0]!;
  const html = await (await get(app, "/admin", cookie)).text();
  const csrf = html.match(/name="csrf" value="([^"]+)"/)?.[1] ?? "";
  expect(csrf.length).toBeGreaterThan(10);
  return { cookie, csrf };
}

describe("penawaran dua kartu + CRUD admin (0.9.3)", () => {
  test("seed dua penawaran; program Belum dibuka tidak tampil publik tetapi tetap di admin", async () => {
    const { app, db } = makeApp();
    const landing = await (await get(app, "/")).text();
    expect(landing).toContain("Penawaran 1 — Vibe-Coding Membuat Aplikasi Berbasis Web");
    expect(landing).toContain("Rp199.000");
    expect(landing).toContain("Penawaran 2 — Vibe-Coding Membuat Aplikasi Berbasis Web + Bonus 1 Aplikasi Gezy");
    expect(landing).toContain("Rp399.000");
    expect(landing).toContain("Bonus aplikasi Gezy untuk Penawaran 2");
    expect(landing).not.toContain("Paket Lengkap");
    expect(landing).not.toContain("Level 3");

    // Program lama status Belum dibuka: hilang dari landing + pilihan daftar.
    const { draft } = getContent(db);
    draft.programs.push({
      ...draft.programs[0]!,
      slug: "level-1-kenal-mahir-muse",
      name: "Level 1 — Kenal & Mahir Muse",
      price: null,
      status: "nonaktif",
      order: 99,
      highlight: false,
    });
    saveDraft(db, draft);
    publishDraft(db);

    const landingSesudah = await (await get(app, "/")).text();
    expect(landingSesudah).not.toContain("Level 1 — Kenal");
    expect(landingSesudah).toContain("Penawaran 1");
    const daftar = await (await get(app, "/daftar?level=level-1-kenal-mahir-muse")).text();
    expect(daftar).not.toContain("Level 1 — Kenal");
    expect(daftar).toContain("Penawaran 1");

    const admin = await loginAdmin(app);
    const adminPage = await (await get(app, "/admin", admin.cookie)).text();
    expect(adminPage).toContain("Level 1 — Kenal &amp; Mahir Muse");
    expect(adminPage).toContain("+ Tambah kartu");
    expect(adminPage).toContain('id="program-card-template"');
    expect(adminPage).toContain("data-cancel-program-card");
    expect(adminPage).toContain("Status terbit");
  });

  test("CRUD kartu: tambah, ubah urutan, hapus tanpa peserta terkonfirmasi", async () => {
    const { app, db } = makeApp();
    const admin = await loginAdmin(app);

    const tambah = await postForm(
      app,
      "/admin/simpan",
      {
        csrf: admin.csrf,
        prog_new_name: "Penawaran Uji Baru",
        prog_new_tagline: "Kartu hasil tambah admin",
        prog_new_price: "123000",
        prog_new_status: "aktif",
        prog_new_published: "terbitkan",
        prog_new_order: "0",
        prog_new_features: "Materi satu\nMateri dua",
      },
      admin.cookie,
    );
    expect(tambah.status).toBe(302);
    await postForm(app, "/admin/terbitkan", { csrf: admin.csrf }, admin.cookie);

    let landing = await (await get(app, "/")).text();
    expect(landing).toContain("Penawaran Uji Baru");
    expect(landing).toContain("Rp123.000");
    // Urutan 0 tampil sebelum Penawaran 1.
    expect(landing.indexOf("Penawaran Uji Baru")).toBeLessThan(landing.indexOf("Penawaran 1 —"));

    // Ubah nama + harga kartu baru (indeks tampil: kartu baru = 0).
    const ubah = await postForm(
      app,
      "/admin/simpan",
      {
        csrf: admin.csrf,
        prog_0_slug: "penawaran-uji-baru",
        prog_0_name: "Penawaran Uji Diubah",
        prog_0_price: "124000",
      },
      admin.cookie,
    );
    expect(ubah.status).toBe(302);
    await postForm(app, "/admin/terbitkan", { csrf: admin.csrf }, admin.cookie);
    landing = await (await get(app, "/")).text();
    expect(landing).toContain("Penawaran Uji Diubah");
    expect(landing).toContain("Rp124.000");

    // Hapus tanpa konfirmasi klik kedua ditolak berpesan jelas.
    const tanpaYakin = await postForm(
      app,
      "/admin/simpan",
      { csrf: admin.csrf, prog_0_slug: "penawaran-uji-baru", prog_0_delete: "1" },
      admin.cookie,
    );
    expect(tanpaYakin.status).toBe(400);
    expect(await tanpaYakin.text()).toContain("belum dikonfirmasi");

    // Hapus terkonfirmasi tombol Hapus kartu berhasil (belum ada peserta).
    const hapus = await postForm(
      app,
      "/admin/simpan",
      {
        csrf: admin.csrf,
        prog_0_slug: "penawaran-uji-baru",
        prog_0_delete: "1",
        prog_0_delete_confirm: "1",
      },
      admin.cookie,
    );
    expect(hapus.status).toBe(302);
    await postForm(app, "/admin/terbitkan", { csrf: admin.csrf }, admin.cookie);
    landing = await (await get(app, "/")).text();
    expect(landing).not.toContain("Penawaran Uji Diubah");
    expect(getContent(db).published.programs.some((p) => p.slug === "penawaran-uji-baru")).toBe(false);
  });

  test("kartu berpeserta tidak bisa dihapus: ditolak, sarankan Belum dibuka", async () => {
    const { app, db } = makeApp();
    const daftar = await postForm(app, "/daftar", {
      nama: "Peserta Uji Fiktif",
      wa: "081200009999",
      program: "penawaran-1-vibe-coding-aplikasi-web",
      password: "password-contoh-123",
      password_confirm: "password-contoh-123",
    });
    expect(daftar.status).toBe(302);

    const admin = await loginAdmin(app);
    const hapus = await postForm(
      app,
      "/admin/simpan",
      {
        csrf: admin.csrf,
        prog_0_slug: "penawaran-1-vibe-coding-aplikasi-web",
        prog_0_delete: "1",
        prog_0_delete_confirm: "1",
      },
      admin.cookie,
    );
    expect(hapus.status).toBe(400);
    const html = await hapus.text();
    expect(html).toContain("tidak bisa dihapus karena sudah ada peserta/pembayaran");
    expect(html).toContain("Belum dibuka");
    expect(
      getContent(db).published.programs.some((p) => p.slug === "penawaran-1-vibe-coding-aplikasi-web"),
    ).toBe(true);
  });
});

describe("kartu penawaran tombol + dan status terbit per kartu (0.9.5)", () => {
  test("kartu baru bawaan Draf tidak tampil publik/daftar; diterbitkan tampil; bisa dihapus saat Draf", async () => {
    const { app, db } = makeApp();
    const admin = await loginAdmin(app);

    // Dua kartu kosong dari tombol + sekaligus; yang kedua dibiarkan kosong.
    const tambah = await postForm(
      app,
      "/admin/simpan",
      {
        csrf: admin.csrf,
        prog_new_1_name: "Penawaran Draf Uji",
        prog_new_1_price: "150000",
        prog_new_1_status: "aktif",
        prog_new_2_name: "",
      },
      admin.cookie,
    );
    expect(tambah.status).toBe(302);
    await postForm(app, "/admin/terbitkan", { csrf: admin.csrf }, admin.cookie);

    // Draf: tidak di landing, tidak di pilihan daftar, daftar langsung ditolak.
    let landing = await (await get(app, "/")).text();
    expect(landing).not.toContain("Penawaran Draf Uji");
    const daftar = await (await get(app, "/daftar?level=penawaran-draf-uji")).text();
    expect(daftar).not.toContain("Penawaran Draf Uji");
    const daftarLangsung = await postForm(app, "/daftar", {
      nama: "Peserta Draf Uji",
      wa: "081200008888",
      program: "penawaran-draf-uji",
      password: "password-contoh-123",
      password_confirm: "password-contoh-123",
    });
    expect(daftarLangsung.status).toBe(400);
    expect(await daftarLangsung.text()).toContain("belum diterbitkan");

    // Di admin kartu Draf tetap terlihat berlabel Draf + tombol hapus ada.
    const adminPage = await (await get(app, "/admin", admin.cookie)).text();
    expect(adminPage).toContain("Penawaran Draf Uji · Draf");
    expect(adminPage).toContain('name="prog_2_delete"');

    // Ubah status terbit jadi Terbitkan -> tampil publik sesudah Terbitkan Draft.
    const terbit = await postForm(
      app,
      "/admin/simpan",
      { csrf: admin.csrf, prog_2_slug: "penawaran-draf-uji", prog_2_published: "terbitkan" },
      admin.cookie,
    );
    expect(terbit.status).toBe(302);
    await postForm(app, "/admin/terbitkan", { csrf: admin.csrf }, admin.cookie);
    landing = await (await get(app, "/")).text();
    expect(landing).toContain("Penawaran Draf Uji");
    expect(landing).toContain("Rp150.000");

    // Kembalikan ke Draf lalu hapus (tanpa peserta) terkonfirmasi.
    await postForm(
      app,
      "/admin/simpan",
      { csrf: admin.csrf, prog_2_slug: "penawaran-draf-uji", prog_2_published: "draf" },
      admin.cookie,
    );
    await postForm(app, "/admin/terbitkan", { csrf: admin.csrf }, admin.cookie);
    landing = await (await get(app, "/")).text();
    expect(landing).not.toContain("Penawaran Draf Uji");
    const hapus = await postForm(
      app,
      "/admin/simpan",
      {
        csrf: admin.csrf,
        prog_2_slug: "penawaran-draf-uji",
        prog_2_delete: "1",
        prog_2_delete_confirm: "1",
      },
      admin.cookie,
    );
    expect(hapus.status).toBe(302);
    await postForm(app, "/admin/terbitkan", { csrf: admin.csrf }, admin.cookie);
    expect(getContent(db).published.programs.some((p) => p.slug === "penawaran-draf-uji")).toBe(false);
  });

  test("kartu lama Belum dibuka: tidak tampil publik, tombol hapus ada, bisa dihapus tanpa peserta", async () => {
    const { app, db } = makeApp();
    const { draft } = getContent(db);
    // Kartu lama tersemat seperti live: status Belum dibuka, tanpa field
    // published (konten lama) -> normalize menjadikannya Draf.
    const lama = {
      ...draft.programs[0]!,
      slug: "paket-lengkap-3-level",
      name: "Paket Lengkap 3 Level",
      price: null,
      status: "nonaktif" as const,
      order: 99,
      highlight: false,
    } as Record<string, unknown>;
    delete lama.published;
    draft.programs.push(lama as never);
    saveDraft(db, draft);
    publishDraft(db);

    const landing = await (await get(app, "/")).text();
    expect(landing).not.toContain("Paket Lengkap 3 Level");

    const admin = await loginAdmin(app);
    const adminPage = await (await get(app, "/admin", admin.cookie)).text();
    expect(adminPage).toContain("Paket Lengkap 3 Level · Draf");
    expect(adminPage).toContain('name="prog_2_delete"');
    expect(adminPage).toContain('name="prog_2_delete_confirm"');

    const hapus = await postForm(
      app,
      "/admin/simpan",
      {
        csrf: admin.csrf,
        prog_2_slug: "paket-lengkap-3-level",
        prog_2_delete: "1",
        prog_2_delete_confirm: "1",
      },
      admin.cookie,
    );
    expect(hapus.status).toBe(302);
    await postForm(app, "/admin/terbitkan", { csrf: admin.csrf }, admin.cookie);
    expect(getContent(db).published.programs.some((p) => p.slug === "paket-lengkap-3-level")).toBe(false);
    const adminSesudah = await (await get(app, "/admin", admin.cookie)).text();
    expect(adminSesudah).not.toContain("Paket Lengkap 3 Level");
  });
});

describe("tombol Hapus kartu penawaran (0.9.6)", () => {
  test("tombol merah di tiap kartu termasuk Draf/Belum dibuka; dua centang lama hilang", async () => {
    const { app, db } = makeApp();
    const { draft } = getContent(db);
    const lama = {
      ...draft.programs[0]!,
      slug: "level-1-kenal-mahir-muse",
      name: "Level 1 — Kenal & Mahir Muse",
      price: null,
      status: "nonaktif" as const,
      published: false,
      order: 99,
      highlight: false,
    };
    draft.programs.push(lama);
    saveDraft(db, draft);
    publishDraft(db);

    const admin = await loginAdmin(app);
    const adminPage = await (await get(app, "/admin", admin.cookie)).text();
    // Tiga kartu tersimpan + template kartu baru: semua ber-tombol hapus.
    expect(adminPage.split("🗑 Hapus kartu").length - 1).toBeGreaterThanOrEqual(4);
    expect(adminPage).toContain('aria-label="Hapus kartu Level 1 — Kenal &amp; Mahir Muse"');
    expect(adminPage).toContain("Ya, hapus kartu ini");
    expect(adminPage).toContain("Urungkan hapus");
    // Dua centang lama tidak ada lagi.
    expect(adminPage).not.toContain("Hapus kartu penawaran ini</label>");
    expect(adminPage).not.toContain("Saya yakin menghapus kartu ini");
    expect(adminPage).not.toMatch(/type="checkbox" name="prog_\d+_delete"/);
    // Flag hapus berupa hidden kosong sampai tombol + konfirmasi diklik.
    expect(adminPage).toContain('name="prog_2_delete" value=""');
    expect(adminPage).toContain('name="prog_2_delete_confirm" value=""');

    // app.js menangani dua langkahnya (klik kedua bisa ditekan).
    const js = await (await get(app, "/app.js")).text();
    expect(js).toContain("data-delete-program-card");
    expect(js).toContain("data-delete-yes");
    expect(js).toContain("data-delete-undo");

    // Alur server tetap: flag terkonfirmasi menghapus sesudah terbit.
    const hapus = await postForm(
      app,
      "/admin/simpan",
      { csrf: admin.csrf, prog_2_slug: "level-1-kenal-mahir-muse", prog_2_delete: "1", prog_2_delete_confirm: "1" },
      admin.cookie,
    );
    expect(hapus.status).toBe(302);
    await postForm(app, "/admin/terbitkan", { csrf: admin.csrf }, admin.cookie);
    expect(getContent(db).published.programs.some((p) => p.slug === "level-1-kenal-mahir-muse")).toBe(false);
  });
});
