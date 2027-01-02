'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

assert.match(html, /id="modal-student-submit-confirm"[^>]*role="dialog"[^>]*aria-modal="true"/,
  'submission confirmation is an accessible modal dialog');
assert.match(html, /id="student-submit-confirm-input"[^>]*minlength="7" maxlength="7" pattern="SELESAI"/,
  'confirmation input requires the exact uppercase word');
assert.match(html, /id="btn-student-submit-confirm"[^>]*disabled/,
  'submit confirmation button starts disabled');
assert.match(html, /id="student-submit-confirm-error"[^>]*role="alert"/,
  'invalid confirmation has an accessible error message');
assert.match(app, /const typeLabel = state\.diagnosis \? 'diagnosis' : state\.assessment\?\.contentType === 'EXAM' \? 'ujian' : 'latihan'/,
  'confirmation text distinguishes diagnosis, exam and practice');
assert.match(app, /if \(!auto && !confirmed\) \{\s*openStudentSubmitConfirmation\(\);\s*return;/,
  'manual submission opens the typed confirmation before sending');
assert.match(app, /const valid = input\.value === 'SELESAI'/,
  'confirmation is case-sensitive and accepts only the exact word');
assert.match(app, /submitStudentAssessment\(false, true\)/,
  'submission proceeds only after the confirmation form succeeds');
assert.match(app, /setTimeout\(\(\) => submitStudentAssessment\(true\), 1200\)/,
  'timer expiration keeps its automatic submission flow');
assert.match(app, /if \(id === 'modal-student-submit-confirm'\)[\s\S]*?APP\.studentSubmitConfirmationId = null/,
  'closing the modal resets the pending confirmation state');
assert.doesNotMatch(app, /window\.confirm\('Kumpulkan jawaban asesmen sekarang\?'/,
  'old browser confirm dialog is removed from manual assessment submission');

console.log('self-check passed: typed SELESAI confirmation for student practice and exams');
