'use strict';
// Self-check for api/_firestore.js: verifies the JWT flow and REST payloads
// without touching Google. Run: node test/firestore.selfcheck.js
const assert = require('node:assert');
const crypto = require('node:crypto');

const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({
  project_id: 'demo-project',
  client_email: 'svc@demo-project.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
});

const calls = [];
globalThis.fetch = async (url, options = {}) => {
  calls.push({ url, options });
  if (url.includes('oauth2.googleapis.com')) {
    return { ok: true, status: 200, json: async () => ({ access_token: 'token-123' }) };
  }
  if (options.method === 'PATCH') return { ok: true, status: 200, json: async () => ({}) };
  // Real Firestore lists a missing collection as 200 with no documents.
  if (url.includes('/missing?pageSize')) return { ok: true, status: 200, json: async () => ({}) };
  if (url.includes('/missing')) return { ok: false, status: 404, json: async () => ({}) };
  if (url.includes('pageSize=300')) {
    return { ok: true, status: 200, json: async () => ({ documents: [{ fields: { payload: { stringValue: '{"id":"a1"}' } } }] }) };
  }
  return { ok: true, status: 200, json: async () => ({ fields: { payload: { stringValue: '{"id":"x1","name":"7A"}' } } }) };
};

const store = require('../api/_firestore.js');

(async () => {
  assert.deepStrictEqual(await store.getJson('app/state'), { id: 'x1', name: '7A' });
  assert.deepStrictEqual(await store.listJson('sessions/123456/attempts'), [{ id: 'a1' }]);
  assert.strictEqual(await store.getJson('missing'), null);
  assert.deepStrictEqual(await store.listJson('missing'), []);

  await store.setJson('app/state', { id: 'x1' });
  const patch = calls.find((c) => c.options.method === 'PATCH');
  assert.ok(patch.url.includes('/documents/app/state'), 'PATCH targets the document path');
  assert.ok(patch.url.includes('updateMask.fieldPaths=payload'), 'PATCH sets the update mask');
  assert.deepStrictEqual(JSON.parse(patch.options.body), { fields: { payload: { stringValue: '{"id":"x1"}' } } });

  const token = calls.find((c) => c.url.includes('oauth2.googleapis.com'));
  const assertion = new URLSearchParams(token.options.body).get('assertion');
  const [header, payload, signature] = assertion.split('.');
  assert.strictEqual(JSON.parse(Buffer.from(header, 'base64url')).alg, 'RS256');
  assert.strictEqual(JSON.parse(Buffer.from(payload, 'base64url')).iss, 'svc@demo-project.iam.gserviceaccount.com');
  assert.ok(crypto.createVerify('RSA-SHA256').update(`${header}.${payload}`).verify(privateKey, signature, 'base64url'), 'JWT signature verifies');

  await store.getJson('app/state');
  assert.strictEqual(calls.filter((c) => c.url.includes('oauth2.googleapis.com')).length, 1, 'token is cached');

  console.log('self-check passed: firestore REST + JWT');
})().catch((error) => { console.error('self-check failed:', error.message); process.exit(1); });
