'use strict';
const crypto = require('node:crypto');
const store = require('./_firestore');
const auth = require('./_auth');
const quizLib = require('./_quiz');
const { normalizeLegacyArchivedQuizState } = require('./_legacy-quiz-migration');
const htmlAssessment = require('./_html-assessment');
const assessmentRecords = require('./_assessment-record');
const assessmentRuntime = require('./_assessment-runtime');
const teacherAuth = require('./_teacher-auth');
const recap = require('./_recap');
const tkaProgram = require('./_tka-program');
const tkaHtmlProgram = require('./_tka-html-program');
const pinAuth = require('./_pin-auth');
const loginRateLimit = require('./_login-rate-limit');
const limit = 1024 * 1024;
const STATE = 'app/state';
const COOKIE = 'tka_session';

// Firestore when credentials exist, in-memory otherwise (local dev without creds).
const hasDb = () => Boolean(process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_PROJECT_ID);
function ensurePersistentAuthStore() {
  if (process.env.VERCEL && !hasDb()) throw new Error('Firebase/Firestore wajib dikonfigurasi di production agar kredensial tersimpan permanen.');
}
const memory = new Map();
const db = {
  async get(key) {
    if (!hasDb()) return memory.get(key) ?? null;
    return (await store.getJson(key)) ?? null;
  },
  async set(key, value) {
    memory.set(key, value);
    if (hasDb()) await store.setJson(key, value);
  },
  async create(key, value) {
    if (!hasDb()) {
      if (memory.has(key)) return false;
      memory.set(key, value);
      return true;
    }
    try {
      await store.createJson(key, value);
      memory.set(key, value);
      return true;
    } catch (error) {
      if (error.status === 409 || error.status === 412) return false;
      throw error;
    }
  },
  async list(key) {
    return hasDb() ? store.listJson(key) : [];
  },
  async delete(key) {
    memory.delete(key);
    if (hasDb()) await store.deleteJson(key);
  },
  async entries(key) {
    return hasDb() ? store.listEntries(key) : [...memory.entries()].filter(([k]) => k.startsWith(key + '/')).map(([k,v]) => ({ id: k.split('/').at(-1), value: v }));
  },
  async listAll(key) {
    if (hasDb()) return store.listAllJson(key);
    const local = [...memory.entries()].filter(([k]) => k.startsWith(key + '/')).map(([k,v]) => ({ path:k, value:v }));
    if (key.startsWith('quizAttempts/')) { const [,classId,quizId] = key.split('/'); const quiz=(memory.get(STATE)?.quizzes||[]).find((q)=>q.id===quizId&&q.classId===classId); for(const [studentId,attempt] of Object.entries(quiz?.attempts||{}))local.push({path:key+'/'+studentId,value:attempt}) }
    return local;
  },
};

function reply(res, status, data, headers = {}) {
  if (res.headersSent) return;
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(data));
}

function loginReply(res, status, data, message, headers = {}) {
  return reply(res, status, { success: status < 400, data, message }, headers);
}

function readJson(req, checkParsedSize = false) {
  if (req.body !== undefined) {
    if (checkParsedSize && Buffer.byteLength(typeof req.body === 'string' ? req.body : JSON.stringify(req.body), 'utf8') > limit) {
      return Promise.reject(Error('Payload too large'));
    }
    return Promise.resolve(typeof req.body === 'string' ? JSON.parse(req.body) : req.body);
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += bytes.length;
      if (size > limit) { reject(Error('Payload too large')); req.destroy(); return; }
      chunks.push(bytes);
    });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(Error('Invalid JSON')); } });
    req.on('error', reject);
  });
}

const sessionPath = (code) => `sessions/${code}`;
const attemptsPath = (code) => `sessions/${code}/attempts`;
const quizAttemptPath = (classId, quizId, studentId) => `quizAttempts/${classId}/${quizId}/${studentId}`;
const quizTokenPath = (digest) => `quizTokens/${digest}`;
function quizTokenEncryptionKey() {
  const secret = process.env.PIN_PEPPER;
  if (process.env.VERCEL && (!secret || secret.length < 32)) throw new Error('PIN_PEPPER wajib dikonfigurasi minimal 32 karakter untuk enkripsi token kuis.');
  return crypto.createHmac('sha256', secret || 'tka-minova-local-pin-pepper-dev-only').update('tka-minova:quiz-token-encryption:v1').digest();
}
function encryptQuizToken(token) {
  const iv = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm', quizTokenEncryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return { version: 1, iv: iv.toString('base64url'), data: ciphertext.toString('base64url'), tag: cipher.getAuthTag().toString('base64url') };
}
function decryptQuizToken(encrypted) {
  if (!encrypted || encrypted.version !== 1) return null;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', quizTokenEncryptionKey(), Buffer.from(encrypted.iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(encrypted.tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(encrypted.data, 'base64url')), decipher.final()]).toString('utf8');
  } catch { return null; }
}

const quizHtmlPath = (quizId) => `quizHtml/${quizId}`;
const assessmentPath = (assessmentId) => `assessments/${assessmentId}`;
const studentMaterialIndexPath = (classId, materialId) => `studentMaterialIndex/${classId}/items/${materialId}`;
const studentMaterialIndexMetaPath = (classId) => `studentMaterialIndexMeta/${classId}`;
// Durasi materi: isian guru (menit); bila kosong atau 0, 30 detik per slide.
const requiredMaterialSeconds = (record) => {
  if (!record) return 0;
  const minutes = Number(record.minimumAccessMinutes) || 0;
  return minutes > 0 ? minutes * 60 : 30 * (record.config?.material_slides?.length || record.config?.stimuli?.length || 1);
};
const materialProgressPath = (studentId, materialId) => 'materialProgress/' + crypto.createHash('sha256').update(String(studentId) + ':' + String(materialId)).digest('hex');
const studentMaterialSummary = (record) => ({ id: record.id, title: record.title, subject: record.subject, publishedAt: record.publishedAt || 0, minimumAccessMinutes: Number(record.minimumAccessMinutes) || 0 });
async function syncStudentMaterialIndex(record) {
  if (!record?.id || !record?.classId) return;
  const path = studentMaterialIndexPath(record.classId, record.id);
  if (isCurrentAssessmentRecord(record) && record.contentType === 'MATERIAL' && record.status === 'published') {
    await db.set(path, studentMaterialSummary(record));
  } else {
    await db.delete(path);
  }
}
async function listStudentMaterials(classId) {
  const markerPath = studentMaterialIndexMetaPath(classId);
  if (!await db.get(markerPath)) {
    // Backfill satu kali untuk materi yang sudah terbit sebelum indeks tersedia.
    const existing = (await db.listAll('assessments')).map((item) => item.value)
      .filter((record) => isCurrentAssessmentRecord(record) && record.status === 'published'
        && record.classId === classId && record.contentType === 'MATERIAL');
    await mapBatched(existing, (record) => db.set(studentMaterialIndexPath(classId, record.id), studentMaterialSummary(record)));
    await db.set(markerPath, { ready: true, updatedAt: Date.now() });
  }
  return (await db.listAll(`studentMaterialIndex/${classId}/items`))
    .map((item) => item.value)
    .filter((item) => item?.id)
    .sort((a, b) => b.publishedAt - a.publishedAt);
}
const assessmentAccessPath = (assessmentId) => `assessmentAccess/${assessmentId}`;
function assessmentTokenDigest(token) {
  const secret = process.env.PIN_PEPPER;
  if (process.env.VERCEL && (!secret || secret.length < 32)) throw new Error('PIN_PEPPER wajib dikonfigurasi minimal 32 karakter untuk keamanan token Try Out.');
  if (secret && process.env.SESSION_SECRET && secret === process.env.SESSION_SECRET) {
    throw new Error('PIN_PEPPER dan SESSION_SECRET harus berbeda.');
  }
  return crypto.createHmac('sha256', secret || 'tka-minova-local-pin-pepper-dev-only').update(token).digest('hex');
}
const normalizeAssessmentToken = (value) => typeof value === 'string' ? value.trim().toUpperCase() : '';
function generateAssessmentToken() {
  return Array.from({ length: 6 }, () => String.fromCharCode(65 + crypto.randomInt(0, 26))).join('');
}
function assessmentAccessEncryptionKey() {
  const secret = process.env.PIN_PEPPER;
  if (process.env.VERCEL && (!secret || secret.length < 32)) throw new Error('PIN_PEPPER wajib dikonfigurasi minimal 32 karakter untuk enkripsi token Try Out.');
  return crypto.createHmac('sha256', secret || 'tka-minova-local-pin-pepper-dev-only').update('tka-minova:assessment-access-token-encryption:v1').digest();
}
function encryptAssessmentAccessToken(token) {
  const iv = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm', assessmentAccessEncryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return { version: 1, iv: iv.toString('base64url'), data: ciphertext.toString('base64url'), tag: cipher.getAuthTag().toString('base64url') };
}
function decryptAssessmentAccessToken(encrypted) {
  if (!encrypted || encrypted.version !== 1) return null;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', assessmentAccessEncryptionKey(), Buffer.from(encrypted.iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(encrypted.tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(encrypted.data, 'base64url')), decipher.final()]).toString('utf8');
  } catch { return null; }
}
const assessmentAccessSummary = (access) => ({
  configured: Boolean(access?.tokenHash), active: Boolean(access?.tokenHash && access.active),
  createdAt: access?.createdAt || null, updatedAt: access?.updatedAt || null,
  token: decryptAssessmentAccessToken(access?.encryptedToken),
  history: (Array.isArray(access?.history) ? access.history : []).map((entry) => ({
    token: decryptAssessmentAccessToken(entry.encryptedToken),
    createdAt: entry.createdAt || null, replacedAt: entry.replacedAt || null,
  })).reverse(),
});
const teacherPath = (teacherId) => `teachers/${teacherId}`;
const studentCredentialPath = (classId, studentId) => 'userCredentials/student_' + crypto.createHash('sha256').update(String(classId) + ':' + String(studentId)).digest('hex').slice(0, 40);
const adminCredentialPath = () => 'userCredentials/admin';
const nextAuthVersion = () => crypto.randomUUID();
const assessmentStudentKey = (assessmentId, studentId) => crypto.createHash('sha256').update(`${assessmentId}:${studentId}`).digest('hex');
const assessmentAttemptPath = (assessmentId, studentId) => `assessmentAttempts/${assessmentStudentKey(assessmentId, studentId)}`;
const assessmentStartPath = (assessmentId, studentId) => `assessmentStarts/${assessmentStudentKey(assessmentId, studentId)}`;
const assessmentLeavePath = (assessmentId, studentId) => `assessmentLeaves/${assessmentStudentKey(assessmentId, studentId)}`;
const pilotClassPath = (classId, packageId = 'pilot') =>
  `tkaPilotClasses/${assessmentStudentKey(packageId === 'pilot' ? tkaProgram.PILOT : packageId, classId)}`;
const pilotStudentKey = (studentId) => assessmentStudentKey(tkaProgram.PILOT, studentId);
const programSelectionPath = (classId, subject) => `tkaProgramSelections/${assessmentStudentKey(subject, classId)}`;
// Akhir waktu = batas awal + lama layar dikunci. `deadline` sendiri tidak diubah (dipakai sebagai kunci draf).
const endsAt = (start) => start.deadline + (start.pausedMs || 0);
const FIRST_PENALTY_MS = 30000; // satu-satunya penalti yang menjeda timer ujian
// Waktu mulai hanya berlaku untuk putaran yang belum dikumpulkan.
const isOpenRound = (start, rounds) => Boolean(start?.deadline && (start.round || 1) === rounds + 1);
const quizStartPath = (classId, quizId, studentId) => `quizStarts/${classId}/${quizId}/${studentId}`;
const isCurrentAssessmentRecord = (record) => Boolean(record && htmlAssessment.validateConfig(record.config).length === 0);
const isRegularAssessment = (record) => isCurrentAssessmentRecord(record) && !record.config.program;
const QUIZ_GRACE_MS = 30 * 1000;
const hasHtml = (quiz) => Boolean(quiz && (quiz.html || quiz.hasHtml));
const available = (quiz) => Boolean(quiz && (hasHtml(quiz) || (quizLib.isStructured(quiz) && Array.isArray(quiz.questions) && quiz.questions.length > 0)));
async function getOrCreateStartRecord(path, durationMinutes, extra = {}) {
  const existing = await db.get(path);
  if (existing?.deadline) {
    const merged = { ...existing, ...extra };
    if (Object.keys(extra).some((key) => existing[key] !== extra[key])) await db.set(path, merged);
    return merged;
  }
  const now = Date.now();
  const proposed = { startedAt: now, deadline: now + Math.max(1, Number(durationMinutes) || 30) * 60000, ...extra };
  await db.create(path, proposed);
  const stored = await db.get(path);
  return stored?.deadline ? stored : proposed;
}

async function startDeadline(classId, quizId, studentId, duration) {
  const record = await getOrCreateStartRecord(quizStartPath(classId, quizId, studentId), duration);
  return record.deadline;
}
const pastDeadline = (deadline) => Date.now() > deadline + QUIZ_GRACE_MS;
async function quizPayload(quiz, attempt, deadline, extra = {}) {
  const base = { id: quiz.id, title: quiz.title, duration: quiz.duration, mode: quizLib.isStructured(quiz) ? 'structured' : 'html', attempt: attempt || null, deadline, ...extra };
  return quizLib.isStructured(quiz) ? { ...base, questions: quizLib.publicQuestions(quiz) } : { ...base, html: await htmlOf(quiz) };
}
async function saveQuizSubmission(res, body, quiz, identity, token) {
  const path = quizAttemptPath(identity.classId, quiz.id, identity.studentId), now = Date.now();
  if (await db.get(path)) return reply(res, 409, { error: 'Jawaban kuis ini sudah dikirim.' });
  let attempt;
  if (quizLib.isStructured(quiz)) {
    const graded = quizLib.grade(quiz, body.responses);
    const pending = graded.needsManual.length > 0;
    attempt = {
      id: token ? identity.studentId : crypto.randomUUID(), quizId: quiz.id, classId: identity.classId,
      studentId: identity.studentId, name: identity.name, number: identity.number,
      mode: 'structured', responses: graded.responses, scores: graded.scores, maxScore: graded.maxScore,
      autoScore: graded.autoScore, manualScores: {}, needsManual: graded.needsManual,
      score: graded.score, scoreSource: pending ? null : 'auto', submittedAt: now,
    };
  } else {
    const answer = typeof body.answer === 'string' ? body.answer : JSON.stringify(body.result ?? { completed: true });
    if (answer.length > 20000) return reply(res, 400, { error: 'Jawaban terlalu panjang.' });
    // score is never trusted from the client; kept as clientScore for reference.
    attempt = {
      id: token ? identity.studentId : crypto.randomUUID(), quizId: quiz.id, classId: identity.classId,
      studentId: identity.studentId, name: identity.name, number: identity.number, answer,
      score: null, clientScore: Number.isFinite(body.score) ? body.score : null, submittedAt: now,
    };
  }
  await db.set(path, attempt);
  if (token) await db.set(token.key, { ...token.value, usedAt: now });
  return reply(res, 201, { ok: true, attempt: { submittedAt: now, score: attempt.score, needsManual: attempt.needsManual || [] } });
}
async function htmlOf(quiz) {
  if (!quiz) return '';
  return quiz.html || (await db.get(quizHtmlPath(quiz.id)))?.html || '';
}

async function deleteQuizDependencies(quiz, data) {
  if (!quiz?.id || !quiz?.classId) return { attempts: 0, tokens: 0 };
  const attemptPrefix = `quizAttempts/${quiz.classId}/${quiz.id}`;
  const startPrefix = `quizStarts/${quiz.classId}/${quiz.id}`;
  const [attempts, starts, tokenEntries] = await Promise.all([
    db.listAll(attemptPrefix), db.listAll(startPrefix), db.listAll('quizTokens'),
  ]);
  const tokens = tokenEntries.filter((item) => item.value?.quizId === quiz.id);
  const paths = [...attempts, ...starts, ...tokens].map((item) => item.path);
  paths.push(quizHtmlPath(quiz.id));
  await mapBatched([...new Set(paths)], (path) => db.delete(path));
  if (data && Array.isArray(data.grades)) data.grades = data.grades.filter((grade) => grade.quizId !== quiz.id);
  return { attempts: attempts.length, tokens: tokens.length };
}

// Membaca banyak dokumen bersamaan, dibatasi per kelompok agar Firestore tidak dibanjiri.
async function mapBatched(items, fn, size = 20) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(...await Promise.all(items.slice(i, i + size).map(fn)));
  return out;
}
// Semua kredensial sekali baca, bukan satu panggilan per murid.
const credentialsByPath = async () => new Map((await db.listAll('userCredentials')).map((item) => [item.path, item.value]));

const session = (req) => auth.verify(auth.readCookie(req, COOKIE));
async function currentSession(req) {
  const me = session(req);
  if (!me || typeof me.authVersion !== 'string' || !me.authVersion) return null;
  let credential = null;
  if (me.role === 'admin') credential = await db.get(adminCredentialPath());
  else if (me.role === 'teacher') credential = await db.get(teacherPath(me.teacherId));
  else if (me.role === 'student') credential = await db.get(studentCredentialPath(me.classId, me.studentId));
  if (!credential || credential.active === false || credential.authVersion !== me.authVersion) return null;
  return me;
}
const setSession = (token, maxAge) => `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(maxAge / 1000)}${process.env.VERCEL ? '; Secure' : ''}`;
const clearSession = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${process.env.VERCEL ? '; Secure' : ''}`;

const adminPassword = () => {
  const pwd = process.env.ADMIN_PASSWORD;
  if (!pwd) {
    if (process.env.VERCEL) throw Error('ADMIN_PASSWORD wajib diset di production.');
    // ponytail: dev-only fallback
    console.warn('⚠️  DEV MODE: legacy admin bootstrap credential is enabled. Configure ADMIN_PASSWORD before deployment.');
    return 'admin';
  }
  return pwd;
};

const adminUsername = () => (process.env.ADMIN_USERNAME || '').trim() || 'admin';
const loginRateLimitOptions = { windowMs: 15 * 60 * 1000, accountMaxAttempts: 10, ipMaxAttempts: 300 };
function clientIp(req) {
  const direct = req.headers?.['x-real-ip'];
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) return forwarded.split(',')[0].trim();
  return req.socket?.remoteAddress || req.connection?.remoteAddress || 'unknown';
}
async function reserveLoginAttempt(req, identifier) {
  const ip = await loginRateLimit.reserveLoginAttempt(db, 'ip', clientIp(req), { windowMs: loginRateLimitOptions.windowMs, maxAttempts: loginRateLimitOptions.ipMaxAttempts });
  if (!ip) return null;
  const account = await loginRateLimit.reserveLoginAttempt(db, 'account', String(identifier || '').trim().toLowerCase(), { windowMs: loginRateLimitOptions.windowMs, maxAttempts: loginRateLimitOptions.accountMaxAttempts });
  if (!account) { await ip.release(); return null; }
  return { release: async () => { await Promise.all([ip.release(), account.release()]); } };
}


async function migrateLegacyArchivedQuizzes(data) {
  const result = normalizeLegacyArchivedQuizState(data);
  if (result.changed) await db.set(STATE, result.state);
  return result.state;
}

async function state() {
  const stored = await db.get(STATE);
  const data = await migrateLegacyArchivedQuizzes(stored);
  return {
    classes: Array.isArray(data?.classes) ? data.classes : [],
    quizzes: Array.isArray(data?.quizzes) ? data.quizzes : [],
  };
}

async function createSession(body, createdBy) {
  const valid = typeof body.title === 'string' && body.title.trim() && typeof body.html === 'string'
    && body.html.length <= limit && body.html.toLowerCase().includes('<html') && body.html.toLowerCase().includes('</html>');
  if (!valid) return { status: 400, data: { error: 'Valid HTML quiz required' } };
  // ponytail: random 6 digits with retry; a counter would need a transaction.
  let code;
  for (let i = 0; i < 20; i++) {
    code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    if (!(await db.get(sessionPath(code)))) break;
  }
  if (!code || await db.get(sessionPath(code))) return { status: 500, data: { error: 'Failed to generate unique code' } };
  const title = body.title.trim();
  await db.set(sessionPath(code), {
    code, title: title.slice(0, 100), html: body.html,
    duration: Number.isInteger(body.duration) && body.duration >= 1 && body.duration <= 240 ? body.duration : 30,
    createdAt: Date.now(), createdBy,
  });
  return { status: 201, data: { code, title, joinPath: `/join/${code}` } };
}

async function attemptsOf(code) {
  if (hasDb()) return db.list(attemptsPath(code));
  return (await db.get(sessionPath(code)))?.attempts ?? [];
}

// Durasi yang diisi admin saat impor menggantikan durasi dari file, lalu divalidasi ulang.
function withDuration(parsed, durationMinutes) {
  if (durationMinutes === undefined || durationMinutes === '' || !parsed.config || parsed.config.content_type === 'MATERIAL') return parsed;
  const config = { ...parsed.config, duration_minutes: Number(durationMinutes) };
  const errors = htmlAssessment.validateConfig(config);
  const status = parsed.source === 'standard' ? (errors.length ? 'invalid' : 'valid') : parsed.status;
  return { ...parsed, config, errors, status };
}

// Hanya judul dan durasi. Soal dan kunci tidak diubah agar nilai lama tetap cocok.
async function editAssessment(res, id, body) {
  const record = await db.get(assessmentPath(id));
  if (!record) return reply(res, 404, { error: 'Asesmen tidak ditemukan.' });
  if (record.status === 'archived') return reply(res, 409, { error: 'Asesmen arsip tidak bisa diubah.' });
  const config = { ...record.config };
  if (body?.title !== undefined) config.title = String(body.title).trim();
  const duration = body?.durationMinutes === undefined || body.durationMinutes === '' || record.contentType === 'MATERIAL'
    ? config.duration_minutes : Number(body.durationMinutes);
  if (duration !== config.duration_minutes) {
    // Semua peserta ujian harus mendapat waktu yang sama.
    if (record.contentType === 'EXAM') {
      let used = (await db.listAll('assessmentAttempts')).some((item) => item.value?.assessmentId === id);
      if (!used) {
        const klass = (await state()).classes.find((item) => item.id === record.classId);
        used = (await mapBatched(klass?.students || [], (student) => db.get(assessmentStartPath(id, student.id)))).some(Boolean);
      }
      if (used) return reply(res, 409, { error: 'Durasi Ujian tidak bisa diubah karena sudah ada murid yang mengerjakan.' });
    }
    config.duration_minutes = duration;
  }
  const errors = htmlAssessment.validateConfig(config);
  if (errors.length) return reply(res, 422, { error: errors.join(' '), errors });
  let minimumAccessMinutes = record.minimumAccessMinutes || 0;
  if (record.contentType === 'MATERIAL' && body?.minimumAccessMinutes !== undefined) {
    const value = Number(body.minimumAccessMinutes);
    if (!Number.isInteger(value) || value < 0 || value > 240) return reply(res, 400, { error: 'Durasi minimum materi harus 0–240 menit.' });
    minimumAccessMinutes = value;
  }
  let prerequisiteMaterialIds = record.prerequisiteMaterialIds || [];
  if (['PRACTICE', 'EXAM'].includes(record.contentType) && body?.prerequisiteMaterialIds !== undefined) {
    if (!Array.isArray(body.prerequisiteMaterialIds) || body.prerequisiteMaterialIds.length > 30 || body.prerequisiteMaterialIds.some((id) => typeof id !== 'string')) return reply(res, 400, { error: 'Daftar materi prasyarat tidak valid.' });
    const uniqueIds = [...new Set(body.prerequisiteMaterialIds)];
    const materials = await mapBatched(uniqueIds, (materialId) => db.get(assessmentPath(materialId)));
    if (materials.some((material) => !isCurrentAssessmentRecord(material) || material.contentType !== 'MATERIAL' || material.classId !== record.classId || material.subject !== record.subject || material.status !== 'published')) return reply(res, 400, { error: 'Materi prasyarat harus sudah terbit dan berasal dari kelas serta mata pelajaran yang sama.' });
    prerequisiteMaterialIds = uniqueIds;
  }
  const updated = { ...record, title: config.title, config, minimumAccessMinutes, prerequisiteMaterialIds, updatedAt: Date.now() };
  await db.set(assessmentPath(id), updated);
  if (updated.contentType === 'MATERIAL') await syncStudentMaterialIndex(updated);
  return reply(res, 200, { assessment: assessmentRecords.adminSummary(updated) });
}

// Menghapus arsip berarti membuang nilai murid untuk selamanya, jadi wajib kata konfirmasi.
async function purgeArchivedAssessment(res, record, body) {
  if (body?.confirm !== 'SETUJU') return reply(res, 400, { error: 'Ketik SETUJU (huruf kapital) untuk menghapus arsip beserta nilainya.' });
  const { id } = record;
  const attempts = (await db.listAll('assessmentAttempts')).filter((item) => item.value?.assessmentId === id);
  const klass = (await state()).classes.find((item) => item.id === record.classId);
  const studentIds = new Set([...(klass?.students || []).map((student) => student.id), ...attempts.map((item) => item.value.studentId)]);
  await mapBatched([
    ...attempts.map((item) => item.path),
    ...[...studentIds].flatMap((studentId) => [assessmentStartPath(id, studentId), assessmentLeavePath(id, studentId)]),
    assessmentAccessPath(id),
  ], (path) => db.delete(path));
  // Dokumen asesmen dihapus terakhir agar penghapusan bisa diulang bila terputus.
  await db.delete(assessmentPath(id));
  return reply(res, 200, { deleted: true });
}

// Asesmen yang sudah punya nilai tidak dihapus, hanya diarsipkan (terlihat admin saja).
// Murid yang masih mengerjakan belum punya nilai, jadi tidak menghalangi penghapusan.
async function deleteAssessment(res, id, body) {
  const record = await db.get(assessmentPath(id));
  if (!record) return reply(res, 404, { error: 'Asesmen tidak ditemukan.' });
  if (record.status === 'archived') return purgeArchivedAssessment(res, record, body);
  // Arsipkan lebih dulu agar tidak ada jawaban baru yang masuk selama pemeriksaan.
  await db.set(assessmentPath(id), { ...record, status: 'archived', archivedAt: Date.now() });
  if (record.contentType === 'MATERIAL') await syncStudentMaterialIndex({ ...record, status: 'archived' });
  const access = await db.get(assessmentAccessPath(id));
  if (access?.active) await db.set(assessmentAccessPath(id), { ...access, active: false, disabledAt: Date.now() });
  const attempts = (await db.listAll('assessmentAttempts')).filter((item) => item.value?.assessmentId === id);
  // Nilai 0 tetap merupakan nilai sah; hanya skor numerik yang menjaga asesmen tetap diarsipkan.
  const graded = attempts.some((item) => typeof item.value?.score === 'number' && Number.isFinite(item.value.score));
  if (graded) return reply(res, 200, { archived: true });
  // Bersihkan jawaban yang belum menghasilkan nilai bersama asesmennya.
  await mapBatched(attempts.map((item) => item.path), (path) => db.delete(path));
  await db.delete(assessmentAccessPath(id));
  await db.delete(assessmentPath(id));
  return reply(res, 200, { deleted: true });
}

// Admin-only: the full app state is the teacher's data, never sent to students.
async function migrateStudentCredentials() {
  const data = (await db.get(STATE)) || { classes: [], sessions: [], quizzes: [], grades: [] };
  let changed = false;
  for (const klass of (Array.isArray(data.classes) ? data.classes : [])) {
    for (const student of (Array.isArray(klass.students) ? klass.students : [])) {
      const path = studentCredentialPath(klass.id, student.id);
      const legacyPin = String(student.pin ?? '');
      const hasLegacyPin = pinAuth.isValidPin(legacyPin, 'student');
      const existing = hasLegacyPin ? await db.get(path) : null;
      if (hasLegacyPin && !existing?.pinHash) {
        const record = { role: 'student', classId: klass.id, studentId: student.id, pinHash: await pinAuth.hashPin(legacyPin, 'student'), authVersion: nextAuthVersion(), active: true, migratedAt: Date.now() };
        if (!existing) await db.create(path, record);
        else await db.set(path, record);
      }
      if (Object.prototype.hasOwnProperty.call(student, 'pin')) { delete student.pin; changed = true; }
    }
  }
  if (changed) await db.set(STATE, data);
  return data;
}

// Absensi admin lama dipindahkan ke lessonAttendance (satu penyimpanan). Aman diulang: id tetap, create tidak menimpa.
async function migrateLegacyAttendance(data) {
  if (!data?.sessions?.length) return data;
  await db.create('legacyBackups/adminAttendance', { sessions: data.sessions, createdAt: Date.now() });
  for (const session of data.sessions) {
    const id = 'att_' + crypto.createHash('sha256').update(String(session.id)).digest('hex').slice(0, 32);
    const klass = (data.classes || []).find((entry) => entry.id === session.classId);
    const { record, rows } = recap.fromLegacySession(session, klass, id);
    await db.create('lessonAttendance/' + id, record);
    await mapBatched(rows, (row) => db.create(`lessonAttendance/${id}/records/${row.studentId}`, row));
  }
  const latest = (await db.get(STATE)) || data;
  latest.sessions = [];
  await db.set(STATE, latest);
  data.sessions = [];
  return data;
}

async function handleState(req, res) {
  if (req.method === 'GET') {
    const stored = await migrateStudentCredentials();
    const data = await migrateLegacyArchivedQuizzes(stored);
    await migrateLegacyAttendance(data);
    const projection = JSON.parse(JSON.stringify(data));
    const credentials = await credentialsByPath();
    for (const klass of (projection.classes || [])) for (const student of (klass.students || [])) {
      const credential = credentials.get(studentCredentialPath(klass.id, student.id));
      student.pinConfigured = Boolean(credential?.pinHash);
    }
    return reply(res, 200, projection);
  }
  if (req.method !== 'PUT') return reply(res, 405, { error: 'Method not allowed' });
  const input = await readJson(req);
  if (!input || typeof input !== 'object' || JSON.stringify(input).length > limit) return reply(res, 400, { error: 'Invalid app state' });
  const parsedBody = JSON.parse(JSON.stringify(input));
  const body = normalizeLegacyArchivedQuizState(parsedBody).state;
  const classes = Array.isArray(body.classes) ? body.classes : [];
  // Kredensial yang baru dimigrasi mungkin belum terbaca; itu aman karena muridnya ada di `previous`.
  const [previous, teachers, credentials] = await Promise.all([migrateStudentCredentials(), db.listAll('teachers'), credentialsByPath()]);
  // Absensi tidak lagi disimpan lewat state; tab lama diminta muat ulang agar isiannya tidak hilang diam-diam.
  if (body.sessions?.length) return reply(res, 409, { error: 'Aplikasi sudah diperbarui. Muat ulang halaman, lalu catat absensi lagi.' });
  body.sessions = previous.sessions || [];
  const teacherIds = new Set(teachers.map((item) => String(item.value?.username || item.value?.id || '').toLowerCase()));
  const adminId = adminUsername().toLowerCase();
  const credentialUpdates = [];
  const retainedStudentKeys = new Set();
  for (const klass of classes) {
    if (!klass || typeof klass.id !== 'string' || !Array.isArray(klass.students || [])) return reply(res, 400, { error: 'Struktur kelas atau daftar murid tidak valid.' });
    for (const student of (klass.students || [])) {
      if (!student || typeof student.id !== 'string' || !/^[a-zA-Z0-9._-]{1,100}$/.test(student.id)) return reply(res, 400, { error: 'Setiap murid harus memiliki ID login yang valid.' });
      const idLower = student.id.toLowerCase();
      if (idLower === adminId || teacherIds.has(idLower)) return reply(res, 409, { error: 'ID login murid bertabrakan dengan akun admin atau guru: ' + student.id });
      const path = studentCredentialPath(klass.id, student.id);
      retainedStudentKeys.add(path);
      const existing = credentials.get(path);
      const suppliedPin = typeof student.pin === 'string' ? student.pin : '';
      if (suppliedPin) {
        if (!pinAuth.isValidPin(suppliedPin, 'student')) return reply(res, 400, { error: 'PIN murid harus tepat 4 digit angka.' });
        credentialUpdates.push({ path, pin: suppliedPin, classId: klass.id, studentId: student.id });
      } else if (!existing?.pinHash) {
        const existedBefore = (previous.classes || []).some((oldClass) => oldClass.id === klass.id &&
          (oldClass.students || []).some((oldStudent) => oldStudent.id === student.id));
        if (!existedBefore) return reply(res, 400, { error: 'PIN 4 digit wajib ditetapkan untuk murid baru.' });
      }
      delete student.pin;
      delete student.pinConfigured;
    }
  }
  await mapBatched(credentialUpdates, async ({ path, pin, classId, studentId }) => {
    await db.set(path, { role: 'student', classId, studentId, pinHash: await pinAuth.hashPin(pin, 'student'), authVersion: nextAuthVersion(), active: true, updatedAt: Date.now() });
  });
  if (Array.isArray(body.quizzes)) {
    const previousQuizzes = previous.quizzes || [];
    const incomingIds = new Set(body.quizzes.filter((q) => q && typeof q.id === 'string').map((q) => q.id));
    for (const old of previousQuizzes) {
      if (!old?.id) continue;
      if (!incomingIds.has(old.id)) await deleteQuizDependencies(old, body);
    }
    for (const quiz of body.quizzes) {
      if (!quiz || typeof quiz.id !== 'string') continue;
      delete quiz.archivedAt;
      if (typeof quiz.html === 'string' && quiz.html.trim()) {
        await db.set(quizHtmlPath(quiz.id), { html: quiz.html, updatedAt: Date.now() });
        delete quiz.html;
        quiz.hasHtml = true;
      } else if (quiz.mode !== 'html' && !quiz.hasHtml) {
        await db.delete(quizHtmlPath(quiz.id));
        quiz.hasHtml = false;
      }
    }
  }
  await db.set(STATE, body);
  const removed = (previous.classes || []).flatMap((klass) => (klass.students || []).map((student) => studentCredentialPath(klass.id, student.id)))
    .filter((path) => !retainedStudentKeys.has(path));
  await mapBatched(removed, (path) => db.delete(path));
  return reply(res, 200, { ok: true });
}

async function handleAdminPinInitialize(req, res) {
  ensurePersistentAuthStore();
  if (req.method !== 'POST') return loginReply(res, 405, null, 'Metode tidak diizinkan.');
  if (await db.get(adminCredentialPath())) return loginReply(res, 409, null, 'PIN admin sudah diaktifkan. Gunakan PIN admin untuk masuk.');
  const body = await readJson(req);
  const currentCredential = typeof body?.currentCredential === 'string' ? body.currentCredential : '';
  const pin = typeof body?.pin === 'string' ? body.pin : '';
  if (!currentCredential || !pinAuth.isValidPin(pin, 'admin')) return loginReply(res, 400, null, 'Kredensial admin lama dan PIN baru 8 digit wajib diisi.');
  const reservation = await reserveLoginAttempt(req, 'admin-pin-bootstrap');
  if (!reservation) return loginReply(res, 429, null, 'Terlalu banyak percobaan aktivasi. Silakan coba lagi setelah 15 menit.', { 'Retry-After': '900' });
  if (!auth.equals(currentCredential, adminPassword())) return loginReply(res, 401, null, 'Kredensial admin lama tidak sesuai.');
  const authVersion = nextAuthVersion();
  // Validate session signing configuration before persisting the one-time admin credential.
  auth.sign({ role: 'admin', authVersion });
  const record = { role: 'admin', pinHash: await pinAuth.hashPin(pin, 'admin'), authVersion, active: true, createdAt: Date.now(), updatedAt: Date.now() };
  if (!await db.create(adminCredentialPath(), record)) return loginReply(res, 409, null, 'PIN admin sudah diaktifkan. Gunakan PIN admin untuk masuk.');
  await reservation.release();
  return loginReply(res, 200, { role: 'admin', name: 'Admin' }, 'PIN admin berhasil diaktifkan. Silakan masuk menggunakan PIN baru.');
}

async function handleLogin(req, res) {
  ensurePersistentAuthStore();
  if (req.method !== 'POST') return loginReply(res, 405, null, 'Metode tidak diizinkan.');
  const body = await readJson(req);
  const identifier = typeof body?.identifier === 'string' ? body.identifier.trim() : '';
  const credential = typeof body?.credential === 'string' ? body.credential : '';
  if (!identifier || !credential) return loginReply(res, 400, null, 'ID pengguna dan PIN wajib diisi.');
  const reservation = await reserveLoginAttempt(req, identifier);
  if (!reservation) return loginReply(res, 429, null, 'Terlalu banyak percobaan login. Silakan coba lagi setelah 15 menit.', { 'Retry-After': '900' });
  if (auth.equals(identifier.toLowerCase(), adminUsername().toLowerCase())) {
    const admin = await db.get(adminCredentialPath());
    if (admin?.pinHash && await pinAuth.verifyPin(credential, admin.pinHash, 'admin')) {
      await reservation.release();
      const payload = { role: 'admin', name: 'Admin', authVersion: admin.authVersion };
      return loginReply(res, 200, { role: 'admin', name: 'Admin' }, 'Login berhasil.', { 'Set-Cookie': setSession(auth.sign(payload), auth.TTL) });
    }
    return loginReply(res, 401, null, admin ? 'ID atau PIN admin salah.' : 'PIN admin belum diaktifkan. Gunakan proses aktivasi PIN admin satu kali.');
  }
  const data = await state();
  const matches = data.classes.flatMap((klass) => (klass.students || [])
    .filter((item) => item?.id && auth.equals(String(item.id).toLowerCase(), identifier.toLowerCase()))
    .map((student) => ({ klass, student })));
  if (matches.length === 1) {
    const { klass, student } = matches[0];
    const credentialRecord = await db.get(studentCredentialPath(klass.id, student.id));
    if (credentialRecord?.pinHash && credentialRecord.active !== false && await pinAuth.verifyPin(credential, credentialRecord.pinHash, 'student')) {
      await reservation.release();
      const payload = { role: 'student', classId: klass.id, studentId: student.id, name: student.name, number: student.number, authVersion: credentialRecord.authVersion };
      return loginReply(res, 200, { role: 'student', name: student.name, className: klass.name, classId: klass.id, studentId: student.id, number: student.number }, 'Login berhasil.', { 'Set-Cookie': setSession(auth.sign(payload), auth.TTL) });
    }
  }
  const teacherId = identifier.toLowerCase();
  if (/^[a-z0-9._-]{3,40}$/.test(teacherId)) {
    const teacher = await db.get(teacherPath(teacherId));
    if (teacher && teacher.active !== false && teacher.pinHash && await teacherAuth.verifyPin(credential, teacher.pinHash)) {
      await reservation.release();
      const payload = { role: 'teacher', teacherId, name: teacher.name, authVersion: teacher.authVersion };
      return loginReply(res, 200, { role: 'teacher', name: teacher.name, teacherId }, 'Login berhasil.', { 'Set-Cookie': setSession(auth.sign(payload), auth.TTL) });
    }
  }
  return loginReply(res, 401, null, 'ID atau PIN salah.');
}

// Quizzes a student may work on: published, and belonging to their class.
async function handleStudentQuizzes(req, res, me) {
  const data = await state();
  const visible = data.quizzes.filter((q) => q.classId === me.classId && q.published && available(q));
  const quizzes = await mapBatched(visible, async (quiz) => {
    const attempt = await db.get(quizAttemptPath(me.classId, quiz.id, me.studentId));
    const start = attempt ? null : await db.get(quizStartPath(me.classId, quiz.id, me.studentId));
    return {
      id: quiz.id, title: quiz.title, duration: quiz.duration, date: quiz.date,
      submitted: Boolean(attempt), started: Boolean(start?.deadline),
      expired: Boolean(start?.deadline && pastDeadline(start.deadline)),
    };
  });
  return reply(res, 200, {
    student: { name: me.name, number: me.number, className: data.classes.find((c) => c.id === me.classId)?.name || '' },
    quizzes,
  });
}

async function handleGenerateQuizToken(req, res, me, quizId) {
  if (!me || me.role !== 'admin') return reply(res, 403, { error: 'Hanya admin.' });
  if (req.method !== 'POST') return reply(res, 405, { error: 'Method not allowed' });
  const data = await state();
  const quiz = data.quizzes.find((q) => q.id === quizId && q.published && available(q));
  if (!quiz) return reply(res, 404, { error: 'Publikasikan kuis terlebih dahulu.' });
  const body = await readJson(req), requestedIds = Array.isArray(body.studentIds) ? [...new Set(body.studentIds.map(String))] : [String(body.studentId || '')];
  const klass = data.classes.find((c) => c.id === quiz.classId), students = klass?.students || [];
  if (!requestedIds.length || requestedIds.some((id) => !students.some((s) => s.id === id))) return reply(res, 400, { error: 'Daftar siswa tidak valid untuk kelas kuis.' });
  const existingTokens = await db.listAll('quizTokens'), expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000, generated = [];
  for (const studentId of requestedIds) {
    const student = students.find((s) => s.id === studentId);
    // Simpan riwayat token; token lama yang belum dipakai dicabut, bukan dihapus.
    for (const item of existingTokens.filter((t) => t.value.quizId === quiz.id && t.value.studentId === student.id && !t.value.usedAt && !t.value.revokedAt)) {
      await db.set(item.path, { ...item.value, revokedAt: Date.now() });
    }
    const token = crypto.randomBytes(18).toString('base64url');
    const digest = crypto.createHash('sha256').update(token).digest('hex');
    await db.set(quizTokenPath(digest), { digest, encryptedToken: encryptQuizToken(token), classId: quiz.classId, quizId: quiz.id, studentId: student.id, name: student.name, number: student.number, createdAt: Date.now(), expiresAt });
    generated.push({ token, student: { id: student.id, name: student.name, number: student.number }, link: `/join/${token}` });
  }
  return reply(res, 201, { tokens: generated, quiz: { id: quiz.id, title: quiz.title } });
}

async function handleTokenQuiz(req, res, token, quizId) {
  if (req.method !== 'GET' && req.method !== 'POST') return reply(res, 405, { error: 'Method not allowed' });
  const digest = crypto.createHash('sha256').update(token).digest('hex'), grant = await db.get(quizTokenPath(digest));
  if (!grant || grant.revokedAt || grant.expiresAt < Date.now() || (quizId && grant.quizId !== quizId)) return reply(res, 401, { error: 'Token kuis tidak valid atau sudah kedaluwarsa.' });
  quizId = quizId || grant.quizId;
  const data = await state(), quiz = data.quizzes.find((q) => q.id === quizId && q.classId === grant.classId && q.published && available(q));
  if (!quiz) return reply(res, 404, { error: 'Kuis tidak tersedia.' });
  const attemptPath = quizAttemptPath(grant.classId, quiz.id, grant.studentId), existing = await db.get(attemptPath);
  const deadline = await startDeadline(grant.classId, quiz.id, grant.studentId, quiz.duration);
  if (req.method === 'GET') return reply(res, 200, await quizPayload(quiz, existing, deadline, { student: { name: grant.name, number: grant.number } }));
  if (existing) return reply(res, 409, { error: 'Jawaban kuis ini sudah dikirim.' });
  const grantKey = quizTokenPath(digest);
  if (grant.usedAt) return reply(res, 409, { error: 'Token ini sudah digunakan.' });
  if (pastDeadline(deadline)) return reply(res, 410, { error: 'Waktu kuis sudah habis.' });
  return await saveQuizSubmission(res, await readJson(req), quiz, { classId: grant.classId, studentId: grant.studentId, name: grant.name, number: grant.number }, { key: grantKey, value: grant });
}

async function handleResetQuizResults(req, res, me, quizId) {
  if (!me || me.role !== 'admin') return reply(res, 403, { error: 'Hanya admin.' });
  if (req.method !== 'POST') return reply(res, 405, { error: 'Method not allowed' });
  const data = (await db.get(STATE)) || { classes: [], quizzes: [], grades: [] }, quiz = (data.quizzes || []).find((q) => q.id === quizId);
  if (!quiz) return reply(res, 404, { error: 'Kuis tidak ditemukan.' });
  const attemptsPath = `quizAttempts/${quiz.classId}/${quiz.id}`;
  const attempts = await db.listAll(attemptsPath);
  const students = data.classes.find((c) => c.id === quiz.classId)?.students || [];
  const legacy = quiz.attempts && typeof quiz.attempts === 'object' ? Object.keys(quiz.attempts) : [];
  const ids = new Set([...students.map((s) => s.id), ...legacy, ...attempts.map((a) => a.value.studentId || a.value.id || a.path.split('/').at(-1))]);
  for (const studentId of ids) {
    await db.delete(quizAttemptPath(quiz.classId, quiz.id, studentId));
    await db.delete(quizStartPath(quiz.classId, quiz.id, studentId));
  }
  if (!hasDb()) quiz.attempts = {};
  const tokens = await db.listAll('quizTokens'), revoked = tokens.filter((item) => item.value.quizId === quiz.id);
  for (const item of revoked) await db.delete(item.path);
  const prior = (data.grades || []).length;
  data.grades = (data.grades || []).filter((grade) => grade.quizId !== quiz.id);
  const resetCount = attempts.length + prior - data.grades.length;
  await db.set(STATE, data);
  return reply(res, 200, { ok: true, reset: resetCount, revokedTokens: revoked.length });
}

async function handleStartStudentQuiz(req, res, me, quizId) {
  if (req.method !== 'POST') return reply(res, 405, { error: 'Method not allowed' });
  const data = await state();
  const quiz = data.quizzes.find((q) =>
    q.id === quizId && q.classId === me.classId && q.published && available(q)
  );
  if (!quiz) return reply(res, 404, { error: 'Kuis tidak tersedia.' });
  if (await db.get(quizAttemptPath(me.classId, quiz.id, me.studentId))) {
    return reply(res, 409, { error: 'Jawaban kuis ini sudah dikirim.' });
  }
  const start = await getOrCreateStartRecord(quizStartPath(me.classId, quiz.id, me.studentId), quiz.duration);
  if (pastDeadline(start.deadline)) return reply(res, 410, { error: 'Waktu kuis sudah habis.' });
  return reply(res, 200, { started: true, startedAt: start.startedAt, deadline: start.deadline });
}

async function handleStudentQuiz(req, res, me, quizId) {
  const data = await state();
  const quiz = data.quizzes.find((q) =>
    q.id === quizId && q.classId === me.classId && q.published && available(q)
  );
  if (!quiz) return reply(res, 404, { error: 'Kuis tidak tersedia.' });
  const path = quizAttemptPath(me.classId, quiz.id, me.studentId);
  if (req.method === 'GET') {
    const [attempt, start] = await Promise.all([
      db.get(path), db.get(quizStartPath(me.classId, quiz.id, me.studentId)),
    ]);
    if (!attempt && start?.deadline && pastDeadline(start.deadline)) return reply(res, 410, { error: 'Waktu kuis sudah habis.' });
    return reply(res, 200, await quizPayload(quiz, attempt, start?.deadline || null, { started: Boolean(start?.deadline) }));
  }
  if (req.method !== 'POST') return reply(res, 405, { error: 'Method not allowed' });
  if (await db.get(path)) return reply(res, 409, { error: 'Jawaban kuis ini sudah dikirim.' });
  const start = await db.get(quizStartPath(me.classId, quiz.id, me.studentId));
  if (!start?.deadline) return reply(res, 409, { error: 'Timer belum dimulai. Tekan Mulai Kuis terlebih dahulu.' });
  if (pastDeadline(start.deadline)) return reply(res, 410, { error: 'Waktu kuis sudah habis.' });
  return await saveQuizSubmission(res, await readJson(req), quiz, { classId: me.classId, studentId: me.studentId, name: me.name, number: me.number }, null);
}

async function handleQuizGrade(req, res, me, quizId, studentId) {
  if (!me || me.role !== 'admin') return reply(res, 403, { error: 'Hanya admin.' });
  if (req.method !== 'POST') return reply(res, 405, { error: 'Method not allowed' });
  const data = await state(), quiz = data.quizzes.find((q) => q.id === quizId);
  if (!quiz || !quizLib.isStructured(quiz)) return reply(res, 404, { error: 'Kuis terstruktur tidak ditemukan.' });
  const path = quizAttemptPath(quiz.classId, quiz.id, studentId);
  const attempt = await db.get(path);
  if (!attempt || attempt.mode !== 'structured') return reply(res, 404, { error: 'Jawaban siswa tidak ditemukan.' });
  const body = await readJson(req), input = body?.scores && typeof body.scores === 'object' ? body.scores : {};
  const essays = new Map((quiz.questions || []).filter((q) => q.type === 'essay').map((q) => [q.id, q.points]));
  const manualScores = { ...(attempt.manualScores || {}) };
  for (const [qid, raw] of Object.entries(input)) {
    if (!essays.has(qid)) return reply(res, 400, { error: 'Soal bukan uraian.' });
    const points = Number(raw);
    if (!Number.isFinite(points) || points < 0 || points > essays.get(qid)) return reply(res, 400, { error: 'Poin di luar rentang soal.' });
    manualScores[qid] = points;
  }
  const graded = quizLib.grade(quiz, attempt.responses, { manualScores });
  const pending = graded.needsManual.length > 0;
  const updated = { ...attempt, scores: graded.scores, manualScores, autoScore: graded.autoScore, needsManual: graded.needsManual, score: graded.score, scoreSource: pending ? null : 'manual', gradedAt: Date.now() };
  await db.set(path, updated);
  return reply(res, 200, { ok: true, score: updated.score, needsManual: updated.needsManual });
}

// Hasil Ujian/Latihan MINOVA sebagai baris nilai: Ujian = nilai pengumpulan, Latihan = nilai terbaik.
async function assessmentResults(filter = () => true) {
  const [assessments, attempts] = await Promise.all([db.listAll('assessments'), db.listAll('assessmentAttempts')]);
  const wanted = new Map(assessments.map((item) => item.value)
    .filter((item) => ['EXAM', 'PRACTICE'].includes(item.contentType) && filter(item)).map((item) => [item.id, item]));
  return attempts.map((item) => item.value).filter((attempt) => wanted.has(attempt?.assessmentId)).map((attempt) => {
    const assessment = wanted.get(attempt.assessmentId);
    const rounds = assessment.contentType === 'PRACTICE' ? assessmentRuntime.attemptRounds(attempt) : [attempt];
    const best = rounds.reduce((top, round) => (Number(round.score) > Number(top.score) ? round : top));
    return {
      assessmentId: assessment.id, classId: assessment.classId, subject: assessment.subject, contentType: assessment.contentType,
      title: assessment.title || 'Asesmen', studentId: attempt.studentId, score: Number(best.score) || 0,
      submittedAt: best.submittedAt || attempt.submittedAt || 0,
    };
  });
}

async function handleRecap(req, res, me, action) {
  const signersPath = 'settings/reportSigners';
  if (action === 'signers') {
    if (me.role !== 'admin') return reply(res, 403, { error: 'Hanya admin.' });
    if (req.method !== 'PUT') return reply(res, 405, { error: 'Method not allowed' });
    const body = await readJson(req), clean = (value) => String(value || '').trim().slice(0, 80);
    const signers = { staffName: clean(body.staffName), headName: clean(body.headName) };
    await db.set(signersPath, signers);
    return reply(res, 200, { signers });
  }
  if (req.method !== 'GET') return reply(res, 405, { error: 'Method not allowed' });
  if (action === 'results') {
    if (me.role !== 'admin') return reply(res, 403, { error: 'Hanya admin.' });
    return reply(res, 200, { results: await assessmentResults() });
  }
  if (action !== 'attendance' && action !== 'grades') return reply(res, 404, { error: 'Rekap tidak ditemukan.' });
  const query = new URL(req.url, 'http://local').searchParams;
  const classId = String(query.get('classId') || ''), subject = String(query.get('subject') || '');
  if (me.role === 'teacher') {
    const teacher = await db.get(teacherPath(me.teacherId));
    if (!teacher || teacher.active === false || !teacherAuth.canAccess(teacher, { classId, subject })) {
      return reply(res, 403, { error: 'Kelas atau mata pelajaran bukan bagian dari penugasan Anda.' });
    }
  }
  if (!Object.prototype.hasOwnProperty.call(recap.SUBJECTS, subject)) return reply(res, 400, { error: 'Mata pelajaran tidak valid.' });
  const data = await migrateLegacyAttendance(await state());
  const klass = data.classes.find((entry) => entry.id === classId);
  if (!klass) return reply(res, 404, { error: 'Kelas tidak ditemukan.' });
  const today = recap.wibDate(Date.now());
  let report;
  if (action === 'attendance') {
    const month = String(query.get('month') || '');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return reply(res, 400, { error: 'Bulan tidak valid.' });
    const all = (await db.listAll('lessonAttendance')).map((item) => item.value);
    const picked = all.filter((s) => s.classId === classId && (s.subject || '') === subject && String(s.date).startsWith(month));
    const sessions = await mapBatched(picked, async (session) => ({
      ...session, records: (await db.listAll(`lessonAttendance/${session.id}/records`)).map((row) => row.value),
    }));
    report = recap.attendanceReport({ klass, subject, month, sessions, today });
    const untagged = all.filter((s) => s.classId === classId && !s.subject && String(s.date).startsWith(month)).length;
    if (subject && untagged) report.warning = `${untagged} sesi bulan ini belum punya mata pelajaran dan tidak masuk rekap. Lengkapi lewat Absensi Pertemuan → Edit Sesi.`;
  } else {
    const from = String(query.get('from') || ''), to = String(query.get('to') || '');
    if (![from, to].every((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)) || from > to) return reply(res, 400, { error: 'Periode tidak valid.' });
    const results = await assessmentResults((item) => item.classId === classId && item.subject === subject);
    // Nilai manual dan kuis lama tidak punya mata pelajaran: hanya admin, dalam tabel terpisah.
    const quizTitles = new Map((data.quizzes || []).map((quiz) => [quiz.id, quiz.title]));
    const others = me.role !== 'admin' ? [] : (data.grades || []).filter((g) => g.classId === classId).map((g) => ({
      studentId: g.studentId, score: Number(g.score) || 0, date: String(g.date || ''), title: quizTitles.get(g.quizId) || g.note || 'Nilai manual',
    }));
    report = recap.gradeReport({ klass, subject, from, to, results, others, today });
  }
  const signers = me.role === 'admin' ? (await db.get(signersPath)) || { staffName: '', headName: '' } : undefined;
  return reply(res, 200, { report, signers });
}

function isPublishedProgramFile(record, classId, subject, kind) {
  return record?.status === 'published' && record.classId === classId && record.subject === subject &&
    record.config?.program?.kind === kind && isCurrentAssessmentRecord(record);
}

async function programFile(id, classId, subject, kind) {
  if (typeof id !== 'string' || !/^asm_[A-Za-z0-9-]{1,80}$/.test(id)) return null;
  const record = await db.get(assessmentPath(id));
  return isPublishedProgramFile(record, classId, subject, kind) ? record : null;
}

async function handleTkaProgram(req, res, me, url, scope) {
  const send = (status, data, message = '') => reply(res, status, { success: status < 400, data, message });
  if (scope === 'catalog') {
    if (!me) return send(403, null, 'Masuk untuk melihat program TKA.');
    if (req.method !== 'GET') return send(405, null, 'Metode tidak tersedia.');
    return send(200, tkaProgram.catalog());
  }
  if (!me || me.role !== scope) return send(403, null, 'Akun tidak memiliki akses ke program ini.');
  if (!['GET', 'POST'].includes(req.method)) return send(405, null, 'Metode tidak tersedia.');
  const body = req.method === 'POST' ? await readJson(req, true) : null;
  const subject = body?.subject ?? url.searchParams.get('subject') ?? 'MAT';
  if (!['MAT', 'IND'].includes(subject)) return send(400, null, 'Pilih mata pelajaran MAT atau IND.');

  if (scope === 'student') {
    const selection = await db.get(programSelectionPath(me.classId, subject));
    const packageId = selection?.packageId || (subject === 'MAT' ? 'pilot' : null);
    if (!packageId) return req.method === 'GET' ? send(200, { status: 'closed' })
      : send(409, null, 'Guru belum membuka diagnosis untuk kelas Anda.');
    const imported = packageId !== 'pilot';
    const diagnosis = imported ? await programFile(packageId, me.classId, subject, 'DIAGNOSIS') : null;
    if (imported && !diagnosis) return req.method === 'GET' ? send(200, { status: 'closed' })
      : send(409, null, 'Paket diagnosis tidak lagi tersedia.');
    if (req.method === 'POST' && (imported || body?.packageId) && body?.packageId !== packageId) {
      return send(409, null, 'Paket aktif sudah berubah. Muat ulang Program TKA.');
    }
    const classPath = pilotClassPath(me.classId, packageId);
    const key = pilotStudentKey(me.studentId);
    const attemptPath = `${classPath}/attempts/${key}`;
    const assignmentPath = `${classPath}/assignments/${key}`;
    const completionPath = `${classPath}/completions/${key}`;
    const opened = await db.get(classPath);
    if (!opened) return req.method === 'GET' ? send(200, { status: 'closed' })
      : send(409, null, 'Guru belum membuka diagnosis untuk kelas Anda.');
    const attempt = await db.get(attemptPath);
    const loadCard = (assignment) => imported ? programFile(assignment.lessonId, me.classId, subject, 'STRATEGY_CARD') : null;
    if (req.method === 'GET') {
      if (!attempt) return send(200, { status: 'ready', packageId,
        diagnosis: imported ? htmlAssessment.publicAssessment(diagnosis.config) : tkaProgram.diagnose });
      const assignment = await db.get(assignmentPath);
      if (!assignment) return send(200, { status: 'pending' });
      const completion = await db.get(completionPath);
      if (imported) {
        const card = await loadCard(assignment);
        if (!card) return completion ? send(200, { status: 'completed', lesson: { title: assignment.title || 'Kartu Jurus' } })
          : send(200, { status: 'card_unavailable' });
        const { strategy, example, discussion } = card.config.program;
        const lesson = completion ? { title: card.title, discussion }
          : { ...htmlAssessment.publicAssessment(card.config), strategy, example };
        return send(200, { status: completion ? 'completed' : 'assigned', packageId, lesson });
      }
      const lesson = tkaProgram.lesson(assignment.lessonId, Boolean(completion));
      return send(200, { status: completion ? 'completed' : 'assigned', packageId, lesson });
    }

    if (body?.action === 'diagnose') {
      if (attempt) return send(200, { submitted: true });
      const result = imported ? tkaHtmlProgram.diagnose(diagnosis.config, body.answers) : tkaProgram.diagnoseAnswers(body.answers);
      if (!result) return send(400, null, 'Isi satu jawaban yang valid untuk setiap soal diagnosis.');
      await db.create(attemptPath, { ...result, submittedAt: Date.now() });
      return send(200, { submitted: true });
    }
    if (body?.action !== 'check') return send(400, null, 'Aksi program tidak dikenal.');

    const assignment = attempt && await db.get(assignmentPath);
    if (!assignment) return send(409, null, 'Guru belum menetapkan latihan Anda.');
    if (await db.get(completionPath)) return send(200, { passed: true });
    const card = await loadCard(assignment);
    if (imported && !card) return send(409, null, 'Kartu Jurus tidak lagi tersedia. Hubungi guru.');
    const passed = imported ? tkaHtmlProgram.check(card.config, body.answers) : tkaProgram.checkLesson(assignment.lessonId, body.answers);
    if (passed === null) return send(400, null, 'Jawab semua soal cek ulang.');
    if (passed) await db.create(completionPath, { completedAt: Date.now() });
    return send(200, { passed });
  }

  const classId = req.method === 'POST' ? body?.classId : url.searchParams.get('classId');
  if (typeof classId !== 'string' || !classId) return send(400, null, 'Pilih kelas dan mata pelajaran.');
  const teacher = await db.get(teacherPath(me.teacherId));
  if (!teacherAuth.canAccess(teacher, { classId, subject })) return send(403, null, 'Kelas atau mata pelajaran ini di luar penugasan Anda.');
  const klass = (await state()).classes.find((entry) => entry.id === classId);
  if (!klass) return send(404, null, 'Kelas tidak ditemukan.');
  const selectionPath = programSelectionPath(classId, subject);
  const selection = await db.get(selectionPath);
  const packageId = selection?.packageId || (subject === 'MAT' ? 'pilot' : null);
  if (body?.action === 'open') {
    const selected = body.packageId || (subject === 'MAT' ? 'pilot' : null);
    if (!(subject === 'MAT' && selected === 'pilot') && !await programFile(selected, classId, subject, 'DIAGNOSIS')) {
      return send(404, null, 'Terbitkan paket Diagnosis untuk kelas dan mata pelajaran ini terlebih dahulu.');
    }
    await db.create(pilotClassPath(classId, selected), { openedAt: Date.now() });
    await db.set(selectionPath, { packageId: selected });
    return send(200, { opened: true });
  }
  const imported = Boolean(packageId && packageId !== 'pilot');
  const openPath = packageId ? pilotClassPath(classId, packageId) : null;
  const activeDiagnosis = imported ? await programFile(packageId, classId, subject, 'DIAGNOSIS') : null;
  const opened = openPath && (!imported || activeDiagnosis) && await db.get(openPath);
  if (req.method === 'GET') {
    const files = (await db.listAll('assessments')).map(({ value }) => value)
      .filter((record) => record?.classId === classId && record.subject === subject && record.status === 'published' && record.config?.program)
      .sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0) || a.id.localeCompare(b.id));
    const packages = [
      ...(subject === 'MAT' ? [{ id: 'pilot', title: 'Paket contoh · Persentase kehadiran' }] : []),
      ...files.filter((record) => record.config.program.kind === 'DIAGNOSIS').map(({ id, title }) => ({ id, title })),
    ];
    if (!opened) return send(200, { opened: false, packages, rows: [] });
    const lessonOptions = imported ? files.filter((record) => record.config.program.kind === 'STRATEGY_CARD')
      .map(({ id, title, config }) => ({ id, title, code: config.program.id })) : tkaProgram.lessonOptions;
    const byCode = new Map();
    for (const item of lessonOptions) if (item.code && !byCode.has(item.code)) byCode.set(item.code, item.id);
    const [attempts, assignments, completions] = await Promise.all(
      ['attempts', 'assignments', 'completions'].map(async (name) => new Map(
        (await db.entries(`${openPath}/${name}`)).map(({ id, value }) => [id, value])
      ))
    );
    const rows = (klass.students || []).slice().sort((a, b) => a.number - b.number).map((student) => {
      const key = pilotStudentKey(student.id);
      const attempt = attempts.get(key);
      const suggested = attempt?.suggestedLesson;
      const assignment = assignments.get(key);
      return {
        studentId: student.id, name: student.name, number: student.number,
        evidence: attempt?.evidence || [], suggestedLesson: (imported ? byCode.get(suggested) : suggested) || null,
        needsReview: Boolean(attempt?.needsReview), assignedLesson: assignment?.lessonId || null, assignedTitle: assignment?.title || '',
        completed: completions.has(key),
      };
    });
    return send(200, { opened: true, rows, lessonOptions, packages, packageId });
  }

  if (body?.action !== 'assign') return send(400, null, 'Aksi program tidak dikenal.');
  if (!opened) return send(409, null, 'Buka diagnosis kelas terlebih dahulu.');
  if ((imported || body.packageId) && body.packageId !== packageId) return send(409, null, 'Paket aktif sudah berubah. Muat ulang hasil kelas.');
  const card = typeof body.lessonId === 'string' && (imported
    ? await programFile(body.lessonId, classId, subject, 'STRATEGY_CARD') : tkaProgram.lesson(body.lessonId));
  if (!card) {
    return send(400, null, 'Pilih latihan yang tersedia.');
  }
  if (!(klass.students || []).some((student) => student.id === body.studentId)) return send(404, null, 'Murid tidak ditemukan di kelas ini.');
  const key = pilotStudentKey(body.studentId);
  if (!await db.get(`${openPath}/attempts/${key}`)) return send(409, null, 'Murid belum mengumpulkan diagnosis.');
  const assignmentPath = `${openPath}/assignments/${key}`;
  await db.create(assignmentPath, { lessonId: body.lessonId, title: card.title, assignedAt: Date.now() });
  const stored = await db.get(assignmentPath);
  if (stored?.lessonId !== body.lessonId) return send(409, null, 'Latihan lain sudah ditetapkan. Muat ulang hasil kelas.');
  return send(200, { assigned: true });
}

async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.searchParams.has('path') ? '/api/' + url.searchParams.get('path') : url.pathname;
  try {
    if (pathname === '/api/admin/pin/status') {
      ensurePersistentAuthStore();
      if (req.method !== 'GET') return reply(res, 405, { error: 'Method not allowed' });
      const adminCredential = await db.get(adminCredentialPath());
      return reply(res, 200, { initialized: Boolean(adminCredential?.pinHash) });
    }
    if (pathname === '/api/admin/pin/initialize') return await handleAdminPinInitialize(req, res);
    if (pathname === '/api/login') return await handleLogin(req, res);

    if (pathname === '/api/logout') {
      return reply(res, 200, { ok: true }, { 'Set-Cookie': clearSession() });
    }

    const me = await currentSession(req);
    if (pathname === '/api/tka-program/catalog') return await handleTkaProgram(req, res, me, url, 'catalog');
    if (pathname === '/api/student/tka-program') return await handleTkaProgram(req, res, me, url, 'student');
    if (pathname === '/api/teacher/tka-program') return await handleTkaProgram(req, res, me, url, 'teacher');
    if (pathname === '/api/admin/pin') {
      ensurePersistentAuthStore();
      if (!me || me.role !== 'admin') return reply(res, 403, { error: 'Hanya admin.' });
      if (req.method !== 'POST') return reply(res, 405, { error: 'Method not allowed' });
      const body = await readJson(req);
      const currentPin = typeof body?.currentPin === 'string' ? body.currentPin : '';
      const newPin = typeof body?.newPin === 'string' ? body.newPin : '';
      const reservation = await reserveLoginAttempt(req, 'admin-pin-change');
      if (!reservation) return reply(res, 429, { error: 'Terlalu banyak percobaan perubahan PIN. Coba lagi setelah 15 menit.', retryAfter: 900 }, { 'Retry-After': '900' });
      const record = await db.get(adminCredentialPath());
      if (!record?.pinHash || !(await pinAuth.verifyPin(currentPin, record.pinHash, 'admin'))) return reply(res, 401, { error: 'PIN admin saat ini tidak sesuai.' });
      if (!pinAuth.isValidPin(newPin, 'admin')) return reply(res, 400, { error: 'PIN admin baru harus tepat 8 digit angka.' });
      record.pinHash = await pinAuth.hashPin(newPin, 'admin');
      record.authVersion = nextAuthVersion();
      record.updatedAt = Date.now();
      await db.set(adminCredentialPath(), record);
      await reservation.release();
      return reply(res, 200, { ok: true }, { 'Set-Cookie': setSession(auth.sign({ ...me, authVersion: record.authVersion }), auth.TTL) });
    }
    if (pathname === '/api/me') {
      return me ? reply(res, 200, me) : reply(res, 401, { error: 'Belum masuk.' });
    }



    if (pathname === '/api/teachers') {
      if (!me || me.role !== 'admin') return reply(res, 403, { error: 'Hanya admin yang boleh mengelola akun guru.' });
      if (req.method === 'GET') {
        const items = await db.listAll('teachers');
        return reply(res, 200, { teachers: items.map(({ value }) => ({
          id: value.id, username: value.username, name: value.name, active: value.active !== false,
          assignments: value.assignments || [], pinConfigured: Boolean(value.pinHash), createdAt: value.createdAt || null,
        })) });
      }
      if (req.method !== 'POST') return reply(res, 405, { error: 'Method not allowed' });
      const body = await readJson(req), username = String(body.username || '').trim().toLowerCase();
      const name = String(body.name || '').trim().slice(0, 100);
      if (!/^[a-z0-9._-]{3,40}$/.test(username)) return reply(res, 400, { error: 'Username 3–40 karakter: huruf, angka, titik, garis bawah, atau strip.' });
      if (!name) return reply(res, 400, { error: 'Nama guru wajib diisi.' });
      let assignments, pinHash;
      const data = await state();
      if (username === adminUsername().toLowerCase() || data.classes.some((klass) => (klass.students || []).some((student) => String(student.id).toLowerCase() === username))) {
        return reply(res, 409, { error: 'Username bertabrakan dengan akun admin atau ID login siswa.' });
      }
      try {
        assignments = teacherAuth.normalizeAssignments(body.assignments, data.classes);
        pinHash = await teacherAuth.hashPin(typeof body.pin === 'string' ? body.pin : '');
      } catch (error) { return reply(res, 400, { error: error.message }); }
      const teacher = { id: username, username, name, pinHash, authVersion: nextAuthVersion(), assignments, active: true, createdAt: Date.now(), updatedAt: Date.now() };
      if (!await db.create(teacherPath(username), teacher)) return reply(res, 409, { error: 'Username guru sudah digunakan.' });
      return reply(res, 201, { teacher: { id: username, username, name, active: true, assignments } });
    }

    const teacherAdminRoute = pathname.match(/^\/api\/teachers\/([a-z0-9._-]{3,40})$/);
    if (teacherAdminRoute) {
      if (!me || me.role !== 'admin') return reply(res, 403, { error: 'Hanya admin yang boleh mengelola akun guru.' });
      if (req.method !== 'PATCH' && req.method !== 'DELETE') return reply(res, 405, { error: 'Method not allowed' });
      const teacher = await db.get(teacherPath(teacherAdminRoute[1]));
      if (!teacher) return reply(res, 404, { error: 'Akun guru tidak ditemukan.' });
      if (req.method === 'DELETE') {
        await db.delete(teacherPath(teacher.id));
        return reply(res, 200, { deleted: true, id: teacher.id });
      }
      const body = await readJson(req);
      const wasActive = teacher.active !== false;
      if (body.active !== undefined) teacher.active = body.active === true;
      if (body.name !== undefined) {
        const name = String(body.name).trim().slice(0, 100);
        if (!name) return reply(res, 400, { error: 'Nama guru tidak boleh kosong.' });
        teacher.name = name;
      }
      if (body.assignments !== undefined) {
        try { teacher.assignments = teacherAuth.normalizeAssignments(body.assignments, (await state()).classes); }
        catch (error) { return reply(res, 400, { error: error.message }); }
      }
      if (body.pin !== undefined && body.pin !== '') {
        try { teacher.pinHash = await teacherAuth.hashPin(body.pin); delete teacher.passwordHash; teacher.authVersion = nextAuthVersion(); }
        catch (error) { return reply(res, 400, { error: error.message }); }
      }
      if (body.active !== undefined && wasActive !== teacher.active) teacher.authVersion = nextAuthVersion();
      teacher.updatedAt = Date.now();
      await db.set(teacherPath(teacher.id), teacher);
      return reply(res, 200, { teacher: { id: teacher.id, username: teacher.username, name: teacher.name, active: teacher.active !== false, assignments: teacher.assignments || [] } });
    }

    if (pathname === '/api/teacher/classes') {
      if (!me || me.role !== 'teacher') return reply(res, 403, { error: 'Khusus akun guru.' });
      if (req.method !== 'GET') return reply(res, 405, { error: 'Method not allowed' });
      const teacher = await db.get(teacherPath(me.teacherId));
      if (!teacher || teacher.active === false) return reply(res, 401, { error: 'Akun guru tidak aktif.' });
      const data = await state();
      const classes = (teacher.assignments || []).map((assignment) => {
        const klass = data.classes.find((entry) => entry.id === assignment.classId);
        if (!klass) return null;
        return {
          id: klass.id, name: klass.name, subject: assignment.subject,
          subjectName: assignment.subject === 'MAT' ? 'Matematika' : 'Bahasa Indonesia',
          students: (klass.students || []).slice().sort((a, b) => a.number - b.number)
            .map((student) => ({ id: student.id, name: student.name, number: student.number })),
        };
      }).filter(Boolean);
      return reply(res, 200, { classes });
    }

    // Lesson attendance is separate from quiz/live sessions and is limited to teaching meetings.
    if (pathname === '/api/teacher/attendance/sessions') {
      if (!me || !['admin', 'teacher'].includes(me.role)) return reply(res, 403, { error: 'Khusus akun guru atau admin.' });
      const teacher = me.role === 'teacher' ? await db.get(teacherPath(me.teacherId)) : null;
      if (me.role === 'teacher' && (!teacher || teacher.active === false)) return reply(res, 401, { error: 'Akun guru tidak aktif.' });
      const data = await migrateLegacyAttendance(await state());
      if (req.method === 'GET') {
        const items = await db.listAll('lessonAttendance');
        const own = items.map((item) => item.value).filter((record) => me.role === 'admin' || teacherAuth.canAccess(teacher, record));
        const known = own.filter((record) => data.classes.some((entry) => entry.id === record.classId));
        const sessions = await mapBatched(known, async (record) => {
          const klass = data.classes.find((entry) => entry.id === record.classId);
          const roster = (klass?.students || []).slice().sort((a, b) => a.number - b.number);
          const attendanceRows = await db.listAll('lessonAttendance/' + record.id + '/records');
          const attendance = new Map(attendanceRows.map((row) => [row.value.studentId, row.value]));
          return {
            ...record, className: klass?.name || '',
            students: roster.map((student) => ({
              studentId: student.id, name: student.name, number: student.number,
              attendance: attendance.get(student.id) || null,
            })),
          };
        });
        sessions.sort((a, b) => String(b.date).localeCompare(String(a.date)) || (b.createdAt || 0) - (a.createdAt || 0));
        return reply(res, 200, { sessions });
      }
      if (req.method !== 'POST') return reply(res, 405, { error: 'Method not allowed' });
      const body = await readJson(req);
      const classId = String(body.classId || ''), subject = String(body.subject || '').toUpperCase();
      const topic = String(body.topic || '').trim().slice(0, 120), date = String(body.date || '');
      const parsedDate = new Date(date + 'T00:00:00Z');
      if (!topic || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date || !['IND', 'MAT'].includes(subject)) {
        return reply(res, 400, { error: 'Kelas, mata pelajaran, topik, dan tanggal pertemuan wajib valid.' });
      }
      if (me.role === 'teacher' && !teacherAuth.canAccess(teacher, { classId, subject })) return reply(res, 403, { error: 'Kelas atau mata pelajaran bukan bagian dari penugasan Anda.' });
      const klass = data.classes.find((entry) => entry.id === classId);
      if (!klass) return reply(res, 404, { error: 'Kelas tidak ditemukan.' });
      const sessionId = 'att_' + crypto.randomUUID();
      const sessionRecord = {
        id: sessionId, classId, subject, topic, date, checkInOpen: false,
        checkInOpenedAt: null, checkInClosedAt: null,
        createdBy: me.role === 'admin' ? 'admin' : me.teacherId, createdAt: Date.now(),
      };
      const created = await db.create('lessonAttendance/' + sessionId, sessionRecord);
      if (!created) return reply(res, 409, { error: 'Sesi pertemuan gagal dibuat. Silakan ulangi.' });
      const students = await mapBatched(klass.students || [], async (student) => {
        const attendance = body.allPresent === true ? {
          sessionId, studentId: student.id, studentName: student.name, number: student.number, status: 'present', note: '',
          submittedAt: null, verifiedAt: Date.now(), verifiedBy: sessionRecord.createdBy, updatedAt: Date.now(),
        } : null;
        if (attendance) await db.set(`lessonAttendance/${sessionId}/records/${student.id}`, attendance);
        return { studentId: student.id, name: student.name, number: student.number, attendance };
      });
      return reply(res, 201, { session: { ...sessionRecord, className: klass.name, students } });
    }

    const teacherAttendanceSession = pathname.match(/^\/api\/teacher\/attendance\/sessions\/(att_[A-Za-z0-9-]{1,80})(?:\/(open|close|records\/([A-Za-z0-9._-]{1,100})))?$/);
    if (teacherAttendanceSession) {
      if (!me || !['admin', 'teacher'].includes(me.role)) return reply(res, 403, { error: 'Khusus akun guru atau admin.' });
      const teacher = me.role === 'teacher' ? await db.get(teacherPath(me.teacherId)) : null;
      if (me.role === 'teacher' && (!teacher || teacher.active === false)) return reply(res, 401, { error: 'Akun guru tidak aktif.' });
      const record = await db.get('lessonAttendance/' + teacherAttendanceSession[1]);
      if (!record || (me.role === 'teacher' && !teacherAuth.canAccess(teacher, record))) return reply(res, 404, { error: 'Sesi pertemuan tidak ditemukan dalam penugasan Anda.' });
      if (teacherAttendanceSession[2] === 'open' || teacherAttendanceSession[2] === 'close') {
        if (req.method !== 'POST') return reply(res, 405, { error: 'Method not allowed' });
        record.checkInOpen = teacherAttendanceSession[2] === 'open';
        if (record.checkInOpen) record.checkInOpenedAt = Date.now();
        else record.checkInClosedAt = Date.now();
        await db.set('lessonAttendance/' + record.id, record);
        return reply(res, 200, { session: record });
      }
      const studentId = teacherAttendanceSession[3];
      if (!teacherAttendanceSession[2] && (req.method === 'PATCH' || req.method === 'DELETE')) {
        if (me.role !== 'admin') return reply(res, 403, { error: 'Hanya admin yang dapat mengubah atau menghapus sesi.' });
        const path = 'lessonAttendance/' + record.id;
        if (req.method === 'DELETE') {
          const rows = await db.listAll(path + '/records');
          await mapBatched(rows, (row) => db.delete(`${path}/records/${row.value.studentId}`));
          await db.delete(path);
          return reply(res, 200, { ok: true });
        }
        const body = await readJson(req);
        const topic = String(body.topic || '').trim().slice(0, 120), date = String(body.date || ''), subject = String(body.subject || '');
        if (!topic || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !['IND', 'MAT'].includes(subject)) return reply(res, 400, { error: 'Mata pelajaran, topik, dan tanggal wajib valid.' });
        Object.assign(record, { topic, date, subject });
        await db.set(path, record);
        return reply(res, 200, { session: record });
      }
      if (studentId) {
        if (req.method !== 'PATCH') return reply(res, 405, { error: 'Method not allowed' });
        const body = await readJson(req), status = String(body.status || '');
        if (!['present', 'late', 'sick', 'excused', 'absent'].includes(status)) {
          return reply(res, 400, { error: 'Status kehadiran tidak valid.' });
        }
        const data = await state(), klass = data.classes.find((entry) => entry.id === record.classId);
        const student = klass?.students?.find((entry) => entry.id === studentId);
        if (!student) return reply(res, 404, { error: 'Murid tidak ditemukan pada kelas pertemuan.' });
        const path = 'lessonAttendance/' + record.id + '/records/' + studentId;
        const previous = await db.get(path);
        const updated = {
          sessionId: record.id, studentId, studentName: student.name, number: student.number,
          status, note: String(body.note || '').trim().slice(0, 300),
          submittedAt: previous?.submittedAt || null, verifiedAt: Date.now(),
          verifiedBy: me.role === 'admin' ? 'admin' : me.teacherId, updatedAt: Date.now(),
        };
        await db.set(path, updated);
        return reply(res, 200, { attendance: updated });
      }
      if (req.method === 'GET') {
        const data = await state(), klass = data.classes.find((entry) => entry.id === record.classId);
        const roster = (klass?.students || []).slice().sort((a, b) => a.number - b.number);
        const rows = await db.listAll('lessonAttendance/' + record.id + '/records');
        const attendance = new Map(rows.map((row) => [row.value.studentId, row.value]));
        return reply(res, 200, { session: record, className: klass?.name || '', students: roster.map((student) => ({
          studentId: student.id, name: student.name, number: student.number,
          attendance: attendance.get(student.id) || null,
        })) });
      }
      return reply(res, 405, { error: 'Method not allowed' });
    }

    if (pathname === '/api/student/attendance') {
      if (!me || me.role !== 'student') return reply(res, 403, { error: 'Khusus akun murid.' });
      if (req.method !== 'GET') return reply(res, 405, { error: 'Method not allowed' });
      const items = await db.listAll('lessonAttendance');
      const normalizeStudentName = (value) => String(value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('id-ID');
      const studentName = normalizeStudentName(me.name);
      const studentNumber = String(me.number ?? '');
      // Catatan lama mungkin memakai ID roster sebelum identitas murid diperbarui.
      // Fallback nama + nomor absen hanya diterima jika cocok tepat dan unik dalam sesi.
      const sessionsWithOwnership = await mapBatched(items.map((item) => item.value), async (record) => {
        const rows = await db.listAll('lessonAttendance/' + record.id + '/records');
        const attendanceRows = rows.map((row) => row.value);
        let attendance = attendanceRows.find((entry) => entry.studentId === me.studentId) || null;
        if (!attendance && studentName && studentNumber) {
          const matches = attendanceRows.filter((entry) =>
            normalizeStudentName(entry.studentName) === studentName && String(entry.number ?? '') === studentNumber
          );
          if (matches.length === 1) attendance = matches[0];
        }
        if (record.classId !== me.classId && !attendance) return null;
        return {
          id: record.id, topic: record.topic, subject: record.subject, date: record.date,
          checkInOpen: record.checkInOpen === true,
          status: attendance?.status || (record.checkInClosedAt ? 'awaiting_teacher' : record.checkInOpenedAt ? 'not_checked_in' : 'not_open'),
          submittedAt: attendance?.submittedAt || null,
          verifiedAt: attendance?.verifiedAt || null,
          note: attendance?.note || '',
        };
      });
      const sessions = sessionsWithOwnership.filter(Boolean);
      sessions.sort((a, b) => String(b.date).localeCompare(String(a.date)));
      return reply(res, 200, { sessions });
    }

    if (pathname.startsWith('/api/student/attendance/') && pathname.endsWith('/check-in')) {
      // Kehadiran murid bersifat baca-saja; pengelolaan dilakukan guru/admin.
      if (!me || me.role !== 'student') return reply(res, 403, { error: 'Aksi ini hanya tersedia untuk akun guru atau admin.' });
      return reply(res, 403, { error: 'Murid hanya dapat melihat riwayat kehadirannya.' });
    }

    if (pathname.startsWith('/api/recap/')) {
      if (!me || !['admin', 'teacher'].includes(me.role)) return reply(res, 403, { error: 'Khusus akun guru atau admin.' });
      return await handleRecap(req, res, me, pathname.slice('/api/recap/'.length));
    }

    if (pathname === '/api/assessments/import') {
      if (!me || !['admin', 'teacher'].includes(me.role)) return reply(res, 403, { error: 'Hanya admin atau guru mapel.' });
      if (req.method !== 'POST') return reply(res, 405, { error: 'Method not allowed' });
      const body = await readJson(req, true);
      if (typeof body?.html !== 'string' || !body.html.trim()) return reply(res, 400, { error: 'File HTML wajib diisi.' });
      if (body.reviewed !== true) return reply(res, 400, { error: 'Konfirmasi pemeriksaan guru wajib diberikan sebelum impor.' });
      const data = await state();
      const klass = data.classes.find((item) => item.id === body.classId);
      if (!klass) return reply(res, 400, { error: 'Pilih kelas tujuan yang tersedia.' });
      const teacher = me.role === 'teacher' ? await db.get(teacherPath(me.teacherId)) : null;
      if (me.role === 'teacher' && (!teacher || teacher.active === false)) return reply(res, 401, { error: 'Akun guru tidak aktif.' });
      const parsed = withDuration(htmlAssessment.parseHtml(body.html), body.durationMinutes);
      if (parsed.config?.content_type === 'MATERIAL' && body.materialSlides !== undefined) {
        const slides = body.materialSlides;
        if (!Array.isArray(slides) || !slides.length || slides.length > 100 ||
            slides.some((slide) => !slide || typeof slide.title !== 'string' || typeof slide.content !== 'string' || !slide.content.trim() || slide.content.length > 100000)) {
          return reply(res, 400, { error: 'Susunan slide materi tidak valid.' });
        }
        parsed.config.material_slides = slides.map((slide, index) => ({
          id: 'SLIDE-' + (index + 1), title: String(slide.title).slice(0, 160),
          topic: String(slide.topic || '').slice(0, 160), subtopic: String(slide.subtopic || '').slice(0, 160),
          content: slide.content,
        }));
      }
      if (!parsed.config || parsed.errors?.length) {
        return reply(res, 422, { error: 'Struktur asesmen belum layak diimpor.', inspection: parsed });
      }
      if (me.role === 'teacher' && !teacherAuth.canAccess(teacher, { classId: klass.id, subject: parsed.config.subject })) {
        return reply(res, 403, { error: 'Kelas atau mata pelajaran pada file tidak sesuai dengan penugasan guru.' });
      }
      const serializedSize = Buffer.byteLength(JSON.stringify(parsed.config), 'utf8');
      if (serializedSize > 800 * 1024) return reply(res, 413, { error: 'Data hasil parsing terlalu besar untuk satu dokumen asesmen.' });
      const id = 'asm_' + crypto.randomUUID();
      const record = assessmentRecords.createRecord({
        id, classId: klass.id, className: klass.name, parsed, sourceHash: crypto.createHash('sha256').update(body.html).digest('hex'),
        createdAt: Date.now(), createdBy: me.role,
      });
      record.minimumAccessMinutes = parsed.config.content_type === 'MATERIAL' ? Math.max(0, Math.min(240, Math.floor(Number(body.minimumAccessMinutes) || 0))) : 0;
      record.prerequisiteMaterialIds = [];
      await db.set(assessmentPath(id), record);
      if (record.contentType === 'MATERIAL') await syncStudentMaterialIndex(record);
      return reply(res, 201, { assessment: assessmentRecords.adminSummary(record) });
    }

    if (pathname === '/api/assessments') {
      if (!me || !['admin', 'teacher'].includes(me.role)) return reply(res, 403, { error: 'Perlu login admin atau guru.' });
      if (req.method === 'POST') {
        const body = await readJson(req);
        if (body?.reviewed !== true) return reply(res, 400, { error: 'Konfirmasi pemeriksaan soal dan kunci jawaban wajib diberikan.' });
        const config = body?.config;
        if (!['PRACTICE', 'EXAM'].includes(config?.content_type)) {
          return reply(res, 422, { error: 'Builder hanya digunakan untuk asesmen PRACTICE atau EXAM.' });
        }
        const errors = htmlAssessment.validateConfig(config);
        if (errors.length) return reply(res, 422, { error: 'Konfigurasi asesmen belum memenuhi standar MINOVA.', errors });
        const data = await state();
        const klass = (data.classes || []).find((item) => item.id === body.classId);
        if (!klass) return reply(res, 400, { error: 'Pilih kelas tujuan yang tersedia.' });
        const teacher = me.role === 'teacher' ? await db.get(teacherPath(me.teacherId)) : null;
        if (me.role === 'teacher' && (!teacher || teacher.active === false)) return reply(res, 401, { error: 'Akun guru tidak aktif.' });
        if (me.role === 'teacher' && !teacherAuth.canAccess(teacher, { classId: klass.id, subject: config.subject })) {
          return reply(res, 403, { error: 'Kelas atau mata pelajaran bukan bagian dari penugasan Anda.' });
        }
        const serialized = JSON.stringify(config);
        if (Buffer.byteLength(serialized, 'utf8') > 800 * 1024) return reply(res, 413, { error: 'Data asesmen terlalu besar untuk satu dokumen.' });
        const id = 'asm_' + crypto.randomUUID();
        const record = assessmentRecords.createRecord({
          id, classId: klass.id, className: klass.name,
          parsed: { source: 'builder', config },
          sourceHash: crypto.createHash('sha256').update(serialized).digest('hex'),
          createdAt: Date.now(), createdBy: me.role,
        });
        const created = await db.create(assessmentPath(id), record);
        if (!created) return reply(res, 409, { error: 'Asesmen gagal disimpan karena ID bentrok. Silakan ulangi.' });
        return reply(res, 201, { assessment: assessmentRecords.adminSummary(record) });
      }
      if (req.method !== 'GET') return reply(res, 405, { error: 'Method not allowed' });
      const items = await db.listAll('assessments');
      const teacher = me.role === 'teacher' ? await db.get(teacherPath(me.teacherId)) : null;
      if (me.role === 'teacher' && (!teacher || teacher.active === false)) return reply(res, 401, { error: 'Akun guru tidak aktif.' });
      const records = items.map((item) => item.value)
        .filter((record) => me.role === 'admin' || (record.status === 'published' && teacherAuth.canAccess(teacher, record)))
        .filter(Boolean);
      const assessments = await mapBatched(records, async (record) => {
        const access = record.contentType === 'EXAM' ? await db.get(assessmentAccessPath(record.id)) : null;
        return { ...assessmentRecords.adminSummary(record),
          accessTokenConfigured: Boolean(access?.tokenHash),
          accessTokenActive: Boolean(access?.tokenHash && access.active && access.classId === record.classId),
        };
      });
      return reply(res, 200, { assessments });
    }

    const assessmentPublish = pathname.match(/^\/api\/assessments\/(asm_[A-Za-z0-9-]{1,80})\/publish$/);
    if (assessmentPublish) {
      if (!me || !['admin', 'teacher'].includes(me.role)) return reply(res, 403, { error: 'Hanya admin atau guru mapel.' });
      if (req.method !== 'POST') return reply(res, 405, { error: 'Method not allowed' });
      const body = await readJson(req), record = await db.get(assessmentPath(assessmentPublish[1]));
      if (!record || record.status === 'archived') return reply(res, 404, { error: 'Asesmen tidak ditemukan.' });
      if (me.role === 'teacher') {
        const teacher = await db.get(teacherPath(me.teacherId));
        if (!teacherAuth.canAccess(teacher, record)) return reply(res, 403, { error: 'Asesmen ini bukan bagian dari penugasan Anda.' });
      }
      if (body.published === false) {
        record.status = 'draft';
        record.updatedAt = Date.now();
        await db.set(assessmentPath(record.id), record);
        if (record.contentType === 'MATERIAL') await syncStudentMaterialIndex(record);
        return reply(res, 200, { assessment: assessmentRecords.adminSummary(record) });
      }
      if (record.reviewStatus !== 'teacher_confirmed' || !record.config) return reply(res, 409, { error: 'Asesmen belum dikonfirmasi untuk diterbitkan.' });
      const errors = htmlAssessment.validateConfig(record.config);
      if (errors.length) return reply(res, 422, { error: 'Asesmen belum valid.', errors });
      record.status = 'published';
      record.publishedAt = Date.now();
      record.publishedBy = me.role;
      record.updatedAt = Date.now();
      await db.set(assessmentPath(record.id), record);
      if (record.contentType === 'MATERIAL') await syncStudentMaterialIndex(record);
      return reply(res, 200, { assessment: assessmentRecords.adminSummary(record) });
    }



    const assessmentAccessToken = pathname.match(/^\/api\/assessments\/(asm_[A-Za-z0-9-]{1,80})\/access-token$/);
    if (assessmentAccessToken) {
      if (!me || !['admin', 'teacher'].includes(me.role)) return reply(res, 403, { error: 'Hanya admin atau guru mapel.' });
      const record = await db.get(assessmentPath(assessmentAccessToken[1]));
      if (!record || record.status === 'archived' || record.contentType !== 'EXAM') return reply(res, 404, { error: 'Penugasan Try Out tidak ditemukan.' });
      if (me.role === 'teacher') {
        const teacher = await db.get(teacherPath(me.teacherId));
        if (!teacher || teacher.active === false) return reply(res, 401, { error: 'Akun guru tidak aktif.' });
        if (record.status !== 'published' || !teacherAuth.canAccess(teacher, record)) return reply(res, 404, { error: 'Try Out bukan bagian dari penugasan Anda.' });
      }
      const path = assessmentAccessPath(record.id);
      if (req.method === 'GET') {
        const access = await db.get(path);
        return reply(res, 200, { accessToken: assessmentAccessSummary(access) });
      }
      if (req.method !== 'POST') return reply(res, 405, { error: 'Method not allowed' });
      const body = await readJson(req);
      const existing = await db.get(path);
      if (body?.active === false) {
        if (!existing?.tokenHash) return reply(res, 404, { error: 'Token Try Out belum dibuat.' });
        const disabled = { ...existing, active: false, disabledAt: Date.now(), updatedAt: Date.now(), updatedBy: me.role === 'teacher' ? me.teacherId : 'admin' };
        await db.set(path, disabled);
        return reply(res, 200, { accessToken: assessmentAccessSummary(disabled) });
      }
      let token = '', tokenHash = '';
      const generationAttempts = body?.generate === true ? 5 : 1;
      for (let attempt = 0; attempt < generationAttempts; attempt += 1) {
        token = body?.generate === true ? generateAssessmentToken() : normalizeAssessmentToken(body?.token);
        if (!/^[A-Z]{6}$/.test(token)) return reply(res, 400, { error: 'Token harus tepat 6 huruf kapital A–Z.' });
        tokenHash = assessmentTokenDigest(token);
        const otherActive = (await db.listAll('assessmentAccess')).some((item) =>
          item.value?.assessmentId !== record.id && item.value?.active === true && item.value?.tokenHash === tokenHash
        );
        if (!otherActive) break;
        if (attempt === generationAttempts - 1) return reply(res, 409, { error: 'Token sudah digunakan oleh penugasan Try Out lain. Gunakan token berbeda.' });
      }
      const now = Date.now();
      const history = Array.isArray(existing?.history) ? [...existing.history] : [];
      if (existing?.tokenHash) {
        history.push({
          tokenHash: existing.tokenHash,
          encryptedToken: existing.encryptedToken || null,
          createdAt: existing.createdAt || null,
          replacedAt: now,
        });
      }
      const access = {
        assessmentId: record.id, classId: record.classId, tokenHash,
        encryptedToken: encryptAssessmentAccessToken(token), history, active: true,
        createdAt: now, createdBy: me.role === 'teacher' ? me.teacherId : 'admin',
        updatedAt: now, updatedBy: me.role === 'teacher' ? me.teacherId : 'admin',
      };
      await db.set(path, access);
      return reply(res, existing?.tokenHash ? 200 : 201, { accessToken: assessmentAccessSummary(access), token });
    }

    if (pathname === '/api/student/materials') {
      if (!me || me.role !== 'student') return reply(res, 403, { error: 'Hanya murid.' });
      if (req.method !== 'GET') return reply(res, 405, { error: 'Method not allowed' });
      const materials = await listStudentMaterials(me.classId);
      return reply(res, 200, { materials });
    }

    const studentMaterialProgress = pathname.match(/^\/api\/student\/material\/(asm_[A-Za-z0-9-]{1,80})\/(start|heartbeat|progress)$/);
    if (studentMaterialProgress) {
      if (!me || me.role !== 'student') return reply(res, 403, { error: 'Hanya murid.' });
      const record = await db.get(assessmentPath(studentMaterialProgress[1]));
      if (!isCurrentAssessmentRecord(record) || record.contentType !== 'MATERIAL' || record.status !== 'published' || record.classId !== me.classId) return reply(res, 404, { error: 'Materi tidak tersedia.' });
      const path = materialProgressPath(me.studentId, record.id);
      const current = await db.get(path) || { studentId: me.studentId, materialId: record.id, accumulatedSeconds: 0, completedAt: null, lastHeartbeatAt: null };
      const requiredSeconds = requiredMaterialSeconds(record);
      if (studentMaterialProgress[2] === 'progress') {
        if (req.method !== 'GET') return reply(res, 405, { error: 'Method not allowed' });
        return reply(res, 200, { accumulatedSeconds: current.accumulatedSeconds || 0, requiredSeconds, completed: requiredSeconds === 0 || (current.accumulatedSeconds || 0) >= requiredSeconds });
      }
      if (req.method !== 'POST') return reply(res, 405, { error: 'Method not allowed' });
      const now = Date.now();
      if (studentMaterialProgress[2] === 'start') {
        const updated = { ...current, lastHeartbeatAt: now, startedAt: current.startedAt || now, updatedAt: now };
        await db.set(path, updated);
        return reply(res, 200, { accumulatedSeconds: updated.accumulatedSeconds || 0, requiredSeconds, completed: requiredSeconds === 0 || (updated.accumulatedSeconds || 0) >= requiredSeconds });
      }
      const previous = Number(current.lastHeartbeatAt) || 0;
      const gapSeconds = previous ? Math.floor((now - previous) / 1000) : 0;
      const increment = gapSeconds >= 5 && gapSeconds <= 25 ? Math.min(20, gapSeconds) : 0;
      const accumulatedSeconds = Math.min(requiredSeconds, (Number(current.accumulatedSeconds) || 0) + increment);
      const completed = requiredSeconds === 0 || accumulatedSeconds >= requiredSeconds;
      const updated = { ...current, accumulatedSeconds, lastHeartbeatAt: now, completedAt: completed ? (current.completedAt || now) : null, updatedAt: now };
      await db.set(path, updated);
      return reply(res, 200, { accumulatedSeconds, requiredSeconds, completed, incrementSeconds: increment });
    }
    const material = pathname.match(/^\/api\/materials\/(asm_[A-Za-z0-9-]{1,80})$/);
    if (material) {
      if (!me || !['admin', 'teacher', 'student'].includes(me.role)) return reply(res, 403, { error: 'Perlu login.' });
      if (req.method !== 'GET') return reply(res, 405, { error: 'Method not allowed' });
      const record = await db.get(assessmentPath(material[1]));
      let allowed = isCurrentAssessmentRecord(record) && record.contentType === 'MATERIAL';
      if (allowed && me.role === 'student') allowed = record.status === 'published' && record.classId === me.classId;
      if (allowed && me.role === 'teacher') {
        const teacher = await db.get(teacherPath(me.teacherId));
        allowed = Boolean(teacher) && teacher.active !== false && record.status !== 'archived' && teacherAuth.canAccess(teacher, record);
      }
      if (!allowed) return reply(res, 404, { error: 'Materi tidak tersedia.' });
      // Konten slide tetap ditampilkan dalam iframe tanpa izin menjalankan skrip.
      const visual = record.config.schema_version === '1.2';
      const slides = Array.isArray(record.config.material_slides) && record.config.material_slides.length
        ? record.config.material_slides.map(({ id, title, topic, subtopic, content }) => ({
          id, title, topic, subtopic, content: htmlAssessment.materialSlideContent({ content }, visual),
        }))
        : record.config.stimuli.map((stimulus, index) => ({
          id: 'SLIDE-' + (index + 1), title: 'Materi ' + (index + 1), topic: 'Materi', subtopic: '',
          content: htmlAssessment.materialSlideContent(stimulus, visual),
        }));
      return reply(res, 200, { id: record.id, title: record.title, subject: record.subject, slides });
    }

    if (pathname === '/api/student/assessments') {
      if (!me || me.role !== 'student') return reply(res, 403, { error: 'Hanya murid.' });
      if (req.method !== 'GET') return reply(res, 405, { error: 'Method not allowed' });
      const items = await db.listAll('assessments');
      const visible = items.map((item) => item.value).filter((record) =>
        isRegularAssessment(record) && record.status === 'published' && record.classId === me.classId &&
        ['PRACTICE', 'EXAM'].includes(record.contentType)
      );
      const assessments = await mapBatched(visible, async (record) => {
        const prerequisiteIds = Array.isArray(record.prerequisiteMaterialIds) ? record.prerequisiteMaterialIds : [];
        const prerequisiteStatus = await mapBatched(prerequisiteIds, async (materialId) => {
          const material = await db.get(assessmentPath(materialId));
          const progress = await db.get(materialProgressPath(me.studentId, materialId));
          const requiredSeconds = requiredMaterialSeconds(material);
          return { id: materialId, title: material?.title || 'Materi', completed: requiredSeconds === 0 || Number(progress?.accumulatedSeconds || 0) >= requiredSeconds };
        });
        const missingPrerequisites = prerequisiteStatus.filter((item) => !item.completed);
        const attempt = await db.get(assessmentAttemptPath(record.id, me.studentId));
        const practice = record.contentType === 'PRACTICE';
        const start = attempt && !practice ? null : await db.get(assessmentStartPath(record.id, me.studentId));
        const access = record.contentType === 'EXAM' ? await db.get(assessmentAccessPath(record.id)) : null;
        const rounds = assessmentRuntime.attemptRounds(attempt);
        const late = Boolean(!practice && start?.deadline && Date.now() > endsAt(start) + 30000);
        // Latihan tidak punya batas waktu (deadline hanya penanda percobaan).
        const open = practice ? isOpenRound(start, rounds.length) : !attempt && Boolean(start?.deadline);
        return {
          id: record.id, title: record.title, subject: record.subject, grade: record.grade,
          contentType: record.contentType, questionCount: record.questionCount,
          durationMinutes: record.config.duration_minutes, submitted: Boolean(attempt) && !(practice && open),
          started: open,
          expired: !practice && late,
          history: rounds.map((item) => item.score),
          accessTokenActive: Boolean(access?.tokenHash && access.active && access.classId === record.classId),
          prerequisiteMaterialIds: prerequisiteIds, missingPrerequisites, locked: missingPrerequisites.length > 0,
          result: rounds.at(-1) || null,
        };
      });
      return reply(res, 200, { assessments });
    }

    const studentAssessmentStart = pathname.match(/^\/api\/student\/assessment\/(asm_[A-Za-z0-9-]{1,80})\/start$/);
    if (studentAssessmentStart) {
      if (!me || me.role !== 'student') return reply(res, 403, { error: 'Hanya murid.' });
      if (req.method !== 'POST') return reply(res, 405, { error: 'Method not allowed' });
      const record = await db.get(assessmentPath(studentAssessmentStart[1]));
      if (!isRegularAssessment(record) || record.status !== 'published' || record.classId !== me.classId ||
          !['PRACTICE', 'EXAM'].includes(record.contentType)) return reply(res, 404, { error: 'Asesmen tidak tersedia.' });
      const prerequisiteIds = Array.isArray(record.prerequisiteMaterialIds) ? record.prerequisiteMaterialIds : [];
      for (const materialId of prerequisiteIds) {
        const prerequisite = await db.get(assessmentPath(materialId));
        const progress = await db.get(materialProgressPath(me.studentId, materialId));
        const requiredSeconds = requiredMaterialSeconds(prerequisite);
        if (!isCurrentAssessmentRecord(prerequisite) || prerequisite.contentType !== 'MATERIAL' || prerequisite.classId !== me.classId || prerequisite.status !== 'published' || Number(progress?.accumulatedSeconds || 0) < requiredSeconds) return reply(res, 403, { error: 'Selesaikan seluruh materi prasyarat sebelum membuka asesmen.', missingPrerequisiteId: materialId });
      }
      const practice = record.contentType === 'PRACTICE';
      const done = assessmentRuntime.attemptRounds(await db.get(assessmentAttemptPath(record.id, me.studentId))).length;
      if (done && !practice) {
        return reply(res, 409, { error: 'Jawaban asesmen ini sudah dikirim.' });
      }
      const startPath = assessmentStartPath(record.id, me.studentId);
      let currentStart = await db.get(startPath);
      // Attempts that were already started before shared Try Out tokens existed remain resumable.
      if (record.contentType === 'EXAM' && currentStart?.deadline && !currentStart.accessGranted) {
        currentStart = { ...currentStart, accessGranted: true, accessGrantedAt: currentStart.startedAt || Date.now(), accessGrantSource: 'pre-token-attempt' };
        await db.set(startPath, currentStart);
      }
      const extra = {};
      if (record.contentType === 'EXAM' && !currentStart?.accessGranted) {
        const reservation = await reserveLoginAttempt(req, `tryout:${record.id}:${me.studentId}`);
        if (!reservation) return reply(res, 429, { error: 'Terlalu banyak percobaan token. Coba lagi setelah 15 menit.' }, { 'Retry-After': '900' });
        const body = await readJson(req);
        const token = normalizeAssessmentToken(body?.token);
        if (!/^[A-Z]{6}$/.test(token)) return reply(res, 400, { error: 'Masukkan token Try Out 6 huruf kapital.' });
        const access = await db.get(assessmentAccessPath(record.id));
        const valid = Boolean(access?.active && access.classId === me.classId && access.assessmentId === record.id &&
          auth.equals(access.tokenHash || '', assessmentTokenDigest(token)));
        if (!valid) return reply(res, 401, { error: 'Token Try Out tidak sesuai atau sudah dinonaktifkan.' });
        await reservation.release();
        extra.accessGranted = true;
        extra.accessGrantedAt = Date.now();
      }
      let start = practice && currentStart?.deadline && !isOpenRound(currentStart, done)
        ? null : await getOrCreateStartRecord(startPath, record.config.duration_minutes, done ? { round: done + 1 } : extra);
      if (!start) {
        const now = Date.now();
        start = { startedAt: now, deadline: now + record.config.duration_minutes * 60000, round: done + 1 };
        await db.set(startPath, start);
      }
      if (!practice && Date.now() > endsAt(start) + 30000) return reply(res, 410, { error: 'Waktu asesmen ini telah berakhir.' });
      return reply(res, 200, { started: true, startedAt: start.startedAt, deadline: start.deadline, pausedMs: start.pausedMs || 0 });
    }

    // Catatan anti-cheat: berapa kali murid meninggalkan halaman Ujian.
    const studentLeave = pathname.match(/^\/api\/student\/assessment\/(asm_[A-Za-z0-9-]{1,80})\/leave$/);
    if (studentLeave) {
      if (!me || me.role !== 'student') return reply(res, 403, { error: 'Hanya murid.' });
      if (req.method !== 'POST') return reply(res, 405, { error: 'Method not allowed' });
      const record = await db.get(assessmentPath(studentLeave[1]));
      if (!record || record.status !== 'published' || record.classId !== me.classId || record.contentType !== 'EXAM') {
        return reply(res, 404, { error: 'Asesmen tidak tersedia.' });
      }
      const startPath = assessmentStartPath(record.id, me.studentId);
      const [start, attempt] = await Promise.all([db.get(startPath), db.get(assessmentAttemptPath(record.id, me.studentId))]);
      if (attempt || !start?.deadline) return reply(res, 200, { recorded: false });
      // Murid mengirim total (bisa menyusul setelah offline); tidak boleh turun atau melonjak tak wajar.
      const body = await readJson(req);
      // shortcut: baca-tulis tidak atomik; cukup untuk satu murid pada satu perangkat.
      const path = assessmentLeavePath(record.id, me.studentId);
      const stored = (await db.get(path))?.count || 0;
      const total = Number(body?.count);
      const count = Number.isInteger(total) ? Math.max(stored, Math.min(total, stored + 5)) : stored + 1;
      const pausedMs = Math.max(start.pausedMs || 0, count >= 2 ? FIRST_PENALTY_MS : 0);
      if (Date.now() > start.deadline + pausedMs + 30000) return reply(res, 200, { recorded: false });
      await db.set(path, { count, lastAt: Date.now() });
      if (pausedMs !== (start.pausedMs || 0)) await db.set(startPath, { ...start, pausedMs });
      return reply(res, 200, { recorded: true, count, pausedMs });
    }

    const studentReview = pathname.match(/^\/api\/student\/assessment\/(asm_[A-Za-z0-9-]{1,80})\/review$/);
    if (studentReview) {
      if (!me || me.role !== 'student') return reply(res, 403, { error: 'Hanya murid.' });
      if (req.method !== 'GET') return reply(res, 405, { error: 'Method not allowed' });
      const record = await db.get(assessmentPath(studentReview[1]));
      // Kunci hanya untuk Latihan; kunci Ujian tidak pernah dikirim ke murid.
      if (!isRegularAssessment(record) || record.status !== 'published' || record.classId !== me.classId ||
          record.contentType !== 'PRACTICE') return reply(res, 404, { error: 'Kunci tidak tersedia.' });
      const rounds = assessmentRuntime.attemptRounds(await db.get(assessmentAttemptPath(record.id, me.studentId)));
      const start = await db.get(assessmentStartPath(record.id, me.studentId));
      if (!rounds.length || (isOpenRound(start, rounds.length) && Date.now() <= start.deadline + 30000)) {
        return reply(res, 403, { error: 'Kumpulkan jawaban dulu untuk melihat kunci.' });
      }
      return reply(res, 200, { assessment: assessmentRecords.practiceReview(record) });
    }

    const studentAssessment = pathname.match(/^\/api\/student\/assessment\/(asm_[A-Za-z0-9-]{1,80})$/);
    if (studentAssessment) {
      if (!me || me.role !== 'student') return reply(res, 403, { error: 'Hanya murid.' });
      const record = await db.get(assessmentPath(studentAssessment[1]));
      if (!isRegularAssessment(record) || record.status !== 'published' || record.classId !== me.classId ||
          !['PRACTICE', 'EXAM'].includes(record.contentType)) return reply(res, 404, { error: 'Asesmen tidak tersedia.' });
      for (const materialId of (Array.isArray(record.prerequisiteMaterialIds) ? record.prerequisiteMaterialIds : [])) {
        const prerequisite = await db.get(assessmentPath(materialId));
        const progress = await db.get(materialProgressPath(me.studentId, materialId));
        const requiredSeconds = requiredMaterialSeconds(prerequisite);
        if (!isCurrentAssessmentRecord(prerequisite) || prerequisite.contentType !== 'MATERIAL' || prerequisite.classId !== me.classId || prerequisite.status !== 'published' || Number(progress?.accumulatedSeconds || 0) < requiredSeconds) return reply(res, 403, { error: 'Selesaikan seluruh materi prasyarat sebelum membuka soal.', missingPrerequisiteId: materialId });
      }
      const attemptPath = assessmentAttemptPath(record.id, me.studentId);
      const existing = await db.get(attemptPath);
      let start = await db.get(assessmentStartPath(record.id, me.studentId));
      if (record.contentType === 'EXAM' && !existing && start?.deadline && !start.accessGranted) {
        start = { ...start, accessGranted: true, accessGrantedAt: start.startedAt || Date.now(), accessGrantSource: 'pre-token-attempt' };
        await db.set(assessmentStartPath(record.id, me.studentId), start);
      }
      if (record.contentType === 'EXAM' && !existing && !start?.accessGranted) {
        return reply(res, 403, { error: 'Masukkan token Try Out sebelum membuka soal.' });
      }
      const practice = record.contentType === 'PRACTICE';
      const done = assessmentRuntime.attemptRounds(existing).length;
      const retrying = practice && done > 0 && isOpenRound(start, done);
      if (req.method === 'GET') {
        if (!practice && !existing && start?.deadline && Date.now() > endsAt(start) + 30000) return reply(res, 410, { error: 'Waktu asesmen ini telah berakhir.' });
        const projection = assessmentRecords.studentProjection(record);
        if (record.contentType === 'EXAM') projection.assessment = assessmentRuntime.shuffleForStudent(projection.assessment, assessmentStudentKey(record.id, me.studentId));
        return reply(res, 200, { assessment: projection.assessment, submitted: Boolean(existing) && !retrying, result: assessmentRuntime.attemptRounds(existing).at(-1) || null, started: Boolean(start?.deadline), deadline: start?.deadline || null, pausedMs: start?.pausedMs || 0 });
      }
      if (req.method !== 'POST') return reply(res, 405, { error: 'Method not allowed' });
      let submitStart = await db.get(assessmentStartPath(record.id, me.studentId));
      if (record.contentType === 'EXAM' && submitStart?.deadline && !submitStart.accessGranted) {
        submitStart = { ...submitStart, accessGranted: true, accessGrantedAt: submitStart.startedAt || Date.now(), accessGrantSource: 'pre-token-attempt' };
        await db.set(assessmentStartPath(record.id, me.studentId), submitStart);
      }
      if (record.contentType === 'EXAM' && !submitStart?.accessGranted) return reply(res, 403, { error: 'Token Try Out belum divalidasi.' });
      if (!submitStart?.deadline) return reply(res, 409, { error: 'Waktu pengerjaan belum dimulai. Buka kembali asesmen terlebih dahulu.' });
      const body = await readJson(req);
      const responses = body?.responses;
      const submissionId = typeof body?.submissionId === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(body.submissionId) ? body.submissionId : '';
      if (!responses || typeof responses !== 'object' || Array.isArray(responses) ||
          JSON.stringify(responses).length > 50000) return reply(res, 400, { error: 'Format jawaban tidak valid.' });
      if (existing && submissionId && (existing.submissionId === submissionId || existing.lastSubmissionId === submissionId)) {
        const latest = assessmentRuntime.attemptRounds(existing).at(-1);
        return reply(res, 200, { ok: true, result: latest || assessmentRuntime.studentAttempt(existing), duplicate: true, lateRecovery: Boolean(existing.lateRecovery) });
      }
      if (existing && !retrying) return reply(res, 409, { error: 'Jawaban asesmen ini sudah dikirim.' });
      const lateRecovery = !practice && Date.now() > endsAt(submitStart) + 30000;
      if (lateRecovery && (body?.offlineRecovery !== true || Date.now() > endsAt(submitStart) + 24 * 60 * 60 * 1000)) {
        return reply(res, 410, { error: 'Waktu pengerjaan asesmen telah berakhir; batas pemulihan offline 24 jam telah lewat.' });
      }
      const availableMs = (practice ? Date.now() : Math.min(Date.now(), endsAt(submitStart))) - submitStart.startedAt;
      const itemTimes = assessmentRuntime.normalizeItemTimes(record.config, body.time_spent_ms, availableMs);
      const graded = assessmentRuntime.gradeAssessment(record.config, responses, itemTimes);
      // Dilaporkan perangkat murid; dibatasi agar tidak melebihi waktu sejak percobaan dimulai.
      const durationSeconds = practice ? Math.max(0, Math.min(Math.round(Number(body?.durationSeconds) || 0), Math.ceil((Date.now() - submitStart.startedAt) / 1000))) || null : null;
      const attempt = {
        assessmentId: record.id, classId: me.classId, studentId: me.studentId,
        studentName: me.name, responses: graded.results, earned: graded.earned,
        maximum: graded.maximum, score: graded.score, submittedAt: Date.now(), submissionId: submissionId || null, lateRecovery, durationSeconds,
      };
      if (existing) {
        // Percobaan pertama tetap utuh (dipakai rekap dan analisis); ulangan ditambahkan ke riwayat.
        const entry = { earned: attempt.earned, maximum: attempt.maximum, score: attempt.score, submittedAt: attempt.submittedAt, durationSeconds,
          ...(Object.keys(itemTimes).length ? { time_spent_ms: itemTimes } : {}) };
        await db.set(attemptPath, { ...existing, history: [...(existing.history || []), entry], lastSubmissionId: submissionId || null, lateRecovery });
      } else {
        const created = await db.create(attemptPath, attempt);
        if (!created) return reply(res, 409, { error: 'Jawaban asesmen ini sudah dikirim.' });
      }
      return reply(res, existing ? 200 : 201, { ok: true, result: assessmentRuntime.studentAttempt(attempt), lateRecovery });
    }


    const assessmentResults = pathname.match(/^\/api\/assessments\/(asm_[A-Za-z0-9-]{1,80})\/results$/);
    if (assessmentResults) {
      if (!me || !['admin', 'teacher'].includes(me.role)) return reply(res, 403, { error: 'Hanya admin atau guru mapel.' });
      if (req.method !== 'GET') return reply(res, 405, { error: 'Method not allowed' });
      const record = await db.get(assessmentPath(assessmentResults[1]));
      if (!record || (record.status === 'archived' && me.role !== 'admin')) return reply(res, 404, { error: 'Asesmen tidak ditemukan.' });
      if (me.role === 'teacher') {
        const teacher = await db.get(teacherPath(me.teacherId));
        if (!teacherAuth.canAccess(teacher, record)) return reply(res, 403, { error: 'Asesmen ini bukan bagian dari penugasan Anda.' });
        if (record.status !== 'published') return reply(res, 404, { error: 'Asesmen tidak tersedia.' });
      }
      const data = await state();
      const klass = (data.classes || []).find((item) => item.id === record.classId);
      if (!klass) return reply(res, 409, { error: 'Kelas asesmen tidak ditemukan pada data madrasah.' });
      const participants = await mapBatched(klass.students || [], async (student) => {
        const attempt = await db.get(assessmentAttemptPath(record.id, student.id));
        const start = attempt ? null : await db.get(assessmentStartPath(record.id, student.id));
        const leave = record.contentType === 'EXAM' ? await db.get(assessmentLeavePath(record.id, student.id)) : null;
        return {
          studentId: student.id, name: student.name, number: student.number,
          startedAt: start?.startedAt || null, attempt, leaveCount: leave?.count || 0,
        };
      });
      return reply(res, 200, {
        assessment: assessmentRecords.adminSummary(record),
        analysis: assessmentRuntime.analyzeAssessment(record.config, participants),
      });
    }

    const assessmentDetail = pathname.match(/^\/api\/assessments\/(asm_[A-Za-z0-9-]{1,80})$/);
    if (assessmentDetail) {
      if (!me || !['admin', 'teacher'].includes(me.role)) return reply(res, 403, { error: 'Perlu login admin atau guru.' });
      if (req.method === 'PATCH') {
        if (me.role !== 'admin') return reply(res, 403, { error: 'Hanya admin yang boleh mengubah asesmen.' });
        return await editAssessment(res, assessmentDetail[1], await readJson(req));
      }
      if (req.method === 'DELETE') {
        if (me.role !== 'admin') return reply(res, 403, { error: 'Hanya admin yang boleh menghapus asesmen.' });
        return await deleteAssessment(res, assessmentDetail[1], await readJson(req));
      }
      if (req.method !== 'GET') return reply(res, 405, { error: 'Method not allowed' });
      const record = await db.get(assessmentPath(assessmentDetail[1]));
      if (!record || (record.status === 'archived' && me.role !== 'admin')) return reply(res, 404, { error: 'Asesmen tidak ditemukan.' });
      if (me.role === 'teacher') {
        const teacher = await db.get(teacherPath(me.teacherId));
        if (!teacherAuth.canAccess(teacher, record)) return reply(res, 403, { error: 'Asesmen ini bukan bagian dari penugasan Anda.' });
        if (record.status !== 'published') return reply(res, 404, { error: 'Asesmen tidak tersedia.' });
      }
      return reply(res, 200, { assessment: { ...assessmentRecords.adminSummary(record), config: record.config } });
    }

    if (pathname === '/api/assessment/inspect') {
      if (!me || me.role !== 'admin') return reply(res, 403, { error: 'Hanya admin yang boleh memeriksa file asesmen.' });
      if (req.method !== 'POST') return reply(res, 405, { error: 'Method not allowed' });
      const body = await readJson(req, true);
      if (typeof body?.html !== 'string') return reply(res, 400, { error: 'Konten HTML wajib dikirim.' });
      const result = withDuration(htmlAssessment.parseHtml(body.html), body.durationMinutes);
      // This endpoint is admin-only and inspection-only. It does not save or publish uploads.
      return reply(res, 200, { inspection: result });
    }

    if (pathname === '/api/data') {
      if (!me) return reply(res, 401, { error: 'Perlu login.' });
      if (me.role !== 'admin') return reply(res, 403, { error: 'Hanya admin.' });
      return await handleState(req, res);
    }

    if (pathname === '/api/classes') {
      // Public enough for the login screen: names and subjects only, never PINs.
      const data = await state();
      return reply(res, 200, {
        classes: data.classes.map((c) => ({ id: c.id, name: c.name, subject: c.subject, students: (c.students || []).length })),
      });
    }

    if (pathname === '/api/student/quizzes') {
      if (!me || me.role !== 'student') return reply(res, 403, { error: 'Hanya murid.' });
      return await handleStudentQuizzes(req, res, me);
    }

    const studentQuizStart = pathname.match(/^\/api\/student\/quiz\/([\w-]{1,80})\/start$/);
    if (studentQuizStart) {
      if (!me || me.role !== 'student') return reply(res, 403, { error: 'Hanya murid.' });
      return await handleStartStudentQuiz(req, res, me, studentQuizStart[1]);
    }

    const studentQuiz = pathname.match(/^\/api\/student\/quiz\/([\w-]{1,80})$/);
    if (studentQuiz) {
      if (!me || me.role !== 'student') return reply(res, 403, { error: 'Hanya murid.' });
      return await handleStudentQuiz(req, res, me, studentQuiz[1]);
    }

    const tokenAttempt = pathname.match(/^\/api\/token\/([A-Za-z0-9_-]{24})(?:\/quiz\/([\w-]{1,80}))?$/);
    if (tokenAttempt) return await handleTokenQuiz(req, res, tokenAttempt[1], tokenAttempt[2]);

    const tokenMatch = pathname.match(/^\/api\/quiz\/([\w-]{1,80})\/token$/);
    if (tokenMatch) return await handleGenerateQuizToken(req, res, me, tokenMatch[1]);

    const tokenList = pathname.match(/^\/api\/quiz\/([\w-]{1,80})\/tokens$/);
    if (tokenList) {
      if (!me || me.role !== 'admin') return reply(res, 403, { error: 'Hanya admin.' });
      if (req.method !== 'GET') return reply(res, 405, { error: 'Method not allowed' });
      const data = await state();
      if (!data.quizzes.some((q) => q.id === tokenList[1])) return reply(res, 404, { error: 'Kuis tidak ditemukan.' });
      const items = (await db.listAll('quizTokens')).filter((t) => t.value?.quizId === tokenList[1]);
      return reply(res, 200, {
        tokens: items.map(({ value }) => ({
          id: value.digest || null, studentId: value.studentId, name: value.name, number: value.number,
          token: decryptQuizToken(value.encryptedToken), revokedAt: value.revokedAt || null,
          createdAt: value.createdAt, expiresAt: value.expiresAt, usedAt: value.usedAt || null,
        })),
      });
    }

    const resetMatch = pathname.match(/^\/api\/quiz\/([\w-]{1,80})\/reset-results$/);
    if (resetMatch) return await handleResetQuizResults(req, res, me, resetMatch[1]);

    const quizPreviewMatch = pathname.match(/^\/api\/quiz\/([\w-]{1,80})\/preview$/);
    if (quizPreviewMatch) {
      if (!me || me.role !== 'admin') return reply(res, 403, { error: 'Hanya admin.' });
      if (req.method !== 'GET') return reply(res, 405, { error: 'Method not allowed' });
      const data = await state();
      const quiz = data.quizzes.find((q) => q.id === quizPreviewMatch[1]);
      if (!quiz) return reply(res, 404, { error: 'Kuis tidak ditemukan.' });
      const html = quizLib.isStructured(quiz) ? '' : await htmlOf(quiz);
      const parsed = html ? htmlAssessment.parseHtml(html) : null;
      return reply(res, 200, {
        quiz: {
          id: quiz.id, classId: quiz.classId, title: quiz.title, description: quiz.description || '',
          mode: quiz.mode === 'structured' ? 'structured' : 'html',
          duration: quiz.duration || quiz.durationMinutes || 30, published: Boolean(quiz.published),
        },
        questions: quizLib.isStructured(quiz) ? (quiz.questions || []) : [],
        assessmentConfig: parsed?.status === 'valid' ? parsed.config : null,
        html: html || null,
      });
    }

    const htmlMatch = pathname.match(/^\/api\/quiz\/([\w-]{1,80})\/html$/);
    if (htmlMatch) {
      if (!me || me.role !== 'admin') return reply(res, 403, { error: 'Hanya admin.' });
      if (req.method !== 'GET') return reply(res, 405, { error: 'Method not allowed' });
      const data = await state(), quiz = data.quizzes.find((q) => q.id === htmlMatch[1]);
      if (!quiz) return reply(res, 404, { error: 'Kuis tidak ditemukan.' });
      const html = await htmlOf(quiz);
      return html ? reply(res, 200, { id: quiz.id, html }) : reply(res, 404, { error: 'HTML kuis tidak tersedia.' });
    }

    const quizDeleteMatch = pathname.match(/^\/api\/quiz\/([\w-]{1,80})$/);
    if (quizDeleteMatch && req.method === 'DELETE') {
      if (!me || me.role !== 'admin') return reply(res, 403, { error: 'Hanya admin.' });
      const data = (await db.get(STATE)) || { classes: [], quizzes: [], grades: [] };
      const quiz = (data.quizzes || []).find((q) => q.id === quizDeleteMatch[1]);
      if (!quiz) return reply(res, 404, { error: 'Kuis tidak ditemukan.' });
      const removed = await deleteQuizDependencies(quiz, data);
      data.quizzes = data.quizzes.filter((item) => item.id !== quiz.id);
      await db.set(STATE, data);
      return reply(res, 200, { ok: true, deleted: true, removedAttempts: removed.attempts, revokedTokens: removed.tokens });
    }

    const markMatch = pathname.match(/^\/api\/quiz\/([\w-]{1,80})\/publish$/);
    if (markMatch) {
      if (!me || me.role !== 'admin') return reply(res, 403, { error: 'Hanya admin.' });
      if (req.method !== 'POST') return reply(res, 405, { error: 'Method not allowed' });
      const body = await readJson(req);
      const data = (await db.get(STATE)) || {};
      const quiz = (data.quizzes || []).find((q) => q.id === markMatch[1]);
      if (!quiz) return reply(res, 404, { error: 'Kuis tidak ditemukan.' });
      if (body.published && quizLib.isStructured(quiz)) {
        const invalid = quizLib.validateQuiz(quiz);
        if (invalid) return reply(res, 400, { error: invalid });
      }
      quiz.published = Boolean(body.published);
      await db.set(STATE, data);
      return reply(res, 200, { ok: true, published: quiz.published });
    }

    const gradeAttempt = pathname.match(/^\/api\/quiz\/([\w-]{1,80})\/attempts\/([\w-]{1,80})\/grade$/);
    if (gradeAttempt) return await handleQuizGrade(req, res, me, gradeAttempt[1], gradeAttempt[2]);

    if (pathname === '/api/quiz-attempts') {
      if (!me || me.role !== 'admin') return reply(res, 403, { error: 'Hanya admin.' });
      const quizId = url.searchParams.get('quizId');
      if (!quizId) return reply(res, 400, { error: 'quizId wajib.' });
      const data = await state();
      const quiz = data.quizzes.find((q) => q.id === quizId);
      if (!quiz) return reply(res, 404, { error: 'Kuis tidak ditemukan.' });
      const rows = await db.list(`quizAttempts/${quiz.classId}/${quizId}`);
      const nested = rows.length ? rows : await Promise.all(
        (data.classes.find((c) => c.id === quiz.classId)?.students || [])
          .map((s) => db.get(quizAttemptPath(quiz.classId, quizId, s.id))),
      ).then((list) => list.filter(Boolean));
      return reply(res, 200, { attempts: nested });
    }

    if (req.method === 'POST' && pathname === '/api/sessions') {
      if (!me || !['admin', 'teacher'].includes(me.role)) return reply(res, 403, { error: 'Hanya admin atau guru.' });
      if (me.role === 'teacher') {
        const teacher = await db.get(teacherPath(me.teacherId));
        if (!teacher || teacher.active === false) return reply(res, 401, { error: 'Akun guru tidak aktif.' });
      }
      const result = await createSession(await readJson(req), me.role === 'teacher' ? me.teacherId : 'admin');
      return reply(res, result.status, result.data, result.headers);
    }

    const codeMatch = pathname.match(/^\/api\/session-code\/(\d{6})$/);
    if (req.method === 'GET' && codeMatch) {
      const found = await db.get(sessionPath(codeMatch[1]));
      return found
        ? reply(res, 200, { code: found.code, joinPath: `/join/${found.code}` })
        : reply(res, 404, { error: 'Session not found' });
    }

    const match = pathname.match(/^\/api\/join\/(\d{6})(?:\/(attempts))?$/);
    if (match) {
      const found = await db.get(sessionPath(match[1]));
      if (!found) return reply(res, 404, { error: 'Session not found' });
      if (req.method === 'GET' && !match[2]) {
        return reply(res, 200, { code: found.code, title: found.title, duration: found.duration, html: found.html });
      }
      if (req.method === 'GET' && match[2]) {
        if (!me || !['admin', 'teacher'].includes(me.role)) return reply(res, 403, { error: 'Hanya admin atau guru pembuat sesi.' });
        if (me.role === 'teacher') {
          const teacher = await db.get(teacherPath(me.teacherId));
          if (!teacher || teacher.active === false || found.createdBy !== me.teacherId) return reply(res, 404, { error: 'Session not found' });
        }
        return reply(res, 200, {
          code: found.code, title: found.title,
          attempts: (await attemptsOf(match[1])).map(({ id, name, joinedAt, answer }) => ({ id, name, joinedAt, submitted: Boolean(answer) })),
        });
      }
      if (req.method === 'POST' && match[2]) {
        const body = await readJson(req);
        const valid = typeof body.name === 'string' && body.name.trim() && body.name.trim().length <= 80
          && typeof body.answer === 'string' && body.answer.length <= 20000;
        if (!valid) return reply(res, 400, { error: 'Name and answer required' });
        const attempts = await attemptsOf(match[1]);
        const submissionId = typeof body.submissionId === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(body.submissionId) ? body.submissionId : '';
        if (submissionId && attempts.some((item) => item.submissionId === submissionId)) return reply(res, 200, { ok: true, duplicate: true });
        if (attempts.length >= 200) return reply(res, 429, { error: 'Session response limit reached' });
        const attempt = { id: crypto.randomUUID(), submissionId: submissionId || null, name: body.name.trim(), joinedAt: Date.now(), answer: body.answer };
        if (hasDb()) await db.set(`${attemptsPath(match[1])}/${attempt.id}`, attempt);
        else await db.set(sessionPath(match[1]), { ...found, attempts: [...attempts, attempt] });
        return reply(res, 201, { ok: true });
      }
    }

    return reply(res, 404, { error: 'API route not found' });
  } catch (e) {
    const known = ['Payload too large', 'Invalid JSON', 'ADMIN_PASSWORD', 'PIN_PEPPER', 'SESSION_SECRET', 'Firebase', 'Session', 'Token', 'Kuis', 'Kelas'];
    const safe = known.some(msg => e.message?.includes(msg));
    const status = e.message === 'Payload too large' ? 413 : e.message === 'Invalid JSON' ? 400 : 500;
    if (pathname === '/api/login') {
      return loginReply(res, status, null, safe ? e.message : 'Terjadi kesalahan internal.');
    }
    return reply(res, status, { error: safe ? e.message : 'Internal server error' });
  }
}

module.exports = handler;
