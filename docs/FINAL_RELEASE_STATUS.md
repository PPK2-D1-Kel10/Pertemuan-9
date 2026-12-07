# Final Release Status — PraktiKu (Pre-Demo Final)

Tanggal: 8 Desember 2026 | Repo: `PPK2-D1-Kel10/Pertemuan-9` | PR #5: `fix/final-demo-stabilization`

## 1. Status Lingkungan & Artefak
- **Shared Web**: `https://praktiku-p9-kel10.web.app` — **LIVE & VERIFIED** (seluruh perbaikan P0-01, P0-02, P1-01 s.d. P1-05 sudah terdeploy).
- **Backend HTTPS**: `https://berelax.alwaysdata.net` — **LIVE & VERIFIED** (`aslabOperations.cjs`, `geminiClassifierP9.cjs`, dan `midtransPaymentService.cjs` terbaru sudah terunggah & lulus cek sintaks).
- **Firebase Cloud (`zerovaapp` / `/pertemuan9Data/app`)**: **READY** — 3 sesi demo hari ini (`2026-12-08` WIB), tagihan Sandbox `unpaid` (`bill_demo_sandbox_20261208`), dan 5 membership aktif 3 role sudah siap.
- **Android APK V5 (`versionCode: 5`, commit `355a390`)**: Kompatibel dengan backend & cocok untuk role **Praktikan**. Perbaikan UI frontend Asprak (`/history`, `/detail`, 1-klik Demo WIB) saat ini hanya ada di **Shared Web**; konfigurasi `eas.json` siap untuk build **APK V6** dari `main` setelah PR #5 di-merge dan Anda menyetujui build (belum dimulai).

## 2. Biaya & Keamanan
- **Biaya**: **Rp0** (Firebase Spark, alwaysdata Free, Midtrans Sandbox, Gemini Free Tier).
- **Keamanan**: Firestore Rules ketat tidak dilonggarkan; `0` secret di repository.

## 3. Verdict Kesiapan Demo
**VERDICT: `CONDITIONALLY READY FOR DEMO`**
- **READY penuh untuk demo hari ini di Shared Web (`https://praktiku-p9-kel10.web.app`)** untuk ketiga role (Aslab, Asprak, Praktikan) dengan 0 bug P0 tersisa.
- **Kondisi**: Uji singkat (2 menit) di HP Android fisik diperlukan hanya jika Anda ingin mendemokan push notification tray atau GPS sesi reguler pada APK V5; untuk presentasi utama gunakan Shared Web + warm-up `GET /health` 2 menit sebelum maju.
