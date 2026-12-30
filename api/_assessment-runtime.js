'use strict';

const crypto = require('node:crypto');
const { safeMedia } = require('./_assessment-media');
const { masteryZone } = require('./_recap');

const LONG_ITEM_MS = 150000;
function normalizeItemTimes(config, input, availableMs) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || !Number.isFinite(availableMs)) return {};
  let total = 0;
  const times = [];
  for (const { id } of config.questions || []) {
    if (!Object.hasOwn(input, id)) continue;
    const ms = input[id];
    if (!Number.isSafeInteger(ms) || ms <= 0 || ms > 24 * 60 * 60 * 1000) continue;
    times.push([id, ms]);
    total += ms;
  }
  // Bad telemetry never rejects a valid submission or changes its grade.
  return total <= availableMs + 2000 ? Object.fromEntries(times) : {};
}

function gradeAssessment(config, input, times = {}) {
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
    if (Object.hasOwn(times, question.id)) results[question.id].time_spent_ms = times[question.id];
    if (correct) earned += points;
  }
  return { results, earned, maximum, score: maximum ? Math.round((earned / maximum) * 1000) / 10 : null };
}

function studentAttempt(attempt) {
  if (!attempt) return null;
  return { submittedAt: attempt.submittedAt, score: attempt.score, earned: attempt.earned, maximum: attempt.maximum };
}

// Latihan bisa diulang: dokumen percobaan pertama menyimpan percobaan berikutnya di `history`.
function attemptRounds(attempt) {
  return attempt ? [attempt, ...(attempt.history || [])].map(studentAttempt) : [];
}


// Urutan acak per murid: deterministik (tetap sama setelah muat ulang). Jawaban memakai id, jadi penilaian tidak berubah.
// Opsi yang merujuk opsi lain ("semua benar", "A dan B") tidak diacak agar maknanya tidak rusak.
const POSITIONAL_OPTION = /\b(semua|keduanya|di atas)\b|\b[A-E] (dan|atau) [A-E]\b|\b(jawaban|opsi|pilihan) [A-E]\b/i;
function shuffleForStudent(assessment, seed) {
  let counter = 0;
  const random = (max) => crypto.createHash('sha256').update(`${seed}:${counter++}`).digest().readUInt32BE(0) % max;
  const shuffle = (list) => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) { const j = random(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  };
  const blocks = new Map(); // soal dengan stimulus yang sama tetap berurutan
  for (const question of assessment.questions || []) {
    const key = question.structure === 'GROUP' ? `stimulus:${question.stimulus_id}` : `question:${question.id}`;
    blocks.set(key, [...(blocks.get(key) || []), question]);
  }
  const questions = shuffle([...blocks.values()]).flatMap(shuffle).map((question) => ({
    ...question,
    ...(question.options && !question.options.some((o) => POSITIONAL_OPTION.test(o.text) || POSITIONAL_OPTION.test(o.media?.alt)) ? { options: shuffle(question.options) } : {}),
    ...(question.statements ? { statements: shuffle(question.statements) } : {}),
  }));
  return { ...assessment, questions };
}

const percentOf = (part, whole) => (whole ? Math.round(part / whole * 1000) / 10 : null);

// Persentase dihitung terhadap semua murid yang sudah mengumpulkan.
function answerDistribution(question, attempts, visual) {
  const responses = attempts.map((item) => item.attempt.responses?.[question.id]?.response);
  const tally = (values, match) => {
    const count = values.filter(match).length;
    return { count, percentage: percentOf(count, attempts.length) };
  };
  if (question.type === 'MCQ' || question.type === 'MCMA') {
    const key = new Set(question.answer || []);
    return { optionStats: (question.options || []).map((option) => ({
      id: option.id, text: option.text, isKey: key.has(option.id),
      ...(visual && option.media ? { media: safeMedia(option.media) } : {}),
      ...tally(responses, (value) => (Array.isArray(value) ? value.includes(option.id) : value === option.id)),
    })) };
  }
  if (question.type === 'CATEGORY') {
    return { statementStats: (question.statements || []).map((statement) => {
      const picked = responses.map((value) => value?.[statement.id]);
      return {
        id: statement.id, text: statement.text,
        ...(visual && statement.media ? { media: safeMedia(statement.media) } : {}),
        unanswered: tally(picked, (value) => !value),
        categories: (question.categories || []).map((category) => ({
          id: category.id, label: category.label, isKey: category.id === statement.answer,
          ...tally(picked, (value) => value === category.id),
        })),
      };
    }) };
  }
  return {};
}

// Penguasaan berbobot poin: poin diperoleh / (poin soal x jumlah pengumpul).
function mastery(config, attempts, keyOf) {
  const groups = new Map();
  for (const question of config.questions || []) {
    const key = keyOf(question) || '';
    const group = groups.get(key) || { key, questionCount: 0, earned: 0, maximum: 0 };
    group.questionCount += 1;
    for (const item of attempts) {
      group.earned += Number(item.attempt.responses?.[question.id]?.score) || 0;
      group.maximum += Number(question.points) || 0;
    }
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => ({
    ...group, percentage: percentOf(group.earned, group.maximum), zone: masteryZone(group.earned, group.maximum),
  }));
}

function analyzeAssessment(config, participants) {
  const visual = config.schema_version === '1.2';
  const attempts = (participants || []).filter((item) => item.attempt);
  const total = (participants || []).length;
  const submitted = attempts.length;
  const scores = attempts.map((item) => Number(item.attempt.score)).filter(Number.isFinite);
  const average = scores.length ? Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length * 10) / 10 : null;
  const questions = (config.questions || []).map((question) => {
    const times = attempts.map(({ attempt }) => attempt.responses?.[question.id]?.time_spent_ms)
      .filter((ms) => Number.isSafeInteger(ms) && ms > 0);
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
      options: visual ? (question.options || []).map(({ id, text, media }) => ({ id, text: text?.trim() || media?.alt || '' })) : question.options || [],
      categories: question.categories || [],
      statements: (question.statements || []).map(({ id, text, answer, media }) => ({ id, text: text?.trim() || (visual ? media?.alt : '') || '', answer })),
      answer: question.answer || [],
      correctCount, attemptedCount,
      facilityIndex: attempts.length ? Math.round(correctCount / attempts.length * 1000) / 10 : null,
      averageEarned,
      timing: { samples: times.length, averageMs: times.length ? Math.round(times.reduce((sum, ms) => sum + ms, 0) / times.length) : null,
        overThresholdCount: times.filter((ms) => ms > LONG_ITEM_MS).length },
      ...answerDistribution(question, attempts, visual),
    };
  });
  return {
    summary: { total, submitted, smallSample: submitted > 0 && submitted < 10, notSubmitted: Math.max(0, total - submitted), participationRate: total ? Math.round(submitted / total * 1000) / 10 : 0, averageScore: average,
      highestScore: scores.length ? Math.max(...scores) : null, lowestScore: scores.length ? Math.min(...scores) : null },
    participants: (participants || []).map(({ studentId, name, number, startedAt, attempt, leaveCount }) => ({
      studentId, name, number, leaveCount: leaveCount || 0, status: attempt ? 'submitted' : (startedAt ? 'in_progress' : 'not_started'),
      startedAt: startedAt || null,
      submittedAt: attempt?.submittedAt || null,
      lateRecovery: Boolean(attempt?.lateRecovery),
      score: attempt?.score ?? null,
      earned: attempt?.earned ?? null,
      maximum: attempt?.maximum ?? null,
      responses: attempt?.responses || {},
      history: attemptRounds(attempt).map((item) => item.score),
      durations: attempt ? [attempt, ...(attempt.history || [])].map((item) => item.durationSeconds || null) : [],
    })),
    questions,
    byCognitiveLevel: mastery(config, attempts, (question) => question.cognitive_level)
      .sort((a, b) => ['KU', 'AP', 'R'].indexOf(a.key) - ['KU', 'AP', 'R'].indexOf(b.key)),
    byIndicator: mastery(config, attempts, (question) => question.indicator),
  };
}

module.exports = { gradeAssessment, studentAttempt, attemptRounds, analyzeAssessment, shuffleForStudent, normalizeItemTimes };
