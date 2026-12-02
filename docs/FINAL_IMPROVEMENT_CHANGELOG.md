# Changelog — PraktiKu Final Improvement Sprint 1–4

Tindak lanjut menyeluruh terhadap masukan presentasi tanggal **2 Desember 2026** pada branch `feature/final-improvement-sprint4`.

## Ringkasan Perubahan per Fase

### Phase 2 — Real Firebase Cloud Messaging (FCM)
- Menambahkan modul backend `scripts/modules/fcmNotificationService.cjs` + integrasi `firebase-admin/messaging` pada `scripts/modules/firebaseAdminBackend.cjs`.
- Menambahkan endpoint backend terautentikasi: `POST /api/devices/register`, `POST /api/devices/unregister`, `POST /api/notifications/event`, serta field `fcmAdminReady` pada `GET /health`.
- Menambahkan persistent outbox `/pertemuan9Data/app/notificationOutbox` (idempotensi/deduplikasi, bounded retry 2x, pembersihan token invalid otomatis) dan device registry `/pertemuan9Data/app/deviceTokens` (multi-device per UID, reassign aman saat ganti akun, pencabutan otomatis saat logout).
- Menambahkan aturan Firestore Rules untuk `deviceTokens` & `notificationOutbox` (client write diblokir 100%, namespace lama utuh).
- Menambahkan `public/firebase-messaging-sw.js` (zero secret) dan client `src/services/fcmService.ts` untuk Web (`firebase/messaging` + VAPID + user-gesture permission) & Android (`expo-notifications` native FCM token + deep links).
- Menghubungkan 11 event bisnis (`session_created`, `session_updated`, `session_cancelled`, `attendance_opened`, `attendance_closed`, `leave_submitted`, `leave_reviewed`, `bill_created`, `payment_success`, `payment_failed`, `lab_assigned`/`distribution_changed`/`booking_changed`) + toast banner foreground di `UI.tsx`.

### Phase 3 — Role Integration & Fix Single/Bulk Insert Asprak
- Memperbaiki **Single Insert & Bulk Insert Asprak**:
  - `nim` kini bersifat opsional untuk Asprak (wajib untuk Praktikan), baik di UI `DistributionScreen.tsx`, CSV parser `csvBulkImport.ts`, maupun backend `aslabOperations.cjs`.
  - Validasi inline sebelum submit dan penolakan menampilkan banner sukses palsu ketika `importedCount === 0 && skippedCount > 0` (menampilkan `skipped[0].reason` spesifik dan mempertahankan input).
  - Memproteksi akun `aslab` dari downgrade tidak sengaja saat import Praktikan/Asprak.
  - Memperbaiki reset `<input type="file">` pada Web `BulkCsvImportPanel.tsx`.
- Memperbaiki **integrasi lintas role**:
  - `ScheduleScreen.tsx` & `HomeScreen.tsx` memfilter sesi Praktikan secara real-time berdasarkan `labMemberships` aktif.
  - `AssistantSessionScreen.tsx` & `HomeScreen.tsx` menyertakan sesi dari seluruh laboratorium yang ditugaskan ke Asprak secara real-time.

### Phase 4 — Cross-Platform Interactive Map (OSM + Leaflet, Rp0)
- Membuat komponen lintas platform `InteractiveMap.types.ts`, `InteractiveMap.web.tsx` (SSR-safe dynamic `leaflet` + OpenStreetMap + custom SVG `divIcon` + `ResizeObserver`), `InteractiveMap.native.tsx` (`react-native-webview` + Leaflet OSM), dan `InteractiveMap.tsx`.
- Menampilkan marker Lab, marker Praktikan, lingkaran radius, lingkaran akurasi GPS, garis jarak, warna dalam/luar radius, kontrol Fokus Lab / Fokus Saya / Lihat Semua / Perbarui Lokasi.
- Mengintegrasikan peta interaktif **click-to-pick** dengan live preview radius pada `LabsManagementScreen.tsx` (Aslab) dan tampilan presensi pada `LocationAttendanceScreen.tsx` (Praktikan).

### Phase 5 — Fix Location Attendance Diagnostics
- Menambahkan `reasonCode` eksplisit di backend `attendanceFineValidator.cjs` (`poor_accuracy`, `outside_radius`, `stale_location`, `session_not_open`, `session_closed`, `invalid_coordinates`).
- Mengubah `LocationAttendanceScreen.tsx` agar menampilkan 7 status badge terpisah secara jujur (`Dalam Radius`, `Di Luar Radius`, `Akurasi Tidak Mencukupi`, `Lokasi Belum Tersedia`, `Sesi Belum Dibuka`, `Sesi Sudah Ditutup`, `Backend Tidak Tersedia`) — tidak lagi salah melabeli `poor_accuracy` sebagai `Di Luar Radius`.
- Menambahkan high-accuracy 1x retry otomatis di `locationService.ts`, deteksi koordinat tertukar Indonesia (`isLikelySwappedCoordinate`), peringatan koordinat demo belum dikalibrasi (`isLikelyUncalibratedDemoCoord`), dan menaikkan default `maxAccuracyMeters` dari `50 m` ke `100 m` (konfigurasi eksplisit lab tetap dihormati).

### Phase 6 & 9 — Shared Web Readiness, Testing & Dokumentasi
- Menambahkan `firebase.hosting.p9.json` khusus dedicated site `praktiku-p9-kel10` (tanpa menyentuh `zerovaapp.web.app`), `Dockerfile` Rp0-friendly, pembaruan `render.yaml`, serta suite pengujian E2E `scripts/test-p9-final-improvements.cjs` dan dokumentasi lengkap.
