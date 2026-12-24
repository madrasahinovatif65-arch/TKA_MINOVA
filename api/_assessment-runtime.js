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


function analyzeAssessment(config, participants) {
  const attempts = (participants || []).filter((item) => item.attempt);
  const total = (participants || []).length;
  const submitted = attempts.length;
  const scores = attempts.map((item) => Number(item.attempt.score)).filter(Number.isFinite);
  const average = scores.length ? Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length * 10) / 10 : null;
  const questions = (config.questions || []).map((question) => {
    const pointValues = attempts.map((item) => Number(item.attempt.responses?.[question.id]?.score) || 0);
    const correctCount = attempts.filter((item) => item.attempt.responses?.[question.id]?.correct === true).length;
    const attemptedCount = attempts.filter((item) => item.attempt.responses?.[question.id]?.response !== null &&
      item.attempt.responses?.[question.id]?.response !== undefined &&
      !(Array.isArray(item.attempt.responses?.[question.id]?.response) && item.attempt.responses[question.id].response.length === 0) &&
      !(typeof item.attempt.responses?.[question.id]?.response === 'object' &&
        !Array.isArray(item.attempt.responses[question.id].response) &&
        Object.keys(item.attempt.responses[question.id].response).length === 0)).length;
    const maxPoints = Number(question.points) || 0;
    const averageEarned = attempts.length
      ? Math.round(pointValues.reduce((sum, value) => sum + value, 0) / attempts.length * 100) / 100 : null;
    return {
      id: question.id, type: question.type, prompt: question.prompt, points: maxPoints,
      indicator: question.indicator || '', cognitiveLevel: question.cognitive_level || '',
      options: question.options || [], categories: question.categories || [],
      statements: (question.statements || []).map(({ id, text, answer }) => ({ id, text, answer })),
      answer: question.answer || [],
      correctCount, attemptedCount,
      facilityIndex: attempts.length ? Math.round(correctCount / attempts.length * 1000) / 10 : null,
      averageEarned,
    };
  });
  return {
    summary: { total, submitted, notSubmitted: Math.max(0, total - submitted), participationRate: total ? Math.round(submitted / total * 1000) / 10 : 0, averageScore: average,
      highestScore: scores.length ? Math.max(...scores) : null, lowestScore: scores.length ? Math.min(...scores) : null },
    participants: (participants || []).map(({ studentId, name, number, startedAt, attempt }) => ({
      studentId, name, number, status: attempt ? 'submitted' : (startedAt ? 'in_progress' : 'not_started'),
      startedAt: startedAt || null,
      submittedAt: attempt?.submittedAt || null,
      score: attempt?.score ?? null,
      earned: attempt?.earned ?? null,
      maximum: attempt?.maximum ?? null,
      responses: attempt?.responses || {},
    })),
    questions,
  };
}

module.exports = { gradeAssessment, studentAttempt, analyzeAssessment };
