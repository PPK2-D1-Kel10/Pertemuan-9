# Pull Request — Pertemuan 9 (Sprint 4): 3-Role Lab Management, Bulk CSV, Fine & Midtrans Sandbox

- **Branch**: `feature/sprint4-lab-payment`
- **Base Commit**: `edbe6a7` (Pertemuan-8)
- **Namespace Firestore Baru**: `/pertemuan9Data/app` (namespace lama `/mahasiswa`, `/users`, `/sprint2Data/app`, `/pertemuan8Data/app` 100% utuh)

---

## Ringkasan Perubahan Utama

### 1. Sistem 3 Role RBAC (`aslab`, `asprak`, `praktikan`)
- Pemisahan penuh antara **Aslab** (pemilik mata kuliah & lab), **Asprak** (pengelola sesi & review izin lab tertugas), dan **Praktikan** (peserta praktikum).
- Penegakan RBAC pada frontend (`AuthContext.tsx`, `UI.tsx`), backend (`firebaseAdminBackend.cjs`), dan `firestore.rules`.
- Registrasi publik dikunci ketat hanya untuk `praktikan`; role lama `'asisten'` dinormalisasi ke `'asprak'` khusus di namespace Pertemuan-9.

### 2. Manajemen Laboratorium, Policy Snapshot & 3 Bulk Insert CSV Terpisah
- Layar Aslab (`/labs`, `/distribution`, `/finance`, Dashboard KPI) dengan tombol **"Gunakan Lokasi Saya sebagai Titik Laboratorium"**, konfigurasi `gracePeriodMinutes`, dan `lateFineAmount` (integer Rupiah, berlabel contoh kebijakan demo).
- Pembekuan `policySnapshot` saat sesi dibuka (`openSession`) agar perubahan kebijakan lab tidak mengubah sesi berjalan.
- **3 Bulk Insert CSV terpisah** (`laboratories`, `praktikan`, `asprak`) berbasis `papaparse` dengan unduh template UTF-8 BOM, upload, preview scrollable, edit inline baris invalid, Accept/Deny/Accept All Valid/Reset, serta sistem `invitations` aman (tanpa password default bersama).
- Perpindahan Praktikan antar lab secara **transaksional** (`db.runTransaction`) yang menjaga seluruh histori presensi & tagihan lama tetap utuh.

### 3. Presensi Lokasi + Server-Time Grace Period + Denda Otomatis & Excused Absence
- Validasi GPS Pertemuan-8 (Haversine, akurasi, freshness, batas konservatif) dipertahankan 100%.
- Evaluasi keterlambatan berbasis **waktu server** (`<= deadline` tepat waktu, `> deadline` terlambat) dalam transaksi ACID tunggal bersama pembuatan `fineBills` deterministik anti-duplikat dan `notifications`.
- Review izin melalui backend (`POST /api/leaves/review`) menghasilkan `excused_absence` tanpa denda dan menolak konflik `409` jika presensi sudah ada.

### 4. Midtrans Snap Sandbox, Verified Webhook & Notifikasi Persisten
- Endpoint backend `POST /api/payments/create`, `GET /api/payments/:orderId/status`, dan `POST /api/payments/midtrans/webhook`.
- Verifikasi SHA-512 (`timingSafeEqual`) + double-check Midtrans Get Status API + verifikasi `gross_amount` + aturan monotonic non-downgrade & handling refund/expire/retry.
- Koleksi `notifications` persisten + badge unread di Header + mark read / mark all read + navigasi ke `/bills/[billId]`.

---

## Bukti Verifikasi Otomatis

- `npx tsc --noEmit`: **PASS (0 error)**
- `npx eslint src`: **PASS (0 error)**
- `npm run test:p9:unit`: **9/9 PASS**
- `npm run test:location`: **11/11 PASS**
- `npm run test:sprint2`: **30/30 PASS**
- `npm run test:demo`: **PASS**
- `test-p9-emulator-rules.cjs` (Firebase Emulator): **5/5 PASS**
- `test-p9-backend-e2e.cjs` (Firebase Emulator + Midtrans Mock): **9/9 PASS**
- `npx expo export --platform web`: **PASS (20 static routes exported)**

---

## Catatan Deployment & Keamanan
- Tidak ada API key, password, token, atau kredensial rahasia di dalam commit.
- Deployment `firestore.rules` & `firestore.indexes.json` ke Cloud `zerovaapp` serta pengujian transaksi Midtrans Sandbox live menunggu persetujuan dan pengisian kredensial lokal user.
