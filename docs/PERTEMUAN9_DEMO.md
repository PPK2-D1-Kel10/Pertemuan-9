# Panduan Demonstrasi Laptop — Pertemuan 9 (Sprint 4)

URL Demo Laptop:
- **Frontend Expo Web**: `http://localhost:8083`
- **Backend API & Health Check**: `http://127.0.0.1:3003/health`

Perintah menjalankan seluruh layanan demo:
```powershell
Set-Location "D:\Semester-5\Prak PPK\Pertemuan-9"
npm run demo:laptop
```

---

## 1. Persiapan 3 Profil Browser Terpisah
Agar dapat mendemonstrasikan sinkronisasi real-time antar 3 peran tanpa logout-login berulang, buka `http://localhost:8083` pada **3 jendela/profil browser terpisah** (misal Chrome Profile 1, Chrome Guest/Incognito, dan Edge):
1. **Jendela 1 — Aslab** (Dashboard KPI, Manajemen Lab, 3 Bulk Insert CSV, Distribusi/Transfer, Keuangan).
2. **Jendela 2 — Asprak** (Jadwal & Buka/Tutup Sesi, Rekap Real-time, Review Izin).
3. **Jendela 3 — Praktikan** (Presensi Lokasi, Pengajuan Izin, Tagihan & Pembayaran Midtrans, Notifikasi).

> **Catatan Mode Data:** Jika Firebase Cloud `zerovaapp` belum di-deploy untuk namespace Pertemuan-9, jalankan Firebase Emulator Auth & Firestore lalu seed 3 akun demo lokal via `npm run seed:p9:emulator` (`aslab.demo@praktiku.local`, `asprak.demo@praktiku.local`, `praktikan.demo@praktiku.local`).

---

## 2. Alur Skenario Demo Lengkap

### Demo 1 — Setup Laboratorium & 3 Bulk Insert CSV Terpisah (Jendela Aslab)
1. Buka tab **Dashboard** (`/home`) → perlihatkan kartu KPI real-time dengan filter periode `Hari Ini` / `Minggu Ini` / `Bulan Ini` (`Asia/Jakarta`).
2. Masuk ke menu **Laboratorium** (`/labs`):
   - Buat/edit lab dan klik **"Gunakan Lokasi Saya sebagai Titik Laboratorium"** agar koordinat GPS sinkron dengan lokasi presentasi.
   - Tunjukkan pengaturan `radiusMeters`, `maxAccuracyMeters`, `gracePeriodMinutes` (contoh demo: `10 menit`), dan `lateFineAmount` (contoh demo: `Rp5.000`).
   - Di panel **Bulk Insert 1: Laboratorium**, klik **Unduh Template CSV**, unggah CSV berisi baris valid + 1 baris invalid → tunjukkan preview scrollable, edit baris invalid langsung di preview, klik **Accept / Deny**, lalu klik **Simpan Data Valid**.
3. Masuk ke menu **Distribusi** (`/distribution`):
   - Tunjukkan **Bulk Insert 2: Praktikan** dan **Bulk Insert 3: Asprak** yang terpisah dengan kolom template masing-masing.
   - Lakukan **Transfer Praktikan** dari Lab A ke Lab B → tunjukkan notifikasi sukses transaksional serta bahwa histori lama tidak hilang.

### Demo A — Presensi Tepat Waktu (Tanpa Denda)
1. **Asprak** membuka sesi dengan `scheduledStartAt` = waktu sekarang (sehingga `deadline = sekarang + 10 menit`).
2. **Praktikan** membuka sesi tersebut (`/attendance/[sessionId]`), mengambil GPS dalam radius lab, lalu klik **Kirim Presensi**.
3. **Hasil**: Status `Hadir (Tepat Waktu)` (`on_time`), **tidak ada tagihan denda** yang dibuat.

### Demo B — Presensi Terlambat Realistis (Tanpa Mengubah Jam Server!)
1. **Asprak** membuat & membuka sesi baru dengan `scheduledStartAt` = **15 menit sebelum waktu sekarang** (misal saat demo pukul `10:15`, isi `scheduledStartAt = 10:00` dengan `gracePeriodMinutes = 10`, sehingga batas waktu adalah `10:10`).
2. **Praktikan** melakukan presensi GPS pada sesi tersebut.
3. **Hasil atomik**:
   - Presensi tercatat `Hadir (Terlambat)` beserta durasi keterlambatan.
   - Tagihan denda **Rp5.000** (`status: unpaid`) langsung terbentuk di `/bills`.
   - Badge unread pada ikon lonceng **Header** langsung bertambah dan item notifikasi `Tagihan Denda Terbentuk` muncul di `/notifications`.

### Demo C — Pembayaran Denda via Midtrans Snap Sandbox & Notifikasi
1. **Praktikan** mengetuk notifikasi tagihan → langsung diarahkan ke `/bills/[billId]`.
2. Jika `MIDTRANS_SERVER_KEY` Sandbox sudah diisi:
   - Klik **Bayar via Midtrans Sandbox** → selesaikan pembayaran virtual di Simulator Midtrans.
   - Webhook (atau tombol **Cek Status Pembayaran** sebagai fallback localhost) memperbarui status tagihan menjadi **Lunas (`paid`)**, menambah notifikasi `Pembayaran Berhasil`, dan menjaga status presensi tetap `late`.
3. Jika `MIDTRANS_SERVER_KEY` belum diisi:
   - Tunjukkan indikator jujur **"Midtrans Sandbox: Belum Terhubung"** dan tunjukkan bukti pengujian terverifikasi `P9-E08` & `P9-E09` pada `docs/PERTEMUAN9_TESTING.md`.

### Demo D — Izin Disetujui (`excused_absence`) Tanpa Denda & Keuangan Aslab
1. **Praktikan** mengajukan izin pada sesi terpisah (alasan fiktif, opsional klasifikasi Gemini AI).
2. **Asprak** menyetujui izin di `/leave` → backend menulis `attendanceStatus: 'excused_absence'` dengan **nol denda**.
3. Kembali ke **Jendela Aslab** (`/finance` & `/home`) → tunjukkan riwayat tagihan, total lunas/belum lunas, dan grafik/rekap per lab yang langsung sinkron real-time.
