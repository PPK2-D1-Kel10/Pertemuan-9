# Panduan Demo Final PraktiKu — Besok (Kelompok 10)

## 1. Tautan & Infrastruktur Live (Biaya Rp0)
- **Shared Web (Rekomendasi Utama untuk 3 Role di Laptop/Browser)**: `https://praktiku-p9-kel10.web.app`
- **Backend HTTPS**: `https://berelax.alwaysdata.net` (`GET /health` untuk cek cepat sebelum presentasi)
- **Android APK V5 (Opsional untuk Role Praktikan di HP)**: `https://expo.dev/artifacts/eas/XBGc18p15qpeN5zTRn1QJrwNuYxqKRCuMMqXQrCi-1U.apk`
  > **Catatan Penting**: Gunakan **Shared Web** untuk **Asprak** dan **Aslab** saat demo besok karena seluruh perbaikan UI terbaru (`/history` real-time, `/detail` daftar hadir, dan tombol 1-klik Demo WIB) sudah live di Shared Web. APK V5 tetap kompatibel dan aman dipakai untuk peran **Praktikan** di HP Android.

## 2. Akun Demo Resmi (Password di `.demo-credentials.local` — Jangan Dibagikan ke Publik)
1. **Aslab**: `aslab.demo@praktiku.undip.ac.id`
2. **Asprak**: `asisten.demo@praktiku.undip.ac.id`
3. **Praktikan**: `praktikan.demo@praktiku.undip.ac.id`

> Buka 3 jendela/profil browser terpisah (mis. Chrome Normal = Aslab, Chrome Profil 2 = Asprak, Incognito / HP = Praktikan) agar sesi Firebase Auth tidak saling menimpa.

## 3. Urutan Demo Langsung (Estimasi 6–8 Menit)

### Langkah 1 — Aslab: Manajemen Lab & Lokasi FSM Undip (1 Menit)
1. Login sebagai **Aslab** di `https://praktiku-p9-kel10.web.app`.
2. Buka menu **Laboratorium** (`/labs`): tunjukkan lab reguler berada di **Departemen Informatika FSM Undip, Tembalang** (peta standar & satelit + radius) serta keberadaan **Lab Demo — Anywhere**.
3. Buka menu **Distribusi** (`/distribution`): tunjukkan pembagian praktikan aktif dan perlindungan agar transfer lab reguler tidak mengganggu Lab Demo.

### Langkah 2 — Asprak: Buat & Buka Sesi Demo 1-Klik WIB + Notifikasi Real-Time (1,5 Menit)
1. Di browser **Praktikan**, buka menu **Notifikasi** (`/notifications`) terlebih dahulu (biarkan terbuka untuk membuktikan real-time tanpa refresh).
2. Di browser **Asprak**, buka menu **Jadwal / Sesi** (`/schedule`).
3. Klik tombol **"Buat & Buka Sesi Demo Sekarang (WIB)"**.
4. Tunjukkan ke dosen bahwa dalam beberapa detik, **Notifikasi sesi baru muncul real-time di browser Praktikan tanpa reload**.

### Langkah 3 — Praktikan: Presensi Demo Anywhere + Rekap Real-Time Asprak (1,5 Menit)
1. Di browser **Asprak**, buka menu **Rekap Kehadiran** (`/history`) (filter **Mode Demo** atau **Semua**).
2. Di browser **Praktikan**, buka sesi Demo yang baru dibuat → klik **Presensi Sekarang**.
3. Tunjukkan check-in berhasil (`Hadir` / `Demo Anywhere`), coba klik presensi ulang untuk membuktikan **anti-presensi ganda ditolak**.
4. Tunjukkan pada browser **Asprak** (`/history` dan klik masuk ke `/detail`) bahwa nama **"Praktikan Demo PPK"**, NIM, jam hadir, dan counter **`1 Hadir`** langsung muncul real-time tanpa reload.

### Langkah 4 — Pengajuan Izin & Klasifikasi Gemini AI (1,5 Menit)
1. Di browser **Praktikan**, buka menu **Izin** (`/leave`) → ajukan izin pada salah satu sesi dengan alasan jelas (mis. sakit dengan surat dokter).
2. Tunjukkan badge klasifikasi **Gemini AI** otomatis memproses kategori/rekomendasi alasan izin.
3. Di browser **Asprak**, buka `/leave` → klik **Terima Izin** → tunjukkan status di Praktikan langsung berubah `Disetujui`.

### Langkah 5 — Keterlambatan, Denda, & Pembayaran Midtrans Sandbox (1,5 Menit)
1. Di browser **Praktikan**, buka menu **Tagihan / Denda** (`/bills`) → pilih tagihan denda → klik **Bayar via Midtrans Sandbox**.
2. Selesaikan simulasi pembayaran di Snap Sandbox (mis. Virtual Account / QRIS Simulator Midtrans Sandbox).
3. Tunjukkan status tagihan berubah **`Lunas`** setelah webhook terverifikasi, sementara status keterlambatan presensi tetap tercatat akurat.

## 4. Fallback Plan Saat Demo
- **Cold-start alwaysdata (2–4 detik pertama)**: Kunjungi `https://berelax.alwaysdata.net/health` 2 menit sebelum maju presentasi agar worker Node.js dalam keadaan warm.
- **Kuota Gemini Free Tier sementara padat**: Sistem sudah memiliki 3-model fallback; jika seluruh kuota gratis limit, status berubah `Gagal Analisis` secara bersih (tidak stuck) dan Asprak tetap dapat menyetujui/menolak izin secara manual.
- **Jaringan kampus ketat terhadap FCM Web**: Notification Center in-app (`/notifications`) tetap berjalan 100% real-time melalui Firestore listener tanpa bergantung pada push browser.

## 5. Catatan Sinkronisasi Laporan (`Laporan_Tubes/`)
- File Word laporan gabungan final (`Laporan_Tubes/FINAL_BAGIAN_4/Laporan_Tubes_PPK_Kelompok_10_Gabungan_Final.docx`) **tidak ditimpa**.
- Jika kelompok ingin menambahkan catatan stabilisasi terakhir ke Bab Pengujian sebelum pengumpulan final, cukup rujuk angka `REG-001` (`8141ms`) dan `REG-002` (`2264ms`) dari `docs/INTEGRATION_TEST_RESULTS.md`.
