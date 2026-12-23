# Rencana Adaptasi Frontend — `DRAFT_MATCHING.html`

Sumber desain: `DRAFT_MATCHING.html` (prototipe SPA 1 file: tema hijau-emas, sidebar admin, portal siswa, runner kuis, live session).
Target: mengganti frontend produksi (`index.html` + `app.js` + 4 CSS) dengan desain tersebut, tersambung ke backend nyata (`api/index.js`) tanpa merusak data lama.

## 1. Audit — kontrak draft vs backend nyata

| Draft (`ApiClient`) | Backend nyata (`api/index.js`) | Keputusan |
|---|---|---|
| `POST /auth/admin`, `/auth/student`, `/auth/me`, `/auth/logout` | `POST /api/login` (`{role:'admin',password}` / `{role:'student',classId,number,pin}`), `GET /api/me`, `POST /api/logout` | Petakan di `ApiClient` + adapter bentukan respons |
| `GET/PUT /data` | `GET/PUT /api/data` (state: `classes[].students[]` nested, `quizzes`, `sessions`, `grades`) | Adapter normalize/serialize (draft pakai `students` datar, `status`, `durationMinutes`, opsi string) |
| `GET/POST /quizzes/:id/tokens` | Hanya `POST /api/quiz/:id/token` | Tambah `GET /api/quiz/:id/tokens` (metadata tanpa nilai token) di backend; UI menampilkan token hanya saat baru dibuat |
| `GET/POST /quizzes/:id/join/:token` | `GET/POST /api/token/:token(/quiz/:id)` | Petakan path; submit `{responses}` (terstruktur) / `{answer, score}` (HTML) |
| `GET /student/quizzes`, `/student/history` | `GET /api/student/quizzes`; history tidak ada | Tampilkan daftar kuis + status `submitted`; kartu riwayat nilai dihapus |
| `POST /quizzes/:id/attempts` + `PATCH` autosave | `GET/POST /api/student/quiz/:id` (deadline & attempt dari server) | Hapus autosave draf; timer pakai `deadline` server |
| `GET /quizzes/:id/attempts/:aid`, `PATCH .../grade` | `GET /api/quiz-attempts?quizId=`, `POST /api/quiz/:id/attempts/:studentId/grade {scores}` | Detail dari cache list; koreksi hanya soal esai (sesuai validasi server) |
| `GET/POST /live/*` (state machine lobby/next/score) | `POST /api/sessions {title,html,duration}` → 6 digit; `GET /api/join/:code`; `GET/POST /api/join/:code/attempts` | Live session = sesi kuis HTML via kode 6 digit; kontrol start/next/end & skor realtime dihilangkan |
| `PUT /data` + tombol Simpan manual | sama (`PUT /api/data`) | Pertahankan tombol "Simpan ke Server" dari draft |
| Tipe soal `matching` | `_quiz.js` hanya `mcq`, `multi`, `short`, `essay` | Hapus builder `matching`; 4 tipe + rubrik esai |
| Builder HTML textarea | HTML disimpan terpisah via `quiz.html` saat `PUT /api/data`, dibaca via `GET /api/quiz/:id/html` | Edit/pratinjau ambil HTML dulu; tambah input file `.html` opsional |
| `GET/PUT /data` field `published` | `published` + endpoint `POST /api/quiz/:id/publish` (validasi) | Tombol Publikasikan/Sembunyikan: save state dulu → panggil endpoint |
| Hapus kuis | `PUT /api/data` (backend otomatis hapus `quizHtml`) | Tetap; tindakan Reset hasil pakai `POST /api/quiz/:id/reset-results` |
| Login siswa pakai input UUID kelas | `GET /api/classes` publik (id, nama, mapel) | Ubah input UUID menjadi `<select>` kelas |
| `/join/<token 24>` & `/join/<kode 6 digit>` | Rute Vercel sudah ada; `server.js` lokal hanya `/join` & `/join/6digit` | Perbaiki regex `server.js` agar `/join/<token>` juga dilayani lokal |

### Data model adapter
- **Backend → draft (`normalizeAdminData`)**: flatten `classes[].students` → `APP.data.students`; `published` → `status`; `duration` → `durationMinutes`; `questions[].type` `mcq/multi/short/essay` → `multiple_choice/multiple_select/short_answer/essay`; opsi `{id,text}` → array teks + simpan `optionIds` (untuk display jawaban); `correct:[id]` → `correctIndex/correctIndices`; `accepted` → `acceptedAnswers`; `mode:'structured'`/lainnya → `structured`/`html`.
- **Draft → backend (`serializeAdminData`)**: kebalikannya — rekonstruksi `classes[].students[]`, `published`, `duration`, opsi ID `o1..o8`, `correct`/`accepted`, `html` hanya jika diedit (agar HTML tersimpan tidak tertimpa).
- Semua `uid` internal dipertahankan; ID soal `q_<uuid>` (≤40 char) valid `_quiz.js`.

## 2. Keputusan cakupan
1. Asset tetap 5 file + `index.html` (syarat `test/pages.selfcheck.js`): semua CSS draft digabung ke `styles.css`; `auth.css`, `join.css`, `mobile.css` jadi penanda.
2. ID wajib test dipertahankan: `login-page` (view auth), `admin-shell` (view admin), `student-home` (view siswa).
3. Tidak di-port (backend belum mendukung): live state machine (lobby/next/end/skor), builder `matching`, autosave draf, riwayat nilai siswa, daftar token terpakai bertoken lengkap.
4. Tambahan backend minimal: `GET /api/quiz/:quizId/tokens` (admin, metadata token: siswa, waktu, kedaluwarsa, terpakai).

## 3. Tahapan & commit
- **Tahap 0** — dokumen rencana ini (`docs: add frontend adaptation plan`).
- **Tahap 1** — backend aditif `GET /api/quiz/:id/tokens` + perbaikan regex `server.js` untuk `/join/<24 token>` (`feat(api): list quiz tokens endpoint`).
- **Tahap 2** — port design system + shell: ekstrak CSS draft → `styles.css`; markup → `index.html` (ID test dipertahankan, form login kelas pakai select, section live & join disesuaikan, builder tanpa matching); adapter `app.js` (ApiClient, normalize/serialize, auth, admin overview/kelas/siswa/absensi/nilai, kuis+token+attempt, portal siswa, runner, join/live) (`feat(frontend): adapt UI from DRAFT_MATCHING`).
- **Tahap 3** — verifikasi: `node --check`, seluruh `test/*.selfcheck.js`, uji lokal browser (login admin, CRUD kelas, kuis terstruktur, token, attempt, koreksi esai, portal siswa, live HTML) (`test: verify adapted frontend`).
- **Tahap 4** — bersih-bersih file temp (`app_tmp.js`), dokumentasi singkat, deploy `vercel --prod --yes`, asap uji produksi.

## 4. Kriteria terima
- `node --check app.js` dan `api/index.js` lolos.
- `test/api.selfcheck.js`, `structured.selfcheck.js`, `token.selfcheck.js`, `pages.selfcheck.js` (lokal) lolos.
- Alur inti berjalan end-to-end di browser lokal: login admin & siswa, kelas/siswa/PIN, absensi, nilai manual, kuis terstruktur (4 tipe), publikasi, token 24 char, attempt + koreksi esai, kuis HTML, live session HTML 6 digit, `/join/<token>`.
- Tidak ada kredensial/rahasia di kode client.
