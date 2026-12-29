'use strict';
const assert = require('node:assert');
const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
const endExamAbsence = new Function(`${source.match(/function endExamAbsence[\s\S]*?\n    }\n/)[0]}; return endExamAbsence;`)();

const now = 1000000;
assert.deepStrictEqual(endExamAbsence({ awaySince: now - 999 }, now), {}, 'kurang dari 1 detik diabaikan');
let lock = {};
for (const seconds of [0, 30, 60, 180, 180]) {
  lock = endExamAbsence({ ...lock, awaySince: now - 1000 }, now);
  assert.strictEqual(lock.until - now, seconds * 1000);
}
assert.strictEqual(lock.count, 5);
console.log('self-check passed: exam lock');
