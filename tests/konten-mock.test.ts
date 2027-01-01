import { describe, expect, test } from "bun:test";
import { applyAdminForm, createApp } from "../src/app";
import { DEFAULT_INFO, normalizeContent, seedContent } from "../src/content";
import { openDb } from "../src/db";

const ADMIN_PASSWORD = "sandi-admin-uji-123";

function makeApp() {
  const db = openDb(":memory:");
  const app = createApp({ db, adminPassword: ADMIN_PASSWORD, publicDir: `${import.meta.dir}/../public` });
  return { db, app };
}

type App = ReturnType<typeof createApp>;

async function get(app: App, path: string) {
  return app.handle(new Request(`http://localhost${path}`));
}

describe("konten mock diperbarui + keputusan Pak Gun (0.9.8)", () => {
  test("landing: biaya tambahan, jadwal batch 1, testimoni jujur, nama aplikasi bersih, logo mentor", async () => {
    const { app } = makeApp();
    const landing = await (await get(app, "/")).text();
    // Biaya tambahan estimasi keputusan.
    expect(landing).toContain("Soal biaya tambahan, biar tidak kaget di tengah jalan");
    expect(landing).toContain(DEFAULT_INFO.vpsCost);
    expect(landing).toContain(DEFAULT_INFO.domainCost);
    expect(landing).toContain(DEFAULT_INFO.aiCost);
    // Jadwal batch rinci.
    expect(landing).toContain("15 Januari – 15 April 2027");
    expect(landing).toContain("4 kali sesi live");
    expect(landing).toContain("Rata-rata 90 menit");
    expect(landing).toContain("rekaman sesi live tersedia");
    expect(landing).toContain("sertifikat untuk peserta");
    // Testimoni kosong jujur.
    expect(landing).toContain("Kami tidak mengarang testimoni");
    // Nama lama bersih di bukti + mentor; GezyID/GezyLMS/GezyService tampil.
    expect(landing).not.toContain("GezyLogin");
    expect(landing).not.toContain("GezyKBM");
    expect(landing).not.toContain("GezyBrand");
    expect(landing).toContain("GezyID");
    expect(landing).toContain("GezyLMS");
    expect(landing).toContain("GezyService");
    // Mentor tanpa foto: logo GezyTech.
    expect(landing).toContain('src="/logo-gezytech.png?v=0.10.5"');
    expect(landing).not.toContain('class="mentor-avatar"');
    // Syarat bonus Boleh/Tidak boleh + catatan katalog/lisensi dipertahankan.
    expect(landing).toContain("<h4>Boleh</h4>");
    expect(landing).toContain("<h4>Tidak boleh</h4>");
    expect(landing).toContain("Katalog bonus dapat berubah");
    expect(landing).toContain("Lisensi asal aplikasi tetap berlaku");
    // Contoh konkret + fasilitasi Muse + jadwal KBM dipertahankan.
    expect(landing).toContain("Blog, dan MPI");
    expect(landing).toContain("Difasilitasi membuat akun Muse");
    expect(landing).toContain("membuat jadwal KBM via vibe-coding");
    // Tombol hero tetap Daftar Sekarang.
    expect(landing).toContain("Daftar Sekarang");
    // Tautan legal di footer.
    expect(landing).toContain('href="/syarat"');
    expect(landing).toContain('href="/privasi"');
    expect(landing).toContain('href="/refund"');
  });

  test("halaman legal sesuai keputusan refund; logo terlayani", async () => {
    const { app } = makeApp();
    const syarat = await (await get(app, "/syarat")).text();
    expect(syarat).toContain("Syarat &amp; Ketentuan");
    expect(syarat).toContain("15 Januari – 15 April 2027");
    const privasi = await (await get(app, "/privasi")).text();
    expect(privasi).toContain("tidak dibagikan ke pihak lain untuk pemasaran");
    const refund = await (await get(app, "/refund")).text();
    expect(refund).toContain("dibatalkan oleh penyelenggara");
    expect(refund).toContain("dikembalikan 100%");
    expect(refund).toContain("sebelum kegiatan dimulai sama sekali");
    expect(refund).toContain("dikembalikan 50%");
    const logo = await get(app, "/logo-gezytech.png");
    expect(logo.status).toBe(200);
    expect(logo.headers.get("content-type")).toContain("image/png");
  });

  test("seed FAQ baru biaya lain, rekaman & sertifikat, cara membayar", () => {
    const seed = seedContent();
    const questions = seed.faqs.map((f) => f.question);
    expect(questions).toContain("Selain biaya pelatihan, ada biaya lain tidak?");
    expect(questions).toContain("Belajarnya lewat apa? Ada rekaman dan sertifikat?");
    expect(questions).toContain("Bagaimana cara membayar dan kapan akses dibuka?");
    expect(seed.bonusCatalog.map((b) => b.name)).toContain("GezyID");
    expect(seed.bonusCatalog.map((b) => b.name)).toContain("GezyService");
    expect(seed.info.vpsCost).toBe("");
  });

  test("konten lama tanpa info/sections baru dilengkapi kosong, tampilan bawaan keputusan", async () => {
    const old = seedContent() as unknown as Record<string, unknown>;
    delete old.info;
    const sections = old.sections as Record<string, unknown>;
    delete sections.costTitle;
    const normalized = normalizeContent(old as never);
    expect(normalized.info.vpsCost).toBe("");
    expect(normalized.sections.costTitle).toBe("");
  });

  test("admin mengisi field info: tampil sesudah simpan draft + terbitkan; kosong kembali bawaan", async () => {
    const { app } = makeApp();
    const login = await app.handle(
      new Request("http://localhost/admin/login", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ password: ADMIN_PASSWORD }).toString(),
      }),
    );
    const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0]!;
    const adminHtml = await (
      await app.handle(new Request("http://localhost/admin", { headers: { cookie } }))
    ).text();
    expect(adminHtml).toContain("Biaya Tambahan, Jadwal Batch, Testimoni");
    // Kolom info sepolanya juga terisi teks yang berlaku (0.10.0),
    // bukan placeholder abu-abu, termasuk dokumen legal.
    expect(adminHtml).toContain(`name="info_vps_cost" value="${DEFAULT_INFO.vpsCost}"`);
    expect(adminHtml).toContain(`name="info_batch_period" value="${DEFAULT_INFO.batchPeriod}"`);
    expect(adminHtml).toContain(`rows="3">${DEFAULT_INFO.testimonialText}</textarea>`);
    expect(adminHtml).toContain("dibatalkan oleh penyelenggara");
    expect(adminHtml).not.toContain(`placeholder="${DEFAULT_INFO.vpsCost}"`);
    const csrf = adminHtml.match(/name="csrf" value="([^"]+)"/)?.[1] ?? "";
    const post = (path: string, fields: Record<string, string>) =>
      app.handle(
        new Request(`http://localhost${path}`, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded", cookie },
          body: new URLSearchParams({ csrf, ...fields }).toString(),
        }),
      );
    await post("/admin/simpan", { info_vps_cost: "Rp150.000 per tahun (promo)" });
    // Belum diterbitkan: publik masih bawaan.
    expect(await (await get(app, "/")).text()).toContain(DEFAULT_INFO.vpsCost);
    await post("/admin/terbitkan", {});
    const landing = await (await get(app, "/")).text();
    expect(landing).toContain("Rp150.000 per tahun (promo)");
    // applyAdminForm kosong tetap kosong (bawaan saat render), dan
    // menyimpan teks persis bawaan tidak membekukannya ke database.
    const next = applyAdminForm(seedContent(), { info_vps_cost: "" });
    expect(next.info.vpsCost).toBe("");
    const utuh = applyAdminForm(seedContent(), {
      info_vps_cost: DEFAULT_INFO.vpsCost,
      info_terms: DEFAULT_INFO.termsText.replaceAll("\n", "\r\n"),
    });
    expect(utuh.info.vpsCost).toBe("");
    expect(utuh.info.termsText).toBe("");
  });
});
