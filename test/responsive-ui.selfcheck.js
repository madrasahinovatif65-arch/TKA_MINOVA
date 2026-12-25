'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'mobile.css'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
for (const selector of [
  ':focus-visible', '#teacher-home .content', '#student-home .content',
  '.table-wrap', '.assessment-footer', '.quiz-grid',
  '@media (max-width: 900px)', '@media (max-width: 640px)',
  '.student-table-wrap .student-data-table', 'table-layout: fixed',
  'white-space: normal',
  '@media (max-width: 380px)', '@media (prefers-reduced-motion: reduce)'
]) assert.ok(css.includes(selector), 'responsive/accessibility rule missing: ' + selector);
assert.ok(html.includes('href="/mobile.css?v=student-table-1"'), 'mobile overrides must be versioned and loaded after base styles');
assert.ok(!/student-data-table thead\s*\{\s*display:\s*none/.test(css),
  'student table header must remain visible');
assert.ok(!/student-data-table tbody\s*\{\s*display:\s*grid/.test(css),
  'student roster must remain a table, not cards');
assert.ok(html.includes('id="teacher-home"') && html.includes('id="student-home"'),
  'teacher and student portals must retain their styling hooks');
console.log('self-check passed: responsive breakpoints, portal styles, focus visibility, and reduced motion');
