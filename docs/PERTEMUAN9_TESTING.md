# Laporan Pengujian Jujur — PraktiKu Pertemuan-9 (Final Improvement Sprint 1–4)

Tanggal verifikasi: **2–3 Desember 2026**
Branch: `feature/final-improvement-sprint4`

Seluruh hasil pengujian di bawah ini dipisahkan secara ketat menurut lingkungannya dan tidak pernah mengklaim PASS untuk skenario yang belum dijalankan secara nyata.

---

## 1. Static Analysis & Unit Tests

| Pengujian | Perintah | Status | Detail |
| :--- | :--- | :--- | :--- |
| TypeScript Strict Check | `npx tsc --noEmit` | **PASS** | 0 error |
| ESLint (Expo + React Compiler) | `npx eslint src` | **PASS** | 0 error, 0 warning |
| Unit Test Sprint 4 (Grace, Rupiah, WIB, 3 Bulk CSV, Midtrans) | `npm run test:p9:unit` | **PASS** | 9/9 PASS |
| Unit Test Haversine & Validasi Lokasi | `npm run test:location` | **PASS** | 11/11 PASS |
| Targeted Test Satellite/Standard Map & 20s GPS Collector | `npm run test:gps` | **PASS** | 7/7 PASS (`GPS-01`..`GPS-06`, `MAP-01`: early stop `<= 20m`, best-fix timeout, mock GPS reject, missing-accuracy reject, `AbortSignal` cleanup, OSM+Esri layers & attribution) |
| Unit Test Room Booking & WIB | `npm run test:booking` | **PASS** | PASS |

## 2. Isolated Firebase Emulator Suite (Auth `:9199` + Firestore `:8184`)

| Pengujian | Perintah | Status | Detail |
| :--- | :--- | :--- | :--- |
| Firestore Security Rules (3 Role + `deviceTokens` + `notificationOutbox` + Isolasi Namespace Lama) | `node scripts/test-p9-emulator-rules.cjs` | **PASS** | 6/6 PASS (`P9-R01`..`P9-R06`) |
| Backend E2E (3 Bulk CSV, Transfer, Grace/Late Race, Excused 409, Midtrans Mock + Webhook SHA-512) | `node scripts/test-p9-backend-e2e.cjs` | **PASS** | 9/9 PASS (`P9-E01`..`P9-E09`) |
| Room Booking Emulator Contention & RBAC | `node scripts/test-booking.cjs --emulator` | **PASS** | PASS |
| Final Improvements E2E (FCM Registry/Switch/Logout/Retry/Dedup/Recipient Filter, Asprak Insert Optional NIM & Aslab Protection, Location `poor_accuracy` vs `outside_radius` vs `stale_location` vs `inside`) | `node scripts/test-p9-final-improvements.cjs` | **PASS** | 6/6 PASS (`FI-01`..`FI-06`) |

## 3. Production Web Build Verification

| Pengujian | Perintah | Status | Detail |
| :--- | :--- | :--- | :--- |
| Expo Static Web Export | `npx expo export --platform web` | **PASS** | 20 static routes exported ke `dist/`, Leaflet code-split (`149KB`), zero SSR `window` error |
| Service Worker Asset Presence | `Test-Path dist/firebase-messaging-sw.js` | **PASS** | `dist/index.html=True`, `dist/firebase-messaging-sw.js=True` |

## 4. Firebase Cloud Live, Shared Hosting & Backend HTTPS Production E2E (3 Desember 2026)

| Komponen | Status | Catatan Jujur |
| :--- | :--- | :--- |
| Firebase Cloud Auth + Firestore `zerovaapp` (`/pertemuan9Data/app`) | **PASS** | 3 akun demo Cloud aktif (`aslab.demo@praktiku.undip.ac.id`, `asisten.demo@praktiku.undip.ac.id`, `praktikan.demo@praktiku.undip.ac.id`), login real Firebase Auth terverifikasi. |
| Cloud Firestore Rules Deploy (`deviceTokens` & `notificationOutbox`) | **PASS** | Deployed ke `zerovaapp`; namespace lama (`/mahasiswa`, `/users`, `/sprint2Data/app`, `/pertemuan8Data/app`) tidak tersentuh. |
| FCM IAM (`roles/firebasecloudmessaging.admin`) & Live Dispatch | **PASS** | Role minimum ditambahkan hanya ke `praktiku-p9-backend-887@zerovaapp.iam.gserviceaccount.com`. Live dry-run PASS (`messaging/registration-token-not-registered`). Endpoint `POST /api/notifications/event` via HTTPS live PASS (`ok: true`, secara jujur melaporkan `status: "no_active_devices"` bila belum ada perangkat aktif terdaftar — tidak memalsukan pengiriman perangkat). |
| Shared Web Live Hosting (`https://praktiku-p9-kel10.web.app`) | **PASS** | Deployed ke dedicated site `praktiku-p9-kel10` (`firebase.hosting.p9.json`, tidak menyentuh `zerovaapp.web.app`). Terhubung ke `EXPO_PUBLIC_BACKEND_URL=https://berelax.alwaysdata.net` dan `EXPO_PUBLIC_FIREBASE_VAPID_KEY`. HTTP 200 untuk `/`, `/firebase-messaging-sw.js`, dan `Ionicons.ttf`. |
| Backend HTTPS Production (`https://berelax.alwaysdata.net`) | **PASS** | Deployed ke alwaysdata Free Rp0 (tanpa kartu, footprint minimal `31 MB`, secret di luar `www/` dengan `chmod 600`). `GET /health` HTTP 200 (`firebaseReady: true`, `fcmAdminReady: true`, `geminiConnected: true`, `midtransConnected: true`, `midtransMockMode: false`, `webhookConfigured: true`). |
| Live Production API E2E (10/10 PASS) | **PASS** | Verifikasi live ke `https://berelax.alwaysdata.net`: CORS valid (`https://praktiku-p9-kel10.web.app`) & tolak origin asing, proteksi 401 unauthenticated, RBAC 403 Praktikan ke endpoint Aslab, Bulk Insert Asprak (`201 Created`, data uji dibersihkan), Gemini AI Live (`/api/classify` -> `Sakit`, `gemini-3.5-flash-lite`, data uji dibersihkan), Midtrans Sandbox Snap (`/api/payments/create` -> `201 Created`, `app.sandbox.midtrans.com`, data uji dibersihkan), dan FCM dispatch (`200 OK`). |
| Midtrans Sandbox Webhook Dashboard | **PENDING (Login User)** | Endpoint backend `https://berelax.alwaysdata.net/api/payments/midtrans/webhook` sudah aktif & siap; penyimpanan URL di Midtrans Sandbox Dashboard (`Settings → Configuration → Payment Notification URL`) menunggu login akun Midtrans oleh pemilik proyek. |
| Real Physical Android Push & GPS (EAS APK Build) | **READY (Menunggu Konfirmasi Build)** | `eas.json` (`preview.env`) sudah terisi `EXPO_PUBLIC_BACKEND_URL`, `EXPO_PUBLIC_FIREBASE_VAPID_KEY`, dan `EXPO_PUBLIC_USE_FIREBASE_EMULATOR=false`. EAS Build APK belum dimulai sesuai instruksi. |
