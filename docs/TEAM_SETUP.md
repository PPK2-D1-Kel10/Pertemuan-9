# Panduan Setup & Sinkronisasi Tim — PraktiKu Pertemuan-9 (Sprint 4)

Repository resmi pusat pengembangan PraktiKu (Sprint 4 & seterusnya):
`https://github.com/PPK2-D1-Kel10/Pertemuan-9`

> **Pembagian Repository Resmi Kelompok 10:**
> - `Pertemuan-6` — Snapshot Sprint 1
> - `Pertemuan-7` — Snapshot Sprint 2
> - `Pertemuan-8` — Snapshot Sprint 3 (QR, enrollment, geolocation SRS-01, AI proxy)
> - `Pertemuan-9` — **Aplikasi Utama Sprint 4** (3 Role, 3 Bulk CSV, Room Booking, Peta Standar & Satelit, GPS 20s + anti-mock, Denda, Midtrans Sandbox, Real FCM, Shared Web)

---

## 1. Clone & Install Dependensi

```bash
git clone https://github.com/PPK2-D1-Kel10/Pertemuan-9.git
cd Pertemuan-9
npm install
```

## 2. Konfigurasi File `.env` (Frontend Expo — Aman, Tanpa Secret!)

Salin template:

```bash
cp .env.example .env
```

Isi variabel publik berikut pada `.env`:
- `EXPO_PUBLIC_FIREBASE_API_KEY` ... `EXPO_PUBLIC_FIREBASE_APP_ID` (konfigurasi Web Firebase Cloud project `zerovaapp`, namespace `/pertemuan9Data/app`).
- `EXPO_PUBLIC_BACKEND_URL`:
  - Kosongkan jika menjalankan backend lokal laptop (`http://127.0.0.1:3003`).
  - Isi URL HTTPS publik backend bersama (mis. `https://praktiku-p9-backend.onrender.com`) untuk akses multi-device tanpa laptop lokal.
- `EXPO_PUBLIC_FIREBASE_VAPID_KEY`: Web Push VAPID public key dari Firebase Console (untuk Web Push FCM).

> **KEAMANAN:** Jangan pernah menyimpan `FIREBASE_SERVICE_ACCOUNT_JSON`, `GEMINI_API_KEY`, `MIDTRANS_SERVER_KEY`, atau password akun demo ke `.env` maupun Git.

## 3. Menjalankan Aplikasi

```bash
# Mode lokal (Backend :3003 + Expo Web :8083)
npm run demo:laptop

# Web saja
npm run web
```

## 4. Alur Git Tim (Pull, Feature Branch & Penyelesaian Konflik)

1. **Selalu sinkronkan `main` sebelum mulai fitur baru**:
   ```bash
   git checkout main
   git pull origin main
   ```
2. **Buat feature branch terpisah (jangan commit langsung ke `main`)**:
   ```bash
   git checkout -b feature/<nama-fitur-singkat>
   ```
3. **Jika muncul merge conflict saat update dari `main`**:
   ```bash
   git fetch origin
   git merge origin/main
   # Selesaikan konflik secara semantik (pertahankan fitur anggota + fitur sendiri)
   npx tsc --noEmit
   npx eslint src
   npm run test:p9:unit
   npm run test:gps
   npm run test:booking
   git add -A
   git commit
   git push -u origin feature/<nama-fitur-singkat>
   ```
4. **Buka Pull Request ke `main`** dan tunggu review/persetujuan anggota kelompok (jangan force push ke branch bersama).

## 5. Pembagian Kontribusi Anggota Kelompok 10

| Anggota | Kontribusi Utama yang Dipertahankan |
| :--- | :--- |
| **berelax-1 (Fazl)** | Arsitektur 3 role (Aslab/Asprak/Praktikan), manajemen lab, 3 Bulk Insert CSV + perbaikan Asprak insert, presensi lokasi + grace period + denda otomatis, Midtrans Snap Sandbox & webhook SHA-512, Gemini AI Free Tier, Real FCM (Web/Android/Backend + outbox), peta interaktif lintas platform, diagnostik lokasi, dan kesiapan Shared Web Hosting. |
| **novelyac** | Room Booking anti-bentrok (`BookingFields.tsx`, `bookingService.ts`, `booking.ts`, `test-booking.cjs`), validasi jadwal WIB, pengelolaan tanggal riwayat Dashboard Aslab, serta QR & enrollment pada Pertemuan-8. |
| **Izayunus13 (Zandhika13)** | Peta satelit radius Esri World Imagery (`LocationRadiusView.tsx`, proyeksi Web Mercator `project`), integrasi layer Satelit, pengumpul GPS terbaik maks 20 detik (early stop ≤ 20 m), deteksi Android mock location (fake GPS), dan penolakan fix tanpa akurasi valid. |

## 6. Satu URL Web & Satu Backend Bersama
- **Shared Web URL (LIVE — Firebase Hosting Spark Rp0)**: **`https://praktiku-p9-kel10.web.app`** (dedicated site `praktiku-p9-kel10`, terhubung ke `EXPO_PUBLIC_BACKEND_URL=https://berelax.alwaysdata.net` dan `EXPO_PUBLIC_FIREBASE_VAPID_KEY`, Service Worker `/firebase-messaging-sw.js` aktif HTTP 200; tidak menyentuh `zerovaapp.web.app`).
- **Shared Backend HTTPS (LIVE — alwaysdata Free Rp0, tanpa kartu kredit)**: **`https://berelax.alwaysdata.net`** (`GET /health` HTTP 200: `firebaseReady: true`, `fcmAdminReady: true`, `geminiConnected: true`, `midtransConnected: true`, `midtransMockMode: false`, CORS aktif untuk `https://praktiku-p9-kel10.web.app`, footprint minimal `31 MB` di luar `www/`).
- **Firestore Cloud & FCM IAM (`zerovaapp`, `/pertemuan9Data/app`)**: Rules terbaru (`deviceTokens`, `notificationOutbox`, `roomBookings`, 3-role RBAC) sudah **LIVE**, dan role IAM `Firebase Cloud Messaging API Admin` sudah **AKTIF & TERVERIFIKASI** (live dry-run & dispatch PASS).
- **Midtrans Sandbox Webhook (LIVE & PASS)**: Endpoint `https://berelax.alwaysdata.net/api/payments/midtrans/webhook` sudah disimpan di Midtrans Sandbox Dashboard (`Undip`) dan terverifikasi live (spoof `401`, webhook valid `200`, replay idempoten `200`, Firestore `paid`/`success`, keterlambatan tetap utuh).
- **Laboratorium Reguler FSM Undip & Lab Demo — Anywhere**: Lab reguler (`lab_ppk_cloud_a`, `lab_ppk_cloud_b`) berada di Gedung Departemen Informatika FSM Undip (`-7.048125, 110.440837`, OSM `way/313703685`, radius `100 m`). Tersedia `Lab Demo — Anywhere` (`lab_demo_anywhere`, server-side immutable `isDemo: true`) + tombol 1-klik **"Buat & Buka Sesi Demo Sekarang (WIB)"** untuk Asprak agar seluruh anggota dapat demo dari mana pun tanpa mengganggu statistik resmi.
- **Akun Demo Cloud `zerovaapp`**: `aslab.demo@praktiku.undip.ac.id`, `asisten.demo@praktiku.undip.ac.id`, `praktikan.demo@praktiku.undip.ac.id` (password dibagikan terpisah di luar Git).

---

## 7. Template Pesan WhatsApp untuk Anggota Kelompok

```text
Halo teman-teman Kelompok 10, update PraktiKu Pertemuan-9:

1. Repo resmi terbaru (sudah terintegrasi semua fitur + satelit + GPS):
   https://github.com/PPK2-D1-Kel10/Pertemuan-9 (branch main)

2. Link Web Bersama & Backend HTTPS (LIVE — Rp0):
   - Web     : https://praktiku-p9-kel10.web.app
   - Backend : https://berelax.alwaysdata.net/health

3. Akun Demo Cloud (password dibagikan terpisah):
   - Aslab     : aslab.demo@praktiku.undip.ac.id
   - Asprak    : asisten.demo@praktiku.undip.ac.id
   - Praktikan : praktikan.demo@praktiku.undip.ac.id

4. Fitur yang sudah LIVE & terverifikasi:
   - Login 3 peran Cloud, dashboard, jadwal, room booking, peta Standar & Satelit, presensi lokasi + denda otomatis, bulk/single insert Asprak, Gemini AI klasifikasi izin, Midtrans Sandbox Snap, dan kanal FCM Cloud + VAPID.
   - Catatan: EAS Build APK final sudah siap di eas.json (menunggu konfirmasi build), dan Payment Notification URL Midtrans Sandbox perlu disimpan di dashboard Midtrans Sandbox (https://berelax.alwaysdata.net/api/payments/midtrans/webhook).

5. Untuk pengembangan lokal:
   git checkout main && git pull origin main && npm ci && npm run demo:laptop
```

