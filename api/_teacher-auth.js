'use strict';
const pinAuth = require('./_pin-auth');

async function hashPin(pin) { return pinAuth.hashPin(pin, 'teacher'); }
async function verifyPin(pin, encoded) { return pinAuth.verifyPin(pin, encoded, 'teacher'); }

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
  return Boolean(teacher && teacher.active !== false && record && (teacher.assignments || []).some((item) => item.classId === record.classId && item.subject === record.subject));
}

module.exports = { hashPin, verifyPin, normalizeAssignments, canAccess };
