'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));

assert.match(html, /id="assessment-runner-nav-open"[^>]*aria-haspopup="dialog"/,
  'question list is represented by a compact popup trigger');
assert.match(html, /id="modal-assessment-question-nav"[^>]*role="dialog"[^>]*aria-modal="true"/,
  'question navigation popup is an accessible dialog');
assert.match(html, /id="assessment-runner-nav" class="q-nav-grid assessment-nav assessment-nav-popup"/,
  'question shortcuts are rendered inside the popup');
assert.match(html, /id="assessment-runner-header-toggle"[^>]*aria-expanded="false"[^>]*aria-controls="assessment-runner-meta"/,
  'header details start collapsed with an accessible toggle');
assert.match(app, /assessment-runner-header-toggle').addEventListener('click'/,
  'header can be expanded and collapsed');
assert.match(app, /assessment-runner-nav-open').addEventListener('click'/,
  'question popup can be opened');
assert.match(app, /closeModal\('modal-assessment-question-nav'\);\s*renderAssessmentQuestion\(\);/,
  'selecting a question closes the popup and renders the selected question');
assert.match(app, /assessment-runner-nav-open')\.textContent = `Daftar Soal · ${answered}/${assessment\.questions\.length}`/,
  'popup shortcut reports answered progress');
assert.match(css, /\.assessment-layout \{ display:grid; grid-template-columns:minmax\(0,1fr\)/,
  'question card uses full width after removing the permanent sidebar');
assert.match(css, /\.assessment-nav-popup/,
  'popup question grid has dedicated responsive styling');
assert.ok(pkg.scripts.test.includes('student-assessment-navigation.selfcheck.js'),
  'navigation self-check is included in npm test');

console.log('student-assessment-navigation.selfcheck: PASS');
