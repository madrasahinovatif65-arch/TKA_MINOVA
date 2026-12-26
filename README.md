# TKA MINOVa

Versi lokal untuk manajemen kelas, daftar siswa, presensi, kuis, dan riwayat nilai.

## Setup

Butuh Node.js 18 atau lebih baru.

### 1. Environment Variables

Salin `.env.example` ke `.env.local`:

```bash
cp .env.example .env.local
```

Konfigurasi login:
- `ADMIN_PASSWORD`: Password admin (wajib di production)
- `ADMIN_USERNAME`: Username admin (opsional, default `admin`)
- `FIREBASE_SERVICE_ACCOUNT` atau `FIREBASE_PROJECT_ID` + credential lain (optional, untuk persistent storage)

Tanpa Firebase, data tersimpan di memory + localStorage browser.

Login menggunakan satu formulir: admin memasukkan `ADMIN_USERNAME` dan `ADMIN_PASSWORD`; siswa memasukkan **ID Login** yang terlihat pada daftar siswa di dashboard admin dan PIN 4 digitnya.

### 2. Jalankan Server

```bash
npm start
```

Buka http://localhost:3000.

## Kuis dan riwayat nilai

Pilih **Dashboard kuis** di sidebar untuk membuat daftar kuis kelas dengan judul, tanggal, dan durasi. Pilih **Catat nilai** pada kuis atau buka **Riwayat nilai** untuk mencatat nilai manual/per kuis, melihat rata-rata, dan memfilter kelas. Pembuatan kuis di versi lokal ini belum menjalankan asesmen interaktif untuk siswa; nilai dimasukkan oleh guru.

## Jawaban kuis HTML saat halaman dimuat ulang

Pada kuis kelas dan tautan token, isian `input`, `select`, dan `textarea` yang sudah ada saat halaman kuis dimuat otomatis tersimpan di perangkat murid sampai dikumpulkan. File kuis tidak perlu diubah.

Jika jawaban disimpan lewat tombol, atau soal digambar satu per satu dengan JavaScript, simpan keadaannya sendiri:

```js
const jawaban = window.tkaDraft?.load() || {};   // saat kuis mulai, lalu tampilkan kembali
window.tkaDraft?.save(jawaban);                  // setiap kali jawaban berubah
```

Live Session (kode 6 digit) belum menyimpan draf.

## Impor siswa

Di detail kelas, pilih **Unduh template Excel (.xlsx)**. Kolom: 
omor_absen, 
ama, pin (PIN harus 4 digit). Isi satu siswa per baris, simpan CSV UTF-8 atau Excel .xlsx, lalu pilih **Impor Excel / CSV**. Aplikasi memvalidasi nomor absen dan PIN duplikat, menampilkan pratinjau, lalu menambahkan semua baris sekaligus. CSV bisa dipakai tanpa internet; .xlsx memerlukan internet untuk memuat parser Excel dari CDN.

## Bagikan kuis di jaringan lokal

Jalankan 
pm start, unggah file HTML pada Dashboard kuis, lalu tekan **Bagikan ke murid** dan **Buat kode & tautan**. Murid membuka tautan /join/KODE atau memasukkan kode sesi pada halaman join. Untuk perangkat lain, cari alamat IPv4 komputer guru dengan ipconfig dan gunakan http://IP-KOMPUTER:3000/join/KODE; keduanya harus pada Wi-Fi sama dan Windows Firewall perlu mengizinkan Node.js/port 3000. Sesi dan kiriman jawaban tersimpan dalam memori server; restart server menghapusnya. Jawaban yang dicatat adalah teks konten kuis (atau penanda selesai), bukan jawaban terstruktur kecuali HTML kuis mengirim protokol khusus. Gunakan hanya data demo di jaringan lokal tepercaya; server belum punya login guru atau perlindungan PIN.

Alamat IPv4 komputer guru didapat dari ipconfig → Wireless LAN adapter Wi-Fi → IPv4 Address. Contoh: http://192.168.1.10:3000/join/123456; atau buka http://192.168.1.10:3000 lalu masukkan kode.
