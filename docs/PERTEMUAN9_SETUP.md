# Panduan Setup Lokal — Pertemuan 9 (Sprint 4)

Folder proyek: `D:\Semester-5\Prak PPK\Pertemuan-9`  
Branch lokal: `feature/sprint4-lab-payment`  
Port standar: **Expo Web `8083`**, **Backend Node.js P9 `3003`** (tidak bentrok dengan Pertemuan-7 `:8081/:3001` maupun Pertemuan-8 `:8082/:3002`).

---

## 1. Prasyarat
- Node.js >= 20 (diuji pada Node.js v24)
- Firebase CLI (`firebase --version`) & Java JDK (untuk Firebase Emulator Auth + Firestore)
- Akun Firebase project `zerovaapp` (client config di `.env`)

---

## 2. File Environment (Diabaikan Git)

### A. `.env` (Frontend Expo — hanya konfigurasi publik Firebase)
Salin dari `.env.example`:
```env
EXPO_PUBLIC_FIREBASE_API_KEY=...
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=zerovaapp.firebaseapp.com
EXPO_PUBLIC_FIREBASE_PROJECT_ID=zerovaapp
EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=...
EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
EXPO_PUBLIC_FIREBASE_APP_ID=...
EXPO_PUBLIC_AI_BACKEND_URL=http://127.0.0.1:3003
```
> **Dilarang** menyimpan `MIDTRANS_SERVER_KEY`, `GEMINI_API_KEY`, atau service account di variabel berawalan `EXPO_PUBLIC_`.

### B. `.env.backend.local` (Backend Node.js — rahasia, tidak pernah di-commit)
Salin dari `.env.backend.example`:
```env
P9_BACKEND_HOST=127.0.0.1
P9_BACKEND_PORT=3003
GEMINI_API_KEY=...
MIDTRANS_ENV=sandbox
MIDTRANS_SERVER_KEY=
MIDTRANS_CLIENT_KEY=
MIDTRANS_PUBLIC_BASE_URL=
# Opsional untuk mode Firebase Cloud (bukan Emulator):
# GOOGLE_APPLICATION_CREDENTIALS=C:\path\aman\di\luar\repo\service-account.json
```

---

## 3. Mode Firebase Admin SDK di Backend

Backend `scripts/modules/firebaseAdminBackend.cjs` mendukung 3 mode secara otomatis:
1. **Mode Emulator (Direkomendasikan untuk dev & pengujian lokal, tanpa kunci rahasia)**:
   - Aktif otomatis saat `FIRESTORE_EMULATOR_HOST` dan `FIREBASE_AUTH_EMULATOR_HOST` diset (misal melalui `firebase emulators:exec` atau `firebase emulators:start --only "auth,firestore"`).
   - Seed data 3 role khusus Emulator: `npm run seed:p9:emulator` (script menolak berjalan bila variabel emulator tidak aktif).
2. **Mode Cloud via ADC (Application Default Credentials)**:
   - Jalankan `gcloud auth application-default login` pada mesin lokal, sehingga `%APPDATA%\gcloud\application_default_credentials.json` tersedia.
3. **Mode Cloud via `GOOGLE_APPLICATION_CREDENTIALS`**:
   - Arahkan variabel environment ke file JSON service account di luar repository (jangan pernah meletakkan file kredensial di dalam folder repo).

Jika tidak ada kredensial Cloud dan Emulator tidak aktif, endpoint `GET http://127.0.0.1:3003/health` akan melaporkan secara jujur `firebaseReady: false` dan `firebaseMode: "unconfigured"`.

---

## 4. Menjalankan Aplikasi Demo Laptop

```powershell
Set-Location "D:\Semester-5\Prak PPK\Pertemuan-9"
npm run demo:laptop
```

Perintah tersebut akan:
1. Menyalakan backend Pertemuan-9 di `http://127.0.0.1:3003` (health check di `/health`).
2. Menyalakan Expo Web di `http://localhost:8083`.

---

## 5. Catatan untuk Android Fisik / EAS Build
- APK Android fisik **tidak dapat mengakses `127.0.0.1:3003`** di laptop kecuali menggunakan HTTPS backend yang dapat dijangkau atau port-forwarding lokal.
- Untuk demo APK Android, set `EXPO_PUBLIC_AI_BACKEND_URL` ke URL HTTPS backend publik yang valid.
- Izin lokasi di `app.json` hanya menggunakan **foreground** (`ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION`), tanpa background tracking.
