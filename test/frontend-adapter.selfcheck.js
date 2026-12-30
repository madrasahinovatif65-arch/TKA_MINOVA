'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const app = fs.readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
const loginHtml = fs.readFileSync(require('node:path').join(__dirname, '..', 'index.html'), 'utf8');
assert.ok(!loginHtml.includes('id="login-role"'), 'login no longer asks users to select their role');
assert.ok(!app.includes('login-role') && !app.includes('syncLoginPinMode'), 'login role is resolved by the backend, not a client selector');
assert.ok(loginHtml.includes('inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8"'), 'single login PIN field accepts the role-specific 4–8 digit range');
assert.ok(app.includes(String.raw`!/^\d{4,8}$/.test(credential)`), 'client accepts digit-only PINs in the role-specific length range');
assert.ok(loginHtml.includes('id="btn-toggle-admin-pin-setup"') && loginHtml.includes('id="admin-pin-setup"'), 'one-time admin PIN activation stays outside the everyday login form');
const context = {
  console,
  AbortController,
  TextEncoder,
  URL,
  Date,
  Math,
  Set,
  Map,
  Object,
  Array,
  String,
  Number,
  Boolean,
  RegExp,
  JSON,
  document: { addEventListener() {}, getElementById() { return null; }, querySelectorAll() { return []; } },
  window: { crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000000' }, location: { origin: 'http://localhost', pathname: '/' }, addEventListener() {} },
  navigator: {},
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  fetch() { throw new Error('fetch not expected'); },
};
vm.createContext(context);
vm.runInContext(app, context, { filename: 'app.js' });

const raw = {
  classes: [{ id: 'c1', name: 'Kelas 7A', subject: 'IPA', year: '2026/2027', students: [{ id: 's1', name: 'Siswa Satu', number: 1, pinConfigured: true }] }],
  sessions: [{ id: 'ss1', classId: 'c1', date: '2026-12-23', topic: 'Bab 1', records: { s1: { status: 'H', note: 'hadir' } } }],
  quizzes: [{
    id: 'q1', classId: 'c1', title: 'Kuis', description: 'Uji', duration: 20, published: true, mode: 'structured',
    questions: [
      { id: 'item1', type: 'mcq', prompt: '2+2?', points: 5, options: [{ id: 'a', text: '3' }, { id: 'b', text: '4' }], correct: ['b'] },
      { id: 'item2', type: 'multi', prompt: 'Pilih.', points: 5, options: [{ id: 'x', text: 'X' }, { id: 'y', text: 'Y' }], correct: ['x', 'y'] },
      { id: 'item3', type: 'short', prompt: 'Kota?', points: 5, accepted: ['Jakarta'] },
      { id: 'item4', type: 'essay', prompt: 'Jelaskan.', points: 10, rubric: 'Rubrik' },
    ],
  }],
  grades: [{ id: 'g1', classId: 'c1', studentId: 's1', quizId: 'q1', score: 80, date: '2026-12-23', note: 'OK' }],
};
const normalized = context.normalizeAdminData(raw);
assert.equal(normalized.students.length, 1);
assert.equal(normalized.students[0].pin, '', 'PIN plaintext is not returned by the backend');
assert.equal(normalized.students[0].pinConfigured, true, 'frontend receives only a PIN configured status');
assert.equal(normalized.quizzes[0].status, 'published');
assert.equal(normalized.quizzes[0].durationMinutes, 20);
assert.equal(normalized.quizzes[0].questions[0].options[1], '4');
assert.equal(normalized.quizzes[0].questions[0].correctIndex, 1);
assert.deepEqual(Array.from(normalized.quizzes[0].questions[1].correctIndices), [0, 1]);
assert.equal(normalized.quizzes[0].questions[2].acceptedAnswers[0], 'Jakarta');

const serialized = context.serializeAdminData(normalized);
assert.equal(serialized.classes[0].students[0].pin, undefined, 'ordinary data saves do not send PIN material');
normalized.students[0].pin = '0042';
assert.equal(context.serializeAdminData(normalized).classes[0].students[0].pin, '0042', 'an explicitly entered PIN is sent only for a reset');
delete normalized.students[0].pin;
assert.equal(serialized.quizzes[0].published, true);
assert.deepEqual(Array.from(serialized.quizzes[0].questions[0].correct), ['o2']);
assert.deepEqual(Array.from(serialized.quizzes[0].questions[1].correct), ['o1', 'o2']);
assert.equal(serialized.sessions, undefined, 'absensi tidak disimpan lewat state');
assert.equal(serialized.grades[0].quizId, 'q1');

const html = context.normalizeAdminData({ quizzes: [{ id: 'html1', classId: 'c1', title: 'HTML', published: true, hasHtml: true }] });
assert.equal(context.serializeAdminData(html).quizzes[0].hasHtml, true);
assert.equal(context.serializeAdminData(html).quizzes[0].html, undefined);
// Jembatan draf kuis HTML: posisi sisipan dan isian murid tidak bisa keluar dari tag script.
const bridged = context.withDraftBridge('<!DOCTYPE html><html><head><title>K</title></head><body><header></header></body></html>', { state: '</script><b>' });
assert.ok(bridged.startsWith('<!DOCTYPE html><html><head><script>'));
assert.equal(bridged.match(/<\/script>/g).length, 1);
assert.ok(context.withDraftBridge('<!doctype html><header>x</header>', {}).startsWith('<!doctype html><script>'));
console.log('self-check passed: frontend adapter preserves roster, quizzes, option keys, sessions, grades, and HTML references');
