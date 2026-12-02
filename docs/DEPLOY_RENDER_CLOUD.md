# Panduan Deployment Cloud Multi-Device & Setup Anggota Kelompok — Pertemuan 9

Panduan ini menjelaskan cara menjalankan **PraktiKu Pertemuan-9** agar dapat dipakai oleh seluruh anggota kelompok melalui **HP Android (APK)** maupun **laptop masing-masing** tanpa bergantung pada IP Wi-Fi lokal dan **tanpa mengaktifkan billing**.

---

## 1. Membuat Service Account Firebase Least-Privilege (`zerovaapp`)

Karena project Firebase `zerovaapp` juga digunakan oleh aplikasi sebelumnya (`/mahasiswa`, `/sprint2Data/app`, `/pertemuan8Data/app`), **JANGAN** menggunakan role `Owner` atau `Editor`. Buat Service Account khusus backend Pertemuan-9 dengan izin minimum:

1. Buka [Google Cloud Console — IAM & Admin → Service Accounts (`zerovaapp`)](https://console.cloud.google.com/iam-admin/serviceaccounts?project=zerovaapp).
2. Klik **+ Create Service Account**:
   - **Name**: `praktiku-p9-backend`
   - **Description**: `Least-privilege backend Admin SDK khusus PraktiKu Pertemuan-9`
3. Klik **Create and Continue**, lalu tambahkan **HANYA 2 role minimum**:
   - **`Firebase Authentication Admin`** *(untuk verifikasi ID token & provisioning user Cloud)*
   - **`Cloud Datastore User`** *(untuk akses baca/tulis Firestore via Admin SDK)*
4. Klik **Done**.
5. Klik akun `praktiku-p9-backend@...` → tab **Keys** → **Add Key → Create new key → JSON**.
6. Simpan file JSON tersebut **DI LUAR folder repository** (misal `C:\Users\<Nama>\secrets\praktiku-p9-sa.json`). **JANGAN PERNAH** menaruhnya di dalam folder repo atau melakukan commit.

---

## 2. Seed Akun Cloud (Aslab, Asprak, Praktikan) — Jalankan 1 Kali Saja

Setelah file JSON service account tersimpan di luar repo:
```powershell
cd "D:\Semester-5\Prak PPK\Pertemuan-9"
$env:GOOGLE_APPLICATION_CREDENTIALS="C:\Users\<Nama>\secrets\praktiku-p9-sa.json"
$env:P9_CLOUD_ASLAB_PASSWORD="<isi-password-kuat-aslab>"
node scripts/seed-p9-cloud.cjs
```
Script `seed-p9-cloud.cjs`:
- Hanya menulis ke `/pertemuan9Data/app` (tidak menyentuh data Pertemuan-7 atau Pertemuan-8).
- Tidak mengubah password akun Cloud yang sudah ada (`asisten.demo@praktiku.undip.ac.id` & `praktikan.demo@praktiku.undip.ac.id`).

---

## 3. Deploy Backend HTTPS Gratis ke Render Free

Repository ini sudah menyertakan [render.yaml](../render.yaml) (`plan: free`, region `singapore`, health check `/health`, tanpa kartu kredit).

1. Login ke [Render.com](https://render.com/) memakai GitHub.
2. Klik **New + → Blueprint** (atau **Web Service**) → pilih repository **`PPK2-D1-Kel10/Pertemuan-9`** branch **`main`**.
3. Pastikan konfigurasi:
   - **Plan**: `Free`
   - **Build Command**: `npm install --omit=dev`
   - **Start Command**: `node scripts/p9-backend-server.cjs`
   - **Health Check Path**: `/health`
4. Isi Environment Variables rahasia di dashboard Render (tab **Environment**):
   - `FIREBASE_SERVICE_ACCOUNT_JSON` → tempel isi lengkap file JSON service account (1 baris)
   - `GEMINI_API_KEY` → Gemini API Key Free Tier
   - `MIDTRANS_ENV` → `sandbox`
   - `MIDTRANS_SERVER_KEY` → `SB-Mid-server-...`
   - `MIDTRANS_CLIENT_KEY` → `Mid-client-...`
   - `MIDTRANS_SIGNATURE_SECRET_KEY` → Signature Secret Key Sandbox (jika tersedia)
   - `MIDTRANS_PUBLIC_BASE_URL` → `https://<nama-service-anda>.onrender.com`
   - `P9_ALLOWED_ORIGINS` → `http://localhost:8083,http://127.0.0.1:8083`
5. Klik **Deploy**, lalu verifikasi `https://<nama-service-anda>.onrender.com/health`:
   - `firebaseReady: true` (`service_account_json`)
   - `geminiConnected: true`
   - `midtransConnected: true` (`sandbox`)
   - `webhookConfigured: true`
6. *(Opsional Webhook Real-Time)* Di [Midtrans Sandbox Dashboard](https://dashboard.sandbox.midtrans.com/) → **Settings → Configuration**, isi **Payment Notification URL**:
   ```text
   https://<nama-service-anda>.onrender.com/api/payments/midtrans/webhook
   ```

> **Catatan Free Tier Render**: Layanan gratis akan tidur (*spin down*) setelah 15 menit tidak ada request; request pertama setelah tidur memerlukan waktu bangun ~30–50 detik.

---

## 4. Setup untuk Anggota Kelompok (Laptop & HP)

### A. Menginstal APK Android (Semua Anggota)
1. Unduh APK final dari link EAS Build preview (dibuat setelah URL Render HTTPS aktif dan terverifikasi).
2. Instal APK pada HP Android, izinkan akses **Lokasi (While using the app)**.
3. Login langsung memakai akun Cloud (`aslab.demo@praktiku.undip.ac.id`, `asisten.demo@praktiku.undip.ac.id`, `praktikan.demo@praktiku.undip.ac.id` atau daftar sebagai Praktikan baru). Dapat digunakan dari **jaringan Wi-Fi maupun data seluler mana saja** tanpa bergantung pada laptop presenter.

### B. Menjalankan di Laptop Anggota Kelompok
```bash
git clone https://github.com/PPK2-D1-Kel10/Pertemuan-9.git
cd Pertemuan-9
npm install
```
Buat file `.env` dari `.env.example` dan arahkan `EXPO_PUBLIC_BACKEND_URL=https://<nama-service-anda>.onrender.com`, lalu jalankan `npm run web` (`http://localhost:8083`).
