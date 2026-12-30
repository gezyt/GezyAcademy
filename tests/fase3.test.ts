import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../src/app";
import { getContent, openDb, publishDraft, saveDraft } from "../src/db";
import { adminSummary, validateProofFile } from "../src/fase3";

const ADMIN_PASSWORD = "kata-sandi-tes-saja";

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

function cookieOf(res: Response, name: string): string {
  const part = (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  expect(part).toContain(`${name}=`);
  return part;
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
async function daftar(
  app: App,
  overrides: Record<string, string> = {},
): Promise<{ res: Response; cookie: string; wa: string }> {
  waCounter += 1;
  const wa = overrides.wa ?? `08120000${String(1000 + waCounter)}`;
  const res = await postForm(app, "/daftar", {
    nama: "Peserta Contoh Fiktif",
    program: "penawaran-1-vibe-coding-aplikasi-web",
    password: "password-contoh-123",
    password_confirm: "password-contoh-123",
    ...overrides,
    wa,
  });
  const cookie = res.status === 302 ? cookieOf(res, "gezy_user_session") : "";
  return { res, cookie, wa };
}

async function csrfDashboard(app: App, cookie: string): Promise<string> {
  const html = await (await get(app, "/dashboard", cookie)).text();
  const csrf = html.match(/name="csrf" value="([^"]+)"/)?.[1] ?? "";
  expect(csrf.length).toBeGreaterThan(10);
  return csrf;
}

function pngBytes(extra = 64): Uint8Array {
  const bytes = new Uint8Array(8 + extra);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return bytes;
}

async function uploadProof(
  app: App,
  cookie: string,
  csrf: string,
  enrollmentId: number,
  file: File,
) {
  const form = new FormData();
  form.set("csrf", csrf);
  form.set("enrollment_id", String(enrollmentId));
  form.set("proof", file);
  return app.handle(
    new Request("http://localhost/dashboard/bukti", {
      method: "POST",
      headers: { cookie },
      body: form,
    }),
  );
}

function enrollmentOf(db: ReturnType<typeof openDb>, slug?: string) {
  return (slug
    ? db.query("SELECT * FROM enrollments WHERE program_slug = ? ORDER BY id DESC").get(slug)
    : db.query("SELECT * FROM enrollments ORDER BY id DESC").get()) as {
    id: number;
    user_id: number;
    payment_status: string;
    final_price: number | null;
    original_price: number | null;
    coupon_code: string | null;
    discount_amount: number;
    last_reminded_at: string | null;
  };
}

async function buatKupon(
  app: App,
  admin: { cookie: string; csrf: string },
  fields: Record<string, string>,
) {
  return postForm(
    app,
    "/admin/kupon",
    { csrf: admin.csrf, kind: "percent", value: "10", quota: "0", program_slug: "", expires_at: "", ...fields },
    admin.cookie,
  );
}

describe("Fase 3 — bukti pembayaran", () => {
  test("upload valid menunggu pemeriksaan, admin setujui menjadi lunas", async () => {
    const { app, db } = makeApp();
    const { cookie } = await daftar(app);
    const csrf = await csrfDashboard(app, cookie);
    const enrollment = enrollmentOf(db);

    const res = await uploadProof(
      app, cookie, csrf, enrollment.id,
      new File([pngBytes()], "bukti-transfer.png", { type: "image/png" }),
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toContain("bukti-terkirim");

    const dash = await (await get(app, "/dashboard", cookie)).text();
    expect(dash).toContain("Bukti menunggu pemeriksaan");
    expect(dash).toContain("Pengingat pembayaran");

    const proof = db.query("SELECT * FROM payment_proofs").get() as { id: number; status: string; stored_name: string };
    expect(proof.status).toBe("pending");
    expect(proof.stored_name).not.toContain("bukti-transfer");

    // Upload kedua saat masih menunggu ditolak.
    const lagi = await uploadProof(
      app, cookie, csrf, enrollment.id,
      new File([pngBytes()], "lagi.png", { type: "image/png" }),
    );
    expect(decodeURIComponent(lagi.headers.get("location") ?? "")).toContain("masih menunggu pemeriksaan");

    const admin = await loginAdmin(app);
    const pesertaPage = await (await get(app, "/admin/peserta", admin.cookie)).text();
    expect(pesertaPage).toContain("Bukti menunggu pemeriksaan");
    expect(pesertaPage).toContain("Setujui Bukti");

    const approve = await postForm(
      app, "/admin/peserta/bukti",
      { csrf: admin.csrf, proof_id: String(proof.id), action: "approve", note: "" },
      admin.cookie,
    );
    expect(approve.status).toBe(302);
    expect(enrollmentOf(db).payment_status).toBe("paid");
    const dash2 = await (await get(app, "/dashboard", cookie)).text();
    expect(dash2).toContain("Lunas");
    expect(dash2).not.toContain("Pengingat pembayaran:");
  });

  test("bukti hanya bisa diakses pemilik dan admin, header aman", async () => {
    const { app, db } = makeApp();
    const pemilik = await daftar(app);
    const csrf = await csrfDashboard(app, pemilik.cookie);
    await uploadProof(
      app, pemilik.cookie, csrf, enrollmentOf(db).id,
      new File([pngBytes()], "bukti.png", { type: "image/png" }),
    );
    const proof = db.query("SELECT id FROM payment_proofs").get() as { id: number };

    expect((await get(app, `/bukti/${proof.id}`)).status).toBe(403);
    const orangLain = await daftar(app, { nama: "Peserta Lain Fiktif" });
    expect((await get(app, `/bukti/${proof.id}`, orangLain.cookie)).status).toBe(403);

    const milikSendiri = await get(app, `/bukti/${proof.id}`, pemilik.cookie);
    expect(milikSendiri.status).toBe(200);
    expect(milikSendiri.headers.get("content-type")).toBe("image/png");
    expect(milikSendiri.headers.get("x-content-type-options")).toBe("nosniff");
    expect(milikSendiri.headers.get("cache-control")).toContain("no-store");

    const admin = await loginAdmin(app);
    expect((await get(app, `/bukti/${proof.id}`, admin.cookie)).status).toBe(200);
  });

  test("upload tidak valid: magic bytes, ekstensi, MIME, terlalu besar", async () => {
    const { app, db } = makeApp();
    const { cookie } = await daftar(app);
    const csrf = await csrfDashboard(app, cookie);
    const id = enrollmentOf(db).id;

    const palsu = await uploadProof(
      app, cookie, csrf, id,
      new File([new TextEncoder().encode("ini bukan gambar")], "bukti.png", { type: "image/png" }),
    );
    expect(decodeURIComponent(palsu.headers.get("location") ?? "")).toContain("tidak sesuai formatnya");

    const extSalah = await uploadProof(
      app, cookie, csrf, id,
      new File([pngBytes()], "bukti.exe", { type: "image/png" }),
    );
    expect(decodeURIComponent(extSalah.headers.get("location") ?? "")).toContain("JPG, PNG, WebP, atau PDF");

    // MIME deklarasi yang tidak cocok ditolak (diuji langsung: multipart Bun
    // menormalkan MIME dari ekstensi, magic bytes tetap penjaga utamanya).
    const mimeSalah = validateProofFile("bukti.png", "application/pdf", pngBytes());
    expect("error" in mimeSalah && mimeSalah.error).toContain("tidak sesuai formatnya");

    const besar = new Uint8Array(5 * 1024 * 1024 + 1);
    besar.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const terlaluBesar = await uploadProof(
      app, cookie, csrf, id,
      new File([besar], "bukti.png", { type: "image/png" }),
    );
    expect(decodeURIComponent(terlaluBesar.headers.get("location") ?? "")).toContain("maksimal 5 MB");

    expect(db.query("SELECT COUNT(*) AS n FROM payment_proofs").get()).toEqual({ n: 0 });
  });

  test("PDF sah diterima; bukti ditolak dengan catatan lalu bisa upload ulang", async () => {
    const { app, db } = makeApp();
    const { cookie } = await daftar(app);
    const csrf = await csrfDashboard(app, cookie);
    const id = enrollmentOf(db).id;
    const pdf = new TextEncoder().encode("%PDF-1.4 isi contoh fiktif");
    const res = await uploadProof(app, cookie, csrf, id, new File([pdf], "bukti.pdf", { type: "application/pdf" }));
    expect(res.headers.get("location")).toContain("bukti-terkirim");

    const admin = await loginAdmin(app);
    const proof = db.query("SELECT id FROM payment_proofs ORDER BY id DESC").get() as { id: number };

    // Tolak tanpa catatan gagal.
    const tanpaCatatan = await postForm(
      app, "/admin/peserta/bukti",
      { csrf: admin.csrf, proof_id: String(proof.id), action: "reject", note: "" },
      admin.cookie,
    );
    expect(tanpaCatatan.headers.get("location")).toContain("gagal=catatan-bukti");

    const tolak = await postForm(
      app, "/admin/peserta/bukti",
      { csrf: admin.csrf, proof_id: String(proof.id), action: "reject", note: "Nominal belum sesuai, unggah ulang ya." },
      admin.cookie,
    );
    expect(tolak.status).toBe(302);
    const dash = await (await get(app, "/dashboard", cookie)).text();
    expect(dash).toContain("Bukti ditolak");
    expect(dash).toContain("Nominal belum sesuai");

    const ulang = await uploadProof(
      app, cookie, csrf, id,
      new File([pngBytes()], "bukti-baru.png", { type: "image/png" }),
    );
    expect(ulang.headers.get("location")).toContain("bukti-terkirim");
    expect(db.query("SELECT COUNT(*) AS n FROM payment_proofs").get()).toEqual({ n: 2 });
  });
});

describe("Fase 3 — klaim bonus", () => {
  test("hanya program eligible dan lunas; satu klaim; ganti sebelum diproses; terkunci sesudahnya", async () => {
    const { app, db } = makeApp();
    // Penawaran 1 lunas tetap tidak eligible.
    const l1 = await daftar(app);
    const admin = await loginAdmin(app);
    await postForm(app, "/admin/peserta/lunas",
      { csrf: admin.csrf, enrollment_id: String(enrollmentOf(db).id), paid: "1" }, admin.cookie);
    const csrfL1 = await csrfDashboard(app, l1.cookie);
    const klaimL1 = await postForm(app, "/dashboard/klaim-bonus",
      { csrf: csrfL1, enrollment_id: String(enrollmentOf(db).id), bonus_id: "gezycbt" }, l1.cookie);
    expect(decodeURIComponent(klaimL1.headers.get("location") ?? "")).toContain("tidak termasuk bonus");

    // Penawaran 2 belum lunas tidak bisa klaim.
    const l3 = await daftar(app, { program: "penawaran-2-vibe-coding-bonus-aplikasi-gezy", nama: "Peserta Penawaran Dua" });
    const enrollmentL3 = enrollmentOf(db, "penawaran-2-vibe-coding-bonus-aplikasi-gezy");
    const csrfL3 = await csrfDashboard(app, l3.cookie);
    const belumLunas = await postForm(app, "/dashboard/klaim-bonus",
      { csrf: csrfL3, enrollment_id: String(enrollmentL3.id), bonus_id: "gezycbt" }, l3.cookie);
    expect(decodeURIComponent(belumLunas.headers.get("location") ?? "")).toContain("setelah pembayaran lunas");

    await postForm(app, "/admin/peserta/lunas",
      { csrf: admin.csrf, enrollment_id: String(enrollmentL3.id), paid: "1" }, admin.cookie);
    const klaim = await postForm(app, "/dashboard/klaim-bonus",
      { csrf: csrfL3, enrollment_id: String(enrollmentL3.id), bonus_id: "gezycbt" }, l3.cookie);
    expect(klaim.headers.get("location")).toContain("klaim-bonus");

    // Ganti pilihan sebelum diproses: tetap satu baris klaim.
    await postForm(app, "/dashboard/klaim-bonus",
      { csrf: csrfL3, enrollment_id: String(enrollmentL3.id), bonus_id: "gezylms" }, l3.cookie);
    const claims = db.query("SELECT * FROM bonus_claims").all() as { id: number; bonus_name: string; status: string }[];
    expect(claims.length).toBe(1);
    expect(claims[0]!.bonus_name).toBe("GezyLMS");

    // Admin memproses, pilihan terkunci.
    const adminPage = await (await get(app, "/admin/klaim-bonus", admin.cookie)).text();
    expect(adminPage).toContain("GezyLMS");
    expect(adminPage).toContain("Peserta Penawaran Dua");
    await postForm(app, "/admin/klaim-bonus/status",
      { csrf: admin.csrf, claim_id: String(claims[0]!.id), status: "diproses", note: "Source sedang disiapkan." },
      admin.cookie);
    const gantiTerkunci = await postForm(app, "/dashboard/klaim-bonus",
      { csrf: csrfL3, enrollment_id: String(enrollmentL3.id), bonus_id: "gezycbt" }, l3.cookie);
    expect(decodeURIComponent(gantiTerkunci.headers.get("location") ?? "")).toContain("terkunci");

    await postForm(app, "/admin/klaim-bonus/status",
      { csrf: admin.csrf, claim_id: String(claims[0]!.id), status: "selesai", note: "Sudah diserahkan via WA admin." },
      admin.cookie);
    const dash = await (await get(app, "/dashboard", l3.cookie)).text();
    expect(dash).toContain("Selesai diserahkan");
    expect(dash).toContain("Sudah diserahkan via WA admin.");
  });

  test("bonusEligible bisa diubah admin; konten lama ternormalisasi", async () => {
    const { app, db } = makeApp();
    const { published } = getContent(db);
    expect(published.programs.find((p) => p.slug === "penawaran-2-vibe-coding-bonus-aplikasi-gezy")!.bonusEligible).toBe(true);
    expect(published.programs.find((p) => p.slug === "penawaran-1-vibe-coding-aplikasi-web")!.bonusEligible).toBe(false);

    // Simulasikan konten lama tanpa kolom bonusEligible.
    const { draft } = getContent(db);
    for (const p of draft.programs) delete (p as Partial<typeof p>).bonusEligible;
    saveDraft(db, draft);
    publishDraft(db);
    const sesudah = getContent(db).published;
    expect(sesudah.programs.find((p) => p.slug === "penawaran-2-vibe-coding-bonus-aplikasi-gezy")!.bonusEligible).toBe(true);

    // Admin mematikan bonus Penawaran 2 lewat editor (indeks program urutan tampil: Penawaran 2 = 1).
    const admin = await loginAdmin(app);
    const adminPage = await (await get(app, "/admin", admin.cookie)).text();
    expect(adminPage).toContain("berhak klaim 1 aplikasi bonus");
    await postForm(app, "/admin/simpan",
      { csrf: admin.csrf, prog_1_slug: "penawaran-2-vibe-coding-bonus-aplikasi-gezy" }, admin.cookie);
    await postForm(app, "/admin/terbitkan", { csrf: admin.csrf }, admin.cookie);
    expect(
      getContent(db).published.programs.find((p) => p.slug === "penawaran-2-vibe-coding-bonus-aplikasi-gezy")!.bonusEligible,
    ).toBe(false);
  });
});

describe("Fase 3 — sertifikat dan ringkasan", () => {
  test("sertifikat hanya untuk lunas; verifikasi publik tanpa WA; cabut dan terbitkan ulang", async () => {
    const { app, db } = makeApp();
    const peserta = await daftar(app, { nama: "Siti Contoh Fiktif" });
    const admin = await loginAdmin(app);
    const enrollment = enrollmentOf(db);

    const belumLunas = await postForm(app, "/admin/peserta/sertifikat",
      { csrf: admin.csrf, enrollment_id: String(enrollment.id), action: "issue" }, admin.cookie);
    expect(belumLunas.headers.get("location")).toContain("sertifikat-belum-lunas");
    expect(db.query("SELECT COUNT(*) AS n FROM certificates").get()).toEqual({ n: 0 });

    await postForm(app, "/admin/peserta/lunas",
      { csrf: admin.csrf, enrollment_id: String(enrollment.id), paid: "1" }, admin.cookie);
    await postForm(app, "/admin/peserta/sertifikat",
      { csrf: admin.csrf, enrollment_id: String(enrollment.id), action: "issue" }, admin.cookie);

    const cert = db.query("SELECT * FROM certificates").get() as {
      number: string; verify_code: string; revoked_at: string | null;
    };
    expect(cert.number).toMatch(/^GA-\d{4}-\d{4}$/);
    expect(cert.verify_code.length).toBeGreaterThan(16);

    const publik = await get(app, `/sertifikat/${cert.verify_code}`);
    expect(publik.status).toBe(200);
    const html = await publik.text();
    expect(html).toContain("Siti Contoh Fiktif");
    expect(html).toContain("Penawaran 1");
    expect(html).toContain(cert.number);
    expect(html).toContain("terverifikasi asli");
    expect(html).toContain("Cetak / Simpan PDF");
    expect(html).not.toContain(peserta.wa);
    expect(html).not.toContain("62812");

    const dash = await (await get(app, "/dashboard", peserta.cookie)).text();
    expect(dash).toContain("Lihat / Cetak Sertifikat");
    expect(dash).toContain(cert.number);

    expect((await get(app, "/sertifikat/kode-ngawur")).status).toBe(404);

    // Cabut: halaman publik menunjukkan dicabut.
    await postForm(app, "/admin/peserta/sertifikat",
      { csrf: admin.csrf, enrollment_id: String(enrollment.id), action: "revoke" }, admin.cookie);
    const dicabut = await (await get(app, `/sertifikat/${cert.verify_code}`)).text();
    expect(dicabut).toContain("sudah dicabut");

    // Terbitkan ulang: nomor dan kode baru, yang lama tetap dicabut.
    await postForm(app, "/admin/peserta/sertifikat",
      { csrf: admin.csrf, enrollment_id: String(enrollment.id), action: "issue" }, admin.cookie);
    const certs = db.query("SELECT * FROM certificates ORDER BY id").all() as typeof cert[];
    expect(certs.length).toBe(2);
    expect(certs[1]!.verify_code).not.toBe(certs[0]!.verify_code);
    expect(certs[1]!.revoked_at).toBeNull();
  });

  test("ringkasan admin angkanya benar dari DB", async () => {
    const { app, db } = makeApp();
    const admin = await loginAdmin(app);
    await buatKupon(app, admin, { code: "HEMAT10", kind: "percent", value: "10" });

    const a = await daftar(app, { coupon: "HEMAT10" }); // Penawaran 1 199.000 -> 179.100
    const b = await daftar(app, { program: "penawaran-2-vibe-coding-bonus-aplikasi-gezy", nama: "Peserta B" });
    const c = await daftar(app, { nama: "Peserta C" });

    const enrollmentA = db.query("SELECT id FROM enrollments WHERE coupon_code = 'HEMAT10'").get() as { id: number };
    const enrollmentB = enrollmentOf(db, "penawaran-2-vibe-coding-bonus-aplikasi-gezy");
    await postForm(app, "/admin/peserta/lunas",
      { csrf: admin.csrf, enrollment_id: String(enrollmentA.id), paid: "1" }, admin.cookie);
    await postForm(app, "/admin/peserta/lunas",
      { csrf: admin.csrf, enrollment_id: String(enrollmentB.id), paid: "1" }, admin.cookie);

    // Klaim bonus B berjalan + bukti pending dari C.
    const csrfB = await csrfDashboard(app, b.cookie);
    await postForm(app, "/dashboard/klaim-bonus",
      { csrf: csrfB, enrollment_id: String(enrollmentB.id), bonus_id: "gezycbt" }, b.cookie);
    const cLogin = await postForm(app, "/masuk", { wa: c.wa, password: "password-contoh-123" });
    const cookieC = cookieOf(cLogin, "gezy_user_session");
    const csrfC = await csrfDashboard(app, cookieC);
    await uploadProof(app, cookieC, csrfC, (db.query("SELECT e.id FROM enrollments e JOIN users u ON u.id = e.user_id WHERE u.nama = 'Peserta C'").get() as { id: number }).id,
      new File([pngBytes()], "bukti.png", { type: "image/png" }));
    void a;

    const summary = adminSummary(db);
    expect(summary.totalPeserta).toBe(3);
    expect(summary.totalEnrollment).toBe(3);
    expect(summary.lunas).toBe(2);
    expect(summary.belumBayar).toBe(1);
    expect(summary.menungguPemeriksaan).toBe(1);
    expect(summary.klaimBerjalan).toBe(1);
    expect(summary.totalPendapatan).toBe(179100 + 399000);
    expect(summary.perProgram.find((r) => r.program_slug === "penawaran-1-vibe-coding-aplikasi-web")!.pendapatan).toBe(179100);

    const page = await (await get(app, "/admin/ringkasan", admin.cookie)).text();
    expect(page).toContain("Total pendapatan (lunas)");
    expect(page).toContain("Rp578.100");
    expect(page).toContain("Pengingat Peserta Belum Bayar");
    expect(page).toContain("Peserta C");
  });
});

describe("Fase 3 — kupon promo", () => {
  test("kupon persen dan nominal mengurangi harga final snapshot", async () => {
    const { app, db } = makeApp();
    const admin = await loginAdmin(app);
    expect((await buatKupon(app, admin, { code: "hemat10", kind: "percent", value: "10" })).status).toBe(302);
    expect((await buatKupon(app, admin, { code: "POTONG25", kind: "nominal", value: "25000" })).status).toBe(302);

    const a = await daftar(app, { coupon: "hemat10" });
    expect(a.res.status).toBe(302);
    let enrollment = enrollmentOf(db);
    expect(enrollment.original_price).toBe(199000);
    expect(enrollment.discount_amount).toBe(19900);
    expect(enrollment.final_price).toBe(179100);
    expect(enrollment.coupon_code).toBe("HEMAT10");
    const dash = await (await get(app, "/dashboard", a.cookie)).text();
    expect(dash).toContain("Rp179.100");
    expect(dash).toContain("Kupon HEMAT10");

    const b = await daftar(app, { coupon: "POTONG25", program: "penawaran-2-vibe-coding-bonus-aplikasi-gezy" });
    expect(b.res.status).toBe(302);
    enrollment = enrollmentOf(db, "penawaran-2-vibe-coding-bonus-aplikasi-gezy");
    expect(enrollment.discount_amount).toBe(25000);
    expect(enrollment.final_price).toBe(374000);

    // Potongan tidak membuat harga negatif.
    await buatKupon(app, admin, { code: "GRATIS", kind: "nominal", value: "999999" });
    const c = await daftar(app, { coupon: "GRATIS" });
    expect(c.res.status).toBe(302);
    expect(enrollmentOf(db).final_price).toBe(0);

    // CSV menampilkan kupon dan harga final.
    const csv = await (await get(app, "/admin/peserta.csv", admin.cookie)).text();
    expect(csv).toContain("HEMAT10");
    expect(csv).toContain("179100");
  });

  test("kupon tidak valid: scope, kedaluwarsa, kuota, nonaktif, tidak ditemukan, mentoring", async () => {
    const { app, db } = makeApp();
    const { draft } = getContent(db);
    draft.programs.push({
      ...draft.programs[0]!, slug: "mentoring-proyek", kind: "mentoring",
      name: "Mentoring Proyek / In-house", price: null, compareAtPrice: null,
      order: 99, highlight: false, bonusEligible: false,
    });
    saveDraft(db, draft);
    publishDraft(db);
    const admin = await loginAdmin(app);
    await buatKupon(app, admin, { code: "KHUSUSL2", program_slug: "penawaran-2-vibe-coding-bonus-aplikasi-gezy" });
    await buatKupon(app, admin, { code: "LEWAT", expires_at: "2020-01-01" });
    await buatKupon(app, admin, { code: "SATU", quota: "1" });
    await buatKupon(app, admin, { code: "MATI" });
    const mati = db.query("SELECT id FROM coupons WHERE code = 'MATI'").get() as { id: number };
    await postForm(app, "/admin/kupon/status",
      { csrf: admin.csrf, coupon_id: String(mati.id), active: "0" }, admin.cookie);

    const scope = await daftar(app, { coupon: "KHUSUSL2" });
    expect(scope.res.status).toBe(400);
    expect(await scope.res.text()).toContain("tidak berlaku untuk program ini");

    const lewat = await daftar(app, { coupon: "LEWAT" });
    expect(lewat.res.status).toBe(400);
    expect(await lewat.res.text()).toContain("kedaluwarsa");

    const matiRes = await daftar(app, { coupon: "MATI" });
    expect(matiRes.res.status).toBe(400);
    expect(await matiRes.res.text()).toContain("tidak aktif");

    const ngawur = await daftar(app, { coupon: "NGAWUR123" });
    expect(ngawur.res.status).toBe(400);
    expect(await ngawur.res.text()).toContain("tidak ditemukan");

    const mentoring = await daftar(app, { coupon: "SATU", program: "mentoring-proyek" });
    expect(mentoring.res.status).toBe(400);
    expect(await mentoring.res.text()).toContain("tidak berlaku untuk program konsultasi");

    // Tidak ada akun setengah jadi dari pendaftaran kupon gagal di atas.
    expect(db.query("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 0 });

    const pertama = await daftar(app, { coupon: "SATU" });
    expect(pertama.res.status).toBe(302);
    const kedua = await daftar(app, { coupon: "SATU" });
    expect(kedua.res.status).toBe(400);
    expect(await kedua.res.text()).toContain("Kuota kupon SATU sudah habis");
    expect(db.query("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 1 });
  });

  test("admin kupon: kode ganda ditolak, hapus kupon tidak mengubah enrollment lama", async () => {
    const { app, db } = makeApp();
    const admin = await loginAdmin(app);
    await buatKupon(app, admin, { code: "PROMO" });
    const ganda = await buatKupon(app, admin, { code: "promo" });
    expect(decodeURIComponent(ganda.headers.get("location") ?? "")).toContain("sudah ada");

    const peserta = await daftar(app, { coupon: "PROMO" });
    expect(peserta.res.status).toBe(302);
    const kupon = db.query("SELECT id FROM coupons WHERE code = 'PROMO'").get() as { id: number };
    await postForm(app, "/admin/kupon/hapus",
      { csrf: admin.csrf, coupon_id: String(kupon.id) }, admin.cookie);
    expect(enrollmentOf(db).coupon_code).toBe("PROMO");
    expect(enrollmentOf(db).final_price).toBe(179100);

    const page = await (await get(app, "/admin/kupon", admin.cookie)).text();
    expect(page).toContain("Buat Kupon Baru");
    expect((await get(app, "/admin/kupon")).status).toBe(302);
  });
});

describe("Fase 3 — pengingat belum bayar", () => {
  test("tautan WA pengingat benar, tandai diingatkan tercatat, banner dashboard", async () => {
    const { app, db } = makeApp();
    const peserta = await daftar(app, { nama: "Dewi Contoh Fiktif" });
    const dash = await (await get(app, "/dashboard", peserta.cookie)).text();
    expect(dash).toContain("Pengingat pembayaran:");

    const admin = await loginAdmin(app);
    const page = await (await get(app, "/admin/peserta", admin.cookie)).text();
    expect(page).toContain("Kirim Pengingat via WA");
    expect(page).toContain(`https://wa.me/62${peserta.wa.slice(1)}?text=`);
    expect(decodeURIComponent(page)).toContain("Rp199.000");
    expect(page).toContain("Tandai Sudah Diingatkan");

    const enrollment = enrollmentOf(db);
    expect(enrollment.last_reminded_at).toBeNull();
    const res = await postForm(app, "/admin/peserta/ingatkan",
      { csrf: admin.csrf, enrollment_id: String(enrollment.id) }, admin.cookie);
    expect(res.status).toBe(302);
    expect(enrollmentOf(db).last_reminded_at).not.toBeNull();

    const ringkasan = await (await get(app, "/admin/ringkasan", admin.cookie)).text();
    expect(ringkasan).toContain("Dewi Contoh Fiktif");
    expect(ringkasan).not.toContain("Belum pernah");
  });
});

describe("Fase 3 — migrasi database lama", () => {
  test("database Fase 2 dibuka ulang: kolom baru ada, harga lama terisi", () => {
    const dir = mkdtempSync(join(tmpdir(), "gezy-academy-db-"));
    const path = join(dir, "lama.db");
    try {
      const db1 = openDb(path);
      db1.query(
        "INSERT INTO users (nama, wa_normalized, password_hash, status, created_at) VALUES (?, ?, ?, 'active', ?)",
      ).run("Peserta Lama", "6281200000001", "hash", new Date().toISOString());
      db1.query(
        `INSERT INTO enrollments (user_id, program_slug, program_name, price, status, payment_status, created_at)
         VALUES (1, 'penawaran-1-vibe-coding-aplikasi-web', 'Level 1', 75000, 'awaiting_payment', 'unpaid', ?)`,
      ).run(new Date().toISOString());
      // Simulasikan baris lama sebelum kolom Fase 3 terisi.
      db1.exec("UPDATE enrollments SET original_price = NULL, final_price = NULL");
      db1.close();

      const db2 = openDb(path);
      const row = db2.query("SELECT * FROM enrollments").get() as {
        original_price: number; final_price: number; discount_amount: number;
      };
      expect(row.original_price).toBe(75000);
      expect(row.final_price).toBe(75000);
      expect(row.discount_amount).toBe(0);
      for (const table of ["payment_proofs", "bonus_claims", "certificates", "coupons"]) {
        expect(
          db2.query("SELECT name FROM sqlite_master WHERE type='table' AND name = ?").get(table),
        ).toBeTruthy();
      }
      db2.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
