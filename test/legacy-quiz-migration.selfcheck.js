'use strict';
const assert = require('node:assert/strict');
const { normalizeLegacyArchivedQuiz, normalizeLegacyArchivedQuizState } = require('../api/_legacy-quiz-migration');

const archived = {
  id: 'legacy-1', title: 'Arsip Lama', archivedAt: 1760000000000, published: true,
};
const normalized = normalizeLegacyArchivedQuiz(archived);
assert.equal(normalized.changed, true);
assert.equal(normalized.quiz.id, archived.id, 'the quiz is retained');
assert.equal(normalized.quiz.published, false, 'the archived quiz becomes an unpublished draft');
assert.equal(Object.hasOwn(normalized.quiz, 'archivedAt'), false, 'timestamp archive marker is removed');

const source = {
  classes: [],
  quizzes: [
    { id: 'legacy-2', archived_at: 1760000000000, published: true },
    { id: 'draft-1', published: false },
    { id: 'published-1', published: true },
  ],
};
const migrated = normalizeLegacyArchivedQuizState(source);
assert.equal(migrated.changed, true);
assert.deepEqual(migrated.state.quizzes.map((quiz) => quiz.id), ['legacy-2', 'draft-1', 'published-1']);
assert.equal(migrated.state.quizzes[0].published, false);
assert.equal(migrated.state.quizzes[1].published, false);
assert.equal(migrated.state.quizzes[2].published, true);
assert.equal(normalizeLegacyArchivedQuizState(migrated.state).changed, false, 'migration is idempotent');

console.log('self-check passed: legacy archived quizzes are retained as ordinary drafts');
