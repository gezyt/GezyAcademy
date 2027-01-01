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

async function postForm(app: ReturnType<typeof createApp>, path: string, fields: Record<string, string>) {
  return app.handle(
    new Request(`http://localhost${path}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
    }),
  );
}

function toggleCount(html: string): number {
  return html.split("data-password-toggle").length - 1;
}

describe("tombol mata kata sandi", () => {
  test("login admin, masuk, dan daftar punya tombol mata", async () => {
    const app = makeApp();
    const admin = await (await get(app, "/admin/login")).text();
    expect(toggleCount(admin)).toBe(1);
    expect(admin).toContain('aria-label="Lihat kata sandi"');
    expect(admin).toContain('aria-pressed="false"');
    expect(admin).toContain('type="button" class="password-toggle"');
    expect(admin).toContain('<script src="/app.js?v=0.10.1" defer></script>');

    expect(toggleCount(await (await get(app, "/masuk")).text())).toBe(1);
    expect(toggleCount(await (await get(app, "/daftar")).text())).toBe(2);
  });

  test("dashboard ganti kata sandi dan reset admin punya tombol mata", async () => {
    const app = makeApp();
    const daftar = await postForm(app, "/daftar", {
      nama: "Peserta Contoh Fiktif",
      wa: "08127654329",
      program: "penawaran-1-vibe-coding-aplikasi-web",
      password: "password-contoh-123",
      password_confirm: "password-contoh-123",
    });
    expect(daftar.status).toBe(302);
    const userCookie = (daftar.headers.get("set-cookie") ?? "").split(";")[0]!;
    const dashboard = await (await get(app, "/dashboard", userCookie)).text();
    expect(toggleCount(dashboard)).toBe(3);

    const login = await postForm(app, "/admin/login", { password: ADMIN_PASSWORD });
    const adminCookie = (login.headers.get("set-cookie") ?? "").split(";")[0]!;
    const peserta = await (await get(app, "/admin/peserta", adminCookie)).text();
    expect(toggleCount(peserta)).toBeGreaterThanOrEqual(1);
    expect(peserta).toContain('name="password_new"');
  });

  test("app.js menangani klik tombol mata", async () => {
    const app = makeApp();
    const js = await (await get(app, "/app.js")).text();
    expect(js).toContain("data-password-toggle");
    expect(js).toContain("Sembunyikan kata sandi");
    expect(js).toContain("aria-pressed");
  });
});
