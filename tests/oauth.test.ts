import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { createApp } from "../src/app";
import { openDb } from "../src/db";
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
