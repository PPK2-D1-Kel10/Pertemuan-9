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

## 4. Firebase Cloud Live & External Prerequisites

| Komponen | Status | Catatan Jujur |
| :--- | :--- | :--- |
| Firebase Cloud Auth + Firestore `zerovaapp` (`/pertemuan9Data/app`) | **PASS (Verified sebelumnya)** | 3 akun demo Cloud aktif (`aslab.demo@praktiku.undip.ac.id`, `asisten.demo@praktiku.undip.ac.id`, `praktikan.demo@praktiku.undip.ac.id`). |
| FCM Live Send via `praktiku-p9-sa.json` | **BLOCKED (IAM Permission)** | Dry-run mengembalikan `messaging/mismatched-credential` (`Permission 'cloudmessaging.messages.create' denied`). Membutuhkan penambahan role minimum **`Firebase Cloud Messaging API Admin`** oleh pemilik project. |
| Web Push Live Token Registration | **BLOCKED (VAPID Key)** | Membutuhkan `EXPO_PUBLIC_FIREBASE_VAPID_KEY` dari Firebase Console → Cloud Messaging → Web Push certificates. |
| Shared Web Live Hosting (`praktiku-p9-kel10.web.app`) | **NOT RUN (Menunggu Persetujuan)** | `firebase.hosting.p9.json` & build `dist/` siap; deployment Cloud Hosting menunggu persetujuan eksplisit user. |
| Cloud Firestore Rules Deploy (penambahan `deviceTokens` & `notificationOutbox`) | **NOT RUN (Menunggu Persetujuan)** | Terverifikasi 6/6 PASS di Emulator; deploy Cloud Rules menunggu persetujuan eksplisit user. |
| Render Manual Free Public HTTPS Backend | **NOT RUN (Manual di Akun Render User)** | Membutuhkan setup Manual Web Service Free di dashboard Render user (atau Hugging Face Spaces Docker Free). |
| Real Physical Android Push & GPS (EAS APK Build) | **NOT RUN** | Tidak menjalankan EAS Build APK sebelum backend HTTPS & IAM FCM aktif sesuai instruksi. |
