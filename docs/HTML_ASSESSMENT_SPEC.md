# TKA MINOVA — Spesifikasi HTML Materi dan Asesmen

Status: schema 1.1 dan 1.2 aktif. Schema 1.0 tidak didukung.

Untuk panduan penulisan Materi, Latihan, Try Out, Diagnosis, dan Kartu Jurus, lihat [Skema Parser HTML TKA MINOVA](SKEMA_PARSER_HTML_TKA.md).

## 1. Tujuan dan batas produk

TKA MINOVA ditujukan khusus untuk murid kelas 6 MI dengan dua mata pelajaran:
- Bahasa Indonesia (`IND`)
- Matematika (`MAT`)

Peran aplikasi:
- `admin`: mengelola pengguna, kelas, penugasan, konten, dan pemantauan lintas mapel.
- `teacher`: mengelola konten dan hasil untuk mata pelajaran yang ditugaskan.
- `student`: mengakses materi dan mengerjakan latihan/ujian yang ditugaskan.

Jenis konten:
- `MATERIAL`: materi, tanpa penilaian.
- `PRACTICE`: latihan, jawaban dan hasil disimpan untuk umpan balik.
- `EXAM`: ujian/simulasi, penilaian dan analisis dilakukan server.

Materi dan asesmen dibuka melalui viewer fullframe yang responsif. Fullframe adalah pengalaman tampilan, bukan izin untuk menjalankan HTML unggahan dengan hak akses aplikasi utama.

## 2. Prinsip arsitektur

1. HTML adalah sumber tampilan dan, bila tersedia, sumber metadata soal.
2. Backend adalah sumber kebenaran untuk kunci, aturan skor, hasil, dan analitik.
3. Kunci jawaban tidak boleh dikirim ke browser murid, termasuk melalui komentar HTML, atribut tersembunyi, JavaScript, CSS, atau payload API.
4. File unggahan dianggap tidak tepercaya. File harus divalidasi dan disanitasi; konten aktif harus diisolasi dari origin aplikasi.
5. Parser tidak boleh menebak kunci atau indikator yang tidak dapat dipastikan.
6. Konten dan asesmen yang sudah pernah dikerjakan harus immutable per versi. Revisi membuat versi baru.
7. Satu stimulus boleh dipakai bersama oleh soal dengan tipe jawaban berbeda.
8. Analisis hanya dihitung dari respons yang tersimpan di server, bukan skor kiriman browser.

## 3. Dua jalur unggah (Opsi C)

### A. HTML standar MINOVA
- Parser membaca blok JSON `<script type="application/json" id="minova-config">`.
- Struktur metadata divalidasi terhadap schema version.
- Jika valid, data soal dan kunci dipisahkan: HTML publik untuk murid; answer key dan metadata privat untuk server.
- Guru tetap melihat ringkasan hasil parsing sebelum menerbitkan.

### B. HTML biasa
- Parser mencoba mendeteksi elemen yang diberi atribut semantik, misalnya `data-minova-question`, `data-question-id`, `data-question-type`, `data-option-id`, dan `data-answer`.
- Sistem boleh mengenali pola umum HTML, tetapi hasil deteksi hanya kandidat.
- Kunci, tipe, opsi, stimulus, indikator, level kognitif, dan bobot yang ambigu harus dikonfirmasi guru.
- Jika kunci tidak tersedia atau tidak dapat dipastikan, konten tidak boleh diterbitkan sebagai asesmen otomatis. Guru dapat mengunggah ulang dalam format standar atau melengkapi metadata melalui layar pemeriksaan.
- Untuk HTML biasa yang hanya berisi tampilan interaktif dengan logika JavaScript tertutup, MINOVA tidak boleh mengklaim dapat mengekstrak jawaban dengan akurat. Diperlukan adapter/protokol respons yang disetujui.

## 4. Metadata kanonis

Contoh kerangka:

```json
{
  "schema_version": "1.1",
  "content_type": "EXAM",
  "title": "Simulasi TKA Matematika",
  "subject": "MAT",
  "grade": 6,
  "duration_minutes": 60,
  "stimuli": [
    {
      "id": "ST-001",
      "type": "html",
      "content": "<p>Stimulus bacaan, tabel, grafik, atau ilustrasi.</p>"
    }
  ],
  "questions": [
    {
      "id": "MAT-001",
      "type": "MCQ",
      "structure": "SINGLE",
      "stimulus_id": null,
      "prompt": "Berapakah hasil 12 x 8?",
      "options": [
        { "id": "A", "text": "86" },
        { "id": "B", "text": "96" },
        { "id": "C", "text": "108" },
        { "id": "D", "text": "112" }
      ],
      "answer": ["B"],
      "indicator": "Melakukan perkalian bilangan",
      "cognitive_level": "KU",
      "points": 1,
      "scoring": "EXACT"
    },
    {
      "id": "MAT-002",
      "type": "MCMA",
      "structure": "GROUP",
      "stimulus_id": "ST-001",
      "prompt": "Pilih semua pernyataan yang benar.",
      "options": [
        { "id": "A", "text": "Pernyataan A" },
        { "id": "B", "text": "Pernyataan B" },
        { "id": "C", "text": "Pernyataan C" }
      ],
      "answer": ["A", "C"],
      "indicator": "Menafsirkan informasi",
      "cognitive_level": "R",
      "points": 1,
      "scoring": "EXACT"
    },
    {
      "id": "MAT-003",
      "type": "CATEGORY",
      "structure": "GROUP",
      "stimulus_id": "ST-001",
      "prompt": "Tentukan kategori untuk setiap pernyataan.",
      "categories": [
        { "id": "TRUE", "label": "Benar" },
        { "id": "FALSE", "label": "Salah" }
      ],
      "statements": [
        { "id": "S1", "text": "Pernyataan pertama", "answer": "TRUE" },
        { "id": "S2", "text": "Pernyataan kedua", "answer": "TRUE" },
        { "id": "S3", "text": "Pernyataan ketiga", "answer": "FALSE" }
      ],
      "indicator": "Mengevaluasi informasi",
      "cognitive_level": "AP",
      "points": 2,
      "scoring": "EXACT"
    }
  ]
}
```

## 5. Kamus nilai

### Tipe jawaban
- `MCQ`: satu pilihan benar; respons berupa satu option ID.
- `MCMA`: tepat tiga opsi (A–C); minimal dua opsi benar dan ketiganya boleh benar. Respons berupa himpunan option ID.
- `CATEGORY`: setiap pernyataan dijawab secara mandiri dengan satu category ID.

### Struktur soal
- `SINGLE`: soal berdiri sendiri; `stimulus_id` harus null.
- `GROUP`: soal terkait stimulus; `stimulus_id` harus mengacu ke stimulus yang ada.

Satu stimulus dapat dipakai oleh banyak soal dan tipe soal yang berbeda.

### Level kognitif
- `KU`: Knowing and Understanding.
- `AP`: Applying.
- `R`: Reasoning.

### Penskoran awal
- `EXACT`: skor penuh hanya jika seluruh respons pada butir cocok dengan kunci; selain itu nol.
- Tidak ada pengurangan nilai untuk jawaban salah.
- Untuk CATEGORY, semua pernyataan dalam satu butir harus tepat untuk memperoleh skor penuh pada versi awal.
- Desain data tetap menyediakan ruang bagi metode penskoran parsial di versi mendatang, tetapi tidak diaktifkan pada tahap awal.
- Bobot `points` adalah nilai maksimum butir dan harus positif.

## 6. Bentuk respons yang disimpan

Respons disimpan per question ID:
- MCQ: string option ID.
- MCMA: array option ID.
- CATEGORY: object berisi statement ID dan category ID.

Contoh:
```json
{
  "MAT-001": "B",
  "MAT-002": ["A", "C"],
  "MAT-003": { "S1": "TRUE", "S2": "FALSE" }
}
```

Server harus menolak ID soal, opsi, pernyataan, atau kategori yang tidak terdaftar. Respons tidak boleh mengubah kunci atau bobot yang tersimpan.

### Batas aktif schema 1.1
- Maksimal 30 butir soal per asesmen.
- Durasi wajib untuk PRACTICE/EXAM dan berada pada rentang 1–75 menit.
- MCQ wajib memiliki tepat empat opsi A–D dan satu kunci.
- MCMA wajib memiliki tepat tiga opsi A–C dan minimal dua kunci benar (dua atau tiga).
- CATEGORY wajib memiliki tepat tiga pernyataan dan dua label kategori dari pasangan yang didukung.
- Kunci CATEGORY ditentukan secara independen untuk setiap pernyataan. Tidak ada pola selang-seling yang diwajibkan; semua baris boleh berkunci kategori yang sama.


## 7. Analisis yang direncanakan

Per butir:
- tingkat kesukaran (proporsi skor/benar sesuai tipe soal);
- daya pembeda dengan metode dan batas kelompok yang terdokumentasi;
- distribusi opsi untuk MCQ dan MCMA;
- distribusi kategori per pernyataan untuk CATEGORY;
- waktu pengerjaan jika event waktu tersedia.

Per kompetensi:
- penguasaan indikator;
- distribusi KU/AP/R;
- perbandingan hasil latihan dan ujian.

Untuk MCMA, analisis opsi dilakukan per opsi dan harus membedakan pilihan benar yang dipilih, pilihan benar yang terlewat, serta pengecoh yang dipilih. Untuk CATEGORY, analisis dilakukan per pernyataan. Statistik butir diberi peringatan bila jumlah peserta terlalu kecil; hasil statistik tidak otomatis menyatakan soal baik/buruk.

## 8. Fullframe dan isolasi HTML

- Viewer memenuhi area konten pada ponsel dan desktop.
- Navigasi keluar/kembali tetap tersedia di shell MINOVA.
- HTML unggahan tidak dijalankan dengan akses ke origin aplikasi utama.
- Gunakan origin terisolasi atau mekanisme sandbox ketat dengan komunikasi terbatas melalui protokol pesan tervalidasi.
- Tidak mengirim session cookie, token, answer key, atau data privat ke frame.
- Jangan mengandalkan CSS `display:none` untuk menyembunyikan kunci.
- Sanitasi konten dan kebijakan resource eksternal perlu ditetapkan sebelum fitur upload diaktifkan.

## 9. Tahapan implementasi

1. Fondasi spesifikasi dan contoh HTML (dokumen ini).
2. Schema validator dan parser HTML standar MINOVA.
3. Deteksi HTML biasa dan layar pemeriksaan/konfirmasi.
4. Pemisahan konten publik dan kunci privat di backend.
5. Fullframe viewer terisolasi.
6. Pengumpulan respons terstruktur dan penskoran server.
7. Analisis butir, indikator, dan level kognitif.
8. Pengujian keamanan, kompatibilitas, dan migrasi data.

## 10. Kesenjangan awal terhadap kode yang ada

Pembacaan awal repo menunjukkan `api/_quiz.js` saat ini mengenal `mcq`, `multi`, `short`, dan `essay`, dengan model `correct`/ `accepted` serta penskoran exact-set untuk multi. Belum ada model CATEGORY, stimulus bersama, struktur SINGLE/GROUP, maupun KU/AP/R dalam validator tersebut.

Karena itu, implementasi harus memperluas model secara kompatibel dan menambahkan migrasi/adapter untuk kuis lama. Jangan menghapus dukungan data lama sebelum data produksi diperiksa.

## 11. Kriteria penerimaan tahap fondasi

- Spesifikasi membedakan tipe jawaban, struktur soal, dan level kognitif.
- Satu stimulus dapat direferensikan oleh berbagai tipe soal.
- Kunci jawaban dipisahkan dari payload publik murid.
- Parser tidak menebak data yang tidak tersedia.
- HTML biasa dengan metadata tidak lengkap masuk status pemeriksaan, bukan otomatis diterbitkan.
- Konten lama tetap dapat dibaca selama proses transisi.


## 12. Kontrak atribut semantik untuk HTML biasa

Parser schema 1.1 tidak mencoba menebak struktur dari tampilan visual atau menjalankan JavaScript. HTML biasa dapat menyediakan penanda berikut agar MINOVA dapat membuat kandidat data:

- Elemen root `<html>`: `data-subject="IND|MAT"`, `data-grade="6"`, `data-duration-minutes="30"`, `data-content-type="EXAM|PRACTICE|MATERIAL"`.
- Stimulus: elemen kontainer dengan `data-minova-stimulus`, `data-stimulus-id`, dan opsional `data-stimulus-type`.
- Butir: elemen kontainer dengan `data-minova-question`, `data-question-id`, `data-question-type`, `data-structure`, `data-stimulus-id`, `data-indicator`, `data-cognitive-level`, dan `data-points`.
- Prompt: elemen di dalam butir dengan `data-minova-prompt`.
- Opsi MCQ/MCMA: elemen di dalam butir dengan `data-option-id`; opsi benar diberi `data-answer="true"`.
- Kategori: elemen di dalam butir dengan `data-minova-category` dan `data-category-id`.
- Pernyataan CATEGORY: elemen dengan `data-minova-statement`, `data-statement-id`, dan `data-answer="<category-id>"`; schema 1.1 harus memuat tepat tiga baris.
- MCQ memakai empat opsi; MCMA schema 1.1 memakai tepat tiga opsi; setiap opsi tetap menggunakan `data-option-id` dan opsi benar diberi `data-answer="true"`.

Contoh ringkas:

```html
<html lang="id" data-subject="MAT" data-grade="6"
      data-duration-minutes="30" data-content-type="EXAM">
  <body>
    <section data-minova-stimulus data-stimulus-id="ST-1">
      Stimulus bersama untuk beberapa soal.
    </section>
    <section data-minova-question data-question-id="MAT-1"
             data-question-type="MCQ" data-structure="GROUP"
             data-stimulus-id="ST-1" data-indicator="Operasi hitung"
             data-cognitive-level="AP" data-points="1">
      <p data-minova-prompt>Berapakah 6 x 7?</p>
      <label data-option-id="A">36</label>
      <label data-option-id="B" data-answer="true">42</label>
    </section>
  </body>
</html>
```

Atribut kunci (`data-answer`) adalah metadata privat saat proses unggah. Jangan menampilkan file sumber apa adanya kepada murid. Hasil deteksi HTML biasa selalu berstatus `needs_review`, sekalipun seluruh field terbaca, karena guru harus mengonfirmasi hasil parsing. Jika pola HTML tidak memakai penanda semantik ini, parser mengembalikan status belum dikenali dan tidak membuat tebakan kunci.

Materi HTML biasa dapat ditandai dengan `<main data-minova-material data-material-id="MATERI-1">...</main>` pada dokumen root yang memiliki `data-content-type="MATERIAL"`. Parser mengekstrak konten elemen tersebut sebagai materi kandidat; guru tetap harus memeriksanya.

Contoh file lengkap tersedia di `examples/minova-html-standard.html` (metadata JSON MINOVA schema 1.1) dan `examples/minova-semantic-html.html` (HTML biasa dengan atribut semantik yang dipetakan ke schema 1.1). Keduanya adalah contoh sumber untuk proses unggah; jangan sajikan file sumber yang berisi kunci secara langsung kepada murid.


## Pemeriksaan unggahan pada dashboard (Tahap 3)

Guru/admin dapat memuat file HTML ke editor kuis, lalu memilih **Periksa Struktur & Kunci**. Dashboard mengirim HTML ke endpoint admin-only `POST /api/assessment/inspect`. Endpoint memakai parser konservatif MINOVA dan mengembalikan status, metadata, jumlah soal/stimulus, kesalahan, peringatan, serta ringkasan kunci untuk pemeriksaan guru.

Batas dan keamanan:
- Endpoint hanya menerima sesi admin; murid tidak dapat meminta hasil pemeriksaan atau kunci.
- HTML tidak dieksekusi oleh endpoint pemeriksaan.
- Pemeriksaan tidak menyimpan, mengimpor, atau menerbitkan file.
- File HTML biasa tetap berstatus `needs_review`; guru harus memeriksa kunci dan kelengkapan metadata.
- Fitur ini belum mengubah format HTML asesmen menjadi kuis terstruktur yang dapat dinilai otomatis. Integrasi impor, penyimpanan terpisah untuk kunci, sanitasi HTML, dan viewer siswa terisolasi tetap menjadi tahap berikutnya.


## Tahap 4 — impor dan pemisahan data

Dashboard admin dapat mengimpor hasil parser ke koleksi terpisah `assessments/{id}` setelah guru mencentang konfirmasi pemeriksaan. Parser harus menghasilkan konfigurasi dan tidak boleh memiliki error; HTML biasa berstatus `needs_review` masih dapat diimpor setelah konfirmasi guru jika struktur/validasinya lengkap. Data disimpan sebagai `draft`, dengan kunci tetap berada di konfigurasi privat server.

API admin:
- `POST /api/assessments/import`: validasi, konfirmasi guru, kaitkan ke kelas, simpan draft, dan kembalikan ringkasan tanpa kunci.
- `GET /api/assessments`: daftar ringkasan asesmen untuk admin.
- `GET /api/assessments/{id}`: detail privat termasuk konfigurasi/kunci untuk admin.

Proyeksi `publicAssessment` hanya mengeluarkan konten interaktif. Markup stimulus visual dirender dalam bingkai terisolasi. Helper `studentProjection` hanya menghasilkan data bila status record `published`. HTML sumber unggahan tidak disajikan kepada murid.

Batas ukuran konfigurasi impor adalah 800 KiB agar dokumen asesmen tetap berada di bawah batas penyimpanan dokumen Firestore. Asesmen Draft belum dapat dikerjakan murid.


## 13. Aturan aktif schema 1.1

Schema 1.1 menjadi format keluaran utama untuk Builder dan Generator Prompt Asesmen TKA. Aturan per jenis soal:

1. **MCQ / Pilihan Ganda Sederhana:** tepat empat opsi A–D, satu kunci benar, ditampilkan sebagai radio button.
2. **MCMA / Pilihan Ganda Kompleks:** tepat tiga opsi A–C, minimal dua kunci benar (dua atau tiga), ditampilkan sebagai checkbox.
3. **CATEGORY / Pilihan Ganda Kompleks Kategori:** tepat tiga pernyataan per butir, setiap baris dijawab secara mandiri memakai radio button pada tabel kategori.

Untuk CATEGORY, kunci setiap baris dipilih secara independen. Semua baris boleh Benar, semua boleh Salah, atau kombinasi apa pun yang benar secara materi. Validator tidak mewajibkan pola selang-seling.

Batas schema 1.1: maksimal 30 soal dan durasi 1–75 menit. Builder dan Generator Prompt tetap menghasilkan schema 1.1. Validator, impor HTML, API murid, dan runner juga menerima schema 1.2.

Record schema 1.0 yang mungkin masih tersimpan tidak dihapus otomatis dan tidak dapat dikerjakan murid. Paket schema 1.1 tetap dapat digunakan tanpa migrasi.

## 14. Ekstensi visual schema 1.2

- `options[].media`, `statements[].media`, dan `questions[].media` menerima `{ "type": "svg" | "image", "content": "...", "alt": "..." }`. Teks opsi dan pernyataan boleh kosong bila medianya valid. Teks dan `alt` dibatasi 1.000 karakter. Jelaskan ciri visual yang diperlukan murid tanpa mencantumkan kunci.
- Untuk stimulus mandiri gunakan `structure: "SINGLE"`, `stimulus_id: null`, dan tambahkan `media` pada soal. Media bersifat opsional. Soal GROUP tetap harus merujuk stimulus yang dipakai minimal dua soal GROUP. Stimulus visual bersama dideklarasikan di `stimuli[]` dengan `id`, `type`, `content`, dan `alt`.
- Schema 1.2 mempertahankan aturan jumlah opsi, kategori, bobot, dan penskoran EXACT dari 1.1. Untuk notasi pada prompt, opsi, dan pernyataan gunakan `sup`, `sub`, `br`, `strong`, `em`, atau `span` tanpa atribut.
- SVG statis wajib memiliki `viewBox` dengan ukuran positif. Tag yang diterima: `svg`, `g`, `path`, `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`, `text`, `tspan`, `defs`, `marker`, dan `clipPath`. Presentasi memakai atribut langsung seperti `fill`, `stroke`, dan `font-size`. Referensi marker/clip hanya boleh berupa ID lokal. Skrip, event, stylesheet, namespace tambahan, `image`, `use`, dan URL eksternal ditolak. SVG di dalam stimulus HTML 1.2 juga diperiksa. Untuk zoom per media, gunakan tipe `svg` atau `image`; zoom untuk stimulus HTML memperbesar seluruh bingkai.
- Untuk HTML semantik, pasang `data-schema-version="1.2"` di `<html>`. Gunakan elemen pembungkus `data-minova-media` di dalam opsi/pernyataan, atau `data-minova-question-media` untuk media soal. Tambahkan `data-media-type="svg"` atau `"image"` dan `data-media-alt="..."`. Isi elemen dengan SVG statis atau data URI raster. Untuk stimulus bersama gunakan `data-minova-stimulus` dengan `data-stimulus-type="svg"` atau `"image"` dan `data-media-alt`. HTML semantik tetap membutuhkan pemeriksaan guru.
- Proyeksi pengerjaan tidak mengirimkan kunci, bobot, aturan skor, indikator, level kognitif, atau sumber `minova-config`. Peninjauan kunci Latihan tetap memakai rute terpisah yang hanya terbuka sesuai aturan akses setelah pengumpulan.

Contoh siap untuk pemeriksaan impor ada di [minova-html-visual-v12.html](../examples/minova-html-visual-v12.html).

### Batas paket dan jalur aset raster terpisah

Parser membatasi file HTML mentah hingga **1 MiB UTF-8**. Batas isi request JSON API **1 MiB** dan konfigurasi impor tersimpan **800 KiB** tetap berlaku. Escaping JSON ikut memakai ruang. Satu data URI raster (PNG, JPEG, GIF, WebP) dibatasi **600.000 karakter termasuk awalan**, dan SVG statis dibatasi **100.000 karakter**. Beberapa raster besar dapat melampaui batas paket bahkan jika masing-masing gambar valid. Gunakan SVG untuk diagram atau kompres raster sebelum menanamkannya.

Opsi aset terpisah memerlukan persetujuan penyimpanan. Jika disetujui, tambahkan handler unggah khusus guru/admin di `api/index.js` melalui rewrite `/api/(.*)` yang sudah ada di `vercel.json`. Simpan bytes di penyimpanan objek privat, terbitkan ID referensi acak, dan sajikan melalui rute yang memeriksa kelas dan status terbit. Validasi tipe file dari isi dan batas ukuran sebelum menyimpan. Tambahkan referensi aset ke kontrak versi baru setelah desain akses, retensi, dan penghapusan disetujui. Endpoint dan penyimpanan untuk opsi ini belum diaktifkan.
