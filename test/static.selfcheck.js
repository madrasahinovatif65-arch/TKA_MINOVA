'use strict';
// The local server must serve the frontend and nothing else from the project folder.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const handler = require('../server');

const status = (url) => new Promise((resolve) => {
  let code;
  handler({ url }, { writeHead(value) { code = value; }, end() { resolve(code); } });
});

(async () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /id="btn-toggle-admin-pin-setup"[^>]*class="[^"]*\\bhidden\\b/,
    'one-time admin activation control is hidden until the API confirms it is needed');
  const overviewStart = html.indexOf('id="section-overview"');
  const securityCard = html.indexOf('class="card admin-security-card"');
  const overviewEnd = html.indexOf('<!-- ================= SECTION: CLASSES & STUDENTS ================= -->');
  assert.ok(securityCard > overviewStart && securityCard < overviewEnd,
    'admin security card remains inside overview after the dashboard summary content');
  assert.ok(html.indexOf('overview-recent-sessions') < securityCard,
    'admin security card appears after the overview content grid');

  for (const url of ['/', '/join/123456', '/app.js', '/mobile.css?v=1', '/logo-mi.png']) assert.equal(await status(url), 200, url);
  for (const url of ['/.env.local', '/server.js', '/AGENTS.md', '/test/static.selfcheck.js', '/..%2f.env.local', '//server.js']) {
    assert.equal(await status(url), 404, url);
  }
  console.log('self-check passed: local server exposes only frontend files');
})();
