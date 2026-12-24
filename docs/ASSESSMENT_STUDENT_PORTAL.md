# Tahap 5 — Portal Asesmen Murid

Tahap ini menambahkan jalur server untuk menerbitkan asesmen dan mengaksesnya dari akun murid.

## Alur akses
- Admin menerbitkan asesmen melalui `POST /api/assessments/:id/publish` dengan `{ "published": true }`.
- Penerbitan hanya menerima asesmen yang telah dikonfirmasi dan lolos validasi parser. Konten MATERIAL belum dapat diterbitkan sebagai asesmen.
- Murid mengambil daftar melalui `GET /api/student/assessments`.
- Murid membuka soal melalui `GET /api/student/assessment/:id`.
- Murid mengirim jawaban melalui `POST /api/student/assessment/:id` dengan `{ "responses": { ... } }`.

## Batas keamanan
- Semua endpoint penerbitan memerlukan sesi admin.
- Endpoint murid memerlukan sesi dengan role `student`.
- Asesmen harus berstatus `published` dan `classId` harus sama dengan kelas pada sesi murid.
- Proyeksi murid memakai `studentProjection`; kunci MCQ, MCMA, dan CATEGORY tidak dikirim ke browser.
- Penilaian MCQ, MCMA, dan CATEGORY dilakukan di server. Jawaban mentah dan hasil per soal disimpan pada koleksi privat `assessmentAttempts`.
- Pengiriman kedua untuk murid dan asesmen yang sama ditolak.

## Batas implementasi tahap ini
- Endpoint API dan mesin penilaian server tersedia. Antarmuka fullframe interaktif untuk mengerjakan asesmen belum dipasang pada halaman murid.
- Stimulus dan prompt masih disajikan sebagai teks hasil proyeksi aman; pemeliharaan format HTML, gambar, tabel visual, serta sanitizer allowlist akan menjadi pekerjaan terpisah sebelum konten HTML kaya ditampilkan.
- Belum ada analisis butir untuk guru pada tahap ini.
