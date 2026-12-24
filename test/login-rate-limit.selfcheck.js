'use strict';
const assert = require('node:assert/strict');
const { reserveLoginAttempt } = require('../api/_login-rate-limit');

function memoryDb() {
  const values = new Map();
  return {
    async entries(prefix) {
      return [...values.entries()].filter(([key]) => key.startsWith(prefix + '/'))
        .map(([key, value]) => ({ id: key.slice(prefix.length + 1), value }));
    },
    async create(key, value) {
      if (values.has(key)) return false;
      values.set(key, value); return true;
    },
    async delete(key) { values.delete(key); },
  };
}

(async () => {
  const db = memoryDb(), options = { now: 1_000_000, windowMs: 900_000, maxAttempts: 20 };
  const results = await Promise.all(Array.from({ length: 30 }, () =>
    reserveLoginAttempt(db, 'account', 'guru.minova', options)));
  const accepted = results.filter(Boolean);
  assert.equal(accepted.length, 20, 'concurrent reservations cannot exceed the configured cap');
  assert.equal(await reserveLoginAttempt(db, 'account', 'guru.minova', options), null);
  await accepted[0].release();
  assert.ok(await reserveLoginAttempt(db, 'account', 'guru.minova', options), 'successful login can release its reserved slot');
  assert.ok(await reserveLoginAttempt(db, 'account', 'guru.lain', options), 'different accounts have separate limits');
  assert.ok(await reserveLoginAttempt(db, 'ip', '192.0.2.10', options), 'IP scope is independent');
  assert.ok(await reserveLoginAttempt(db, 'account', 'guru.minova', { ...options, now: 1_900_000 }),
    'expired windows are cleaned and can be used again');
  console.log('self-check passed: atomic login rate limit, account/IP scopes, and expiry');
})().catch((error) => { console.error(error); process.exitCode = 1; });
