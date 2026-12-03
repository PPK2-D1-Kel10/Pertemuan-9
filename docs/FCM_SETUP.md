# Panduan Konfigurasi Real Firebase Cloud Messaging (FCM) — PraktiKu Pertemuan-9

Dokumen ini menjelaskan arsitektur dan langkah konfigurasi **real FCM push notification** pada Web, Android, dan Backend Node.js secara aman tanpa membocorkan kredensial.

---

## 1. Arsitektur FCM PraktiKu

1. **Client Web (`src/services/fcmService.ts` + `public/firebase-messaging-sw.js`)**:
   - Menggunakan `firebase/messaging` (`isSupported`, `getMessaging`, `getToken`, `onMessage`).
   - Meminta izin browser **hanya melalui aksi eksplisit pengguna** (tombol **"Aktifkan Notifikasi Push (FCM)"** di `/notifications`), bukan pop-up paksa saat halaman baru dibuka.
   - Service worker `/firebase-messaging-sw.js` **tidak menyimpan secret** dan menangani push background serta navigasi saat notifikasi diklik.
2. **Client Android (`src/services/fcmService.ts` + `app.json`)**:
   - Menggunakan `expo-notifications` untuk membuat notification channel `praktiku-default`, meminta izin `POST_NOTIFICATIONS` (Android 13+), dan mengambil **native FCM device push token** (`getDevicePushTokenAsync()`) agar kompatibel langsung dengan `firebase-admin/messaging`.
   - Menangani deep link saat notifikasi ditekan (`/attendance/[sessionId]`, `/bills/[billId]`, `/leave`, `/schedule`, `/notifications`).
3. **Backend (`scripts/modules/fcmNotificationService.cjs`)**:
   - Endpoint terautentikasi:
     - `POST /api/devices/register`: mendaftarkan/memperbarui token di `/pertemuan9Data/app/deviceTokens/{tokenHash}` per UID (mendukung multi-device dan memindahkan kepemilikan token otomatis saat perangkat ganti akun).
     - `POST /api/devices/unregister`: dipanggil otomatis oleh `logoutUser()` sebelum `signOut(auth)` agar akun yang sudah keluar tidak menerima push lagi.
     - `POST /api/notifications/event`: endpoint bisnis tepercaya (daftar penerima 100% dihitung ulang di server dari Firestore `labMemberships` & `laboratories`, tidak mempercayai daftar penerima dari klien).
   - **Outbox & Reliability**: setiap dispatch dicatat di `/pertemuan9Data/app/notificationOutbox/{outboxId}` dengan deduplikasi berbasis `eventKey`, retry terbatas (maks 2 percobaan untuk error transien), dan pembersihan otomatis token invalid/unregistered.

---

## 2. Daftar 11 Event Bisnis & Target Penerima

| Event | Trigger | Penerima (Server-Filtered) | Deep Link |
| :--- | :--- | :--- | :--- |
| `session_created` | Asprak/Aslab membuat sesi | Praktikan lab terkait + Aslab pemilik lab | `/detail?id={sessionId}` |
| `session_updated` | Jadwal sesi diubah | Praktikan lab terkait + Aslab pemilik lab | `/detail?id={sessionId}` |
| `session_cancelled` | Sesi dibatalkan/dihapus | Praktikan lab terkait + Aslab pemilik lab | `/schedule` |
| `attendance_opened` | Asprak membuka presensi | Praktikan aktif pada lab terkait | `/attendance/{sessionId}` |
| `attendance_closed` | Asprak menutup presensi | Praktikan lab terkait + Aslab pemilik lab | `/detail?id={sessionId}` |
| `leave_submitted` | Praktikan mengajukan izin | Asprak aktif + Aslab pemilik lab | `/leave` |
| `leave_reviewed` | Asprak/Aslab menyetujui/menolak izin | Praktikan pemohon | `/leave` |
| `bill_created` | Presensi terlambat membuat tagihan | Praktikan pemilik tagihan | `/bills/{billId}` |
| `payment_success` | Pembayaran Midtrans terverifikasi lunas | Praktikan pemilik + Aslab pemilik lab | `/bills/{billId}` / `/aslab-dashboard` |
| `payment_failed` | Pembayaran Midtrans gagal/expire/refund | Praktikan pemilik tagihan | `/bills/{billId}` |
| `lab_assigned` / `distribution_changed` / `booking_changed` | Penugasan/transfer/ubah jadwal booking | Pengguna terkait / Asprak & Aslab lab | `/schedule` |

---

## 3. Prasyarat Manual di Firebase Console (Gratis / Spark Plan Rp0)

### A. Tambah Role IAM Minimum pada Service Account Backend
Saat audit live dengan service account backend (`praktiku-p9-backend-887@zerovaapp.iam.gserviceaccount.com`), pengiriman FCM mengembalikan:
`Permission 'cloudmessaging.messages.create' denied`.

Tambahkan 1 role minimum di Google Cloud Console → IAM & Admin → IAM:
1. Cari service account `praktiku-p9-backend-887@zerovaapp.iam.gserviceaccount.com`.
2. Klik **Edit (ikon pensil)** → **Add Another Role**.
3. Pilih **`Firebase Cloud Messaging API Admin`** (`roles/firebasecloudmessaging.admin`).
4. Simpan (tidak memerlukan billing / Rp0).

### B. Ambil Web Push VAPID Public Key
1. Buka **Firebase Console** → project `zerovaapp` → **Project Settings** → tab **Cloud Messaging**.
2. Pada bagian **Web configuration → Web Push certificates**, klik **Generate key pair** (jika belum ada).
3. Salin **Key pair (public key)** ke file `.env` (dan build env Web):
   ```env
   EXPO_PUBLIC_FIREBASE_VAPID_KEY=Bxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   ```

### C. Android FCM (Saat Akan Melakukan EAS Build Berikutnya)
1. Unduh `google-services.json` untuk package `com.ppk2d1kel10.praktikupertemuan9` dari Firebase Console → Project Settings → Your Apps (Android).
2. Jangan commit `google-services.json` jika berisi konfigurasi sensitif proyek lain; pasang lewat EAS File Secret (`GOOGLE_SERVICES_JSON`) sebelum melakukan build APK final.

---

## 4. Batasan Jujur Pengiriman Push
- Status `accepted_by_fcm` di `notificationOutbox` berarti **FCM API menerima pesan untuk diantrekan**, bukan jaminan 100% pesan langsung tampil jika perangkat offline/mode hemat daya/izin diblokir OS.
- Jika push diblokir atau browser tidak mendukung Service Worker, seluruh notifikasi tetap tersimpan real-time di `/pertemuan9Data/app/notifications` dan tampil di layar **Notifikasi** serta badge header.
