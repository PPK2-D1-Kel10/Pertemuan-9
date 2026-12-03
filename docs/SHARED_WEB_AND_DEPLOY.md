# Panduan Shared Web Deployment (Firebase Hosting Spark Rp0) & Backend Hosting Gratis

Dokumen ini merangkum konfigurasi multi-device agar **seluruh anggota kelompok dan dosen** dapat mengakses PraktiKu melalui link Web HTTPS publik (tanpa bergantung pada IP Wi-Fi laptop), dengan anggaran **Rp0 (tanpa kartu kredit / tanpa mengaktifkan billing)**.

---

## 1. Shared Web Deployment — Firebase Hosting Dedicated Site (Rp0)

> **PERINGATAN ISOLASI:** Project `zerovaapp` sudah memiliki site default `https://zerovaapp.web.app`. **JANGAN pernah deploy ke site default tersebut!**
> Repository ini menyediakan konfigurasi terpisah **`firebase.hosting.p9.json`** khusus untuk site baru **`praktiku-p9-kel10`** (`https://praktiku-p9-kel10.web.app`).

### Langkah Sekali Pakai (Setelah Disetujui User)
1. Buat dedicated hosting site di Firebase project `zerovaapp`:
   ```bash
   firebase hosting:sites:create praktiku-p9-kel10 --project zerovaapp
   ```
2. Pastikan `.env` Web berisi `EXPO_PUBLIC_BACKEND_URL` (URL HTTPS backend) dan `EXPO_PUBLIC_FIREBASE_VAPID_KEY` (Web Push VAPID public key), serta `EXPO_PUBLIC_USE_FIREBASE_EMULATOR=false`.
3. Export produksi statis Expo Web:
   ```bash
   npm run build:web
   ```
   Pastikan `dist/index.html` dan `dist/firebase-messaging-sw.js` keduanya terbentuk.
4. Deploy **hanya** ke site `praktiku-p9-kel10` memakai `firebase.hosting.p9.json`:
   ```bash
   firebase deploy --only hosting:praktiku-p9-kel10 --config firebase.hosting.p9.json --project zerovaapp
   ```
5. Tambahkan domain `praktiku-p9-kel10.web.app` ke:
   - **Firebase Console → Authentication → Settings → Authorized domains** (biasanya `*.web.app` pada project yang sama otomatis diizinkan, namun tetap periksa).
   - Environment variable `P9_ALLOWED_ORIGINS` pada backend HTTPS.

---

## 2. Evaluasi Jujur Hosting Backend Rp0 (Tanpa Kartu Kredit)

Backend Node.js (`scripts/p9-backend-server.cjs`) membutuhkan:
- Node.js 20/22 HTTP server
- HTTPS publik (wajib untuk browser Geolocation, Web FCM, dan Webhook Midtrans)
- Environment variables rahasia (`FIREBASE_SERVICE_ACCOUNT_JSON`, `GEMINI_API_KEY`, `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, `MIDTRANS_SIGNATURE_SECRET_KEY`, `MIDTRANS_PUBLIC_BASE_URL`, `P9_ALLOWED_ORIGINS`)

| Opsi Hosting | Biaya | Perlu Kartu? | Batasan Free Tier (Diverifikasi 2026) | Rekomendasi |
| :--- | :--- | :--- | :--- | :--- |
| **alwaysdata Free (DIGUNAKAN — LIVE)** | Rp0 | **Tidak** | Paket personal gratis (100 MB storage, native Node.js, Let's Encrypt HTTPS otomatis, outbound API Firebase/FCM/Gemini/Midtrans diizinkan, tanpa batas waktu). Deployed di `https://berelax.alwaysdata.net` dengan dependensi minimal (`firebase-admin` saja, total `31 MB`, secret di `/home/berelax/.praktiku-secrets` dengan `chmod 600` di luar `www/`). | **AKTIF (LIVE)** |
| **Render — Manual Web Service (Free)** | Rp0 | **Ya ($1 verifikasi kartu)** | Saat dicoba, Render Free meminta verifikasi kartu Stripe $1 — langsung dibatalkan sesuai kebijakan Rp0 tanpa kartu. | **Dibatalkan** |
| **Firebase Cloud Functions / Cloud Run** | Blaze | **Ya (Wajib Billing)** | Memerlukan pengaktifan Blaze Plan | **TIDAK DIGUNAKAN** (melanggar syarat Rp0 tanpa billing) |
| **Tunnel Laptop Sementara** | Rp0 | Tidak | Mati saat laptop ditutup/pindah Wi-Fi | **Tidak disarankan** untuk akses multi-device permanen |

### Langkah Deploy Render Manual Web Service (Rp0, Tanpa Blueprint)
1. Login ke [dashboard.render.com](https://dashboard.render.com) menggunakan GitHub.
2. Klik **New +** → **Web Service** (JANGAN pilih *Blueprint*).
3. Pilih repository **`PPK2-D1-Kel10/Pertemuan-9`**.
4. Isi konfigurasi:
   - **Name**: `praktiku-p9-backend`
   - **Region**: `Singapore (Southeast Asia)`
   - **Branch**: `main` (setelah PR di-merge)
   - **Runtime**: `Node`
   - **Build Command**: `npm install --omit=dev`
   - **Start Command**: `node scripts/p9-backend-server.cjs`
   - **Instance Type**: **Free ($0/month)**
5. Isi **Environment Variables** di Render Dashboard (JANGAN commit ke Git):
   - `NODE_ENV` = `production`
   - `EXPO_PUBLIC_FIREBASE_PROJECT_ID` = `zerovaapp`
   - `MIDTRANS_ENV` = `sandbox`
   - `FIREBASE_SERVICE_ACCOUNT_JSON` = *(isi 1 baris JSON dari file service account key backend lokal — jangan commit ke Git)*
   - `GEMINI_API_KEY` = *(API key Gemini Free Tier)*
   - `MIDTRANS_SERVER_KEY` = *(Sandbox Server Key)*
   - `MIDTRANS_CLIENT_KEY` = *(Sandbox Client Key)*
   - `MIDTRANS_SIGNATURE_SECRET_KEY` = *(opsional / sama dengan Server Key)*
   - `MIDTRANS_PUBLIC_BASE_URL` = `https://praktiku-p9-backend.onrender.com`
   - `P9_ALLOWED_ORIGINS` = `https://praktiku-p9-kel10.web.app,https://praktiku-p9-kel10.firebaseapp.com,http://localhost:8083,http://127.0.0.1:8083`
6. Klik **Create Web Service** dan verifikasi `GET https://<render-url>/health` mengembalikan `firebaseReady: true`, `fcmAdminReady: true`, `geminiConnected: true`, `midtransConnected: true`.
7. Masukkan `https://<render-url>/api/payments/midtrans/webhook` di **Midtrans Sandbox Dashboard → Settings → Configuration → Payment Notification URL**.

---

## 3. Deploy Firestore Security Rules Terbaru (Saat Disetujui)
Branch ini menambahkan aturan aman untuk `/pertemuan9Data/app/deviceTokens` dan `/pertemuan9Data/app/notificationOutbox` tanpa mengubah satu baris pun pada namespace lama (`/mahasiswa`, `/users`, `/sprint2Data/app`, `/pertemuan8Data/app`).
Deploy setelah review/persetujuan:
```bash
firebase deploy --only firestore:rules --project zerovaapp
```
