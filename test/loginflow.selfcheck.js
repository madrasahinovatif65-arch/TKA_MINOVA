'use strict';
// Login flow over HTTP with a cookie jar, against a running local server.
// Usage: node test/loginflow.selfcheck.js [baseUrl] [adminPassword] [adminUsername]
const assert = require('node:assert');
const base = process.argv[2] || 'http://127.0.0.1:3055';
const adminBootstrapCredential = process.argv[3] || 'admin';
const adminUsername = process.argv[4] || process.env.ADMIN_USERNAME || 'admin';

function client() {
  let jar = '';
  return async function call(path, { method = 'GET', body } = {}) {
    const headers = {};
    if (body) headers['Content-Type'] = 'application/json';
    if (jar) headers.Cookie = jar;
    const res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
    const set = res.headers.get('set-cookie');
    if (set) jar = set.split(';')[0];
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { status: res.status, data, setCookie: set || '' };
  };
}

(async () => {
  // --- anonymous ---
  const anon = client();
  assert.strictEqual((await anon('/api/me')).status, 401, 'anonymous has no session');
  assert.strictEqual((await anon('/api/data')).status, 401, 'anonymous cannot read teacher data');

  // --- admin ---
  const admin = client();
  const badAdmin = await admin('/api/login', { method: 'POST', body: { identifier: adminUsername, credential: 'salah-sekali' } });
  assert.strictEqual(badAdmin.status, 401, 'wrong admin password rejected');

  const initialized = await admin('/api/admin/pin/initialize', { method: 'POST', body: { currentCredential: adminBootstrapCredential, pin: '87654321' } });
  assert.strictEqual(initialized.status, 200, 'admin PIN initialized');
  const okAdmin = await admin('/api/login', { method: 'POST', body: { identifier: adminUsername, credential: '87654321' } });
  assert.strictEqual(okAdmin.status, 200, 'admin login works');
  assert.strictEqual(okAdmin.data.success, true);
  assert.strictEqual(okAdmin.data.data.role, 'admin');
  assert.strictEqual((await admin('/api/me')).data.role, 'admin');
  assert.ok(okAdmin.setCookie.includes('HttpOnly'), 'session cookie is HttpOnly');

  const state = await admin('/api/data');
  assert.strictEqual(state.status, 200, 'admin reads app state');
  const data = state.data.classes ? state.data : { classes: [], quizzes: [], sessions: [], grades: [] };
  const classId = 'kelas-uji-' + Date.now();
  const studentId = 'siswa-uji-' + Date.now();
  data.classes = (data.classes || []).concat([{
    id: classId, name: 'Kelas Uji', subject: 'Matematika', grade: '6', year: '2026/2027',
    students: [{ id: studentId, name: 'Ani Uji', number: 1, pin: '1234' }],
  }]);
  data.quizzes = (data.quizzes || []).concat([{
    id: 'kuis-' + Date.now(), classId, title: 'Kuis Uji', duration: 15, date: '2026-12-12',
    html: '<html><body>soal</body></html>', published: false,
  }]);
  assert.strictEqual((await admin('/api/data', { method: 'PUT', body: data })).status, 200, 'admin writes app state');

  const quizId = data.quizzes[data.quizzes.length - 1].id;
  assert.strictEqual((await admin('/api/quiz/' + quizId + '/publish', { method: 'POST', body: { published: true } })).status, 200, 'admin publishes quiz');

  // --- student ---
  const student = client();
  assert.strictEqual((await student('/api/login', { method: 'POST', body: { identifier: studentId, credential: '0000' } })).status, 401, 'wrong PIN rejected');
  assert.strictEqual((await student('/api/login', { method: 'POST', body: { identifier: 'unknown-student', credential: '1234' } })).status, 401, 'unknown ID rejected');
  const okStudent = await student('/api/login', { method: 'POST', body: { identifier: studentId, credential: '1234' } });
  assert.strictEqual(okStudent.status, 200, 'student login works');
  assert.strictEqual(okStudent.data.data.name, 'Ani Uji');

  assert.strictEqual((await student('/api/data')).status, 403, 'student cannot read teacher data');

  const list = await student('/api/student/quizzes');
  assert.strictEqual(list.status, 200);
  assert.deepStrictEqual(list.data.quizzes.map((q) => q.title), ['Kuis Uji'], 'student sees the published quiz');
  assert.strictEqual(list.data.quizzes[0].submitted, false);

  const detail = await student('/api/student/quiz/' + quizId);
  assert.strictEqual(detail.status, 200);
  assert.ok(detail.data.html.includes('soal'));

  assert.strictEqual((await student('/api/student/quiz/' + quizId, { method: 'POST', body: { answer: 'jawaban', score: 91 } })).status, 201);
  assert.strictEqual((await student('/api/student/quizzes')).data.quizzes[0].submitted, true, 'submission reflected');

  const attempts = await admin('/api/quiz-attempts?quizId=' + quizId);
  assert.strictEqual(attempts.status, 200, 'admin sees results');
  assert.ok(attempts.data.attempts.some((a) => a.name === 'Ani Uji' && a.clientScore === 91 && a.score === null));

  // --- logout ---
  assert.strictEqual((await student('/api/logout', { method: 'POST' })).status, 200);
  // The jar now holds an expired cookie value; a cleared cookie must not authenticate.
  student.jar = '';
  assert.strictEqual((await student('/api/student/quizzes')).status, 403, 'logged out cannot list quizzes');

  console.log('self-check passed: admin/student login, gating, publish, submission');
})().catch((error) => { console.error('self-check failed:', error.message); process.exit(1); });
