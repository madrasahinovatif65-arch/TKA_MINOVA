'use strict';
{
  const assert = require('node:assert/strict');
  const { masteryZone } = require('../api/_recap');
  assert.deepEqual([masteryZone(0, 0), masteryZone(49.99, 100), masteryZone(50, 100), masteryZone(79.99, 100), masteryZone(80, 100)],
    [null, 'red', 'yellow', 'yellow', 'green']);
  assert.match(require('../recap').masteryZoneBadge('yellow'), /Zona Kuning/);
}
// Rekap, penyatuan absensi, dan .docx. Run: node test/recap.selfcheck.js (penyimpanan in-memory)
process.env.SESSION_SECRET = 'selfcheck-secret';
process.env.ADMIN_USERNAME = 'kepala';
process.env.ADMIN_PASSWORD = 'rahasia-admin';
process.env.PIN_PEPPER = 'selfcheck-pin-pepper';
delete process.env.FIREBASE_SERVICE_ACCOUNT;
delete process.env.FIREBASE_PROJECT_ID;

const assert = require('node:assert');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const recap = require('../api/_recap');
const ui = require('../recap.js');
const handler = require('../api/index.js');

// ---- fungsi murni
const klass = { name: 'Kelas 6A', students: [{ id: 'b', name: 'Budi', number: 2 }, { id: 'a', name: 'Ani', number: 1 }] };
const attendance = recap.attendanceReport({ klass, subject: 'MAT', month: '2026-12', today: '2026-12-30', sessions: [
  { id: '2', date: '2026-12-08', records: [{ studentId: 'a', status: 'sick' }] },
  { id: '1', date: '2026-12-01', records: [{ studentId: 'a', status: 'late' }, { studentId: 'b', status: 'pending' }] },
] });
assert.deepEqual(attendance.sections[0].rows, [[1, 'Ani', 'T', 'S', 1, 1, '-', '-', 2, '50%'], [2, 'Budi', '-', '-', '-', '-', '-', '-', '-', '-']]);
assert.equal(attendance.lines[0], 'Tahun Pelajaran 2026/2027 Semester Ganjil');
assert.equal(attendance.lines[1], 'Periode: 1 Desember 2026 s.d. 30 Desember 2026');
assert.equal(recap.schoolTerm('2027-02-01'), 'Tahun Pelajaran 2026/2027 Semester Genap');
const at = Date.parse('2026-12-02T03:00:00Z');
const grades = recap.gradeReport({ klass, subject: 'MAT', from: '2026-07-01', to: '2026-12-31', today: '2026-12-30', others: [], results: [
  { studentId: 'a', assessmentId: 'e1', title: 'UH 1', contentType: 'EXAM', score: 80, submittedAt: at },
  { studentId: 'a', assessmentId: 'e2', title: 'UH 2', contentType: 'EXAM', score: 85, submittedAt: at + 1 },
  { studentId: 'b', assessmentId: 'p1', title: 'Latihan 1', contentType: 'PRACTICE', score: 90, submittedAt: at },
] });
assert.deepEqual(grades.sections.map((s) => s.label), ['NILAI UJIAN', 'NILAI LATIHAN (NILAI TERBAIK)']);
assert.deepEqual(grades.sections[0].rows, [[1, 'Ani', 80, 85, '82,5'], [2, 'Budi', '-', '-', '-']]);

// ---- .docx: zip berisi dokumen, logo, dan teks ter-escape
const logo = new Uint8Array(fs.readFileSync(path.join(__dirname, '..', 'logo-mi.png')));
const file = Buffer.from(ui.docx({ ...grades, title: 'A <&> B' }, { staffName: 'Staf', headName: '' }, logo));
assert.equal(file.readUInt32LE(0), 0x04034b50);
assert.equal(file.readUInt32LE(file.length - 22), 0x06054b50);
assert.ok(file.includes('A &lt;&amp;&gt; B') && file.includes('word/media/logo.png') && file.includes('MI Miftahul Khoir 1 Karangrejo'));

// ---- API: absensi satu penyimpanan, akses rekap
const server = http.createServer(handler);
const cookies = {};
async function call(url, { method = 'GET', body, as } = {}) {
  const res = await fetch(`http://127.0.0.1:${server.address().port}${url}`, {
    method, body: body ? JSON.stringify(body) : undefined,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookies[as] ? { Cookie: cookies[as] } : {}) },
  });
  const cookie = res.headers.get('set-cookie');
  if (cookie && as) cookies[as] = cookie.split(';')[0];
  return { status: res.status, data: await res.json() };
}

(async () => {
  await new Promise((resolve) => server.listen(0, resolve));
  await call('/api/admin/pin/initialize', { method: 'POST', body: { currentCredential: 'rahasia-admin', pin: '87654321' } });
  await call('/api/login', { method: 'POST', body: { identifier: 'kepala', credential: '87654321' }, as: 'admin' });
  const state = { classes: [{ id: 'c1', name: '6A', subject: 'Matematika', students: [{ id: 's1', name: 'Ani', number: 1, pin: '1234' }] }], quizzes: [], grades: [] };
  assert.equal((await call('/api/data', { method: 'PUT', body: state, as: 'admin' })).status, 200);
  assert.equal((await call('/api/data', { method: 'PUT', body: { ...state, sessions: [{ id: 'x' }] }, as: 'admin' })).status, 409, 'tab lama ditolak');

  const base = '/api/teacher/attendance/sessions';
  const created = await call(base, { method: 'POST', body: { classId: 'c1', subject: 'MAT', date: '2026-12-01', topic: 'Pecahan', allPresent: true }, as: 'admin' });
  assert.equal(created.status, 201);
  const id = created.data.session.id;
  assert.equal(created.data.session.students[0].attendance.status, 'present');

  await call('/api/teachers', { method: 'POST', body: { name: 'Sari', username: 'bu.sari', pin: '123456', assignments: [{ classId: 'c1', subject: 'IND' }], subjects: ['IND'], classIds: ['c1'] }, as: 'admin' });
  assert.equal((await call('/api/login', { method: 'POST', body: { identifier: 'bu.sari', credential: '123456' }, as: 'guru' })).status, 200);
  assert.equal((await call(`${base}/${id}`, { method: 'DELETE', as: 'guru' })).status, 404);
  assert.equal((await call('/api/recap/attendance?classId=c1&subject=MAT&month=2026-12', { as: 'guru' })).status, 403, 'guru hanya mapel sendiri');
  const own = await call('/api/recap/attendance?classId=c1&subject=IND&month=2026-12', { as: 'guru' });
  assert.equal(own.status, 200);
  assert.equal(own.data.signers, undefined);
  assert.equal((await call('/api/recap/results', { as: 'guru' })).status, 403);
  assert.equal((await call('/api/recap/signers', { method: 'PUT', body: {}, as: 'guru' })).status, 403);

  await call('/api/recap/signers', { method: 'PUT', body: { staffName: 'Staf A', headName: 'Kepala B' }, as: 'admin' });
  const report = await call('/api/recap/attendance?classId=c1&subject=MAT&month=2026-12', { as: 'admin' });
  assert.equal(report.data.signers.headName, 'Kepala B');
  assert.equal(report.data.report.sections[0].rows[0].at(-1), '100%');
  assert.equal((await call('/api/recap/grades?classId=c1&subject=MAT&from=2026-07-01&to=2026-12-31', { as: 'admin' })).status, 200);
  assert.equal((await call(`${base}/${id}`, { method: 'PATCH', body: { subject: 'IND', date: '2026-12-02', topic: 'Baru' }, as: 'admin' })).status, 200);
  assert.equal((await call(`${base}/${id}`, { method: 'DELETE', as: 'admin' })).status, 200);
  assert.equal((await call(base, { as: 'admin' })).data.sessions.length, 0);

  // Data absensi lama di dokumen state dipindahkan sekali, lalu terlihat lewat API yang sama.
  const moved = recap.fromLegacySession({ id: 'old1', classId: 'c1', date: '2026-12-05', topic: 'Lama', records: { s1: { status: 'I', note: 'acara' } } }, state.classes[0], 'att_x');
  assert.equal(moved.record.subject, 'MAT');
  assert.deepEqual([moved.rows[0].status, moved.rows[0].note, moved.rows[0].studentName], ['excused', 'acara', 'Ani']);
  server.close();
  console.log('self-check passed: recap tables, docx, unified attendance, and recap access');
})().catch((error) => { console.error(error); process.exit(1); });
