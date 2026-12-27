import { describe, expect, test } from "bun:test";
import { applyAdminForm, createApp } from "../src/app";
import { normalizeContent, seedContent, type SiteContent } from "../src/content";
import { openDb } from "../src/db";

const ADMIN_PASSWORD = "admin-contoh-123";

function makeApp() {
  const db = openDb(":memory:");
  return createApp({ db, adminPassword: ADMIN_PASSWORD, publicDir: `${import.meta.dir}/../public` });
}

describe("tombol kedua & chip hero bisa diedit admin", () => {
  test("bawaan tampil sama seperti sebelumnya", async () => {
    const app = makeApp();
    const html = await (await app.handle(new Request("http://localhost/"))).text();
    expect(html).toContain("Lihat Bonus Aplikasi");
    expect(html).toContain("<li>Online/live Google Meet &amp; Zoom</li>");
    expect(html).toContain("<li>Materi &amp; tugas di LMS</li>");
    expect(html).toContain("<li>Untuk guru dan umum</li>");
  });

  test("form admin Hero & Promo punya kolom tombol kedua dan chip", async () => {
    const app = makeApp();
    const login = await app.handle(
      new Request("http://localhost/admin/login", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ password: ADMIN_PASSWORD }).toString(),
      }),
    );
    const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0]!;
    const html = await (
      await app.handle(new Request("http://localhost/admin", { headers: { cookie } }))
    ).text();
    expect(html).toContain('name="hero_cta2"');
    expect(html).toContain('name="hero_chips"');
    expect(html).toContain("Lihat Bonus Aplikasi");
    expect(html).toContain("Online/live Google Meet &amp; Zoom");
  });

  test("simpan form mengubah tombol kedua dan chip, kosong menyembunyikan", () => {
    const next = applyAdminForm(seedContent(), {
      hero_cta2: "Lihat Katalog",
      hero_chips: "Chip satu\n\nChip dua\n" + "x".repeat(80),
    });
    expect(next.hero.secondaryCtaText).toBe("Lihat Katalog");
    expect(next.hero.chips).toHaveLength(3);
    expect(next.hero.chips[0]).toBe("Chip satu");
    expect(next.hero.chips[2]).toHaveLength(60);

    const hidden = applyAdminForm(seedContent(), { hero_cta2: "", hero_chips: "" });
    expect(hidden.hero.secondaryCtaText).toBe("");
    expect(hidden.hero.chips).toEqual([]);
  });

  test("konten lama tanpa kolom baru dilengkapi bawaan", () => {
    const old = seedContent() as SiteContent;
    // Simulasikan konten database sebelum 0.4.3.
    delete (old.hero as Partial<SiteContent["hero"]>).secondaryCtaText;
    delete (old.hero as Partial<SiteContent["hero"]>).chips;
    const normalized = normalizeContent(old);
    expect(normalized.hero.secondaryCtaText).toBe("Lihat Bonus Aplikasi");
    expect(normalized.hero.chips).toContain("Untuk guru dan umum");
  });
});
