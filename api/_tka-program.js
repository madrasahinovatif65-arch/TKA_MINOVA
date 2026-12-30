'use strict';

const PILOT = 'numerasi-data-persen-2027-v1';
const SCHEDULE = [
  { subject: 'MAT', name: 'Matematika', focus: 'Numerasi', date: '2027-04-07' },
  { subject: 'IND', name: 'Bahasa Indonesia', focus: 'Literasi', date: '2027-04-08' },
];
// Ringkasan sesuai dua matriks SD/MI yang diberikan untuk program ini.
const MATRICES = [
  {
    subject: 'MAT', title: 'Matematika',
    groups: [
      { title: 'Bilangan · Bilangan Rasional', topics: [
        'Pecahan senilai dengan gambar dan simbol', 'Perbandingan dan pengurutan pecahan',
        'Hubungan pecahan sederhana, desimal, dan persen', 'Empat operasi hitung bilangan cacah',
        'Penjumlahan dan pengurangan pecahan serta perkalian dan pembagian pecahan dengan bilangan asli',
        'Kelipatan, faktor, KPK, dan FPB',
      ] },
      { title: 'Geometri dan Pengukuran · Objek Geometri', topics: [
        'Bentuk segitiga, segiempat, dan segi banyak',
        'Konstruksi kubus, balok, dan gabungannya dari tampak depan, atas, dan samping',
      ] },
      { title: 'Geometri dan Pengukuran · Pengukuran', topics: [
        'Pengukuran panjang dan hubungan satuan baku (mm, cm, dm, m, dam, hm, km)',
        'Pengukuran volume dan hubungan satuan baku (ml, cl, dl, l, dal, hl, kl)',
        'Pengukuran berat dan hubungan satuan baku (mg, cg, dg, g, dag, hg, kg)',
        'Waktu dan hubungan satuannya (detik, menit, jam, hari, pekan, bulan, tahun)',
        'Kecepatan', 'Keliling dan luas segitiga, segiempat, dan segi banyak',
        'Volume kubus, balok, dan gabungannya', 'Besar sudut', 'Penaksiran ukuran',
      ] },
      { title: 'Data · Penyajian dan Penggunaan Data', topics: [
        'Penyajian data dengan gambar, piktogram, diagram batang, dan tabel frekuensi',
        'Pengambilan informasi dan penggunaan data',
      ] },
    ],
  },
  {
    subject: 'IND', title: 'Bahasa Indonesia',
    groups: [
      { title: 'Pemahaman Tekstual', topics: [
        'Mengidentifikasi kosakata umum dan khusus dalam berbagai bidang',
        'Mengidentifikasi objek dari kosakata pada teks fiksi atau nonfiksi',
        'Menyusun kembali informasi menjadi ikhtisar atau bagan', 'Mengidentifikasi informasi tersurat',
      ] },
      { title: 'Pemahaman Inferensial', topics: [
        'Menyimpulkan ide pokok, gagasan pendukung, amanat, tokoh, peristiwa, atau nilai',
        'Menyimpulkan perubahan sederhana pada objek, karakter, atau latar', 'Menjelaskan makna ungkapan',
      ] },
      { title: 'Evaluasi dan Apresiasi', topics: [
        'Menilai relevansi peristiwa dalam teks dengan kehidupan sehari-hari',
        'Menilai kesesuaian antarunsur atau antarinformasi', 'Menyimpulkan respons emosional terhadap unsur teks fiksi',
      ] },
    ],
  },
];

const jakartaDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
});

function catalog(now = Date.now()) {
  const parts = Object.fromEntries(jakartaDay.formatToParts(now).map(({ type, value }) => [type, value]));
  const day = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
  return {
    matrices: MATRICES,
    schedule: SCHEDULE.map((item) => ({ ...item, daysLeft: (Date.parse(item.date) - day) / 86400000 })),
  };
}

const SOURCE = {
  title: 'Kehadiran Bazar Buku',
  head: ['Kelas', 'Terdaftar', 'Hadir'],
  rows: [['VI A', 20, 18], ['VI B', 25, 21]],
};
const SKILLS = [
  { id: 'table', label: 'Membaca data pada tabel' },
  { id: 'ratio', label: 'Memilih pembanding yang tepat' },
  { id: 'percent', label: 'Mengubah pecahan menjadi persen' },
];
const question = (id, prompt, options, correct) => ({ id, prompt, options, correct });
const QUESTIONS = [
  { ...question('d1', 'Berapa peserta VI B yang terdaftar?', ['18', '20', '21', '25'], 3), skill: 'table' },
  { ...question('d2', 'Berapa peserta VI A yang hadir?', ['18', '20', '21', '25'], 0), skill: 'table' },
  { ...question('d3', 'Pasangan pecahan mana yang dipakai untuk membandingkan tingkat kehadiran VI A dan VI B, secara berurutan?', ['18/21 dan 20/25', '18/20 dan 21/25', '20/18 dan 25/21', '18/45 dan 21/45'], 1), skill: 'ratio' },
  { ...question('d4', 'Dari 30 murid yang terdaftar di klub baca, 24 hadir. Pecahan mana yang mewakili bagian murid yang hadir?', ['6/30', '24/54', '24/30', '30/24'], 2), skill: 'ratio' },
  { ...question('d5', 'Berapa persen nilai 3/4?', ['25%', '34%', '70%', '75%'], 3), skill: 'percent' },
  { ...question('d6', 'Berapa persen nilai 18/20?', ['72%', '80%', '90%', '98%'], 2), skill: 'percent' },
];
const LESSONS = {
  table: {
    title: 'Baca baris dan kolom',
    strategy: 'Tandai baris yang ditanya. Ikuti baris itu sampai bertemu judul kolom yang sesuai.',
    example: 'Hari Senin terdaftar 16 murid dan hadir 12. Pertanyaan “berapa yang hadir?” menunjuk angka 12 pada kolom Hadir.',
    discussion: 'Pada soal pertama, yang ditanya adalah jumlah terdaftar, yaitu 28. Pada soal kedua, yang ditanya adalah jumlah dibagikan, yaitu 26.',
    questions: [
      question('c1', 'Di kelas lain ada 28 peserta terdaftar dan 24 hadir. Berapa yang terdaftar?', ['4', '24', '28', '52'], 2),
      question('c2', 'Catatan Selasa menunjukkan 30 kotak dibawa dan 26 dibagikan. Berapa yang dibagikan?', ['4', '26', '30', '56'], 1),
    ],
  },
  ratio: {
    title: 'Bandingkan bagian dengan seluruhnya',
    strategy: 'Gunakan jumlah yang ditanya sebagai pembilang dan seluruh kelompoknya sebagai penyebut.',
    example: 'Tim Merah hadir 12 dari 15 dan Tim Putih 14 dari 20. Bagian yang hadir berturut-turut 12/15 dan 14/20.',
    discussion: 'Buku cerita adalah 32 dari seluruh 40 buku. Kehadiran kelas P memakai 9 dari 12 peserta, sedangkan kelas Q memakai 12 dari 20 peserta.',
    questions: [
      question('c1', 'Dari 40 buku, 32 adalah buku cerita. Pecahan mana menyatakan bagian buku cerita?', ['8/40', '32/40', '40/32', '32/72'], 1),
      question('c2', 'Kelas P hadir 9 dari 12, kelas Q hadir 12 dari 20. Pasangan pecahan yang tepat adalah …', ['9/12 dan 12/20', '9/20 dan 12/12', '9/32 dan 12/32', '12/9 dan 20/12'], 0),
    ],
  },
  percent: {
    title: 'Ubah pecahan menjadi persen',
    strategy: 'Persen berarti per seratus. Kalikan pembilang dan penyebut dengan faktor yang sama bila penyebut dapat diubah menjadi 100.',
    example: '16/25 = 64/100 = 64%. Kedua bagian pecahan dikalikan 4.',
    discussion: 'Untuk 7/10, kalikan pembilang dan penyebut dengan 10 sehingga menjadi 70/100. Untuk 22/25, kalikan keduanya dengan 4 sehingga menjadi 88/100.',
    questions: [
      question('c1', 'Berapa persen nilai 7/10?', ['17%', '70%', '74%', '77%'], 1),
      question('c2', 'Berapa persen nilai 22/25?', ['47%', '78%', '88%', '92%'], 2),
    ],
  },
  apply: {
    title: 'Tinjau kesimpulan dari data',
    strategy: 'Bandingkan persentase dari total masing-masing, lalu cek apakah kesimpulan masih masuk akal ketika totalnya berbeda.',
    example: '9 dari 10 = 90%, dan 17 dari 20 = 85%. Kelompok dengan 9 anggota hadir punya persentase lebih tinggi.',
    discussion: 'Klub A mencapai 75% dan Klub B 72%. Pada soal buku, 12/15 dan 16/20 sama-sama setara dengan 80%.',
    questions: [
      question('c1', 'Klub A mengumpulkan 15 dari 20 tugas. Klub B mengumpulkan 18 dari 25 tugas. Klub mana yang punya persentase lebih tinggi?', ['A', 'B', 'Sama', 'Tidak bisa diketahui'], 0),
      question('c2', 'Kelas P membawa 12 dari 15 buku. Kelas Q membawa 16 dari 20 buku. Bagaimana persentasenya?', ['P lebih tinggi', 'Q lebih tinggi', 'Keduanya sama', 'Tidak bisa diketahui'], 2),
    ],
  },
};

const publicQuestions = (questions) => questions.map(({ id, prompt, options }) => ({ id, prompt, options }));
const diagnose = { source: SOURCE, questions: publicQuestions(QUESTIONS) };
const lessonOptions = Object.entries(LESSONS).map(([id, { title }]) => ({ id, title }));

function validAnswers(questions, answers) {
  return answers && typeof answers === 'object' && !Array.isArray(answers) &&
    Object.keys(answers).length === questions.length &&
    questions.every(({ id, options }) => Object.hasOwn(answers, id) &&
      Number.isInteger(answers[id]) && answers[id] >= 0 && answers[id] < options.length);
}

function diagnoseAnswers(answers) {
  if (!validAnswers(QUESTIONS, answers)) return null;
  const evidence = SKILLS.map(({ id, label }) => {
    const items = QUESTIONS.filter((item) => item.skill === id);
    return { id, label, total: items.length, correct: items.filter((item) => answers[item.id] === item.correct).length };
  });
  const firstGap = evidence.find((item) => item.correct < item.total);
  // A single miss is a prompt for the teacher to check, not a fixed learner label.
  return {
    evidence, suggestedLesson: firstGap?.correct === 0 ? firstGap.id : firstGap ? null : 'apply',
    needsReview: Boolean(firstGap?.correct === 1),
  };
}

function lesson(id, completed = false) {
  if (!Object.hasOwn(LESSONS, id)) return null;
  const item = LESSONS[id];
  if (completed) return { title: item.title, discussion: item.discussion };
  return {
    title: item.title, strategy: item.strategy, example: item.example, questions: publicQuestions(item.questions),
  };
}

function checkLesson(id, answers) {
  if (!Object.hasOwn(LESSONS, id) || !validAnswers(LESSONS[id].questions, answers)) return null;
  return LESSONS[id].questions.every((item) => item.correct === answers[item.id]);
}

module.exports = { PILOT, catalog, diagnose, diagnoseAnswers, lesson, checkLesson, lessonOptions };
