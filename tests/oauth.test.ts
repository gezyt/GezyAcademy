import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { createApp } from "../src/app";
import { getContent, openDb, publishDraft, saveDraft } from "../src/db";
import { createEnrollment, createUser, setEnrollmentPaid } from "../src/users";

const SECRET = "rahasia-lms-pelatihan-123456";
process.env.LMS_CLIENT_SECRET = SECRET;
process.env.LMS_REDIRECT_URI = "https://lms.gezytech.web.id/auth/callback";

describe("Penyedia login LMS pelatihan", () => {
  test("alur code+PKCE -> token -> userinfo -> directory", async () => {
    const db = openDb(":memory:");
    const app = createApp({ db, adminPassword: "admin-test", publicDir: `${import.meta.dir}/../public` });
    const hash = await Bun.password.hash("password-peserta");
    const user = createUser(db, { nama: "Peserta Uji", waNormalized: "6281234567890", passwordHash: hash });
    const enr = createEnrollment(db, { userId: user.id, programSlug: "penawaran-1-vibe-coding-aplikasi-web", programName: "Level 1", price: 75000 });
    setEnrollmentPaid(db, enr.id, true);

    const login = await app.handle(new Request("http://localhost/masuk", {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ wa: "081234567890", password: "password-peserta" }).toString(),
    }));
    const cookie = login.headers.get("set-cookie")!.split(";")[0];

    const verifier = "verifier-uji-yang-cukup-panjang-1234567890";
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const auth = await app.handle(new Request(
      `http://localhost/oauth/authorize?response_type=code&client_id=gezylms-pelatihan&redirect_uri=${encodeURIComponent("https://lms.gezytech.web.id/auth/callback")}&state=xyz&nonce=n1&code_challenge=${challenge}&code_challenge_method=S256`,
      { headers: { cookie } }));
    expect(auth.status).toBe(302);
    const code = new URL(auth.headers.get("location")!).searchParams.get("code")!;
    expect(code).toBeTruthy();

    const tok = await app.handle(new Request("http://localhost/oauth/token", {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code,
        redirect_uri: "https://lms.gezytech.web.id/auth/callback", client_id: "gezylms-pelatihan",
        client_secret: SECRET, code_verifier: verifier }).toString(),
    }));
    expect(tok.status).toBe(200);
    const tokens = await tok.json() as { access_token: string; id_token: string };
    const payload = JSON.parse(Buffer.from(tokens.id_token.split(".")[1], "base64url").toString());
    expect(payload.iss).toBe("http://localhost");
    expect(payload.aud).toBe("gezylms-pelatihan");
    const info = await app.handle(new Request("http://localhost/oauth/userinfo",
      { headers: { authorization: `Bearer ${tokens.access_token}` } }));
    const claims = await info.json() as { roles: string[]; programs: string[] };
    expect(claims.roles).toEqual(["student"]);
    expect(claims.programs).toContain("penawaran-1-vibe-coding-aplikasi-web");

    const dir = await app.handle(new Request("http://localhost/api/lms/directory",
      { headers: { authorization: `Bearer ${SECRET}` } }));
    const directory = await dir.json() as { participants: unknown[] };
    expect(directory.participants.length).toBe(1);
    const denied = await app.handle(new Request("http://localhost/api/lms/directory"));
    expect(denied.status).toBe(401);
  });
});

describe("Akses LMS per peserta (0.7.0)", () => {
  test("lms_access=0 ditolak authorize dan hilang dari directory", async () => {
    const db = openDb(":memory:");
    const app = createApp({ db, adminPassword: "admin-test", publicDir: `${import.meta.dir}/../public` });
    const hash = await Bun.password.hash("password-peserta");
    const user = createUser(db, { nama: "Peserta Dilarang", waNormalized: "628999888777", passwordHash: hash });
    const enr = createEnrollment(db, { userId: user.id, programSlug: "penawaran-1-vibe-coding-aplikasi-web", programName: "Level 1", price: 75000 });
    setEnrollmentPaid(db, enr.id, true);
    db.query("UPDATE users SET lms_access=0 WHERE id=?").run(user.id);
    const login = await app.handle(new Request("http://localhost/masuk", {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ wa: "08999888777", password: "password-peserta" }).toString(),
    }));
    const cookie = login.headers.get("set-cookie")!.split(";")[0];
    const challenge = createHash("sha256").update("verifier-uji-yang-cukup-panjang-1234567890").digest("base64url");
    const auth = await app.handle(new Request(
      `http://localhost/oauth/authorize?response_type=code&client_id=gezylms-pelatihan&redirect_uri=${encodeURIComponent("https://lms.gezytech.web.id/auth/callback")}&state=xyz&code_challenge=${challenge}&code_challenge_method=S256`,
      { headers: { cookie } }));
    expect(auth.status).not.toBe(302);
    const dir = await app.handle(new Request("http://localhost/api/lms/directory", {
      headers: { authorization: `Bearer ${SECRET}` } }));
    const body = await dir.json() as { participants: unknown[] };
    expect(body.participants.length).toBe(0);
  });
});

describe("Penghubung LMS dari database (0.8.0)", () => {
  test("secret DB jalan tanpa env, secret salah ditolak, fallback env tetap", async () => {
    const { oauthConfig, rotateLmsSecret, disableLmsClient } = await import("../src/oauth");
    const db = openDb(":memory:");
    const app = createApp({ db, adminPassword: "admin-test", publicDir: `${import.meta.dir}/../public` });
    const hash = await Bun.password.hash("password-peserta");
    const user = createUser(db, { nama: "Peserta DB", waNormalized: "628111222333", passwordHash: hash });
    const enr = createEnrollment(db, { userId: user.id, programSlug: "penawaran-1-vibe-coding-aplikasi-web", programName: "Level 1", price: 75000 });
    setEnrollmentPaid(db, enr.id, true);
    const login = await app.handle(new Request("http://localhost/masuk", {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ wa: "08111222333", password: "password-peserta" }).toString(),
    }));
    const cookie = login.headers.get("set-cookie")!.split(";")[0];

    const savedSecret = process.env.LMS_CLIENT_SECRET;
    const savedRedirect = process.env.LMS_REDIRECT_URI;
    delete process.env.LMS_CLIENT_SECRET;
    delete process.env.LMS_REDIRECT_URI;
    try {
      expect(oauthConfig(db).enabled).toBe(false);
      const secret = rotateLmsSecret(db, "https://lms.gezytech.web.id/auth/callback");
      expect(secret.length).toBeGreaterThanOrEqual(32);
      const row = db.query("SELECT secret_hash FROM lms_client_settings WHERE id=1").get() as { secret_hash: string };
      expect(row.secret_hash).not.toContain(secret);
      expect(oauthConfig(db).source).toBe("database");

      const verifier = "verifier-db-yang-cukup-panjang-1234567890";
      const challenge = createHash("sha256").update(verifier).digest("base64url");
      const auth = await app.handle(new Request(
        `http://localhost/oauth/authorize?response_type=code&client_id=gezylms-pelatihan&redirect_uri=${encodeURIComponent("https://lms.gezytech.web.id/auth/callback")}&code_challenge=${challenge}&code_challenge_method=S256`,
        { headers: { cookie } }));
      expect(auth.status).toBe(302);
      const code = new URL(auth.headers.get("location")!).searchParams.get("code")!;
      const wrong = await app.handle(new Request("http://localhost/oauth/token", {
        method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", code,
          redirect_uri: "https://lms.gezytech.web.id/auth/callback", client_id: "gezylms-pelatihan",
          client_secret: "secret-salah-yang-panjang-sekali", code_verifier: verifier }).toString(),
      }));
      expect(wrong.status).toBe(401);
      const dirWrong = await app.handle(new Request("http://localhost/api/lms/directory",
        { headers: { authorization: "Bearer secret-salah-yang-panjang-sekali" } }));
      expect(dirWrong.status).toBe(401);
      const dir = await app.handle(new Request("http://localhost/api/lms/directory",
        { headers: { authorization: `Bearer ${secret}` } }));
      expect(dir.status).toBe(200);

      disableLmsClient(db);
      expect(oauthConfig(db).enabled).toBe(false);
    } finally {
      process.env.LMS_CLIENT_SECRET = savedSecret;
      process.env.LMS_REDIRECT_URI = savedRedirect;
    }
    // Fallback env: DB kosong, env terisi -> sumber env, secret env diterima.
    expect(oauthConfig(db).source).toBe("env");
    expect(oauthConfig(db).verifySecret(SECRET)).toBe(true);
    expect(oauthConfig(db).verifySecret("bukan-secret-env-yang-panjang")).toBe(false);
  });
});

describe("Admin Academy masuk LMS pelatihan (0.9.7)", () => {
  const REDIRECT = "https://lms.gezytech.web.id/auth/callback";
  const VERIFIER = "verifier-admin-yang-cukup-panjang-1234567890";
  const authorizeUrl = () => {
    const challenge = createHash("sha256").update(VERIFIER).digest("base64url");
    return `http://localhost/oauth/authorize?response_type=code&client_id=gezylms-pelatihan&redirect_uri=${encodeURIComponent(REDIRECT)}&state=adm&nonce=n-admin&code_challenge=${challenge}&code_challenge_method=S256`;
  };
  async function adminCookie(app: ReturnType<typeof createApp>) {
    const login = await app.handle(new Request("http://localhost/admin/login", {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ password: "admin-test" }).toString(),
    }));
    expect(login.status).toBe(302);
    return login.headers.get("set-cookie")!.split(";")[0];
  }
  async function exchange(app: ReturnType<typeof createApp>, code: string) {
    return app.handle(new Request("http://localhost/oauth/token", {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code,
        redirect_uri: REDIRECT, client_id: "gezylms-pelatihan",
        client_secret: SECRET, code_verifier: VERIFIER }).toString(),
    }));
  }

  test("sesi admin: authorize + token + userinfo + verify + refresh klaim kontrak, directory tanpa admin", async () => {
    const db = openDb(":memory:");
    const app = createApp({ db, adminPassword: "admin-test", publicDir: `${import.meta.dir}/../public` });
    // Satu peserta lunas supaya directory tidak kosong.
    const hash = await Bun.password.hash("password-peserta");
    const user = createUser(db, { nama: "Peserta Lunas", waNormalized: "6281234500001", passwordHash: hash });
    const enr = createEnrollment(db, { userId: user.id, programSlug: "penawaran-1-vibe-coding-aplikasi-web", programName: "Penawaran 1", price: 199000 });
    setEnrollmentPaid(db, enr.id, true);

    const cookie = await adminCookie(app);
    const auth = await app.handle(new Request(authorizeUrl(), { headers: { cookie } }));
    expect(auth.status).toBe(302);
    const location = new URL(auth.headers.get("location")!);
    expect(location.origin + location.pathname).toBe(REDIRECT);
    expect(location.searchParams.get("state")).toBe("adm");
    const code = location.searchParams.get("code")!;
    expect(code).toBeTruthy();

    const tok = await exchange(app, code);
    expect(tok.status).toBe(200);
    const tokens = await tok.json() as { access_token: string; id_token: string; refresh_token: string };
    const payload = JSON.parse(Buffer.from(tokens.id_token.split(".")[1], "base64url").toString());
    expect(payload.sub).toBe("admin");
    expect(payload.name).toBe("Admin Gezy Academy");
    expect(payload.username).toBe("admin");
    expect(payload.roles).toEqual(["admin", "teacher"]);
    expect(payload.aud).toBe("gezylms-pelatihan");
    expect(payload.nonce).toBe("n-admin");

    const info = await app.handle(new Request("http://localhost/oauth/userinfo",
      { headers: { authorization: `Bearer ${tokens.access_token}` } }));
    expect(info.status).toBe(200);
    const claims = await info.json() as Record<string, unknown>;
    expect(claims.sub).toBe("admin");
    expect(claims.name).toBe("Admin Gezy Academy");
    expect(claims.username).toBe("admin");
    expect(claims.roles).toEqual(["admin", "teacher"]);

    const verify = await app.handle(new Request("http://localhost/oauth/verify", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: tokens.access_token }),
    }));
    expect(verify.status).toBe(200);
    const verified = await verify.json() as { active: boolean; roles: string[] };
    expect(verified.active).toBe(true);
    expect(verified.roles).toEqual(["admin", "teacher"]);

    // Refresh token admin menghasilkan token admin baru.
    const refreshed = await app.handle(new Request("http://localhost/oauth/token", {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: tokens.refresh_token,
        client_id: "gezylms-pelatihan", client_secret: SECRET }).toString(),
    }));
    expect(refreshed.status).toBe(200);
    const refreshedTokens = await refreshed.json() as { access_token: string };
    const info2 = await app.handle(new Request("http://localhost/oauth/userinfo",
      { headers: { authorization: `Bearer ${refreshedTokens.access_token}` } }));
    expect(((await info2.json()) as { roles: string[] }).roles).toEqual(["admin", "teacher"]);

    // Directory TIDAK memasukkan admin sebagai peserta.
    const dir = await app.handle(new Request("http://localhost/api/lms/directory",
      { headers: { authorization: `Bearer ${SECRET}` } }));
    expect(dir.status).toBe(200);
    const directory = await dir.json() as { participants: { sub: string; username: string; name: string }[] };
    expect(directory.participants.length).toBe(1);
    expect(directory.participants[0].sub).toBe(String(user.id));
    expect(directory.participants.some((p) => p.sub === "admin" || p.username === "admin")).toBe(false);

    // Token akses admin bukan secret directory.
    const dirAdmin = await app.handle(new Request("http://localhost/api/lms/directory",
      { headers: { authorization: `Bearer ${tokens.access_token}` } }));
    expect(dirAdmin.status).toBe(401);
  });

  test("tanpa sesi ditolak ke masuk peserta; peserta belum lunas ditolak; sesi admin menang atas peserta", async () => {
    const db = openDb(":memory:");
    const app = createApp({ db, adminPassword: "admin-test", publicDir: `${import.meta.dir}/../public` });

    // Tanpa sesi apa pun: seperti sebelumnya, diarahkan masuk peserta,
    // bukan diberi kode ke callback LMS.
    const anon = await app.handle(new Request(authorizeUrl()));
    expect(anon.status).toBe(302);
    expect(anon.headers.get("location")).toStartWith("/masuk?next=");
    const anonInfo = await app.handle(new Request("http://localhost/oauth/userinfo",
      { headers: { authorization: "Bearer token-palsu" } }));
    expect(anonInfo.status).toBe(401);

    // Peserta terdaftar tetapi belum lunas: ditolak access_denied.
    const hash = await Bun.password.hash("password-peserta");
    const user = createUser(db, { nama: "Peserta Belum Lunas", waNormalized: "6281234500002", passwordHash: hash });
    createEnrollment(db, { userId: user.id, programSlug: "penawaran-1-vibe-coding-aplikasi-web", programName: "Penawaran 1", price: 199000 });
    const login = await app.handle(new Request("http://localhost/masuk", {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ wa: "081234500002", password: "password-peserta" }).toString(),
    }));
    const userCookie = login.headers.get("set-cookie")!.split(";")[0];
    const denied = await app.handle(new Request(authorizeUrl(), { headers: { cookie: userCookie } }));
    expect(denied.status).toBe(403);
    expect(((await denied.json()) as { error: string }).error).toBe("access_denied");

    // Browser yang sama juga login admin: masuk sebagai admin.
    const cookie = await adminCookie(app);
    const both = await app.handle(new Request(authorizeUrl(),
      { headers: { cookie: `${cookie}; ${userCookie}` } }));
    expect(both.status).toBe(302);
    expect(both.headers.get("location")).toStartWith(REDIRECT);
  });

  test("tombol Buka LMS sidebar admin: kosong sembunyi, terisi tampil di semua halaman panel", async () => {
    const db = openDb(":memory:");
    const app = createApp({ db, adminPassword: "admin-test", publicDir: `${import.meta.dir}/../public` });
    const cookie = await adminCookie(app);
    const getAdmin = async (path: string) => {
      const res = await app.handle(new Request(`http://localhost${path}`, { headers: { cookie } }));
      expect(res.status).toBe(200);
      return res.text();
    };

    // Bawaan seed: Tautan LMS kosong -> tidak ada tombol.
    expect(await getAdmin("/admin")).not.toContain("admin-lms-btn");

    // Isi field Tautan LMS privat kartu urutan kedua saja, terbitkan:
    // tombol memakai tautan pertama yang terisi menurut urutan tampil.
    const { draft } = getContent(db);
    const sorted = [...draft.programs].sort((a, b) => a.order - b.order);
    sorted[1].lmsLink = "https://lms.gezytech.web.id/kedua";
    saveDraft(db, draft);
    // Belum diterbitkan: tombol belum muncul.
    expect(await getAdmin("/admin")).not.toContain("admin-lms-btn");
    publishDraft(db);
    const konten = await getAdmin("/admin");
    expect(konten).toContain('class="btn btn-lms admin-lms-btn" href="https://lms.gezytech.web.id/kedua"');
    expect(konten).toContain("<span>Buka LMS</span>");

    // Kartu pertama diisi: tautannya yang menang, di semua halaman panel.
    const again = getContent(db).draft;
    [...again.programs].sort((a, b) => a.order - b.order)[0].lmsLink = "https://lms.gezytech.web.id/";
    saveDraft(db, again);
    publishDraft(db);
    for (const path of ["/admin", "/admin/ringkasan", "/admin/peserta", "/admin/klaim-bonus",
      "/admin/kupon", "/admin/referral", "/admin/backup", "/admin/penghubung-lms"]) {
      const html = await getAdmin(path);
      expect(html).toContain('class="btn btn-lms admin-lms-btn" href="https://lms.gezytech.web.id/"');
    }
  });
});
