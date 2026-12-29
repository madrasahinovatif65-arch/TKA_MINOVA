'use strict';
// End-to-end API check for roles, roster validation and quiz publishing.
// Run: node test/api.selfcheck.js   (uses in-memory store, no Firebase needed)
process.env.ADMIN_PASSWORD = 'rahasia-admin';
process.env.ADMIN_USERNAME = 'kepala';
process.env.SESSION_SECRET = 'selfcheck-secret';
process.env.PIN_PEPPER = 'selfcheck-pin-pepper';
delete process.env.FIREBASE_SERVICE_ACCOUNT;
delete process.env.FIREBASE_PROJECT_ID;

const assert = require('node:assert');
const http = require('node:http');
const handler = require('../api/index.js');

const server = http.createServer(handler);
const cookies = {};

async function call(path, { method = 'GET', body, as } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (as && cookies[as]) headers.Cookie = cookies[as];
  const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
    method, headers, body: body ? JSON.stringify(body) : undefined,
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie && as) cookies[as] = setCookie.split(';')[0];
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

(async () => {
  await new Promise((resolve) => server.listen(0, resolve));

  assert.strictEqual((await call('/api/data')).status, 401, 'anonymous cannot read app state');
  const incompleteLogin = await call('/api/login', { method: 'POST', body: { identifier: 'kepala' } });
  assert.strictEqual(incompleteLogin.status, 400);
  assert.strictEqual(incompleteLogin.data.success, false);
  assert.strictEqual(incompleteLogin.data.data, null);
  const badLogin = await call('/api/login', { method: 'POST', body: { identifier: 'KEPALA', credential: 'salah' } });
  assert.strictEqual(badLogin.status, 401);
  assert.strictEqual(badLogin.data.success, false);

  const bootstrap = await call('/api/admin/pin/initialize', { method: 'POST', body: { currentCredential: 'rahasia-admin', pin: '87654321' } });
  assert.strictEqual(bootstrap.status, 200, 'legacy admin credential can initialize an eight-digit PIN once');
  assert.strictEqual((await call('/api/admin/pin/initialize', { method: 'POST', body: { currentCredential: 'rahasia-admin', pin: '87654321' } })).status, 409, 'admin PIN initialization is one-time');
  const admin = await call('/api/login', { method: 'POST', body: { identifier: 'KEPALA', credential: '87654321' }, as: 'admin' });
  assert.strictEqual(admin.status, 200);
  assert.strictEqual(admin.data.success, true);
  assert.strictEqual(admin.data.data.role, 'admin');
  assert.strictEqual((await call('/api/login', { method: 'POST', body: { identifier: 'KEPALA', credential: 'rahasia-admin' } })).status, 401, 'legacy admin password is rejected after PIN activation');
  assert.strictEqual((await call('/api/me', { as: 'admin' })).data.role, 'admin');
  assert.strictEqual((await call('/api/login', { method: 'POST', body: { identifier: 'KEPALA', credential: '87654321' }, as: 'admin-second' })).status, 200);
  const adminPinChange = await call('/api/admin/pin', { method: 'POST', body: { currentPin: '87654321', newPin: '12345678' }, as: 'admin' });
  assert.strictEqual(adminPinChange.status, 200, 'admin can rotate its PIN');
  assert.strictEqual((await call('/api/me', { as: 'admin' })).status, 200, 'current admin session receives the new version');
  assert.strictEqual((await call('/api/me', { as: 'admin-second' })).status, 401, 'other admin sessions are revoked on PIN change');
  assert.strictEqual((await call('/api/login', { method: 'POST', body: { identifier: 'KEPALA', credential: '87654321' } })).status, 401, 'old admin PIN stops working');
  assert.strictEqual((await call('/api/login', { method: 'POST', body: { identifier: 'KEPALA', credential: '12345678' }, as: 'admin-second' })).status, 200, 'new admin PIN works');

  const appState = {
    classes: [
      { id: 'c1', name: 'Kelas 6A', subject: 'Matematika', students: [{ id: 's1', name: 'Ani', number: 1, pin: '1234' }, { id: 's2', name: 'Budi', number: 2, pin: '5678' }, { id: 'shared', name: 'Ganda A', number: 3, pin: '1111' }, { id: 's3', name: 'Dina', number: 4, pin: '9012' }] },
      { id: 'c2', name: 'Kelas 6B', students: [{ id: 'shared', name: 'Ganda B', number: 1, pin: '2222' }, { id: 's4', name: 'Cici', number: 2, pin: '2468' }] },
    ],
    quizzes: [
      { id: 'q1', classId: 'c1', title: 'Pecahan', duration: 30, date: '2026-12-12', html: '<html><body>pecahan</body></html>', published: true },
      { id: 'q2', classId: 'c1', title: 'Draf', duration: 20, date: '2026-12-12', html: '<html><body>draf</body></html>', published: false },
    ],
    sessions: [], grades: [],
  };
  assert.strictEqual((await call('/api/data', { method: 'PUT', body: appState, as: 'admin' })).status, 200);
  const savedState = await call('/api/data', { as: 'admin' });
  assert.strictEqual(savedState.data.quizzes[0].html, undefined, 'quiz html is not stored inside app state');
  assert.strictEqual(savedState.data.quizzes[0].hasHtml, true, 'html presence flag kept');
  assert.strictEqual(Object.hasOwn(savedState.data.classes[0].students[0], 'pin'), false, 'student PIN is never returned in app state');
  const blockedLegacyCreation = structuredClone(savedState.data);
  blockedLegacyCreation.quizzes.push({ id: 'q3', classId: 'c1', title: 'Kuis Baru Legacy', duration: 10, html: '<html>baru</html>', published: false });
  const savedLegacyQuiz = await call('/api/data', { method: 'PUT', body: blockedLegacyCreation, as: 'admin' });
  assert.strictEqual(savedLegacyQuiz.status, 200, 'admin can create a new legacy quiz directly');
  const stateAfterLegacyCreate = await call('/api/data', { as: 'admin' });
  assert.ok(stateAfterLegacyCreate.data.quizzes.some((quiz) => quiz.id === 'q3'),
    'newly created quiz is available in the admin management list');
  const adminHtml = await call('/api/quiz/q1/html', { as: 'admin' });
  assert.strictEqual(adminHtml.status, 200);
  assert.ok(adminHtml.data.html.includes('pecahan'));
  assert.strictEqual((await call('/api/quiz/q1/html')).status, 403, 'quiz html is admin-only');

  assert.strictEqual((await call('/api/login', { method: 'POST', body: { identifier: 's1', credential: '9999' } })).status, 401, 'wrong PIN rejected');
  assert.strictEqual((await call('/api/login', { method: 'POST', body: { identifier: 'not-a-student', credential: '1234' } })).status, 401, 'unknown ID rejected');
  assert.strictEqual((await call('/api/login', { method: 'POST', body: { identifier: 'shared', credential: '1111' } })).status, 401, 'ambiguous student ID rejected');
  const studentLogin = await call('/api/login', { method: 'POST', body: { identifier: 's1', credential: '1234' }, as: 'ani' });
  assert.strictEqual(studentLogin.status, 200);
  assert.strictEqual(studentLogin.data.data.role, 'student');
  assert.strictEqual(studentLogin.data.data.className, 'Kelas 6A');
  assert.strictEqual((await call('/api/login', { method: 'POST', body: { identifier: 's1', credential: '12x4' } })).status, 401, 'non-numeric student PIN is rejected');
  assert.strictEqual((await call('/api/me', { as: 'ani' })).status, 200, 'student session remains valid against its credential version');
  const pinResetState = await call('/api/data', { as: 'admin' });
  pinResetState.data.classes[0].students.find((student) => student.id === 's1').pin = '4321';
  assert.strictEqual((await call('/api/data', { method: 'PUT', body: pinResetState.data, as: 'admin' })).status, 200, 'admin can reset a student PIN');
  assert.strictEqual((await call('/api/me', { as: 'ani' })).status, 401, 'student sessions are revoked after PIN reset');
  assert.strictEqual((await call('/api/login', { method: 'POST', body: { identifier: 's1', credential: '1234' } })).status, 401, 'old student PIN stops working');
  assert.strictEqual((await call('/api/login', { method: 'POST', body: { identifier: 's1', credential: '4321' }, as: 'ani' })).status, 200, 'new student PIN works');
  assert.strictEqual((await call('/api/login', { method: 'POST', body: { identifier: 's2', credential: '5678' }, as: 'budi' })).status, 200, 'second student can log in independently');
  assert.strictEqual((await call('/api/login', { method: 'POST', body: { identifier: 's3', credential: '9012' }, as: 'dina' })).status, 200, 'third student can log in independently');
  assert.strictEqual((await call('/api/login', { method: 'POST', body: { identifier: 's4', credential: '2468' }, as: 'cici' })).status, 200, 'student from another class can log in independently');

  const studentState = await call('/api/data', { as: 'ani' });
  assert.strictEqual(studentState.status, 403, 'student cannot read app state');

  const list = await call('/api/student/quizzes', { as: 'ani' });
  assert.strictEqual(list.status, 200);
  assert.deepStrictEqual(list.data.quizzes.map((q) => q.id), ['q1'], 'only published quizzes of the own class');
  assert.strictEqual(list.data.quizzes[0].submitted, false);

  assert.strictEqual((await call('/api/student/quiz/q2', { as: 'ani' })).status, 404, 'unpublished quiz hidden');
  const quiz = await call('/api/student/quiz/q1', { as: 'ani' });
  assert.strictEqual(quiz.status, 200);
  assert.ok(quiz.data.html.includes('pecahan'));
  assert.strictEqual(quiz.data.deadline, null, 'loading quiz content must not start the student timer');
  assert.strictEqual(quiz.data.started, false);

  const budiQuiz = await call('/api/student/quiz/q1', { as: 'budi' });
  assert.strictEqual(budiQuiz.status, 200);
  assert.strictEqual(budiQuiz.data.deadline, null, 'another student opening the quiz does not start this student timer');
  assert.strictEqual((await call('/api/student/quiz/q1', { method: 'POST', body: { answer: 'premature', score: 88 }, as: 'ani' })).status, 409, 'submission is rejected before this student starts');

  const [budiStart, budiStartConcurrent] = await Promise.all([
    call('/api/student/quiz/q1/start', { method: 'POST', as: 'budi' }),
    call('/api/student/quiz/q1/start', { method: 'POST', as: 'budi' }),
  ]);
  assert.strictEqual(budiStart.status, 200);
  assert.strictEqual(budiStartConcurrent.status, 200);
  assert.strictEqual(budiStartConcurrent.data.deadline, budiStart.data.deadline, 'concurrent clicks cannot create or reset duplicate timers');
  assert.ok(budiStart.data.deadline > Date.now(), 'server starts the timer for the initiating student');
  const aniStillWaiting = await call('/api/student/quiz/q1', { as: 'ani' });
  assert.strictEqual(aniStillWaiting.data.deadline, null, 'Budi starting does not start Ani timer');
  const budiResume = await call('/api/student/quiz/q1', { as: 'budi' });
  assert.strictEqual(budiResume.data.deadline, budiStart.data.deadline, 'reopening keeps the same per-student deadline');

  const aniStart = await call('/api/student/quiz/q1/start', { method: 'POST', as: 'ani' });
  assert.strictEqual(aniStart.status, 200);
  const aniResume = await call('/api/student/quiz/q1', { as: 'ani' });
  assert.strictEqual(aniResume.data.deadline, aniStart.data.deadline, 'each student receives a stable, individual deadline');

  assert.strictEqual((await call('/api/student/quiz/q1', { method: 'POST', body: { answer: 'jawabanku', score: 88 }, as: 'ani' })).status, 201);
  assert.strictEqual((await call('/api/student/quiz/q1', { method: 'POST', body: { answer: 'ulang', score: 100 }, as: 'ani' })).status, 409, 'duplicate student submit rejected');
  const after = await call('/api/student/quizzes', { as: 'ani' });
  assert.strictEqual(after.data.quizzes[0].submitted, true, 'submission is reflected');

  const timerConfig = {
    schema_version: '1.1', content_type: 'EXAM', title: 'Asesmen Timer', subject: 'MAT',
    grade: 6, duration_minutes: 30,
    stimuli: [{ id: 'ST-1', type: 'text', content: 'Bacalah informasi berikut.' }],
    questions: [
      { id: 'Q-1', type: 'MCQ', structure: 'GROUP', stimulus_id: 'ST-1', prompt: 'Pilih satu jawaban.',
        options: [{ id: 'A', text: 'Satu' }, { id: 'B', text: 'Dua' }, { id: 'C', text: 'Tiga' }, { id: 'D', text: 'Empat' }],
        answer: ['A'], indicator: 'Memahami informasi', cognitive_level: 'KU', points: 1, scoring: 'EXACT' },
      { id: 'Q-2', type: 'MCMA', structure: 'GROUP', stimulus_id: 'ST-1', prompt: 'Pilih jawaban yang tepat.',
        options: [{ id: 'A', text: 'Satu' }, { id: 'B', text: 'Dua' }, { id: 'C', text: 'Tiga' }],
        answer: ['A', 'C'], indicator: 'Menerapkan konsep', cognitive_level: 'AP', points: 1, scoring: 'EXACT' },
      { id: 'Q-3', type: 'CATEGORY', structure: 'GROUP', stimulus_id: 'ST-1', prompt: 'Tentukan kategori.',
        categories: [{ id: 'TRUE', label: 'Benar' }, { id: 'FALSE', label: 'Salah' }],
        statements: [{ id: 'S1', text: 'Pernyataan satu', answer: 'TRUE' }, { id: 'S2', text: 'Pernyataan dua', answer: 'FALSE' }, { id: 'S3', text: 'Pernyataan tiga', answer: 'TRUE' }],
        indicator: 'Menalar informasi', cognitive_level: 'R', points: 1, scoring: 'EXACT' },
    ],
  };
  const materialHtml = '<!doctype html><html data-content-type="MATERIAL" data-subject="MAT" data-grade="6"><head><title>Materi Pecahan</title></head><body><section data-minova-material data-material-id="M-1"><h1>Materi Pecahan</h1><p>Isi materi.</p></section></body></html>';
  const materialCreated = await call('/api/assessments/import', {
    method: 'POST', as: 'admin', body: { classId: 'c1', reviewed: true, html: materialHtml },
  });
  assert.strictEqual(materialCreated.status, 201, 'valid MINOVA material is imported');
  const materialId = materialCreated.data.assessment.id;
  assert.strictEqual((await call(`/api/assessments/${materialId}/publish`, { method: 'POST', body: { published: true }, as: 'admin' })).status, 200);
  const studentMaterials = await call('/api/student/materials', { as: 'ani' });
  assert.ok(studentMaterials.data.materials.some((item) => item.id === materialId), 'student material list uses the lightweight class index');
  assert.strictEqual((await call(`/api/materials/${materialId}`, { as: 'ani' })).data.slides[0].content, '<h1>Materi Pecahan</h1><p>Isi materi.</p>',
    'student can fetch the full material content after it is selected');
  // Tanpa durasi dari guru: 30 detik per slide, baik saat unggah maupun setelah diedit menjadi 0/kosong.
  const required = async () => (await call(`/api/student/material/${materialId}/progress`, { as: 'ani' })).data;
  assert.deepStrictEqual([(await required()).requiredSeconds, (await required()).completed], [30, false]);
  const setMinutes = (minimumAccessMinutes) => call(`/api/assessments/${materialId}`, { method: 'PATCH', body: { minimumAccessMinutes }, as: 'admin' });
  await setMinutes(2);
  assert.strictEqual((await required()).requiredSeconds, 120);
  await setMinutes('');
  assert.strictEqual((await required()).requiredSeconds, 30);
  const twoSlides = await call('/api/assessments/import', { method: 'POST', as: 'admin', body: { classId: 'c1', reviewed: true, html: materialHtml, materialSlides: [{ title: 'A', content: '<p>A</p>' }, { title: 'B', content: '<p>B</p>' }] } });
  await call(`/api/assessments/${twoSlides.data.assessment.id}/publish`, { method: 'POST', body: { published: true }, as: 'admin' });
  assert.strictEqual((await call(`/api/student/material/${twoSlides.data.assessment.id}/progress`, { as: 'ani' })).data.requiredSeconds, 60);
  await call(`/api/assessments/${twoSlides.data.assessment.id}`, { method: 'DELETE', as: 'admin' });
  assert.strictEqual((await call(`/api/assessments/${materialId}/publish`, { method: 'POST', body: { published: false }, as: 'admin' })).status, 200);
  assert.ok(!(await call('/api/student/materials', { as: 'ani' })).data.materials.some((item) => item.id === materialId),
    'unpublished material is removed from the student index');
  assert.strictEqual((await call(`/api/assessments/${materialId}/publish`, { method: 'POST', body: { published: true }, as: 'admin' })).status, 200);
  assert.ok((await call('/api/student/materials', { as: 'ani' })).data.materials.some((item) => item.id === materialId),
    'republished material is restored in the student index');

  const assessmentCreated = await call('/api/assessments', {
    method: 'POST', as: 'admin', body: { classId: 'c1', reviewed: true, config: timerConfig },
  });
  assert.strictEqual(assessmentCreated.status, 201, 'valid TKA MINOVA assessment is created');
  const assessmentId = assessmentCreated.data.assessment.id;
  assert.strictEqual((await call(`/api/assessments/${assessmentId}/publish`, { method: 'POST', body: { published: true }, as: 'admin' })).status, 200);

  const tokenRoute = `/api/assessments/${assessmentId}/access-token`;
  assert.strictEqual((await call(tokenRoute, { as: 'ani' })).status, 403, 'students cannot manage Try Out tokens');
  const tokenCreated = await call(tokenRoute, { method: 'POST', body: { token: 'abkmnp' }, as: 'admin' });
  assert.strictEqual(tokenCreated.status, 201, 'admin can set a shared six-letter token for one assessment/class');
  assert.strictEqual(tokenCreated.data.token, 'ABKMNP', 'manual tokens are normalized to uppercase');
  assert.strictEqual(tokenCreated.data.accessToken.active, true);
  const tokenMetadata = await call(tokenRoute, { as: 'admin' });
  assert.deepStrictEqual(tokenMetadata.data.accessToken.active, true);
  assert.strictEqual((await call(`/api/student/assessment/${assessmentId}/start`, { method: 'POST', body: { token: 'ABKMNP' }, as: 'cici' })).status, 404,
    'class token cannot be used by a student from another class');
  assert.strictEqual(Object.hasOwn(tokenMetadata.data.accessToken, 'tokenHash'), false, 'token hash is not exposed by manager metadata');
  assert.strictEqual(Object.hasOwn(tokenMetadata.data.accessToken, 'expiresAt'), false, 'shared class token has no automatic expiry');
  assert.strictEqual(tokenMetadata.data.accessToken.token, 'ABKMNP', 'authorized admin can recover the encrypted active token from GET');
  assert.strictEqual(tokenMetadata.data.accessToken.history.length, 0, 'new token has no previous history');
  const aniAssessmentBefore = await call(`/api/student/assessment/${assessmentId}`, { as: 'ani' });
  const budiAssessmentBefore = await call(`/api/student/assessment/${assessmentId}`, { as: 'budi' });
  assert.strictEqual(aniAssessmentBefore.status, 403, 'EXAM questions are not exposed before token validation');
  assert.strictEqual(budiAssessmentBefore.status, 403, 'every murid must validate the shared class token before opening a Try Out');
  assert.strictEqual((await call(`/api/student/assessment/${assessmentId}/start`, {
    method: 'POST', body: {}, as: 'ani',
  })).status, 400, 'Try Out start requires a six-letter token');
  assert.strictEqual((await call(`/api/student/assessment/${assessmentId}/start`, {
    method: 'POST', body: { token: 'WRONGA' }, as: 'ani',
  })).status, 401, 'wrong shared token is rejected');
  assert.strictEqual((await call(`/api/student/assessment/${assessmentId}`, {
    method: 'POST', body: { responses: {} }, as: 'ani',
  })).status, 403, 'submitting without a token-authorized attempt is rejected');

  const [budiAssessmentStart, budiAssessmentStartConcurrent] = await Promise.all([
    call(`/api/student/assessment/${assessmentId}/start`, { method: 'POST', body: { token: 'ABKMNP' }, as: 'budi' }),
    call(`/api/student/assessment/${assessmentId}/start`, { method: 'POST', body: { token: 'ABKMNP' }, as: 'budi' }),
  ]);
  assert.strictEqual(budiAssessmentStart.status, 200);
  assert.strictEqual(budiAssessmentStartConcurrent.status, 200);
  assert.strictEqual(budiAssessmentStartConcurrent.data.deadline, budiAssessmentStart.data.deadline,
    'concurrent start requests use one immutable timer');
  assert.ok(budiAssessmentStart.data.deadline > Date.now());
  const budiAssessmentOpen = await call(`/api/student/assessment/${assessmentId}`, { as: 'budi' });
  assert.strictEqual(budiAssessmentOpen.status, 200, 'token-authorized student can load Try Out questions');
  const budiAssessmentRepeat = await call(`/api/student/assessment/${assessmentId}/start`, { method: 'POST', body: {}, as: 'budi' });
  assert.strictEqual(budiAssessmentRepeat.data.deadline, budiAssessmentStart.data.deadline, 'authorized student resumes without re-entering token or resetting time');

  const budiAssessmentSubmit = await call(`/api/student/assessment/${assessmentId}`, {
    method: 'POST', as: 'budi',
    body: { responses: { 'Q-1': 'A', 'Q-2': ['A', 'C'], 'Q-3': { S1: 'TRUE', S2: 'FALSE', S3: 'TRUE' } } },
  });
  assert.strictEqual(budiAssessmentSubmit.status, 201);
  const aniCardWhileWaiting = await call('/api/student/assessments', { as: 'ani' });
  const aniTimerCard = aniCardWhileWaiting.data.assessments.find((item) => item.id === assessmentId);
  assert.strictEqual(aniTimerCard.started, false, 'another student starting does not start Ani timer');
  assert.strictEqual(aniTimerCard.accessTokenActive, true, 'student list reveals only whether the class token is active');
  const aniAssessmentStart = await call(`/api/student/assessment/${assessmentId}/start`, { method: 'POST', body: { token: 'ABKMNP' }, as: 'ani' });
  assert.strictEqual(aniAssessmentStart.status, 200, 'the same class token can be used by multiple students');
  const aniAssessmentResume = await call(`/api/student/assessment/${assessmentId}`, { as: 'ani' });
  assert.strictEqual(aniAssessmentResume.data.deadline, aniAssessmentStart.data.deadline, 'Ani receives an independent stable deadline');

  const disabledToken = await call(tokenRoute, { method: 'POST', body: { active: false }, as: 'admin' });
  assert.strictEqual(disabledToken.status, 200);
  assert.strictEqual(disabledToken.data.accessToken.active, false, 'admin can deactivate the class token');
  // Anti-cheat: keluar halaman Ujian dicatat per murid dan terlihat di hasil.
  assert.strictEqual((await call(`/api/student/assessment/${assessmentId}/leave`, { method: 'POST', body: {}, as: 'cici' })).status, 404);
  assert.strictEqual((await call(`/api/student/assessment/${assessmentId}/leave`, { method: 'POST', body: {}, as: 'ani' })).data.recorded, true);
  await call(`/api/student/assessment/${assessmentId}/leave`, { method: 'POST', body: {}, as: 'ani' });
  const leaveResults = await call(`/api/assessments/${assessmentId}/results`, { as: 'admin' });
  assert.deepStrictEqual(leaveResults.data.analysis.participants.map((p) => p.leaveCount).filter(Boolean), [2]);
  // Kunci layar: total tidak bisa turun, dan jeda waktu tidak boleh melebihi jumlah penalti.
  const leaveUrl = `/api/student/assessment/${assessmentId}/leave`;
  // Jeda 60 dtk = penalti keluar ke-3; permintaan 90 dtk dipotong ke batas itu.
  const third = await call(leaveUrl, { method: 'POST', body: { count: 3, pausedMs: 90000 }, as: 'ani' });
  assert.deepStrictEqual([third.data.count, third.data.pausedMs], [3, 30000]);
  const greedy = await call(leaveUrl, { method: 'POST', body: { count: 1, pausedMs: 9999999 }, as: 'ani' });
  assert.deepStrictEqual([greedy.data.count, greedy.data.pausedMs], [3, 30000]);
  assert.strictEqual((await call(`/api/student/assessment/${assessmentId}`, { as: 'ani' })).data.pausedMs, 30000);
  const aniResumeAfterDisable = await call(`/api/student/assessment/${assessmentId}/start`, { method: 'POST', body: {}, as: 'ani' });
  assert.strictEqual(aniResumeAfterDisable.status, 200, 'students with an authorized attempt can resume after token rotation/deactivation');
  assert.strictEqual(aniResumeAfterDisable.data.deadline, aniAssessmentStart.data.deadline);
  assert.strictEqual((await call(`/api/student/assessment/${assessmentId}/start`, {
    method: 'POST', body: { token: 'ABKMNP' }, as: 'dina',
  })).status, 401, 'a deactivated token cannot start a new student attempt');
  const generatedToken = await call(tokenRoute, { method: 'POST', body: { generate: true }, as: 'admin' });
  assert.strictEqual(generatedToken.status, 200, 'admin can rotate to a newly generated shared token');
  assert.match(generatedToken.data.token, /^[A-Z]{6}$/, 'generated token contains exactly six uppercase letters');
  assert.strictEqual((await call(`/api/student/assessment/${assessmentId}/start`, {
    method: 'POST', body: { token: generatedToken.data.token }, as: 'dina',
  })).status, 200, 'newly generated token admits another student in the same class');

  // Latihan boleh diulang; semua nilai tersimpan; kunci hanya setelah dikumpulkan. Ujian tidak berubah.
  const practiceId = (await call('/api/assessments', { method: 'POST', as: 'admin', body: { classId: 'c1', reviewed: true, config: { ...timerConfig, content_type: 'PRACTICE' } } })).data.assessment.id;
  await call(`/api/assessments/${practiceId}/publish`, { method: 'POST', body: { published: true }, as: 'admin' });
  const practice = (suffix = '', options = {}) => call(`/api/student/assessment/${practiceId}${suffix}`, { as: 'ani', ...options });
  const answer = (responses) => practice('', { method: 'POST', body: { responses, durationSeconds: 999999 } });
  assert.strictEqual((await practice('/review')).status, 403, 'no key before submitting');
  await practice('/start', { method: 'POST' });
  assert.strictEqual((await answer({})).data.result.score, 0);
  const review = await practice('/review');
  assert.deepStrictEqual(review.data.assessment.questions[0].answer, ['A'], 'key is shown after submitting');
  assert.strictEqual((await answer({})).status, 409, 'a retry must be started before submitting again');
  await practice('/start', { method: 'POST' });
  assert.strictEqual((await practice('/review')).status, 403, 'key is hidden while retrying');
  const during = await practice();
  assert.strictEqual(during.data.submitted, false);
  assert.ok(!('answer' in during.data.assessment.questions[0]));
  const second = await answer({ 'Q-1': 'A' });
  assert.ok(second.data.result.score > 0);
  assert.strictEqual((await answer({ 'Q-1': 'A' })).status, 409, 'double submit of the same round is rejected');
  const card = (await call('/api/student/assessments', { as: 'ani' })).data.assessments.find((a) => a.id === practiceId);
  assert.deepStrictEqual(card.history, [0, second.data.result.score]);
  assert.strictEqual(card.result.score, second.data.result.score, 'card shows the latest score');
  const person = (await call(`/api/assessments/${practiceId}/results`, { as: 'admin' })).data.analysis.participants.find((p) => p.history.length);
  assert.strictEqual(person.score, 0, 'recap and item analysis keep the first attempt');
  assert.strictEqual(person.durations.length, 2);
  assert.ok(person.durations.every((s) => s >= 1 && s < 60), 'practice duration is recorded and capped by elapsed time');
  // Latihan tidak kedaluwarsa walau batas lama sudah jauh lewat.
  const realNow = Date.now;
  await practice('/start', { method: 'POST' });
  Date.now = () => realNow() + 3 * 3600000;
  try {
    assert.strictEqual((await practice()).status, 200);
    assert.strictEqual((await practice('/start', { method: 'POST' })).status, 200);
    const later = await answer({});
    assert.deepStrictEqual([later.status, later.data.lateRecovery], [200, false]);
  } finally { Date.now = realNow; }
  assert.deepStrictEqual(person.history, card.history);
  assert.strictEqual((await call(`/api/student/assessment/${assessmentId}/review`, { as: 'budi' })).status, 404, 'exam key is never sent to students');
  assert.strictEqual((await call(`/api/student/assessment/${assessmentId}/start`, { method: 'POST', as: 'budi' })).status, 409, 'exam cannot be retaken');

  // Durasi saat impor dan Edit judul/durasi.
  const noDuration = '<!doctype html><html><head><script type="application/json" id="minova-config">'
    + JSON.stringify({ ...timerConfig, duration_minutes: undefined }) + '</scr' + 'ipt></head><body></body></html>';
  const importing = (durationMinutes) => call('/api/assessments/import', { method: 'POST', as: 'admin', body: { html: noDuration, classId: 'c1', reviewed: true, durationMinutes } });
  assert.strictEqual((await importing()).status, 422);
  assert.strictEqual((await importing('90')).status, 422, 'override is validated');
  const imported = await importing('45');
  assert.strictEqual(imported.data.assessment.durationMinutes, 45);
  const edit = (id, body, as = 'admin') => call(`/api/assessments/${id}`, { method: 'PATCH', body, as });
  const examId = imported.data.assessment.id;
  assert.strictEqual((await edit(examId, { title: 'x' }, 'ani')).status, 403);
  const edited = await edit(examId, { title: 'Judul Baru', durationMinutes: '50' });
  assert.deepStrictEqual([edited.data.assessment.title, edited.data.assessment.durationMinutes], ['Judul Baru', 50]);
  assert.strictEqual((await edit(examId, { title: ' ' })).status, 422);
  assert.strictEqual((await edit(examId, { durationMinutes: 0 })).status, 422);
  assert.strictEqual((await edit(assessmentId, { durationMinutes: 40 })).status, 409, 'exam with scores keeps its duration');
  assert.strictEqual((await edit(assessmentId, { title: 'Ganti Judul', durationMinutes: 30 })).status, 200);
  assert.strictEqual((await edit(practiceId, { durationMinutes: 40 })).status, 200, 'practice duration stays editable');

  // Hapus asesmen: yang sudah punya nilai diarsipkan, yang belum dihapus.
  const newAssessment = async () => (await call('/api/assessments', { method: 'POST', as: 'admin', body: { classId: 'c1', reviewed: true, config: timerConfig } })).data.assessment.id;
  const remove = (id, as = 'admin') => call(`/api/assessments/${id}`, { method: 'DELETE', as });
  assert.strictEqual((await remove(assessmentId, 'ani')).status, 403, 'student cannot delete assessments');
  assert.deepStrictEqual((await remove(assessmentId)).data, { archived: true }, 'assessment with a score is archived even if not everyone submitted');
  assert.strictEqual((await call(`/api/assessments/${assessmentId}`, { as: 'admin' })).data.assessment.status, 'archived');
  assert.strictEqual((await call(`/api/assessments/${assessmentId}/results`, { as: 'admin' })).status, 200, 'admin keeps archived results');
  assert.strictEqual((await call(`/api/assessments/${assessmentId}/publish`, { method: 'POST', body: { published: true }, as: 'admin' })).status, 404);
  assert.ok(!(await call('/api/student/assessments', { as: 'ani' })).data.assessments.some((a) => a.id === assessmentId), 'student does not see archive');
  assert.strictEqual((await call(`/api/student/assessment/${assessmentId}`, { as: 'ani' })).status, 404);

  assert.strictEqual((await call('/api/teachers', { method: 'POST', as: 'admin', body: { username: 'guru.arsip', name: 'Guru', pin: '123456', assignments: [{ classId: 'c1', subject: 'MAT' }] } })).status, 201);
  assert.strictEqual((await call('/api/login', { method: 'POST', body: { identifier: 'guru.arsip', credential: '123456' }, as: 'guru' })).status, 200);
  assert.ok(!(await call('/api/assessments', { as: 'guru' })).data.assessments.some((a) => a.id === assessmentId), 'teacher does not see archive');
  assert.strictEqual((await call(`/api/assessments/${assessmentId}`, { as: 'guru' })).status, 404);
  assert.strictEqual((await call(`/api/assessments/${assessmentId}/results`, { as: 'guru' })).status, 404);

  // Arsip hanya bisa dibuang admin dengan kata SETUJU.
  const purge = (body, as = 'admin') => call(`/api/assessments/${assessmentId}`, { method: 'DELETE', body, as });
  assert.strictEqual((await purge({ confirm: 'SETUJU' }, 'guru')).status, 403);
  assert.strictEqual((await purge({})).status, 400);
  assert.strictEqual((await purge({ confirm: 'setuju' })).status, 400);
  assert.strictEqual((await call(`/api/assessments/${assessmentId}/results`, { as: 'admin' })).status, 200, 'rejected confirmation keeps the archive');
  assert.deepStrictEqual((await purge({ confirm: 'SETUJU' })).data, { deleted: true });
  assert.strictEqual((await call(`/api/assessments/${assessmentId}`, { as: 'admin' })).status, 404);
  assert.strictEqual((await call(`/api/assessments/${assessmentId}/results`, { as: 'admin' })).status, 404);

  const unused = await newAssessment();
  assert.strictEqual((await remove(unused, 'guru')).status, 403, 'teacher cannot delete assessments');
  assert.deepStrictEqual((await remove(unused)).data, { deleted: true });
  assert.strictEqual((await call(`/api/assessments/${unused}`, { as: 'admin' })).status, 404);

  const inProgress = await newAssessment();
  const inProgressToken = await call(`/api/assessments/${inProgress}/access-token`, { method: 'POST', body: { generate: true }, as: 'admin' });
  assert.strictEqual(inProgressToken.status, 201, 'admin can prepare a token for a second Try Out');
  await call(`/api/assessments/${inProgress}/publish`, { method: 'POST', body: { published: true }, as: 'admin' });
  assert.strictEqual((await call(`/api/student/assessment/${inProgress}/start`, { method: 'POST', body: { token: inProgressToken.data.token }, as: 'ani' })).status, 200);
  assert.deepStrictEqual((await remove(inProgress)).data, { deleted: true }, 'assessment only in progress has no score, so it is deleted');
  assert.strictEqual((await call(`/api/student/assessment/${inProgress}`, { method: 'POST', body: { responses: { 'Q-1': ['A'] } }, as: 'ani' })).status, 404,
    'submit after deletion is rejected');

  assert.strictEqual((await call('/api/student/quizzes', { as: 'admin' })).status, 403, 'admin is not a student');
  assert.strictEqual((await call('/api/quiz/q1/publish', { method: 'POST', body: { published: false }, as: 'ani' })).status, 403, 'student cannot publish');

  const attempts = await call('/api/quiz-attempts?quizId=q1', { as: 'admin' });
  assert.strictEqual(attempts.status, 200);
  assert.ok(attempts.data.attempts.some((a) => a.name === 'Ani' && a.clientScore === 88 && a.score === null), 'admin sees the submission, client score is not trusted');

  const editState = await call('/api/data', { as: 'admin' });
  editState.data.quizzes.find((item) => item.id === 'q1').title = 'Pecahan Diperbarui';
  assert.strictEqual((await call('/api/data', { method: 'PUT', body: editState.data, as: 'admin' })).status, 200,
    'admin may edit an existing quiz through the save-to-server workflow');
  const afterEdit = await call('/api/data', { as: 'admin' });
  assert.strictEqual(afterEdit.data.quizzes.find((item) => item.id === 'q1').title, 'Pecahan Diperbarui');

  assert.strictEqual((await call('/api/quiz/q1/archive', { method: 'POST', body: {}, as: 'admin' })).status, 404,
    'archive endpoint is removed; quiz status is managed directly');

  const adminPreview = await call('/api/quiz/q1/preview', { as: 'admin' });
  assert.strictEqual(adminPreview.status, 200, 'admin can preview a quiz and its HTML');
  assert.ok(adminPreview.data.html.includes('pecahan'));

  const generated = await call('/api/quiz/q1/token', { method: 'POST', body: { studentIds: ['s2'] }, as: 'admin' });
  assert.strictEqual(generated.status, 201, 'admin can issue a public access token before deleting a quiz');
  const publicToken = generated.data.tokens[0].token;
  assert.strictEqual((await call('/api/quiz/q1', { method: 'DELETE', as: 'ani' })).status, 403, 'students cannot delete quizzes');

  const deleted = await call('/api/quiz/q1', { method: 'DELETE', as: 'admin' });
  assert.strictEqual(deleted.status, 200, 'admin can permanently delete a quiz');
  assert.ok(deleted.data.removedAttempts >= 1, 'delete removes submitted attempts');
  assert.ok(deleted.data.revokedTokens >= 1, 'delete revokes quiz access tokens');
  const afterDelete = await call('/api/data', { as: 'admin' });
  assert.ok(!afterDelete.data.quizzes.some((item) => item.id === 'q1'), 'deleted quiz is removed from app state');
  assert.ok(afterDelete.data.quizzes.every((item) => !Object.hasOwn(item, 'archivedAt')), 'quiz records no longer carry archive metadata');
  assert.strictEqual((await call('/api/quiz/q1/html', { as: 'admin' })).status, 404, 'delete removes the stored HTML source');
  assert.strictEqual((await call('/api/quiz-attempts?quizId=q1', { as: 'admin' })).status, 404, 'delete removes access to quiz attempt history');
  assert.strictEqual((await call('/api/token/' + publicToken)).status, 401, 'delete invalidates outstanding tokens');
  assert.strictEqual((await call('/api/student/quiz/q1', { as: 'ani' })).status, 404, 'deleted quiz cannot be opened by a stale student link');

  const removeQ2FromState = await call('/api/data', { as: 'admin' });
  removeQ2FromState.data.quizzes = removeQ2FromState.data.quizzes.filter((item) => item.id !== 'q2');
  assert.strictEqual((await call('/api/data', { method: 'PUT', body: removeQ2FromState.data, as: 'admin' })).status, 200);
  const afterStateDelete = await call('/api/data', { as: 'admin' });
  assert.ok(!afterStateDelete.data.quizzes.some((item) => item.id === 'q2'), 'removing a quiz through admin state save is a hard delete, not an archive');


  assert.strictEqual((await call('/api/logout', { as: 'ani' })).status, 200);
  cookies.student = '';
  assert.strictEqual((await call('/api/student/quizzes', { as: 'ani' })).status, 403, 'logged out');

  console.log('self-check passed: roles, roster login, quiz publishing, submissions');
  server.close();
})().catch((error) => { console.error('self-check failed:', error.message); server.close(); process.exit(1); });
