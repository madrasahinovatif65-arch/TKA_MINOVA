'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const api = fs.readFileSync(path.join(__dirname, '..', 'api', 'index.js'), 'utf8');

assert.match(app, /const MATERIAL_CACHE_TTL_MS = 120000/, 'material cache has a short bounded lifetime');
assert.match(app, /const MATERIAL_CACHE_LIMIT = 4/, 'material cache has a small bounded entry count');
assert.match(app, /const materialRequests = new Map\(\)/, 'concurrent requests for the same material are deduplicated');
assert.match(app, /prefetchMaterial\(id\)/, 'material content can be prefetched');
assert.match(app, /addEventListener\('pointerover', prefetchStudentMaterial\)/, 'desktop pointer intent starts prefetch');
assert.match(app, /addEventListener\('focusin', prefetchStudentMaterial\)/, 'keyboard focus starts prefetch');
assert.match(app, /addEventListener\('pointerdown', prefetchStudentMaterial\)/, 'touch/pointer press starts prefetch');
assert.match(app, /frame\.onload = \(\) =>/, 'student loading state waits for iframe document load');
assert.match(app, /}, 10000\)/, 'iframe load has a bounded fallback for external resources');
assert.match(app, /requestId !== studentMaterialOpenRequest/, 'late responses cannot replace a newer material selection');
assert.match(app, /function clearMaterialCache\(\)/, 'in-memory material cache can be cleared');
assert.ok(app.includes('materialCacheGeneration += 1'), 'logout invalidates pending requests so they cannot repopulate the cache');
assert.match(app, /materialRequests\.get\(key\) === request/, 'an old request cannot remove a newer in-flight request after cache reset');
assert.match(app, /frame\._studentMaterialLoadTimer\) clearTimeout/, 'closing the viewer clears the pending iframe fallback timer');
assert.match(app, /logout\(\) \{ clearMaterialCache\(\)/, 'material cache is cleared on logout');
assert.doesNotMatch(app, /localStorage\.(?:setItem|getItem).*material|sessionStorage\.(?:setItem|getItem).*material/i,
  'material HTML is not persisted in browser storage');

const materialRoute = api.slice(api.indexOf("const material = pathname.match"), api.indexOf("if (pathname === '/api/student/assessments')"));
assert.match(materialRoute, /if \(!me \|\| !\['admin', 'teacher', 'student'\]\.includes\(me\.role\)\)/,
  'material detail remains behind authenticated role checks');
assert.match(materialRoute, /record\.config\.material_slides\.map[\s\S]*record\.config\.stimuli\.map[\s\S]*id: 'SLIDE-'/,
  'material detail returns the slide projection, with a stimulus-only fallback');
assert.match(materialRoute, /content: htmlAssessment\.materialSlideContent\(/,
  'material slide projection passes HTML through the public content filter');
assert.doesNotMatch(materialRoute, /answerKey|correctAnswer|correctOption|gradingMetadata|scoringMetadata/i,
  'material detail never exposes assessment answer or grading metadata');


assert.match(app, /student-material-timer-pill/, 'student material viewer has a dedicated access timer pill');
assert.match(app, /formatTimer\(elapsed \* 1000\)/, 'material access time uses the same timer formatter as the exam runner');
assert.match(app, /timerPill\.classList\.toggle\('danger', !completed && remaining <= 60\)/, 'material timer uses the exam warning threshold near completion');
assert.match(app, /timerText\.textContent = completed \? 'TERPENUHI'/, 'material timer clearly marks completed access requirements');
assert.match(app, /readingDocument\.addEventListener\('scroll',[\s\S]*?\{ capture: true, passive: true \}\)/, 'parent captures scroll events from the student material document');
assert.match(app, /material-reading-scrolled/, 'student reading status can hide while scrolling down');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const studentMaterialIframe = html.slice(html.indexOf('id="student-material-viewer"')).match(/<iframe\b(?=[^>]*title="Isi materi")[^>]*>/)?.[0] || '';
assert.match(studentMaterialIframe, /sandbox="allow-same-origin"/, 'student material iframe allows parent scroll observation');
assert.doesNotMatch(studentMaterialIframe, /allow-scripts/, 'uploaded student material scripts remain disabled');
const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
assert.match(html, /id="student-material-timer-pill" class="timer-pill material-access-timer hidden"/, 'material timer reuses the exam timer pill component');
assert.match(css, /\.material-viewer-toolbar \.material-access-timer\s*\{[\s\S]*?background:var\(--primary-deep\)/, 'material timer remains legible on the light material toolbar');
assert.match(html, /class="material-slide-status"[\s\S]*id="student-material-progress"/, 'slide position and prerequisite status share one panel');
assert.match(css, /material-reading-scrolled \.material-slide-controls/, 'combined status panel hides during downward reading scroll');
assert.match(app, /material-slide-first/ , 'first slide state is exposed for navigation color styling');
assert.match(app, /material-slide-last/ , 'last slide state is exposed for navigation color styling');
assert.match(css, /material-slide-nav-prev,[\s\S]*?material-slide-nav-next \{ background:rgba\(4,120,87,\.10\); \}/, 'both navigation buttons are green at ten percent opacity by default');
assert.match(css, /material-slide-first .material-slide-nav-next,[\s\S]*?material-slide-last .material-slide-nav-prev \{ background:rgba\(255,255,255,\.10\); \}/, 'the inward navigation button is white at either end, with matching ten percent opacity');
assert.match(css, /background: rgba\(255, 255, 255, \.10\); box-shadow: none;/, 'student status overlay does not obscure the reading content');
assert.doesNotMatch(css, /material-slide-nav[^}]*background:[^}]*\.94/, 'student navigation is not rendered nearly opaque');

console.log('self-check passed: student material prefetch, cache, iframe loading, access timer, and access boundaries');
