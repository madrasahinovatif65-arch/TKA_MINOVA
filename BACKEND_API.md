# TKA MINOVA - Backend API Documentation

**Version:** 1.0  
**Base URL:** `https://tka-minova.vercel.app/api`  
**Last Updated:** 2026-12-22

---

## 📋 Table of Contents

1. [Architecture](#architecture)
2. [Authentication](#authentication)
3. [Data Storage](#data-storage)
4. [API Endpoints](#api-endpoints)
5. [Data Models](#data-models)
6. [Error Handling](#error-handling)
7. [Security](#security)

---

## 🏗 Architecture

### Tech Stack
- **Runtime:** Node.js 22+ (Vercel Serverless Functions)
- **Storage:** Firestore REST API (zero dependencies)
- **Auth:** HMAC-SHA256 signed cookies
- **Framework:** Vanilla Node.js HTTP (no Express/Fastify)

### Core Modules

| File | Purpose |
|------|---------|
| `api/index.js` | Main request router & handlers |
| `api/_auth.js` | Session cookie signing/verification |
| `api/_firestore.js` | Firestore REST client (JWT signing) |
| `api/_quiz.js` | Structured quiz grading logic |

### Design Principles
- **Zero Dependencies:** Native `node:crypto`, `node:http` only
- **Ponytail Architecture:** Minimal, stable, production-ready
- **Hybrid Storage:** Firestore (production) + in-memory (local dev)

---

## 🔐 Authentication

### Session Cookie

**Cookie Name:** `tka_session`  
**TTL:** 8 hours  
**Signing:** HMAC-SHA256 with `SESSION_SECRET` only. This secret is independent of account PINs and `PIN_PEPPER`.

Payload sesi memuat role, identitas akun, token versi kredensial acak (`authVersion`), dan waktu kedaluwarsa. Pada setiap request terproteksi, server memeriksa tanda tangan, kedaluwarsa, status akun, dan kecocokan token versi kredensial terhadap record terkini.

**Security:**
- Cookie `HttpOnly`, `SameSite=Lax`, dan `Secure` pada deployment Vercel.
- Perbandingan MAC menggunakan `crypto.timingSafeEqual`.
- Perubahan PIN menaikkan `authVersion`; sesi lama ditolak pada request berikutnya.

### PIN policy

| Role | Panjang |
|---|---:|
| `student` (murid) | 4 digit numerik |
| `teacher` (guru) | 6 digit numerik |
| `admin` | 8 digit numerik |

PIN diperlakukan sebagai string agar nol di depan tidak hilang. Server menentukan role berdasarkan identitas akun; nilai role yang dipilih pada UI tidak menjadi dasar otorisasi.

PIN di-hash dengan scrypt, salt acak unik per kredensial, dan rahasia server `PIN_PEPPER`. PIN mentah tidak dikembalikan oleh API data, tidak dimasukkan ke `app/state`, dan tidak diekspor pada daftar murid.

### Login

```http
POST /api/login
Content-Type: application/json

{
  "identifier": "username-atau-id-login",
  "credential": "PIN-numerik"
}
```

Server mencari akun dan memeriksa PIN menurut role akun tersebut. Respons berhasil menggunakan envelope `{ "success": true, "data": ..., "message": "Login berhasil." }`. Respons gagal menggunakan `{ "success": false, "data": null, "message": "..." }`.

### Aktivasi PIN admin satu kali

Untuk migrasi dari admin password lama, admin PIN pertama diaktifkan melalui:

```http
POST /api/admin/pin/initialize
Content-Type: application/json

{
  "currentCredential": "nilai-ADMIN_PASSWORD-lama",
  "pin": "PIN-admin-8-digit"
}
```

Endpoint hanya aktif jika record PIN admin belum tersedia. Permintaan dibatasi oleh login rate limiter. Setelah PIN berhasil diaktifkan dan diuji untuk login, hapus `ADMIN_PASSWORD` dari environment deployment. Endpoint bootstrap tidak dapat dipakai untuk mengganti PIN yang sudah aktif.

### Mengganti PIN admin

```http
POST /api/admin/pin
Content-Type: application/json
Cookie: tka_session=<admin_session>

{
  "currentPin": "PIN-admin-saat-ini",
  "newPin": "PIN-admin-baru-8-digit"
}
```

Pergantian PIN memverifikasi PIN saat ini, memperbarui hash dan `authVersion`, lalu menerbitkan sesi baru untuk perangkat yang sedang digunakan. Sesi admin lain menjadi tidak berlaku.

### Pengelolaan PIN murid dan guru

- Murid: PIN baru dikirim bersama operasi penyimpanan data admin. Server menyimpan hash di koleksi `userCredentials`, terpisah dari `app/state`.
- Guru: `POST /api/teachers` menerima properti `pin` enam digit; `PATCH /api/teachers/{teacherId}` dapat menerima `pin` untuk reset. Hash tidak pernah dikembalikan.
- PIN lama tidak dapat dibaca kembali. Kosongkan kolom PIN saat mengedit akun agar PIN yang sudah aktif tidak berubah.
- Reset PIN menaikkan `authVersion`, sehingga sesi yang dibuat dengan kredensial lama ditolak.

### Logout

```http
POST /api/logout
```

Respons menghapus cookie sesi dengan `Max-Age=0`.

## 💾 Data Storage

### Firestore Structure

```
app/
  state                       # Main app state; student PIN is excluded

userCredentials/
  admin                       # Admin PIN hash + unique authVersion
  student_{digest}            # Student PIN hash, keyed by classId/studentId digest

teachers/
  {teacherId}                 # Teacher profile, PIN hash, assignments, active, authVersion

sessions/
  {code}/                     # Live quiz sessions (6-digit code)
    attempts/
      {attemptId}             # Student attempts

quizAttempts/
  {classId}/
    {quizId}/
      {studentId}             # Structured quiz submissions

quizTokens/
  {digest}                    # SHA256 digest of token → grant object

quizHtml/
  {quizId}                    # Separated HTML content (>50KB)

quizStarts/
  {classId}/
    {quizId}/
      {studentId}             # Quiz start timestamp + deadline
```

### State Document Schema

```typescript
{
  classes: Array<{
    id: string;
    name: string;
    subject: string;
    grade?: string;
    year?: string;
    students: Array<{
      id: string;
      name: string;
      number: number;
      // No PIN or PIN hash in app/state; credentials are stored separately.
    }>;
  }>;
  
  sessions: Array<{
    id: string;
    classId: string;
    date: string;  // YYYY-MM-DD
    topic: string;
    records: Record<studentId, {
      status: "H" | "S" | "I" | "A";
      note?: string;
    }>;
  }>;
  
  quizzes: Array<{
    id: string;
    classId: string;
    title: string;
    date: string;
    duration: number;  // minutes
    published: boolean;
    filename?: string;
    html?: string;  // Inline if <50KB
    hasHtml?: boolean;  // True if stored separately
    mode?: "structured";
    questions?: Array<StructuredQuestion>;
  }>;
  
  grades: Array<{
    id: string;
    classId: string;
    studentId: string;
    quizId: string | null;
    score: number;  // 0-100
    date: string;
    note?: string;
  }>;
}
```

---

## 🌐 API Endpoints

### Admin Endpoints

#### Get Application State
```http
GET /api/data
Authorization: Cookie tka_session=<admin_token>
```

**Response:**
```json
{
  "classes": [...],
  "sessions": [...],
  "quizzes": [...],
  "grades": [...]
}
```

#### Update Application State
```http
PUT /api/data
Content-Type: application/json
Authorization: Cookie tka_session=<admin_token>

{
  "classes": [...],
  "sessions": [...],
  "quizzes": [...],
  "grades": [...]
}
```

**Response:**
```json
{
  "ok": true
}
```

#### Publish/Unpublish Quiz
```http
POST /api/quiz/{quizId}/publish
Content-Type: application/json
Authorization: Cookie tka_session=<admin_token>

{
  "published": true
}
```

**Response:**
```json
{
  "ok": true,
  "published": true
}
```

#### Generate Quiz Tokens
```http
POST /api/quiz/{quizId}/token
Content-Type: application/json
Authorization: Cookie tka_session=<admin_token>

{
  "studentIds": ["uuid1", "uuid2", "uuid3"]
}
```

**Response:**
```json
{
  "tokens": [
    {
      "token": "AbCdEf123456GhIjKl",
      "student": {
        "id": "uuid1",
        "name": "Student Name",
        "number": 5
      },
      "link": "/join/AbCdEf123456GhIjKl"
    }
  ],
  "quiz": {
    "id": "quiz-uuid",
    "title": "Quiz Title"
  }
}
```

**Token Properties:**
- **Format:** 24-char base64url (crypto.randomBytes(18))
- **Storage:** SHA256 digest as key
- **TTL:** 30 days
- **Revocation:** Regenerating token for same student revokes previous unused token

#### Get Quiz Attempts
```http
GET /api/quiz-attempts?quizId={quizId}
Authorization: Cookie tka_session=<admin_token>
```

**Response:**
```json
{
  "attempts": [
    {
      "id": "uuid",
      "studentId": "uuid",
      "name": "Student Name",
      "number": 5,
      "score": 85,
      "clientScore": 85,
      "submittedAt": 1234567890,
      "responses": {...},
      "scores": {...}
    }
  ]
}
```

#### Grade Essay Question
```http
POST /api/quiz/{quizId}/attempts/{studentId}/grade
Content-Type: application/json
Authorization: Cookie tka_session=<admin_token>

{
  "questionId": "q1",
  "points": 8
}
```

**Response:**
```json
{
  "ok": true,
  "totalScore": 92
}
```

#### Reset Quiz Results
```http
POST /api/quiz/{quizId}/reset-results
Authorization: Cookie tka_session=<admin_token>
```

**Response:**
```json
{
  "ok": true,
  "reset": 15,
  "revokedTokens": 10
}
```

**Side Effects:**
- Deletes all `quizAttempts/{classId}/{quizId}/*`
- Revokes all `quizTokens/*` where `quizId` matches
- Removes grades where `quizId` matches

---

### Student Endpoints

#### Durasi per butir pada asesmen MINOVA

`POST /api/student/assessment/{id}` menerima `time_spent_ms` opsional sebagai peta ID soal ke durasi bilangan bulat positif dalam milidetik. Hanya ID soal yang terdaftar yang dipakai. Nilai yang tidak valid atau total yang melampaui durasi percobaan (dengan toleransi 2 detik) diabaikan. Penskoran, tenggat, dan mekanisme pemulihan jawaban tetap mengikuti kontrak lama. Durasi berasal dari perangkat murid dan hanya untuk analisis.

`GET /api/assessments/{id}/results` menyertakan jumlah sampel, rata-rata durasi, dan jumlah murid dengan durasi **lebih dari 150.000 ms** per butir. Analisis menggunakan percobaan pertama dan mengecualikan durasi yang tidak tercatat dari pembagi. Indikator mengelompokkan soal menurut label pengarang, dengan penguasaan dihitung dari poin yang diperoleh dibanding poin maksimum para pengumpul. Zona hijau mulai 80%, kuning mulai 50% sampai di bawah 80%, dan merah di bawah 50%. Peringatan sampel kecil tampil pada 1–9 pengumpul. Untuk schema 1.2, distribusi jawaban menyertakan media/alt yang telah diproyeksikan untuk analisis guru.

#### Get Available Quizzes
```http
GET /api/student/quizzes
Authorization: Cookie tka_session=<student_token>
```

**Response:**
```json
{
  "student": {
    "name": "Student Name",
    "number": 5
  },
  "quizzes": [
    {
      "id": "uuid",
      "title": "Quiz Title",
      "duration": 30,
      "date": "2026-12-22",
      "submitted": false
    }
  ]
}
```

**Filters:**
- Only published quizzes
- Only quizzes in student's class
- Only quizzes with HTML or valid structured questions

#### Get Quiz Details
```http
GET /api/student/quiz/{quizId}
Authorization: Cookie tka_session=<student_token>
```

**Response (HTML Quiz):**
```json
{
  "id": "uuid",
  "title": "Quiz Title",
  "duration": 30,
  "mode": "html",
  "html": "<html>...</html>",
  "attempt": null,
  "deadline": 1234567890
}
```

**Response (Structured Quiz):**
```json
{
  "id": "uuid",
  "title": "Quiz Title",
  "duration": 30,
  "mode": "structured",
  "questions": [
    {
      "id": "q1",
      "prompt": "What is 2+2?",
      "type": "mcq",
      "points": 10,
      "options": [
        {"id": "o1", "text": "3"},
        {"id": "o2", "text": "4"}
      ]
    }
  ],
  "attempt": null,
  "deadline": 1234567890
}
```

**Deadline Behavior:**
- First GET starts timer
- Stored in `quizStarts/{classId}/{quizId}/{studentId}`
- Grace period: 30 seconds after deadline

#### Submit Quiz Answers
```http
POST /api/student/quiz/{quizId}
Content-Type: application/json
Authorization: Cookie tka_session=<student_token>

// HTML Quiz
{
  "result": { "completed": true },
  "answer": "JSON string of answers"
}

// Structured Quiz
{
  "responses": {
    "q1": "o2",
    "q2": ["o1", "o3"],
    "q3": "essay answer"
  }
}
```

**Response:**
```json
{
  "ok": true,
  "score": 85,
  "needsManual": ["q3"]
}
```

**Validation:**
- Cannot submit after deadline + grace period (410 Gone)
- Cannot submit twice (409 Conflict)
- Answer max 20KB

---

### Token-Based Access (No Login)

#### Access Quiz via Token
```http
GET /api/token/{token}/quiz/{quizId}
```

**Response:** Same as `/api/student/quiz/{quizId}` but no cookie required

#### Submit Quiz via Token
```http
POST /api/token/{token}/quiz/{quizId}
Content-Type: application/json

{
  "result": {...},
  "answer": "..."
}
```

**Token Properties:**
- Single-use: marked `usedAt` after first quiz fetch
- Can still submit after fetch
- Expires after 30 days
- Tied to specific student + quiz

---

### Live Session Endpoints

#### Create Live Session
```http
POST /api/sessions
Content-Type: application/json
Authorization: Cookie tka_session=<admin_token>

{
  "title": "Live Quiz Session",
  "html": "<html>...</html>",
  "duration": 30
}
```

**Response:**
```json
{
  "code": "123456",
  "joinPath": "/join/123456"
}
```

**Session Code:**
- 6-digit random number (000000-999999)
- Collision retry up to 20 times
- 1M possible combinations

#### Get Live Session
```http
GET /api/join/{code}
```

**Response:**
```json
{
  "code": "123456",
  "title": "Live Quiz",
  "duration": 30,
  "html": "<html>...</html>"
}
```

#### Submit Live Session Attempt
```http
POST /api/join/{code}/attempts
Content-Type: application/json

{
  "name": "Student Name",
  "answer": "JSON string"
}
```

**Response:**
```json
{
  "ok": true
}
```

**Limits:**
- Max 200 attempts per session
- Max 20KB answer length

#### Get Live Session Attempts (Admin)
```http
GET /api/join/{code}/attempts
Authorization: Cookie tka_session=<admin_token>
```

**Response:**
```json
{
  "code": "123456",
  "title": "Live Quiz",
  "attempts": [
    {
      "id": "uuid",
      "name": "Student Name",
      "joinedAt": 1234567890,
      "submitted": true
    }
  ]
}
```

---

## 📦 Data Models

### StructuredQuestion

```typescript
type QuestionType = "mcq" | "multi" | "short" | "essay" | "matching";

interface StructuredQuestion {
  id: string;
  prompt: string;
  type: QuestionType;
  points: number;
  
  // For mcq/multi
  options?: Array<{
    id: string;
    text: string;
  }>;
  correct?: string[];  // option IDs
  
  // For short answer
  accepted?: string[];  // case-insensitive alternatives
  
  // For matching
  pairs?: Array<{
    id: string;
    left: string;
    right: string;
  }>;
}
```

### QuizAttempt

```typescript
interface QuizAttempt {
  id: string;
  quizId: string;
  classId: string;
  studentId: string;
  name: string;
  number: number;
  
  // HTML quiz
  mode?: "html";
  answer?: string;
  clientScore?: number;
  score?: number | null;
  
  // Structured quiz
  mode?: "structured";
  responses: Record<string, string | string[]>;
  scores: Record<string, number>;
  maxScore: number;
  autoScore: number;
  manualScores: Record<string, number>;
  needsManual: string[];
  score: number;
  scoreSource: "auto" | "manual" | null;
  
  submittedAt: number;
}
```

### QuizToken

```typescript
interface QuizToken {
  digest: string;        // SHA256 of token
  classId: string;
  quizId: string;
  studentId: string;
  name: string;
  number: number;
  createdAt: number;
  expiresAt: number;     // createdAt + 30 days
  usedAt?: number;       // First quiz fetch timestamp
}
```

---

## ⚠️ Error Handling

### Standard Error Response

```json
{
  "error": "Error message in Bahasa Indonesia"
}
```

### HTTP Status Codes

| Code | Meaning | Example |
|------|---------|---------|
| 200 | Success | Data retrieved |
| 201 | Created | Token generated |
| 400 | Bad Request | Invalid JSON, missing fields |
| 401 | Unauthorized | Invalid credentials, expired token |
| 403 | Forbidden | Student accessing admin endpoint |
| 404 | Not Found | Quiz/session not found |
| 405 | Method Not Allowed | POST to GET-only endpoint |
| 409 | Conflict | Quiz already submitted |
| 410 | Gone | Quiz deadline passed |
| 413 | Payload Too Large | Body > 1MB |
| 429 | Too Many Requests | Session attempt limit reached |
| 500 | Internal Server Error | Database error, Firebase failure |

### Error Message Whitelist

Safe errors (exposed to client):
- Messages containing: `ADMIN_PASSWORD`, `PIN_PEPPER`, `SESSION_SECRET`, `Firebase`, `Token`, `Kuis`, `Kelas`, `Session`

Unsafe errors (masked):
- Database connection errors
- Stack traces
- Internal paths

**Masked Response:**
```json
{
  "error": "Internal server error"
}
```

---

## 🔒 Security

### Authentication
- ✅ HMAC-SHA256 signed cookies menggunakan `SESSION_SECRET` independen
- ✅ Timing-safe MAC comparison
- ✅ Session expiry 8 jam dan pemeriksaan `authVersion` pada setiap request terlindungi
- ✅ HttpOnly/SameSite cookies; Secure pada Vercel
- ✅ PIN numerik sesuai role: murid 4 digit, guru 6 digit, admin 8 digit
- ✅ Hash PIN menggunakan scrypt, salt acak per akun, dan `PIN_PEPPER` server
- ✅ Pergantian PIN membatalkan sesi lama melalui token versi kredensial baru

### Authorization
- ✅ Role-based access control (admin, teacher, student)
- ✅ Murid hanya dapat mengakses asesmen/kuis kelasnya
- ✅ Murid tidak dapat mengakses hasil atau data murid lain
- ✅ Guru dibatasi menurut penugasan kelas dan mata pelajaran
- ✅ Endpoint admin memerlukan role admin

### Input Validation
- ✅ JSON payload size limit: 1MB
- ✅ Answer length limit: 20KB
- ✅ Session attempt limit: 200 per session
- ✅ Validasi panjang dan format PIN dilakukan di backend sesuai role
- ✅ Student number: 1-999 range

### Secrets Management
- ✅ `SESSION_SECRET` wajib di production, minimal 32 karakter acak, dan terpisah dari PIN
- ✅ `PIN_PEPPER` wajib di production, minimal 32 karakter acak, dan berbeda dari `SESSION_SECRET`
- ✅ `ADMIN_PASSWORD` hanya digunakan untuk aktivasi PIN admin pertama, lalu dihapus dari environment
- ✅ Firebase credentials berasal dari environment (tidak di-hardcode)
- ✅ Firestore wajib dikonfigurasi pada production agar kredensial tersimpan permanen

### Data Protection
- ✅ PIN murid disimpan di `userCredentials`, bukan di `app/state`
- ✅ Hash PIN tidak dikembalikan oleh API data/admin/guru
- ✅ PIN tidak ditampilkan kembali; admin hanya dapat menetapkan PIN baru
- ✅ Ekspor daftar murid tidak menyertakan PIN
- ✅ Session cookies HttpOnly
- ✅ Quiz tokens hashed (SHA256) before storage
- ✅ Token digest never exposed to client

### Rate Limiting
- ✅ Login dibatasi per akun dan per IP melalui reservasi slot Firestore dalam jendela 15 menit
- ✅ Aktivasi dan perubahan PIN admin juga memakai pembatasan percobaan
- ✅ Session collision retry: 20 attempts
- ✅ Live session attempts: 200 max
- ⚠️ Mode lokal tanpa Firestore menggunakan memori proses, bukan pembatas global

### Audit Trail
- ✅ Quiz token creation timestamp
- ✅ Quiz token usage timestamp
- ✅ Quiz submission timestamp
- ✅ Quiz start timestamp (deadline tracking)

## 🚀 Deployment

### Environment Variables

**Required (Production):**
```bash
ADMIN_USERNAME=<admin_username>
SESSION_SECRET=<long_random_secret_at_least_32_chars>
PIN_PEPPER=<different_long_random_secret_at_least_32_chars>
FIREBASE_SERVICE_ACCOUNT=<service_account_json>
```

`ADMIN_PASSWORD` hanya diperlukan sementara untuk aktivasi PIN admin pertama. Setelah PIN 8 digit berhasil diaktifkan dan diuji untuk login, hapus `ADMIN_PASSWORD` dari environment deployment. `SESSION_SECRET` dan `PIN_PEPPER` harus berbeda dan dijaga tetap stabil. Jangan mengganti `PIN_PEPPER` tanpa rencana migrasi seluruh hash PIN.

Firebase/Firestore wajib tersedia di production. Pilih salah satu format kredensial berikut:

Option 1: Full service account JSON
```bash
FIREBASE_SERVICE_ACCOUNT='{"project_id":"...","private_key":"...","client_email":"..."}'
```

Option 2: Individual fields
```bash
FIREBASE_PROJECT_ID=tka-minova
FIREBASE_CLIENT_EMAIL=firebase-adminsdk-xxx@tka-minova.iam.gserviceaccount.com
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
```

**Without Firebase:**
- Penyimpanan menggunakan memori proses dan hilang saat proses berhenti/cold start.
- Tidak didukung untuk login production atau penyimpanan kredensial persisten.
- Hanya untuk pengembangan lokal dan pengujian terisolasi.

### Vercel Configuration

**vercel.json:**
```json
{
  "functions": {
    "api/index.js": {
      "maxDuration": 10
    }
  }
}
```

**Node Version:**
```json
{
  "engines": {
    "node": ">=22.0.0"
  }
}
```

---

## 📝 Notes

### Ponytail Decisions

**Zero Dependencies:**
- JWT signing: native `node:crypto` RSA-SHA256
- HMAC cookies: native `crypto.createHmac`
- HTTP parsing: native `http.IncomingMessage`
- Base64url: `Buffer.toString('base64url')`

**Limitations Accepted:**
- No request logging (add middleware if needed)
- Login limiting uses Firestore-backed reservation slots; memory-only local mode is process-scoped
- No request validation library (manual validation)
- No ORM (direct Firestore REST)

**Upgrade Paths:**
When traffic/complexity grows:
1. Add Redis for rate limiting
2. Add structured logging (Datadog/Sentry)
3. Add request validation library (Zod)
4. Add database indexes for quiz attempts
5. Split `index.js` into route modules

---

## 🔄 Changelog

**2026-12-22:**
- ✅ Quiz token generation (1 token per student)
- ✅ Token-based quiz access (no login required)
- ✅ Structured quiz auto-grading
- ✅ Essay question manual grading
- ✅ Quiz deadline enforcement with grace period
- ✅ Session collision retry increased to 20x
- ✅ Safe error message filtering
- ✅ Role-based numeric PIN authentication and credential migration

**2026-12-21:**
- ✅ Separated large quiz HTML to dedicated storage
- ✅ Quiz attempt list optimization
- ✅ Matching question type support

---

**Maintained by:** TKA MINOVA Development Team  
**License:** Internal Use Only  
**Support:** madrasahinovatif65-arch/TKA_MINOVA
