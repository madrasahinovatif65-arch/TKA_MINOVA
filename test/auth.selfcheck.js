'use strict';
// Self-check for api/_auth.js: signing, tampering, expiry and cookie parsing.
// Run: node test/auth.selfcheck.js
const assert = require('node:assert');
process.env.SESSION_SECRET = 'test-secret-value';

const { sign, verify, readCookie, equals } = require('../api/_auth.js');

const token = sign({ role: 'admin' });
assert.ok(verify(token), 'a fresh token verifies');
assert.strictEqual(verify(token).role, 'admin');
assert.strictEqual(verify(token + 'x'), null, 'a tampered signature is rejected');

const [body, mac] = token.split('.');
const forged = Buffer.from(JSON.stringify({ role: 'admin', exp: Date.now() + 1000 })).toString('base64url');
assert.strictEqual(verify(forged + '.' + mac), null, 'a payload swapped under a valid mac is rejected');

const expired = Buffer.from(JSON.stringify({ role: 'admin', exp: Date.now() - 1 })).toString('base64url');
const crypto = require('node:crypto');
const expiredMac = crypto.createHmac('sha256', 'test-secret-value').update(expired).digest('base64url');
assert.strictEqual(verify(expired + '.' + expiredMac), null, 'an expired token is rejected');

assert.strictEqual(readCookie({ headers: { cookie: 'other=1; tka_session=abc.def; x=2' } }, 'tka_session'), 'abc.def');
assert.strictEqual(readCookie({ headers: {} }, 'tka_session'), null);
assert.ok(equals('abc', 'abc'));
assert.ok(!equals('abc', 'abd'));
assert.ok(!equals('abc', 'abcd'), 'length mismatch never throws');

console.log('self-check passed: auth sign/verify/cookie');
