# Panduan Setup Anggota Kelompok — PraktiKu Pertemuan-9

Panduan singkat agar seluruh anggota kelompok dapat menjalankan, menguji, atau mengakses aplikasi PraktiKu tanpa bergantung pada laptop satu orang.

---

## 1. Clone & Install Dependensi

```bash
git clone https://github.com/PPK2-D1-Kel10/Pertemuan-9.git
cd Pertemuan-9
npm install
```

## 2. Konfigurasi File `.env` (Frontend Expo — Tanpa Secret!)

Salin template:

```bash
cp .env.example .env
```

Isi variabel publik berikut pada `.env`:
- `EXPO_PUBLIC_FIREBASE_API_KEY` ... `EXPO_PUBLIC_FIREBASE_APP_ID` (konfigurasi Web Firebase project `zerovaapp`).
- `EXPO_PUBLIC_BACKEND_URL`:
  - Kosongkan jika menjalankan backend lokal laptop (`http://127.0.0.1:3003`).
  - Isi URL HTTPS publik backend (mis. `https://praktiku-p9-backend.onrender.com`) untuk mengakses Cloud backend dari perangkat mana saja.
- `EXPO_PUBLIC_FIREBASE_VAPID_KEY`: Web Push VAPID public key dari Firebase Console (untuk Web Push FCM).

> **JANGAN PERNAH** memasukkan `FIREBASE_SERVICE_ACCOUNT_JSON`, `GEMINI_API_KEY`, `MIDTRANS_SERVER_KEY`, atau password demo ke `.env` atau Git!

## 3. Menjalankan Lokal (Web + Backend)

```bash
npm run demo:laptop
```

- Web UI: `http://localhost:8083`
- Backend Health: `http://127.0.0.1:3003/health`

## 4. Menjalankan Pengujian

```bash
npx tsc --noEmit
npx eslint src
npm run test:p9:unit
npm run test:location
npm run test:booking
npm run build:web
```

Untuk pengujian Emulator Rules & Backend E2E (butuh Firebase CLI + Java):

```bash
firebase --project zerovaapp emulators:exec --only "auth,firestore" "node scripts/test-p9-emulator-rules.cjs && node scripts/test-p9-backend-e2e.cjs && node scripts/test-booking.cjs --emulator && node scripts/test-p9-final-improvements.cjs"
```

## 5. Akses Multi-Device via Shared Web (Setelah Deploy Disetujui)
- Link Web HTTPS bersama: `https://praktiku-p9-kel10.web.app`
- Semua anggota kelompok dapat login langsung di browser HP/laptop masing-masing menggunakan akun Firebase Cloud `zerovaapp`.
- Untuk menguji presensi lokasi di lokasi kampus/demo: pastikan Aslab telah mengkalibrasi titik lab pada menu `/labs` (lihat [LAB_LOCATION_GUIDE.md](./LAB_LOCATION_GUIDE.md)).
