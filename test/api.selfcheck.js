'use strict';
// End-to-end API check for roles, roster validation and quiz publishing.
// Run: node test/api.selfcheck.js   (uses in-memory store, no Firebase needed)
process.env.ADMIN_PASSWORD = 'rahasia-admin';
process.env.SESSION_SECRET = 'selfcheck-secret';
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
  assert.strictEqual((await call('/api/login', { method: 'POST', body: { role: 'admin', password: 'salah' } })).status, 401);
  assert.strictEqual((await call('/api/login', { method: 'POST', body: { role: 'admin', password: 'rahasia-admin' } })).status, 200);

  const admin = await call('/api/login', { method: 'POST', body: { role: 'admin', password: 'rahasia-admin' }, as: 'admin' });
  assert.strictEqual(admin.status, 200);
  assert.strictEqual((await call('/api/me', { as: 'admin' })).data.role, 'admin');

  const appState = {
    classes: [{ id: 'c1', name: 'Kelas 6A', subject: 'Matematika', students: [{ id: 's1', name: 'Ani', number: 1, pin: '1234' }, { id: 's2', name: 'Budi', number: 2, pin: '5678' }] }],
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
  const adminHtml = await call('/api/quiz/q1/html', { as: 'admin' });
  assert.strictEqual(adminHtml.status, 200);
  assert.ok(adminHtml.data.html.includes('pecahan'));
  assert.strictEqual((await call('/api/quiz/q1/html')).status, 403, 'quiz html is admin-only');

  assert.strictEqual((await call('/api/login', { method: 'POST', body: { role: 'student', classId: 'c1', number: 1, pin: '9999' } })).status, 401, 'wrong PIN rejected');
  assert.strictEqual((await call('/api/login', { method: 'POST', body: { role: 'student', classId: 'c1', number: 9, pin: '1234' } })).status, 401, 'unknown number rejected');
  assert.strictEqual((await call('/api/login', { method: 'POST', body: { role: 'student', classId: 'c1', number: 1, pin: '1234' }, as: 'ani' })).status, 200);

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
  assert.ok(quiz.data.deadline > Date.now(), 'server-side deadline returned');

  assert.strictEqual((await call('/api/student/quiz/q1', { method: 'POST', body: { answer: 'jawabanku', score: 88 }, as: 'ani' })).status, 201);
  assert.strictEqual((await call('/api/student/quiz/q1', { method: 'POST', body: { answer: 'ulang', score: 100 }, as: 'ani' })).status, 409, 'duplicate student submit rejected');
  const after = await call('/api/student/quizzes', { as: 'ani' });
  assert.strictEqual(after.data.quizzes[0].submitted, true, 'submission is reflected');

  assert.strictEqual((await call('/api/student/quizzes', { as: 'admin' })).status, 403, 'admin is not a student');
  assert.strictEqual((await call('/api/quiz/q1/publish', { method: 'POST', body: { published: false }, as: 'ani' })).status, 403, 'student cannot publish');

  const attempts = await call('/api/quiz-attempts?quizId=q1', { as: 'admin' });
  assert.strictEqual(attempts.status, 200);
  assert.ok(attempts.data.attempts.some((a) => a.name === 'Ani' && a.clientScore === 88 && a.score === null), 'admin sees the submission, client score is not trusted');

  assert.strictEqual((await call('/api/logout', { as: 'ani' })).status, 200);
  cookies.student = '';
  assert.strictEqual((await call('/api/student/quizzes', { as: 'ani' })).status, 403, 'logged out');

  console.log('self-check passed: roles, roster login, quiz publishing, submissions');
  server.close();
})().catch((error) => { console.error('self-check failed:', error.message); server.close(); process.exit(1); });
