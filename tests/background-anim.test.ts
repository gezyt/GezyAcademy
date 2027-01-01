import { describe, expect, test } from "bun:test";
import { createApp } from "../src/app";
import { openDb } from "../src/db";

function makeApp() {
  const db = openDb(":memory:");
  return createApp({ db, adminPassword: "admin-contoh-123", publicDir: `${import.meta.dir}/../public` });
}

async function getText(app: ReturnType<typeof createApp>, path: string) {
  return (await app.handle(new Request(`http://localhost${path}`))).text();
}

describe("background animasi partikel + gelombang", () => {
  test("halaman publik dan admin memuat lapisan background", async () => {
    const app = makeApp();
    for (const path of ["/", "/masuk", "/admin/login"]) {
      const html = await getText(app, path);
      expect(html).toContain('<div class="bg-anim" aria-hidden="true">');
      expect(html).toContain('<canvas id="bg-particles"></canvas>');
      expect(html.split('class="bg-wave ').length - 1).toBe(3);
      expect(html).toContain("/styles.css?v=0.10.0");
      expect(html).toContain("/app.js?v=0.10.0");
      expect(html).not.toContain('id="particles"');
    }
  });

  test("app.js menggambar jaringan partikel yang bereaksi ke kursor", async () => {
    const js = await getText(makeApp(), "/app.js");
    expect(js).toContain("bg-particles");
    expect(js).toContain("pointermove");
    expect(js).toContain("prefers-reduced-motion");
    expect(js).toContain("visibilitychange");
  });

  test("styles.css menganimasikan gelombang dan menghormati hemat gerak/cetak", async () => {
    const css = await getText(makeApp(), "/styles.css");
    expect(css).toContain("@keyframes bg-wave-slide");
    expect(css).toContain(".bg-wave-1");
    expect(css).toContain(".bg-wave-3");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toContain(".bg-anim { display: none !important; }");
    expect(css).toContain("pointer-events: none");
  });
});
