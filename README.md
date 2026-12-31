# TKA MINOVA

Aplikasi manajemen kelas, murid, presensi pertemuan, kuis, asesmen, dan riwayat nilai.

## Persyaratan

- Node.js 22
- Firebase/Firestore untuk penyimpanan persisten pada production
- `SESSION_SECRET` dan `PIN_PEPPER` sebagai rahasia server yang berbeda

## Konfigurasi

Salin `.env.example` menjadi `.env.local` untuk pengembangan lokal:

```bash
cp .env.example .env.local
```

Variabel server:

| Variabel | Kegunaan |
|---|---|
| `ADMIN_USERNAME` | ID admin; default `admin` |
| `ADMIN_PASSWORD` | Kredensial admin lama untuk aktivasi PIN satu kali. Hapus dari environment setelah PIN admin berhasil diaktifkan. |
| `SESSION_SECRET` | Kunci acak yang kuat untuk menandatangani cookie sesi. Wajib dan terpisah dari PIN serta `PIN_PEPPER`. |
| `PIN_PEPPER` | Rahasia acak server untuk memperkuat hash PIN. Harus stabil dan disimpan aman. |
| `FIREBASE_SERVICE_ACCOUNT` atau tiga variabel Firebase terpisah | Koneksi Firestore. Wajib untuk production. |

Gunakan nilai acak yang kuat dan berbeda untuk `SESSION_SECRET` serta `PIN_PEPPER`. Jangan memasukkannya ke frontend, repositori, log, atau file yang dibagikan. Kehilangan atau mengganti `PIN_PEPPER` tanpa migrasi akan membuat hash PIN yang sudah ada tidak dapat diverifikasi.

Tanpa Firestore, penyimpanan lokal menggunakan memori dan akan hilang ketika proses server berhenti. Mode tersebut hanya untuk pengembangan atau data uji, bukan production.

## Kebijakan PIN

Semua akun menggunakan PIN numerik. Angka nol di depan tetap menjadi bagian PIN.

| Akun | Panjang PIN |
|---|---:|
| Murid | 4 digit |
| Guru | 6 digit |
| Admin | 8 digit |

Backend menentukan peran berdasarkan akun yang ditemukan, bukan berdasarkan pilihan jenis akun pada halaman login. Pilihan jenis akun hanya mengatur panjang input dan keyboard numerik.

PIN di-hash dengan scrypt, salt acak per akun, dan rahasia server `PIN_PEPPER`. PIN mentah tidak disimpan di `app/state`, tidak dikirim kembali pada respons data profil, dan tidak disertakan pada file ekspor daftar murid.

### Aktivasi awal admin

Setelah pembaruan PIN diterapkan:

1. Pilih jenis akun **Admin** pada halaman login.
2. Pada bagian **Aktivasi PIN Admin Pertama Kali**, masukkan kredensial admin lama dari `ADMIN_PASSWORD`.
3. Tetapkan PIN admin baru tepat 8 digit.
4. Setelah aktivasi berhasil, masuk menggunakan `ADMIN_USERNAME` dan PIN baru.
5. Hapus `ADMIN_PASSWORD` dari environment deployment setelah memastikan PIN baru dapat digunakan.

Aktivasi hanya dapat dilakukan satu kali. PIN admin berikutnya dapat diganti melalui kartu **Keamanan Akun Admin** di halaman ringkasan admin. Pergantian PIN membatalkan sesi admin pada perangkat lain.

### Migrasi akun lama

- **Murid:** ketika admin pertama kali membuka data setelah pembaruan, PIN lama yang valid di-hash dan kolom teksnya dihapus dari `app/state`. PIN murid tetap sama. Jika PIN lama tidak valid atau kosong, admin perlu menetapkan PIN baru melalui Edit Murid.
- **Guru:** kata sandi lama tidak dapat dipulihkan dari hash. Admin perlu membuka Manajemen Guru, memilih Edit, lalu menetapkan PIN baru tepat 6 digit. Hash kata sandi lama dihapus ketika PIN baru disimpan.
- **Admin:** gunakan aktivasi satu kali di atas untuk mengganti kredensial lama dengan PIN 8 digit.

Admin tidak dapat melihat PIN lama. Fitur Edit hanya menerima PIN baru; kosongkan kolom PIN saat mengedit murid atau guru untuk mempertahankan PIN yang sudah aktif.

## Menjalankan aplikasi

```bash
npm start
```

Buka http://localhost:3000.

Jalankan pemeriksaan otomatis:

```bash
npm test
```

## Impor dan ekspor murid

Pada detail kelas, pilih **Download Template Excel** untuk memperoleh template dengan kolom:

- `nomor_absen`
- `nama_murid`
- `id_login`
- `pin` (tepat 4 digit untuk akun murid)

Impor menerima Excel/CSV dan memvalidasi nomor absen, ID login, serta PIN. Ekspor daftar murid tidak menyertakan PIN. Gunakan template impor hanya ketika menambahkan murid atau menetapkan PIN baru.

## Kuis dan riwayat nilai

Pilih **Dashboard Kuis** untuk mengelola kuis lama dan riwayatnya. Jalur tersebut dipertahankan untuk kompatibilitas data. Asesmen TKA MINOVA baru menggunakan impor HTML terstandar dan validasi model soal di server.

### Builder visual Asesmen TKA MINOVA

Admin dan guru dapat membuat asesmen melalui tombol **Buat Asesmen TKA MINOVA** atau **Buat Asesmen** pada portal guru. Pilih kelas/mapel, jenis latihan atau ujian, durasi, stimulus opsional, lalu susun butir PG, PGK, dan Kategori. Builder menyediakan pratinjau yang tidak menampilkan kunci jawaban maupun metadata penilaian kepada murid. Penyimpanan membuat draf; penerbitan dilakukan secara terpisah setelah pemeriksaan.

### Standar model soal Asesmen TKA MINOVA

Asesmen baru hanya menerima tiga model soal:

- **Pilihan Ganda Sederhana (MCQ):** tepat 4 opsi A–D, tepat 1 jawaban benar (radio button).
- **Pilihan Ganda Kompleks (MCMA):** tepat 3 opsi A–C, minimal 2 dan maksimal 3 jawaban benar (checkbox).
- **Pilihan Ganda Kompleks Kategori (CATEGORY):** tepat 3 pernyataan per tabel; setiap baris dijawab independen dengan pasangan **Benar/Salah** atau **Sesuai/Tidak Sesuai**.

Kunci jawaban setiap baris Kategori dipilih secara independen; semua baris boleh berkunci sama, tanpa pola selang-seling yang dipaksakan. Maksimal 30 soal dan durasi maksimal 75 menit. Server menerima schema HTML 1.1 dan 1.2. Struktur soal tunggal/kelompok stimulus, level kognitif, indikator, serta bobot tetap divalidasi oleh server. Builder kuis terstruktur dan kuis HTML lama tidak diperlakukan sebagai format standar asesmen TKA MINOVA.

## Uji coba Program TKA 2027

Untuk mengganti paket contoh dengan Diagnosis dan Kartu Jurus dari file, gunakan [Skema Parser HTML TKA MINOVA](docs/SKEMA_PARSER_HTML_TKA.md).

1. Masuk sebagai guru yang ditugaskan Matematika. Buka **Program TKA**, pilih satu kelas, lalu pilih **Buka diagnosis kelas**.
2. Masuk sebagai murid kelas tersebut. Di **Program TKA**, kerjakan enam soal diagnosis tentang pembacaan tabel, pembanding, dan persentase. Dua matriks dan jadwal tersedia walaupun kelas belum membuka diagnosis.
3. Kembali sebagai guru, muat ulang hasil kelas, tinjau bukti, dan tetapkan satu latihan. Status **Perlu cek lagi** berarti dua butir awal untuk kemampuan itu memberi hasil yang berbeda.
4. Murid membuka status terbaru, membaca Kartu Jurus, dan mengerjakan dua soal cek ulang. Jika keduanya benar, pembahasan dan status **Cek ulang selesai** muncul.

Pilot mencatat satu pengumpulan diagnosis dan satu penetapan latihan per murid. Hasil program disimpan terpisah dari nilai dan percobaan Asesmen MINOVA. Jadwal memakai hari kalender WIB dan tanggal yang diberikan madrasah. Uji lokal sebaiknya memakai akun dan data simulasi.

## Jawaban kuis HTML

Pada kuis kelas dan tautan token, isian `input`, `select`, dan `textarea` yang sudah ada saat halaman kuis dimuat otomatis tersimpan di perangkat murid sampai dikumpulkan.

Jika jawaban disimpan lewat tombol atau soal dibuat satu per satu dengan JavaScript:

```js
const jawaban = window.tkaDraft?.load() || {};
window.tkaDraft?.save(jawaban);
```

Live Session (kode 6 digit) memakai jembatan draf yang sama: isian dan sisa waktu bertahan saat halaman dimuat ulang, selama peserta memasukkan nama yang sama di perangkat yang sama.

## Berbagi kuis pada jaringan lokal

Jalankan `npm start`, unggah file HTML pada Dashboard Kuis, lalu pilih **Bagikan ke Murid** dan **Buat Kode & Tautan**. Untuk perangkat lain pada Wi-Fi yang sama, gunakan alamat IPv4 komputer guru, misalnya:

`http://192.168.1.10:3000/join/123456`

Sesi Live Session lokal tersimpan di memori server dan akan hilang ketika proses server dimulai ulang. Gunakan hanya untuk kegiatan uji pada jaringan tepercaya.
