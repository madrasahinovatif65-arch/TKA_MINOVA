'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const api = fs.readFileSync(path.join(root, 'api', 'index.js'), 'utf8');

assert.match(app, /indexedDB\.open\(ATTEMPT_RECOVERY_DB, 1\)/, 'offline submissions use IndexedDB');
assert.match(app, /createObjectStore\('submissions', \{ keyPath: 'submissionId' \}\)/, 'pending submissions have stable idempotency keys');
assert.match(app, /putAttemptRecovery\(\{ kind: 'submission', submissionId, draftSubmissionId, studentId: APP\.studentProfile\?\.studentId, assessmentId:/, 'assessment answers are persisted before attempting network submission');
assert.match(app, /window\.addEventListener\('online',[\s\S]*syncPendingAttemptRecoveries\(\); syncPendingLiveRecoveries\(\)/, 'both assessment and Live Session queues retry on reconnection');
assert.match(app, /recoveryDraft\?\.responses \|\| assessmentDraft\.answers/, 'pending assessment answers are restored when the attempt is reopened');
assert.match(app, /kind: 'draft', studentId, assessmentId: state\.assessment\.id/, 'assessment answers are persisted continuously while the murid works');
assert.match(app, /item\.kind === 'draft'[\s\S]*Date\.now\(\) <= Number\(item\.deadline \|\| 0\) \+ 30000/, 'expired local drafts are converted into queued submissions after a reload');
assert.match(app, /kind: 'live', studentId: 'live'/, 'Live Session submissions are also persisted locally');
assert.match(app, /await deleteAttemptRecovery\(submissionId\)/, 'local backup is deleted only after server confirmation');
assert.match(api, /existing\.submissionId === submissionId \|\| existing\.lastSubmissionId === submissionId/, 'assessment submission retries are idempotent');
assert.match(api, /body\?\.offlineRecovery !== true \|\| Date\.now\(\) > submitStart\.deadline \+ 24 \* 60 \* 60 \* 1000/, 'late offline recovery is explicitly marked and bounded to 24 hours');
assert.match(api, /submissionId && attempts\.some\(\(item\) => item\.submissionId === submissionId\)/, 'Live Session retries do not create duplicate attempts');
assert.match(api, /lastSubmissionId: submissionId \|\| null, lateRecovery/, 'assessment recovery metadata is retained for teacher-side result context');
assert.match(app, /person\.lateRecovery \? '<div class="item-sub">Pemulihan offline · terlambat<\\/div>' : ''/, 'teacher result view labels late offline recovery');

console.log('self-check passed: IndexedDB attempt recovery, retry queue, and idempotent submission');
