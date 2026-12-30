'use strict';
const assert = require('node:assert/strict');
const { gradeAssessment } = require('../api/_assessment-runtime');

const config = {
  questions: [
    { id: 'q1', type: 'MCQ', points: 2, options: [{ id: 'A' }, { id: 'B' }], answer: ['A'] },
    { id: 'q2', type: 'MCMA', points: 3, options: [{ id: 'A' }, { id: 'B' }, { id: 'C' }], answer: ['A', 'C'] },
    { id: 'q3', type: 'CATEGORY', points: 5, categories: [{ id: 'T' }, { id: 'F' }], statements: [
      { id: 's1', answer: 'T' }, { id: 's2', answer: 'T' }, { id: 's3', answer: 'T' },
    ] },
  ],
};
const result = gradeAssessment(config, {
  q1: 'A', q2: ['C', 'A', 'A', 'INVALID'], q3: { s1: 'T', s2: 'T', s3: 'T', extra: 'T' },
});
assert.equal(result.earned, 10);
assert.equal(result.maximum, 10);
assert.equal(result.score, 100);
assert.deepEqual(result.results.q2.response, ['A', 'C']);
assert.deepEqual(result.results.q3.response, { s1: 'T', s2: 'T', s3: 'T' });
assert.equal(result.results.q3.correct, true, 'CATEGORY allows all rows to share one key.');

const partial = gradeAssessment(config, { q1: 'B', q2: ['A'], q3: { s1: 'T', s2: 'F' } });
assert.equal(partial.earned, 0);
assert.equal(partial.score, 0);
assert.equal(partial.results.q3.correct, false);
const { analyzeAssessment } = require('../api/_assessment-runtime');
const { normalizeItemTimes } = require('../api/_assessment-runtime');
const tagged = { questions: config.questions.map((q, i) => ({
  ...q, cognitive_level: ['KU', 'AP', 'R'][i], indicator: i < 2 ? 'Membaca' : 'Menalar',
})) };
const submit = (answers) => ({ attempt: { responses: gradeAssessment(tagged, answers).results } });
const analysis = analyzeAssessment(tagged, [
  submit({ q1: 'A', q2: ['A', 'C'], q3: { s1: 'T', s2: 'T', s3: 'T' } }),
  submit({ q1: 'B', q2: ['A', 'B'], q3: { s1: 'F' } }),
  { startedAt: 1 },
]);
const [mcq, mcma, category] = analysis.questions;
assert.deepEqual(mcq.optionStats.map((o) => [o.count, o.percentage, o.isKey]), [[1, 50, true], [1, 50, false]]);
assert.deepEqual(mcma.optionStats.map((o) => [o.count, o.isKey]), [[2, true], [1, false], [1, true]]);
assert.deepEqual(category.statementStats[0].categories.map((c) => c.count), [1, 1]);
assert.deepEqual(category.statementStats[1].categories.map((c) => c.count), [1, 0]);
assert.equal(category.statementStats[1].unanswered.count, 1);
assert.deepEqual(analysis.byCognitiveLevel.map((g) => [g.key, g.percentage]), [['KU', 50], ['AP', 50], ['R', 50]]);
assert.deepEqual(analysis.byIndicator.map((g) => [g.key, g.earned, g.maximum]), [['Membaca', 5, 10], ['Menalar', 5, 10]]);
assert.equal(mcq.correctCount, 1);
assert.equal(mcq.facilityIndex, 50);
assert.equal(analyzeAssessment(tagged, []).questions[0].optionStats[0].percentage, null);
assert.deepEqual(normalizeItemTimes(tagged, { q1: 151000, q2: -1000, q3: '10', bogus: 1 }, 200000), { q1: 151000 });
assert.deepEqual(normalizeItemTimes(tagged, { q1: 151000, q2: 151000 }, 200000), {}, 'implausible total is ignored');
assert.deepEqual(normalizeItemTimes(tagged, null, 200000), {});
const timed = gradeAssessment(tagged, { q1: 'A' }, { q1: 151000 });
const timedAnalysis = analyzeAssessment(tagged, [ { attempt: { ...timed, responses: timed.results } }, submit({ q1: 'A' }) ]);
assert.equal(timed.results.q1.time_spent_ms, 151000);
assert.equal(timed.results.q2.time_spent_ms, undefined);
assert.deepEqual(timedAnalysis.questions[0].timing, { samples: 1, averageMs: 151000, overThresholdCount: 1 });
assert.equal(timedAnalysis.summary.smallSample, true);
assert.equal(analysis.byIndicator[0].zone, 'yellow');
console.log('self-check passed: assessment server-side grading (MCQ, MCMA, CATEGORY)');

{
  const { shuffleForStudent } = require('../api/_assessment-runtime.js');
  const opts = (...t) => t.map((text, i) => ({ id: 'o' + i, text }));
  const exam = { questions: [
    ...[1, 2, 3, 4].map((n) => ({ id: 'q' + n, options: opts('satu', 'dua', 'tiga', 'empat') })),
    ...[5, 6, 7].map((n) => ({ id: 'q' + n, structure: 'GROUP', stimulus_id: 's1', options: opts('x', 'y', 'semua benar') })),
  ] };
  const orders = new Set();
  for (let i = 0; i < 20; i++) {
    const a = shuffleForStudent(exam, 'murid' + i);
    require('node:assert').deepStrictEqual(a, shuffleForStudent(exam, 'murid' + i), 'urutan tetap sama setelah muat ulang');
    const ids = a.questions.map((q) => q.id);
    require('node:assert').deepStrictEqual([...ids].sort(), exam.questions.map((q) => q.id));
    const group = ids.map((id, at) => (['q5', 'q6', 'q7'].includes(id) ? at : -1)).filter((at) => at >= 0);
    require('node:assert').strictEqual(group[2] - group[0], 2, 'soal satu stimulus tetap berurutan');
    a.questions.filter((q) => q.structure === 'GROUP').forEach((q) => require('node:assert').strictEqual(q.options[2].text, 'semua benar'));
    orders.add(ids.join() + a.questions.map((q) => q.options.map((o) => o.id).join()).join('|'));
  }
  require('node:assert').ok(orders.size > 10, 'urutan berbeda antar murid');
  console.log('self-check passed: exam shuffle');
}
