# Tahap 5 — Portal Asesmen Murid

Tahap 5 menyediakan API dan viewer fullframe untuk asesmen MINOVA kelas 6.

## Alur akses
- Admin menerbitkan asesmen melalui `POST /api/assessments/:id/publish` dengan `{ "published": true }`.
- Penerbitan hanya menerima asesmen yang telah dikonfirmasi dan lolos validasi parser. Konten MATERIAL dapat diterbitkan sebagai materi baca: tanpa timer dan nilai, lewat `GET /api/student/materials` dan `GET /api/materials/:id`, dan ditampilkan di iframe `sandbox=""` (tanpa skrip).
- Portal murid memuat daftar asesmen melalui `GET /api/student/assessments`.
- Murid membuka asesmen melalui `GET /api/student/assessment/:id`.
- Server membuat waktu mulai dan tenggat satu kali per murid/asesmen. Membuka ulang asesmen tidak mengatur ulang tenggat.
- Murid mengirim jawaban melalui `POST /api/student/assessment/:id` dengan `{ "responses": { ... } }`.

## Viewer
- Untuk schema 1.2, gambar dan SVG dapat muncul pada stimulus, opsi, dan pernyataan. Ketuk media untuk membuka pop-up, lalu gunakan kontrol 2× untuk melihat detail. Stimulus panjang tampil di kolom kiri pada layar lebar dan dapat dibuka sebagai panel baca di ponsel.
- Kontrol ukuran huruf soal tersedia di kartu soal. Ragu-ragu muncul pada tombol, status soal, dan daftar nomor. Durasi per butir diperkirakan dari waktu soal tampil di perangkat, disimpan bersama draf, dan tersedia untuk analisis setelah pengumpulan.
- Viewer fullframe terpisah dari runner kuis HTML lama.
- Mendukung navigasi nomor soal, indikator progres, timer, stimulus GROUP, MCQ, MCMA, dan CATEGORY.
- Stimulus HTML ditampilkan di iframe dengan sandbox. Media SVG 1.2 mengikuti allowlist server dan dirender sebagai gambar. Prompt, opsi, dan pernyataan 1.2 dapat memakai notasi matematika ringan yang telah difilter.

## Batas keamanan
- Endpoint penerbitan memerlukan sesi admin.
- Endpoint murid memerlukan sesi dengan role `student`.
- Asesmen harus berstatus `published` dan `classId` harus sama dengan kelas pada sesi murid.
- Proyeksi murid memakai `studentProjection`; kunci MCQ, MCMA, dan CATEGORY tidak dikirim ke browser.
- Penilaian dilakukan di server. Jawaban dan hasil per soal disimpan pada koleksi privat `assessmentAttempts`.
- Dokumen attempt dibuat dengan precondition Firestore `exists=false` untuk mencegah pengumpulan ganda akibat dua permintaan bersamaan.
- Kunci jawaban tidak ditampilkan pada hasil murid.

## Batas implementasi
- Analisis butir dan halaman guru untuk melihat hasil belum dibuat.
- Draf jawaban belum disimpan otomatis; keluar sebelum mengumpulkan akan menghilangkan jawaban lokal. Tenggat tetap berjalan.
- Pengujian mandiri telah ditambahkan pada `npm test`, tetapi harus dijalankan di lingkungan Node.js 22 sebelum dianggap lulus.


## Tahap 6 — Hasil dan Analisis Asesmen
- Admin dapat membuka `GET /api/assessments/:id/results` untuk rekap kelas dan analisis butir.
- Endpoint hanya menerima sesi admin; hasil murid tetap tidak menyertakan kunci.
- Rekap mencakup seluruh daftar siswa kelas: sudah mengumpulkan, sedang mengerjakan (jika waktu mulai tercatat), dan belum mulai.
- Analisis butir menghitung jumlah benar dan indeks kemudahan dari peserta yang telah mengumpulkan. Kategori deskriptif: ≥70% mudah, 40–69,9% sedang, dan <40% sulit.
- Rincian jawaban dan kunci hanya dikirim melalui endpoint admin untuk membantu koreksi dan refleksi.
- Akses guru mapel belum diaktifkan karena sistem autentikasi saat ini baru memiliki role admin dan student.


## Tahap 7 — Akun Guru Mapel dan Batas Akses
- Admin membuat akun guru melalui panel **Akun Guru Mapel** dan menetapkan pasangan kelas–mata pelajaran (IND/MAT).
- Username guru unik; kata sandi minimal 8 karakter disimpan sebagai hash scrypt dengan salt acak.
- Admin dapat menonaktifkan akun untuk mencabut akses. Status dan penugasan diperiksa ulang di server.
- Guru hanya melihat asesmen, menerbitkan/menarik publikasi, dan melihat hasil untuk pasangan kelas–mata pelajaran yang ditugaskan.
- Guru tidak memiliki akses ke `GET/PUT /api/data`, PIN siswa, sesi live buatan admin atau guru lain, manajemen kelas, atau akun guru lain.
- Murid tetap hanya mengakses asesmen published milik kelasnya; proyeksi murid tidak menyertakan kunci.
- Impor file HTML melalui antarmuka masih dikelola admin; endpoint impor juga memeriksa penugasan jika sesi guru menggunakannya.


## Tahap 8 — Penguatan Keamanan dan Pengujian
- Endpoint login membatasi percobaan login gagal berdasarkan identitas akun dan alamat IP dalam jendela tetap 15 menit; reservasi dibatalkan setelah autentikasi berhasil.
- Batas akun: 10 percobaan per 15 menit. Batas IP: 300 percobaan per 15 menit agar satu jaringan sekolah tidak mudah memblokir seluruh murid yang berbagi koneksi.
- Slot percobaan disimpan dengan operasi create-only (precondition exists=false) pada Firestore, bukan penghitung memori per-instance. Identitas pembatas disimpan sebagai digest, bukan teks mentah. Reservasi slot dilepas pada login berhasil agar pengguna yang sah tidak terkunci oleh aktivitas login normal.
- Respons saat batas tercapai menggunakan HTTP 429 dan header Retry-After: 900.
- Self-check baru menguji reservasi slot serentak, kedaluwarsa jendela, batas akses lintas role, penyaringan asesmen sesuai penugasan guru, dan proyeksi asesmen murid tanpa properti kunci jawaban.
- Jalankan seluruh pemeriksaan dengan npm test; workflow GitHub Actions juga memeriksa sintaks modul pembatas login.
- Catatan: pembatas menggunakan fixed window 15 menit; ini bukan sistem deteksi bot adaptif atau CAPTCHA. Pengujian integrasi berjalan pada penyimpanan memori lokal; pengujian Firestore produksi dan browser end-to-end tetap perlu dilakukan sebelum rilis.


## Tahap 9 — Penyempurnaan UI/UX dan Responsivitas
- Aturan tampilan responsif dipusatkan pada `mobile.css`, yang dimuat setelah stylesheet dasar.
- Penyempurnaan mencakup navigasi admin, kartu dan statistik portal guru/murid, toolbar, tabel yang dapat digulir horizontal, form, modal, serta viewer asesmen.
- Area interaktif mendapat ukuran sentuh minimum yang lebih nyaman dan indikator fokus keyboard yang jelas.
- Tata letak menyesuaikan breakpoint 900px, 640px, dan 380px; preferensi `prefers-reduced-motion` dihormati.
- Self-check `test/responsive-ui.selfcheck.js` memeriksa keberadaan breakpoint, style portal, fokus keyboard, dan reduced motion.
- Perubahan ini tidak mengubah API, aturan penilaian, timer, maupun pembatasan akses.
- Validasi tampilan melalui browser pada perangkat fisik dan pengujian visual lintas browser tetap menjadi bagian uji akhir Tahap 10.


## Tahap 10 — Validasi Alur End-to-End dan Kesiapan Rilis

### Cakupan tes otomatis
- Self-check API diperluas untuk memeriksa penolakan impor HTML yang belum dikonfirmasi.
- Murid hanya melihat asesmen terbit pada kelasnya sendiri.
- Memulai asesmen membuat tenggat di server; membuka ulang asesmen mempertahankan tenggat yang sama.
- Proyeksi soal dan respons awal murid tidak memuat properti kunci jawaban.
- Pengumpulan jawaban menghitung nilai di server, memperbarui status murid, dan menolak pengumpulan kedua.
- Guru dapat melihat hasil hanya untuk pasangan kelas–mata pelajaran yang ditugaskan; admin dapat melihat hasil asesmen.
- Pemeriksaan pembatasan login tetap dijalankan sebagai bagian dari suite.

### Batas validasi
- Suite API memakai penyimpanan memori terisolasi dan bukan pengujian Firebase/Firestore produksi.
- Workflow CI menjalankan pemeriksaan sintaks dan seluruh self-check pada Node.js 22.
- Belum ada browser automation lintas browser, pengujian perangkat fisik, pengujian beban, maupun uji pemulihan jaringan.
- Sebelum rilis operasional, lakukan uji manual dengan akun uji admin, guru IND/MAT, serta murid dari dua kelas; verifikasi juga konfigurasi Firebase/Vercel dan aturan akses proyek.
- Jangan gunakan data murid nyata untuk uji coba. Gunakan akun dan data simulasi.

### Checklist rilis
- [ ] CI pada commit rilis berstatus sukses.
- [ ] Variabel lingkungan production sudah ditinjau tanpa membagikan nilainya.
- [ ] Firestore production diuji dengan data simulasi dan kredensial terbatas.
- [ ] Login, logout, isolasi kelas/mapel, impor, pemeriksaan, publikasi, pengerjaan, tenggat, nilai, dan hasil diuji melalui browser.
- [ ] Tampilan diperiksa pada ponsel dan desktop.
- [ ] Cadangan dan prosedur pemulihan data ditetapkan.
- [ ] PR ditinjau sebelum status Draft diubah atau digabung.


## Live Session guru

Guru aktif dapat membuat sesi (`POST /api/sessions`) dari file HTML sendiri. Daftar peserta hanya dapat dilihat pembuat sesi dan admin; guru lain menerima 404. Materi dan sesi belum dapat dihapus dari aplikasi.
