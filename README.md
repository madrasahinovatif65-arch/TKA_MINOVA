# TKA MINOVa

Versi lokal untuk manajemen kelas, daftar siswa, presensi, kuis, dan riwayat nilai.

## Menjalankan

Butuh Node.js 18 atau lebih baru. Dari folder proyek:

```powershell
npm start
```

Buka http://localhost:3000. Data disimpan pada `localStorage` browser, sehingga tetap tersedia di browser dan perangkat yang sama. PIN siswa disimpan sebagai teks biasa secara lokal; jangan gunakan PIN asli sebelum autentikasi dan penyimpanan aman server diterapkan.

## Kuis dan riwayat nilai

Pilih **Dashboard kuis** di sidebar untuk membuat daftar kuis kelas dengan judul, tanggal, dan durasi. Pilih **Catat nilai** pada kuis atau buka **Riwayat nilai** untuk mencatat nilai manual/per kuis, melihat rata-rata, dan memfilter kelas. Pembuatan kuis di versi lokal ini belum menjalankan asesmen interaktif untuk siswa; nilai dimasukkan oleh guru.

## Impor siswa

Di detail kelas, pilih **Unduh template Excel (.xlsx)**. Kolom: 
omor_absen, 
ama, pin (PIN harus 4 digit). Isi satu siswa per baris, simpan CSV UTF-8 atau Excel .xlsx, lalu pilih **Impor Excel / CSV**. Aplikasi memvalidasi nomor absen dan PIN duplikat, menampilkan pratinjau, lalu menambahkan semua baris sekaligus. CSV bisa dipakai tanpa internet; .xlsx memerlukan internet untuk memuat parser Excel dari CDN.

## Bagikan kuis di jaringan lokal

Jalankan 
pm start, unggah file HTML pada Dashboard kuis, lalu tekan **Bagikan ke murid** dan **Buat kode & tautan**. Murid membuka tautan /join/KODE atau memasukkan kode sesi pada halaman join. Untuk perangkat lain, cari alamat IPv4 komputer guru dengan ipconfig dan gunakan http://IP-KOMPUTER:3000/join/KODE; keduanya harus pada Wi-Fi sama dan Windows Firewall perlu mengizinkan Node.js/port 3000. Sesi dan kiriman jawaban tersimpan dalam memori server; restart server menghapusnya. Jawaban yang dicatat adalah teks konten kuis (atau penanda selesai), bukan jawaban terstruktur kecuali HTML kuis mengirim protokol khusus. Gunakan hanya data demo di jaringan lokal tepercaya; server belum punya login guru atau perlindungan PIN.

Alamat IPv4 komputer guru didapat dari ipconfig → Wireless LAN adapter Wi-Fi → IPv4 Address. Contoh: http://192.168.1.10:3000/join/123456; atau buka http://192.168.1.10:3000 lalu masukkan kode.
