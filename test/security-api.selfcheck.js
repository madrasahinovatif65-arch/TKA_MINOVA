'use strict';
const assert = require('node:assert/strict');
process.env.SESSION_SECRET = 'security-api-test-session-secret';
process.env.ADMIN_PASSWORD = 'admin-test-password';
process.env.ADMIN_USERNAME = 'admin';
process.env.PIN_PEPPER = 'security-test-pin-pepper';
// Tests must remain in process memory even if local Firebase credentials exist.
delete process.env.FIREBASE_SERVICE_ACCOUNT;
delete process.env.FIREBASE_PROJECT_ID;
const handler = require('../api/index');
const tkaProgram = require('../api/_tka-program');

async function call(method, url, body, cookie, ip = '192.0.2.20') {
  const req = { method, url, body, headers: { 'x-real-ip': ip, ...(cookie ? { cookie } : {}) } };
  const res = {
    headers: {}, statusCode: 0, headersSent: false, body: '',
    writeHead(status, headers) { this.statusCode = status; this.headers = headers; this.headersSent = true; },
    end(value) { this.body = value || ''; },
  };
  await handler(req, res);
  return { status: res.statusCode, headers: res.headers, data: res.body ? JSON.parse(res.body) : null };
}
const cookieOf = (response) => String(response.headers['Set-Cookie'] || '').split(';')[0];

function assessmentHtml(subject, key) {
  const config = {
    schema_version: '1.1', content_type: 'EXAM', title: 'Uji Keamanan ' + subject,
    subject, grade: 6, duration_minutes: 20,
    stimuli: [{ id: 'ST-HTML', type: 'html', content: '<article><h2>Stimulus</h2><table><tr><td>Data</td></tr></table></article>' }],
    questions: [{
      id: 'Q-1', type: 'MCQ', structure: 'SINGLE', prompt: 'Berapakah hasil uji?',
      options: [{ id: 'A', text: 'Pilihan A' }, { id: 'B', text: 'Pilihan B' }, { id: 'C', text: 'Pilihan C' }, { id: 'D', text: 'Pilihan D' }],
      answer: [key], indicator: 'Memahami informasi', cognitive_level: 'KU', points: 1, scoring: 'EXACT',
    }],
  };
  return '<!doctype html><html lang="id"><head><title>Uji</title></head><body><script type="application/json" id="minova-config">' +
    JSON.stringify(config) + '</script></body></html>';
}


function builderConfig(subject = 'MAT') {
  return {
    schema_version: '1.1',
    content_type: 'PRACTICE',
    title: 'Asesmen Builder ' + subject,
    subject,
    grade: 6,
    duration_minutes: 25,
    stimuli: [{ id: 'ST-1', type: 'text', content: 'Stimulus bersama untuk uji builder.' }],
    questions: [
      {
        id: 'Q-1', type: 'MCQ', structure: 'GROUP', stimulus_id: 'ST-1', prompt: 'Pilih satu.',
        options: [{ id: 'A', text: 'A' }, { id: 'B', text: 'B' }, { id: 'C', text: 'C' }, { id: 'D', text: 'D' }],
        answer: ['A'], indicator: 'Memahami informasi', cognitive_level: 'KU', points: 1, scoring: 'EXACT',
      },
      {
        id: 'Q-2', type: 'MCMA', structure: 'GROUP', stimulus_id: 'ST-1', prompt: 'Pilih dua.',
        options: [{ id: 'A', text: 'A' }, { id: 'B', text: 'B' }, { id: 'C', text: 'C' }],
        answer: ['A', 'C'], indicator: 'Menerapkan konsep', cognitive_level: 'AP', points: 2, scoring: 'EXACT',
      },
      {
        id: 'Q-3', type: 'CATEGORY', structure: 'GROUP', stimulus_id: 'ST-1', prompt: 'Tentukan kategori.',
        categories: [{ id: 'TRUE', label: 'Benar' }, { id: 'FALSE', label: 'Salah' }],
        statements: [{ id: 'S1', text: 'Pernyataan satu', answer: 'TRUE' }, { id: 'S2', text: 'Pernyataan dua', answer: 'TRUE' }, { id: 'S3', text: 'Pernyataan tiga', answer: 'FALSE' }],
        indicator: 'Menalar informasi', cognitive_level: 'R', points: 2, scoring: 'EXACT',
      },
    ],
  };
}

// Materi dan Live Session guru: akses ditolak secara bawaan.
async function extraChecks(adminCookie) {
  const login = async (identifier, credential, ip) => cookieOf(await call('POST', '/api/login', { identifier, credential }, null, ip));
  await call('POST', '/api/teachers', { username: 'guru.materi', name: 'Guru Indonesia', pin: '222222',
    assignments: [{ classId: 'kelas-6a', subject: 'IND' }] }, adminCookie);
  await call('POST', '/api/teachers', { username: 'guru.pemateri', name: 'Guru Pemateri', pin: '333333',
    assignments: [{ classId: 'kelas-6a', subject: 'MAT' }] }, adminCookie);
  const mat = await login('guru.pemateri', '333333', '192.0.2.31');
  const ind = await login('guru.materi', '222222', '192.0.2.32');
  const student = await login('murid01', '1234', '192.0.2.33');

  const html = '<!doctype html><html data-subject="MAT" data-grade="6" data-content-type="MATERIAL"><head><title>Pecahan</title></head>' +
    '<body><div data-minova-material data-material-id="MATERI-1"><h2>Judul</h2><div>Isi <b>tebal</b></div></div></body></html>';
  const made = await call('POST', '/api/assessments/import', { classId: 'kelas-6a', reviewed: true, html }, mat);
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const id = made.data.assessment.id;
  assert.equal((await call('POST', '/api/assessments/import', { classId: 'kelas-6a', reviewed: true, html }, student)).status, 403);
  assert.equal((await call('GET', '/api/materials/' + id, null, student)).status, 404, 'draf tidak terlihat murid');
  assert.equal((await call('GET', '/api/materials/' + id, null, ind)).status, 404, 'guru mapel lain ditolak');
  assert.equal((await call('GET', '/api/materials/' + id)).status, 403);
  assert.equal((await call('POST', '/api/assessments/' + id + '/publish', { published: true }, mat)).status, 200);
  assert.equal((await call('GET', '/api/student/materials', null, student)).data.materials.length, 1);
  assert.match((await call('GET', '/api/materials/' + id, null, student)).data.slides[0].content, /<b>tebal<\/b>/);
  assert.equal((await call('GET', '/api/student/assessments', null, student)).data.assessments.some((a) => a.id === id), false);
  assert.equal((await call('GET', '/api/student/assessment/' + id, null, student)).status, 404);

  const session = { title: 'Sesi', html: '<html><body>x</body></html>', duration: 10 };
  assert.equal((await call('POST', '/api/sessions', session, student)).status, 403);
  const created = await call('POST', '/api/sessions', session, mat);
  assert.equal(created.status, 201);
  const url = '/api/join/' + created.data.code + '/attempts';
  assert.equal((await call('GET', url, null, mat)).status, 200);
  assert.equal((await call('GET', url, null, adminCookie)).status, 200);
  assert.equal((await call('GET', url, null, ind)).status, 404, 'guru lain tidak melihat peserta');
  assert.equal((await call('GET', url, null, student)).status, 403);
  const byAdmin = await call('POST', '/api/sessions', session, adminCookie);
  assert.equal((await call('GET', '/api/join/' + byAdmin.data.code + '/attempts', null, mat)).status, 404);
  await tkaProgramChecks({ adminCookie, mat, ind, student, login });
}

async function tkaProgramChecks({ adminCookie, mat, ind, student, login }) {
  const days = (iso) => tkaProgram.catalog(Date.parse(iso)).schedule.map((item) => item.daysLeft);
  assert.deepEqual(days('2027-04-06T16:59:59Z'), [1, 2]);
  assert.deepEqual(days('2027-04-06T17:00:00Z'), [0, 1]);
  assert.deepEqual(days('2027-04-07T17:00:00Z'), [-1, 0]);
  assert.deepEqual(days('2027-04-08T17:00:00Z'), [-2, -1]);
  const studentUrl = '/api/student/tka-program';
  const teacherUrl = '/api/teacher/tka-program';
  const classId = 'kelas-6a';
  const classUrl = teacherUrl + '?classId=' + classId;
  const ratioGap = { d1: 3, d2: 0, d3: 0, d4: 1, d5: 3, d6: 2 };
  const percentGap = { d1: 3, d2: 0, d3: 1, d4: 2, d5: 0, d6: 0 };
  const allCorrect = { d1: 3, d2: 0, d3: 1, d4: 2, d5: 3, d6: 2 };
  assert.equal(tkaProgram.diagnoseAnswers(allCorrect).suggestedLesson, 'apply');
  const mixed = tkaProgram.diagnoseAnswers({ ...allCorrect, d3: 0 });
  assert.equal(mixed.needsReview, true);
  assert.equal(mixed.suggestedLesson, null);

  const state = (await call('GET', '/api/data', null, adminCookie)).data;
  state.classes.find((item) => item.id === classId).students.push({ id: 'murid02', name: 'Murid Dua', number: 2, pin: '2345' });
  state.classes.push({ id: 'kelas-6b', name: 'Kelas 6B', students: [{ id: 'murid03', name: 'Murid Tiga', number: 1, pin: '3456' }] });
  assert.equal((await call('PUT', '/api/data', state, adminCookie)).status, 200);
  const other = await login('murid02', '2345', '192.0.2.36');
  const outside = await login('murid03', '3456', '192.0.2.37');
  assert.ok(other && outside);

  assert.equal((await call('GET', '/api/tka-program/catalog')).status, 403);
  const framework = (await call('GET', '/api/tka-program/catalog', null, student)).data.data;
  assert.deepEqual(framework.schedule.map((item) => item.date), ['2027-04-07', '2027-04-08']);
  assert.deepEqual(framework.matrices.map(({ subject, groups }) => [subject, groups.length]), [['MAT', 4], ['IND', 3]]);
  assert.equal((await call('GET', classUrl, null, student)).status, 403);
  assert.equal((await call('POST', teacherUrl, { action: 'open', classId }, ind)).status, 403);
  assert.equal((await call('POST', teacherUrl, { action: 'open', classId: 'kelas-6b' }, mat)).status, 403);
  assert.equal((await call('GET', teacherUrl + '?classId=kelas-6b', null, mat)).status, 403);
  assert.equal((await call('POST', studentUrl, { action: 'diagnose', answers: ratioGap }, student)).status, 409);
  assert.equal((await call('POST', teacherUrl, { action: 'open', classId }, mat)).status, 200);
  assert.equal((await call('GET', studentUrl + '?classId=kelas-6a&studentId=murid01', null, outside)).data.data.status, 'closed');
  const ready = (await call('GET', studentUrl, null, student)).data.data;
  assert.equal(ready.status, 'ready');
  assert.equal(ready.diagnosis.questions.length, 6);
  assert.ok(ready.diagnosis.questions.every((item) => !Object.hasOwn(item, 'correct')));
  assert.equal((await call('POST', studentUrl, { action: 'diagnose', answers: { d1: 1 } }, student)).status, 400);
  assert.equal((await call('POST', teacherUrl, { action: 'assign', classId, studentId: 'murid01', lessonId: 'ratio' }, mat)).status, 409);
  assert.equal((await call('POST', teacherUrl, { action: 'assign', classId, studentId: 'murid03', lessonId: 'ratio' }, mat)).status, 404);
  assert.equal((await call('POST', studentUrl, { action: 'diagnose', answers: ratioGap }, student)).status, 200);
  assert.equal((await call('POST', studentUrl, { action: 'diagnose', answers: percentGap }, other)).status, 200);
  // Duplicates and forged student IDs cannot overwrite an existing diagnosis.
  assert.equal((await call('POST', studentUrl, { action: 'diagnose', answers: allCorrect, studentId: 'murid02' }, student)).status, 200);
  const submitted = (await call('GET', classUrl, null, mat)).data.data.rows;
  assert.deepEqual(submitted.map(({ suggestedLesson, evidence }) => [suggestedLesson, evidence.reduce((sum, item) => sum + item.correct, 0)]),
    [['ratio', 4], ['percent', 4]]);
  assert.deepEqual((await call('GET', studentUrl, null, student)).data.data, { status: 'pending' });
  assert.equal((await call('POST', studentUrl, { action: 'check', answers: { c1: 1, c2: 0 }, lessonId: 'ratio' }, student)).status, 409);
  const assignment = { action: 'assign', classId, studentId: 'murid01', lessonId: 'ratio' };
  assert.equal((await call('POST', teacherUrl, assignment, ind)).status, 403);
  assert.equal((await call('POST', teacherUrl, assignment, mat)).status, 200);
  assert.equal((await call('POST', teacherUrl, { ...assignment, lessonId: 'percent' }, mat)).status, 409);
  assert.deepEqual((await call('GET', studentUrl + '?studentId=murid01', null, other)).data.data, { status: 'pending' });
  const assigned = (await call('GET', studentUrl, null, student)).data.data;
  assert.equal(assigned.status, 'assigned');
  assert.equal(assigned.lesson.title, 'Bandingkan bagian dengan seluruhnya');
  assert.equal(assigned.lesson.discussion, undefined);
  assert.ok(assigned.lesson.questions.every((item) => !Object.hasOwn(item, 'correct')));
  assert.equal((await call('POST', studentUrl, { action: 'check', answers: { c1: 0, c2: 0 } }, student)).data.data.passed, false);
  assert.equal((await call('GET', studentUrl, null, student)).data.data.status, 'assigned');
  assert.equal((await call('POST', studentUrl, { action: 'check', answers: { c1: 1, c2: 0 } }, student)).data.data.passed, true);
  const finished = (await call('GET', studentUrl, null, student)).data.data;
  assert.equal(finished.status, 'completed');
  assert.match(finished.lesson.discussion, /32 dari seluruh 40 buku/);
  assert.equal((await call('GET', classUrl, null, mat)).data.data.rows[0].completed, true);
  await importedTkaProgramChecks({ classId, adminCookie, mat, ind, student, outside });
  console.log('self-check passed: TKA 2027 catalog and dates, role boundaries, personalized diagnosis, reviewed assignment, and completion');
}

async function importedTkaProgramChecks({ classId, adminCookie, mat, ind, student, outside }) {
  const fs = require('node:fs');
  const path = require('node:path');
  const load = (name) => fs.readFileSync(path.join(__dirname, '../examples', name), 'utf8');
  const diagnosis = load('tka-diagnosis-inferensi.html');
  const card = load('tka-kartu-jurus-inferensi.html');
  const parser = require('../api/_html-assessment');
  assert.equal(parser.parseHtml(diagnosis).status, 'valid');
  assert.equal(parser.parseHtml(card).status, 'valid');
  assert.equal(parser.parseHtml(diagnosis.replace('"schema_version": "1.2"', '"schema_version": "1.1"')).status, 'invalid');
  assert.equal(parser.parseHtml(diagnosis.replaceAll('"skill_id": "inferensi-bukti"', '"skill_id": "unknown"')).status, 'invalid');
  assert.equal(parser.parseHtml(card.replace('"kind": "STRATEGY_CARD"', '"kind": "OTHER"')).status, 'invalid');
  const importFile = (html) => call('POST', '/api/assessments/import', { classId, reviewed: true, html }, adminCookie);
  const publish = (id, published = true) => call('POST', '/api/assessments/' + id + '/publish', { published }, adminCookie);
  const studentUrl = '/api/student/tka-program?subject=IND';
  const teacherUrl = '/api/teacher/tka-program';
  const listedUrl = teacherUrl + '?classId=' + classId + '&subject=IND';
  const importedCard = await importFile(card);
  const importedDiagnosis = await importFile(diagnosis);
  assert.equal(importedCard.status, 201, JSON.stringify(importedCard.data));
  assert.equal(importedDiagnosis.status, 201, JSON.stringify(importedDiagnosis.data));
  const cardId = importedCard.data.assessment.id;
  const packageId = importedDiagnosis.data.assessment.id;
  assert.equal(importedDiagnosis.data.assessment.programKind, 'DIAGNOSIS');
  const opening = { classId, subject: 'IND', action: 'open', packageId };
  assert.equal((await call('GET', listedUrl, null, mat)).status, 403);
  assert.equal((await call('POST', teacherUrl, opening, ind)).status, 404, 'draft cannot be activated');
  assert.equal((await publish(packageId)).status, 200);
  assert.equal((await publish(cardId)).status, 200);
  assert.equal((await call('POST', teacherUrl, { ...opening, packageId: cardId }, ind)).status, 404);
  assert.equal((await call('POST', teacherUrl, opening, ind)).status, 200);
  assert.equal((await call('GET', studentUrl, null, outside)).data.data.status, 'closed');
  const ordinary = (await call('GET', '/api/student/assessments', null, student)).data.assessments;
  assert.ok(!ordinary.some(({ id }) => id === packageId || id === cardId));
  assert.equal((await call('POST', '/api/student/assessment/' + cardId + '/start', {}, student)).status, 404);
  assert.equal((await call('GET', '/api/student/assessment/' + packageId + '/review', null, student)).status, 404);
  const ready = (await call('GET', studentUrl, null, student)).data.data;
  assert.equal(ready.packageId, packageId);
  assert.deepEqual(ready.diagnosis.questions.map(({ type }) => type), ['MCQ', 'MCMA', 'CATEGORY']);
  assert.ok(!/"(?:answer|points|scoring|program|skill_id)"/.test(JSON.stringify(ready)));

  const answers = { Q1: 'B', Q2: ['C'], Q3: { S1: 'T', S2: 'S', S3: 'T' } };
  const submission = { action: 'diagnose', packageId, answers };
  assert.equal((await call('POST', studentUrl, { ...submission, packageId: 'pilot' }, student)).status, 409);
  assert.equal((await call('POST', studentUrl, { ...submission, answers: { ...answers, Q3: { S1: 'T' } } }, student)).status, 400);
  assert.equal((await call('POST', studentUrl, submission, student)).status, 200);
  assert.equal((await call('GET', studentUrl, null, student)).data.data.status, 'pending');
  let course = (await call('GET', listedUrl, null, ind)).data.data;
  assert.equal(course.rows[0].suggestedLesson, cardId, 'author card_id resolves to the published file');
  const assignment = { action: 'assign', classId, subject: 'IND', packageId, studentId: 'murid01', lessonId: cardId };
  assert.equal((await call('POST', teacherUrl, assignment, ind)).status, 200);
  const lesson = (await call('GET', studentUrl, null, student)).data.data.lesson;
  assert.equal(typeof lesson.strategy, 'string');
  assert.equal(lesson.discussion, undefined);
  assert.ok(lesson.questions.every((question) => !Object.hasOwn(question, 'answer')));

  // A second diagnosis has independent results. A stale form cannot change the active package.
  const second = await importFile(diagnosis.replace('diagnosis-inferensi-v1', 'diagnosis-inferensi-v2'));
  const secondId = second.data.assessment.id;
  assert.equal((await publish(secondId)).status, 200);
  assert.equal((await call('POST', teacherUrl, { ...opening, packageId: secondId }, ind)).status, 200);
  assert.equal((await call('GET', studentUrl, null, student)).data.data.status, 'ready');
  assert.equal((await call('POST', studentUrl, { action: 'check', packageId, answers: { Q1: 'B', Q2: 'A' } }, student)).status, 409);
  assert.equal((await call('POST', teacherUrl, opening, ind)).status, 200);
  assert.equal((await call('POST', studentUrl, { action: 'check', packageId, answers: { Q1: 'B', Q2: 'A' } }, student)).data.data.passed, true);
  assert.match((await call('GET', studentUrl, null, student)).data.data.lesson.discussion, /Pintu tertutup/);
  course = (await call('GET', listedUrl, null, ind)).data.data;
  assert.ok(course.rows[0].completed);
  assert.equal((await call('GET', '/api/student/tka-program', null, student)).data.data.status, 'completed', 'numeracy pilot history remains independent');
  assert.equal((await publish(cardId, false)).status, 200);
  const withdrawn = (await call('GET', studentUrl, null, student)).data.data;
  assert.equal(withdrawn.status, 'completed', 'withdrawing a card preserves completed progress');
  assert.equal(withdrawn.lesson.discussion, undefined, 'withdrawn card content is no longer served');
  console.log('self-check passed: published HTML diagnosis and card, all supported responses, private projection, and revisitable rounds');
}

(async () => {
  const bootstrapBefore = await call('GET', '/api/admin/pin/status');
  assert.equal(bootstrapBefore.status, 200);
  assert.deepEqual(bootstrapBefore.data, { initialized: false }, 'bootstrap status exposes only a boolean before activation');

  const adminBootstrap = await call('POST', '/api/admin/pin/initialize', { currentCredential: 'admin-test-password', pin: '87654321' }, null, '192.0.2.1');
  assert.equal(adminBootstrap.status, 200, 'admin can initialize an eight-digit PIN with the old secret');
  const bootstrapAfter = await call('GET', '/api/admin/pin/status');
  assert.equal(bootstrapAfter.status, 200);
  assert.deepEqual(bootstrapAfter.data, { initialized: true }, 'bootstrap status confirms activation without exposing credential data');
  const adminLogin = await call('POST', '/api/login', { identifier: 'admin', credential: '87654321' }, null, '192.0.2.1');
  assert.equal(adminLogin.status, 200);
  const adminCookie = cookieOf(adminLogin);

  const state = await call('PUT', '/api/data', {
    classes: [{ id: 'kelas-6a', name: 'Kelas 6A', students: [{ id: 'murid01', name: 'Murid Satu', number: 1, pin: '1234' }] }],
    quizzes: [
      { id: 'legacy-preview', classId: 'kelas-6a', subject: 'MAT', title: 'Kuis Arsip Lama', mode: 'structured', duration: 20, published: true, archivedAt: Date.now(),
        questions: [{ id: 'Q1', type: 'mcq', prompt: 'Hasil 2 + 2?', options: [{ id: 'A', text: '3' }, { id: 'B', text: '4' }], correct: ['B'], points: 1 }] },
      { id: 'legacy-published', classId: 'kelas-6a', subject: 'MAT', title: 'Kuis Terbit', mode: 'structured', duration: 20, published: true,
        questions: [{ id: 'Q1', type: 'mcq', prompt: 'Hasil 3 + 3?', options: [{ id: 'A', text: '5' }, { id: 'B', text: '6' }], correct: ['B'], points: 1 }] },
    ], grades: [],
  }, adminCookie);
  assert.equal(state.status, 200);
  const adminLegacyQuizList = await call('GET', '/api/data', null, adminCookie);
  const adminLegacyQuiz = adminLegacyQuizList.data.quizzes.find((quiz) => quiz.id === 'legacy-preview');
  assert.ok(adminLegacyQuiz, 'admin receives a previously archived quiz in the management data');
  assert.equal(adminLegacyQuiz.published, false, 'a legacy archived quiz is migrated to an unpublished draft');
  assert.equal(Object.hasOwn(adminLegacyQuiz, 'archivedAt'), false, 'the obsolete archive marker is removed');

  const teacherCreate = await call('POST', '/api/teachers', {
    username: 'guru.mat', name: 'Guru Matematika', pin: '123456',
    assignments: [{ classId: 'kelas-6a', subject: 'MAT' }],
  }, adminCookie);
  assert.equal(teacherCreate.status, 201);
  assert.equal(teacherCreate.data.teacher.pinHash, undefined, 'teacher PIN hash is never returned');

  const matImport = await call('POST', '/api/assessments/import', {
    classId: 'kelas-6a', reviewed: true, html: assessmentHtml('MAT', 'B'),
  }, adminCookie);
  const indImport = await call('POST', '/api/assessments/import', {
    classId: 'kelas-6a', reviewed: true, html: assessmentHtml('IND', 'A'),
  }, adminCookie);
  assert.equal(matImport.status, 201);
  assert.equal(indImport.status, 201);
  const matId = matImport.data.assessment.id, indId = indImport.data.assessment.id;

  const teacherLogin = await call('POST', '/api/login', { identifier: 'guru.mat', credential: '123456' }, null, '192.0.2.2');
  assert.equal(teacherLogin.status, 200);
  assert.equal((await call('POST', '/api/login', { identifier: 'guru.mat', credential: 'password-guru-2026' }, null, '192.0.2.2')).status, 401, 'teacher password is no longer accepted');
  const teacherCookie = cookieOf(teacherLogin);
  const teacherClasses = await call('GET', '/api/teacher/classes', null, teacherCookie);
  assert.equal(teacherClasses.status, 200, 'teacher can view assigned classes');
  assert.equal(teacherClasses.data.classes.length, 1);
  assert.equal(teacherClasses.data.classes[0].students[0].pin, undefined, 'teacher roster never exposes student PINs');
  const secondTeacherCreate = await call('POST', '/api/teachers', {
    username: 'guru.ind', name: 'Guru Bahasa Indonesia', pin: '654321',
    assignments: [{ classId: 'kelas-6a', subject: 'IND' }],
  }, adminCookie);
  assert.equal(secondTeacherCreate.status, 201);
  const secondTeacherLogin = await call('POST', '/api/login', { identifier: 'guru.ind', credential: '654321' }, null, '192.0.2.22');
  assert.equal(secondTeacherLogin.status, 200);
  const secondTeacherCookie = cookieOf(secondTeacherLogin);
  assert.equal((await call('GET', '/api/quiz/legacy-published/preview', null, teacherCookie)).status, 403,
    'teachers cannot preview legacy quiz answer keys after the feature is removed');
  assert.equal((await call('GET', '/api/teacher/quizzes', null, teacherCookie)).status, 404,
    'teacher legacy quiz-preview inventory endpoint is removed');
  assert.equal((await call('GET', '/api/teacher/quizzes', null, secondTeacherCookie)).status, 404,
    'no teacher account can access the removed legacy quiz-preview inventory');
  assert.equal((await call('GET', '/api/quiz/legacy-preview/preview', null, adminCookie)).status, 200,
    'admin-only legacy preview endpoint remains protected for internal compatibility');
  assert.equal((await call('GET', '/api/data', null, teacherCookie)).status, 403);
  assert.equal((await call('GET', '/api/teachers', null, teacherCookie)).status, 403);
  const teacherList = await call('GET', '/api/assessments', null, teacherCookie);
  assert.equal(teacherList.status, 200);
  assert.deepEqual(teacherList.data.assessments.map((item) => item.id), [],
    'teacher does not see assigned assessments while they are drafts');
  assert.equal((await call('GET', '/api/assessments/' + matId, null, teacherCookie)).status, 404,
    'teacher cannot open a draft assessment by guessing its ID');
  assert.equal((await call('GET', '/api/assessments/' + matId + '/results', null, teacherCookie)).status, 404,
    'teacher cannot inspect results for a draft assessment');
  assert.equal((await call('POST', '/api/assessments/' + indId + '/publish', { published: true }, teacherCookie)).status, 403,
    'teacher cannot publish an unassigned subject assessment');
  assert.equal((await call('POST', '/api/assessments/' + matId + '/publish', { published: true }, teacherCookie)).status, 200,
    'teacher may publish an assigned assessment');
  const publishedTeacherList = await call('GET', '/api/assessments', null, teacherCookie);
  assert.deepEqual(publishedTeacherList.data.assessments.map((item) => item.id), [matId],
    'teacher sees an assigned assessment after it is published');
  assert.equal((await call('GET', '/api/assessments/' + matId, null, teacherCookie)).status, 200,
    'teacher can open the assigned assessment after publication');
  assert.equal((await call('GET', '/api/assessments/' + matId + '/results', null, teacherCookie)).status, 200,
    'teacher can inspect results after publication');
  const teacherToken = await call('POST', '/api/assessments/' + matId + '/access-token', { generate: true }, teacherCookie);
  assert.equal(teacherToken.status, 201, 'assigned teacher can generate the shared Try Out token');
  assert.match(teacherToken.data.token, /^[A-Z]{6}$/, 'teacher-generated token is six uppercase letters');
  const teacherTokenMeta = await call('GET', '/api/assessments/' + matId + '/access-token', null, teacherCookie);
  assert.equal(teacherTokenMeta.status, 200);
  assert.equal(teacherTokenMeta.data.accessToken.active, true);
  assert.equal(Object.hasOwn(teacherTokenMeta.data.accessToken, 'tokenHash'), false, 'teacher token metadata never exposes its hash');
  assert.equal(teacherTokenMeta.data.accessToken.token, teacherToken.data.token, 'authorized teacher can recover the encrypted active token');
  assert.deepEqual(teacherTokenMeta.data.accessToken.history, [], 'new token starts with an empty history');
  const rotatedAssessmentToken = await call('POST', '/api/assessments/' + matId + '/access-token', { token: 'ABCDEF' }, teacherCookie);
  assert.equal(rotatedAssessmentToken.status, 200, 'assigned teacher can replace the active token');
  assert.equal(rotatedAssessmentToken.data.accessToken.token, 'ABCDEF', 'replacement token is returned');
  assert.equal(rotatedAssessmentToken.data.accessToken.history.length, 1, 'previous token is retained in history');
  assert.equal(rotatedAssessmentToken.data.accessToken.history[0].token, teacherToken.data.token, 'previous token can be previewed from history');
  const recoveredAfterRotation = await call('GET', '/api/assessments/' + matId + '/access-token', null, teacherCookie);
  assert.equal(recoveredAfterRotation.data.accessToken.token, 'ABCDEF', 'active token remains recoverable after reopening modal');
  assert.equal(recoveredAfterRotation.data.accessToken.history[0].token, teacherToken.data.token);
  assert.equal((await call('POST', '/api/assessments/' + matId + '/access-token', { generate: true }, secondTeacherCookie)).status, 404,
    'teacher assigned to another subject cannot create or rotate this Try Out token');
  const adminBuilderCreate = await call('POST', '/api/assessments', {
    classId: 'kelas-6a', reviewed: true, config: builderConfig('MAT'),
    status: 'published', createdBy: 'spoofed-client',
  }, adminCookie);
  assert.equal(adminBuilderCreate.status, 201, 'admin can create an assessment through the visual-builder API');
  assert.equal(adminBuilderCreate.data.assessment.source, 'builder');
  assert.equal(adminBuilderCreate.data.assessment.status, 'draft', 'builder always saves as draft regardless of client fields');
  const builderId = adminBuilderCreate.data.assessment.id;
  assert.equal((await call('GET', '/api/assessments/' + builderId + '/access-token', null, adminCookie)).status, 404,
    'PRACTICE assessments do not have a Try Out token');
  assert.equal((await call('GET', '/api/student/assessment/' + builderId, null, adminCookie)).status, 403,
    'student assessment route remains restricted and the draft is not published');

  assert.equal((await call('POST', '/api/assessments', {
    classId: 'kelas-6a', reviewed: false, config: builderConfig('MAT'),
  }, adminCookie)).status, 400, 'visual-builder draft requires explicit review confirmation');
  const invalidBuilder = builderConfig('MAT');
  invalidBuilder.questions[1].answer = ['A'];
  const invalidBuilderResponse = await call('POST', '/api/assessments', {
    classId: 'kelas-6a', reviewed: true, config: invalidBuilder,
  }, adminCookie);
  assert.equal(invalidBuilderResponse.status, 422, 'visual-builder API validates assessment rules server-side');
  assert.ok(invalidBuilderResponse.data.errors.some((message) => message.includes('2 atau 3 kunci benar')));
  const obsoleteBuilder = builderConfig('MAT');
  obsoleteBuilder.schema_version = '1.0';
  const obsoleteBuilderResponse = await call('POST', '/api/assessments', {
    classId: 'kelas-6a', reviewed: true, config: obsoleteBuilder,
  }, adminCookie);
  assert.equal(obsoleteBuilderResponse.status, 422, 'API rejects the former assessment schema entirely');
  assert.ok(obsoleteBuilderResponse.data.errors.some((message) => message.includes('schema_version harus 1.1')));


  const materialConfig = builderConfig('MAT');
  materialConfig.content_type = 'MATERIAL';
  materialConfig.questions = [];
  const materialBuilderResponse = await call('POST', '/api/assessments', {
    classId: 'kelas-6a', reviewed: true, config: materialConfig,
  }, adminCookie);
  assert.equal(materialBuilderResponse.status, 422,
    'visual assessment builder cannot create MATERIAL records');

  const teacherBuilderCreate = await call('POST', '/api/assessments', {
    classId: 'kelas-6a', reviewed: true, config: builderConfig('MAT'),
  }, teacherCookie);
  assert.equal(teacherBuilderCreate.status, 201, 'teacher can create an assessment for an assigned class and subject');
  const teacherBuilderId = teacherBuilderCreate.data.assessment.id;
  assert.equal((await call('POST', '/api/assessments', {
    classId: 'kelas-6a', reviewed: true, config: builderConfig('IND'),
  }, teacherCookie)).status, 403, 'teacher cannot create an assessment outside assigned subject');


  const studentLogin = await call('POST', '/api/login', { identifier: 'murid01', credential: '1234' }, null, '192.0.2.3');
  assert.equal(studentLogin.status, 200);
  const studentCookie = cookieOf(studentLogin);
  assert.equal((await call('GET', '/api/teacher/quizzes', null, studentCookie)).status, 404,
    'teacher legacy quiz-preview inventory endpoint is removed for all roles');
  assert.equal((await call('GET', '/api/quiz/legacy-preview/preview', null, studentCookie)).status, 403,
    'students cannot read legacy quiz answer keys');

  assert.equal((await call('GET', '/api/data', null, studentCookie)).status, 403);
  assert.equal((await call('GET', '/api/teachers', null, studentCookie)).status, 403);
  assert.equal((await call('GET', '/api/assessments', null, studentCookie)).status, 403);
  assert.equal((await call('POST', '/api/assessments', { classId: 'kelas-6a', reviewed: true, config: builderConfig('MAT') }, studentCookie)).status, 403,
    'students cannot create assessments through the visual-builder API');
  const forbiddenStudentAttendance = await call('GET', '/api/teacher/attendance/sessions', null, studentCookie);
  assert.equal(forbiddenStudentAttendance.status, 403, 'students cannot access teacher attendance tools');
  const lessonCreated = await call('POST', '/api/teacher/attendance/sessions', {
    classId: 'kelas-6a', subject: 'MAT', topic: 'Bilangan Bulat', date: '2026-12-25',
  }, teacherCookie);
  assert.equal(lessonCreated.status, 201, 'assigned teacher can create a teaching-meeting attendance session');
  const lessonId = lessonCreated.data.session.id;
  assert.equal((await call('GET', '/api/student/attendance', null, studentCookie)).data.sessions[0].status, 'not_open');
  assert.equal((await call('POST', '/api/student/attendance/' + lessonId + '/check-in', {}, studentCookie)).status, 403,
    'student cannot check in even before teacher opens the meeting');
  assert.equal((await call('POST', '/api/teacher/attendance/sessions/' + lessonId + '/open', {}, teacherCookie)).status, 200);
  assert.equal((await call('POST', '/api/student/attendance/' + lessonId + '/check-in', {}, studentCookie)).status, 403,
    'student attendance is read-only even while teacher opens the meeting');
  assert.equal((await call('POST', '/api/student/attendance/' + lessonId + '/check-in', {}, studentCookie)).status, 403,
    'student cannot submit or duplicate attendance check-ins');
  assert.equal((await call('GET', '/api/teacher/attendance/sessions/' + lessonId, null, secondTeacherCookie)).status, 404,
    'teacher assigned to another subject cannot access this meeting attendance');
  assert.equal((await call('GET', '/api/teacher/attendance/sessions', null, secondTeacherCookie)).data.sessions.length, 0,
    'teacher only lists sessions for assigned class and subject');
  const teacherAttendance = await call('GET', '/api/teacher/attendance/sessions/' + lessonId, null, teacherCookie);
  assert.equal(teacherAttendance.status, 200);
  assert.equal(teacherAttendance.data.students[0].attendance, null, 'student cannot create attendance records');
  const verified = await call('PATCH', '/api/teacher/attendance/sessions/' + lessonId + '/records/murid01', {
    status: 'present', note: 'Diverifikasi guru',
  }, teacherCookie);
  assert.equal(verified.status, 200, 'assigned teacher can verify attendance');
  assert.equal((await call('GET', '/api/student/attendance', null, studentCookie)).data.sessions[0].status, 'present',
    'student sees verified attendance status');
  assert.equal((await call('POST', '/api/teacher/attendance/sessions/' + lessonId + '/close', {}, teacherCookie)).status, 200);
  const unauthorizedAttendance = await call('POST', '/api/teacher/attendance/sessions/' + lessonId + '/open', {}, studentCookie);
  assert.equal(unauthorizedAttendance.status, 403, 'students cannot open teacher attendance sessions');
  const noCheckInSession = await call('POST', '/api/teacher/attendance/sessions', {
    classId: 'kelas-6a', subject: 'MAT', topic: 'Operasi Bilangan', date: '2026-12-26',
  }, teacherCookie);
  const noCheckInId = noCheckInSession.data.session.id;
  await call('POST', '/api/teacher/attendance/sessions/' + noCheckInId + '/open', {}, teacherCookie);
  await call('POST', '/api/teacher/attendance/sessions/' + noCheckInId + '/close', {}, teacherCookie);
  const afterCloseWithoutCheckIn = await call('GET', '/api/student/attendance', null, studentCookie);
  const unassignedRecord = afterCloseWithoutCheckIn.data.sessions.find((item) => item.id === noCheckInId);
  assert.equal(unassignedRecord.status, 'awaiting_teacher', 'closed session without check-in waits for teacher decision, not auto-absent');
  assert.equal(unassignedRecord.verifiedAt, null, 'unassigned attendance has no verification timestamp');

  const studentAssessmentBeforeToken = await call('GET', '/api/student/assessment/' + matId, null, studentCookie);
  assert.equal(studentAssessmentBeforeToken.status, 403, 'student cannot retrieve Try Out questions before validating the class token');
  const studentQuestionResponse = await call('POST', '/api/student/assessment/' + matId + '/start', {
    token: 'ABCDEF',
  }, studentCookie);
  assert.equal(studentQuestionResponse.status, 200, 'student can start the Try Out with the class token after login');
  const studentAssessment = await call('GET', '/api/student/assessment/' + matId, null, studentCookie);
  assert.equal(studentAssessment.status, 200);
  const studentQuestion = studentAssessment.data.assessment.questions[0];
  assert.equal(studentQuestion.answer, undefined, 'student assessment payload excludes answer keys');
  for (const privateField of ['points', 'scoring', 'indicator', 'cognitive_level']) {
    assert.equal(Object.hasOwn(studentQuestion, privateField), false, 'student assessment payload excludes ' + privateField);
  }
  const studentPayload = JSON.stringify(studentAssessment.data);
  for (const privateField of ['"answer"', '"points"', '"scoring"', '"indicator"', '"cognitive_level"']) {
    assert.equal(studentPayload.includes(privateField), false, 'student payload excludes ' + privateField);
  }
  assert.equal(studentAssessment.data.assessment.stimuli[0].content,
    '<article><h2>Stimulus</h2><table><tr><td>Data</td></tr></table></article>',
    'HTML stimulus markup is preserved for sandboxed rendering');
  assert.equal(studentAssessment.data.assessment.questions[0].options[1].text, 'Pilihan B');

  const unreviewed = await call('POST', '/api/assessments/import', {
    classId: 'kelas-6a', reviewed: false, html: assessmentHtml('MAT', 'B'),
  }, adminCookie);
  assert.equal(unreviewed.status, 400, 'unreviewed HTML cannot be imported');

  const studentList = await call('GET', '/api/student/assessments', null, studentCookie);
  assert.equal(studentList.status, 200);
  assert.deepEqual(studentList.data.assessments.map((item) => item.id), [matId],
    'student sees only published assessments for own class');
  assert.equal(studentList.data.assessments.some((item) => item.id === builderId), false,
    'admin-created visual-builder draft stays hidden from students');
  assert.equal(studentList.data.assessments.some((item) => item.id === teacherBuilderId), false,
    'teacher-created visual-builder draft stays hidden from students');
  const explicitStart = await call('POST', '/api/student/assessment/' + matId + '/start', {}, studentCookie);
  assert.equal(explicitStart.status, 200, 'the student explicitly starts their own timer');
  const studentStart = await call('GET', '/api/student/assessment/' + matId, null, studentCookie);
  assert.equal(studentStart.status, 200);
  assert.equal(studentStart.data.deadline, explicitStart.data.deadline);
  assert.equal(studentStart.data.assessment.questions[0].answer, undefined,
    'answer key is excluded from student question projection');
  assert.equal(JSON.stringify(studentStart.data).includes('"answer"'), false,
    'answer key and scoring metadata are not exposed in student start response');
  const repeatedStart = await call('GET', '/api/student/assessment/' + matId, null, studentCookie);
  assert.equal(repeatedStart.data.deadline, studentStart.data.deadline,
    'reopening assessment does not reset server deadline');

  const submission = await call('POST', '/api/student/assessment/' + matId, {
    responses: { 'Q-1': 'B' },
  }, studentCookie);
  assert.equal(submission.status, 201);
  assert.equal(submission.data.result.score, 100, 'server calculates the score from stored answer key');
  assert.equal((await call('POST', '/api/student/assessment/' + matId, {
    responses: { 'Q-1': 'A' },
  }, studentCookie)).status, 409, 'duplicate assessment submission is rejected');
  const studentAfterSubmit = await call('GET', '/api/student/assessments', null, studentCookie);
  assert.equal(studentAfterSubmit.data.assessments[0].submitted, true);
  assert.equal(studentAfterSubmit.data.assessments[0].result.score, 100);

  const teacherAssessmentPreview = await call('GET', '/api/assessments/' + matId, null, teacherCookie);
  assert.equal(teacherAssessmentPreview.status, 200, 'assigned teacher may preview saved assessment with its answer keys');
  assert.deepEqual(teacherAssessmentPreview.data.assessment.config.questions[0].answer, ['B']);
  assert.equal((await call('GET', '/api/assessments/' + indId, null, teacherCookie)).status, 403,
    'teacher cannot preview answer keys for an unassigned subject');
  assert.equal((await call('GET', '/api/assessments/' + matId, null, studentCookie)).status, 403,
    'students cannot access private answer-key preview');

  const teacherResults = await call('GET', '/api/assessments/' + matId + '/results', null, teacherCookie);
  assert.equal(teacherResults.status, 200, 'assigned teacher can view assessment results');
  assert.equal(teacherResults.data.analysis.participants[0].score, 100);
  assert.equal((await call('GET', '/api/assessments/' + indId + '/results', null, teacherCookie)).status, 403,
    'teacher cannot view results for an unassigned subject');
  const adminResults = await call('GET', '/api/assessments/' + matId + '/results', null, adminCookie);
  assert.equal(adminResults.status, 200, 'admin can view assessment results');

  const htmlV12 = require('node:fs').readFileSync(require('node:path').join(__dirname, '../examples/minova-html-visual-v12.html'), 'utf8');
  assert.equal((await call('POST', '/api/assessment/inspect', { html: '√'.repeat(400000) }, adminCookie)).status, 413,
    'parsed upload bodies use the same UTF-8 payload limit');
  const importedV12 = await call('POST', '/api/assessments/import', { classId: 'kelas-6a', reviewed: true, html: htmlV12 }, teacherCookie);
  assert.equal(importedV12.status, 201, JSON.stringify(importedV12.data));
  const visualId = importedV12.data.assessment.id;
  const visualStudentUrl = '/api/student/assessment/' + visualId;
  const visualTeacherUrl = '/api/assessments/' + visualId;
  assert.equal((await call('POST', visualTeacherUrl + '/publish', { published: true }, teacherCookie)).status, 200);
  assert.equal((await call('GET', visualStudentUrl + '/review', null, studentCookie)).status, 403);
  assert.equal((await call('POST', visualStudentUrl + '/start', {}, studentCookie)).status, 200);
  const visualAttempt = await call('GET', visualStudentUrl, null, studentCookie);
  assert.equal(visualAttempt.status, 200);
  assert.equal(visualAttempt.data.assessment.schema_version, '1.2');
  assert.equal(visualAttempt.data.assessment.questions[0].media.type, 'svg');
  assert.equal(visualAttempt.data.assessment.questions[0].explanation, undefined);
  assert.equal(visualAttempt.data.assessment.questions[1].options[0].media.type, 'svg');
  assert.equal(visualAttempt.data.assessment.questions[2].statements[0].answer, undefined);
  assert.ok(!/"(?:answer|points|scoring|indicator|cognitive_level)"/.test(JSON.stringify(visualAttempt.data)));
  const answersV12 = { LUAS: 'C', DIAGRAM: 'B', PECAHAN: { S1: 'T', S2: 'F', S3: 'T' }, SENILAI: ['A', 'B', 'C'] };
  const timingV12 = { LUAS: 500, DIAGRAM: -1, UNKNOWN: 100 };
  const submittedV12 = await call('POST', visualStudentUrl, { responses: answersV12, submissionId: 'visual-submission-1', time_spent_ms: timingV12 }, studentCookie);
  assert.equal(submittedV12.status, 201);
  assert.equal(submittedV12.data.result.score, 100);
  const duplicateV12 = await call('POST', visualStudentUrl, {
    responses: answersV12, submissionId: 'visual-submission-1', time_spent_ms: { LUAS: 1500 },
  }, studentCookie);
  assert.equal(duplicateV12.data.duplicate, true);
  const reviewV12 = await call('GET', visualStudentUrl + '/review', null, studentCookie);
  assert.deepEqual(reviewV12.data.assessment.questions[0].answer, ['C']);
  assert.match(reviewV12.data.assessment.questions[0].explanation, /8 × 3 = 24/);
  assert.equal(reviewV12.data.assessment.questions[0].indicator, undefined);
  const reportV12 = await call('GET', visualTeacherUrl + '/results', null, teacherCookie);
  assert.equal(reportV12.status, 200);
  assert.deepEqual(reportV12.data.analysis.questions[0].timing, { samples: 1, averageMs: 500, overThresholdCount: 0 });
  assert.equal(reportV12.data.analysis.questions[1].timing.samples, 0);
  assert.ok(reportV12.data.analysis.questions[1].optionStats[0].media.alt);
  assert.ok(reportV12.data.analysis.questions[2].statementStats[0].media.alt);
  assert.ok(reportV12.data.analysis.byIndicator.every((row) => row.zone === 'green'));
  assert.equal((await call('GET', visualTeacherUrl + '/results', null, studentCookie)).status, 403);

  const limitedIp = '192.0.2.99';
  let last;
  for (let i = 0; i < 21; i += 1) {
    last = await call('POST', '/api/login', { identifier: 'unknown.user', credential: 'wrong' }, null, limitedIp);
  }
  assert.equal(last.status, 429, 'login requests are throttled after the configured attempt limit');
  assert.equal(last.headers['Retry-After'], '900');
  assert.equal((await call('DELETE', '/api/teachers/guru.mat', null, teacherCookie)).status, 403,
    'teacher cannot delete teacher accounts');
  assert.equal((await call('DELETE', '/api/teachers/guru.mat', null, studentCookie)).status, 403,
    'student cannot delete teacher accounts');
  assert.equal((await call('DELETE', '/api/teachers/guru.mat', null, adminCookie)).status, 200,
    'admin can delete a teacher account');
  const teachersAfterDelete = await call('GET', '/api/teachers', null, adminCookie);
  assert.equal(teachersAfterDelete.data.teachers.some((t) => t.id === 'guru.mat'), false,
    'deleted teacher account is no longer listed');

  await extraChecks(adminCookie);
  console.log('self-check passed: admin/teacher/student API boundaries and student answer-key projection');
})().catch((error) => { console.error(error); process.exitCode = 1; });
