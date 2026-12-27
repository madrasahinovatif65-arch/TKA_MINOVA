'use strict';

/**
 * Converts pre-PR-17 archived legacy quizzes into ordinary unpublished drafts.
 * The record is retained; only the obsolete archive marker is removed.
 */
function normalizeLegacyArchivedQuiz(quiz) {
  if (!quiz || typeof quiz !== 'object' || Array.isArray(quiz)) {
    return { quiz, changed: false };
  }

  const wasArchived = Boolean(
    quiz.archivedAt ||
    quiz.archived_at ||
    quiz.archived === true ||
    quiz.isArchived === true ||
    quiz.status === 'archived'
  );
  if (!wasArchived) return { quiz, changed: false };

  const normalized = { ...quiz, published: false };
  delete normalized.archivedAt;
  delete normalized.archived_at;
  delete normalized.archived;
  delete normalized.isArchived;
  if (normalized.status === 'archived') delete normalized.status;

  return { quiz: normalized, changed: true };
}

function normalizeLegacyArchivedQuizState(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state) || !Array.isArray(state.quizzes)) {
    return { state, changed: false };
  }

  let changed = false;
  const quizzes = state.quizzes.map((quiz) => {
    const result = normalizeLegacyArchivedQuiz(quiz);
    if (result.changed) changed = true;
    return result.quiz;
  });

  return changed ? { state: { ...state, quizzes }, changed: true } : { state, changed: false };
}

module.exports = { normalizeLegacyArchivedQuiz, normalizeLegacyArchivedQuizState };
