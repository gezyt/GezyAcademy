# Gezy Academy

Aplikasi web penawaran program pelatihan pemanfaatan Muse dan membangun aplikasi, untuk guru dan umum. Belajar online/live lewat Google Meet/Zoom dengan materi dan tugas di LMS.

Versi **0.3.0 — Fase 3**: landing page penawaran, panel admin pengelola isi, akun peserta (nomor WhatsApp sebagai username, password dibuat sendiri, tanpa verifikasi WA/OTP), dashboard peserta, admin peserta, upload bukti pembayaran, klaim bonus aplikasi, sertifikat dengan verifikasi publik, ringkasan pendapatan, kupon promo, dan pengingat peserta belum bayar. Pembayaran tetap manual (transfer lalu upload bukti), belum ada payment gateway.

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

Buka <http://localhost:3010> untuk halaman penawaran, <http://localhost:3010/daftar> untuk pendaftaran peserta, <http://localhost:3010/masuk> untuk peserta masuk, dan <http://localhost:3010/admin> untuk panel admin.

Catatan:

- Kata sandi admin **wajib** diatur lewat variabel lingkungan `GEZY_ACADEMY_ADMIN_PASSWORD`. Jika kosong, panel admin tertutup demi keamanan. Tidak ada kata sandi bawaan.
- `PORT` bisa diubah, misalnya `PORT=8080 bun run start`.
- Database dibuat otomatis di `data/gezy-academy.db`. Lokasinya bisa diganti lewat `DATABASE_PATH`.
- Bukti pembayaran peserta disimpan di folder `uploads/payment-proofs` di samping berkas database (di luar folder publik, hanya bisa diakses admin atau pemiliknya). Lokasinya bisa diganti lewat `UPLOAD_DIR`. Folder `data/` tidak ikut git; saat deploy, folder database dan upload harus ikut dibackup.
- Untuk menjalankan tanpa mode watch: `bun run start`.
- Tes otomatis: `bun test`.

Lihat `.env.example` untuk daftar variabel lingkungan.

## Alur peserta

1. Peserta membuka `/daftar`, mengisi nama, nomor WhatsApp, memilih program, dan membuat password sendiri (minimal 8 karakter).
2. Nomor WhatsApp langsung menjadi username (format tampil `08…`; `628…` dan `+628…` dianggap nomor yang sama). Akun langsung aktif dan peserta langsung masuk ke `/dashboard`. Tidak ada verifikasi WA/OTP.
3. Di dashboard peserta melihat program, harga saat mendaftar, status pembayaran, info pembayaran dari admin, dan tombol konfirmasi pembayaran via WhatsApp admin (bila nomor admin diisi). Saat mendaftar peserta bisa memakai kode kupon promo bila ada; potongannya langsung mengurangi harga program itu.
4. Peserta mengunggah bukti pembayaran (JPG/PNG/WebP/PDF, maksimal 5 MB) dari dashboard. Admin memeriksa bukti di panel peserta: menyetujui (peserta lunas) atau menolak dengan catatan yang tampil ke peserta, lalu peserta bisa mengunggah ulang.
5. Setelah lunas, tautan kelas live (Meet/Zoom) dan LMS tampil di dashboard peserta. Tautan itu tidak tampil di halaman publik dan tidak tampil sebelum lunas.
6. Peserta program berbonus (Level 3 dan Paket Lengkap) yang sudah lunas memilih 1 aplikasi bonus dari katalog di dashboard; pilihan bisa diganti selama belum diproses admin. Status klaimnya: dipilih, diproses, selesai diserahkan.
7. Setelah admin menerbitkan sertifikat, peserta melihat dan mencetaknya dari dashboard. Keaslian sertifikat bisa diperiksa siapa pun lewat tautan verifikasi publiknya (tanpa menampilkan nomor WhatsApp peserta).
8. Peserta bisa menambah program lain dari dashboard tanpa membuat akun lagi, mengganti password, dan keluar. Lupa password dibantu admin lewat reset password di panel admin.

## Admin peserta

Di `/admin/peserta` admin bisa mencari peserta (nama/nomor), menyaring per program dan status bayar, melihat dan menyetujui/menolak bukti pembayaran, menandai lunas/belum lunas, mengirim pengingat WhatsApp ke peserta belum bayar (klik manual, bukan kirim otomatis) dan menandai sudah diingatkan, menerbitkan/mencabut sertifikat peserta lunas, menonaktifkan/mengaktifkan akun, mereset password peserta (sesi lama peserta dicabut), menghapus akun peserta dengan konfirmasi (misalnya nomor dipakai orang lain), dan mengekspor CSV peserta.

Menu admin lain:

- `/admin/ringkasan` — total peserta, enrollment, lunas, belum bayar, bukti menunggu pemeriksaan, klaim bonus berjalan, total pendapatan dari peserta lunas, rincian per program, dan daftar pengingat peserta belum bayar.
- `/admin/klaim-bonus` — daftar klaim aplikasi bonus peserta beserta status dan catatan penyerahannya.
- `/admin/kupon` — membuat kupon promo (persen/nominal, untuk semua program atau program tertentu, kuota pakai, tanggal kedaluwarsa), mengaktifkan/menonaktifkan, dan menghapus kupon. Kupon tidak berlaku untuk program konsultasi.

## Cara admin mengubah isi penawaran

1. Masuk ke `/admin` dengan kata sandi admin.
2. Ubah hero, promo, program/level/paket (nama, deskripsi, fitur, harga, jadwal, kuota, status, urutan, hak klaim bonus aplikasi, tautan kelas live dan LMS yang bersifat privat), katalog bonus, FAQ, dan pengaturan (nomor WhatsApp admin, info pembayaran, pengumuman). Perubahan harga hanya berlaku untuk pendaftar baru; tagihan peserta lama tetap memakai harga saat mereka mendaftar.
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
│   ├── app.ts            # route Elysia, login admin/peserta, validasi form
│   ├── content.ts        # model konten + isi awal (seed)
│   ├── db.ts             # bun:sqlite: konten draft/terbit, sesi, peserta
│   ├── users.ts          # normalisasi WA, peserta, enrollment
│   ├── render.ts         # landing page
│   ├── user-render.ts    # daftar, masuk, dashboard peserta
│   ├── admin-render.ts   # panel admin isi penawaran + peserta
│   ├── fase3.ts          # bukti bayar, klaim bonus, sertifikat, kupon, ringkasan
│   └── fase3-render.ts   # ringkasan, kupon, klaim bonus, sertifikat
└── tests/
    ├── app.test.ts       # tes Fase 1-2 (bun test)
    └── fase3.test.ts     # tes Fase 3 (bun test)
```

## Harga batch perdana (isi awal, bisa diubah admin)

- Level 1 — Kenal & Mahir Muse: Rp75.000
- Level 2 — Ngobrol Jadi Aplikasi: Rp199.000
- Level 3 — Bangun Ekosistem: Rp399.000 + bonus pilih 1 aplikasi Gezy siap pakai/siap oprek dari katalog
- Paket Lengkap 3 Level: Rp499.000 (hemat Rp174.000, bonus tetap dapat)
- Mentoring Proyek / In-house: konsultasi

## Catatan fase berikutnya

- **Fase 4:** uji menyeluruh, pengisian data batch perdana (nomor WA admin, info pembayaran, jadwal/kuota, tautan kelas, katalog bonus final), dan checklist deploy ke VPS.

Gezy Academy adalah pelatihan independen dan bukan program resmi Meta.
