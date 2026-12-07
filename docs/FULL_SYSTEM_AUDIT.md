# Full System Audit — PraktiKu (Pre-Demo Stabilization)

Tanggal Audit: 7–8 Desember 2026
Baseline `main`: `355a390` (`PPK2-D1-Kel10/Pertemuan-9`)
Branch Stabilisasi: `fix/final-demo-stabilization`

## 1. Ringkasan Konsistensi Versi & Lingkungan

| Komponen | Lokasi / URL | Versi / Status Terkini | Catatan |
|---|---|---|---|
| GitHub `main` | `https://github.com/PPK2-D1-Kel10/Pertemuan-9` | `355a390` | Baseline sebelum PR stabilisasi |
| Stabilization Branch | `fix/final-demo-stabilization` | Siap PR ke `main` | Berisi seluruh perbaikan P0 & P1 |
| Shared Web (Firebase Hosting) | `https://praktiku-p9-kel10.web.app` | **DEPLOYED (Terbaru)** | Berisi seluruh fix P0-01, P0-02, P1-01 |
| Backend HTTPS (alwaysdata Free) | `https://berelax.alwaysdata.net` | **LIVE (`uptime: 1.56s` fresh load)** | `aslabOperations.cjs` & `geminiClassifierP9.cjs` terbaru sudah aktif di memori |
| Firebase Cloud | Project `zerovaapp`, `/pertemuan9Data/app` | **ACTIVE & CLEAN** | Membership demo & reguler sudah dipulihkan (`prepare-demo-besok.cjs`) |
| Android APK V5 | EAS Build `versionCode: 5` (`355a390`) | **FINISHED** | Kompatibel dengan backend & Cloud; perbaikan UI frontend Asprak hanya ada di Shared Web sampai V6 di-build |

## 2. Analisis Akar Masalah Bug P0 yang Dilaporkan User

### BUG P0-01 — Praktikan Tidak Menerima Notifikasi Saat Asprak Membuat Sesi Baru
- **Root Cause 1A (Data & Business Logic)**: `lab_demo_anywhere` dan lab reguler berbagi `courseId: 'course_ppk_s4_cloud'`. Saat Aslab menguji perpindahan praktikan antar lab reguler, endpoint `/api/aslab/student-membership` menandai membership `lab_demo_anywhere` milik `praktikan.demo` sebagai `status: 'transferred'`. Akibatnya, saat Asprak membuat sesi demo, `POST /api/notifications/event` mengembalikan `HTTP 200` dengan `recipientCount: 0` (terkonfirmasi di access log alwaysdata `78 bytes`).
- **Root Cause 1B (Frontend Reliability)**: `emitBusinessNotificationEvent()` di `src/services/notificationService.ts` hanya melakukan 1x fire-and-forget `fetch` dengan `catch {}` kosong, sehingga cold-start atau transient 5xx dari server gratis langsung menelan event notifikasi tanpa retry.

### BUG P0-02 — Asprak Tidak Melihat Mahasiswa yang Sudah Presensi pada Sesi
- **Root Cause 2A (Firestore Rules vs Client Query Mismatch)**: `firestore.rules` menerapkan RBAC ketat `isP9ActiveMemberOfLab(resource.data.labId, 'asprak')` pada koleksi `attendance`. Namun tiga layar client (`AttendanceRecapScreen.tsx`, `HomeScreen.tsx`, dan `DetailScreen.tsx`) melakukan query `where('sessionId', 'in', ...)` atau `where('sessionId', '==', sessionId)` **tanpa** menyertakan filter `labId`. Firestore query analyzer menolak seluruh `onSnapshot` dengan `Missing or insufficient permissions` (yang sebelumnya hanya di-`console.warn`), sehingga daftar kehadiran tampil kosong (`0 Hadir`) meskipun dokumen presensi tersimpan di Firestore.
- **Root Cause 2B (Missing UI Breakdown)**: `AttendanceRecapScreen.tsx` belum memfilter `m.status === 'active'` pada membership lab, belum menampilkan daftar nama/NIM praktikan hadir & belum hadir, serta belum menyediakan filter `Reguler` vs `Mode Demo`. `DetailScreen.tsx` juga belum menampilkan daftar peserta hadir real-time untuk Asprak.

## 3. Temuan P1 Tambahan
- **P1-01**: Rute `/schedule` untuk Asprak merender `AssistantSessionScreen.tsx`, yang belum memiliki tombol 1-klik **"Buat & Buka Sesi Demo Sekarang (WIB)"** (sebelumnya hanya ada di `ScheduleScreen.tsx`).
- **P1-02**: `geminiClassifierP9.cjs` rentan timeout / truncated JSON pada kuota Free Tier dan berpotensi membiarkan status UI izin tertahan di `Menunggu Analisis...` jika model utama gagal.

## 4. Audit Keamanan & Biaya
- **Firestore Rules**: Tidak dilonggarkan sama sekali; seluruh perbaikan dilakukan dengan menyelaraskan query client agar mematuhi kontrak `labId` dan `studentUid`.
- **Secrets**: `0` credential/password/private key di repository atau bundle publik.
- **Biaya**: **Rp0** (Firebase Spark, alwaysdata Free, Midtrans Sandbox, Gemini Free Tier).
