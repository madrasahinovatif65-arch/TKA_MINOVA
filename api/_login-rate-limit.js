'use strict';
const crypto = require('node:crypto');
const digest = (value) => crypto.createHash('sha256').update(String(value)).digest('hex').slice(0, 40);

async function reserveLoginAttempt(db, scope, identity, options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const windowMs = Number.isInteger(options.windowMs) && options.windowMs > 0 ? options.windowMs : 15 * 60 * 1000;
  const maxAttempts = Number.isInteger(options.maxAttempts) && options.maxAttempts > 0 ? options.maxAttempts : 20;
  const collection = `loginRateLimits/${digest(scope + ':' + identity)}/attempts`;
  const entries = await db.entries(collection);
  for (const entry of entries) {
    if (!entry.value || entry.value.expiresAt <= now) await db.delete(`${collection}/${entry.id}`);
  }
  const bucket = Math.floor(now / windowMs) * windowMs;
  // Deterministic slots + Firestore exists=false writes reserve capacity atomically.
  for (let slot = 0; slot < maxAttempts; slot += 1) {
    const path = `${collection}/${bucket}-${slot}`;
    if (await db.create(path, { createdAt: now, expiresAt: bucket + windowMs })) {
      return { release: async () => db.delete(path) };
    }
  }
  return null;
}
module.exports = { reserveLoginAttempt };
