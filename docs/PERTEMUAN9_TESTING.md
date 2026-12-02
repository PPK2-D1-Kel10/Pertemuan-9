# Laporan Pengujian & Verifikasi — Pertemuan 9 (Sprint 4)

Dokumen ini merangkum seluruh hasil pengujian aktual pada branch lokal `feature/sprint4-lab-payment` (`D:\Semester-5\Prak PPK\Pertemuan-9`) secara jujur, memisahkan secara tegas pengujian yang **PASS** (lokal/emulator/mock) dari item yang **BLOCKED** atau **NOT RUN** (Cloud/Live Midtrans/Perangkat Fisik).

---

## 1. Ringkasan Eksekutif Pengujian Otomatis

| Suite / Verifikasi | Perintah | Lingkup | Hasil Aktual | Status |
| :--- | :--- | :--- | :--- | :--- |
| **TypeScript Type Check** | `npx tsc --noEmit` | Seluruh `src/` | 0 error (`exit 0`) | **PASS** |
| **ESLint Static Analysis** | `npx eslint src` | Seluruh `src/` | 0 error (`exit 0`) | **PASS** |
| **Unit Test Pertemuan-9** | `npm run test:p9:unit` | Grace period boundary (`07:59:59`, `08:00:00`, `08:10:00`, `08:10:01`), integer Rupiah, periode Asia/Jakarta, 3 CSV templates & `papaparse`, Midtrans SHA-512 & monotonic mapper | **9 PASS, 0 FAIL** | **PASS** |
| **Regresi Validasi Lokasi (P8)** | `npm run test:location` | Haversine, radius, batas konservatif, akurasi, freshness, koordinat invalid | **11 PASS, 0 FAIL** | **PASS** |
| **Regresi Sprint 2 (P7)** | `npm run test:sprint2` | TC-01 s/d TC-30 (auth, role, session, attendance, recap, WIB, leave, AI fallback, rules) | **30 PASS, 0 FAIL** | **PASS** |
| **Regresi Demo State** | `npm run test:demo` | Validasi bersama, isolasi identitas, lifecycle sesi, anti-duplikat | **PASS (`exit 0`)** | **PASS** |
| **Firestore Security Rules (Emulator)** | `firebase --project zerovaapp emulators:exec --only "auth,firestore" "node scripts/test-p9-emulator-rules.cjs"` | 3-role RBAC (`aslab`/`asprak`/`praktikan`), blokir signup non-praktikan, kepemilikan lab, blokir client write ke `attendance`/`fineBills`/`payments`/`auditLogs`, privasi notifikasi, isolasi namespace lama (`/mahasiswa`, `/sprint2Data/app`, `/pertemuan8Data/app`) | **5 PASS, 0 FAIL** | **PASS** |
| **Backend E2E + Midtrans Mock (Emulator)** | `firebase --project zerovaapp emulators:exec --only "auth,firestore" "node scripts/test-p9-backend-e2e.cjs"` | `/health` no-secret, 3 Bulk CSV terpisah + invitation claim, exact grace `08:10:00` vs `08:10:01` + concurrency race, `excused_absence` + conflict `409`, transfer transaksional, Midtrans Mock idempotent + anti-tamper `400` + other-user `403`, webhook invalid sig `401` + `expire` retry + `settlement` + duplicate/out-of-order + attendance immutable + notifications | **9 PASS, 0 FAIL** | **PASS** |
| **Production Web Export** | `npx expo export --platform web` | 5 web bundles + 20 static routes (`/labs`, `/distribution`, `/finance`, `/bills`, `/bills/[billId]`, `/notifications`, `/attendance/[sessionId]`, dll.) | `Exported: dist` (`exit 0`) | **PASS** |

**Total Automated Test Cases Terverifikasi:** `9 + 11 + 30 + 5 + 9 = 64` test case + `test:demo`, `tsc`, `eslint`, dan `expo export --platform web` — **seluruhnya PASS (0 FAIL)**.

---

## 2. Daftar Item yang BLOCKED / NOT RUN (Belum Dieksekusi)

| Item | Status | Alasan Teknis / Menunggu Aksi User |
| :--- | :--- | :--- |
| **Deploy `firestore.rules` & `firestore.indexes.json` ke Cloud `zerovaapp`** | **BLOCKED (Menunggu Persetujuan)** | Sesuai aturan keamanan, tidak melakukan deploy ke Cloud `zerovaapp` sebelum disetujui user secara eksplisit. Backup rules aktif sudah disimpan di `docs/rules-backup/zerovaapp-pre-p9.rules`. |
| **Seed Data Demo 3 Role ke Cloud `zerovaapp`** | **BLOCKED (Menunggu Persetujuan & ADC)** | Menunggu persetujuan user & kredensial Firebase Admin SDK (`gcloud auth application-default login` atau `GOOGLE_APPLICATION_CREDENTIALS`). Untuk lokal tersedia `npm run seed:p9:emulator`. |
| **Transaksi Live Midtrans Snap Sandbox API** | **BLOCKED (Key Belum Diisi)** | `MIDTRANS_SERVER_KEY` di `.env.backend.local` masih kosong. Alur penuh telah diuji via isolated mock transport (`P9-E08`, `P9-E09`); siap langsung terhubung ke Sandbox sungguhan begitu Sandbox Server Key & Client Key diisi. |
| **Webhook Midtrans Publik (HTTPS dari server Midtrans)** | **BLOCKED (Butuh HTTPS Publik & Sandbox Key)** | Server lokal berjalan di `127.0.0.1:3003`. Memerlukan tunnel HTTPS atau deploy backend publik + konfigurasi Notification URL di Midtrans Sandbox Dashboard. |
| **Push Notification OS (FCM/APNs) & GPS Fisik Android/iOS** | **NOT RUN** | Pengujian berjalan di lingkungan Windows laptop (Web & Node.js Emulator). Notifikasi yang diimplementasikan adalah **persisten in-app Firestore** (real-time badge & kotak notifikasi); GPS fisik diuji lewat perangkat Android/iOS nyata saat demo/build. |
| **Push GitHub & EAS Build APK** | **BLOCKED (Menunggu Persetujuan)** | Commit disimpan lokal di branch `feature/sprint4-lab-payment`; push remote dan EAS Build menunggu persetujuan user. |

---

## 3. Rincian Test Case Utama Pertemuan-9

### A. Unit Test (`scripts/test-p9-unit.cjs` — 9/9 PASS)
- `P9-U01`: `07:59:59 WIB` (sebelum jadwal `08:00:00`) → `on_time`, denda `0`.
- `P9-U02`: `08:00:00 WIB` (tepat jam mulai) → `on_time`, denda `0`.
- `P9-U03`: `08:10:00 WIB` (tepat pada batas grace 10 menit) → `on_time`, denda `0`.
- `P9-U04`: `08:10:01 WIB` (terlambat 1 detik) → `late`, `lateSeconds = 1`, denda `5000`.
- `P9-U05`: Validasi integer Rupiah menolak desimal (`5000.5`) & negatif (`-100`).
- `P9-U06`: Batas periode `Asia/Jakarta` (`day`, `week`, `month`) konsisten.
- `P9-U07`: 3 template CSV terpisah (`laboratories`, `praktikan`, `asprak`) valid & siap diunduh.
- `P9-U08`: `papaparse` menangani koma di dalam kutip (`"Gedung E, Lt 2"`), baris kosong, invalid, edit perbaikan, dan duplikat.
- `P9-U09`: Mapping status Midtrans, SHA-512 signature, dan aturan monotonic non-downgrade.

### B. Security Rules Emulator (`scripts/test-p9-emulator-rules.cjs` — 5/5 PASS)
- `P9-R01`: Registrasi publik dilarang memakai role `aslab` atau `asprak` (hanya `praktikan`).
- `P9-R02`: Aslab 1 mengelola mata kuliah & lab miliknya; Aslab 2 dan Asprak diblokir mengubah lab tersebut.
- `P9-R03`: Client (`praktikan` & `asprak`) diblokir menulis langsung ke `attendance`, `fineBills`, `payments`, dan `auditLogs`.
- `P9-R04`: Notifikasi hanya bisa dibaca & ditandai `isRead` oleh penerima; `auditLogs` tidak bisa dihapus.
- `P9-R05`: Namespace lama (`/mahasiswa`, `/sprint2Data/app`, `/pertemuan8Data/app`) tetap utuh.

### C. Backend E2E Emulator (`scripts/test-p9-backend-e2e.cjs` — 9/9 PASS)
- `P9-E01`: `/health` aktif & bebas kebocoran secret.
- `P9-E02`: Bulk Insert 1 (Laboratorium) membuat 2 lab valid, menolak duplikat, memblokir non-Aslab.
- `P9-E03`: Bulk Insert 2 (Praktikan) & Bulk Insert 3 (Asprak) terpisah + claim invitation otomatis & aman.
- `P9-E04`: Presensi tepat pada batas grace (`08:10:00 WIB`) → `on_time`, tanpa tagihan.
- `P9-E05`: Terlambat 1 detik (`08:10:01 WIB`) + 2 request bersamaan (`Promise.all`) → tepat 1 `attendance`, 1 `fineBills` Rp5.000, 1 `notifications`.
- `P9-E06`: Review izin disetujui → `excused_absence` tanpa denda; konflik izin jika sudah presensi ditolak `409`.
- `P9-E07`: Perpindahan Praktikan transaksional ke Lab B menjaga riwayat presensi & tagihan lama di Lab A tetap utuh.
- `P9-E08`: Midtrans Mock Create Snap idempotent (pending orderId sama), menolak manipulasi nominal (`400`), menolak bayar tagihan user lain (`403`).
- `P9-E09`: Webhook Midtrans menolak invalid signature (`401`), memproses `expire` → `failed` + retry → `settlement` → `success` + mengabaikan duplikat & `pending` out-of-order + menjaga status presensi tetap `late` + membuat notifikasi deduplicated.
