# Final Release Status — PraktiKu (Pre-Demo Stabilization)

Tanggal: 8 Desember 2026
Repository: `https://github.com/PPK2-D1-Kel10/Pertemuan-9`
Base `main`: `355a390`
Stabilization Branch: `fix/final-demo-stabilization`

## 1. Status Lingkungan & Artefak

| Artefak | Target | Status | Keterangan |
|---|---|---|---|
| **Shared Web** | `https://praktiku-p9-kel10.web.app` | **LIVE & VERIFIED** | Berisi seluruh perbaikan P0-01, P0-02, P1-01; lulus `REG-001` & `REG-002` |
| **Backend API** | `https://berelax.alwaysdata.net` | **LIVE & VERIFIED** | `/health` OK (`uptime: 1.56s`), `aslabOperations.cjs` & `geminiClassifierP9.cjs` terbaru aktif |
| **Firestore Cloud** | `zerovaapp` (`/pertemuan9Data/app`) | **READY** | Membership demo & reguler aktif; Firestore Rules ketat tidak dilonggarkan |
| **Android APK V5** | `versionCode: 5` (commit `355a390`) | **COMPATIBLE (Praktikan)** | Kompatibel dengan backend/Cloud; perbaikan UI frontend Asprak hanya ada di Shared Web (APK V6 belum di-build tanpa izin user) |

## 2. Biaya Operasional
- **Total Biaya**: **Rp0** (Firebase Spark, alwaysdata Free, Midtrans Sandbox, Gemini Free Tier).

## 3. Verdict Kesiapan Demo Besok

**VERDICT: `CONDITIONALLY READY FOR DEMO`**

**Alasan Penilaian Jujur:**
- **READY penuh untuk demo di Shared Web (`https://praktiku-p9-kel10.web.app`)** untuk seluruh 3 role (Aslab, Asprak, Praktikan), termasuk pembuktian real-time P0-01 (notifikasi sesi baru) dan P0-02 (rekap kehadiran Asprak di `/history` & `/detail`), Demo Anywhere 1-klik WIB, Gemini AI, dan Midtrans Sandbox.
- **CONDITIONALLY READY** karena dua item perangkat fisik berstatus **NOT RUN** dari lingkungan otomatis dan perlu diuji singkat (2 menit) pada HP Android fisik sebelum presentasi jika ingin didemokan di HP:
  1. Penerimaan push notification FCM di notification tray HP Android (APK V5).
  2. Akurasi GPS fisik pada sesi reguler (bukan Demo Anywhere) di HP Android.
  3. Jika Asprak ingin demo menggunakan APK Android (bukan Shared Web), disarankan build **APK V6** terlebih dahulu setelah PR stabilisasi di-merge.
