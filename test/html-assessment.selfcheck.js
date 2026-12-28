'use strict';

const assert = require('node:assert/strict');
const { parseHtml, validateConfig, publicAssessment, splitMaterialSlides } = require('../api/_html-assessment.js');
const assessmentRecords = require('../api/_assessment-record.js');
const assessmentRuntime = require('../api/_assessment-runtime.js');

const config = {
  schema_version: '1.1',
  content_type: 'EXAM',
  title: 'Contoh TKA',
  subject: 'MAT',
  grade: 6,
  duration_minutes: 30,
  stimuli: [{ id: 'ST-1', type: 'text', content: 'Bacalah stimulus.' }],
  questions: [
    {
      id: 'Q-1', type: 'MCQ', structure: 'GROUP', stimulus_id: 'ST-1',
      prompt: 'Pilih satu jawaban.', options: [{ id: 'A', text: 'Satu' }, { id: 'B', text: 'Dua' }, { id: 'C', text: 'Tiga' }, { id: 'D', text: 'Empat' }],
      answer: ['A'], indicator: 'Memahami informasi', cognitive_level: 'KU', points: 1, scoring: 'EXACT',
    },
    {
      id: 'Q-2', type: 'MCMA', structure: 'GROUP', stimulus_id: 'ST-1',
      prompt: 'Pilih semua jawaban.', options: [{ id: 'A', text: 'Satu' }, { id: 'B', text: 'Dua' }, { id: 'C', text: 'Tiga' }],
      answer: ['A', 'C'], indicator: 'Menerapkan konsep', cognitive_level: 'AP', points: 2, scoring: 'EXACT',
    },
    {
      id: 'Q-3', type: 'CATEGORY', structure: 'GROUP', stimulus_id: 'ST-1',
      prompt: 'Kategorikan pernyataan.', categories: [{ id: 'TRUE', label: 'Benar' }, { id: 'FALSE', label: 'Salah' }],
      statements: [{ id: 'S1', text: 'Pernyataan satu', answer: 'TRUE' }, { id: 'S2', text: 'Pernyataan dua', answer: 'TRUE' }, { id: 'S3', text: 'Pernyataan tiga', answer: 'FALSE' }],
      indicator: 'Menalar informasi', cognitive_level: 'R', points: 2, scoring: 'EXACT',
    },
  ],
};

const standardHtml = '<!doctype html><html lang="id"><head><title>Contoh</title></head><body><script type="application/json" id="minova-config">' +
  JSON.stringify(config) + '</script><h1>Soal</h1></body></html>';
const standard = parseHtml(standardHtml);
assert.equal(standard.source, 'standard');
assert.equal(standard.status, 'valid');
assert.deepEqual(standard.errors, []);
assert.equal(standard.config.questions.length, 3);
assert.equal(validateConfig(config).length, 0);

// A corrected standard document may contain only the doctype plus minova-config.
// Its parsed config must remain complete even when there is no <html> wrapper.
const standardHtmlWithoutRoot = '<!doctype html><script type="application/json" id="minova-config">' +
  JSON.stringify(config) + '</script><main>Pratinjau konten.</main>';
const standardWithoutRoot = parseHtml(standardHtmlWithoutRoot);
assert.equal(standardWithoutRoot.source, 'standard');
assert.equal(standardWithoutRoot.status, 'valid');
assert.deepEqual(standardWithoutRoot.errors, []);
assert.deepEqual(standardWithoutRoot.config, config,
  'standard config keeps answer, scoring, options, categories, and statements intact without an html root');

const publicData = publicAssessment(config);
assert.equal(publicData.questions[0].answer, undefined, 'MCQ key must not be projected');
assert.equal(publicData.questions[1].answer, undefined, 'MCMA key must not be projected');
assert.equal(publicData.questions[2].statements[0].answer, undefined, 'CATEGORY keys must not be projected');
assert.equal(publicData.questions[1].options[0].text, 'Satu');
assert.equal(publicData.stimuli[0].content, 'Bacalah stimulus.', 'plain-text stimulus remains readable');
for (const question of publicData.questions) {
  for (const privateField of ['answer', 'points', 'scoring', 'indicator', 'cognitive_level']) {
    assert.equal(Object.hasOwn(question, privateField), false, 'student question projection excludes ' + privateField);
  }
}

// HTML, table, chart, and image stimulus payloads remain available to the isolated renderer.
const visualConfig = structuredClone(config);
visualConfig.stimuli = [
  { id: 'ST-1', type: 'html', content: '<article><h2>Informasi</h2><p><strong>Teks tebal</strong></p></article>' },
  { id: 'ST-TABLE', type: 'table', content: '<table><tr><th>Hari</th><td>Senin</td></tr></table>' },
  { id: 'ST-CHART', type: 'chart', content: '<svg viewBox="0 0 10 10"><rect width="8" height="5"/></svg>' },
  { id: 'ST-IMAGE', type: 'image', content: 'data:image/png;base64,AA==' },
];
const visualProjection = publicAssessment(visualConfig);
assert.deepEqual(visualProjection.stimuli, visualConfig.stimuli,
  'visual stimulus markup and embedded image data must survive student projection');
const record = assessmentRecords.createRecord({
  id: 'asm_test-1', classId: 'class-6', parsed: standard, sourceHash: 'a'.repeat(64), createdAt: 123, createdBy: 'admin',
});
assert.equal(record.status, 'draft');
assert.equal(record.config.questions[0].answer[0], 'A', 'private record retains answer key');
assert.equal(assessmentRecords.adminSummary(record).questionCount, 3);
assert.equal(assessmentRecords.studentProjection(record), null, 'draft assessments are never student-visible');
const publishedProjection = assessmentRecords.studentProjection({ ...record, status: 'published' });
assert.equal(publishedProjection.assessment.questions[0].answer, undefined, 'student projection strips MCQ key');
assert.equal(publishedProjection.assessment.questions[2].statements[0].answer, undefined, 'student projection strips CATEGORY key');
assert.equal(publishedProjection.assessment.stimuli[0].content, 'Bacalah stimulus.');
const obsoleteRecord = { ...record, status: 'published', config: { ...record.config, schema_version: '1.0' } };
assert.equal(assessmentRecords.studentProjection(obsoleteRecord), null, 'published records with obsolete schema are blocked from student projection');



const invalidMcqOptionCount = structuredClone(config);
invalidMcqOptionCount.questions[0].options.pop();
assert.ok(validateConfig(invalidMcqOptionCount).some((message) => message.includes('tepat 4 opsi')),
  'MCQ must have exactly four options');

const invalidMcqKeyCount = structuredClone(config);
invalidMcqKeyCount.questions[0].answer = ['A', 'B'];
assert.ok(validateConfig(invalidMcqKeyCount).some((message) => message.includes('MCQ harus memiliki tepat satu kunci')),
  'MCQ must have exactly one correct option');

const invalidMcmaOptionCount = structuredClone(config);
invalidMcmaOptionCount.questions[1].options.pop();
assert.ok(validateConfig(invalidMcmaOptionCount).some((message) => message.includes('tepat 3 opsi')),
  'MCMA must have exactly three options');

const invalidMcmaOneKey = structuredClone(config);
invalidMcmaOneKey.questions[1].answer = ['A'];
assert.ok(validateConfig(invalidMcmaOneKey).some((message) => message.includes('2 atau 3 kunci benar')),
  'MCMA must have at least two correct options');

const validMcmaThreeKeys = structuredClone(config);
validMcmaThreeKeys.questions[1].answer = ['A', 'B', 'C'];
assert.deepEqual(validateConfig(validMcmaThreeKeys), [],
  'MCMA may have all three options correct');

const invalidCategoryCount = structuredClone(config);
invalidCategoryCount.questions[2].categories.push({ id: 'MAYBE', label: 'Mungkin' });
assert.ok(validateConfig(invalidCategoryCount).some((message) => message.includes('tepat dua kategori')),
  'CATEGORY must have exactly two categories');

const invalidCategoryLabels = structuredClone(config);
invalidCategoryLabels.questions[2].categories = [
  { id: 'YES', label: 'Ya' }, { id: 'NO', label: 'Tidak' },
];
invalidCategoryLabels.questions[2].statements.forEach((statement, index) => { statement.answer = index ? 'NO' : 'YES'; });
assert.ok(validateConfig(invalidCategoryLabels).some((message) => message.includes('pasangan Benar/Salah atau Sesuai/Tidak Sesuai')),
  'CATEGORY must use one of the two supported label pairs');

const matchingCategoryPair = structuredClone(config);
matchingCategoryPair.questions[2].categories = [
  { id: 'MATCH', label: ' sesuai ' }, { id: 'NOT_MATCH', label: 'Tidak   Sesuai' },
];
matchingCategoryPair.questions[2].statements.forEach((statement, index) => {
  statement.answer = index ? 'NOT_MATCH' : 'MATCH';
});
assert.deepEqual(validateConfig(matchingCategoryPair), [],
  'CATEGORY also accepts the Sesuai/Tidak Sesuai pair');

const invalidCategoryTwoRows = structuredClone(config);
invalidCategoryTwoRows.questions[2].statements.pop();
assert.ok(validateConfig(invalidCategoryTwoRows).some((message) => message.includes('tepat 3 pernyataan')),
  'CATEGORY requires exactly three statements');
const invalidCategoryFourRows = structuredClone(config);
invalidCategoryFourRows.questions[2].statements.push({ id: 'S4', text: 'Pernyataan empat', answer: 'TRUE' });
assert.ok(validateConfig(invalidCategoryFourRows).some((message) => message.includes('tepat 3 pernyataan')),
  'CATEGORY cannot contain more than three statements');
const allTrueCategory = structuredClone(config);
allTrueCategory.questions[2].statements.forEach((statement) => { statement.answer = 'TRUE'; });
assert.deepEqual(validateConfig(allTrueCategory), [], 'CATEGORY permits all three rows to have the same key');
const allFalseCategory = structuredClone(config);
allFalseCategory.questions[2].statements.forEach((statement) => { statement.answer = 'FALSE'; });
assert.deepEqual(validateConfig(allFalseCategory), [], 'CATEGORY permits all three rows to be false');

const maxDuration = structuredClone(config);
maxDuration.duration_minutes = 75;
assert.deepEqual(validateConfig(maxDuration), [], '75 minutes is the maximum accepted duration');
const tooLong = structuredClone(config);
tooLong.duration_minutes = 76;
assert.ok(validateConfig(tooLong).some((message) => message.includes('1–75 menit')), 'durations above 75 minutes are rejected');
const maxQuestions = structuredClone(config);
maxQuestions.questions = Array.from({ length: 30 }, (_, index) => ({
  ...structuredClone(config.questions[0]), id: 'Q-' + (index + 1), structure: 'SINGLE', stimulus_id: null,
}));
assert.deepEqual(validateConfig(maxQuestions), [], '30 questions are accepted');
const tooManyQuestions = structuredClone(maxQuestions);
tooManyQuestions.questions.push({ ...structuredClone(maxQuestions.questions[0]), id: 'Q-31' });
assert.ok(validateConfig(tooManyQuestions).some((message) => message.includes('Maksimal 30 soal')), 'more than 30 questions are rejected');

const unsupportedSchema = structuredClone(config);
unsupportedSchema.schema_version = '1.0';
assert.ok(validateConfig(unsupportedSchema).some((message) => message.includes('schema_version harus 1.1')),
  'schema 1.0 is rejected completely');

const legacyQuestionShapes = structuredClone(config);
legacyQuestionShapes.questions[1].options.push({ id: 'D', text: 'Empat' });
legacyQuestionShapes.questions[2].statements = legacyQuestionShapes.questions[2].statements.slice(0, 2);
assert.ok(validateConfig(legacyQuestionShapes).some((message) => message.includes('tepat 3 opsi')),
  'the former four-option MCMA shape is no longer accepted');
assert.ok(validateConfig(legacyQuestionShapes).some((message) => message.includes('tepat 3 pernyataan')),
  'the former variable-row CATEGORY shape is no longer accepted');

const unsupportedProjection = structuredClone(config);
unsupportedProjection.schema_version = '1.0';
assert.equal(publicAssessment(unsupportedProjection), null, 'obsolete schema is never projected to students');

const malformedCategoryCollection = structuredClone(config);
malformedCategoryCollection.questions[2].categories = { TRUE: 'Benar', FALSE: 'Salah' };
assert.doesNotThrow(() => validateConfig(malformedCategoryCollection),
  'malformed category collections must return validation errors, not crash the API');

const supportedImage = structuredClone(config);
supportedImage.stimuli = [{
  id: 'ST-1', type: 'image', content: 'data:image/png;base64,' + 'A'.repeat(550000),
}];
assert.deepEqual(validateConfig(supportedImage), [],
  'embedded raster image stimulus supports a bounded payload large enough for builder image uploads');

const oversizedImage = structuredClone(config);
oversizedImage.stimuli = [{
  id: 'ST-1', type: 'image', content: 'data:image/png;base64,' + 'A'.repeat(600000),
}];
assert.ok(validateConfig(oversizedImage).some((message) => message.includes('Konten stimulus tidak valid')),
  'embedded image payload remains capped at 600,000 characters');

const duplicate = structuredClone(config);
duplicate.questions[1].answer = ['A', 'A'];
assert.ok(validateConfig(duplicate).some((message) => message.includes('Kunci opsi tidak valid')));

const lonelyGroup = structuredClone(config);
lonelyGroup.questions = [lonelyGroup.questions[0]];
assert.ok(validateConfig(lonelyGroup).some((message) => message.includes('minimal 2 butir soal: ST-1')),
  'GROUP stimulus used by only one question must be rejected');

const broken = standardHtml.replace('"grade":6', '"grade":5');
assert.equal(parseHtml(broken).status, 'invalid');

const semanticHtml = `<!doctype html>
<html lang="id" data-subject="MAT" data-grade="6" data-duration-minutes="20" data-content-type="EXAM">
<head><title>HTML biasa</title></head><body>
<section data-minova-stimulus data-stimulus-id="ST-1" data-stimulus-type="text">Bacaan contoh.</section>
<section data-minova-question data-question-id="Q-1" data-question-type="MCQ" data-structure="SINGLE" data-indicator="Membaca informasi" data-cognitive-level="KU" data-points="1">
  <p data-minova-prompt>Pertanyaan?</p>
  <label data-option-id="A" data-answer="true">Jawaban benar</label>
  <label data-option-id="B">Jawaban lain</label>
  <label data-option-id="C">Pilihan ketiga</label>
  <label data-option-id="D">Pilihan keempat</label>
</section>
</body></html>`;
const semantic = parseHtml(semanticHtml);
assert.equal(semantic.source, 'semantic');
assert.equal(semantic.status, 'needs_review', 'ordinary HTML always requires teacher review');
assert.equal(semantic.config.questions[0].answer[0], 'A');
assert.equal(semantic.config.questions[0].prompt, 'Pertanyaan?');
assert.deepEqual(semantic.errors, []);
assert.ok(semantic.warnings.length);



const semanticComplexHtml = `<!doctype html>
<html lang="id" data-subject="IND" data-grade="6" data-duration-minutes="25" data-content-type="EXAM">
<head><title>HTML biasa dengan tiga tipe</title></head><body>
<div data-minova-stimulus data-stimulus-id="ST-READ" data-stimulus-type="text">Teks bacaan bersama.</div>
<section data-minova-question data-question-id="Q-MCMA" data-question-type="MCMA" data-structure="GROUP" data-stimulus-id="ST-READ" data-indicator="Memahami bacaan" data-cognitive-level="AP" data-points="2">
  <p data-minova-prompt>Pilih dua jawaban yang tepat.</p>
  <label data-option-id="A" data-answer="true">Pilihan A</label>
  <label data-option-id="B">Pilihan B</label>
  <label data-option-id="C" data-answer="true">Pilihan C</label>
</section>
<section data-minova-question data-question-id="Q-CAT" data-question-type="CATEGORY" data-structure="GROUP" data-stimulus-id="ST-READ" data-indicator="Mengevaluasi informasi" data-cognitive-level="R" data-points="2">
  <p data-minova-prompt>Tentukan kategori pernyataan.</p>
  <span data-minova-category data-category-id="TRUE">Benar</span>
  <span data-minova-category data-category-id="FALSE">Salah</span>
  <p data-minova-statement data-statement-id="S1" data-answer="TRUE">Pernyataan benar.</p>
  <p data-minova-statement data-statement-id="S2" data-answer="TRUE">Pernyataan benar kedua.</p>
  <p data-minova-statement data-statement-id="S3" data-answer="TRUE">Pernyataan benar ketiga.</p>
</section>
</body></html>`;
const complex = parseHtml(semanticComplexHtml);
assert.equal(complex.source, 'semantic');
assert.equal(complex.status, 'needs_review');
assert.deepEqual(complex.errors, []);
assert.deepEqual(complex.config.questions[0].answer, ['A', 'C']);
assert.equal(complex.config.questions[1].type, 'CATEGORY');
assert.equal(complex.config.questions[1].statements[1].answer, 'TRUE');
assert.equal(complex.config.questions[0].stimulus_id, complex.config.questions[1].stimulus_id);

const materialHtml = `<!doctype html>
<html lang="id" data-subject="IND" data-grade="6" data-content-type="MATERIAL">
<head><title>Materi Membaca</title></head>
<body><main data-minova-material data-material-id="MAT-READ-1"><h1>Ide Pokok</h1><p>Materi pembelajaran.</p></main></body>
</html>`;
const material = parseHtml(materialHtml);
assert.equal(material.source, 'semantic');
assert.equal(material.status, 'needs_review');
assert.equal(material.config.content_type, 'MATERIAL');
assert.equal(material.config.stimuli[0].id, 'MAT-READ-1');
assert.equal(material.config.questions.length, 0);
assert.equal(material.config.material_slides.length, 1, 'materi tanpa heading H2/H3 tetap menjadi satu slide');
assert.deepEqual(material.errors, []);

const topicSlides = splitMaterialSlides('<h1>Bab</h1><p>Pembuka</p><h2>Topik A</h2><p>Isi A</p><h3>Subtopik A1</h3><p>Isi A1</p><h2>Topik B</h2><p>Isi B</p>');
assert.equal(topicSlides.length, 4, 'H2 dan H3 membentuk slide terpisah');
assert.equal(topicSlides[1].topic, 'Topik A');
assert.equal(topicSlides[2].subtopic, 'Subtopik A1');
assert.equal(topicSlides[3].topic, 'Topik B');

const unknown = parseHtml('<html><head><title>Tanpa metadata</title></head><body><p>Materi</p></body></html>');
assert.equal(unknown.status, 'needs_review');
assert.equal(unknown.config, null);
assert.equal(parseHtml('').status, 'invalid');
assert.equal(parseHtml('<html></html>' + 'x'.repeat(1024 * 1024)).status, 'invalid');


const analysis = assessmentRuntime.analyzeAssessment(config, [
  { studentId: 's1', name: 'Satu', number: 1, attempt: { score: 100, earned: 5, maximum: 5, submittedAt: 1000, responses: {
    'Q-1': { response: 'A', correct: true, score: 1 }, 'Q-2': { response: ['A', 'C'], correct: true, score: 2 },
    'Q-3': { response: { S1: 'TRUE', S2: 'FALSE' }, correct: true, score: 2 },
  } } },
  { studentId: 's2', name: 'Dua', number: 2, startedAt: 500 },
  { studentId: 's3', name: 'Tiga', number: 3 },
]);
assert.equal(analysis.summary.total, 3);
assert.equal(analysis.summary.submitted, 1);
assert.equal(analysis.summary.notSubmitted, 2);
assert.equal(analysis.summary.participationRate, 33.3);
assert.equal(analysis.questions[0].facilityIndex, 100);
assert.equal(analysis.participants[1].status, 'in_progress');
assert.equal(analysis.participants[2].status, 'not_started');
const emptyAnalysis = assessmentRuntime.analyzeAssessment(config, []);
assert.equal(emptyAnalysis.summary.averageScore, null);
assert.equal(emptyAnalysis.questions[0].facilityIndex, null);

console.log('self-check passed: MINOVA parser, projection, scoring, and item analysis');
