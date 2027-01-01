import { describe, expect, test } from "bun:test";
import { createApp } from "../src/app";
import { openDb } from "../src/db";

const ADMIN_PASSWORD = "admin-contoh-123";

function makeApp() {
  const db = openDb(":memory:");
  return createApp({ db, adminPassword: ADMIN_PASSWORD, publicDir: `${import.meta.dir}/../public` });
}

async function get(app: ReturnType<typeof createApp>, path: string, cookie?: string) {
  return app.handle(new Request(`http://localhost${path}`, { headers: cookie ? { cookie } : {} }));
}

describe("tema gelap/terang (0.9.3)", () => {
  test("halaman publik, peserta, dan login admin punya tombol tema + anti-kedip sebelum CSS", async () => {
    const app = makeApp();
    for (const path of ["/", "/masuk", "/daftar", "/admin/login"]) {
      const html = await (await get(app, path)).text();
      expect(html).toContain("data-theme-toggle");
      expect(html).toContain("🌙");
      expect(html).toContain("☀️");
      // Script anti-kedip (berkas terpisah, CSP memblokir inline) jalan
      // sebelum stylesheet.
      const initAt = html.indexOf('<script src="/theme-init.js?v=0.10.1"></script>');
      const cssAt = html.indexOf("/styles.css?v=0.10.1");
      expect(initAt).toBeGreaterThan(-1);
      expect(cssAt).toBeGreaterThan(initAt);
    }
  });

  test("halaman admin (termasuk backup) punya tombol tema di header", async () => {
    const app = makeApp();
    const login = await app.handle(
      new Request("http://localhost/admin/login", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ password: ADMIN_PASSWORD }).toString(),
      }),
    );
    const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0]!;
    for (const path of ["/admin", "/admin/peserta", "/admin/ringkasan", "/admin/backup", "/admin/penghubung-lms"]) {
      const html = await (await get(app, path, cookie)).text();
      expect(html).toContain("data-theme-toggle");
      expect(html).toContain('<script src="/theme-init.js?v=0.10.1"></script>');
    }
  });

  test("styles.css punya mode terang dan app.js menyimpan pilihan", async () => {
    const app = makeApp();
    const css = await (await get(app, "/styles.css")).text();
    expect(css).toContain('html[data-theme="light"]');
    expect(css).toContain(".theme-toggle");
    // Tombol Buka LMS hijau 3D tetap di kedua tema.
    expect(css).toContain(".btn-lms");
    const init = await (await get(app, "/theme-init.js")).text();
    expect(init).toContain('localStorage.getItem("gezyacademy-theme")');
    // Bawaan gelap bila belum memilih.
    expect(init).toContain('t === "light" ? "light" : "dark"');
    const js = await (await get(app, "/app.js")).text();
    expect(js).toContain("data-theme-toggle");
    expect(js).toContain('localStorage.setItem(KEY, next)');
    expect(js).toContain("COLORS_LIGHT");
  });
});
