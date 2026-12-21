'use strict';
// Structured quiz mode: QTI-inspired flat item model.
// Item: { id, type, prompt, options:[{id,text}], correct:[optionId] | accepted:[string], points }
// Scoring follows QTI matchCorrect (full points or 0; no partial credit yet).
const TYPES = new Set(['mcq', 'multi', 'short', 'essay']);
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const isStructured = (quiz) => quiz?.mode === 'structured';

function validateQuiz(quiz) {
  if (!isStructured(quiz)) return null;
  const qs = quiz.questions;
  if (!Array.isArray(qs) || !qs.length) return 'Kuis terstruktur butuh minimal 1 soal.';
  if (qs.length > 100) return 'Maksimal 100 soal per kuis.';
  const ids = new Set();
  for (const q of qs) {
    if (!q || typeof q.id !== 'string' || !ID.test(q.id) || ids.has(q.id)) return 'ID soal tidak valid atau duplikat.';
    ids.add(q.id);
    if (!TYPES.has(q.type)) return 'Tipe soal tidak dikenal.';
    if (typeof q.prompt !== 'string' || !q.prompt.trim() || q.prompt.length > 2000) return 'Teks soal wajib diisi (maks 2000 karakter).';
    if (!Number.isFinite(q.points) || q.points <= 0 || q.points > 100) return 'Bobot soal harus 1–100.';
    if (q.type === 'mcq' || q.type === 'multi') {
      const opts = q.options;
      if (!Array.isArray(opts) || opts.length < 2 || opts.length > 8) return 'Pilihan jawaban harus 2–8 opsi.';
      const oids = new Set();
      for (const o of opts) {
        if (!o || typeof o.id !== 'string' || !ID.test(o.id) || oids.has(o.id) || typeof o.text !== 'string' || !o.text.trim() || o.text.length > 500) return 'Opsi jawaban tidak valid.';
        oids.add(o.id);
      }
      const correct = q.correct;
      if (!Array.isArray(correct) || !correct.length || correct.some((id) => !oids.has(id))) return 'Kunci jawaban tidak valid.';
      if (q.type === 'mcq' && correct.length !== 1) return 'Pilihan tunggal butuh tepat 1 kunci.';
      if (q.type === 'multi' && new Set(correct).size !== correct.length) return 'Kunci pilihan ganda berisi duplikat.';
    } else if (q.type === 'short') {
      const keys = q.accepted;
      if (!Array.isArray(keys) || !keys.length || keys.length > 10 || keys.some((a) => typeof a !== 'string' || !a.trim() || a.length > 200)) return 'Kunci jawaban singkat tidak valid (1–10 alternatif).';
    }
  }
  return null;
}

// Everything a student may see: no keys.
function publicQuestions(quiz) {
  return (quiz.questions || []).map((q) => ({
    id: q.id, type: q.type, prompt: q.prompt, points: q.points,
    options: (q.options || []).map((o) => ({ id: o.id, text: o.text })),
  }));
}

const norm = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const round1 = (n) => Math.round(n * 10) / 10;

function grade(quiz, responses, { manualScores = {} } = {}) {
  const raw = responses && typeof responses === 'object' && !Array.isArray(responses) ? responses : {};
  const answers = {}, scores = {}, needsManual = [];
  let earned = 0, max = 0;
  for (const q of quiz.questions || []) {
    const pts = Number(q.points) || 0;
    max += pts;
    const value = raw[q.id];
    if (q.type === 'mcq') {
      const picked = typeof value === 'string' && q.options.some((o) => o.id === value) ? value : null;
      answers[q.id] = picked;
      scores[q.id] = picked && picked === q.correct[0] ? pts : 0;
      earned += scores[q.id];
    } else if (q.type === 'multi') {
      const picked = Array.isArray(value)
        ? [...new Set(value.filter((v) => typeof v === 'string' && q.options.some((o) => o.id === v)))].sort()
        : [];
      const key = [...q.correct].sort();
      answers[q.id] = picked;
      scores[q.id] = picked.length && picked.length === key.length && picked.every((v, i) => v === key[i]) ? pts : 0;
      earned += scores[q.id];
    } else if (q.type === 'short') {
      const text = typeof value === 'string' ? value.slice(0, 500) : '';
      answers[q.id] = text;
      scores[q.id] = text.trim() && q.accepted.some((a) => norm(a) === norm(text)) ? pts : 0;
      earned += scores[q.id];
    } else {
      const text = typeof value === 'string' ? value.slice(0, 5000) : '';
      answers[q.id] = text;
      const manual = manualScores[q.id];
      if (Number.isFinite(manual) && manual >= 0 && manual <= pts) {
        scores[q.id] = manual;
        earned += manual;
      } else {
        scores[q.id] = null;
        needsManual.push(q.id);
      }
    }
  }
  return {
    responses: answers, scores, maxScore: max, autoScore: round1(earned), needsManual,
    score: needsManual.length || !max ? null : round1((earned / max) * 100),
  };
}

module.exports = { isStructured, validateQuiz, publicQuestions, grade };
