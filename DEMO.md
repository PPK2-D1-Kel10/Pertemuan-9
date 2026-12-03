# Panduan Demo Aplikasi PraktiKu (Pertemuan-9 / Sprint 4)

Dokumen ini menjelaskan skenario demo end-to-end 3 role (**Aslab**, **Asprak**, **Praktikan**) pada aplikasi **PraktiKu Pertemuan-9** menggunakan Firebase Cloud (`zerovaapp`, namespace `/pertemuan9Data/app`) atau Firebase Emulator lokal.

> **Keamanan Kredensial:** Password akun demo tidak pernah ditulis di repository ini. Gunakan akun demo resmi yang tersimpan aman di pengelola kredensial tim (`.demo-credentials.local` — diabaikan Git).

---

## Akun Demo Resmi (Cloud `zerovaapp`)

| Peran | Email |
| :--- | :--- |
| **Aslab** | `aslab.demo@praktiku.undip.ac.id` |
| **Asprak** | `asisten.demo@praktiku.undip.ac.id` |
| **Praktikan** | `praktikan.demo@praktiku.undip.ac.id` |

---

## Skenario Demo End-to-End (7 Langkah)

### 1. Kalibrasi Lokasi Laboratorium via Peta Interaktif (Aslab)
1. Login sebagai **Aslab** -> buka menu **Laboratorium** (`/labs`).
2. Klik **Edit & Kebijakan** pada laboratorium demo (atau **+ Tambah Lab**).
3. Tentukan titik laboratorium melalui salah satu cara:
   - Klik langsung pada **Peta Interaktif OpenStreetMap**, atau
   - Klik **Gunakan Lokasi Saya sebagai Titik Laboratorium**, atau
   - Masukkan Latitude/Longitude manual (sistem otomatis memperingatkan bila Lat/Lon tertukar).
4. Sesuaikan `Radius Presensi` (mis. `100 m`), `Batas Akurasi Maksimal` (default `100 m`), `Grace Period`, dan `Nominal Denda`, lalu simpan.

### 2. Distribusi & Single/Bulk Insert Asprak & Praktikan (Aslab)
1. Buka menu **Distribusi** (`/distribution`), pilih laboratorium tujuan.
2. Pilih tab **Kelola Asprak** atau **Kelola Praktikan**:
   - Uji **Single Insert Asprak** (NIM bersifat opsional untuk Asprak; jika gagal/sudah terdaftar, muncul pesan alasan spesifik tanpa menghapus input).
   - Uji **Bulk Insert CSV** (Unduh template -> Upload / Tempel CSV -> Preview editable -> Accept/Deny -> Konfirmasi).
3. Uji **Pindahkan ke Lab Lain** untuk Praktikan/Asprak antar lab dalam mata kuliah yang sama secara transaksional.

### 3. Pembuatan & Pembukaan Sesi dengan Validasi Room Booking (Asprak)
1. Login sebagai **Asprak** di profil browser/HP lain -> buka menu **Sesi** (`/schedule`).
2. Klik **+ Buat Sesi Baru**, pilih laboratorium tugas, tanggal WIB, dan jam mulai/selesai (sistem otomatis memblokir jadwal bentrok pada ruangan yang sama).
3. Klik **Buka Sesi** -> kebijakan lokasi & denda lab dibekukan ke `policySnapshot`, dan sistem memicu notifikasi `attendance_opened` ke Praktikan pada lab tersebut.

### 4. Aktivasi Push Notification FCM (Semua Role)
1. Buka menu **Notifikasi** (`/notifications`).
2. Klik tombol **Aktifkan Notifikasi Push (FCM)** (izin browser/HP diminta hanya atas aksi eksplisit pengguna).
3. Verifikasi status push & daftar notifikasi in-app real-time.

### 5. Presensi Lokasi + Peta Interaktif + Denda Otomatis (Praktikan)
1. Login sebagai **Praktikan** -> buka **Jadwal** (`/schedule`) -> hanya sesi dari lab tempat Praktikan terdaftar yang tampil.
2. Buka sesi berstatus **Berlangsung** -> masuk ke halaman **Presensi Lokasi** (`/attendance/[sessionId]`).
3. Tekan **Periksa Lokasi**:
   - Peta OSM menampilkan titik lab, lingkaran radius, posisi Praktikan, lingkaran akurasi GPS, dan jarak aktual.
   - Status badge menampilkan secara spesifik: `Dalam Radius`, `Di Luar Radius`, `Akurasi Tidak Mencukupi`, `Lokasi Belum Tersedia`, `Sesi Belum Dibuka`, `Sesi Sudah Ditutup`, atau `Backend Tidak Tersedia`.
4. Klik **Konfirmasi Kehadiran**:
   - Dalam `gracePeriodMinutes` -> `on_time` tanpa tagihan.
   - Melewati `gracePeriodMinutes` -> `late` + tagihan denda otomatis + notifikasi `bill_created`.

### 6. Pembayaran Midtrans Snap Sandbox & Pengajuan Izin
1. Dari notifikasi atau menu **Tagihan** (`/bills`), buka detail tagihan -> klik **Bayar via Midtrans Sandbox** -> selesaikan simulasi pembayaran -> cek status berubah **Lunas** (`paid`) tanpa mengubah riwayat keterlambatan presensi.
2. Pada sesi lain yang belum dipresensi, Praktikan mengajukan izin di `/leave` (diklasifikasikan Gemini AI Free Tier), lalu Asprak menyetujui izin menjadi `excused_absence` tanpa denda.

### 7. Dashboard KPI & Keuangan Real-Time (Aslab)
1. Kembali ke akun **Aslab** -> buka **Dashboard** (`/home`) dan **Keuangan** (`/finance`).
2. Ubah filter periode & tanggal riwayat WIB untuk melihat rekap presensi, jumlah denda belum lunas, dan pemasukan terverifikasi secara real-time.
