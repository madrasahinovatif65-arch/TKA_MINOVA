'use strict';
const assert = require('node:assert/strict');
const { consumeLoginAttempt } = require('../api/_login-rate-limit');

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
    consumeLoginAttempt(db, 'account', 'guru.minova', options)));
  assert.equal(results.filter(Boolean).length, 20, 'concurrent reservations cannot exceed the configured cap');
  assert.equal(await consumeLoginAttempt(db, 'account', 'guru.minova', options), false);
  assert.equal(await consumeLoginAttempt(db, 'account', 'guru.lain', options), true, 'different accounts have separate limits');
  assert.equal(await consumeLoginAttempt(db, 'ip', '192.0.2.10', options), true, 'IP scope is independent');
  assert.equal(await consumeLoginAttempt(db, 'account', 'guru.minova', { ...options, now: 1_900_000 }), true,
    'expired windows are cleaned and can be used again');
  console.log('self-check passed: atomic login rate limit, account/IP scopes, and expiry');
})().catch((error) => { console.error(error); process.exitCode = 1; });
