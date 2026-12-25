# Gezy Academy

Aplikasi web penawaran program pelatihan pemanfaatan Muse dan membangun aplikasi, untuk guru dan umum. Belajar online/live lewat Google Meet/Zoom dengan materi dan tugas di LMS.

Versi **0.1.0 — Fase 1**: landing page penawaran + fondasi panel admin untuk mengubah isi penawaran. Akun peserta, verifikasi WhatsApp, dan pembayaran menyusul pada Fase 2–3.

## Teknologi

- [Bun](https://bun.sh) 1.4.4
- [Elysia](https://elysiajs.com)
- `bun:sqlite` (database berkas SQLite)
- HTML dirender di server, CSS/JS sendiri tanpa CDN

## Menjalankan di Linux Mint (lokal)

Pastikan Bun sudah terpasang, lalu:

```bash
cd gezy-academy
bun install
GEZY_ACADEMY_ADMIN_PASSWORD='kata-sandi-kuat-pilihan-anda' bun run dev
```

Buka <http://localhost:3010> untuk halaman penawaran dan <http://localhost:3010/admin> untuk panel admin.

Catatan:

- Kata sandi admin **wajib** diatur lewat variabel lingkungan `GEZY_ACADEMY_ADMIN_PASSWORD`. Jika kosong, panel admin tertutup demi keamanan. Tidak ada kata sandi bawaan.
- `PORT` bisa diubah, misalnya `PORT=8080 bun run start`.
- Database dibuat otomatis di `data/gezy-academy.db`. Lokasinya bisa diganti lewat `DATABASE_PATH`.
- Untuk menjalankan tanpa mode watch: `bun run start`.
- Tes otomatis: `bun test`.

Lihat `.env.example` untuk daftar variabel lingkungan.

## Cara admin mengubah isi penawaran

1. Masuk ke `/admin` dengan kata sandi admin.
2. Ubah hero, promo, program/level/paket (nama, deskripsi, fitur, harga, jadwal, kuota, status, urutan), katalog bonus, FAQ, dan pengaturan (nomor WhatsApp admin, info pembayaran, pengumuman).
3. Klik **Simpan sebagai Draft**. Halaman publik belum berubah.
4. Klik **Pratinjau Draft** untuk melihat hasilnya seperti pengunjung.
5. Klik **Terbitkan Draft** agar pengunjung melihat versi baru.

Tata letak dan warna tetap dari kode agar tampilan tidak rusak; admin mengubah isi, bukan desain. Setiap kolom ada batas karakternya.

## Struktur

```
gezy-academy/
├── package.json
├── public/
│   ├── styles.css        # seluruh tampilan (responsif HP/tablet/laptop)
│   └── app.js            # partikel lavender di hero (hemat gerak)
├── src/
│   ├── index.ts          # titik masuk server
│   ├── app.ts            # route Elysia, login admin, validasi form
│   ├── content.ts        # model konten + isi awal (seed)
│   ├── db.ts             # bun:sqlite: konten draft/terbit, sesi admin
│   ├── render.ts         # landing page + halaman daftar
│   └── admin-render.ts   # panel admin
└── tests/
    └── app.test.ts       # tes otomatis (bun test)
```

## Harga batch perdana (isi awal, bisa diubah admin)

- Level 1 — Kenal & Mahir Muse: Rp75.000
- Level 2 — Ngobrol Jadi Aplikasi: Rp199.000
- Level 3 — Bangun Ekosistem: Rp399.000 + bonus pilih 1 aplikasi Gezy siap pakai/siap oprek dari katalog
- Paket Lengkap 3 Level: Rp499.000 (hemat Rp174.000, bonus tetap dapat)
- Mentoring Proyek / In-house: konsultasi

## Catatan fase berikutnya

- **Fase 2:** akun peserta (nomor WhatsApp sebagai username, password dibuat sendiri), verifikasi WhatsApp, dashboard peserta.
- **Fase 3:** admin peserta, status pembayaran manual, ekspor data peserta.
- **Fase 4:** uji menyeluruh dan checklist deploy ke VPS.

Gezy Academy adalah pelatihan independen dan bukan program resmi Meta.
