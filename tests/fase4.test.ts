import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../src/app";
import { getContent, openDb, publishDraft, saveDraft } from "../src/db";
import { pointBalance, referralStats } from "../src/referral";
import { getUserById } from "../src/users";

const ADMIN_PASSWORD = "kata-sandi-tes-saja";
type App = ReturnType<typeof createApp>;

function makeApp() {
  const uploadDir = mkdtempSync(join(tmpdir(), "gezy-academy-upload-"));
  const db = openDb(":memory:");
  const app = createApp({
    db,
    adminPassword: ADMIN_PASSWORD,
    publicDir: `${import.meta.dir}/../public`,
    uploadDir,
  });
  return { db, app, uploadDir };
}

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

function cookieOf(res: Response, name: string): string {
  const header = res.headers.get("set-cookie") ?? "";
  const match = header.match(new RegExp(`${name}=[^;,]+`));
  expect(match).not.toBeNull();
  return match![0];
}

async function loginAdmin(app: App): Promise<{ cookie: string; csrf: string }> {
  const res = await postForm(app, "/admin/login", { password: ADMIN_PASSWORD });
  expect(res.status).toBe(302);
  const cookie = cookieOf(res, "gezy_admin_session");
  const html = await (await get(app, "/admin", cookie)).text();
  const csrf = html.match(/name="csrf" value="([^"]+)"/)?.[1] ?? "";
  expect(csrf.length).toBeGreaterThan(10);
  return { cookie, csrf };
}

let waCounter = 0;
async function daftar(app: App, overrides: Record<string, string> = {}, cookie?: string) {
  waCounter += 1;
  const wa = overrides.wa ?? `08130000${String(1000 + waCounter)}`;
  const res = await postForm(
    app,
    "/daftar",
    {
      nama: "Peserta Contoh Fiktif",
      program: "penawaran-1-vibe-coding-aplikasi-web",
      password: "password-contoh-123",
      password_confirm: "password-contoh-123",
      ...overrides,
      wa,
    },
    cookie,
  );
  const userCookie = res.status === 302 ? cookieOf(res, "gezy_user_session") : "";
  return { res, cookie: userCookie, wa };
}

async function csrfDari(app: App, path: string, cookie: string): Promise<string> {
  const html = await (await get(app, path, cookie)).text();
  const csrf = html.match(/name="csrf" value="([^"]+)"/)?.[1] ?? "";
  expect(csrf.length).toBeGreaterThan(10);
  return csrf;
}

function userByWa(db: ReturnType<typeof openDb>, wa: string) {
  const normalized = "62" + wa.slice(1);
  return db.query("SELECT * FROM users WHERE wa_normalized = ?").get(normalized) as {
    id: number;
    referral_code: string;
    referred_by: number | null;
  };
}

function enrollmentTerbaru(db: ReturnType<typeof openDb>, userId: number) {
  return db
    .query("SELECT * FROM enrollments WHERE user_id = ? ORDER BY id DESC")
    .get(userId) as {
    id: number;
    final_price: number | null;
    points_used: number;
    payment_status: string;
  };
}

async function tandaiLunas(
  app: App,
  admin: { cookie: string; csrf: string },
  enrollmentId: number,
  paid = true,
) {
  const res = await postForm(
    app,
    "/admin/peserta/lunas",
    { csrf: admin.csrf, enrollment_id: String(enrollmentId), paid: paid ? "1" : "0" },
    admin.cookie,
  );
  expect(res.status).toBe(302);
  return res;
}

describe("Fase 4 — kode, halaman ajak teman, atribusi", () => {
  test("kode unik, halaman ajak teman sesudah daftar, share link dan teks promosi", async () => {
    const { app, db } = makeApp();
    const a = await daftar(app, { nama: "Pengajak Fiktif" });
    expect(a.res.headers.get("location")).toContain("/ajak-teman?baru=1");
    const userA = userByWa(db, a.wa);
    expect(userA.referral_code).toMatch(/^GA-[A-HJ-NP-Z2-9]{6}$/);
    expect(userA.referral_code).not.toContain(a.wa.slice(2));

    const b = await daftar(app);
    const c = await daftar(app);
    const codes = [userA.referral_code, userByWa(db, b.wa).referral_code, userByWa(db, c.wa).referral_code];
    expect(new Set(codes).size).toBe(3);

    const html = await (await get(app, "/ajak-teman?baru=1", a.cookie)).text();
    expect(html).toContain("Ajak Rekan, Dapat Bonus");
    expect(html).toContain("Lewati ke Dashboard");
    expect(html).toContain(`http://localhost/r/${userA.referral_code}`);
    expect(html).toContain("https://wa.me/?text=");
    expect(html).toContain("https://t.me/share/url?url=");
    expect(html).toContain("facebook.com/sharer");
    expect(html).toContain("twitter.com/intent/tweet");
    expect(html).toContain("data-share");
    expect(html).toContain("data-copy-target");
    // Teks promosi seed: placeholder sudah diganti nama + tautan peserta.
    expect(html).toContain("Halo, saya Pengajak Fiktif.");
    expect(html).toContain("vibe-coding membuat aplikasi berbasis web");
    expect(html).not.toContain("{tautan}");
    expect(html).not.toContain("{nama}");
    // Dashboard punya menu/saldo referral.
    const dash = await (await get(app, "/dashboard", a.cookie)).text();
    expect(dash).toContain("Ajak Teman");
    expect(dash).toContain("Saldo poin Anda");
  });

  test("klik tautan mencatat klik + cookie 30 hari; daftar teratribusi; kode invalid ditolak tanpa akun", async () => {
    const { app, db } = makeApp();
    const a = await daftar(app);
    const userA = userByWa(db, a.wa);

    const klik = await get(app, `/r/${userA.referral_code}`);
    expect(klik.status).toBe(302);
    expect(klik.headers.get("location")).toBe("/");
    const setCookie = klik.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`gezy_ref=${userA.referral_code}`);
    expect(setCookie).toContain(`Max-Age=${30 * 24 * 60 * 60}`);
    expect(referralStats(db, getUserById(db, userA.id)!).clicks).toBe(1);
    // Nama/nomor perekrut tidak tampil di landing tujuan.
    const landing = await (await get(app, "/")).text();
    expect(landing).not.toContain(userA.referral_code);

    // Form daftar terisi kode dari cookie.
    const refCookie = cookieOf(klik, "gezy_ref");
    const formHtml = await (await get(app, "/daftar", refCookie)).text();
    expect(formHtml).toContain(`value="${userA.referral_code}"`);

    const b = await daftar(app, {}, refCookie);
    expect(b.res.status).toBe(302);
    expect(userByWa(db, b.wa).referred_by).toBe(userA.id);

    const invalid = await daftar(app, { referral_code: "GA-XXXXXX" });
    expect(invalid.res.status).toBe(400);
    expect(await invalid.res.text()).toContain("Kode referral tidak ditemukan");
    expect(db.query("SELECT COUNT(*) AS n FROM users WHERE wa_normalized = ?").get("62" + invalid.wa.slice(1))).toEqual({ n: 0 });

    // Kode tidak valid format juga ditolak.
    const invalid2 = await daftar(app, { referral_code: "bukan-kode" });
    expect(invalid2.res.status).toBe(400);
  });
});

describe("Fase 4 — poin reward", () => {
  test("poin hanya sesudah lunas, 10% harga final sesudah kupon, idempoten, batal dan masuk lagi", async () => {
    const { app, db } = makeApp();
    const admin = await loginAdmin(app);
    await postForm(
      app,
      "/admin/kupon",
      { csrf: admin.csrf, code: "HEMAT10", kind: "percent", value: "10", quota: "0", program_slug: "", expires_at: "" },
      admin.cookie,
    );
    const a = await daftar(app);
    const userA = userByWa(db, a.wa);
    const b = await daftar(app, {
      program: "penawaran-2-vibe-coding-bonus-aplikasi-gezy",
      referral_code: userA.referral_code,
      coupon: "HEMAT10",
    });
    const userB = userByWa(db, b.wa);
    const enrollmentB = enrollmentTerbaru(db, userB.id);
    expect(enrollmentB.final_price).toBe(359100); // 399.000 - 10%
    expect(pointBalance(db, userA.id)).toBe(0); // belum lunas, belum ada poin

    await tandaiLunas(app, admin, enrollmentB.id);
    expect(pointBalance(db, userA.id)).toBe(35910); // 10% dari 449.100

    // Tandai lunas berulang tidak dobel.
    await tandaiLunas(app, admin, enrollmentB.id);
    expect(pointBalance(db, userA.id)).toBe(35910);
    expect(
      (db.query("SELECT COUNT(*) AS n FROM referral_rewards WHERE status = 'active'").get() as { n: number }).n,
    ).toBe(1);

    // Ditandai belum lunas lagi: poin ditarik dan tercatat.
    await tandaiLunas(app, admin, enrollmentB.id, false);
    expect(pointBalance(db, userA.id)).toBe(0);
    const stats = referralStats(db, getUserById(db, userA.id)!);
    expect(stats.history.some((tx) => tx.kind === "cancel" && tx.amount === -35910)).toBe(true);

    // Lunas lagi: poin masuk lagi sekali.
    await tandaiLunas(app, admin, enrollmentB.id);
    expect(pointBalance(db, userA.id)).toBe(35910);
  });

  test("kode sendiri ditolak; tambah program tidak mengubah perekrut; reward program berikutnya", async () => {
    const { app, db } = makeApp();
    const admin = await loginAdmin(app);
    const a = await daftar(app);
    const userA = userByWa(db, a.wa);
    const b = await daftar(app, { referral_code: userA.referral_code });
    const userB = userByWa(db, b.wa);
    const csrfB = await csrfDari(app, "/dashboard", b.cookie);

    const self = await postForm(
      app,
      "/daftar",
      { csrf: csrfB, program: "penawaran-2-vibe-coding-bonus-aplikasi-gezy", referral_code: userB.referral_code },
      b.cookie,
    );
    expect(self.status).toBe(400);
    expect(await self.text()).toContain("kode referral sendiri");

    const tambah = await postForm(
      app,
      "/daftar",
      { csrf: csrfB, program: "penawaran-2-vibe-coding-bonus-aplikasi-gezy", referral_code: userA.referral_code },
      b.cookie,
    );
    expect(tambah.status).toBe(302);
    expect(userByWa(db, b.wa).referred_by).toBe(userA.id);

    const enrollmentBaru = enrollmentTerbaru(db, userB.id);
    await tandaiLunas(app, admin, enrollmentBaru.id);
    expect(pointBalance(db, userA.id)).toBe(39900); // 10% Penawaran 2
  });
});

describe("Fase 4 — penukaran poin", () => {
  test("minimal, maksimal 50%, saldo kurang, mentoring, snapshot, refund hapus enrollment", async () => {
    const { app, db } = makeApp();
    const { draft } = getContent(db);
    draft.programs.push(
      { ...draft.programs[0]!, slug: "program-uji", name: "Program Uji", order: 98, highlight: false },
      { ...draft.programs[0]!, slug: "mentoring-proyek", kind: "mentoring", name: "Mentoring Proyek / In-house",
        price: null, compareAtPrice: null, order: 99, highlight: false, bonusEligible: false },
    );
    saveDraft(db, draft);
    publishDraft(db);
    const admin = await loginAdmin(app);
    const a = await daftar(app);
    const userA = userByWa(db, a.wa);
    const b = await daftar(app, { program: "penawaran-2-vibe-coding-bonus-aplikasi-gezy", referral_code: userA.referral_code });
    await tandaiLunas(app, admin, enrollmentTerbaru(db, userByWa(db, b.wa).id).id);
    expect(pointBalance(db, userA.id)).toBe(39900);

    const csrfA = await csrfDari(app, "/dashboard", a.cookie);
    const coba = (fields: Record<string, string>) =>
      postForm(app, "/daftar", { csrf: csrfA, program: "penawaran-2-vibe-coding-bonus-aplikasi-gezy", ...fields }, a.cookie);

    const diBawahMin = await coba({ points: "10000" });
    expect(diBawahMin.status).toBe(400);
    expect(await diBawahMin.text()).toContain("minimal penukaran");

    const diAtasMaks = await coba({ points: "39900" }); // maks 50% dari 399.000 = 199.500, saldo cukup sebenarnya
    // 39.900 <= 199.500 jadi sah; pakai skenario maks lewat saldo tambahan admin di bawah.
    expect(diAtasMaks.status).toBe(302);
    const enrollmentA = enrollmentTerbaru(db, userA.id);
    expect(enrollmentA.points_used).toBe(39900);
    expect(enrollmentA.final_price).toBe(399000 - 39900);
    expect(pointBalance(db, userA.id)).toBe(0);

    // Saldo habis: memakai poin lagi ditolak.
    const csrfA2 = await csrfDari(app, "/dashboard", a.cookie);
    const saldoKurang = await postForm(
      app,
      "/daftar",
      { csrf: csrfA2, program: "program-uji", points: "25000" },
      a.cookie,
    );
    expect(saldoKurang.status).toBe(400);
    expect(await saldoKurang.text()).toContain("minimal penukaran");

    // Admin tambah poin, lalu uji maksimal 50% dan mentoring.
    const sesuaikan = await postForm(
      app,
      "/admin/referral/sesuaikan",
      { csrf: admin.csrf, user_id: String(userA.id), amount: "300000", note: "Bonus tes fiktif" },
      admin.cookie,
    );
    expect(sesuaikan.status).toBe(302);
    expect(pointBalance(db, userA.id)).toBe(300000);

    const csrfA3 = await csrfDari(app, "/dashboard", a.cookie);
    const terlaluBanyak = await postForm(
      app,
      "/daftar",
      { csrf: csrfA3, program: "program-uji", points: "250000" },
      a.cookie,
    );
    expect(terlaluBanyak.status).toBe(400);
    expect(await terlaluBanyak.text()).toContain("maksimal 50%");

    const mentoring = await postForm(
      app,
      "/daftar",
      { csrf: csrfA3, program: "mentoring-proyek", points: "25000" },
      a.cookie,
    );
    expect(mentoring.status).toBe(400);
    expect(await mentoring.text()).toContain("program konsultasi");

    // Hapus enrollment belum lunas yang memakai poin: poin kembali.
    const hapus = await postForm(
      app,
      "/admin/peserta/hapus-enrollment",
      { csrf: admin.csrf, enrollment_id: String(enrollmentA.id), confirm: "1" },
      admin.cookie,
    );
    expect(hapus.status).toBe(302);
    expect(pointBalance(db, userA.id)).toBe(300000 + 39900);
    expect(getUserById(db, userA.id)).not.toBeNull();
  });
});

describe("Fase 4 — admin referral dan teks promosi", () => {
  test("teks promosi diedit admin lewat draft lalu terbit; placeholder wajib; pengaturan persen", async () => {
    const { app, db } = makeApp();
    const admin = await loginAdmin(app);
    const a = await daftar(app, { nama: "Pengajak Fiktif" });
    const userA = userByWa(db, a.wa);

    const tanpaTautan = await postForm(
      app,
      "/admin/simpan",
      { csrf: admin.csrf, referral_percent: "10", referral_min_redeem: "25000", referral_max_discount: "50", referral_promo_text: "Teks tanpa placeholder tautan" },
      admin.cookie,
    );
    expect(tanpaTautan.status).toBe(400);
    expect(await tanpaTautan.text()).toContain("{tautan}");

    const simpan = await postForm(
      app,
      "/admin/simpan",
      {
        csrf: admin.csrf,
        referral_percent: "20",
        referral_min_redeem: "10000",
        referral_max_discount: "40",
        referral_promo_text: "Halo rekan, {nama} mengajak Anda ikut Gezy Academy. Daftar di {tautan} ya!",
      },
      admin.cookie,
    );
    expect(simpan.status).toBe(302);

    // Draft belum terbit: halaman peserta masih teks lama, persen lama.
    let html = await (await get(app, "/ajak-teman", a.cookie)).text();
    expect(html).toContain("Halo, saya Pengajak Fiktif.");
    expect(getContent(db).published.referral.percent).toBe(10);
    expect(getContent(db).draft.referral.percent).toBe(20);
    // Editor admin menampilkan contoh draft.
    const adminHtml = await (await get(app, "/admin", admin.cookie)).text();
    expect(adminHtml).toContain("Teks promosi siap salin");
    expect(adminHtml).toContain("Nama Peserta mengajak Anda");

    const terbit = await postForm(app, "/admin/terbitkan", { csrf: admin.csrf }, admin.cookie);
    expect(terbit.status).toBe(302);
    html = await (await get(app, "/ajak-teman", a.cookie)).text();
    expect(html).toContain("Halo rekan, Pengajak Fiktif mengajak Anda");
    expect(html).toContain(`http://localhost/r/${userA.referral_code}`);
    expect(html).not.toContain("{nama}");

    // Persen baru berlaku untuk reward berikutnya: Penawaran 1 199.000 -> 20% = 39.800.
    const b = await daftar(app, { referral_code: userA.referral_code });
    await tandaiLunas(app, admin, enrollmentTerbaru(db, userByWa(db, b.wa).id).id);
    expect(pointBalance(db, userA.id)).toBe(39800);
  });

  test("laporan admin, batalkan reward, penyesuaian poin tercatat", async () => {
    const { app, db } = makeApp();
    const admin = await loginAdmin(app);
    const a = await daftar(app, { nama: "Pengajak Fiktif" });
    const userA = userByWa(db, a.wa);
    await get(app, `/r/${userA.referral_code}`);
    const b = await daftar(app, { referral_code: userA.referral_code });
    await tandaiLunas(app, admin, enrollmentTerbaru(db, userByWa(db, b.wa).id).id);
    expect(pointBalance(db, userA.id)).toBe(19900);

    const laporan = await (await get(app, "/admin/referral", admin.cookie)).text();
    expect(laporan).toContain("Perekrut Teratas");
    expect(laporan).toContain("Pengajak Fiktif");
    expect(laporan).toContain("Reward Terbaru");
    expect(laporan).toContain("Rp19.900");

    const reward = db.query("SELECT * FROM referral_rewards WHERE status = 'active'").get() as { id: number };
    const batal = await postForm(
      app,
      "/admin/referral/batalkan",
      { csrf: admin.csrf, reward_id: String(reward.id), note: "Terindikasi akun palsu (tes)" },
      admin.cookie,
    );
    expect(batal.status).toBe(302);
    expect(pointBalance(db, userA.id)).toBe(0);

    const sesuaikan = await postForm(
      app,
      "/admin/referral/sesuaikan",
      { csrf: admin.csrf, user_id: String(userA.id), amount: "10000", note: "Bonus promosi (tes)" },
      admin.cookie,
    );
    expect(sesuaikan.status).toBe(302);
    expect(pointBalance(db, userA.id)).toBe(10000);
    const riwayat = referralStats(db, getUserById(db, userA.id)!).history;
    expect(riwayat.some((tx) => tx.kind === "adjust" && tx.amount === 10000)).toBe(true);
    expect(riwayat.some((tx) => tx.kind === "cancel")).toBe(true);

    // Penyesuaian membuat saldo negatif ditolak; tanpa CSRF ditolak.
    const negatif = await postForm(
      app,
      "/admin/referral/sesuaikan",
      { csrf: admin.csrf, user_id: String(userA.id), amount: "-999999", note: "Tes" },
      admin.cookie,
    );
    expect(negatif.headers.get("location")).toContain("gagal=");
    const tanpaCsrf = await postForm(app, "/admin/referral/sesuaikan", {
      user_id: String(userA.id),
      amount: "1000",
      note: "Tes",
    }, admin.cookie);
    expect(tanpaCsrf.status).toBe(403);
  });

  test("migrasi database lama: peserta lama di-backfill kode referral unik", () => {
    const dir = mkdtempSync(join(tmpdir(), "gezy-academy-db-"));
    const path = join(dir, "lama.db");
    const db1 = openDb(path);
    const insert = db1.query(
      "INSERT INTO users (nama, wa_normalized, password_hash, status, created_at) VALUES (?, ?, 'x', 'active', ?)",
    );
    insert.run("Peserta Lama Satu", "628120000001", new Date().toISOString());
    insert.run("Peserta Lama Dua", "628120000002", new Date().toISOString());
    db1.close();

    const db2 = openDb(path);
    const rows = db2.query("SELECT referral_code FROM users ORDER BY id").all() as {
      referral_code: string;
    }[];
    expect(rows).toHaveLength(2);
    expect(rows[0]!.referral_code).toMatch(/^GA-[A-HJ-NP-Z2-9]{6}$/);
    expect(rows[1]!.referral_code).toMatch(/^GA-[A-HJ-NP-Z2-9]{6}$/);
    expect(rows[0]!.referral_code).not.toBe(rows[1]!.referral_code);
    // Konten lama tanpa referral mendapat pengaturan bawaan.
    expect(getContent(db2).published.referral.percent).toBe(10);
    expect(getContent(db2).published.referral.promoText).toContain("{tautan}");
    db2.close();
  });
});
