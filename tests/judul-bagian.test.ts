import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyAdminForm, createApp } from "../src/app";
import { DEFAULT_SECTIONS, normalizeContent, seedContent, type SiteContent } from "../src/content";
import { openDb } from "../src/db";

const ADMIN_PASSWORD = "kata-sandi-admin-uji";
const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64",
);

function makeApp() {
  const db = openDb(":memory:");
  const uploadDir = mkdtempSync(join(tmpdir(), "gezyacademy-test-"));
  const app = createApp({ db, adminPassword: ADMIN_PASSWORD, publicDir: `${import.meta.dir}/../public`, uploadDir });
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

  test("bagian mentor bisa diubah admin: bawaan, edit draft-terbit, kosong kembali bawaan (0.10.1)", async () => {
    const { app } = makeApp();
    const admin = await loginAdmin(app);

    // Bawaan tampil persis seperti sebelumnya, judul buku tetap miring.
    let landing = await (await get(app, "/")).text();
    expect(landing).toContain(`<h2>${DEFAULT_SECTIONS.mentorTitle}</h2>`);
    expect(landing).toContain("penulis buku <em>Ngobrol, Jadi Aplikasi</em>");
    expect(landing).toContain("<li>Penulis buku <em>Ngobrol, Jadi Aplikasi</em></li>");
    expect(landing).toContain(`<li>${DEFAULT_SECTIONS.mentorPoint2}</li>`);

    // Kolom admin terisi teks yang berlaku, tinggal edit.
    const html = await (await get(app, "/admin", admin.cookie)).text();
    expect(html).toContain("Judul bagian mentor");
    expect(html).toContain(`name="section_mentor_title" value="${DEFAULT_SECTIONS.mentorTitle}"`);
    expect(html).toContain(`name="section_mentor_text" maxlength="600" rows="4">${DEFAULT_SECTIONS.mentorText}</textarea>`);
    expect(html).toContain(`name="section_mentor_point1" value="${DEFAULT_SECTIONS.mentorPoint1}"`);
    expect(html).toContain(`name="section_mentor_point2" value="${DEFAULT_SECTIONS.mentorPoint2}"`);

    // Simpan persis bawaan tidak membekukannya ke database.
    const utuh = applyAdminForm(seedContent(), {
      section_mentor_title: DEFAULT_SECTIONS.mentorTitle,
      section_mentor_text: DEFAULT_SECTIONS.mentorText,
      section_mentor_point1: DEFAULT_SECTIONS.mentorPoint1,
      section_mentor_point2: DEFAULT_SECTIONS.mentorPoint2,
    });
    expect(utuh.sections.mentorTitle).toBe("");
    expect(utuh.sections.mentorText).toBe("");
    expect(utuh.sections.mentorPoint1).toBe("");
    expect(utuh.sections.mentorPoint2).toBe("");

    // Edit lewat draft: publik belum berubah, pratinjau sudah; terbit tampil.
    await postForm(
      app,
      "/admin/simpan",
      {
        csrf: admin.csrf,
        section_mentor_title: "Belajar Bareng Mentor",
        section_mentor_text: "Paragraf mentor versi admin dengan *penekanan*.",
        section_mentor_point1: "Butir satu versi admin",
        section_mentor_point2: "Butir dua versi admin",
      },
      admin.cookie,
    );
    landing = await (await get(app, "/")).text();
    expect(landing).toContain(DEFAULT_SECTIONS.mentorTitle);
    const pratinjau = await (await get(app, "/?pratinjau=1", admin.cookie)).text();
    expect(pratinjau).toContain("Belajar Bareng Mentor");
    await postForm(app, "/admin/terbitkan", { csrf: admin.csrf }, admin.cookie);
    landing = await (await get(app, "/")).text();
    expect(landing).toContain("<h2>Belajar Bareng Mentor</h2>");
    expect(landing).toContain("Paragraf mentor versi admin dengan <em>penekanan</em>.");
    expect(landing).toContain("<li>Butir satu versi admin</li>");
    expect(landing).toContain("<li>Butir dua versi admin</li>");
    expect(landing).not.toContain(DEFAULT_SECTIONS.mentorTitle);

    // Dikosongkan lagi: kembali ke bawaan.
    await postForm(
      app,
      "/admin/simpan",
      {
        csrf: admin.csrf,
        section_mentor_title: "",
        section_mentor_text: "",
        section_mentor_point1: "",
        section_mentor_point2: "",
      },
      admin.cookie,
    );
    await postForm(app, "/admin/terbitkan", { csrf: admin.csrf }, admin.cookie);
    landing = await (await get(app, "/")).text();
    expect(landing).toContain(DEFAULT_SECTIONS.mentorTitle);
    expect(landing).toContain("penulis buku <em>Ngobrol, Jadi Aplikasi</em>");
    expect(landing).not.toContain("Belajar Bareng Mentor");
    // Logo mentor diganti dari /admin yang sama: unggah -> draft/pratinjau,
    // publik tetap bawaan sampai Terbitkan; berkas bukan gambar ditolak.
    const logoForm = new FormData();
    logoForm.set("csrf", admin.csrf);
    logoForm.set("section_mentor_logo", new File([PNG_1X1], "logo.png", { type: "image/png" }));
    const unggah = await app.handle(
      new Request("http://localhost/admin/simpan", {
        method: "POST",
        headers: { cookie: admin.cookie },
        body: logoForm,
      }),
    );
    expect(unggah.status).toBe(302);
    landing = await (await get(app, "/")).text();
    expect(landing).toContain("/logo-gezytech.png?v=0.10.4");
    const pratinjauLogo = await (await get(app, "/?pratinjau=1", admin.cookie)).text();
    const logoUrl = pratinjauLogo.match(/\/logo-mentor\/[a-f0-9]{32}\.png/)?.[0] ?? "";
    expect(logoUrl).not.toBe("");
    const logoRes = await get(app, logoUrl);
    expect(logoRes.status).toBe(200);
    expect(logoRes.headers.get("content-type")).toBe("image/png");
    // Panel admin menampilkan logo draft + pilihan kembali bawaan.
    const adminHtml = await (await get(app, "/admin", admin.cookie)).text();
    expect(adminHtml).toContain("Logo bagian mentor");
    expect(adminHtml).toContain(logoUrl);
    expect(adminHtml).toContain('name="section_mentor_logo_reset"');

    await postForm(app, "/admin/terbitkan", { csrf: admin.csrf }, admin.cookie);
    landing = await (await get(app, "/")).text();
    expect(landing).toContain(`src="${logoUrl}"`);
    expect(landing).not.toContain("/logo-gezytech.png");

    // Berkas bukan gambar ditolak berpesan jelas, draft tidak berubah.
    const badForm = new FormData();
    badForm.set("csrf", admin.csrf);
    badForm.set("section_mentor_logo", new File(["bukan gambar"], "logo.txt", { type: "text/plain" }));
    const badRes = await app.handle(
      new Request("http://localhost/admin/simpan", {
        method: "POST",
        headers: { cookie: admin.cookie },
        body: badForm,
      }),
    );
    expect(badRes.status).toBe(400);
    expect(await badRes.text()).toContain("Format logo mentor harus JPG, PNG, atau WebP");

    // Centang kembali bawaan + terbitkan: logo GezyTech lagi.
    await postForm(
      app,
      "/admin/simpan",
      { csrf: admin.csrf, section_mentor_logo_reset: "1" },
      admin.cookie,
    );
    await postForm(app, "/admin/terbitkan", { csrf: admin.csrf }, admin.cookie);
    landing = await (await get(app, "/")).text();
    expect(landing).toContain("/logo-gezytech.png?v=0.10.4");
    expect(landing).not.toContain("/logo-mentor/");
  });

  test("logo header + favicon bisa diganti admin: draft-pratinjau-terbit, reset bawaan (0.10.2)", async () => {
    const { app } = makeApp();
    const admin = await loginAdmin(app);
    // Bawaan: tanda G + favicon.svg.
    let landing = await (await get(app, "/")).text();
    expect(landing).toContain('<span class="brand-mark" aria-hidden="true">G</span>');
    expect(landing).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg">');
    const faviconAwal = await get(app, "/favicon.svg");
    expect(faviconAwal.headers.get("content-type")).toContain("image/svg+xml");
    // Form admin memuat kolom logo header.
    const adminAwal = await (await get(app, "/admin", admin.cookie)).text();
    expect(adminAwal).toContain("Logo header (sudut kiri atas) &amp; favicon");
    expect(adminAwal).toContain('name="section_header_logo"');

    // Unggah -> draft: pratinjau + panel admin memakai logo baru,
    // publik + favicon tetap bawaan sampai Terbitkan.
    const logoForm = new FormData();
    logoForm.set("csrf", admin.csrf);
    logoForm.set("section_header_logo", new File([PNG_1X1], "logo.png", { type: "image/png" }));
    const unggah = await app.handle(
      new Request("http://localhost/admin/simpan", {
        method: "POST",
        headers: { cookie: admin.cookie },
        body: logoForm,
      }),
    );
    expect(unggah.status).toBe(302);
    landing = await (await get(app, "/")).text();
    expect(landing).toContain('<span class="brand-mark" aria-hidden="true">G</span>');
    expect(landing).not.toContain("/logo-header/");
    const pratinjau = await (await get(app, "/?pratinjau=1", admin.cookie)).text();
    const logoUrl = pratinjau.match(/\/logo-header\/[a-f0-9]{32}\.png/)?.[0] ?? "";
    expect(logoUrl).not.toBe("");
    expect(pratinjau).toContain(`<link rel="icon" type="image/png" href="${logoUrl}">`);
    const logoRes = await get(app, logoUrl);
    expect(logoRes.status).toBe(200);
    expect(logoRes.headers.get("content-type")).toBe("image/png");
    const adminHtml = await (await get(app, "/admin", admin.cookie)).text();
    expect(adminHtml).toContain(logoUrl);
    expect(adminHtml).toContain('name="section_header_logo_reset"');

    // Terbitkan: header, footer, favicon landing + rute /favicon.svg
    // semuanya mengikuti logo unggahan.
    await postForm(app, "/admin/terbitkan", { csrf: admin.csrf }, admin.cookie);
    landing = await (await get(app, "/")).text();
    expect(landing).toContain(`<img class="brand-mark brand-mark-img" src="${logoUrl}"`);
    expect(landing).toContain(`<link rel="icon" type="image/png" href="${logoUrl}">`);
    expect(landing).not.toContain('href="/favicon.svg"');
    const faviconBaru = await get(app, "/favicon.svg");
    expect(faviconBaru.status).toBe(200);
    expect(faviconBaru.headers.get("content-type")).toBe("image/png");

    // Berkas bukan gambar ditolak berpesan jelas.
    const badForm = new FormData();
    badForm.set("csrf", admin.csrf);
    badForm.set("section_header_logo", new File(["bukan gambar"], "logo.txt", { type: "text/plain" }));
    const badRes = await app.handle(
      new Request("http://localhost/admin/simpan", {
        method: "POST",
        headers: { cookie: admin.cookie },
        body: badForm,
      }),
    );
    expect(badRes.status).toBe(400);
    expect(await badRes.text()).toContain("Format logo header harus JPG, PNG, atau WebP");

    // Centang kembali bawaan + terbitkan: tanda G + favicon.svg lagi.
    await postForm(
      app,
      "/admin/simpan",
      { csrf: admin.csrf, section_header_logo_reset: "1" },
      admin.cookie,
    );
    await postForm(app, "/admin/terbitkan", { csrf: admin.csrf }, admin.cookie);
    landing = await (await get(app, "/")).text();
    expect(landing).toContain('<span class="brand-mark" aria-hidden="true">G</span>');
    expect(landing).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg">');
    expect(landing).not.toContain("/logo-header/");
    const faviconBawaan = await get(app, "/favicon.svg");
    expect(faviconBawaan.headers.get("content-type")).toContain("image/svg+xml");
  });
});
