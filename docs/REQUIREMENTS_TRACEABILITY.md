# Complete Requirements Traceability Matrix (Sprint 1–4)

Baseline: `PPK2-D1-Kel10/Pertemuan-9` (`main` `355a390` + PR #5 `fix/final-demo-stabilization`)
Live Shared Web: `https://praktiku-p9-kel10.web.app` | Live Backend: `https://berelax.alwaysdata.net` | Firebase: `zerovaapp` (`/pertemuan9Data/app`)

## Sprint 1 — Autentikasi, RBAC, Manajemen Lab, Bulk CSV, & Jadwal Ruangan

| ID | Subrequirement | Role | Screen / Route | API / Service | Firestore | Status | Evidence |
|---|---|---|---|---|---|---|---|
| S1-01 | Registrasi akun Praktikan & login Firebase Auth | All | `/`, `/register` | Firebase Auth, `AuthContext` | `users` | **PASS** | 3-role live isolated browser login PASS (`aslab`, `asprak`, `praktikan`). |
| S1-02 | RBAC ketat 3 role (`aslab`, `asprak`, `praktikan`) & proteksi rute/data | All | All routes | `firestore.rules`, `AuthContext` | All collections | **PASS** | Rules ketat dipertahankan tanpa pelonggaran; 0 `permission-denied` pada 19 rute. |
| S1-03 | CRUD Mata Kuliah & Laboratorium (kapasitas, radius, akurasi, grace period, nominal denda) | Aslab | `/labs` | `/api/aslab/labs`, `labService.ts` | `courses`, `labs`, `auditLogs` | **PASS** | Live `/labs` PASS; validasi nominal Rupiah integer (`P9-U05`). |
| S1-04 | Koordinat lab reguler di Departemen Informatika FSM Undip Tembalang | Aslab, Praktikan | `/labs`, `/attendance/[sessionId]` | `labs` docs | `labs` | **PASS** | Seluruh lab reguler Cloud menggunakan titik FSM Undip Tembalang. |
| S1-05 | **Bulk Insert 1 (Laboratorium)** terpisah hingga penyimpanan Firestore | Aslab | `/labs` | `BulkCsvImportPanel` + `bulkImportLaboratories` | `labs` | **PASS** | UI `Bulk Insert 1` terverifikasi live + unit test template/parser (`P9-U07`, `P9-U08`). |
| S1-06 | **Bulk Insert 2 (Praktikan)** terpisah hingga penyimpanan Firestore | Aslab | `/distribution` | `BulkCsvImportPanel` + `bulkImportPraktikan` | `labMemberships`, `users` | **PASS** | UI `Bulk Insert 2` terverifikasi live + unit test (`P9-U07`, `P9-U08`). |
| S1-07 | **Bulk Insert 3 (Asprak)** terpisah hingga penyimpanan Firestore | Aslab | `/distribution` | `BulkCsvImportPanel` + `bulkImportAsprak` | `labMemberships`, `users` | **PASS** | UI `Bulk Insert 3` terverifikasi live + unit test (`P9-U07`, `P9-U08`). |
| S1-08 | Preview CSV interaktif: edit cell, lengkapi kolom kurang, Accept/Deny per baris, deteksi duplikat | Aslab | `/labs`, `/distribution` | `BulkCsvImportPanel.tsx`, `csvBulkImport.ts` | — | **PASS** | `revalidateBulkRows`, `handleRowDecision`, `handleCellChange` terverifikasi + `P9-U08` PASS. |
| S1-09 | Distribusi & perpindahan praktikan antar lab reguler tanpa merusak histori / membership Demo | Aslab | `/distribution` | `/api/aslab/student-membership` (`aslabOperations.cjs`) | `labMemberships`, `auditLogs` | **PASS** | **P0-01A Fixed**: transfer lintas tipe `regular` ↔ `demo` diblokir HTTP 400. |
| S1-10 | Booking ruangan & pencegahan bentrok jadwal pada lab & waktu yang sama | Asprak | `/schedule` | `roomUnavailable`, `validateBooking`, `saveBookedSession` | `sessions` | **PASS** | `npm run test:booking` PASS + **P1-04 Fixed** (`roomUnavailable` arg order & full-day scan). |
| S1-11 | Pembuatan, edit, buka, tutup, & hapus sesi praktikum oleh Asprak | Asprak | `/schedule`, `/detail` | `sessionService.ts` | `sessions` | **PASS** | Live UI E2E klik `Buat & Buka Sesi Demo` dan `Tutup Presensi` PASS. |
| S1-12 | Tombol 1-klik **Buat & Buka Sesi Demo Sekarang (WIB)** bebas bentrok | Asprak | `/schedule` (`AssistantSessionScreen`) | `handleQuickStartDemoSession` | `sessions` | **PASS** | **P1-01 & P1-04 Fixed**: otomatis lewati slot padat & buat `Sesi Demo Anywhere (06:14 WIB)` via UI. |

## Sprint 2 — Presensi GPS, Peta, Mode Demo Anywhere, & Rekap Real-Time

| ID | Subrequirement | Role | Screen / Route | API / Service | Firestore | Status | Evidence |
|---|---|---|---|---|---|---|---|
| S2-01 | Validasi lokasi GPS (Haversine radius & batas akurasi) di server | Praktikan | `/attendance/[sessionId]` | `/api/attendance/check-in` (`attendanceFineValidator.cjs`) | `attendance` | **PASS (API/Unit)** / **NOT RUN (GPS HP Fisik)** | `npm run test:gps` 7/7 PASS; uji sensor GPS HP fisik di FSM Undip: **NOT RUN**. |
| S2-02 | Peta interaktif standar & satelit + lingkaran radius laboratorium | Aslab, Praktikan | `/labs`, `/attendance/[sessionId]` | `LabMapView` (Leaflet Web / Maps) | `labs` | **PASS** | Peta standar/satelit & radius aktif di Web tanpa overflow mobile/desktop. |
| S2-03 | Mode **Lab Demo — Anywhere** immutable per sesi (`policySnapshot.isDemo`) | All | `/schedule`, `/attendance/[sessionId]` | `sessionService.ts`, `attendanceFineValidator.cjs` | `sessions`, `attendance` | **PASS** | `/health` mengonfirmasi `demoAnywhereImmutable: true`; check-in bebas lokasi via UI PASS. |
| S2-04 | Anti-presensi ganda pada sesi yang sama | Praktikan | `/attendance/[sessionId]` | `/api/attendance/check-in` | `attendance` | **PASS** | Dokumen deterministik `${sessionId}_${studentUid}` menolak check-in ulang. |
| S2-05 | Isolasi data Demo dari statistik resmi + filter `Semua / Reguler / Mode Demo` | Asprak, Aslab | `/history`, `/home` | `AttendanceRecapScreen.tsx`, `AslabDashboardScreen.tsx` | `attendance`, `sessions` | **PASS** | Filter mode terpisah aktif & terverifikasi live. |
| S2-06 | Rekap kehadiran Asprak real-time tanpa reload (Terdaftar, Hadir, Tepat Waktu, Terlambat, Izin, Belum Hadir) | Asprak | `/history`, `/detail`, `/home` | `subscribeLabAttendance(activeLabIds)` | `attendance`, `labMemberships` | **PASS** | **P0-02 Fixed**: Live `REG-002` (`2264ms`) & UI E2E (`asprakRecapSynced: true`, `detailUI: true`). |
| S2-07 | Histori presensi Praktikan persisten setelah login ulang | Praktikan | `/history` | `subscribeStudentAttendance` | `attendance` | **PASS** | Terverifikasi di Firestore Cloud & live `/history` (`textLen: 1614`, 0 error). |
| S2-08 | Filter dashboard & riwayat berdasarkan periode **Hari Ini / Minggu Ini / Bulan Ini** (WIB) | Aslab, Praktikan | `/home`, `/finance`, `/history` | `AslabDashboardScreen`, `AslabFinanceScreen`, `AttendanceHistoryScreen` | `attendance`, `fineBills` | **PASS** | Live UI klik `Hari Ini / Minggu Ini / Bulan Ini` PASS (`ASLAB_FILTERS_UI: true/true/true`) + `P9-U06`. |

## Sprint 3 — Pengajuan Izin, Gemini AI, & Denda Keterlambatan

| ID | Subrequirement | Role | Screen / Route | API / Service | Firestore | Status | Evidence |
|---|---|---|---|---|---|---|---|
| S3-01 | Pengajuan izin praktikan & persetujuan/penolakan Asprak real-time | Praktikan, Asprak | `/leave` | `leaveService.ts` | `leaveRequests` | **PASS** | Real-time listener aktif untuk Praktikan & Asprak tanpa permission error. |
| S3-02 | Klasifikasi alasan izin otomatis dengan Gemini AI Free Tier + fallback anti-stuck | Praktikan, Asprak | `/leave` | `/api/ai/classify-leave` (`geminiClassifierP9.cjs`) | `leaveRequests` | **PASS** | **P1-02 Fixed**: `/health` `geminiConnected: true` (`gemini-3.5-flash-lite`), 3-model fallback + status `failed` eksplisit. |
| S3-03 | Perhitungan keterlambatan vs `gracePeriodMinutes` tepat hingga detik | Praktikan | `/attendance/[sessionId]` | `attendanceFineValidator.cjs` | `attendance` | **PASS** | `P9-U01` s.d. `P9-U04` PASS (`08:10:00` on_time, `08:10:01` late + Rp5.000). |
| S3-04 | Pembuatan tagihan denda atomik saat check-in terlambat | Praktikan, Aslab | `/bills`, `/finance` | `/api/attendance/check-in` | `fineBills`, `attendance` | **PASS** | Atomic Firestore transaction di backend + unit test PASS. |

## Sprint 4 — Midtrans Sandbox, Notification Center, FCM, & APK Cloud

| ID | Subrequirement | Role | Screen / Route | API / Service | Firestore | Status | Evidence |
|---|---|---|---|---|---|---|---|
| S4-01 | Pembuatan transaksi pembayaran denda via Midtrans Snap Sandbox | Praktikan | `/bills`, `/bills/[billId]` | `/api/payments/midtrans/create-transaction` | `paymentTransactions`, `fineBills` | **PASS** | `/health` `midtransConnected: true` (`sandbox`), tagihan `bill_demo_sandbox_20261208` siap demo. |
| S4-02 | Verifikasi webhook Midtrans (SHA-512 signature + authoritative server status + monotonic non-downgrade) | Backend | `/api/payments/midtrans/webhook` | `midtransPaymentService.cjs` | `paymentTransactions`, `fineBills`, `auditLogs` | **PASS** | `/health` `webhookConfigured: true`, `midtransAuthoritativeSignature: true`, `P9-U09` PASS. |
| S4-03 | Pembayaran lunas tidak mengubah status keterlambatan (`late`) pada presensi | Backend, Aslab | `/finance`, `/history` | `midtransPaymentService.cjs` | `fineBills`, `attendance` | **PASS** | Webhook hanya mengupdate `fineBills` & `paymentTransactions`, tidak menyentuh `attendance`. |
| S4-04 | Notifikasi status transaksi pembayaran: `pending`, `success`, dan `failed` | Praktikan | `/notifications` | `midtransPaymentService.cjs`, `NotificationsScreen.tsx` | `notifications` | **PASS** | **P1-03 Fixed**: `payment_pending`, `payment_success`, dan `payment_failed` lengkap & uploaded ke alwaysdata. |
| S4-05 | Notification Center real-time: unread badge, mark as read, mark all read, & deep link | All | `/notifications` | `NotificationsScreen.tsx`, `notificationService.ts` | `notifications` | **PASS** | **P0-01B & P1-05 Fixed**: Live `REG-001` (`8141ms`) & UI E2E (`9740ms`) PASS tanpa reload. |
| S4-06 | Push Notification FCM (Web VAPID & Android Native) | All | `/notifications` | `/api/notifications/register-device`, FCM Admin SDK | `userDevices`, `notificationOutbox` | **PARTIAL** | Backend `fcmAdminReady: true` & Web Notification Center PASS; push tray HP Android fisik: **NOT RUN**. |
| S4-07 | Build Android APK Cloud via EAS Build (budget Rp0) | All | APK V5 | `eas.json` (`versionCode: 5`, commit `355a390`) | — | **PARTIAL** | APK V5 kompatibel untuk Praktikan; perbaikan UI Asprak ada di Shared Web (APK V6 siap build setelah approval). |
| S4-08 | Audit UI/UX responsif Mobile (390px) & Desktop (1280px) seluruh halaman 3 role | All | 19 routes (3 roles) | Live Chrome CDP Viewport Audit | — | **PASS** | **0/19** overflow desktop (`1280/1280`), **0/19** overflow mobile (`390/390`), **0** `permission-denied`, **0** `NaN`. |
