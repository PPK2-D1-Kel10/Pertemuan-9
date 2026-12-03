# Panduan Kalibrasi Lokasi Laboratorium & Troubleshooting Presensi Lokasi

Dokumen ini menjelaskan akar masalah laporan presentasi *"semua Praktikan terdeteksi di luar radius"* serta prosedur kalibrasi laboratorium yang benar.

---

## 1. Akar Masalah yang Ditemukan & Diperbaiki

1. **Koordinat Seed Contoh Jakarta `(-6.2, 106.8)`**:
   - Data lab demo awal memakai koordinat contoh Jakarta (~440 km dari Semarang).
   - Selain itu, sesi yang sudah berstatus `open` membekukan koordinat di `policySnapshot`; mengedit lab saja tidak mengubah sesi lama yang terlanjur terbuka.
2. **Label UI yang Menyamakan Semua Error sebagai "Di Luar Radius"**:
   - Sebelumnya `LocationAttendanceScreen` selalu menampilkan badge `Di Luar Radius` untuk semua kegagalan validasi, padahal penyebab sebenarnya bisa berupa `poor_accuracy` (akurasi Wi-Fi laptop > batas), `stale_location`, atau `backend_unavailable`.
3. **Batas Akurasi Default Terlalu Ketat untuk Browser Desktop/Indoor**:
   - Browser desktop berbasis Wi-Fi sering melaporkan akurasi `60–100 m`, sementara default sebelumnya `50 m`. Default kini dinaikkan ke `100 m` (tetap dapat dikonfigurasi Aslab per lab `5–500 m`) dan lokasi mengambil sampel high-accuracy terbaik dengan 1x retry otomatis.
4. **Sesi Tidak Difilter per Lab Membership Praktikan**:
   - Praktikan sebelumnya bisa membuka sesi dari lab lain yang bukan penempatannya. Kini `ScheduleScreen` dan `HomeScreen` memfilter sesi secara real-time berdasarkan `labMemberships` aktif Praktikan.

---

## 2. Langkah Kalibrasi Lokasi Lab (Aslab)

1. Login sebagai **Aslab** -> buka **Laboratorium** (`/labs`).
2. Jika muncul peringatan kuning *"Koordinat lab ini masih memakai contoh demo Jakarta (-6.2, 106.8)"*, klik **Edit & Kebijakan**.
3. Pilih titik lokasi aktual laboratorium menggunakan salah satu cara:
   - Klik langsung pada **Peta Interaktif OpenStreetMap** di dalam modal (lingkaran radius langsung tampil real-time), atau
   - Tekan **Gunakan Lokasi Saya sebagai Titik Laboratorium** saat berada di ruangan lab/demo.
4. Atur:
   - **Radius Presensi**: misal `100` meter (atau `150` meter untuk gedung bertingkat).
   - **Batas Akurasi Maksimal**: disarankan `100`–`150` meter untuk pengujian lintas HP & laptop indoor (jangan terlalu longgar agar validasi tetap bermakna).
5. Simpan perubahan.
6. **Penting**: Minta **Asprak** membuka **sesi baru** (atau sesi yang masih `Belum Dibuka`) agar `policySnapshot` sesi membekukan koordinat terkalibrasi terbaru.

---

## 3. Arti Status Badge pada Halaman Presensi

| Badge | Arti & Solusi |
| :--- | :--- |
| **Dalam Radius** | Jarak & akurasi valid terhadap titik lab; tombol **Konfirmasi Kehadiran** aktif. |
| **Di Luar Radius** | Jarak Haversine aktual > radius lab. Cek peta OSM untuk memastikan posisi Anda dan koordinat lab benar. |
| **Akurasi Tidak Mencukupi** | Margin error GPS/Wi-Fi (`±m`) melebihi batas `maxAccuracyMeters` lab. Aktifkan GPS presisi tinggi (HP) atau tekan **Perbarui Lokasi**. |
| **Lokasi Belum Tersedia** | Belum menekan **Periksa Lokasi**, izin ditolak, atau data lokasi kedaluwarsa (> 120 detik). |
| **Sesi Belum Dibuka** | Asprak belum menekan **Buka Sesi**. |
| **Sesi Sudah Ditutup** | Asprak telah menutup sesi presensi. |
| **Backend Tidak Tersedia** | Server backend validasi (`EXPO_PUBLIC_BACKEND_URL`) belum aktif atau tidak terjangkau. |
