'use strict';
// The local server must serve the frontend and nothing else from the project folder.
const assert = require('node:assert/strict');
const handler = require('../server');


const fs = require('node:fs');
const path = require('node:path');
const frontendHtml = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const frontendApp = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

assert.ok(frontendHtml.includes('id="login-mode"'), 'login mode selector exists');
assert.ok(frontendHtml.includes('value="student" selected'), 'student PIN mode is the default');
assert.ok(frontendHtml.includes('inputmode="numeric" pattern="[0-9]{4}" minlength="4" maxlength="4"'), 'student PIN field requests numeric input and limits it to four digits');
assert.ok(frontendApp.includes("loginCredential.inputMode = isStudent ? 'numeric' : 'text';"), 'keyboard mode follows selected login role');
assert.ok(frontendApp.includes("raw.replace(/[^0-9]/g, '').slice(0, 4)"), 'non-numeric pasted or typed characters are filtered');
assert.ok(frontendApp.includes("if (isStudentLogin && !/^[0-9]{4}$/.test(credential))"), 'student login checks for exactly four digits');
assert.ok(frontendApp.includes("loginCredential.type = 'password';"), 'switching login modes keeps the credential masked');
assert.ok(frontendApp.includes("loginCredentialToggle.setAttribute('aria-label', isStudent ? 'Lihat PIN' : 'Lihat kata sandi');"), 'password toggle label follows login mode');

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
