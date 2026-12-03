# PraktiKu — Manajemen Laboratorium, Presensi Lokasi, FCM & Midtrans Sandbox (Pertemuan 9 / Sprint 4)

Repository resmi Kelompok 10 PPK2-D1: `https://github.com/PPK2-D1-Kel10/Pertemuan-9`.

- **Shared Web (LIVE — Rp0):** https://praktiku-p9-kel10.web.app
- **Backend HTTPS (LIVE — alwaysdata Free Rp0):** https://berelax.alwaysdata.net (`/health`)
- **Firebase Cloud:** `zerovaapp` (namespace `/pertemuan9Data/app`, namespace lama 100% utuh)
- **Laboratorium Reguler FSM Undip:** `lab_ppk_cloud_a` & `lab_ppk_cloud_b` pada `-7.048125, 110.440837` (OpenStreetMap `way/313703685`, radius `100 m`)
- **Mode Simulasi Bebas Lokasi:** `Lab Demo — Anywhere` (`lab_demo_anywhere`, server-side immutable `isDemo: true`, tombol 1-klik **"Buat & Buka Sesi Demo Sekarang (WIB)"** untuk Asprak, terpisah dari statistik resmi)
- **Android APK Preview (EAS Cloud Rp0):** `com.ppk2d1kel10.praktikupertemuan9` — lihat [docs/PHYSICAL_ANDROID_TEST_GUIDE.md](./docs/PHYSICAL_ANDROID_TEST_GUIDE.md) & GitHub Releases

**PraktiKu** adalah aplikasi manajemen praktikum lintas platform (**Web, Android, iOS**) berbasis **Expo Router + React Native + TypeScript**, **Firebase Cloud (`zerovaapp`)** namespace `/pertemuan9Data/app`, **Backend Node.js (`firebase-admin`)**, **OpenStreetMap + Leaflet**, **Firebase Cloud Messaging (FCM)**, **Gemini AI Free Tier**, dan **Midtrans Snap Sandbox**.

---

## Fitur Utama (Sprint 1–4 + Final Improvement)

1. **3 Role Terintegrasi (RBAC Cloud)**:
   - **Aslab**: kelola mata kuliah & laboratorium, kalibrasi titik GPS lab lewat **peta interaktif OSM**, atur radius/akurasi/grace period/denda, jalankan **3 Bulk Insert CSV terpisah** (Laboratorium, Praktikan, Asprak) + Single Insert, perpindahan transaksional antar lab, serta Dashboard KPI & Keuangan real-time (dengan filter tanggal WIB).
   - **Asprak**: buat/edit/buka/tutup sesi dengan **validasi Room Booking anti-bentrok**, rekap presensi real-time, serta review izin (`approved` -> `excused_absence` tanpa denda).
   - **Praktikan**: lihat jadwal sesuai keanggotaan lab aktif (`labMemberships`), presensi berbasis lokasi dengan **peta interaktif OpenStreetMap**, ajukan izin (dibantu klasifikasi Gemini Free Tier non-PII), terima notifikasi real-time + push FCM, dan bayar denda via **Midtrans Snap Sandbox**.
2. **Real Firebase Cloud Messaging (FCM) + Persistent Outbox**:
   - Web (`firebase/messaging` + `/firebase-messaging-sw.js` + VAPID key, user-gesture permission) & Android (`expo-notifications` native FCM device token + channel `praktiku-default`).
   - Backend device registry per UID (multi-device, reassign otomatis saat ganti akun, pencabutan token saat logout), persistent `notificationOutbox`, deduplikasi idempoten, bounded retry, pembersihan token invalid otomatis, dan strict recipient filtering untuk 11 event bisnis.
3. **Cross-Platform Interactive Map — Standar & Satelit (Rp0, Tanpa Google Maps Berbayar)**:
   - Web & Android/iOS mendukung toggle **Peta Standar (OpenStreetMap)** dan **Satelit (Esri World Imagery — integrasi kontribusi `Izayunus13` PR #3)** lengkap dengan atribusi resmi, zoom/pan, marker Lab & Praktikan, lingkaran radius, lingkaran akurasi GPS, Fokus Lab/Saya/Lihat Semua, dan Aslab click-to-pick.
4. **Pengambilan GPS Ketat & Diagnostik Lokasi Akurat**:
   - Mengumpulkan fix GPS hingga maks **20 detik** dengan early stop `<= 20 m`, menolak **Android mock location (fake GPS)**, menolak fix tanpa akurasi valid, dan membersihkan listener otomatis saat unmount/timeout.
   - Membedakan secara tegas: `Dalam Radius`, `Di Luar Radius`, `Akurasi Tidak Mencukupi`, `Lokasi Belum Tersedia`, `Sesi Belum Dibuka`, `Sesi Sudah Ditutup`, dan `Backend Tidak Tersedia`.
   - Deteksi koordinat tertukar (Lat/Lon Indonesia) dan peringatan kalibrasi bila lab masih memakai titik contoh Jakarta.

---

## Quick Start (Lokal / Demo Laptop)

```bash
npm install
cp .env.example .env
# Isi konfigurasi publik Firebase pada .env (JANGAN simpan secret backend di .env)
```

Menjalankan backend Pertemuan-9 (`:3003`) dan Expo Web (`:8083`):

```bash
npm run demo:laptop
```

---

## Skrip Pengujian & Build

| Perintah | Deskripsi |
| :--- | :--- |
| `npx tsc --noEmit` | Pemeriksaan tipe TypeScript ketat |
| `npx eslint src` | Linting kode sumber (Expo + React Compiler rules) |
| `npm run test:p9:unit` | Unit test grace period, integer Rupiah, periode WIB, 3 Bulk CSV, Midtrans mapper |
| `npm run test:location` | Unit test Haversine & validasi lokasi (11 kasus) |
| `npm run test:booking` | Unit test room booking & validasi waktu WIB |
| `npm run test:p9:emulator` | Emulator Firestore Security Rules (3 role, `deviceTokens`, `notificationOutbox`, isolasi namespace lama) |
| `npm run test:p9:backend` | E2E Backend (bulk CSV, transfer, denda, excused absence, Midtrans mock, webhook SHA-512) |
| `npm run test:p9:final` | E2E Final Improvements (FCM multi-device, account switch, logout unregister, retry, dedup, Asprak insert, location diagnostics) |
| `npm run build:web` | Export produksi statis Expo Web ke `dist/` (menyertakan `dist/firebase-messaging-sw.js`) |

---

## Dokumentasi Lengkap

- [ARSITEKTUR.md](./ARSITEKTUR.md) — Arsitektur sistem, Mermaid diagrams, ERD, RBAC, FCM, Map, dan Q&A teknis.
- [DEMO.md](./DEMO.md) — Panduan demo lengkap 3 role (Aslab, Asprak, Praktikan).
- [docs/FCM_SETUP.md](./docs/FCM_SETUP.md) — Konfigurasi Web Push VAPID, IAM `Firebase Cloud Messaging API Admin`, dan Android FCM.
- [docs/LAB_LOCATION_GUIDE.md](./docs/LAB_LOCATION_GUIDE.md) — Panduan kalibrasi titik laboratorium & troubleshooting akurasi lokasi.
- [docs/SHARED_WEB_AND_DEPLOY.md](./docs/SHARED_WEB_AND_DEPLOY.md) — Deploy Firebase Hosting dedicated site (`praktiku-p9-kel10`) & Backend Rp0 (Render Manual Free / Docker).
- [docs/TEAM_SETUP.md](./docs/TEAM_SETUP.md) — Panduan setup cepat untuk seluruh anggota kelompok.
- [docs/PERTEMUAN9_TESTING.md](./docs/PERTEMUAN9_TESTING.md) — Matriks pengujian jujur (Unit, Emulator, Web Build, Cloud, Physical Android).
- [docs/FINAL_IMPROVEMENT_CHANGELOG.md](./docs/FINAL_IMPROVEMENT_CHANGELOG.md) — Ringkasan tindak lanjut masukan presentasi 2 Desember 2026.
