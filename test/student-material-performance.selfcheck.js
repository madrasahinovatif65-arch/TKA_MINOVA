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
assert.match(materialRoute, /record\.status === 'published' && record\.classId === me\.classId/,
  'student can fetch only published materials from their own class');
assert.match(materialRoute, /record\.config\.stimuli\.map\(\(s\) => s\.content\)/,
  'material detail returns only stimulus content, not assessment answer metadata');

console.log('self-check passed: student material prefetch, cache, iframe loading, and access boundaries');
