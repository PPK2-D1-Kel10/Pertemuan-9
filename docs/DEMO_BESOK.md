# Panduan Demo Final PraktiKu — Hari Ini (8 Desember 2026 WIB)

## 1. Tautan & Akun Demo (Biaya Rp0)
- **Shared Web Utama (3 Role)**: `https://praktiku-p9-kel10.web.app`
- **Backend Health (Warm-up 2 menit sebelum maju)**: `https://berelax.alwaysdata.net/health`
- **Android APK V5 (Opsional untuk Praktikan di HP)**: `https://expo.dev/artifacts/eas/XBGc18p15qpeN5zTRn1QJrwNuYxqKRCuMMqXQrCi-1U.apk`
- **3 Akun Demo** *(password di `.demo-credentials.local` — buka di 3 profil browser/Incognito terpisah)*:
  - Aslab: `aslab.demo@praktiku.undip.ac.id`
  - Asprak: `asisten.demo@praktiku.undip.ac.id`
  - Praktikan: `praktikan.demo@praktiku.undip.ac.id`

## 2. Data Demo Siap Pakai Kapan Saja Hari Ini (`2026-12-08` WIB)
Seluruh data berikut sudah aktif di Firestore Cloud (`zerovaapp` `/pertemuan9Data/app`) tanpa menghapus histori lama dan **tidak bentrok** dengan slot siang tombol 1-klik Demo WIB:
1. **`demo_ontime_20261208`** — *Demo Final — Presensi Tepat Waktu (Anywhere)* (`open`, `23:30–23:55 WIB` → presensi kapan saja hari ini otomatis **`Tepat Waktu`**).
2. **`demo_late_20261208`** — *Demo Final — Simulasi Keterlambatan & Denda* (`open`, `00:15–01:15 WIB` → presensi kapan saja hari ini otomatis **`Terlambat`** + tagihan denda **Rp5.000**).
3. **`demo_leave_20261208`** — *Demo Final — Pengajuan Izin & Gemini AI* (`scheduled`, `22:00–23:00 WIB`, bersih tanpa izin sebelumnya).
4. **`bill_demo_sandbox_20261208`** — Tagihan denda Midtrans Sandbox `unpaid` (Rp5.000) siap dibayar langsung.
5. **Membership Aktif 3 Role**: `lab_demo_anywhere`, `lab_ppk_cloud_a` (FSM Undip), `lab_ppk_cloud_b` (FSM Undip).

## 3. Langkah Klik Singkat Saat Presentasi (6–8 Menit)
1. **Aslab — Lab FSM Undip, Filter Dashboard, & 3 Bulk CSV (1 mnt)**:
   - Di `/home`, klik filter **`Hari Ini`** → **`Minggu Ini`** → **`Bulan Ini`**.
   - Buka `/labs` (tunjukkan peta standar/satelit FSM Undip & **Bulk Insert 1 Laboratorium**), lalu `/distribution` (tunjukkan **Bulk Insert 2 Praktikan** & **Bulk Insert 3 Asprak**).
2. **Asprak + Praktikan — Buat Sesi 1-Klik & Notifikasi Real-Time (1,5 mnt)**:
   - Di browser **Praktikan**, buka `/notifications` terlebih dahulu (jangan refresh).
   - Di browser **Asprak**, buka `/schedule` → klik **`Buat & Buka Sesi Demo Sekarang (WIB)`**.
   - Tunjukkan notifikasi sesi baru langsung muncul di **Praktikan** tanpa reload + unread badge bertambah → klik notifikasi untuk uji **mark as read & deep link**.
3. **Praktikan + Asprak — Presensi Demo Anywhere & Rekap Real-Time (1,5 mnt)**:
   - Di browser **Asprak**, buka `/history` (filter **Mode Demo**).
   - Di browser **Praktikan**, buka sesi Demo → klik **`Catat Presensi Demo (Bebas Lokasi)`** → tunjukkan anti-presensi ganda saat dicoba ulang.
   - Tunjukkan nama **`Praktikan Demo PPK`** & counter **`1 Hadir`** langsung muncul di `/history` dan `/detail` **Asprak** tanpa refresh → klik **`Tutup Presensi`** di `/detail`.
4. **Praktikan + Asprak — Izin & Gemini AI (1,5 mnt)**:
   - Di **Praktikan** `/leave`, pilih sesi **`Demo Final — Pengajuan Izin & Gemini AI`** → kirim alasan sakit → tunjukkan hasil klasifikasi **Gemini AI**.
   - Di **Asprak** `/leave`, klik **`Terima Izin`** → status di Praktikan langsung berubah `Disetujui`.
5. **Praktikan + Aslab — Keterlambatan & Pembayaran Midtrans Sandbox (1,5 mnt)**:
   - Di **Praktikan** `/bills`, buka tagihan **`bill_demo_sandbox_20261208`** (Rp5.000) → klik **`Bayar via Midtrans Sandbox`** → selesaikan di Snap Sandbox Simulator.
   - Tunjukkan notifikasi status pembayaran (`pending` → `success`) & status tagihan **`Lunas`** tanpa mengubah status `Terlambat` presensi, serta rekap keuangan di **Aslab** `/finance`.

## 4. Catatan untuk Laporan & Presentasi
- File laporan Word kelompok (`Laporan_Tubes/FINAL_BAGIAN_4/Laporan_Tubes_PPK_Kelompok_10_Gabungan_Final.docx`) **tidak ditimpa**.
- Poin tambahan untuk slide presentasi: perbaikan P0-01 (isolasi transfer lab reguler/demo + await event notifikasi), P0-02 (query Firestore berbasis `labId` tanpa melonggarkan Rules), P1-03 (notifikasi `payment_pending`/`success`/`failed`), dan bukti audit 19 rute desktop/mobile (`0` overflow).
