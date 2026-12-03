# Arsitektur Aplikasi PraktiKu — Pertemuan 9 (Sprint 4)

Dokumen ini menjadi pegangan teknis untuk presentasi dan tanya jawab coding **Pertemuan-9 / Sprint 4** aplikasi **PraktiKu** (Manajemen Laboratorium 3 Role, 3 Bulk Insert CSV Terpisah, Perpindahan Peserta Transaksional, Presensi Lokasi + Grace Period & Denda Otomatis, Pembayaran Midtrans Snap Sandbox, serta Notifikasi Persisten).

Seluruh nama file, fungsi, koleksi Firestore, nomor baris, dan hasil uji pada dokumen ini diambil langsung dari source code aktual repository resmi `PPK2-D1-Kel10/Pertemuan-9`.

> **Deployment Produksi (Rp0):** Shared Web live di `https://praktiku-p9-kel10.web.app` (Firebase Hosting Spark site `praktiku-p9-kel10`), Backend HTTPS live di `https://berelax.alwaysdata.net` (alwaysdata Free, dependensi minimal `firebase-admin`, secret di luar `www/`), Firebase Cloud `zerovaapp` (`/pertemuan9Data/app`), laboratorium reguler di Gedung Departemen Informatika FSM Undip (`-7.048125, 110.440837`, OSM `way/313703685`), mode simulasi server-side `Lab Demo — Anywhere` (`lab_demo_anywhere`, immutable `isDemo: true`, tombol 1-klik WIB), dan Android APK Preview (`com.ppk2d1kel10.praktikupertemuan9`, `google-services.json`, `versionCode >= 5`).

---

## 1. Gambaran Umum & Evolusi Sprint

### 1.1 Tujuan Aplikasi PraktiKu (Sprint 4)
**PraktiKu** adalah aplikasi manajemen praktikum berbasis Expo (React Native + Web), Firebase (Auth + Cloud Firestore), backend Node.js (`firebase-admin`), Midtrans Snap Sandbox, dan Gemini Free Tier. Pada Sprint 4, sistem diperluas dari 2 peran menjadi **3 peran penuh (RBAC)** agar mencerminkan struktur praktikum sebenarnya:

1. **Aslab (Asisten Laboratorium)** — pemilik mata kuliah & laboratorium, pengatur titik GPS/radius/akurasi/grace period/nominal denda, pelaksana 3 Bulk Insert CSV terpisah, pengelola distribusi & perpindahan peserta antar lab, serta pemantau dashboard KPI dan keuangan denda.
2. **Asprak (Asisten Praktikum)** — pengelola operasional sesi praktikum pada lab yang ditugaskan (buka/tutup sesi, rekap presensi real-time, persetujuan/penolakan izin). Tidak bisa mengubah konfigurasi lab, tidak bisa memindahkan peserta, dan tidak bisa menandai tagihan sebagai lunas.
3. **Praktikan (Mahasiswa)** — peserta praktikum yang melakukan presensi berbasis lokasi GPS, mengajukan izin, menerima notifikasi tagihan/pembayaran persisten, membayar denda keterlambatan via Midtrans Snap Sandbox, dan melihat riwayat presensi serta pembayaran pribadi.

### 1.2 Perbandingan Pertemuan-7 → Pertemuan-8 → Pertemuan-9

| Aspek | Pertemuan-7 (Sprint 2) | Pertemuan-8 (SRS-01) | Pertemuan-9 (Sprint 4) |
| :--- | :--- | :--- | :--- |
| Namespace Firestore | `/sprint2Data/app` | `/pertemuan8Data/app` | `/pertemuan9Data/app` (namespace lama 100% utuh) |
| Model Role (RBAC) | 2 role (`asisten`, `praktikan`) | 2 role (`asisten`, `praktikan`) | **3 role** (`aslab`, `asprak`, `praktikan`) dengan migrasi aman `'asisten' → 'asprak'` di P9 |
| Manajemen Lab & Kebijakan | Kelas dasar | Koordinat lab di kelas (`radiusMeters`, `maxAccuracyMeters`) | Entitas `courses` & `laboratories` dengan `gracePeriodMinutes`, `lateFineAmount` (integer Rupiah), & `policySnapshot` beku saat sesi `open` |
| Input Data Massal | Manual satu per satu | Manual satu per satu | **3 Bulk CSV Insert terpisah** (Laboratorium, Praktikan, Asprak) memakai `papaparse`, template UTF-8 BOM, preview editable Accept/Deny/Edit, & alur `invitations` |
| Distribusi Peserta | Enrollment manual | Enrollment manual | Perpindahan Praktikan antar lab **transaksional** (riwayat lama utuh) + penugasan/pencabutan Asprak |
| Presensi & Denda | Presensi manual | Presensi GPS Haversine + batas konservatif + backend token | GPS Haversine + **server-time grace period** (`<= deadline` tepat waktu, `> deadline` terlambat) + **tagihan denda otomatis non-duplikat** |
| Izin (`excused_absence`) | Status izin + Gemini | Status izin + Gemini | Review izin via backend (`POST /api/leaves/review`) → `excused_absence` tanpa denda + proteksi konflik `409` |
| Pembayaran | Belum ada | Belum ada | **Midtrans Snap Sandbox**, endpoint status + **verified SHA-512 webhook** + double-check Get Status API |
| Notifikasi | Belum ada | Belum ada | Koleksi `notifications` persisten + badge unread di Header + mark read / mark all read + deep link ke detail tagihan |
| Port Demo Laptop | Web `8081`, Backend `3001` | Web `8082`, Backend `3002` | Web `8083`, Backend `3003` |

> **Catatan Kebijakan Demo:** Nilai default `gracePeriodMinutes = 10` menit dan `lateFineAmount = Rp5.000` adalah **contoh kebijakan demo** yang dapat diubah Aslab pada tiap laboratorium, bukan kebijakan resmi kampus. Koordinat laboratorium default hanyalah placeholder dan wajib disesuaikan menggunakan tombol **"Gunakan Lokasi Saya sebagai Titik Laboratorium"** saat demonstrasi.

### 1.3 Catatan Ambiguitas Wording PDF Soal (Perpindahan Peserta)
Pada instruksi soal terdapat variasi redaksi terkait perpindahan peserta antar lab (`Aslab` vs `Asprak`). Berdasarkan pemisahan kewenangan 3 role yang aman:
- **Aslab** adalah pengelola seluruh lab di bawah mata kuliah miliknya; Aslab **tidak dipindahkan** sebagai anggota lab (role `aslab` diblokir dari endpoint transfer).
- **Praktikan** dapat dipindahkan oleh Aslab dari Lab A ke Lab B dalam mata kuliah yang sama secara **transaksional** (`labMemberships` lama di-nonaktifkan `transferred`, membership baru di Lab B aktif, dan seluruh dokumen `attendance`, `fineBills`, `payments`, `sessions` lama **tidak diubah/dihapus**).
- **Asprak** dapat ditugaskan ke satu atau lebih lab (dan dipindahkan/dicabut dari lab tertentu) oleh Aslab pemilik lab.

---

## 2. Diagram Arsitektur & Alur Sistem

### 2.1 Arsitektur Sistem End-to-End

```mermaid
flowchart LR
  subgraph Client["Expo App (Web :8083 / Android / iOS)"]
    UI["UI 3 Role\nAslab | Asprak | Praktikan"]
    AuthCtx["AuthContext\nFirebase Auth Client"]
    Services["Firestore & HTTP Services\n(lab, session, attendance,\nleave, payment, notification)"]
  end

  subgraph Backend["Backend Node.js P9 (127.0.0.1:3003)"]
    Server["p9-backend-server.cjs\nCORS, Rate-Limit, Auth Bearer"]
    AslabOps["aslabOperations.cjs\n3 Bulk CSV, Transfer, Claim Invite"]
    AttMod["attendanceFineValidator.cjs\nHaversine + Server Clock + Atomic Bill"]
    LeaveMod["leaveApprovalHandler.cjs\nExcused Absence + Conflict 409"]
    PayMod["midtransPaymentService.cjs\nSnap Create, Get Status, Webhook SHA-512"]
    GeminiMod["geminiClassifierP9.cjs\nFree Tier Classifier (No PII)"]
  end

  subgraph Cloud["Firebase & External APIs"]
    FAuth["Firebase Auth\n(zerovaapp / Emulator)"]
    FS["Cloud Firestore\n/pertemuan9Data/app/*"]
    Midtrans["Midtrans Snap Sandbox API\n& Core Get Status API"]
    Gemini["Gemini API Free Tier"]
  end

  UI --> AuthCtx --> FAuth
  UI --> Services
  Services -- "Realtime onSnapshot\n(Read & Allowed Writes)" --> FS
  Services -- "HTTPS/HTTP + Bearer ID Token" --> Server
  Server --> AslabOps & AttMod & LeaveMod & PayMod & GeminiMod
  AslabOps & AttMod & LeaveMod & PayMod & GeminiMod -- "firebase-admin\n(ACID Transactions)" --> FS
  PayMod -- "Create Snap & Get Status" --> Midtrans
  Midtrans -. "POST /api/payments/midtrans/webhook\n(SHA-512 Verified)" .-> Server
  GeminiMod -- "Alasan Izin Saja" --> Gemini
```

### 2.2 Entity-Relationship Diagram (Firestore `/pertemuan9Data/app`)

```mermaid
erDiagram
  users ||--o{ courses : "ownerAslabId"
  courses ||--o{ laboratories : "courseId"
  laboratories ||--o{ labMemberships : "labId"
  users ||--o{ labMemberships : "userId"
  laboratories ||--o{ invitations : "labId"
  laboratories ||--o{ sessions : "labId"
  sessions ||--o{ attendance : "sessionId"
  users ||--o{ attendance : "studentUid"
  sessions ||--o{ leaveRequests : "sessionId"
  attendance ||--o| fineBills : "attendanceId (jika late)"
  fineBills ||--o{ payments : "billId"
  users ||--o{ notifications : "userId"
  users ||--o{ auditLogs : "actorUid"

  users {
    string uid PK
    string email
    string name
    string role "aslab | asprak | praktikan"
    string nim
  }
  laboratories {
    string id PK
    string labCode UK
    string courseId FK
    number latitude
    number longitude
    number radiusMeters
    number maxAccuracyMeters
    number gracePeriodMinutes
    int lateFineAmount
    string ownerAslabId FK
  }
  sessions {
    string id PK
    string labId FK
    string status "scheduled | open | closed"
    string scheduledStartAt
    object policySnapshot "Beku saat sesi open"
  }
  attendance {
    string id PK "sessionId_studentUid"
    string attendanceStatus "present | excused_absence"
    string punctualityStatus "on_time | late | excused"
    int lateSeconds
    string fineBillId
  }
  fineBills {
    string id PK "bill_sessionId_studentUid"
    int amount "Integer Rupiah"
    string status "unpaid | paid | void"
    string activeOrderId
  }
  payments {
    string id PK "orderId"
    string billId FK
    int grossAmount
    string status "pending | success | failed"
    string midtransTransactionStatus
  }
  notifications {
    string id PK "notif_eventKey"
    string userId FK
    string type "bill_created | payment_success | payment_failed"
    boolean isRead
  }
```

### 2.3 Alur Akses 3 Role (RBAC)

```mermaid
flowchart TD
  Login["Login / Register\n(Register publik wajib role = praktikan)"] --> Claim["POST /api/auth/claim-invitations\nKlaim undangan pending cocok email"]
  Claim --> RoleCheck{"Role dari Firestore\n/pertemuan9Data/app/users/{uid}"}
  RoleCheck -- "aslab" --> AslabUI["AslabDashboardScreen\n/labs | /distribution | /finance\n/schedule | /notifications | /profile"]
  RoleCheck -- "asprak" --> AsprakUI["HomeScreen Asprak\n/schedule (Buka/Tutup Sesi)\n/leave (Review Izin) | /classes (Rekap)"]
  RoleCheck -- "praktikan" --> PrakUI["HomeScreen Praktikan\n/attendance/[sessionId] | /bills\n/bills/[billId] | /leave | /history | /notifications"]
```

### 2.4 Alur 3 Bulk Insert CSV Terpisah (Laboratorium, Praktikan, Asprak)

```mermaid
flowchart LR
  Tab["Pilih 1 dari 3 Panel Terpisah:\n1. Bulk Insert Laboratorium\n2. Bulk Insert Praktikan\n3. Bulk Insert Asprak"] --> Tpl["Unduh Template CSV\n(UTF-8 BOM, sesuai tipe)"]
  Tpl --> Upload["Upload CSV\n(Web input / Expo DocumentPicker)"]
  Upload --> Parse["papaparse (header: true)\nValidasi tiap baris + cek duplikat"]
  Parse --> Preview["Preview Scrollable\nAccept | Deny | Edit | Fix Invalid\nAccept All Valid | Reset"]
  Preview --> Submit["Kirim HANYA baris valid & accepted\nke endpoint backend sesuai tipe"]
  Submit --> Result{"Hasil Transaksi Backend"}
  Result -- "Laboratorium" --> LabWrite["Tulis ke laboratories\n(cek labCode unik per course)"]
  Result -- "Praktikan / Asprak" --> MemberCheck{"Email sudah punya akun?"}
  MemberCheck -- "Ya" --> DirectMember["Buat labMemberships aktif\n(tanpa downgrade aslab)"]
  MemberCheck -- "Belum" --> Invite["Buat invitations status pending\n(diklaim otomatis saat login/register)"]
```

### 2.5 Alur Presensi Lokasi + Grace Period Server-Time + Denda Otomatis

```mermaid
sequenceDiagram
  actor P as Praktikan
  participant App as LocationAttendanceScreen
  participant API as POST /api/attendance/check-in
  participant FS as Firestore (db.runTransaction)

  P->>App: Ambil GPS foreground (lat, lng, accuracy, capturedAt)
  App->>API: Kirim sessionId + koordinat + Bearer ID Token
  API->>API: Verifikasi token & role = praktikan
  API->>FS: Mulai ACID Transaction
  FS-->>API: Baca session (open + policySnapshot), membership, existing attendance & approved leave
  API->>API: Cek Haversine + akurasi + freshness + batas konservatif
  API->>API: Ambil waktu SERVER (serverNowMs) vs deadline = scheduledStartAt + gracePeriodMinutes
  alt serverNowMs <= deadline
    API->>FS: Tulis attendance (present, on_time, fineBillId: null)
  else serverNowMs > deadline
    API->>FS: Tulis attendance (present, late, lateSeconds, fineBillId)
    API->>FS: Tulis fineBills/bill_{sessionId}_{uid} (status: unpaid, amount: policySnapshot.lateFineAmount)
    API->>FS: Tulis notifications/notif_bill_{billId} (type: bill_created)
  end
  API->>FS: Tulis auditLogs
  FS-->>API: Commit atomik
  API-->>App: Hasil presensi + info denda (jika ada)
```

### 2.6 Alur Pembayaran Midtrans Snap Sandbox & Verified Webhook

```mermaid
sequenceDiagram
  actor P as Praktikan
  participant UI as BillDetailScreen
  participant API as p9-backend-server.cjs
  participant MT as Midtrans Sandbox API
  participant FS as Firestore

  P->>UI: Klik "Bayar via Midtrans Sandbox"
  UI->>API: POST /api/payments/create { billId } (tanpa nominal!)
  API->>FS: Cek kepemilikan bill, status = unpaid, cek existing pending orderId
  API->>MT: Snap Create Transaction (nominal dari Firestore)
  MT-->>API: snapToken + redirectUrl
  API->>FS: Simpan payments/{orderId} (pending) & update activeOrderId
  API-->>UI: Buka redirectUrl (WebBrowser / Tab Baru)

  Note over MT,API: Setelah Praktikan bayar di halaman Sandbox
  MT->>API: POST /api/payments/midtrans/webhook
  API->>API: Verifikasi SHA-512(order_id + status_code + gross_amount + serverKey)
  API->>MT: Double-check GET /v2/{order_id}/status
  API->>API: Verifikasi gross_amount & resolveMonotonicTransition (anti-downgrade)
  API->>FS: Transaksi: update payments, update fineBills (paid/unpaid), buat notification deduplicated, tulis auditLogs
  Note over FS: Dokumen attendance TIDAK diubah (tetap late)
  UI-->>P: onSnapshot real-time perbarui status Lunas + Badge Notifikasi
```

### 2.7 Alur Notifikasi Persisten In-App

```mermaid
flowchart LR
  E1["Presensi Terlambat\n(bill_created)"] --> Dedup["ID Deterministik:\nnotif_bill_{billId}\nnotif_pay_{orderId}_{status}"]
  E2["Webhook / Status Sukses\n(payment_success)"] --> Dedup
  E3["Webhook / Status Gagal\n(payment_failed)"] --> Dedup
  Dedup --> Col["Firestore: /pertemuan9Data/app/notifications"]
  Col -- "onSnapshot real-time" --> Badge["Header Bell Badge\n(UI.tsx) hitung unread"]
  Col --> Screen["NotificationsScreen\nTandai Dibaca / Tandai Semua Dibaca"]
  Screen -- "Tap item" --> Target["Navigasi ke /bills/[billId]"]
```

---

## 3. Matriks Keterlacakan 6 Syarat Utama Dosen

| # | Kebutuhan Utama Dosen | Implementasi Aktual (File, Fungsi & Baris) | Koleksi / Endpoint | Verifikasi |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **Manajemen Lab & Distribusi 3 Role (Aslab/Asprak/Praktikan)** | `src/types/index.ts` (`normalizeRole@L11`), `src/context/AuthContext.tsx` (`AuthProvider@L36`), `src/services/labService.ts` (`createCourse@L91`, `createLaboratory@L117`, `updateLaboratory@L176`), `src/screens/LabsManagementScreen.tsx`, `src/screens/DistributionScreen.tsx`, `src/screens/AslabDashboardScreen.tsx`, `scripts/modules/aslabOperations.cjs` (`handleMembershipTransfer@L419`), `firestore.rules` (L280-L485) | `users`, `courses`, `laboratories`, `labMemberships`, `invitations`; `POST /api/aslab/memberships/transfer`, `POST /api/auth/claim-invitations` | `P9-R01`, `P9-R02`, `P9-E07` PASS |
| **2** | **3 Bulk Insert CSV Terpisah (Lab, Praktikan, Asprak) + Preview & Edit** | `src/utils/csvBulkImport.ts` (`CSV_TEMPLATES@L37`, `generateCsvTemplateContent@L94`, `parseBulkCsvText@L224`, `revalidateBulkRows@L166`), `src/components/BulkCsvImportPanel.tsx` (`BulkCsvImportPanel@L28`), `scripts/modules/aslabOperations.cjs` (`handleBulkImportLaboratories@L71`, `handleBulkImportPraktikan@L404`, `handleBulkImportAsprak@L408`) | `POST /api/aslab/bulk/laboratories`, `POST /api/aslab/bulk/praktikan`, `POST /api/aslab/bulk/asprak`; koleksi `laboratories`, `labMemberships`, `invitations` | `P9-U07`, `P9-U08`, `P9-E02`, `P9-E03` PASS |
| **3** | **Presensi Lokasi + Server-Time Grace Period + Denda Otomatis Non-Duplikat** | `src/utils/latenessAndFine.ts` (`evaluatePunctuality@L103`, `isValidRupiahInteger@L29`), `src/utils/locationValidation.ts` (`calculateHaversineDistanceMeters@L82`), `src/services/sessionService.ts` (`openSession@L204` membekukan `policySnapshot`), `scripts/modules/attendanceFineValidator.cjs` (`evaluateServerPunctuality@L92`, `handleP9AttendanceCheckIn@L125`), `scripts/modules/leaveApprovalHandler.cjs` (`handleReviewLeave@L22`) | `POST /api/attendance/check-in`, `POST /api/leaves/review`; koleksi `sessions`, `attendance`, `fineBills`, `leaveRequests` | `P9-U01..U06`, `TC-06..11C` (11/11), `P9-E04`, `P9-E05`, `P9-E06` PASS |
| **4** | **Pembayaran Denda Midtrans Snap Sandbox + Verified Webhook** | `src/utils/midtransMapper.ts` (`mapMidtransStatus@L15`, `resolveMonotonicPaymentTransition@L100`, `isMidtransGrossAmountMatching@L161`), `src/services/paymentService.ts` (`createMidtransPayment@L174`, `refreshMidtransPaymentStatus@L199`), `src/screens/BillsScreen.tsx`, `src/screens/BillDetailScreen.tsx`, `scripts/modules/midtransPaymentService.cjs` (`verifyMidtransSignature@L57`, `callMidtransCreateSnap@L134`, `callMidtransGetStatus@L199`, `applyVerifiedPaymentStatus@L249`) | `POST /api/payments/create`, `GET /api/payments/:orderId/status`, `POST /api/payments/midtrans/webhook`; koleksi `fineBills`, `payments` | `P9-U09`, `P9-R03`, `P9-E08`, `P9-E09` PASS (via isolated mock transport; live Sandbox key belum diisi) |
| **5** | **Notifikasi Persisten In-App + Unread Badge** | `src/services/notificationService.ts` (`subscribeUserNotifications@L20`, `markNotificationAsRead@L40`, `markAllNotificationsAsRead@L47`), `src/components/UI.tsx` (`Header@L224`), `src/screens/NotificationsScreen.tsx`, dibuat otomatis pada `attendanceFineValidator.cjs` & `midtransPaymentService.cjs` | Koleksi `notifications` dengan ID deterministik anti-duplikat; rute `/notifications` & deep link `/bills/[billId]` | `P9-R04`, `P9-E05`, `P9-E09` PASS |
| **6** | **Dashboard KPI Real-Time Aslab, Tanggal Riwayat & Room Booking** | `src/screens/AslabDashboardScreen.tsx` (`DateField allowPast`), `src/screens/AslabFinanceScreen.tsx`, `src/screens/AssistantSessionScreen.tsx`, `src/components/BookingFields.tsx`, `src/services/bookingService.ts`, `src/utils/booking.ts`, `firestore.rules` (`/pertemuan9Data/app/roomBookings`) | Query real-time ke `courses`, `laboratories`, `labMemberships`, `sessions`, `roomBookings`, `attendance`, `bills`, `payments` (tanpa angka dummy) | `P9-U06`, `test-booking.cjs` (unit + emulator), `tsc`, `eslint` PASS |

---

## 4. Struktur Folder & Peta File Aktual

```text
Pertemuan-9/
├── app.json                              # Konfigurasi Expo (praktiku-pertemuan9, izin lokasi foreground)
├── package.json                          # Dependensi (firebase-admin, papaparse, expo-document-picker, dll.) & scripts
├── firestore.rules                       # Rules aman: namespace lama utuh + /pertemuan9Data/app 3 role
├── firestore.indexes.json                # Composite indexes untuk queries Pertemuan-9
├── arsitektur.md                         # Dokumen arsitektur & tanya jawab ini
├── docs/
│   ├── PERTEMUAN9_SETUP.md               # Panduan setup env, ADC, Emulator, port 8083/3003
│   ├── PERTEMUAN9_TESTING.md             # Laporan hasil pengujian jujur (PASS / BLOCKED / NOT RUN)
│   ├── PERTEMUAN9_DEMO.md                # Skenario demo 3 role & alur terlambat tanpa ubah jam server
│   ├── MIDTRANS_SANDBOX_SETUP.md         # Setup resmi Midtrans Snap Sandbox & HTTPS Webhook
│   ├── PR_PERTEMUAN9.md                  # Deskripsi Pull Request Sprint 4
│   └── rules-backup/
│       └── zerovaapp-pre-p9.rules        # Backup rules Cloud aktif sebelum Pertemuan-9
├── scripts/
│   ├── p9-backend-server.cjs             # HTTP server port 3003 (CORS, rate limit, auth, semua rute API P9)
│   ├── demo-laptop.cjs                   # Orchestrator 1 perintah: backend :3003 + Expo Web :8083
│   ├── seed-p9-emulator.cjs              # Seeder khusus Emulator (tolak jalan tanpa EMULATOR_HOST)
│   ├── test-p9-unit.cjs                  # 9 unit test (grace boundary, Rupiah, Jakarta period, 3 CSV, Midtrans)
│   ├── test-p9-emulator-rules.cjs        # 5 test Firestore Rules 3-role & isolasi namespace lama
│   ├── test-p9-backend-e2e.cjs           # 9 test E2E backend (bulk CSV, grace, race, excused, transfer, Midtrans mock)
│   ├── test-location-validation.cjs      # 11 regresi test Haversine & validasi lokasi P8
│   ├── test-sprint2.cjs                  # 30 regresi test Sprint 2
│   ├── test-demo-state.cjs               # Regresi state demo
│   └── modules/
│       ├── firebaseAdminBackend.cjs      # Init modular firebase-admin v14 (Emulator / ADC / Service Account)
│       ├── attendanceFineValidator.cjs   # Transaksi ACID presensi GPS + grace period server + denda + notif
│       ├── leaveApprovalHandler.cjs      # Review izin -> excused_absence tanpa denda + guard konflik 409
│       ├── aslabOperations.cjs           # 3 Bulk CSV backend + transfer transaksional + claim invitations
│       ├── midtransPaymentService.cjs    # Midtrans Snap create, Get Status, SHA-512 webhook + mock transport
│       └── geminiClassifierP9.cjs        # Klasifikasi alasan izin Gemini Free Tier (tanpa PII/koordinat/bayar)
└── src/
    ├── app/                              # Expo Router file-based routes (20 rute statis)
    │   ├── _layout.tsx                   # Root layout + AuthProvider
    │   ├── labs.tsx                      # Rute manajemen lab & Bulk Insert Lab (Aslab)
    │   ├── distribution.tsx              # Rute distribusi, transfer & Bulk Insert Praktikan/Asprak (Aslab)
    │   ├── finance.tsx                   # Rute riwayat keuangan denda per lab (Aslab)
    │   ├── bills/index.tsx               # Daftar tagihan & riwayat pembayaran (Praktikan)
    │   ├── bills/[billId].tsx            # Detail tagihan + tombol bayar Midtrans Snap + cek status
    │   ├── notifications.tsx             # Kotak notifikasi persisten (semua role)
    │   └── attendance/[sessionId].tsx    # Presensi berbasis lokasi GPS
    ├── components/
    │   ├── UI.tsx                        # Design system, Sidebar 3 role, Header + badge notifikasi unread
    │   └── BulkCsvImportPanel.tsx        # Komponen reusable 3 Bulk CSV (template, upload, preview, edit, accept/deny)
    ├── context/
    │   └── AuthContext.tsx               # State auth + isAslab / isAsprak / isPraktikan + auto claim invitations
    ├── services/
    │   ├── firestorePaths.ts             # Root /pertemuan9Data/app & helper koleksi
    │   ├── authService.ts                # Login, register (praktikan only), claim invitations
    │   ├── labService.ts                 # CRUD courses/laboratories, bulk & transfer API client
    │   ├── sessionService.ts             # CRUD sesi, openSession (bekukan policySnapshot), closeSession
    │   ├── attendanceService.ts          # Client POST /api/attendance/check-in + real-time subscriptions
    │   ├── leaveService.ts               # Pengajuan izin + client POST /api/leaves/review
    │   ├── paymentService.ts             # Subscriptions tagihan/bayar + client Snap create & refresh status
    │   ├── notificationService.ts        # Subscriptions notifikasi + mark read / mark all read
    │   └── aiService.ts                  # Health check backend :3003 + klasifikasi alasan izin
    ├── utils/
    │   ├── latenessAndFine.ts            # Pure logic batas grace period, integer Rupiah, periode Asia/Jakarta
    │   ├── csvBulkImport.ts              # Parser papaparse, 3 template CSV, validasi & ringkasan baris
    │   ├── midtransMapper.ts             # Mapping status Midtrans + monotonic non-downgrade + amount match
    │   └── locationValidation.ts         # Haversine, batas konservatif, akurasi & freshness GPS
    └── screens/                          # 14+ screen aktif untuk Aslab, Asprak, dan Praktikan
```

---

## 5. Keamanan, Integritas Data & Privasi

1. **Zero-Trust terhadap Client**:
   - Role pengguna selalu dibaca server dari `/pertemuan9Data/app/users/{uid}` — tidak pernah mempercayai `role` dari payload HTTP.
   - Registrasi publik (`firestore.rules`) memaksa `role == 'praktikan'` dan memblokir `aslab`/`asprak`.
   - Client (`praktikan` maupun `asprak`) **diblokir di Firestore Rules** untuk menulis langsung ke `attendance`, `fineBills`, `payments`, dan `auditLogs`. Semua penulisan sensitif dilakukan secara atomik oleh backend `firebase-admin`.
2. **Anti-Manipulasi Jam & Anti-Duplikat**:
   - Keterlambatan dihitung memakai **jam server (`Date.now()` di backend)** terhadap `scheduledStartAt + policySnapshot.gracePeriodMinutes`, bukan jam perangkat mahasiswa.
   - ID dokumen deterministik: `attendance/{sessionId}_{studentUid}`, `fineBills/bill_{sessionId}_{studentUid}`, dan `notifications/notif_{eventKey}` menjamin **zero duplikat** bahkan saat dua permintaan masuk bersamaan (diverifikasi di `P9-E05`).
3. **Integritas Pembayaran Midtrans**:
   - Nominal pembayaran diambil dari `fineBills/{billId}.amount` di Firestore (bukan dari body request client; upaya memanipulasi `amount` ditolak HTTP `400`).
   - Webhook memverifikasi `signature_key == SHA-512(order_id + status_code + gross_amount + serverKey)` (signature salah → `401`), lalu melakukan **double-check ke Midtrans Get Status API**, memeriksa kecocokan `gross_amount`, dan menerapkan aturan **monotonik** agar notifikasi terlambat (`pending`) tidak pernah menurunkan status `success`.
4. **Isolasi Namespace & Privasi**:
   - Namespace lama (`/mahasiswa`, `/users`, `/sprint2Data/app`, `/pertemuan8Data/app`) dipertahankan 100% utuh di `firestore.rules` (diverifikasi di `P9-R05`).
   - Gemini API hanya menerima teks alasan izin fiktif/non-PII — tidak pernah menerima koordinat GPS, NIM, email, atau data pembayaran, dan tidak pernah memiliki kewenangan menyetujui izin atau menghapus denda.
   - Tidak ada secret, password demo, service account key, atau Midtrans key di-commit ke Git.

---

## 6. Tanya Jawab Presentasi & Coding (36 Pertanyaan Dosen)

### A. Arsitektur Umum & 3 Role (RBAC)
1. **Q: Apa perbedaan mendasar peran Aslab, Asprak, dan Praktikan di Pertemuan-9?**
   A: Aslab memiliki mata kuliah dan laboratorium (mengatur koordinat, radius, grace period, nominal denda, menjalankan 3 Bulk Insert CSV, memindahkan peserta, dan melihat dashboard KPI + keuangan). Asprak hanya mengelola sesi dan meninjau izin pada lab tempat ia ditugaskan. Praktikan hanya dapat melihat jadwal labnya, presensi GPS, mengajukan izin, menerima notifikasi, dan membayar tagihan miliknya sendiri.
2. **Q: Mengapa peran `asisten` di Pertemuan-8 diubah menjadi `asprak` di Pertemuan-9?**
   A: Sprint 4 memisahkan peran manajerial laboratorium (`aslab`) dari peran operasional sesi praktikum (`asprak`). Fungsi `normalizeRole()` di `src/types/index.ts` (L11) dan `scripts/modules/firebaseAdminBackend.cjs` (L34) memetakan nilai legacy `'asisten'` menjadi `'asprak'` khusus di namespace Pertemuan-9 tanpa menyentuh data Pertemuan-7 atau Pertemuan-8.
3. **Q: Bagaimana sistem mencegah mahasiswa mendaftar sendiri sebagai Aslab atau Asprak?**
   A: Pada `firestore.rules` koleksi `users`, aturan `allow create` mensyaratkan `request.resource.data.role == 'praktikan'` dan melarang user mengubah field `role` sendiri saat `update`. Ini diverifikasi secara otomatis oleh test `P9-R01`.
4. **Q: Apakah Aslab 1 bisa mengedit laboratorium milik Aslab 2?**
   A: Tidak. Setiap dokumen `courses` dan `laboratories` menyimpan `ownerAslabId`. Baik di `firestore.rules` maupun fungsi `verifyAslabOwnsLab()` (`scripts/modules/aslabOperations.cjs` L53), hanya Aslab pemilik yang diizinkan mengubah lab, mengimpor peserta, atau memindahkan anggota lab tersebut (`P9-R02`).
5. **Q: Apakah Asprak bisa menandai tagihan denda Praktikan menjadi lunas?**
   A: Tidak. `firestore.rules` melarang seluruh client (`praktikan`, `asprak`, maupun `aslab`) menulis langsung ke `fineBills` dan `payments`. Status `paid` hanya dapat diubah oleh backend setelah verifikasi pembayaran Midtrans (`P9-R03`).
6. **Q: Mengapa namespace Firestore baru `/pertemuan9Data/app` dibuat terpisah?**
   A: Agar proyek personal (`/mahasiswa`, `/users`), Sprint 2 (`/sprint2Data/app`), dan Pertemuan-8 (`/pertemuan8Data/app`) di project Firebase `zerovaapp` tetap 100% utuh dan bebas konflik skema maupun aturan keamanan (`P9-R05`).

### B. Manajemen Laboratorium & Policy Snapshot
7. **Q: Apa yang terjadi jika Aslab mengubah `gracePeriodMinutes` atau `lateFineAmount` saat sesi praktikum sedang berlangsung?**
   A: Sesi yang sudah dibuka (`status == 'open'`) tidak terpengaruh secara retroaktif. Saat Asprak membuka sesi di `openSession()` (`src/services/sessionService.ts` L204), seluruh konfigurasi lab dibekukan ke field `policySnapshot` di dokumen sesi tersebut.
8. **Q: Mengapa `lateFineAmount` disimpan sebagai integer Rupiah, bukan float?**
   A: Untuk menghindari galat pembulatan floating-point pada nilai mata uang dan agar cocok persis dengan `gross_amount` Midtrans. Validasi `isValidRupiahInteger()` (`src/utils/latenessAndFine.ts` L29) menolak angka desimal maupun negatif (`P9-U05`).
9. **Q: Apakah Rp5.000 dan 10 menit adalah aturan resmi kampus?**
   A: Bukan. Nilai tersebut hanyalah contoh konfigurasi demo yang diberi label eksplisit di UI dan dapat diubah Aslab pada setiap laboratorium.
10. **Q: Bagaimana cara Aslab mengisi koordinat laboratorium tanpa mengetik manual?**
    A: Di `LabsManagementScreen.tsx` tersedia tombol **"Gunakan Lokasi Saya sebagai Titik Laboratorium"** yang membaca GPS foreground perangkat melalui `expo-location` / browser Geolocation API lalu mengisi `latitude` dan `longitude` secara akurat.

### C. 3 Bulk Insert CSV Terpisah
11. **Q: Mengapa dibuat 3 mekanisme Bulk Insert CSV yang benar-benar terpisah?**
    A: Sesuai instruksi Sprint 4, struktur kolom, aturan validasi, dan koleksi tujuan berbeda untuk masing-masing entitas: (1) Laboratorium (`lab_code, course_code, lab_name, location_name, latitude, longitude, radius_meters, max_accuracy_meters, grace_period_minutes, late_fine_amount`), (2) Praktikan (`email, name, nim, lab_code`), dan (3) Asprak (`email, name, lab_code`).
12. **Q: Library apa yang digunakan untuk mem-parse CSV dan mengapa tidak memakai `.split(',')`?**
    A: Kami memakai `papaparse` (`src/utils/csvBulkImport.ts` L224) karena CSV nyata sering mengandung koma di dalam tanda kutip (misal `"Gedung E, Lantai 2"`), BOM UTF-8, dan baris kosong. Kasus ini diuji di `P9-U08`.
13. **Q: Bagaimana alur preview, edit, Accept, dan Deny sebelum data disimpan ke database?**
    A: `BulkCsvImportPanel.tsx` menampilkan setiap baris CSV dalam daftar scrollable lengkap dengan ringkasan (`valid`, `invalid`, `duplicate`, `accepted`, `rejected`). Aslab dapat mengklik **Accept / Deny** per baris, mengedit baris yang invalid langsung di modal/editor inline lalu memvalidasi ulang (`revalidateBulkRows@L166`), memakai **Accept All Valid**, atau **Reset**. Hanya baris berstatus `valid` dan `accepted` yang dikirim ke backend.
14. **Q: Apa yang terjadi saat Bulk Insert Praktikan/Asprak memasukkan email mahasiswa yang belum pernah mendaftar akun?**
    A: Sistem **tidak membuat password default bersama** karena tidak aman. Backend menyimpan dokumen di koleksi `invitations` dengan status `pending` (terikat ke `email`, `labId`, dan `targetRole`). Saat pengguna tersebut registrasi atau login dengan email tersebut, `tryClaimPendingInvitations()` (`src/services/authService.ts` L81) memanggil `POST /api/auth/claim-invitations` yang mengaktifkan `labMemberships` secara otomatis (`P9-E03`).
15. **Q: Apakah Bulk Insert Praktikan bisa menurunkan role akun Aslab menjadi Praktikan?**
    A: Tidak. `processLabMemberBulkImport()` di `scripts/modules/aslabOperations.cjs` (L214) mendeteksi jika target akun sudah memiliki role `aslab` dan menolak menurunkan rolenya.
16. **Q: Bagaimana template CSV diunduh di Web dan di Android/iOS?**
    A: Di Web, `BulkCsvImportPanel.tsx` membuat `Blob` UTF-8 BOM (`\uFEFF`) dan memicu unduhan anchor; di native (Android/iOS), menggunakan `expo-file-system` untuk menulis file lokal lalu `expo-sharing` untuk membagikannya/menyimpannya.

### D. Distribusi & Perpindahan Peserta Transaksional
17. **Q: Bagaimana proses perpindahan Praktikan dari Lab A ke Lab B menjaga riwayat lama?**
    A: `handleMembershipTransfer()` (`scripts/modules/aslabOperations.cjs` L419) berjalan dalam `db.runTransaction()`. Dokumen membership lama di Lab A diubah statusnya menjadi `transferred` (mencatat `transferredToLabId` & `transferredAt`), dan dokumen membership baru di Lab B dibuat berstatus `active`. Koleksi `attendance`, `fineBills`, dan `payments` lama sama sekali tidak dimodifikasi sehingga histori tetap utuh (`P9-E07`).
18. **Q: Bisakah Aslab memindahkan Praktikan ke lab milik mata kuliah lain atau milik Aslab lain?**
    A: Tidak. Backend memverifikasi bahwa lab asal dan lab tujuan keduanya dimiliki Aslab pemanggil (`ownerAslabId == auth.uid`) dan berada pada `courseId` yang sama.
19. **Q: Bagaimana penanganan perbedaan wording PDF terkait perpindahan Aslab vs Asprak?**
    A: Aslab adalah pemilik lab sehingga tidak dipindahkan antar lab (endpoint secara eksplisit menolak `role == 'aslab'`). Penugasan, pemindahan, dan pencabutan penugasan **Asprak** didukung penuh melalui layar `DistributionScreen.tsx` dan endpoint yang sama.

### E. Presensi Lokasi, Server-Time Grace Period & Denda Otomatis
20. **Q: Bagaimana batas tepat waktu vs terlambat dihitung?**
    A: `deadlineMs = parseScheduledStartMs(session.scheduledStartAt) + gracePeriodMinutes * 60_000`. Jika `serverNowMs <= deadlineMs` maka `punctualityStatus = 'on_time'` tanpa denda. Jika `serverNowMs > deadlineMs` (meski 1 detik) maka `punctualityStatus = 'late'` dan dibuat tagihan denda.
21. **Q: Berikan contoh pengujian batas waktu eksak!**
    A: Untuk sesi mulai `08:00:00 WIB` dengan `gracePeriodMinutes = 10` (deadline `08:10:00 WIB`):
    - `07:59:59 WIB` → `on_time`, tanpa denda (`P9-U01`)
    - `08:00:00 WIB` → `on_time`, tanpa denda (`P9-U02`)
    - `08:10:00 WIB` → `on_time`, tanpa denda (`P9-U03`, `P9-E04`)
    - `08:10:01 WIB` → `late`, terlambat 1 detik, tagihan `Rp5.000` (`P9-U04`, `P9-E05`)
22. **Q: Mengapa mahasiswa tidak bisa mengakali keterlambatan dengan memundurkan jam HP?**
    A: Karena perhitungan keterlambatan dilakukan di backend (`evaluateServerPunctuality@L92` di `attendanceFineValidator.cjs`) menggunakan waktu server, bukan timestamp dari perangkat client.
23. **Q: Bagaimana menjamin tidak terjadi tagihan ganda jika Praktikan menekan tombol presensi dua kali secara bersamaan?**
    A: Seluruh proses (baca sesi, cek duplikat, tulis `attendance/{sessionId}_{uid}`, tulis `fineBills/bill_{sessionId}_{uid}`, dan tulis `notifications/notif_bill_{billId}`) dieksekusi dalam satu `db.runTransaction()` dengan ID dokumen deterministik. Uji concurrency `Promise.all` di `P9-E05` memastikan tepat 1 presensi, 1 tagihan, dan 1 notifikasi yang terbentuk.
24. **Q: Apa yang terjadi jika Praktikan mengajukan izin dan disetujui Asprak?**
    A: Review izin dikirim ke `POST /api/leaves/review` (`leaveApprovalHandler.cjs` L22). Dalam transaksi, izin diubah menjadi `approved` dan dibuat dokumen `attendance` dengan `attendanceStatus = 'excused_absence'`, `punctualityStatus = 'excused'`, serta **nol tagihan denda**. Jika Praktikan ternyata sudah presensi sebelumnya, endpoint menolak dengan HTTP `409 Conflict` (`P9-E06`).
25. **Q: Apakah validasi lokasi Pertemuan-8 (Haversine, akurasi, freshness, batas konservatif) masih aktif?**
    A: Ya, 100% dipertahankan di `attendanceFineValidator.cjs` dan `src/utils/locationValidation.ts` (11/11 regresi test `test:location` PASS).

### F. Midtrans Snap Sandbox, Verified Webhook & Refund
26. **Q: Mengapa aplikasi tidak memanggil Midtrans Snap langsung dari frontend Expo?**
    A: Karena `MIDTRANS_SERVER_KEY` adalah kredensial rahasia. Pemanggilan dari client akan membocorkan key tersebut di bundle JS/APK. Semua komunikasi ke Midtrans hanya dilakukan oleh backend Node.js (`midtransPaymentService.cjs`).
27. **Q: Bagaimana jika Praktikan memodifikasi payload HTTP dan mengirim `amount: 1` saat membayar denda Rp5.000?**
    A: Endpoint `POST /api/payments/create` mengabaikan/menolak field `amount` yang dimanipulasi (mengembalikan `400 Bad Request` bila client mengirim nilai berbeda) dan selalu mengambil nominal resmi dari `fineBills/{billId}.amount` di Firestore (`P9-E08`).
28. **Q: Apa yang terjadi jika Praktikan mengklik "Bayar" dua kali saat order sebelumnya masih `pending`?**
    A: Backend menerapkan idempotensi: jika sudah ada `payments/{activeOrderId}` berstatus `pending` yang memiliki `snapToken`/`redirectUrl` valid, backend mengembalikan order yang sama tanpa membuat tagihan/transaksi dobel (`P9-E08`).
29. **Q: Bagaimana cara backend memverifikasi keaslian webhook Midtrans?**
    A: Pertama, menghitung `SHA-512(order_id + status_code + gross_amount + serverKey)` dan membandingkannya dengan `signature_key` menggunakan `crypto.timingSafeEqual` (jika gagal → HTTP `401`). Kedua, backend melakukan **double-check ke Midtrans Get Status API** (`GET /v2/{order_id}/status`) dan memeriksa kecocokan `gross_amount` sebelum mengubah status di Firestore (`P9-E09`).
30. **Q: Bagaimana penanganan webhook duplikat, out-of-order, expire, atau refund?**
    A: Fungsi `resolveMonotonicPaymentTransition()` (`src/utils/midtransMapper.ts` L100 & `midtransPaymentService.cjs` L110) menjaga agar:
    - Webhook `settlement`/`capture` duplikat bersifat idempoten (tidak menggandakan notifikasi).
    - Webhook `pending` yang datang terlambat setelah `success` diabaikan (non-downgrade).
    - Status `expire`/`cancel`/`deny` mengubah payment menjadi `failed`, membiarkan tagihan tetap `unpaid`, sehingga Praktikan bisa membuat `orderId` baru (retry).
    - Status `refund`/`partial_refund`/`chargeback` mengembalikan status tagihan secara eksplisit dan mencatat `auditLogs`.
31. **Q: Jika tagihan denda sudah lunas (`paid`), apakah status presensi berubah dari `late` menjadi `on_time`?**
    A: **Tidak.** Status presensi (`attendance.punctualityStatus`) tetap `late` secara permanen sebagai catatan historis kedisiplinan; hanya `fineBills.status` yang berubah menjadi `paid` (`P9-E09`).
32. **Q: Apa status integrasi Midtrans saat ini jika `MIDTRANS_SERVER_KEY` belum diisi?**
    A: Backend melaporkan secara jujur melalui `/health` (`midtransConnected: false`, `webhookConfigured: false`), dan UI menampilkan banner **"Midtrans Sandbox: Belum Terhubung"**. Seluruh logika create Snap, signature SHA-512, Get Status, retry, dan webhook sudah terverifikasi 100% melalui isolated mock transport di `test-p9-backend-e2e.cjs`.

### G. Notifikasi, Gemini AI, Testing & Deployment
33. **Q: Bagaimana notifikasi muncul tanpa duplikat dan tetap tersimpan saat refresh?**
    A: Notifikasi ditulis ke koleksi Firestore `/pertemuan9Data/app/notifications` menggunakan ID deterministik berbasis event (`notif_bill_{billId}`, `notif_pay_{orderId}_{status}`). Komponen `Header` di `src/components/UI.tsx` mendengarkan koleksi tersebut via `onSnapshot` secara real-time untuk menampilkan badge unread.
34. **Q: Apa peran Gemini AI di Pertemuan-9 dan apa batasannya?**
    A: `scripts/modules/geminiClassifierP9.cjs` hanya membantu mengklasifikasikan kategori alasan izin (misal `Sakit`, `Akademik`, `Keluarga`) menggunakan model Free Tier. Gemini tidak pernah menerima PII/lokasi/pembayaran, dan keputusan akhir izin serta peniadaan denda 100% berada di tangan Asprak dan backend.
35. **Q: Bagaimana pengujian dilakukan tanpa merusak Firebase Cloud `zerovaapp`?**
    A: Kami memisahkan pengujian menjadi 4 lapis: (1) Unit test murni (`test:p9:unit`, `test:location`, `test:sprint2`, `test:demo`), (2) Firebase Auth & Firestore Emulator untuk Security Rules (`test-p9-emulator-rules.cjs`) dan Backend E2E (`test-p9-backend-e2e.cjs`), (3) Production Web Export (`npx expo export --platform web`), dan (4) Backup rules Cloud (`docs/rules-backup/zerovaapp-pre-p9.rules`) sebelum deployment apapun disetujui.
36. **Q: Bagaimana cara menjalankan demo di laptop secara cepat dan kapan perlu HTTPS?**
    A: Cukup jalankan `npm run demo:laptop` di folder `Pertemuan-9` (menjalankan backend `:3003` + Expo Web `:8083`). Untuk menerima webhook Midtrans sungguhan dari internet atau menghubungkan APK Android fisik, endpoint webhook/backend perlu diekspos melalui HTTPS publik (lihat `docs/MIDTRANS_SANDBOX_SETUP.md`).

---

## 7. Skrip Demo Singkat 5 Menit

1. **Buka 3 profil browser terpisah** di `http://localhost:8083` (Aslab, Asprak, Praktikan) dan pastikan `/health` aktif di `http://127.0.0.1:3003/health`.
2. **Menit 1 (Aslab)**: Tunjukkan Dashboard KPI real-time, masuk ke `/labs` → klik **"Gunakan Lokasi Saya sebagai Titik Laboratorium"** & tunjukkan `gracePeriodMinutes` + `lateFineAmount` (label contoh demo). Tunjukkan **Bulk Insert CSV 1 (Lab)** download template → preview → edit/accept.
3. **Menit 2 (Aslab)**: Masuk ke `/distribution` → tunjukkan **Bulk Insert CSV 2 (Praktikan)** & **Bulk Insert CSV 3 (Asprak)** terpisah, lalu tunjukkan **Transfer Praktikan** transaksional antar lab.
4. **Menit 3 (Asprak & Praktikan — Demo A & B)**: Asprak buka sesi di `/schedule`. Praktikan presensi tepat waktu (Demo A → `on_time`, tanpa tagihan) lalu presensi pada sesi yang `scheduledStartAt`-nya sudah melewati `gracePeriodMinutes` (Demo B → `late` + tagihan denda Rp5.000 + badge notifikasi unread langsung bertambah).
5. **Menit 4 (Praktikan — Pembayaran & Izin)**: Klik notifikasi → langsung terbuka `/bills/[billId]`. Tunjukkan tombol bayar Midtrans Sandbox, cek status, serta pengajuan izin yang disetujui Asprak menjadi `excused_absence` tanpa denda.
6. **Menit 5 (Aslab Keuangan & Penutup)**: Kembali ke jendela Aslab `/finance` & Dashboard KPI untuk melihat rekap tagihan dan histori keuangan real-time.

---

## 8. Pembaruan Arsitektur Final Improvement (Pasca Presentasi 2 Desember 2026)

### 8.1 Alur Real Firebase Cloud Messaging (FCM) & Persistent Outbox

```mermaid
flowchart LR
  subgraph Devices["Perangkat Pengguna (Web & Android)"]
    WebSW["Web: firebase/messaging\n+ /firebase-messaging-sw.js\n(VAPID, User-Gesture)"]
    AndFCM["Android: expo-notifications\nNative FCM Device Token\n(Channel praktiku-default)"]
  end

  subgraph BackendFCM["Backend Node.js (fcmNotificationService.cjs)"]
    Reg["POST /api/devices/register\nReassign aman saat ganti akun"]
    Unreg["POST /api/devices/unregister\nCabut token sebelum logout"]
    Evt["POST /api/notifications/event\n& Hook Bisnis Internal (11 Event)"]
    Outbox["Persistent Outbox\n/pertemuan9Data/app/notificationOutbox\nDedup + Bounded Retry 2x + Auto Cleanup"]
  end

  subgraph Firebase["Firebase Cloud (zerovaapp)"]
    TokCol["/pertemuan9Data/app/deviceTokens\n(Client write: FALSE)"]
    NotifCol["/pertemuan9Data/app/notifications\n(Realtime onSnapshot In-App)"]
    FCMAPI["Firebase Cloud Messaging API\n(firebase-admin/messaging)"]
  end

  WebSW & AndFCM -- "Bearer ID Token" --> Reg --> TokCol
  WebSW & AndFCM -- "Logout" --> Unreg --> TokCol
  Evt --> Outbox --> NotifCol
  Outbox -- "Strict Recipient Filter" --> TokCol
  Outbox -- "sendEachForMulticast" --> FCMAPI
  FCMAPI -. "Push Background/Foreground" .-> WebSW & AndFCM
```

### 8.2 Peta Interaktif Lintas Platform (Peta Standar OSM & Satelit Esri — Rp0)

| Platform | Implementasi | Fitur Utama | Penyedia Tile, Lisensi & Biaya |
| :--- | :--- | :--- | :--- |
| **Web** | `src/components/InteractiveMap.web.tsx` (`leaflet` dynamic SSR-safe + custom SVG `divIcon` + `ResizeObserver`) | Toggle **Peta Standar / Satelit**, marker Lab & Praktikan, lingkaran radius & akurasi GPS, garis jarak, warna dalam/luar radius, Fokus Lab/Saya/Lihat Semua, **Aslab click-to-pick + live radius preview** | **Rp0** (tanpa API key): OpenStreetMap (`© OpenStreetMap contributors`, ODbL) & Esri World Imagery (`Imagery © Esri, Maxar, Earthstar Geographics` — integrasi PR #3 `Izayunus13`) |
| **Android / iOS** | `src/components/InteractiveMap.native.tsx` (`react-native-webview` + Leaflet + `postMessage` bridge) & `LocationRadiusView.tsx` | Toggle **Peta Standar / Satelit**, zoom/pan, marker Lab & Praktikan, radius & akurasi, kontrol fokus, Aslab tap-to-pick, fallback offline | **Rp0** (tanpa Google Maps API berbayar; atribusi tampil eksplisit) |

> **Catatan Kuota & Lisensi Tile:** OpenStreetMap tile server mensyaratkan penggunaan wajar (non-scraping / *OSM Tile Usage Policy*) dengan atribusi `© OpenStreetMap contributors`. Esri World Imagery gratis untuk keperluan edukasi/non-komersial dengan atribusi `Imagery © Esri, Maxar, Earthstar Geographics` dan batas fair-use. Keduanya tidak memerlukan kartu kredit maupun API key berbayar.

### 8.3 Peningkatan GPS 20 Detik, Anti-Mock Location & Integrasi 3 Role
- **Pengambilan GPS Terbaik (Integrasi PR #3 `Izayunus13`)**: `src/services/locationService.ts` (`collectBestFix`) memantau GPS hingga maksimal **20 detik** (`BestForNavigation` / `enableHighAccuracy: true`), berhenti lebih awal pada akurasi **≤ 20 meter**, menolak **Android mock location** (`loc.mocked`), menolak fix tanpa akurasi valid, dan membersihkan listener via `AbortSignal` saat selesai, timeout, dibatalkan, atau pengguna meninggalkan halaman.
- **Pemisahan Status Presensi Lokasi**: UI & Backend (`reasonCode`) memisahkan `Dalam Radius`, `Di Luar Radius`, `Akurasi Tidak Mencukupi`, `Lokasi Belum Tersedia`, `Sesi Belum Dibuka`, `Sesi Sudah Ditutup`, dan `Backend Tidak Tersedia`.
- **Perbaikan Single & Bulk Insert Asprak**: `nim` opsional untuk Asprak (wajib untuk Praktikan), validasi inline, pesan alasan `skipped[].reason` eksplisit (tidak pernah menampilkan sukses palsu), serta proteksi akun `aslab` dari downgrade.
- **Membership-Scoped Sessions**: `ScheduleScreen` dan `HomeScreen` memfilter sesi Praktikan secara real-time berdasarkan `labMemberships` aktif; Asprak melihat seluruh sesi dari laboratorium tugasnya.
- **Shared Web Dedicated Site**: Konfigurasi terpisah `firebase.hosting.p9.json` untuk site baru `praktiku-p9-kel10` (tanpa menyentuh `zerovaapp.web.app`).

