'use strict';
const { safeMedia, sanitizeSvg, mathMarkup } = require('./_assessment-media');
const { validateProgram, plainText } = require('./_tka-html-program');

// Conservative parser for MINOVA assessment uploads.
// It never executes uploaded HTML or JavaScript. Ordinary HTML is only parsed
// when it uses the explicit data-minova-* contract documented in docs/.
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const SUBJECTS = new Set(['IND', 'MAT']);
const CONTENT_TYPES = new Set(['MATERIAL', 'PRACTICE', 'EXAM']);
const QUESTION_TYPES = new Set(['MCQ', 'MCMA', 'CATEGORY']);
const LEVELS = new Set(['KU', 'AP', 'R']);
const STRUCTURES = new Set(['SINGLE', 'GROUP']);
const SCORING = new Set(['EXACT']);
const SUPPORTED_VERSIONS = new Set(['1.1', '1.2']);
const CATEGORY_LABEL_PAIRS = [
  ['benar', 'salah'],
  ['sesuai', 'tidak sesuai'],
];
const normalizeCategoryLabel = (value) => String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

function attributes(raw) {
  const out = {};
  const re = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+)))?/g;
  let match;
  while ((match = re.exec(raw))) {
    const key = match[1].toLowerCase();
    if (!(key in out)) out[key] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return out;
}

function decodeEntities(value) {
  return String(value ?? '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

function textContent(html) {
  return decodeEntities(String(html ?? '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|tr|h[1-6])\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ').trim();
}

// Extract explicitly marked container elements without evaluating markup.
// This deliberately supports a documented, conservative subset of HTML.
function markedElements(html, marker) {
  const result = [];
  const openRe = /<([a-z][\w:-]*)\b([^>]*)>/gi;
  let match;
  while ((match = openRe.exec(html))) {
    const tag = match[1].toLowerCase();
    const attrs = attributes(match[2]);
    if (!(marker in attrs) || VOID_TAGS.has(tag) || /\/\s*>$/.test(match[0])) continue;
    const tokenRe = new RegExp('<\\/?' + tag + '\\b[^>]*>', 'gi');
    tokenRe.lastIndex = openRe.lastIndex;
    let depth = 1, token, closeStart = -1, closeEnd = -1;
    while ((token = tokenRe.exec(html))) {
      if (/^<\//.test(token[0])) depth--;
      else if (!/\/\s*>$/.test(token[0])) depth++;
      if (depth === 0) { closeStart = token.index; closeEnd = tokenRe.lastIndex; break; }
    }
    if (closeStart < 0) continue;
    result.push({ tag, attrs, inner: html.slice(openRe.lastIndex, closeStart), outerStart: match.index, outerEnd: closeEnd });
  }
  return result;
}


function splitMaterialSlides(html) {
  const source = String(html || '');
  const re = /<h([23])\b([^>]*)>([\s\S]*?)<\/h\1\s*>/gi;
  const matches = [...source.matchAll(re)];
  const slides = [];
  let topic = '', subtopic = '', cursor = 0, current = null;
  const push = () => {
    if (!current) return;
    if (textContent(current.content)) slides.push({ id: 'SLIDE-' + (slides.length + 1), title: current.title, topic: current.topic, subtopic: current.subtopic, content: current.content.trim() });
  };
  for (const match of matches) {
    const before = source.slice(cursor, match.index);
    if (!current && textContent(before)) current = { title: 'Pengantar', topic: 'Pengantar', subtopic: '', content: before };
    else if (current) current.content += before;
    const level = Number(match[1]), heading = textContent(match[3]) || 'Tanpa judul';
    if (level === 2) { push(); topic = heading; subtopic = ''; current = { title: heading, topic, subtopic, content: match[0] }; }
    else { push(); subtopic = heading; current = { title: heading, topic: topic || 'Materi', subtopic, content: match[0] }; }
    cursor = match.index + match[0].length;
  }
  if (current) current.content += source.slice(cursor);
  else if (textContent(source)) current = { title: 'Materi', topic: 'Materi', subtopic: '', content: source };
  push();
  if (!slides.length) slides.push({ id: 'SLIDE-1', title: 'Materi', topic: 'Materi', subtopic: '', content: source });
  return slides;
}

function stripPrivateMarkup(content) {
  return String(content ?? '').replace(/<!--[\s\S]*?(?:-->|$)|<script\b[^>]*>[\s\S]*?(?:<\/script\s*>|$)/gi, '');
}

function sanitizeEmbeddedSvg(content) {
  const start = /<svg\b/gi;
  const opening = /<svg\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/iy;
  const closing = /<\/svg\s*>/gi;
  const parts = [];
  let cursor = 0;
  for (let match; (match = start.exec(content));) {
    opening.lastIndex = match.index;
    const open = opening.exec(content);
    if (!open) return null;
    let end = opening.lastIndex;
    if (!/\/>$/.test(open[0])) {
      closing.lastIndex = end;
      if (!closing.exec(content)) return null;
      end = closing.lastIndex;
    }
    const clean = sanitizeSvg(content.slice(match.index, end));
    if (!clean) return null;
    parts.push(content.slice(cursor, match.index), clean);
    cursor = start.lastIndex = end;
  }
  return parts.join('') + content.slice(cursor);
}

function materialSlideContent(stimulus, visual) {
  const content = stripPrivateMarkup(stimulus?.content);
  if (!visual) return content;
  if (!['image', 'svg'].includes(stimulus?.type)) return sanitizeEmbeddedSvg(content) ?? '';
  const media = safeMedia(stimulus);
  if (!media) return '';
  const source = media.type === 'svg' ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(media.content) : media.content;
  const alt = media.alt.replace(/[&"<>]/g, (character) => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[character]);
  return '<img src="' + source + '" alt="' + alt + '">';
}

function validateConfig(config) {
  const errors = [];
  const fail = (message) => errors.push(message);
  if (!config || typeof config !== 'object' || Array.isArray(config)) return ['Konfigurasi harus berupa objek JSON.'];
  errors.push(...validateProgram(config));
  if (!SUPPORTED_VERSIONS.has(config.schema_version)) fail('schema_version harus 1.1 atau 1.2.');
  const visual = config.schema_version === '1.2';
  const validChoiceContent = (choice, maxLength) => {
    const validText = typeof choice.text === 'string' && choice.text.length <= maxLength &&
      (visual ? textContent(choice.text) : choice.text.trim());
    if (!visual) return validText;
    const media = choice.media === undefined ? null : safeMedia(choice.media);
    if (choice.media !== undefined && !media) return false;
    return (choice.text === undefined || (typeof choice.text === 'string' && choice.text.length <= maxLength)) && (validText || media);
  };
  if (!CONTENT_TYPES.has(config.content_type)) fail('content_type harus MATERIAL, PRACTICE, atau EXAM.');
  if (typeof config.title !== 'string' || !config.title.trim() || config.title.length > 160) fail('title wajib diisi (maksimal 160 karakter).');
  if (!SUBJECTS.has(config.subject)) fail('subject harus IND atau MAT.');
  if (config.grade !== 6) fail('grade harus 6.');
  const isMaterial = config.content_type === 'MATERIAL';
  if (!Array.isArray(config.stimuli)) fail('stimuli harus berupa array.');
  const stimuli = Array.isArray(config.stimuli) ? config.stimuli : [];
  const stimulusIds = new Set();
  for (const stimulus of stimuli) {
    if (!stimulus || typeof stimulus !== 'object' || !ID.test(String(stimulus.id || '')) || stimulusIds.has(stimulus.id)) {
      fail('ID stimulus tidak valid atau duplikat.'); continue;
    }
    stimulusIds.add(stimulus.id);
    if (visual && ['svg', 'image'].includes(stimulus.type)) {
      if (!safeMedia(stimulus)) fail('Media stimulus tidak valid atau alt kosong: ' + stimulus.id + '.');
      continue;
    }
    if (!['text', 'html', 'image', 'table', 'chart'].includes(stimulus.type)) fail('Tipe stimulus tidak dikenal: ' + stimulus.id + '.');
    if (visual && ['html', 'table', 'chart'].includes(stimulus.type) && typeof stimulus.content === 'string' &&
        stimulus.content.length <= 100000 && sanitizeEmbeddedSvg(stripPrivateMarkup(stimulus.content)) === null) {
      fail('SVG dalam stimulus tidak valid: ' + stimulus.id + '.');
    }
    const hasEmbeddedRasterImage = stimulus.type === 'image' &&
      /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(stimulus.content || '');
    const maxContentLength = hasEmbeddedRasterImage ? 600000 : 100000;
    if (typeof stimulus.content !== 'string' || !stimulus.content.trim() || stimulus.content.length > maxContentLength) fail('Konten stimulus tidak valid: ' + stimulus.id + '.');
  }
  if (isMaterial) {
    if (Array.isArray(config.questions) && config.questions.length) fail('MATERIAL tidak boleh berisi kunci/soal asesmen.');
    if (config.material_slides !== undefined && (!Array.isArray(config.material_slides) || !config.material_slides.length || config.material_slides.length > 100 || config.material_slides.some((slide) => !slide || typeof slide.title !== 'string' || typeof slide.content !== 'string' || !slide.content.trim()))) fail('Struktur slide materi tidak valid.');
    return errors;
  }
  if (!Number.isInteger(config.duration_minutes) || config.duration_minutes < 1 || config.duration_minutes > 75) fail('duration_minutes harus bilangan bulat 1–75 menit.');
  if (!Array.isArray(config.questions) || !config.questions.length) return [...errors, 'Asesmen membutuhkan minimal satu soal.'];
  if (config.questions.length > 30) fail('Maksimal 30 soal per asesmen.');
  const questionIds = new Set();
  for (const q of config.questions) {
    if (!q || typeof q !== 'object' || !ID.test(String(q.id || '')) || questionIds.has(q.id)) {
      fail('ID soal tidak valid atau duplikat.'); continue;
    }
    questionIds.add(q.id);
    if (!QUESTION_TYPES.has(q.type)) fail('Tipe soal tidak dikenal: ' + q.id + '.');
    if (!STRUCTURES.has(q.structure)) fail('structure harus SINGLE atau GROUP: ' + q.id + '.');
    if (q.structure === 'SINGLE' && q.stimulus_id != null) fail('Soal SINGLE tidak boleh memiliki stimulus_id: ' + q.id + '.');
    if (visual && q.media !== undefined && (q.structure !== 'SINGLE' || !safeMedia(q.media))) fail('Media mandiri harus valid dan hanya untuk soal SINGLE: ' + q.id + '.');
    if (q.structure === 'GROUP' && (!ID.test(String(q.stimulus_id || '')) || !stimulusIds.has(q.stimulus_id))) fail('Soal GROUP harus merujuk stimulus yang tersedia: ' + q.id + '.');
    if (typeof q.prompt !== 'string' || !q.prompt.trim() || q.prompt.length > 4000) fail('prompt wajib diisi (maksimal 4000 karakter): ' + q.id + '.');
    if (visual && q.explanation !== undefined && !plainText(q.explanation, 3000)) fail('explanation harus teks maksimal 3000 karakter: ' + q.id + '.');
    if (typeof q.indicator !== 'string' || !q.indicator.trim() || q.indicator.length > 200) fail('indicator wajib diisi: ' + q.id + '.');
    if (!LEVELS.has(q.cognitive_level)) fail('cognitive_level harus KU, AP, atau R: ' + q.id + '.');
    if (!Number.isFinite(q.points) || q.points <= 0 || q.points > 100) fail('points harus lebih dari 0 dan maksimal 100: ' + q.id + '.');
    if (!SCORING.has(q.scoring)) fail('scoring harus EXACT pada schema 1.1 dan 1.2: ' + q.id + '.');

    if (q.type === 'MCQ' || q.type === 'MCMA') {
      const expectedOptionCount = q.type === 'MCQ' ? 4 : 3;
      if (!Array.isArray(q.options) || q.options.length !== expectedOptionCount) {
        fail('Soal ' + q.id + ' harus memiliki tepat ' + expectedOptionCount + ' opsi.');
      } else {
        const optionIds = new Set();
        for (const option of q.options) {
          if (!option || !ID.test(String(option.id || '')) || optionIds.has(option.id) || !validChoiceContent(option, 1000)) fail('Opsi tidak valid (teks atau media dengan alt): ' + q.id + '.');
          else optionIds.add(option.id);
        }
        if (!Array.isArray(q.answer) || q.answer.some((id) => !optionIds.has(id)) || new Set(q.answer).size !== q.answer.length) fail('Kunci opsi tidak valid pada soal ' + q.id + '.');
        else if (q.type === 'MCQ' && q.answer.length !== 1) fail('MCQ harus memiliki tepat satu kunci: ' + q.id + '.');
        else if (q.type === 'MCMA' && (q.answer.length < 2 || q.answer.length > 3)) fail('MCMA harus memiliki 2 atau 3 kunci benar: ' + q.id + '.');
      }
    } else if (q.type === 'CATEGORY') {
      const categories = Array.isArray(q.categories) ? q.categories : [];
      if (!Array.isArray(q.categories) || categories.length !== 2) fail('CATEGORY harus memiliki tepat dua kategori: ' + q.id + '.');
      const categoryIds = new Set();
      for (const category of categories) {
        if (!category || !ID.test(String(category.id || '')) || categoryIds.has(category.id) || typeof category.label !== 'string' || !category.label.trim()) fail('Kategori tidak valid pada soal ' + q.id + '.');
        else categoryIds.add(category.id);
      }
      const categoryLabels = categories.map((category) => normalizeCategoryLabel(category?.label));
      const hasSupportedPair = categoryLabels.length === 2 && new Set(categoryLabels).size === 2 &&
        CATEGORY_LABEL_PAIRS.some((pair) => pair.every((label) => categoryLabels.includes(label)));
      if (categories.length === 2 && !hasSupportedPair) {
        fail('CATEGORY hanya boleh menggunakan pasangan Benar/Salah atau Sesuai/Tidak Sesuai: ' + q.id + '.');
      }
      const statements = Array.isArray(q.statements) ? q.statements : [];
      if (!Array.isArray(q.statements) || statements.length !== 3) fail('CATEGORY harus memiliki tepat 3 pernyataan: ' + q.id + '.');
      const statementIds = new Set();
      for (const statement of statements) {
        if (!statement || !ID.test(String(statement.id || '')) || statementIds.has(statement.id) || !validChoiceContent(statement, visual ? 1000 : Infinity) || !categoryIds.has(statement.answer)) fail('Pernyataan/kunci kategori tidak valid pada soal ' + q.id + '.');
        else statementIds.add(statement.id);
      }
    }
  }
  const groupUsage = new Map();
  for (const q of config.questions) {
    if (q?.structure === 'GROUP' && stimulusIds.has(q.stimulus_id)) {
      groupUsage.set(q.stimulus_id, (groupUsage.get(q.stimulus_id) || 0) + 1);
    }
  }
  for (const [id, count] of groupUsage) {
    if (count < 2) fail('Stimulus GROUP harus dipakai minimal 2 butir soal: ' + id + '.');
  }
  return errors;
}

function parseStandard(html) {
  const scripts = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let match;
  while ((match = re.exec(html))) {
    const attrs = attributes(match[1]);
    if (attrs.id === 'minova-config' && String(attrs.type || '').toLowerCase() === 'application/json') scripts.push(match[2]);
  }
  if (scripts.length > 1) return { source: 'standard', status: 'invalid', config: null, errors: ['Ditemukan lebih dari satu blok minova-config.'], warnings: [] };
  if (!scripts.length) return null;
  let config;
  try { config = JSON.parse(scripts[0]); }
  catch { return { source: 'standard', status: 'invalid', config: null, errors: ['JSON minova-config tidak valid.'], warnings: [] }; }
  if (config?.content_type === 'MATERIAL' && !Array.isArray(config.material_slides) && Array.isArray(config.stimuli)) {
    // Keep typed material assets once. The student material endpoint can build slides on read.
    if (config.schema_version !== '1.2') config.material_slides = config.stimuli.flatMap((stimulus) => splitMaterialSlides(stimulus?.content));
  }
  const errors = validateConfig(config);
  return { source: 'standard', status: errors.length ? 'invalid' : 'valid', config, errors, warnings: [] };
}

function parseSemantic(html) {
  const rootTag = /<html\b([^>]*)>/i.exec(html);
  const rootAttrs = attributes(rootTag ? rootTag[1] : '');
  const contentType = String(rootAttrs['data-content-type'] || 'EXAM').toUpperCase();
  const version = rootAttrs['data-schema-version'] || '1.1';
  const visual = version === '1.2';
  const mediaFrom = (element) => ({
    type: element.attrs['data-media-type'],
    content: element.inner.trim(),
    alt: decodeEntities(element.attrs['data-media-alt']),
  });
  const choiceContent = (element) => {
    const media = visual && markedElements(element.inner, 'data-minova-media')[0];
    const inner = media ? element.inner.slice(0, media.outerStart) + element.inner.slice(media.outerEnd) : element.inner;
    return { text: visual ? mathMarkup(inner.trim()) : textContent(inner), ...(media ? { media: mediaFrom(media) } : {}) };
  };
  const questionBlocks = markedElements(html, 'data-minova-question');
  const materialBlocks = markedElements(html, 'data-minova-material');
  if (!questionBlocks.length && !(contentType === 'MATERIAL' && materialBlocks.length)) return null;

  const stimuli = markedElements(html, 'data-minova-stimulus').map((el) => ({
    id: el.attrs['data-stimulus-id'] || '',
    type: el.attrs['data-stimulus-type'] || 'html',
    content: visual ? el.inner.trim() : el.inner,
    ...(visual && el.attrs['data-media-alt'] !== undefined ? { alt: decodeEntities(el.attrs['data-media-alt']) } : {}),
  }));
  if (contentType === 'MATERIAL') {
    for (let i = 0; i < materialBlocks.length; i++) {
      stimuli.push({
        id: materialBlocks[i].attrs['data-material-id'] || 'MATERIAL-' + (i + 1),
        type: 'html',
        content: materialBlocks[i].inner,
      });
    }
  }

  const questions = questionBlocks.map((block) => {
    const a = block.attrs;
    const type = String(a['data-question-type'] || '').toUpperCase();
    const promptBlock = markedElements(block.inner, 'data-minova-prompt')[0];
    const base = {
      id: a['data-question-id'] || '',
      type,
      structure: String(a['data-structure'] || 'SINGLE').toUpperCase(),
      stimulus_id: a['data-stimulus-id'] || null,
      prompt: promptBlock ? (visual ? mathMarkup(promptBlock.inner.trim()) : textContent(promptBlock.inner)) : '',
      indicator: a['data-indicator'] || '',
      cognitive_level: String(a['data-cognitive-level'] || '').toUpperCase(),
      points: a['data-points'] === undefined ? null : Number(a['data-points']),
      scoring: String(a['data-scoring'] || 'EXACT').toUpperCase(),
    };
    if (visual) {
      const standalone = markedElements(block.inner, 'data-minova-question-media')[0];
      if (standalone) base.media = mediaFrom(standalone);
    }
    if (type === 'MCQ' || type === 'MCMA') {
      const options = markedElements(block.inner, 'data-option-id');
      base.options = options.map((el) => ({ id: el.attrs['data-option-id'], ...choiceContent(el) }));
      base.answer = options.filter((el) => /^(true|1|yes)$/i.test(el.attrs['data-answer'] || ''))
        .map((el) => el.attrs['data-option-id']);
    } else if (type === 'CATEGORY') {
      base.categories = markedElements(block.inner, 'data-minova-category').map((el) => ({
        id: el.attrs['data-category-id'] || '',
        label: textContent(el.inner),
      }));
      base.statements = markedElements(block.inner, 'data-minova-statement').map((el) => ({
        id: el.attrs['data-statement-id'] || '',
        ...choiceContent(el),
        answer: el.attrs['data-answer'] || '',
      }));
    }
    return base;
  });

  const config = {
    schema_version: version,
    content_type: contentType,
    title: textContent((/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(html) || ['', ''])[1]) || 'Konten HTML tanpa judul',
    subject: String(rootAttrs['data-subject'] || '').toUpperCase(),
    grade: Number(rootAttrs['data-grade'] || 0),
    duration_minutes: Number(rootAttrs['data-duration-minutes'] || 0),
    stimuli,
    questions,
  };
  if (contentType === 'MATERIAL' && !visual) config.material_slides = stimuli.flatMap((stimulus) => splitMaterialSlides(stimulus.content));
  const errors = validateConfig(config);
  const warnings = ['HTML biasa selalu memerlukan pemeriksaan dan konfirmasi guru sebelum diterbitkan.'];
  if (questions.some((q) => !q.indicator || !q.cognitive_level || !q.points)) warnings.push('Sebagian metadata indikator, level kognitif, atau bobot belum terbaca.');
  if (questions.some((q) => !q.answer?.length && q.type !== 'CATEGORY') ||
      questions.some((q) => q.type === 'CATEGORY' && q.statements.some((statement) => !statement.answer))) {
    warnings.push('Kunci jawaban belum terbaca lengkap; jangan terbitkan sebelum dikonfirmasi.');
  }
  return { source: 'semantic', status: 'needs_review', config, errors, warnings };
}

function parseHtml(html) {
  if (typeof html !== 'string' || !html.trim()) {
    return { source: 'unknown', status: 'invalid', config: null, errors: ['File HTML kosong atau tidak berupa teks.'], warnings: [] };
  }
  if (Buffer.byteLength(html, 'utf8') > 1024 * 1024) {
    return { source: 'unknown', status: 'invalid', config: null, errors: ['Ukuran HTML melebihi batas 1 MiB.'], warnings: [] };
  }
  const standard = parseStandard(html);
  if (standard) return standard;
  if (!/<html\b/i.test(html) || !/<\/html\s*>/i.test(html)) {
    return { source: 'unknown', status: 'invalid', config: null, errors: ['Dokumen harus memiliki tag html pembuka dan penutup, kecuali format standar dengan blok minova-config.'], warnings: [] };
  }
  return parseSemantic(html) || {
    source: 'unknown', status: 'needs_review', config: null, errors: [],
    warnings: ['Format HTML belum dikenali. Gunakan metadata standar MINOVA atau atribut data-minova-* yang terdokumentasi.'],
  };
}

// Student-safe data projection. Only interactive content is exposed; answer and scoring keys remain server-side.
function publicAssessment(config) {
  if (validateConfig(config).length) return null;
  const visual = config.schema_version === '1.2';
  const safeChoice = (choice) => ({
    id: choice.id, text: textContent(choice.text),
    ...(visual && choice.text ? { text_html: mathMarkup(stripPrivateMarkup(choice.text)) } : {}),
    ...(visual && choice.media ? { media: safeMedia(choice.media) } : {}),
  });
  return {
    schema_version: config.schema_version,
    content_type: config.content_type,
    title: textContent(config.title),
    subject: config.subject,
    grade: config.grade,
    duration_minutes: config.duration_minutes,
    // Preserve visual stimulus markup for the sandboxed student renderer.
    // Plain-text stimuli are normalized to text; private answer/scoring metadata stays server-side.
    stimuli: (config.stimuli || []).map((s) => {
      if (visual && ['image', 'svg'].includes(s.type)) return { id: s.id, ...safeMedia(s) };
      const content = s.type === 'text' ? textContent(s.content) : stripPrivateMarkup(s.content);
      return { id: s.id, type: s.type, content: visual && s.type !== 'text' ? sanitizeEmbeddedSvg(content) ?? '' : content };
    }),
    questions: (config.questions || []).map((q) => {
      const safe = {
        id: q.id, type: q.type, structure: q.structure, stimulus_id: q.stimulus_id,
        prompt: textContent(q.prompt),
      };
      if (visual) {
        safe.prompt_html = mathMarkup(stripPrivateMarkup(q.prompt));
        if (q.media) safe.media = safeMedia(q.media);
      }
      if (Array.isArray(q.options)) safe.options = q.options.map(safeChoice);
      if (Array.isArray(q.categories)) safe.categories = q.categories.map((c) => ({ id: c.id, label: textContent(c.label) }));
      if (Array.isArray(q.statements)) safe.statements = q.statements.map(safeChoice);
      return safe;
    }),
  };
}

module.exports = { parseHtml, validateConfig, publicAssessment, textContent, splitMaterialSlides, stripPrivateMarkup, materialSlideContent };
