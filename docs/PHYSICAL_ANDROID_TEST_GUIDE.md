# Panduan Pengujian Fisik Android APK — PraktiKu Pertemuan-9

Dokumen singkat ini digunakan untuk menguji APK final Android (`com.ppk2d1kel10.praktikupertemuan9`, `preview` APK) pada perangkat fisik secara jujur (tanpa mock GPS dan tanpa memalsukan notifikasi).

## Prasyarat Layanan Live
- **Shared Web (Laptop/Browser Aslab & Asprak):** https://praktiku-p9-kel10.web.app
- **Backend HTTPS:** https://berelax.alwaysdata.net (`/health`)
- **APK Preview Build V4 (FINISHED):** https://expo.dev/artifacts/eas/z5C54QvHdPNtSP4Tg8qelyRFtjX1hMDiZaF-Wb6XV68.apk *(Build V5 terbaru tersedia di halaman EAS Builds / GitHub Releases setelah build V5 selesai)*
- **Lab Reguler FSM Undip:** `-7.048125, 110.440837` (radius `100 m`)
- **Lab Simulasi Bebas Lokasi:** `Lab Demo — Anywhere` (`lab_demo_anywhere`, gunakan tombol 1-klik **"Buat & Buka Sesi Demo Sekarang (WIB)"** pada akun Asprak)
- **Akun Demo Cloud (`zerovaapp` — password dibagikan terpisah di luar Git):**
  - Aslab: `aslab.demo@praktiku.undip.ac.id`
  - Asprak: `asisten.demo@praktiku.undip.ac.id`
  - Praktikan: `praktikan.demo@praktiku.undip.ac.id`

## Langkah Pengujian Fisik (Urutan Cepat)
1. **Instal APK:** Unduh tautan EAS Build APK di HP Android → izinkan *Install unknown apps* jika diminta → buka **PraktiKu Pertemuan 9**.
2. **Login Cloud:** Masuk sebagai **Praktikan** (`praktikan.demo@praktiku.undip.ac.id`).
3. **Aktifkan Izin Notifikasi & GPS:**
   - Buka tab **Notifikasi** → tekan **"Aktifkan Notifikasi Push"** → pilih **Allow/Izinkan** pada prompt Android `POST_NOTIFICATIONS`. Pastikan status berubah menjadi terdaftar dengan preview token FCM.
   - Saat membuka halaman presensi, pilih **While using the app / Precise Location** pada prompt GPS.
4. **Uji Push Notification Sesi Baru (Foreground & Background):**
   - Dari laptop (`https://praktiku-p9-kel10.web.app`), login sebagai **Asprak** (`asisten.demo@praktiku.undip.ac.id`) lalu buat/buka sesi baru pada lab yang diikuti Praktikan.
   - Verifikasi notifikasi push muncul di HP (uji saat aplikasi terbuka/foreground dan saat aplikasi di-minimize/background).
5. **Uji Peta Standar & Satelit:**
   - Buka detail sesi / halaman presensi di HP → tekan toggle **Peta Standar (OpenStreetMap)** dan **Satelit (Esri World Imagery)** → pastikan marker lab, lingkaran radius, dan marker posisi Anda tampil dengan atribusi.
6. **Kalibrasi Laboratorium Demo & Presensi Dalam Radius (Tanpa Fake GPS):**
   - Di laptop (login **Aslab** `aslab.demo@praktiku.undip.ac.id`), buka **Laboratorium** → buat/pilih lab demo terpisah → gunakan lokasi aktual lokasi pengujian (atau klik titik aktual Anda pada peta) dan simpan radius (mis. `50 m`).
   - Buka sesi pada lab tersebut → di HP (Praktikan), tekan **Ambil Lokasi & Presensi** → verifikasi status **Dalam Radius** dan presensi berhasil tercatat.
7. **Uji Penolakan Presensi Luar Radius:**
   - Pilih sesi pada lab lain yang berjarak jauh (atau geser titik lab demo > `500 m` dari posisi fisik Anda) → tekan **Presensi** → pastikan backend menolak secara tegas dengan status **Di Luar Radius** (tanpa memalsukan GPS).
8. **Uji Sinkronisasi Real-Time & Jaringan (Wi-Fi + Data Seluler):**
   - Pastikan rekap presensi, pengajuan izin + klasifikasi Gemini AI, serta tagihan denda/pembayaran Midtrans Sandbox langsung tersinkronisasi antara HP (Praktikan) dan Shared Web di laptop (Aslab & Asprak).
   - Matikan Wi-Fi di HP dan ulangi cek jadwal/notifikasi memakai **Data Seluler (4G/5G)** untuk memastikan koneksi HTTPS alwaysdata & Firebase Cloud berjalan tanpa ketergantungan LAN laptop.
