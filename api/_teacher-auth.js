'use strict';
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);
async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 200) throw new Error('Kata sandi guru minimal 8 karakter.');
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scrypt(password, salt, 64);
  return `scrypt$${salt}$${derived.toString('hex')}`;
}
async function verifyPassword(password, encoded) {
  if (typeof password !== 'string' || typeof encoded !== 'string') return false;
  const parts = encoded.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt' || !/^[a-f0-9]{32}$/.test(parts[1]) || !/^[a-f0-9]{128}$/.test(parts[2])) return false;
  const derived = await scrypt(password, parts[1], 64);
  return crypto.timingSafeEqual(derived, Buffer.from(parts[2], 'hex'));
}
function normalizeAssignments(assignments, classes) {
  if (!Array.isArray(assignments) || assignments.length < 1 || assignments.length > 30) throw new Error('Pilih minimal satu penugasan kelas dan mata pelajaran.');
  const allowed = new Set((classes || []).map((item) => item.id)), seen = new Set();
  return assignments.map((item) => {
    const classId = typeof item?.classId === 'string' ? item.classId : '';
    const subject = typeof item?.subject === 'string' ? item.subject.toUpperCase() : '';
    const key = classId + ':' + subject;
    if (!allowed.has(classId) || !['IND', 'MAT'].includes(subject) || seen.has(key)) throw new Error('Penugasan kelas atau mata pelajaran tidak valid.');
    seen.add(key); return { classId, subject };
  });
}
function canAccess(teacher, record) {
  return Boolean(teacher && teacher.active !== false && record &&
    (teacher.assignments || []).some((item) => item.classId === record.classId && item.subject === record.subject));
}
module.exports = { hashPassword, verifyPassword, normalizeAssignments, canAccess };
