# Integration, 3-Role UI E2E, & UI/UX Audit Results

Tanggal: 8 Desember 2026 | Web: `https://praktiku-p9-kel10.web.app` | Backend: `https://berelax.alwaysdata.net`

## 1. Static Analysis & Unit Tests
- `npx tsc --noEmit`: **PASS** (0 errors)
- `npx eslint src`: **PASS** (0 errors)
- `npm run test:p9:unit`: **9/9 PASS** (grace period, Rupiah integer, WIB day/week/month, 3 CSV templates, CSV parser/edit/duplicate, Midtrans SHA-512 & monotonic non-downgrade)
- `npm run test:gps`: **7/7 PASS** | `npm run test:booking`: **PASS**

## 2. Complete UI/UX Audit Across 3 Roles (Desktop 1280px & Mobile 390px)
Diperiksa pada **19 rute live** (Aslab: `/home`, `/labs`, `/distribution`, `/finance`, `/notifications`, `/profile`; Asprak: `/home`, `/schedule`, `/history`, `/leave`, `/notifications`, `/profile`; Praktikan: `/home`, `/schedule`, `/history`, `/leave`, `/bills`, `/notifications`, `/profile`):
- **Desktop Overflow (`1280px`)**: **0 / 19** (`1280/1280` di seluruh halaman)
- **Mobile Overflow (`390px`)**: **0 / 19** (`390/390` di seluruh halaman)
- **`Missing or insufficient permissions` Banner**: **0 / 19**
- **Angka `NaN` / Broken Metric**: **0 / 19**
- **Catatan Teknis Jujur**: Pada hard reload rute statis Expo Router (`output: "static"`), React 19 mencatat hydration mismatch minor (`Minified React error #418`) saat transisi state SSR unauthenticated → Firebase Auth client, tanpa memengaruhi tampilan, layout, atau navigasi SPA.

## 3. Live 3-Role Cross-Role UI Tests (Melalui Tombol & Form Aktual)
- **Aslab Dashboard Filters**: Klik `Hari Ini`, `Minggu Ini`, `Bulan Ini` → **PASS** (`fDay: true`, `fWeek: true`, `fMonth: true`).
- **Aslab 3 Bulk Insert Panels**: `Bulk Insert 1` (`/labs`), `Bulk Insert 2` & `Bulk Insert 3` (`/distribution`) → **PASS** (`hasBulk1: true`, `hasBulk2: true`, `hasBulk3: true`).
- **Asprak 1-Klik Demo WIB → Praktikan Notifikasi Real-Time**: Klik `Buat & Buka Sesi Demo Sekarang (WIB)` → otomatis menghindari slot `04:02–06:02 WIB` & membuat `Sesi Demo Anywhere (06:14 WIB)` → Praktikan `/notifications` sinkron **tanpa reload** dalam **`9740ms`** (**PASS**).
- **Praktikan UI Check-In → Asprak Rekap Real-Time → Tutup Sesi**: Praktikan klik `Catat Presensi Demo (Bebas Lokasi)` (`checkInClicked: true`) → Asprak `/history` sinkron `"Praktikan Demo PPK"` **tanpa reload** (`asprakRecapSynced: true`) → Asprak klik `Tutup Presensi` di `/detail` (`sessionClosedUI: true`) → **PASS**.
- **Isolated API + Browser Regression (`REG-001` & `REG-002`)**: `REG-001` **PASS** (`8141ms`, `recipients=2`), `REG-002` **PASS** (`2264ms`, `historyUI=true`, `detailUI=true`).

## 4. Pengujian Fisik Perangkat (Jujur: NOT RUN)
- Push notification FCM muncul pada notification tray HP Android fisik (APK V5): **NOT RUN**.
- Validasi sensor GPS fisik pada sesi reguler di lokasi Departemen Informatika FSM Undip: **NOT RUN**.
