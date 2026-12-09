# PRD CampusCare

Product Requirements Document untuk CampusCare, sistem pengaduan dan pemeliharaan fasilitas kampus.
Isinya mengikuti kode di repositori ini (cabang `master`), bukan dokumen kuliah. Bila kode berubah, dokumen ini ikut diperbarui.

## 1. Ringkasan

Mahasiswa dan staf melaporkan kerusakan fasilitas (proyektor, AC, listrik, dan sebagainya). Admin menugaskan teknisi, teknisi
memperbaiki dan mencatat hasilnya, dan admin menjadwalkan perawatan rutin. Seluruh riwayat tersimpan per perangkat.

**Masalah yang diselesaikan**
- Laporan kerusakan tercecer di chat dan tidak ada yang tahu statusnya.
- Tidak jelas siapa yang menangani dan kapan selesai.
- Perawatan rutin terlewat karena tidak ada jadwal dan pengingat.

**Tujuan**
- Satu tempat untuk melapor, menugaskan, memperbaiki, dan memantau.
- Status perangkat selalu sesuai kondisi sebenarnya.
- Riwayat dan laporan operasional bisa diunduh.

## 2. Pengguna dan hak akses

| Peran | Siapa | Boleh |
|---|---|---|
| `user` (pelapor) | Mahasiswa, staf | Membuat pengaduan (dengan foto), melihat dan membatalkan pengaduannya sendiri selama `Menunggu`, ganti password |
| `teknisi` | Petugas lapangan | Melihat tugas miliknya, mencatat pemeriksaan dan perbaikan, mengubah status, mencatat hasil maintenance, ganti password |
| `admin` | Pengelola fasilitas | Mengelola user, gedung, ruangan, perangkat; menugaskan teknisi; menjadwalkan maintenance; menutup laporan tidak valid; melihat laporan; ganti password |

Akun dibuat oleh admin. Tidak ada registrasi mandiri.

## 3. Ruang lingkup

**Termasuk:** aplikasi web tiga peran, data master, alur pengaduan, maintenance rutin, dashboard per peran, riwayat perangkat,
laporan dan ekspor CSV.

**Di luar lingkup:** aplikasi mobile native, notifikasi email atau WhatsApp (pengingat hanya berupa pop-up di dashboard),
registrasi mandiri, integrasi sistem aset kampus, penyimpanan foto di layanan terpisah.

## 4. Kebutuhan fungsional

| ID | Kebutuhan | Peran | Endpoint |
|---|---|---|---|
| FR-01 | Login dengan email dan password, logout mencabut token | semua | `POST /login`, `POST /logout`, `GET /me` |
| FR-02 | Ganti password sendiri dengan password lama; sesi lain otomatis keluar | semua | `PUT /me/password` |
| FR-03 | Dashboard ringkasan dan grafik sesuai peran | semua | `GET /dashboard/stats` |
| FR-04 | Kelola user: lihat, tambah, ubah, hapus | admin | `/users` |
| FR-05 | Kelola gedung, ruangan, perangkat: lihat, tambah, ubah, hapus. Hapus ditolak bila masih ada data turunan | admin | `/gedungs`, `/ruangans`, `/perangkats` |
| FR-06 | Pelapor membuat pengaduan: perangkat, judul, kategori, prioritas (Normal, High, Urgent), rincian, foto opsional | user | `POST /pengaduan` |
| FR-07 | Satu pelapor hanya boleh punya satu pengaduan aktif per perangkat | user | `POST /pengaduan` (422) |
| FR-08 | Pelapor membatalkan pengaduannya sendiri selama `Menunggu`; data dihapus dan status perangkat dihitung ulang | user | `DELETE /pengaduan/:id` |
| FR-09 | Lihat daftar dan detail pengaduan, dibatasi sesuai peran (pelapor: miliknya, teknisi: yang ditugaskan, admin: semua) | semua | `GET /pengaduan`, `GET /pengaduan/:id` |
| FR-10 | Filter daftar pengaduan menurut status, kategori, prioritas, dan pencarian teks pada isi data | semua | frontend |
| FR-11 | Admin menugaskan teknisi; status menjadi `Diproses` | admin | `PUT /pengaduan/:id/assign` |
| FR-12 | Teknisi atau admin mencatat pemeriksaan dan perbaikan; catatan ditambahkan, tidak menimpa | teknisi, admin | `PUT /pengaduan/:id/periksa`, `/perbaiki` |
| FR-13 | Ubah status pengaduan sesuai aturan pada bagian 6 | teknisi, admin | `PUT /pengaduan/:id/status` |
| FR-14 | Admin menutup laporan tidak valid langsung dari `Menunggu` ke `Selesai`, wajib dengan catatan alasan | admin | `PUT /pengaduan/:id/status` |
| FR-15 | Admin menjadwalkan maintenance; teknisi mencatat hasilnya | admin, teknisi | `POST /maintenance`, `PUT /maintenance/:id/catat`, `GET /maintenance` |
| FR-16 | Pengingat pop-up untuk maintenance 7 hari ke depan; teknisi hanya melihat miliknya | admin, teknisi | `GET /dashboard/upcoming-maintenance` |
| FR-17 | Riwayat pengaduan dan maintenance per perangkat | admin | `GET /perangkats/:id` |
| FR-18 | Laporan operasional dan ekspor CSV | admin | frontend |

## 5. Kebutuhan non-fungsional

| ID | Kebutuhan | Keadaan |
|---|---|---|
| NFR-01 | Password disimpan sebagai hash bcrypt. Token akses disimpan sebagai hash SHA-256 dan kedaluwarsa setelah 24 jam | Dipenuhi |
| NFR-02 | Hak akses dicek di backend pada setiap rute dan pada pemilik data (tidak bisa membaca data milik orang lain lewat id) | Dipenuhi |
| NFR-03 | Pembatasan percobaan login: 5 per menit per IP dan email, 60 per menit per IP; disimpan di database karena backend serverless | Dipenuhi |
| NFR-04 | Operasi multi-tabel memakai transaksi. Indeks unik parsial `idx_pengaduans_active_user_device` mencegah pengaduan aktif ganda, termasuk saat request bersamaan | Dipenuhi |
| NFR-05 | CORS hanya untuk origin pada `FRONTEND_URL`; header keamanan Helmet; CSP pada Vercel | Dipenuhi |
| NFR-06 | Waktu respons API rata-rata di bawah 3 detik | Target, belum diukur |
| NFR-07 | Foto hanya JPG, PNG, WEBP, maksimal sekitar 1 MB setelah dikecilkan di browser; SVG ditolak | Dipenuhi |
| NFR-08 | Koneksi ke database memakai SSL. Sertifikat server diverifikasi bila `DB_SSL_CA` diisi | Sebagian |
| NFR-09 | Aplikasi berjalan di Vercel (frontend dan backend) dengan Supabase PostgreSQL | Dipenuhi; revisi 9 Des 2026 sudah di-deploy |

## 6. Aturan status pengaduan

```
Menunggu --assign--> Diproses --teknisi/admin--> Selesai
Menunggu --admin + catatan alasan--> Selesai          (laporan tidak valid)
Menunggu --pelapor membatalkan--> (dihapus)
Selesai  --hanya admin--> Diproses / Menunggu         (buka kembali)
```

- Tidak ada status `Ditolak`. Laporan palsu atau ganda ditutup sebagai `Selesai` dengan catatan alasan.
- Teknisi tidak boleh melompat dari `Menunggu` ke `Selesai`.
- Tiket `Selesai` tidak bisa ditugaskan ulang atau diperiksa lagi, dan hanya admin yang boleh mengubahnya.
- Membuka kembali tiket gagal (422) bila pelapor sudah punya pengaduan aktif baru untuk perangkat yang sama.

**Status perangkat adalah data turunan**, tidak diisi manual:

| Kondisi | Status perangkat |
|---|---|
| Ada pengaduan `Menunggu` atau `Diproses` | `Rusak` |
| Tidak ada pengaduan aktif, ada maintenance `Terjadwal` | `Maintenance` |
| Tidak ada keduanya | `Bagus` |

## 7. Model data ringkas

Delapan tabel: `users`, `gedungs`, `ruangans`, `perangkats`, `pengaduans`, `maintenances`, `personal_access_tokens`, `login_attempts`.

- `gedungs` 1:N `ruangans` 1:N `perangkats`; `perangkats` 1:N `pengaduans` dan 1:N `maintenances`.
- `pengaduans.user_id` pelapor, `pengaduans.teknisi_id` teknisi (boleh kosong sampai ditugaskan).
- Kolom `pengaduans` yang ditambah pada revisi ini: `kategori VARCHAR(100)`, `prioritas VARCHAR(20)`, `foto TEXT` (data URL base64). Semuanya boleh kosong; baris lama tetap valid.
- Semua foreign key `ON DELETE CASCADE`; aplikasi menolak hapus (422) bila masih ada data turunan.
- Skema lengkap: `backend-node/db/schema.sql`. Perubahan untuk database yang sudah berjalan: `backend-node/db/revisi_2026_12.sql`.

## 8. Riwayat perubahan

| Tanggal | Perubahan | Alasan |
|---|---|---|
| 9 Des 2026 | Status `Ditolak` dihapus; laporan tidak valid ditutup `Selesai` dengan catatan (FR-14) | Masukan dosen penguji saat demo UAS |
| 9 Des 2026 | `kategori` dan `prioritas` menjadi kolom sendiri | Sebelumnya disisipkan di teks deskripsi, sulit disaring dan rentan salah baca |
| 9 Des 2026 | Foto kerusakan pada pengaduan (FR-06) | Teknisi perlu melihat kondisi sebelum datang |
| 9 Des 2026 | Pelapor dapat membatalkan pengaduan (FR-08) | Pelapor salah memilih perangkat atau sudah teratasi |
| 9 Des 2026 | Ganti password sendiri untuk semua peran (FR-02) | Password awal dibuat admin |
| 9 Des 2026 | Filter daftar pengaduan; pencarian hanya mencocokkan isi data (FR-10) | Pencarian lama ikut mencocokkan nama kolom |
| 9 Des 2026 | Database produksi diselaraskan: tabel bernama tunggal diganti jamak, kolom baru ditambah (`backend-node/db/produksi_rename_tabel.sql`); backend dan frontend di-deploy ke Vercel | Nama tabel produksi tidak sama dengan kode, sehingga backend produksi lama gagal membaca tabel |

## 9. Belum dikerjakan

- Ukur waktu respons API (NFR-06).
- Uji login dan seluruh fitur di situs produksi dengan akun asli (baru koneksi database yang terverifikasi).
- Ganti password akun demo di produksi; password awal tertulis di repositori dan laporan.
- Isi `DB_SSL_CA` agar sertifikat database diverifikasi (NFR-08).
