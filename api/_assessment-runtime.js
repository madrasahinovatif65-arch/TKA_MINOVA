'use strict';

function gradeAssessment(config, input) {
  const responses = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const results = {};
  let earned = 0, maximum = 0;
  for (const question of config.questions || []) {
    const points = Number(question.points) || 0;
    maximum += points;
    const value = responses[question.id];
    let correct = false, normalized = null;
    if (question.type === 'MCQ') {
      normalized = typeof value === 'string' && question.options.some((option) => option.id === value) ? value : null;
      correct = normalized !== null && normalized === question.answer[0];
    } else if (question.type === 'MCMA') {
      const allowed = new Set(question.options.map((option) => option.id));
      normalized = Array.isArray(value) ? [...new Set(value.filter((id) => typeof id === 'string' && allowed.has(id)))].sort() : [];
      const key = [...question.answer].sort();
      correct = normalized.length === key.length && normalized.every((id, index) => id === key[index]);
    } else if (question.type === 'CATEGORY') {
      const allowed = new Set(question.categories.map((category) => category.id));
      const statements = new Map(question.statements.map((statement) => [statement.id, statement.answer]));
      normalized = {};
      for (const [statementId, categoryId] of Object.entries(value && typeof value === 'object' && !Array.isArray(value) ? value : {})) {
        if (statements.has(statementId) && allowed.has(categoryId)) normalized[statementId] = categoryId;
      }
      correct = question.statements.length > 0 && question.statements.every((statement) => normalized[statement.id] === statement.answer);
    }
    results[question.id] = { response: normalized, correct, score: correct ? points : 0, maxScore: points };
    if (correct) earned += points;
  }
  return { results, earned, maximum, score: maximum ? Math.round((earned / maximum) * 1000) / 10 : null };
}

function studentAttempt(attempt) {
  if (!attempt) return null;
  return { submittedAt: attempt.submittedAt, score: attempt.score, earned: attempt.earned, maximum: attempt.maximum };
}

module.exports = { gradeAssessment, studentAttempt };
