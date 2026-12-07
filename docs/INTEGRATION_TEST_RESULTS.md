# Integration & Regression Test Results

Tanggal Eksekusi: 7–8 Desember 2026
Target Uji Live:
- Shared Web: `https://praktiku-p9-kel10.web.app`
- Backend HTTPS: `https://berelax.alwaysdata.net`
- Firebase Cloud: `zerovaapp` (`/pertemuan9Data/app`)

## 1. Static Analysis & Unit / Domain Tests

| Test Suite | Command | Result | Detail |
|---|---|---|---|
| TypeScript Check | `npx tsc --noEmit` | **PASS** | 0 errors |
| ESLint Check | `npx eslint src` | **PASS** | 0 errors |
| P9 Domain Unit Tests | `npm run test:p9:unit` | **PASS** | 9/9 passed (fine validator, grace period, demo isolation, webhook signature) |
| GPS Location Validation | `npm run test:gps` | **PASS** | 7/7 passed (Haversine radius, accuracy limit, edge cases) |
| Booking / Schedule Conflict | `npm run test:booking` | **PASS** | Passed |
| Expo Web Static Export | `npx expo export --platform web` | **PASS** | 20 static routes exported cleanly & deployed to `praktiku-p9-kel10.web.app` |

## 2. Live Backend Runtime Health Check (`GET /health`)

- Status: **PASS** (`HTTP 200`)
- `firebaseReady: true` (`zerovaapp`, `service_account_file`)
- `fcmAdminReady: true`
- `locationValidationReady: true`
- `geminiConnected: true` (`model: gemini-3.5-flash-lite`, `geminiMode: gemini_live`)
- `midtransConnected: true` (`midtransEnv: sandbox`, `webhookConfigured: true`)
- `runtimeFeatures`: `{ demoAnywhereImmutable: true, midtransAuthoritativeSignature: true }`
- `uptime`: `1.56s` (mengonfirmasi proses worker alwaysdata sudah me-load modul `aslabOperations.cjs` dan `geminiClassifierP9.cjs` terbaru).

## 3. Live Isolated Cross-Role Browser Regression (`REG-001` & `REG-002`)

Dijalankan menggunakan 2 profil Chrome headless terpisah (Asprak & Praktikan) terhadap produksi `https://praktiku-p9-kel10.web.app` + `https://berelax.alwaysdata.net`, dengan pembersihan dokumen uji otomatis setelah selesai.

| Test ID | Skenario Uji | Hasil | Metrik Terukur |
|---|---|---|---|
| **REG-001 (P0-01)** | Asprak membuat sesi Demo baru & memicu `POST /api/notifications/event`; Praktikan membuka `/notifications` tanpa reload | **PASS** | `apiStatus=200`, `recipients=2`, `uiSynced=true`, waktu sinkronisasi real-time: **`8141ms`** |
| **REG-002 (P0-02)** | Praktikan melakukan check-in Demo (`POST /api/attendance/check-in`); Asprak membuka `/history` (tanpa reload) dan `/detail?id=...` | **PASS** | `checkInStatus=201`, `historyUI=true` dalam **`2264ms`**, `detailUI=true` menampilkan `"Praktikan Demo PPK"` & `"1 Hadir"`, `0` error `permission-denied` |

## 4. Cakupan Pengujian Fisik (Jujur & Transparan)

| Skenario | Status | Keterangan |
|---|---|---|
| Push Notification FCM muncul di status bar HP Android fisik (APK V5) | **NOT RUN** | Backend `fcmAdminReady: true` & Notification Center Web PASS; penerimaan push pada perangkat Android fisik belum dapat diverifikasi dari lingkungan server dan wajib diuji langsung di HP sebelum demo. |
| Presensi GPS fisik di lokasi Gedung Informatika FSM Undip | **NOT RUN** | Logika validasi GPS 7/7 PASS dan Mode Demo Anywhere PASS; pengujian sensor GPS perangkat fisik di lokasi kampus perlu dilakukan langsung di HP jika mendemokan sesi reguler. |
