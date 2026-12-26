'use strict';
// The local server must serve the frontend and nothing else from the project folder.
const assert = require('node:assert/strict');
const handler = require('../server');

const status = (url) => new Promise((resolve) => {
  let code;
  handler({ url }, { writeHead(value) { code = value; }, end() { resolve(code); } });
});

(async () => {
  for (const url of ['/', '/join/123456', '/app.js', '/mobile.css?v=1', '/logo-mi.png']) assert.equal(await status(url), 200, url);
  for (const url of ['/.env.local', '/server.js', '/AGENTS.md', '/test/static.selfcheck.js', '/..%2f.env.local', '//server.js']) {
    assert.equal(await status(url), 404, url);
  }
  console.log('self-check passed: local server exposes only frontend files');
})();
