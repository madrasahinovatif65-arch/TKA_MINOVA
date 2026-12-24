'use strict';
// Checks the served pages/assets and the auth-gated endpoints against a running
// local server. Usage: node test/pages.selfcheck.js [baseUrl]
const assert = require('node:assert');
const base = process.argv[2] || 'http://127.0.0.1:3055';

(async () => {
  const pages = ['/', '/join', '/join/123456'];
  let homeHtml = '';
  for (const page of pages) {
    const res = await fetch(base + page);
    assert.strictEqual(res.status, 200, page + ' serves');
    const html = await res.text();
    if (page === '/') homeHtml = html;
    for (const id of ['login-page', 'student-home', 'admin-shell']) {
      assert.ok(html.includes('id="' + id + '"'), page + ' includes #' + id);
    }
    assert.ok(!/join-card|join-duration/.test(html), page + ' has no legacy join markup');
  }
  assert.ok(homeHtml.includes('id="form-login"'), 'one combined login form');
  assert.ok(!/data-auth-tab|form-access-token|form-join-live/.test(homeHtml), 'no login tabs or token/live login forms');

  for (const asset of ['/styles.css', '/join.css', '/mobile.css', '/auth.css', '/app.js']) {
    const res = await fetch(base + asset);
    assert.strictEqual(res.status, 200, asset + ' serves');
  }

  const anon = await fetch(base + '/api/data');
  assert.strictEqual(anon.status, 401, 'app state requires login');

  const studentQuizzes = await fetch(base + '/api/student/quizzes');
  assert.strictEqual(studentQuizzes.status, 403, 'quiz list is student-only');

  console.log('self-check passed: pages, assets, endpoint gating');
})().catch((error) => { console.error('self-check failed:', error.message); process.exit(1); });
