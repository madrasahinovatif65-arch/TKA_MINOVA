# Skema Parser HTML TKA MINOVA

Gunakan dokumen ini sebagai acuan penulisan berkas HTML kelas 6 SD/MI. Satu berkas memuat satu dokumen. Kelas tujuan, penerbitan, dan penetapan latihan tetap dipilih di aplikasi. Contoh pada dokumen ini memakai schema `1.2`. Materi, Latihan, dan Try Out lama dengan schema `1.1` tetap diterima.

## Pilih jenis dokumen

| Dokumen yang Anda buat | `content_type` | `program.kind` | Alur setelah terbit |
|---|---|---|---|
| Materi atau materi berfase | `MATERIAL` | — | Muncul di **Materi Belajar**. Fase dapat disusun sebagai slide. |
| Latihan dan pembahasan | `PRACTICE` | — | Muncul di **Asesmen MINOVA**. Kunci dan pembahasan dapat dilihat lewat tinjauan Latihan setelah pengumpulan. |
| Try Out atau simulasi | `EXAM` | — | Muncul di **Asesmen MINOVA** dan mengikuti waktu server serta token Try Out kelas. |
| Diagnosis awal/ulang | `PRACTICE` | `DIAGNOSIS` | Guru memilih paket aktif di **Program TKA** untuk kelas dan mapelnya. |
| Kartu Jurus dan cek ulang | `PRACTICE` | `STRATEGY_CARD` | Guru menetapkan kartu kepada murid yang sudah mengumpulkan diagnosis. |

Kisi-kisi, hitung mundur, dan jadwal kelas adalah bagian konfigurasi program aplikasi. Jika isi kisi-kisi perlu dibagikan sebagai bacaan tambahan, unggah sebagai Materi.

## Kerangka setiap file

Gunakan UTF-8 dan persis satu blok `minova-config` dengan JSON valid. Nama file bebas. Contoh lengkap untuk materi berfase:

```html
<!doctype html>
<html lang="id">
<head><meta charset="utf-8"><title>Membaca tabel</title></head>
<body>
<h1>Membaca tabel</h1>
<script type="application/json" id="minova-config">
{
  "schema_version": "1.2",
  "content_type": "MATERIAL",
  "title": "Membaca tabel kehadiran",
  "subject": "MAT",
  "grade": 6,
  "stimuli": [],
  "material_slides": [
    {
      "id": "F1",
      "title": "Fase 1 · Amati",
      "topic": "Membaca tabel",
      "content": "<h2>Amati baris dan kolom</h2><p>Baca judul kolom sebelum mengambil angka.</p>"
    },
    {
      "id": "F2",
      "title": "Fase 2 · Coba",
      "topic": "Membaca tabel",
      "content": "<h2>Coba sendiri</h2><p>Mana yang menunjukkan jumlah seluruh peserta?</p><details><summary>Lihat petunjuk</summary><p>Cari kolom Terdaftar.</p></details>"
    }
  ],
  "questions": []
}
</script>
</body>
</html>
```

Parser memproses data JSON di blok tersebut. Elemen presentasi di luar blok boleh dipakai untuk tampilan sumber, tetapi isi yang harus dibaca murid harus ditulis di `stimuli` atau `material_slides`. Supaya slide tepat urutan, tulis `material_slides` secara eksplisit pada schema 1.2. Jika memakai stimulus saja untuk Materi, tiap item menjadi satu slide. Gunakan `details`/`summary` untuk interaksi buka-tutup. Materi dimuat dalam iframe tanpa izin skrip. Simulasi JavaScript kustom perlu komponen aplikasi tersendiri.

## Kontrak umum

| Field | Aturan penulis |
|---|---|
| `schema_version` | Gunakan string `"1.2"` untuk file baru. |
| `title` | Teks wajib, maksimal 160 karakter. |
| `subject` | `MAT` untuk Matematika atau `IND` untuk Bahasa Indonesia. |
| `grade` | Angka `6`. ID kelas dipilih di aplikasi. |
| `stimuli` | Selalu array. Gunakan `[]` jika tidak ada stimulus bersama. |
| `duration_minutes` | Bilangan bulat 1–75 untuk semua file `PRACTICE` dan `EXAM`. Latihan dan Program dikerjakan tanpa penghitungan waktu ujian. Untuk Materi, durasi tidak wajib. |
| `questions` | Maksimal 30 soal pada setiap paket yang dinilai. Untuk Materi gunakan `[]`. |
| `material_slides` | Opsional untuk Materi, 1–100 slide bila dipakai. Setiap slide berisi `title` dan `content`, serta disarankan `id`, `topic`, dan bila diperlukan `subtopic`. |

### Latihan dan Try Out

Pakai kerangka HTML yang sama. Ganti isi JSON dengan contoh berikut. Untuk Try Out ganti `content_type` menjadi `"EXAM"`, sesuaikan judul/durasi, lalu atur token kelas setelah terbit.

```json
{
  "schema_version": "1.2",
  "content_type": "PRACTICE",
  "title": "Latihan persentase",
  "subject": "MAT",
  "grade": 6,
  "duration_minutes": 15,
  "stimuli": [],
  "questions": [
    {
      "id": "Q1",
      "type": "MCQ",
      "structure": "SINGLE",
      "stimulus_id": null,
      "prompt": "Berapa persen nilai 3/4?",
      "options": [
        { "id": "A", "text": "25%" }, { "id": "B", "text": "50%" },
        { "id": "C", "text": "75%" }, { "id": "D", "text": "90%" }
      ],
      "answer": ["C"],
      "indicator": "Menghubungkan pecahan dan persen",
      "cognitive_level": "AP",
      "points": 1,
      "scoring": "EXACT",
      "explanation": "Kalikan pembilang dan penyebut dengan 25. Jadi 3/4 = 75/100 = 75%."
    }
  ]
}
```

- `MCQ` mempunyai empat opsi dan tepat satu ID kunci. `MCMA` mempunyai tiga opsi dan dua atau tiga ID kunci. `CATEGORY` mempunyai tiga pernyataan, dua kategori (Benar/Salah atau Sesuai/Tidak Sesuai), dan kunci pada setiap `statements[].answer`.
- `EXACT` memberikan skor penuh bila semua bagian jawaban soal tepat. `cognitive_level` memakai `KU`, `AP`, atau `R`.
- `SINGLE` memakai `stimulus_id: null` dan boleh memiliki `media` mandiri. Setiap stimulus `GROUP` harus dirujuk minimal dua butir. Media SVG atau raster dapat disertakan pada soal, opsi, dan pernyataan. Lihat [aturan media dan stimulus](HTML_ASSESSMENT_SPEC.md#14-ekstensi-visual-schema-12) dan [contoh visual lengkap](../examples/minova-html-visual-v12.html).
- `explanation` opsional, teks maksimal 3.000 karakter. Fitur ini ditampilkan setelah murid membuka tinjauan **Latihan biasa** yang sudah dikumpulkan. Try Out dan jawaban Diagnosis tidak membuka pembahasan melalui rute tersebut.

### Diagnosis Program TKA

Pada file `PRACTICE` schema `1.2`, tambahkan objek `program` dan beri setiap soal `skill_id`.

```json
{
  "kind": "DIAGNOSIS",
  "id": "diagnosis-inferensi-v1",
  "skills": [
    { "id": "inferensi-bukti", "label": "Menghubungkan petunjuk teks", "card_id": "kartu-inferensi-bukti" }
  ],
  "success_card_id": "kartu-pengayaan-inferensi"
}
```

- Ini adalah isi objek `program`, bukan JSON paket utuh. `program.id` dan ID kemampuan memakai 1–40 karakter, diawali huruf kecil, dengan huruf kecil, angka, atau tanda hubung. Gunakan kode stabil dan beda untuk topik berbeda.
- `skills` berisi 1–15 kemampuan. Tuliskan urutannya dari kemampuan prasyarat ke kemampuan lanjutan. `label` wajib berupa teks hingga 160 karakter. Setiap kemampuan membutuhkan minimal dua butir. Contoh field soal: `"skill_id": "inferensi-bukti"`.
- Saran awal memakai kemampuan pertama yang belum seluruhnya dijawab benar. Jika semua butir kemampuan itu salah, aplikasi mencari Kartu Jurus sesuai `card_id`. Bila hasilnya campuran, guru melihat **Perlu cek lagi**. `card_id` dan `success_card_id` opsional. Yang terakhir dipakai saat semua butir benar, bila kartu yang dirujuk tersedia.
- Gunakan `card_id` yang persis sama dengan `program.id` pada file Kartu Jurus. Kartu harus terbit pada kelas dan mata pelajaran yang sama. Jika beberapa versi kartu dengan kode sama terbit, saran memakai yang paling baru diterbitkan. Guru juga bisa memilih kartu lain yang tersedia.
- Lihat [file Diagnosis siap impor](../examples/tka-diagnosis-inferensi.html). Contoh itu memakai PG, PGK, dan Kategori dengan stimulus bersama.

### Kartu Jurus

Pada file `PRACTICE` schema `1.2`, isi objek `program` seperti berikut, lalu tambahkan minimal dua soal cek ulang dengan struktur soal standar.

```json
{
  "kind": "STRATEGY_CARD",
  "id": "kartu-inferensi-bukti",
  "strategy": "Cari dua petunjuk yang mendukung kesimpulan.",
  "example": "Pintu tertutup dan lampu padam mendukung dugaan bahwa perpustakaan belum buka.",
  "discussion": "Jelaskan hubungan antara petunjuk dan kesimpulan pada butir cek ulang."
}
```

`strategy` (maks. 1.000), `example` (maks. 2.000), dan `discussion` (maks. 3.000) wajib berupa teks. Soal cek ulang boleh membawa stimulus atau media. Strategi dan contoh tersedia setelah guru menetapkan kartu. Pembahasan tampil setelah seluruh soal cek ulang benar. [File Kartu Jurus siap impor](../examples/tka-kartu-jurus-inferensi.html)

## Pemeriksaan, publikasi, dan penyimpanan

1. Admin memilih **Manajemen Asesmen → Buat Asesmen → Impor HTML MINOVA**, membuka file, dan menekan **Periksa Struktur & Kunci**. Periksa jenis dokumen, mata pelajaran, ID Program, opsi, dan kunci.
2. Pilih kelas, konfirmasi pemeriksaan, lalu **Impor** sebagai draf. Terbitkan dokumen yang sudah ditinjau. Untuk mencoba alur Program, terbitkan Diagnosis dan Kartu Jurus pada kelas/mapel yang sama.
3. Guru membuka **Program TKA**, memilih kelas dan mata pelajaran, lalu mengaktifkan salah satu paket Diagnosis. Murid memilih mapel yang sama. Setelah murid mengumpulkan, guru menyetujui tindak lanjut dengan memilih satu kartu.
4. Aplikasi menyimpan satu hasil diagnosis serta satu penetapan per murid **per paket impor**. Untuk putaran ulang, impor paket baru dan aktifkan. Berpindah paket mempertahankan riwayat; kembali ke paket lama menampilkan riwayatnya. Catatan Program terpisah dari nilai Asesmen MINOVA.

Tidak perlu menanam PIN, identitas murid, URL media eksternal, atau data kelas dalam file. Pakai SVG statis atau raster yang ditanam sesuai aturan media. Validator server memeriksa jenis dan relasi internal, aplikasi mengirim proyeksi publik yang tidak membawa kunci, dan HTML stimulus dirender dalam bingkai terisolasi. Isi pembahasan dan kunci hanya boleh berada di field privat yang ditentukan, bukan di stimulus, alt gambar, atau teks opsi. Pratinjau sumber adalah akses staf.

Jaga file jauh di bawah 1 MiB UTF-8 (form unggah membatasi file sekitar 900 KB). Request JSON maksimal 1 MiB dan konfigurasi tersimpan maksimal 800 KiB. Pakai satu blok JSON, tanda kutip ganda, tanpa komentar atau koma tambahan. Bila perlu menyisipkan teks yang menyerupai penutup script, tulis tanda `<` sebagai `\u003c` dalam nilai JSON agar blok tidak terpotong.
