'use strict';
// The local server must serve the frontend and nothing else from the project folder.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const handler = require('../server');

const status = (url) => new Promise((resolve) => {
  let code;
  handler({ url }, { writeHead(value) { code = value; }, end() { resolve(code); } });
});

(async () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /id="btn-toggle-admin-pin-setup"[^>]*class="[^"]*\bhidden\b/,
    'one-time admin activation control is hidden until the API confirms it is needed');
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  const styles = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
  assert.ok(app.includes("(item.programKind || item.contentType) !== fType"), 'admin filters match MINOVA document and Program kinds');
  assert.ok(!html.includes('id="quizzes-grid-container"'), 'legacy quiz grid is removed from assessment management');
  assert.match(app, /function buildAssessmentStimulusDocument\(stimulus\)/,
    'assessment viewer builds an isolated document for visual stimuli');
  assert.match(app, /setAttribute\('sandbox', ''\)/,
    'assessment stimulus iframe has no script or same-origin privileges');
  assert.match(app, /script-src 'none'/,
    'stimulus iframe CSP blocks scripts');
  assert.match(app, /img-src data:/,
    'stimulus iframe only loads embedded images');
  assert.match(app, /pointsBadge\.classList\.add\('hidden'\)/,
    'internal question point weights are hidden from students');
  assert.match(html, /id="modal-assessment-builder"/, 'visual assessment builder modal exists');
  assert.match(html, /data-add-assessment-question="MCQ"/, 'builder provides PG question action');
  assert.match(html, /data-add-assessment-question="MCMA"/, 'builder provides PGK question action');
  assert.match(html, /data-add-assessment-question="CATEGORY"/, 'builder provides category question action');
  assert.match(html, /id="assessment-builder-duration"[^>]*max="75"/, 'builder caps duration at 75 minutes');
  assert.match(html, /Maksimal 30 soal[\s\S]*PGK\/MCMA: 3 opsi A–C[\s\S]*Kategori: tepat 3 pernyataan/, 'builder explains the new question limits');
  assert.match(html, /id="btn-create-assessment"[^>]*>\+ Buat Asesmen</,
    'admin assessment menu has one assessment creation entry point');
  assert.match(html, /id="btn-create-assessment-builder"/, 'creation flow offers the visual builder');
  assert.match(html, /id="btn-create-assessment-import"/, 'creation flow offers MINOVA HTML import');
  assert.match(html, /id="admin-assessment-results-panel" class="card hidden"/, 'assessment analysis is inline in the management menu');
  assert.doesNotMatch(html, /data-section="assessment-results"|id="section-assessment-results"/,
    'assessment analysis no longer has a separate admin menu');
  assert.doesNotMatch(html, /id="btn-add-quiz-structured"/, 'legacy structured quiz creation is no longer offered as a new-question entry point');
  assert.match(html, /Manajemen Asesmen<\/button>/, 'teacher navigation uses assessment terminology');
  assert.match(html, /id="assessment-builder-image-file"/, 'builder offers a normal image-file input');
  assert.match(app, /\$\$\('\[data-add-assessment-question\]'\)\.forEach/, 'all add-question buttons are bound safely');
  assert.match(app, /function buildAssessmentBuilderConfig\(\)/, 'builder assembles the MINOVA assessment config');
  assert.match(app, /btn-create-assessment'\)\.addEventListener\('click', \(\) => openModal\('modal-assessment-create'\)\)/,
    'admin management screen opens the unified creation choice');
  assert.match(app, /if \(switchAdminSection\('quizzes'\) === false\) return;/,
    'assessment results return to the unified management menu');
  assert.match(app, /question\.type === 'CATEGORY' \? 'PG Kompleks Kategori'/,
    'category questions have an explicit category label instead of falling through to a legacy type');
  assert.match(app, /type === 'MCMA' \? \['A', 'B', 'C'\]/, 'builder creates exactly three MCMA options');
  assert.match(app, /\{ id: 'S3', text: '', answer: '' \}/, 'builder creates three category rows without a forced key pattern');
  assert.match(app, /config\.questions\.length > 30/, 'builder blocks more than 30 questions');
  assert.match(app, /config\.duration_minutes > 75/, 'builder blocks durations above 75 minutes');
  assert.doesNotMatch(app, /data-ab-add-statement|data-ab-remove-statement/, 'category builder cannot add or remove required rows');
  assert.match(app, /else if \(question\.type === 'CATEGORY'\)/,
    'category questions use the category statement editor');
  assert.match(app, /if \(!quizId && mode === 'structured'\)\s*\{\s*openAssessmentBuilder\(\);/,
    'attempts to create a new legacy structured quiz are redirected to the TKA assessment builder');
  assert.match(app, /ApiClient\.createAssessment\(payload\.config/, 'builder persists through the authenticated API');
  assert.match(styles, /\.is-frame\.is-long \.assessment-stimulus-content\s*\{[^}]*height:320px[\s\S]*\.assessment-stimulus-frame\s*\{[^}]*width:calc\(100%/,
    'visual stimulus iframe has bounded responsive layout');

  const overviewStart = html.indexOf('id="section-overview"');
  const securityCard = html.indexOf('class="card admin-security-card"');
  const overviewEnd = html.indexOf('<!-- ================= SECTION: CLASSES & STUDENTS ================= -->');
  assert.ok(securityCard > overviewStart && securityCard < overviewEnd,
    'admin security card remains inside overview after the dashboard summary content');
  assert.ok(html.indexOf('overview-recent-sessions') < securityCard,
    'admin security card appears after the overview content grid');

  for (const url of ['/', '/join/123456', '/app.js', '/mobile.css?v=1', '/logo-mi.png']) assert.equal(await status(url), 200, url);
  for (const url of ['/.env.local', '/server.js', '/AGENTS.md', '/test/static.selfcheck.js', '/..%2f.env.local', '//server.js']) {
    assert.equal(await status(url), 404, url);
  }
  console.log('self-check passed: local server exposes only frontend files');
})();
