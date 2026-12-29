'use strict';
const assert = require('node:assert');
const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
const reward = new Function(`${source.match(/function practiceReward[\s\S]*?\n    }\n/)[0]}; return practiceReward;`)();

assert.strictEqual(reward([]), '');
assert.match(reward([49]), /0 dari 3 bintang.*raih 50/);
assert.match(reward([50]), /1 dari 3 bintang.*raih 75/);
assert.match(reward([60, 80]), /2 dari 3 bintang.*Rekor baru: 80! · naik 20 poin.*raih 90/);
// Nilai turun: bintang dan rekor tetap milik percobaan terbaik.
assert.doesNotMatch(reward([90, 40]), /Rekor baru|naik|raih/);
assert.match(reward([90, 40]), /3 dari 3 bintang.*Rekor 90/);
console.log('self-check passed: practice stars and personal record');
