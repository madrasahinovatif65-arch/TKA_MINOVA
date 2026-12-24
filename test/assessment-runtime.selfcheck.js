'use strict';
const assert = require('node:assert/strict');
const { gradeAssessment } = require('../api/_assessment-runtime');

const config = {
  questions: [
    { id: 'q1', type: 'MCQ', points: 2, options: [{ id: 'A' }, { id: 'B' }], answer: ['A'] },
    { id: 'q2', type: 'MCMA', points: 3, options: [{ id: 'A' }, { id: 'B' }, { id: 'C' }], answer: ['A', 'C'] },
    { id: 'q3', type: 'CATEGORY', points: 5, categories: [{ id: 'T' }, { id: 'F' }], statements: [
      { id: 's1', answer: 'T' }, { id: 's2', answer: 'F' },
    ] },
  ],
};
const result = gradeAssessment(config, {
  q1: 'A', q2: ['C', 'A', 'A', 'INVALID'], q3: { s1: 'T', s2: 'F', extra: 'T' },
});
assert.equal(result.earned, 10);
assert.equal(result.maximum, 10);
assert.equal(result.score, 100);
assert.deepEqual(result.results.q2.response, ['A', 'C']);
assert.deepEqual(result.results.q3.response, { s1: 'T', s2: 'F' });

const partial = gradeAssessment(config, { q1: 'B', q2: ['A'], q3: { s1: 'T' } });
assert.equal(partial.earned, 0);
assert.equal(partial.score, 0);
assert.equal(partial.results.q3.correct, false);
console.log('self-check passed: assessment server-side grading (MCQ, MCMA, CATEGORY)');
