# Tahap 5 — Portal Asesmen Murid

Tahap 5 menyediakan API dan viewer fullframe untuk asesmen MINOVA kelas 6.

## Alur akses
- Admin menerbitkan asesmen melalui `POST /api/assessments/:id/publish` dengan `{ "published": true }`.
- Penerbitan hanya menerima asesmen yang telah dikonfirmasi dan lolos validasi parser. Konten MATERIAL belum dapat diterbitkan sebagai asesmen.
- Portal murid memuat daftar asesmen melalui `GET /api/student/assessments`.
- Murid membuka asesmen melalui `GET /api/student/assessment/:id`.
- Server membuat waktu mulai dan tenggat satu kali per murid/asesmen. Membuka ulang asesmen tidak mengatur ulang tenggat.
- Murid mengirim jawaban melalui `POST /api/student/assessment/:id` dengan `{ "responses": { ... } }`.

## Viewer
- Viewer fullframe terpisah dari runner kuis HTML lama.
- Mendukung navigasi nomor soal, indikator progres, timer, stimulus GROUP, MCQ, MCMA, dan CATEGORY.
- Stimulus dan prompt dirender sebagai teks biasa melalui `textContent` atau HTML-escape. Upload HTML asli tidak pernah dimasukkan ke `innerHTML` maupun dijalankan.
- Pada versi ini, format HTML kaya, gambar, tabel visual, dan grafik belum dipertahankan; parser mengirim proyeksi teks yang aman.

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
