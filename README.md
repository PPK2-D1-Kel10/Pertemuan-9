# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **app-example** directory and create a blank **app** directory where you can start developing.

### Other setup steps

- To set up ESLint for linting, run `npx expo lint`, or follow our guide on ["Using ESLint and Prettier"](https://docs.expo.dev/guides/using-eslint/)
- If you'd like to set up unit testing, follow our guide on ["Unit Testing with Jest"](https://docs.expo.dev/develop/unit-testing/)
- Learn more about the TypeScript setup in this template in our guide on ["Using TypeScript"](https://docs.expo.dev/guides/typescript/)

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.


## Sprint 4 ? Aslab (Poin 1 & 2)

Aslab adalah role baru (`aslab`), terpisah dari Asisten Praktikum (`asisten`, disebut Asprak pada distribusi) dan Praktikan (`praktikan`). Akun Aslab otomatis membuka Ruang Aslab pada `/home`. Registrasi publik tetap membuat Praktikan; administrator memberi role `aslab` pada dokumen `pertemuan8Data/app/users/{uid}` melalui Firebase Console/Admin SDK. Pengguna tidak dapat menaikkan role sendiri.

| SRS | Implementasi |
| --- | --- |
| SRS-01 | Tambah dan ubah nama, lokasi, koordinat, radius laboratorium. |
| SRS-02 | Tambah satu lab atau impor banyak lab untuk satu mata kuliah. |
| SRS-03 | Distribusi Praktikan satu per satu atau CSV berdasarkan UID akun dan ID kelas asal. |
| SRS-04 | Distribusi Asprak dengan role akun `asisten`, satu per satu atau CSV. |
| SRS-05 | Template CSV terpisah untuk laboratorium, praktikan, dan asprak; unduh pada web atau simpan melalui menu berbagi native. |
| SRS-06 | Scroll view pratinjau, edit/lengkapi tiap sel, Accept/Deny per baris. Edit mengembalikan keputusan ke pending. Semua baris harus ditinjau; hanya yang diterima disimpan secara atomik. |
| SRS-07 | Pindahkan anggota ke lab pada mata kuliah yang sama tanpa menulis ulang kelas atau jadwal. |
| SRS-08 | Radius dan grace period dipakai backend; tarif denda tetap satu kali setelah toleransi terlewati, nilai 0 menonaktifkan denda. |
| SRS-09 | Jumlah lab/praktikan unik, kegiatan setiap lab dari kelas anggotanya, lokasi, jadwal, status berjalan/terjadwal/selesai, filter hari/minggu/bulan WIB. |
| SRS-10 | Riwayat tagihan denda dan pemasukan diterima; Aslab mencatat pembayaran, catatan tidak dapat diubah atau digandakan. |

### Menjalankan Sprint 4

1. Jalankan `npm install`, lalu terapkan `firestore.rules` ke proyek Firebase tujuan menggunakan proses deployment proyek.
2. Berikan role `aslab` pada akun yang sudah terdaftar. Asprak/Praktikan yang akan didistribusikan juga harus sudah memiliki akun dan role yang sesuai.
3. Buat kelas/jadwal menggunakan alur Asisten yang sudah tersedia. Nama mata kuliah lab harus sama persis dengan `practicumName` pada kelas; UID akun dan ID kelas dapat dilihat di Firestore.
4. Masuk sebagai Aslab, tambahkan lab dan anggota melalui tab Laboratorium, Distribusi anggota, atau Bulk insert.
5. Restart backend (`npm run backend:p8`) untuk menerapkan kebijakan lokasi dan denda. Backend tetap memerlukan kredensial Asisten tepercaya seperti konfigurasi Pertemuan 8.
6. Untuk development build native, build ulang setelah penambahan modul DocumentPicker/FileSystem/Sharing. Web dapat dijalankan dengan `npm run web`.

Batas impor: 500 KB, maksimum 100 baris CSV, 100 lab atau 8 anggota diterima per penyimpanan untuk menjaga batas akses dokumen dalam transaksi Firestore. Impor menggunakan akun yang sudah terdaftar, tidak membuat akun Auth baru. Keanggotaan unik per kelas dan UID; gunakan Pindahkan untuk anggota yang sudah terdistribusi. Perpindahan dibatasi pada mata kuliah yang sama. Jadwal tetap menggunakan kelas asal; lokasi presensi mengikuti distribusi lab terbaru, termasuk pada detail sesi. Sesi tanpa distribusi tetap memakai konfigurasi lokasi lama dan tidak mendapat denda Sprint 4.

Pembayaran dicatat setelah Aslab menerima uang; fitur ini bukan integrasi payment gateway. Filter pemasukan memakai waktu pembayaran, filter tagihan memakai waktu presensi. Minggu dimulai Senin. Perubahan kebijakan lab berlaku untuk presensi berikutnya; denda yang sudah tersimpan tidak dihitung ulang.

### Validasi Sprint 4

- `npm run test:sprint4`: parser CSV, validasi konfigurasi, batas periode WIB, grace period dan denda.
- `npm run test:sprint4:rules`: khusus emulator Firestore terisolasi pada `127.0.0.1:8184`, project `demo-sprint4`, dengan `firestore.rules` proyek. Menguji otorisasi, penolakan eskalasi role, perpindahan tanpa perubahan sesi, transaksi denda, dan pembayaran immutable. Jangan arahkan ke cloud.
- `npx tsc --noEmit` dan `npm run lint`.

Rules dan aplikasi harus dirilis bersama; perubahan lokal tidak otomatis mengubah rules cloud atau role akun.
