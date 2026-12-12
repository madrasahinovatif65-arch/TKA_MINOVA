'use strict';
// Checks the served pages/assets and the auth-gated endpoints against a running
// local server. Usage: node test/pages.selfcheck.js [baseUrl]
const assert = require('node:assert');
const base = process.argv[2] || 'http://127.0.0.1:3055';

(async () => {
  const pages = ['/', '/join', '/join/123456'];
  for (const page of pages) {
    const res = await fetch(base + page);
    assert.strictEqual(res.status, 200, page + ' serves');
    const html = await res.text();
    for (const id of ['login-page', 'student-home', 'admin-shell']) {
      assert.ok(html.includes('id="' + id + '"'), page + ' includes #' + id);
    }
    assert.ok(!/join-card|join-duration/.test(html), page + ' has no legacy join markup');
  }

  for (const asset of ['/styles.css', '/join.css', '/mobile.css', '/auth.css', '/app.js']) {
    const res = await fetch(base + asset);
    assert.strictEqual(res.status, 200, asset + ' serves');
  }

  const anon = await fetch(base + '/api/data');
  assert.strictEqual(anon.status, 401, 'app state requires login');

  const classes = await fetch(base + '/api/classes');
  assert.strictEqual(classes.status, 200, '/api/classes is public for the login form');
  const payload = await classes.json();
  assert.ok(Array.isArray(payload.classes), 'class list shape');
  for (const c of payload.classes) {
    assert.ok(c.id && c.name, 'class has id and name');
    assert.strictEqual(c.students === undefined || typeof c.students === 'number', true, 'no student objects leak');
  }

  const studentQuizzes = await fetch(base + '/api/student/quizzes');
  assert.strictEqual(studentQuizzes.status, 403, 'quiz list is student-only');

  console.log('self-check passed: pages, assets, endpoint gating');
})().catch((error) => { console.error('self-check failed:', error.message); process.exit(1); });
