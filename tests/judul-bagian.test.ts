import { describe, expect, test } from "bun:test";
import { applyAdminForm, createApp } from "../src/app";
import { DEFAULT_SECTIONS, normalizeContent, seedContent, type SiteContent } from "../src/content";
import { openDb } from "../src/db";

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

describe("judul & pengantar bagian landing bisa diubah admin (0.9.4)", () => {
  test("kosong = bawaan persis teks sebelumnya", async () => {
    const { app } = makeApp();
    const landing = await (await get(app, "/")).text();
    expect(landing).toContain(`<h2>${DEFAULT_SECTIONS.offerTitle}</h2>`);
    expect(landing).toContain(DEFAULT_SECTIONS.offerLead);
    expect(landing).toContain(DEFAULT_SECTIONS.problemTitle);
    expect(landing).toContain(DEFAULT_SECTIONS.proofTitle);
    expect(landing).toContain(DEFAULT_SECTIONS.proofLead);
    expect(landing).toContain(DEFAULT_SECTIONS.bonusTitle);
    expect(landing).toContain(DEFAULT_SECTIONS.bonusLead);
    expect(landing).toContain(DEFAULT_SECTIONS.howTitle);
    expect(landing).toContain(DEFAULT_SECTIONS.faqTitle);
    expect(landing).toContain(DEFAULT_SECTIONS.ctaTitle);
    expect(landing).toContain(DEFAULT_SECTIONS.ctaText);
    // Deskripsi Penawaran 2 di seed sudah dipersingkat.
    expect(landing).toContain(
      "Mendapat semua materi di Penawaran 1, ditambah bonus 1 aplikasi Gezy siap pakai dan siap oprek.",
    );
  });

  test("form admin kolomnya terisi teks yang berlaku, tinggal edit (0.10.0)", async () => {
    const { app } = makeApp();
    const admin = await loginAdmin(app);
    const html = await (await get(app, "/admin", admin.cookie)).text();
    expect(html).toContain("Judul &amp; Pengantar Bagian Halaman Utama");
    // Bawaan tampil sebagai nilai aktif kolom, bukan placeholder abu-abu.
    expect(html).toContain(`name="section_offer_title" value="${DEFAULT_SECTIONS.offerTitle}"`);
    expect(html).toContain(`name="section_offer_lead" maxlength="320" rows="2">${DEFAULT_SECTIONS.offerLead}</textarea>`);
    expect(html).toContain(`name="section_problem_title" value="${DEFAULT_SECTIONS.problemTitle}"`);
    expect(html).toContain(`name="section_cta_text" maxlength="320" rows="2">${DEFAULT_SECTIONS.ctaText}</textarea>`);
    expect(html).not.toContain(`placeholder="${DEFAULT_SECTIONS.offerTitle}"`);
    expect(html).not.toContain(`placeholder="${DEFAULT_SECTIONS.offerLead}"`);
    expect(html).toContain("Kolom sudah terisi teks yang sedang berlaku, tinggal edit");
  });

  test("simpan tanpa mengubah teks bawaan tidak membekukannya; edit sebagian tersimpan", () => {
    const utuh = applyAdminForm(seedContent(), {
      section_offer_title: DEFAULT_SECTIONS.offerTitle,
      section_offer_lead: DEFAULT_SECTIONS.offerLead,
    });
    expect(utuh.sections.offerTitle).toBe("");
    expect(utuh.sections.offerLead).toBe("");
    const edit = applyAdminForm(seedContent(), {
      section_offer_title: `${DEFAULT_SECTIONS.offerTitle} (Batch 1)`,
    });
    expect(edit.sections.offerTitle).toBe(`${DEFAULT_SECTIONS.offerTitle} (Batch 1)`);
  });

  test("terisi lewat draft lalu terbit tampil di landing; dikosongkan kembali bawaan", async () => {
    const { app } = makeApp();
    const admin = await loginAdmin(app);

    const simpan = await postForm(
      app,
      "/admin/simpan",
      {
        csrf: admin.csrf,
        section_offer_title: "Pilih Jalur Belajar Anda",
        section_offer_lead: "Pengantar penawaran versi admin.",
        section_bonus_title: "Bonus Pilihan Admin",
      },
      admin.cookie,
    );
    expect(simpan.status).toBe(302);

    // Belum terbit: landing publik masih bawaan, pratinjau draft sudah baru.
    let landing = await (await get(app, "/")).text();
    expect(landing).toContain(DEFAULT_SECTIONS.offerLead);
    const pratinjau = await (await get(app, "/?pratinjau=1", admin.cookie)).text();
    expect(pratinjau).toContain("Pilih Jalur Belajar Anda");
    expect(pratinjau).toContain("Pengantar penawaran versi admin.");

    await postForm(app, "/admin/terbitkan", { csrf: admin.csrf }, admin.cookie);
    landing = await (await get(app, "/")).text();
    expect(landing).toContain("<h2>Pilih Jalur Belajar Anda</h2>");
    expect(landing).toContain("Pengantar penawaran versi admin.");
    expect(landing).toContain("Bonus Pilihan Admin");
    expect(landing).not.toContain(DEFAULT_SECTIONS.offerLead);
    // Bagian yang tidak diisi tetap bawaan.
    expect(landing).toContain(DEFAULT_SECTIONS.faqTitle);

    // Dikosongkan lagi: kembali ke bawaan.
    await postForm(
      app,
      "/admin/simpan",
      { csrf: admin.csrf, section_offer_title: "", section_offer_lead: "", section_bonus_title: "" },
      admin.cookie,
    );
    await postForm(app, "/admin/terbitkan", { csrf: admin.csrf }, admin.cookie);
    landing = await (await get(app, "/")).text();
    expect(landing).toContain(DEFAULT_SECTIONS.offerTitle);
    expect(landing).toContain(DEFAULT_SECTIONS.offerLead);
    expect(landing).not.toContain("Pilih Jalur Belajar Anda");
    // Form admin kembali terisi bawaan yang berlaku, siap diedit lagi.
    const html = await (await get(app, "/admin", admin.cookie)).text();
    expect(html).toContain(`name="section_offer_title" value="${DEFAULT_SECTIONS.offerTitle}"`);
  });

  test("konten lama tanpa sections dilengkapi kosong, form sebagian tidak menghapus isian lain", () => {
    const old = seedContent() as SiteContent;
    delete (old as Partial<SiteContent>).sections;
    const normalized = normalizeContent(old);
    expect(normalized.sections.offerTitle).toBe("");
    expect(normalized.sections.offerLead).toBe("");

    const next = applyAdminForm(seedContent(), { section_offer_title: "Judul Baru" });
    expect(next.sections.offerTitle).toBe("Judul Baru");
    expect(next.sections.offerLead).toBe("");
  });
});
