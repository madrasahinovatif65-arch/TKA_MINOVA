'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'mobile.css'), 'utf8');
const baseCss = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
for (const selector of [
  ':focus-visible', '#teacher-home .content', '#student-home .content',
  '.table-wrap', '.assessment-footer', '.quiz-grid',
  '@media (max-width: 900px)', '@media (max-width: 640px)',
  '.student-table-wrap .student-data-table', 'table-layout: fixed',
  'white-space: normal',
  '@media (max-width: 380px)', '@media (prefers-reduced-motion: reduce)'
]) assert.ok(css.includes(selector), 'responsive/accessibility rule missing: ' + selector);
assert.ok(html.includes('href="/mobile.css?v=assessment-runner-1"'), 'mobile overrides must be versioned and loaded after base styles');
assert.ok(!/student-data-table thead\s*\{\s*display:\s*none/.test(css),
  'student table header must remain visible');
assert.ok(!/student-data-table tbody\s*\{\s*display:\s*grid/.test(css),
  'student roster must remain a table, not cards');
assert.ok(html.includes('class="table-wrap attendance-table-wrap"')
  && html.includes('class="attendance-data-table"'),
'attendance table must use its compact responsive styles');
assert.ok(/\.attendance-data-table\s*\{\s*width:\s*100%;\s*min-width:\s*0;\s*table-layout:\s*fixed;/.test(css),
  'attendance table must fit narrow screens without horizontal overflow');
assert.ok(css.includes('.student-data-table th:first-child,')
  && css.includes('.attendance-data-table tbody td:first-child { text-align: center; }'),
'attendance numbers must be centered in both tables');
assert.ok(html.includes('id="teacher-home"') && html.includes('id="student-home"'),
  'teacher and student portals must retain their styling hooks');
console.log('self-check passed: responsive breakpoints, portal styles, focus visibility, and reduced motion');

assert.ok(html.includes('id="assessment-runner-question-card"'), 'student assessment must have a dedicated single-question panel');
assert.ok(html.includes('id="modal-student-assessment-token"') && html.includes('id="modal-assessment-access-token"'), 'Try Out token entry and teacher management must use dedicated dialogs');
assert.ok(app.includes("item.contentType === 'EXAM' && !item.started") && app.includes('startStudentAssessmentAttempt(id, token ='), 'Try Out asks for a token before the first authenticated attempt and resumes after authorization');
assert.ok(app.includes('getAssessmentAccessToken(id)') && app.includes('setAssessmentAccessToken(id, payload)'), 'teacher/admin token management uses MINOVA assessment access endpoints');
assert.ok(app.includes('accessTokenActive') && app.includes('Token Belum Dibuka'), 'student portal only enables Try Out after teacher activates its class token');
assert.ok(html.includes('id="assessment-runner-nav"') && html.includes('Daftar Nomor Soal'), 'student assessment must expose question-number navigation');
assert.ok(html.includes('id="assessment-runner-prev"') && html.includes('← Kembali'), 'student assessment must expose a previous-question action');
assert.ok(html.includes('id="assessment-runner-next"') && html.includes('Lanjut →'), 'student assessment must expose a next-question action');
assert.ok(html.includes('id="assessment-runner-flag"'), 'student assessment must expose a mark-as-doubt action');
assert.ok(app.includes('function toggleAssessmentDoubt()') && app.includes('function navigateAssessmentQuestion(index)'), 'assessment runner interactions must be wired');
assert.ok(app.includes('function loadAssessmentDraft(') && app.includes('function saveAssessmentDraft('), 'answer and doubt marks must persist in the local draft');
assert.ok(app.includes('data-assessment-choice="1"') && app.includes('data-assessment-category='), 'MCQ, MCMA, and CATEGORY controls must remain interactive inputs');
assert.ok(/submitStudentAssessment\(state\.assessment\.id,\s*state\.answers,\s*submissionId/.test(app), 'review flags must not be sent as graded answers while recovery metadata is attached separately');
for (const selector of [
  '.q-nav-pill.flagged::after', '.assessment-runner-legend',
  '.assessment-question-status', '#assessment-runner-flag.is-flagged',
  'scroll-margin-top: 100px', '.category-matrix td label'
]) assert.ok(css.includes(selector), 'assessment runner touch/status style missing: ' + selector);
console.log('self-check passed: assessment runner question navigation, doubt flags, local draft, and touch targets');

assert.ok(html.includes('id="btn-preview-assessment-runner"'), 'admin must provide a dedicated student-renderer preview after parsing');
assert.ok(html.includes('Lihat HTML Asli'), 'raw source preview must be distinguished from the MINOVA assessment preview');
assert.ok(html.includes('PGK tepat 3 opsi dan 2–3 kunci'), 'admin helper text must describe schema 1.1 MCMA constraints');
assert.ok(app.includes('function previewInspectedHtmlAssessment(showAnswerKey = true)'), 'admin preview must use the parsed safe assessment config');
assert.ok(app.includes("$('btn-preview-assessment-runner').addEventListener('click', () => previewInspectedHtmlAssessment(true))")
  && app.includes("$('btn-preview-assessment-student').addEventListener('click', () => previewInspectedHtmlAssessment(false))"),
'teacher answer-key and student-style preview actions must both be wired');
assert.ok(app.includes('previewOnly: true') && app.includes('state.previewOnly || idx !== assessment.questions.length - 1'), 'preview must be interactive without allowing submission');
assert.ok(app.includes('if (state.previewOnly || !state.assessment?.id) return;'), 'preview answers and doubt flags must not persist as student drafts');
assert.ok(app.includes("switchView(state.returnView || 'admin')"), 'closing preview must return to the admin editor');
assert.ok(app.includes('data-start-student-assessment') && app.includes('handleStartStudentAssessment'), 'published MINOVA assessment cards must open the new runner');
assert.ok(!app.includes('const legacyCards = list.map') && app.includes('data-start-student-assessment'), 'student portal renders MINOVA assessment cards without legacy quiz cards');
assert.ok(app.includes('const legacyArchived = Boolean(q.archivedAt || q.archived_at || q.archived === true || q.isArchived === true || q.status === \'archived\')') && app.includes("status: legacyArchived ? 'draft'"), 'legacy archived quiz records must normalize as ordinary drafts in the admin list');
console.log('self-check passed: HTML import -> parsed interactive preview -> MINOVA student runner routing');

assert.ok(app.includes("if (!state.active || state.previewOnly || state.submitting || state.submitted) return;"), 'admin preview must never submit answers');
assert.ok(app.includes("active: true, previewOnly: true, showAnswerKey: Boolean(showAnswerKey), returnView: 'admin'")
  && app.includes('previewInspectedHtmlAssessment(false)'),
'import preview must support a student view without answer keys and a separate teacher key view');

assert.ok(app.includes("closeModal('modal-assessment-import');\n      switchView('assessment-runner');"), 'opening the student-style preview must close the dedicated assessment import modal');
assert.ok(app.includes("if (state.returnModal) openModal(state.returnModal);"), 'returning from preview must reopen the HTML editor modal');
console.log('self-check passed: HTML editor modal closes for preview and reopens on return');

assert.ok(!html.includes('id="quizzes-grid-container"') && html.includes('id="admin-assessments-grid"') && !html.includes('Kuis Tersimpan (Format Lama)') && !html.includes('btn-add-quiz-html'), 'admin management displays only the MINOVA assessment grid');
assert.ok(!html.includes('id="modal-quiz"') && !html.includes('id="modal-tokens"') && !html.includes('id="section-attempts"') && !html.includes('data-section="attempts"'), 'legacy quiz editor, token, and attempts screens are removed from the admin UI');
assert.ok(html.includes('id="quiz-filter-mode"') && html.includes('id="quiz-filter-class"') && html.includes('id="quiz-filter-status"') && html.includes('id="quiz-filter-search"'), 'MINOVA assessment management must expose type, class, status, and search filters');
assert.ok(app.includes("if (!Number.isInteger(rawDuration) || rawDuration < 1 || rawDuration > 240)"), 'legacy quiz duration must be validated from 1 to 240 minutes');
assert.ok(!html.includes('Kuis Kelas untuk Dipratinjau') && !html.includes('teacher-legacy-quizzes-grid'), 'teacher legacy quiz preview section is removed');
assert.ok(!app.includes('getTeacherQuizzes()') && !app.includes('teacher-legacy-quizzes-grid') && !app.includes('data-teacher-preview-quiz'), 'teacher legacy preview client and renderer are removed');
assert.ok(html.includes('id="modal-assessment-import"') && html.includes('id="btn-inspect-html-assessment"') && html.includes('id="btn-import-html-assessment"'), 'MINOVA HTML import remains available in its own modal');
assert.ok(html.includes('id="assessment-import-summary"')
  && html.includes('id="assessment-import-summary-type"')
  && html.includes('id="assessment-import-summary-duration"'),
'import inspection dialog must show assessment type and time limit');
assert.ok(html.includes('id="btn-preview-assessment-student"') && html.includes('Lihat sebagai Murid'),
'import dialog must offer a student-style preview action');
assert.ok(html.includes('id="assessment-import-class-list"')
  && html.includes('id="assessment-import-class-selection-count"')
  && !html.includes('id="assessment-import-class"'),
'import class picker must display visible checkboxes rather than a single dropdown');
assert.ok(app.includes('function renderAssessmentImportClassOptions(preferredClassIds = null)')
  && app.includes('APP.data.classes')
  && app.includes('data-assessment-import-class'),
'import class checkboxes must be rendered from the loaded class records');
assert.ok(app.includes('function getSelectedAssessmentImportClassIds()')
  && app.includes('for (const [index, classId] of classIds.entries())'),
'import must target every checked class independently');
assert.ok(!app.includes("$('quiz-form-class').value = APP.selectedClassId")
  && !app.includes("$('quiz-form-title').value = ''")
  && !app.includes("$('assessment-import-class').value"),
'import dialog opening must not access removed legacy or dropdown controls');
assert.ok(app.includes("assessmentContentTypeLabel(config.content_type, config.program?.kind)")
  && app.includes("assessmentDurationLabel(config.duration_minutes)"),
'import inspection must format content type and duration in the metadata summary');
assert.ok(app.includes('function openAssessmentImportModal()') && app.includes("openModal('modal-assessment-import')"), 'MINOVA HTML import opens its dedicated modal');
assert.ok(app.includes('ApiClient.getAssessmentDetail(id)') && app.includes('data-teacher-preview'), 'teacher retains preview of official assigned MINOVA assessments');
assert.ok(app.includes('showAnswerKey: true') && app.includes('assessment-runner-answer-key'), 'answer keys are only rendered in authorized preview mode');
assert.ok(!app.includes('ApiClient.getStudentQuizzes()') && !app.includes('ApiClient.startStudentQuiz(quizId)') && app.includes('ApiClient.getStudentAssessments()'), 'student portal loads only MINOVA assessments');
assert.ok(app.includes('const serverDeadline = Number(cfg.expiresAt)') && app.includes('Batas waktu dari server tidak tersedia'), 'legacy quiz runner must use the server deadline and cannot invent a local one');
assert.ok(!app.includes('function handleStartStudentQuiz(quizId)') && app.includes('function handleStartStudentAssessment(id)'), 'student start action is routed only through MINOVA assessments');
assert.ok(app.includes('studentPortalRefreshTimer') && app.includes('}, 30000);'), 'student portal refreshes periodically outside active runners');
console.log('self-check passed: MINOVA assessment import, removed legacy menus, protected previews, and per-student timers');

const adminQuizSection = html.slice(html.indexOf('id="section-quizzes"'), html.indexOf('id="admin-assessment-results-panel"'));
assert.ok(adminQuizSection.includes('<div class="card-title">Asesmen MINOVA</div>'), 'admin quiz management header must be titled Asesmen MINOVA');
assert.ok(adminQuizSection.includes('Susun soal di aplikasi atau impor HTML berformat MINOVA. Asesmen yang sudah punya nilai murid diarsipkan, bukan dihapus.'), 'admin quiz management must show the requested description');
assert.ok(adminQuizSection.includes('id="btn-create-assessment"') && !adminQuizSection.includes('btn-add-quiz-html'), 'create assessment button must replace the old HTML-import button');
assert.ok(adminQuizSection.includes('id="admin-assessments-grid"') && !adminQuizSection.includes('id="quizzes-empty"'), 'MINOVA assessment grid is the only list in admin management');
assert.ok((adminQuizSection.match(/id="btn-create-assessment"/g) || []).length === 1, 'there must be exactly one create-assessment button in the admin quiz section');
assert.ok(!adminQuizSection.includes('Kuis Tersimpan (Format Lama)') && !adminQuizSection.includes('admin-assessments-grid" class="quiz-grid" style="margin-top:14px;"></div></div>'), 'the separate assessment card/container must be removed from its former position');
assert.ok(!app.includes("btn-add-quiz-html').addEventListener"), 'removed legacy import button must not leave an orphaned event listener');
assert.ok(app.includes('const assessment = res.assessment && { ...res.assessment, id };'), 'student runner must keep the assessment id for submit and drafts');
assert.ok(app.includes("['PRACTICE', 'EXAM', 'MATERIAL'].includes(item.contentType)") && adminQuizSection.includes('value="MATERIAL"'), 'admin must be able to see and publish materials');
console.log('self-check passed: admin MINOVA assessment header/button and unified quiz-list card order');


assert.ok(html.includes('id="student-material-viewer"') && html.includes('id="btn-close-student-material"'), 'student material viewer must provide a dedicated full-frame viewer and return control');
assert.ok(app.includes('function closeStudentMaterial()') && app.includes("viewer.classList.add('material-viewer-fullscreen')"), 'student material viewer must open and close in full-frame mode');
assert.ok(app.includes("event.key === 'Escape'") && app.includes("document.body.style.overflow = 'hidden'"), 'full-frame material view must support Escape and prevent background scrolling');
assert.ok(baseCss.includes('.student-material-viewer.material-viewer-fullscreen') && baseCss.includes('height: 100dvh') && baseCss.includes('flex: 1 1 auto'), 'student material viewer must fill the viewport and let its content use remaining height');
console.log('self-check passed: student material full-frame viewer, return control, and Escape handling');


assert.ok(html.includes('id="student-material-loading"') && app.includes("loading?.classList.remove('hidden')"), 'student material viewer must show an immediate loading state while content is fetched');
assert.ok(app.includes("frame.classList.remove('hidden')") && app.includes("loading?.classList.add('hidden')"), 'student material loading state must be replaced by the content frame after fetch');

const materialViewerMarkup = html.slice(html.indexOf('id="student-material-viewer"'), html.indexOf('id="student-section-quizzes"'));
assert.ok(materialViewerMarkup.includes('class="material-slide-stage"') && materialViewerMarkup.includes('data-material-prev') && materialViewerMarkup.includes('data-material-next'), 'student material slide navigation must float over the loaded content stage');
assert.ok(materialViewerMarkup.includes('aria-label="Slide sebelumnya"') && materialViewerMarkup.includes('aria-label="Slide berikutnya"'), 'floating material navigation controls must have accessible labels');
assert.ok(baseCss.includes('.material-slide-nav {') && baseCss.includes('backdrop-filter: blur(8px)') && baseCss.includes('top: 50%'), 'material navigation controls must be semi-transparent, blurred, and vertically centered');
assert.ok(baseCss.includes('@media (max-width: 640px)') && baseCss.includes('width: 38px') && baseCss.includes('right: 7px'), 'floating navigation must be compact and inset on portrait mobile');
assert.ok(html.includes('class="material-slide-stage"') && (html.match(/class="material-slide-nav material-slide-nav-prev"/g) || []).length === 3, 'student, teacher, and admin material viewers must share floating navigation controls');
