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
    expect(json.version).toBe("0.1.0");
  });

  test("landing menampilkan penawaran, harga, dan disclaimer", async () => {
    const { app } = makeApp();
    const res = await get(app, "/");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Gezy");
    expect(html).toContain("Dari Ngobrol, Jadi Aplikasi.");
    expect(html).toContain("Rp75.000");
    expect(html).toContain("Rp199.000");
    expect(html).toContain("Rp399.000");
    expect(html).toContain("Rp499.000");
    expect(html).toContain("Hemat Rp174.000");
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

  test("halaman daftar jujur: pendaftaran online dibuka segera", async () => {
    const { app } = makeApp();
    const res = await get(app, "/daftar?level=level-2-ngobrol-jadi-aplikasi");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Level 2");
    expect(html).toContain("Rp199.000");
    expect(html).toContain("Pendaftaran online dibuka segera");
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
      { csrf, prog_0_slug: "level-1-kenal-mahir-muse", prog_0_price: "80000" },
      cookie,
    );
    expect(save.status).toBe(302);

    const landingBefore = await (await get(app, "/")).text();
    expect(landingBefore).toContain("Rp75.000");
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
