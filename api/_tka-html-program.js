'use strict';

const { gradeAssessment } = require('./_assessment-runtime');
const CODE = /^[a-z][a-z0-9-]{0,39}$/;
const plainText = (value, limit) => typeof value === 'string' && Boolean(value.trim()) && value.length <= limit && !/[<>]/.test(value);
const safeId = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(value) && !Object.hasOwn(Object.prototype, value);
const code = (value) => typeof value === 'string' && CODE.test(value);

function validateProgram(config) {
  const program = config.program;
  if (program === undefined) return [];
  if (!program || typeof program !== 'object' || Array.isArray(program)) return ['program harus berupa objek.'];
  const errors = [];
  if (config.schema_version !== '1.2' || config.content_type !== 'PRACTICE') errors.push('Program HTML membutuhkan schema 1.2 dan content_type PRACTICE.');
  if (!['DIAGNOSIS', 'STRATEGY_CARD'].includes(program.kind)) errors.push('program.kind harus DIAGNOSIS atau STRATEGY_CARD.');
  if (!code(program.id)) errors.push('program.id harus 1–40 karakter huruf kecil, angka atau tanda hubung, diawali huruf.');
  const questions = Array.isArray(config.questions) ? config.questions : [];
  if (questions.some((item) => !safeId(item?.id) ||
      (Array.isArray(item.statements) && item.statements.some((row) => !safeId(row?.id))))) {
    errors.push('ID soal atau pernyataan Program tidak valid.');
  }
  if (program.kind === 'DIAGNOSIS') {
    const skills = new Set();
    if (!Array.isArray(program.skills) || !program.skills.length || program.skills.length > 15) {
      errors.push('program.skills harus berisi 1–15 kemampuan.');
    } else for (const skill of program.skills) {
      if (!code(skill?.id) || skills.has(skill.id) || !plainText(skill.label, 160) ||
          (skill.card_id !== undefined && !code(skill.card_id))) {
        errors.push('Kemampuan diagnosis membutuhkan id unik, label teks, dan card_id yang valid bila dipakai.');
        continue;
      }
      skills.add(skill.id);
      if (questions.filter((item) => item?.skill_id === skill.id).length < 2) {
        errors.push('Kemampuan ' + skill.id + ' membutuhkan minimal dua soal.');
      }
    }
    if (questions.some((item) => !skills.has(item?.skill_id))) errors.push('Setiap soal diagnosis harus merujuk skill_id yang terdaftar.');
    if (program.success_card_id !== undefined && !code(program.success_card_id)) errors.push('success_card_id tidak valid.');
  }
  if (program.kind === 'STRATEGY_CARD') {
    if (questions.length < 2) errors.push('Kartu Jurus membutuhkan minimal dua soal cek ulang.');
    for (const [field, limit] of [['strategy', 1000], ['example', 2000], ['discussion', 3000]]) {
      if (!plainText(program[field], limit)) errors.push('program.' + field + ' harus berupa teks, maksimal ' + limit + ' karakter.');
    }
  }
  return errors;
}

function validResponses(questions, answers) {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers) ||
      Object.keys(answers).length !== questions.length) return false;
  return questions.every((question) => {
    if (!Object.hasOwn(answers, question.id)) return false;
    const value = answers[question.id];
    if (question.type === 'CATEGORY') {
      return value && typeof value === 'object' && !Array.isArray(value) &&
        Object.keys(value).length === question.statements.length && question.statements.every(({ id }) =>
          Object.hasOwn(value, id) && question.categories.some((category) => category.id === value[id]));
    }
    const allowed = (id) => question.options.some((option) => option.id === id);
    if (question.type === 'MCQ') return allowed(value);
    return Array.isArray(value) && value.length > 0 && new Set(value).size === value.length && value.every(allowed);
  });
}

function diagnose(config, answers) {
  if (!validResponses(config.questions, answers)) return null;
  const graded = gradeAssessment(config, answers);
  const evidence = config.program.skills.map(({ id, label }) => {
    const items = config.questions.filter((question) => question.skill_id === id);
    return { id, label, total: items.length, correct: items.filter((question) => graded.results[question.id].correct).length };
  });
  const gap = evidence.find((item) => item.correct < item.total);
  const card = gap ? (gap.correct === 0 && config.program.skills.find(({ id }) => id === gap.id).card_id)
    : config.program.success_card_id;
  return { evidence, suggestedLesson: card || null, needsReview: Boolean(gap && !card) };
}

function check(config, answers) {
  if (!validResponses(config.questions, answers)) return null;
  return Object.values(gradeAssessment(config, answers).results).every(({ correct }) => correct);
}

module.exports = { validateProgram, diagnose, check, plainText };
