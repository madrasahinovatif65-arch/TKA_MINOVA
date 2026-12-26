'use strict';
const assert = require('node:assert/strict');
const { hashPin, verifyPin, normalizeAssignments, canAccess } = require('../api/_teacher-auth');
(async () => {
  const hash = await hashPin('001234');
  assert.notEqual(hash, '001234');
  assert.equal(await verifyPin('001234', hash), true, 'leading zero is preserved in teacher PIN');
  assert.equal(await verifyPin('654321', hash), false);
  assert.equal(await verifyPin('1234', hash), false, 'teacher PIN must have six digits');
  const assignments = normalizeAssignments([{ classId: 'kelas-6a', subject: 'IND' }, { classId: 'kelas-6b', subject: 'MAT' }],
    [{ id: 'kelas-6a' }, { id: 'kelas-6b' }]);
  const teacher = { active: true, assignments };
  assert.equal(canAccess(teacher, { classId: 'kelas-6a', subject: 'IND' }), true);
  assert.equal(canAccess(teacher, { classId: 'kelas-6a', subject: 'MAT' }), false);
  assert.equal(canAccess({ ...teacher, active: false }, { classId: 'kelas-6a', subject: 'IND' }), false);
  assert.throws(() => normalizeAssignments([{ classId: 'kelas-x', subject: 'IND' }], [{ id: 'kelas-6a' }]));
  assert.throws(() => normalizeAssignments([{ classId: 'kelas-6a', subject: 'SCI' }], [{ id: 'kelas-6a' }]));
  console.log('self-check passed: teacher password hashing and assignment authorization');
})().catch((error) => { console.error(error); process.exitCode = 1; });
