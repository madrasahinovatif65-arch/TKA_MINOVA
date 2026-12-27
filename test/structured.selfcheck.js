'use strict';
// Structured quiz mode: validation, grading, key secrecy, token flow, essay grading.
process.env.ADMIN_PASSWORD = 'rahasia-admin';
process.env.SESSION_SECRET = 'selfcheck-secret';
process.env.PIN_PEPPER = 'structured-selfcheck-pin-pepper';
delete process.env.FIREBASE_SERVICE_ACCOUNT;
delete process.env.FIREBASE_PROJECT_ID;

const assert = require('node:assert');
const http = require('node:http');
const handler = require('../api/index.js');
const quizLib = require('../api/_quiz.js');

const sampleQuiz = {
  id: 'sq1', classId: 'c1', title: 'UTS Matematika', duration: 30, date: '2026-12-21', published: true, mode: 'structured',
  questions: [
    { id: 'q1', type: 'mcq', prompt: '2+2?', options: [{ id: 'o1', text: '3' }, { id: 'o2', text: '4' }], correct: ['o2'], points: 30 },
    { id: 'q2', type: 'multi', prompt: 'Bilangan prima?', options: [{ id: 'o1', text: '2' }, { id: 'o2', text: '4' }, { id: 'o3', text: '5' }], correct: ['o1', 'o3'], points: 30 },
    { id: 'q3', type: 'short', prompt: 'Ibu kota Indonesia?', accepted: ['Jakarta', 'DKI Jakarta'], points: 20 },
    { id: 'q4', type: 'essay', prompt: 'Jelaskan pecahan.', points: 20 },
  ],
};

// --- unit: validation & grading ---
assert.strictEqual(quizLib.validateQuiz(sampleQuiz), null, 'valid quiz passes');
assert.match(quizLib.validateQuiz({ ...sampleQuiz, questions: [] }), /minimal 1 soal/);
assert.match(quizLib.validateQuiz({ ...sampleQuiz, questions: [{ ...sampleQuiz.questions[0], correct: ['o1', 'o2'] }] }), /tepat 1 kunci/);
const unit = quizLib.grade(sampleQuiz, { q1: 'o2', q2: ['o3', 'o1'], q3: '  dki   jakarta ', q4: 'isi' });
assert.strictEqual(unit.autoScore, 80);
assert.deepStrictEqual(unit.needsManual, ['q4']);
assert.strictEqual(unit.score, null, 'score stays empty until essay graded');
assert.strictEqual(quizLib.grade(sampleQuiz, { q2: ['o1'] }).autoScore, 0, 'matchCorrect: partial selection scores 0');
assert.strictEqual(quizLib.grade(sampleQuiz, { q3: 'Bandung' }).autoScore, 0);
assert.deepStrictEqual(quizLib.grade(sampleQuiz, {}, { manualScores: { q4: 10 } }).score, 10, '10/100 when only essay graded');

const server = http.createServer(handler);
const cookies = {};
async function call(path, { method = 'GET', body, as } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (as && cookies[as]) headers.Cookie = cookies[as];
  const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie && as) cookies[as] = setCookie.split(';')[0];
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

(async () => {
  await new Promise((resolve) => server.listen(0, resolve));
  const adminBootstrap = await call('/api/admin/pin/initialize', { method: 'POST', body: { currentCredential: 'rahasia-admin', pin: '87654321' } });
  assert.strictEqual(adminBootstrap.status, 200, 'admin PIN is initialized before structured quiz tests');
  const adminLogin = await call('/api/login', { method: 'POST', body: { identifier: 'admin', credential: '87654321' }, as: 'admin' });
  assert.strictEqual(adminLogin.status, 200, 'admin logs in with numeric PIN');
  const appState = {
    classes: [{ id: 'c1', name: 'Kelas 6A', subject: 'Matematika', students: [{ id: 's1', name: 'Ani', number: 1, pin: '1234' }] }],
    quizzes: [
      sampleQuiz,
      { id: 'bad1', classId: 'c1', title: 'Rusak', duration: 10, date: '2026-12-21', mode: 'structured', published: false, questions: [] },
    ],
    sessions: [], grades: [],
  };
  assert.strictEqual((await call('/api/data', { method: 'PUT', body: appState, as: 'admin' })).status, 200);
  assert.strictEqual((await call('/api/quiz/bad1/publish', { method: 'POST', body: { published: true }, as: 'admin' })).status, 400, 'invalid structured quiz cannot be published');

  await call('/api/login', { method: 'POST', body: { identifier: 's1', credential: '1234' }, as: 'ani' });
  const adminPreview = await call('/api/quiz/sq1/preview', { as: 'admin' });
  assert.strictEqual(adminPreview.status, 200, 'admin preview returns stored answer keys');
  assert.deepStrictEqual(adminPreview.data.questions[0].correct, ['o2']);
  assert.strictEqual((await call('/api/quiz/sq1/preview', { as: 'ani' })).status, 403,
    'students cannot access the admin/guru answer-key preview');

  const list = await call('/api/student/quizzes', { as: 'ani' });
  assert.deepStrictEqual(list.data.quizzes.map((q) => q.id), ['sq1'], 'structured quiz appears in student list');

  const detail = await call('/api/student/quiz/sq1', { as: 'ani' });
  assert.strictEqual(detail.status, 200);
  assert.strictEqual(detail.data.deadline, null, 'loading structured quiz must not start its timer');
  assert.strictEqual(detail.data.mode, 'structured');
  assert.strictEqual(detail.data.questions.length, 4);
  const leaked = JSON.stringify(detail.data);
  for (const secret of ['"correct"', '"accepted"']) assert.ok(!leaked.includes(secret), 'answer keys never sent to students: ' + secret);
  const quizStart = await call('/api/student/quiz/sq1/start', { method: 'POST', as: 'ani' });
  assert.strictEqual(quizStart.status, 200, 'structured quiz timer starts only on the murid explicit action');
  const detailAfterStart = await call('/api/student/quiz/sq1', { as: 'ani' });
  assert.strictEqual(detailAfterStart.data.deadline, quizStart.data.deadline);

  assert.strictEqual((await call('/api/student/quiz/sq1', { method: 'POST', body: { responses: { q1: 'o2' } }, as: 'ani' })).status, 201);
  assert.strictEqual((await call('/api/student/quiz/sq1', { method: 'POST', body: { responses: { q1: 'o2' } }, as: 'ani' })).status, 409, 'single submit enforced');

  let attempts = await call('/api/quiz-attempts?quizId=sq1', { as: 'admin' });
  let att = attempts.data.attempts[0];
  assert.strictEqual(att.clientScore, undefined);
  assert.strictEqual(att.score, null, 'essay pending keeps score empty');
  assert.strictEqual(att.autoScore, 30);
  assert.deepStrictEqual(att.needsManual, ['q4']);

  assert.strictEqual((await call('/api/quiz/sq1/attempts/s1/grade', { method: 'POST', body: { scores: { q1: 30 } }, as: 'admin' })).status, 400, 'non-essay cannot be manually graded');
  assert.strictEqual((await call('/api/quiz/sq1/attempts/s1/grade', { method: 'POST', body: { scores: { q4: 99 } }, as: 'admin' })).status, 400, 'points above item max rejected');
  assert.strictEqual((await call('/api/quiz/sq1/attempts/s1/grade', { method: 'POST', body: { scores: { q4: 15 } }, as: 'ani' })).status, 403, 'student cannot grade');
  const graded = await call('/api/quiz/sq1/attempts/s1/grade', { method: 'POST', body: { scores: { q4: 15 } }, as: 'admin' });
  assert.strictEqual(graded.status, 200);
  assert.strictEqual(graded.data.score, 45, 'auto 30 + manual 15 = 45%');
  assert.deepStrictEqual(graded.data.needsManual, []);
  attempts = await call('/api/quiz-attempts?quizId=sq1', { as: 'admin' });
  att = attempts.data.attempts[0];
  assert.strictEqual(att.scoreSource, 'manual');
  assert.strictEqual(att.scores.q4, 15);

  // token flow for a second student
  appState.classes[0].students.push({ id: 's2', name: 'Budi', number: 2, pin: '5678' });
  assert.strictEqual((await call('/api/data', { method: 'PUT', body: { ...appState, quizzes: [sampleQuiz], grades: [] }, as: 'admin' })).status, 200);
  const tokenRes = await call('/api/quiz/sq1/token', { method: 'POST', body: { studentIds: ['s2'] }, as: 'admin' });
  assert.strictEqual(tokenRes.status, 201);
  const token = tokenRes.data.tokens[0].token;
  const tokenGet = await call('/api/token/' + token);
  assert.strictEqual(tokenGet.status, 200);
  assert.strictEqual(tokenGet.data.mode, 'structured');
  assert.ok(!JSON.stringify(tokenGet.data).includes('"correct"'), 'token view hides keys');
  const tokenPost = await call('/api/token/' + token, { method: 'POST', body: { responses: { q1: 'o2', q2: ['o1', 'o3'], q3: 'Jakarta', q4: 'jawaban' } } });
  assert.strictEqual(tokenPost.status, 201);
  assert.strictEqual(tokenPost.data.attempt.score, null, 'essay pending');
  const tokenAgain = await call('/api/token/' + token, { method: 'POST', body: { responses: {} } });
  assert.strictEqual(tokenAgain.status, 409, 'token single use');

  console.log('self-check passed: structured quiz validation, grading, key secrecy, token flow');
  server.close();
})().catch((error) => { console.error('self-check failed:', error); server.close(); process.exit(1); });
