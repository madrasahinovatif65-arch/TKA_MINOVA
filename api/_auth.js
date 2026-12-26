'use strict';
// Signed cookie tokens. No dependency: HMAC-SHA256 over a JSON payload with an
// expiry, keyed only by the independent SESSION_SECRET. Only holds role and
// roster identifiers, a credential version, and expiry — never a PIN.
const crypto = require('node:crypto');

const TTL = 8 * 60 * 60 * 1000;

function secret() {
  const value = process.env.SESSION_SECRET;
  if (value) {
    if (process.env.VERCEL && value.length < 32) throw Error('SESSION_SECRET harus memiliki minimal 32 karakter acak di production.');
    if (process.env.PIN_PEPPER && value === process.env.PIN_PEPPER) throw Error('SESSION_SECRET dan PIN_PEPPER harus berbeda.');
    return value;
  }
  // Local dev only; a deployed function must configure a real secret.
  if (!process.env.VERCEL) return 'tka-minova-local-dev-secret';
  throw Error('SESSION_SECRET must be set independently of account PINs.');
}

const encode = (value) => Buffer.from(value).toString('base64url');

function sign(payload) {
  const body = encode(JSON.stringify({ ...payload, exp: Date.now() + TTL }));
  const mac = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  return body + '.' + mac;
}

function verify(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [body, mac] = token.split('.');
  const expected = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  if (mac.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}

function readCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === name) return decodeURIComponent(part.slice(at + 1).trim());
  }
  return null;
}

function equals(a, b) {
  const left = Buffer.from(String(a ?? '')); const right = Buffer.from(String(b ?? ''));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

module.exports = { sign, verify, readCookie, equals, TTL };
