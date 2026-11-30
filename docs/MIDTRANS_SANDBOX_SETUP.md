# Panduan Integrasi Midtrans Snap Sandbox & Webhook — Pertemuan 9

Aplikasi PraktiKu menggunakan **Midtrans Snap Sandbox** (uang virtual, bukan Midtrans Production). Semua komunikasi ke API Midtrans dilakukan melalui backend Node.js (`scripts/modules/midtransPaymentService.cjs`), **tidak pernah langsung dari frontend**.

---

## 1. Mendapatkan Kredensial Sandbox Resmi
1. Daftar atau masuk ke [Midtrans Sandbox Dashboard](https://dashboard.sandbox.midtrans.com/).
2. Pastikan mode dashboard berada pada **Sandbox** (bukan Production).
3. Buka menu **Settings → Access Keys**.
4. Salin **Server Key** (diawali `SB-Mid-server-...`) dan **Client Key** (diawali `SB-Mid-client-...`).
5. Masukkan ke file lokal `D:\Semester-5\Prak PPK\Pertemuan-9\.env.backend.local` (diabaikan Git):
   ```env
   MIDTRANS_ENV=sandbox
   MIDTRANS_SERVER_KEY=SB-Mid-server-XXXXXXXXXXXXXXXX
   MIDTRANS_CLIENT_KEY=SB-Mid-client-XXXXXXXXXXXXXXXX
   ```
6. Restart backend (`npm run demo:laptop` atau `npm run backend:p9`) lalu cek `http://127.0.0.1:3003/health`:
   - `midtransConnected: true`
   - `midtransEnv: "sandbox"`

> **Keamanan:** Backend secara eksplisit menolak kunci Production jika `MIDTRANS_ENV=sandbox` dan tidak pernah menuliskan `MIDTRANS_SERVER_KEY` ke log maupun respons `/health`.

---

## 2. Konfigurasi Webhook HTTPS (Notifikasi Real-Time dari Midtrans)
Midtrans memerlukan URL **HTTPS publik** untuk mengirimkan HTTP Notification ke:
```text
POST https://<domain-https-anda>/api/payments/midtrans/webhook
```

### Prinsip Keamanan Eksposur Webhook
- Gunakan tunnel HTTPS terbatas (misalnya Cloudflare Tunnel / ngrok sementara saat demo) atau deploy khusus backend ke layanan HTTPS (Cloud Run / Railway / Render).
- Atur **Payment Notification URL** di Midtrans Sandbox Dashboard → **Settings → Configuration** hanya ke path `/api/payments/midtrans/webhook`.
- Set `MIDTRANS_PUBLIC_BASE_URL=https://<domain-https-anda>` di `.env.backend.local` agar `/health` menandai `webhookConfigured: true`.

### Mekanisme Verifikasi Berlapis pada Backend
1. **Validasi Signature SHA-512**:
   ```text
   expected = SHA-512(order_id + status_code + gross_amount + MIDTRANS_SERVER_KEY)
   ```
   Dibandingkan memakai `crypto.timingSafeEqual`. Jika tidak cocok → respons `401 Unauthorized`.
2. **Double-Check ke Midtrans Get Status API**:
   Backend memanggil `GET https://api.sandbox.midtrans.com/v2/{order_id}/status` untuk memastikan status benar-benar resmi dari Midtrans.
3. **Verifikasi `gross_amount`**:
   Nilai dari Midtrans dibandingkan terhadap `fineBills/{billId}.amount` di Firestore (integer Rupiah).
4. **Monotonic Non-Downgrade & Idempotensi**:
   - Notifikasi duplikat tidak menggandakan update maupun notifikasi in-app.
   - Notifikasi `pending` yang tiba terlambat setelah `success` diabaikan.
   - Jika terjadi `refund`/`partial_refund`/`chargeback`, status pembayaran dan tagihan diperbarui secara transparan dan tercatat di `auditLogs`.

---

## 3. Fallback Saat Webhook Belum Bisa Menjangkau Localhost
Jika demo dijalankan sepenuhnya di laptop tanpa tunnel HTTPS publik:
1. Praktikan tetap bisa menyelesaikan pembayaran di halaman Midtrans Sandbox Simulator (`https://simulator.sandbox.midtrans.com/`).
2. Setelah pembayaran selesai, klik tombol **"Cek Status Pembayaran"** pada halaman detail tagihan (`/bills/[billId]`).
3. Tombol tersebut memanggil `GET /api/payments/:orderId/status` yang langsung menarik status resmi dari Midtrans Get Status API dan memperbarui tagihan + notifikasi secara atomik.

---

## 4. Tabel Mapping Status Midtrans → PraktiKu

| `transaction_status` Midtrans | `fraud_status` | Status `payments` | Status `fineBills` | Notifikasi In-App |
| :--- | :--- | :--- | :--- | :--- |
| `settlement` | — | `success` | `paid` | `payment_success` |
| `capture` | `accept` | `success` | `paid` | `payment_success` |
| `capture` | `challenge` | `pending` | `unpaid` | — |
| `pending` | — | `pending` | `unpaid` | — |
| `deny` / `cancel` / `expire` / `failure` | — | `failed` | `unpaid` (boleh retry orderId baru) | `payment_failed` |
| `refund` / `partial_refund` / `chargeback` | — | `failed` | `unpaid` (reversal dicatat di `auditLogs`) | `payment_failed` |

> **Catatan Penting:** Pelunasan tagihan (`fineBills.status = 'paid'`) **tidak pernah mengubah** `attendance.punctualityStatus` yang tetap tercatat `'late'`.
