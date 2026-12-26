'use strict';
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);

const PIN_LENGTHS = Object.freeze({ student: 4, teacher: 6, admin: 8 });

function isValidPin(pin, role) {
  const length = PIN_LENGTHS[role];
  return Number.isInteger(length) && typeof pin === 'string' && new RegExp('^[0-9]{' + length + '}$').test(pin);
}

function pepper() {
  const value = process.env.PIN_PEPPER;
  if (value) {
    if (process.env.VERCEL && value.length < 32) throw new Error('PIN_PEPPER harus memiliki minimal 32 karakter acak di production.');
    if (process.env.SESSION_SECRET && value === process.env.SESSION_SECRET) throw new Error('PIN_PEPPER dan SESSION_SECRET harus berbeda.');
    return value;
  }
  if (!process.env.VERCEL) return 'tka-minova-local-pin-pepper-dev-only';
  throw new Error('PIN_PEPPER wajib dikonfigurasi di production.');
}

async function hashPin(pin, role) {
  if (!isValidPin(pin, role)) throw new Error('Format PIN ' + role + ' tidak valid.');
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scrypt(pin + ':' + pepper(), salt, 64);
  return 'scrypt$' + salt + '$' + derived.toString('hex');
}

async function verifyPin(pin, encoded, role) {
  if (!isValidPin(pin, role) || typeof encoded !== 'string') return false;
  const parts = encoded.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt' || !/^[a-f0-9]{32}$/.test(parts[1]) || !/^[a-f0-9]{128}$/.test(parts[2])) return false;
  const secret = pepper();
  try {
    const derived = await scrypt(pin + ':' + secret, parts[1], 64);
    return crypto.timingSafeEqual(derived, Buffer.from(parts[2], 'hex'));
  } catch {
    return false;
  }
}

module.exports = { PIN_LENGTHS, isValidPin, hashPin, verifyPin };
