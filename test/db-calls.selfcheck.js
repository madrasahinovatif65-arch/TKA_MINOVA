'use strict';
// Menjaga agar muat/simpan data admin tidak kembali membaca database per murid.
const assert = require('node:assert/strict');
process.env.FIREBASE_PROJECT_ID = 'fake';
process.env.ADMIN_PASSWORD = 'demo-admin-pass';
const store = require('../api/_firestore.js');
const docs = new Map();
let calls = 0, active = 0, peak = 0;
const copy = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
const list = (key) => [...docs].filter(([p]) => p.startsWith(key + '/') && !p.slice(key.length + 1).includes('/'));
store.getJson = async (key) => { calls++; return copy(docs.get(key)); };
store.setJson = async (key, value) => {
  calls++; peak = Math.max(peak, ++active);
  await new Promise((resolve) => setImmediate(resolve));
  docs.set(key, copy(value)); active--;
};
store.createJson = async (key, value) => { calls++; if (docs.has(key)) { const e = Error('exists'); e.status = 409; throw e; } docs.set(key, copy(value)); };
store.deleteJson = async (key) => { calls++; docs.delete(key); };
store.listAllJson = async (key) => { calls++; return list(key).map(([path, value]) => ({ path, value: copy(value) })); };
store.listEntries = async (key) => (await store.listAllJson(key)).map((x) => ({ id: x.path.split('/').at(-1), value: x.value }));
const handler = require('../api/index.js');

async function call(method, url, body, cookie) {
  const req = { method, url, body, headers: { 'x-real-ip': '192.0.2.1', ...(cookie ? { cookie } : {}) } };
  const res = { writeHead(status, headers) { this.status = status; this.headers = headers; }, end(value) { this.body = value; } };
  calls = 0;
  await handler(req, res);
  return { status: res.status, calls, cookie: String(res.headers['Set-Cookie'] || '').split(';')[0], data: JSON.parse(res.body || '{}') };
}

(async () => {
  await call('POST', '/api/admin/pin/initialize', { currentCredential: 'demo-admin-pass', pin: '12345678' });
  const { cookie } = await call('POST', '/api/login', { identifier: 'admin', credential: '12345678' });
  const students = Array.from({ length: 50 }, (_, i) => ({ id: 'murid' + i, name: 'M' + i, number: i + 1, pin: '1234' }));
  const roster = students.map(({ pin, ...student }) => student);
  const stateWith = (list) => ({ classes: [{ id: 'k6', name: '6A', students: list }], sessions: [], quizzes: [], grades: [] });
  assert.equal((await call('PUT', '/api/data', stateWith(students), cookie)).status, 200);

  // PIN baru untuk banyak murid ditulis bersamaan, maksimal 20.
  peak = 0;
  // Rotasi PIN memaksa 50 kredensial ditulis ulang; payload identik hanya menguji simpan state.
  const rotatedStudents = students.map((student) => ({ ...student, pin: '5678' }));
  assert.equal((await call('PUT', '/api/data', stateWith(rotatedStudents), cookie)).status, 200);
  assert.ok(peak > 1 && peak <= 20, 'tulis PIN bersamaan: ' + peak);

  const load = await call('GET', '/api/data', null, cookie);
  assert.ok(load.calls <= 4, 'muat data memakai ' + load.calls + ' panggilan');
  assert.ok(load.data.classes[0].students.every((s) => s.pinConfigured && !('pin' in s)));

  const save = await call('PUT', '/api/data', stateWith(roster), cookie);
  assert.equal(save.status, 200);
  assert.ok(save.calls <= 6, 'simpan data memakai ' + save.calls + ' panggilan');

  // PIN lama di data aplikasi tetap dipindahkan, dan hanya untuk murid yang masih memilikinya.
  const legacy = stateWith([...roster, { id: 'lama', name: 'Lama', number: 51, pin: '4321' }]);
  docs.set('app/state', legacy);
  const migrated = await call('GET', '/api/data', null, cookie);
  assert.equal(migrated.data.classes[0].students.at(-1).pinConfigured, true);
  assert.equal(docs.get('app/state').classes[0].students.at(-1).pin, undefined);
  assert.equal((await call('POST', '/api/login', { identifier: 'lama', credential: '4321' })).status, 200);
  console.log('self-check passed: admin load/save database calls do not grow with roster size');
})().catch((error) => { console.error(error); process.exit(1); });
