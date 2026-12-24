'use strict';
// Firestore over REST. Chosen over firebase-admin so the function keeps zero
// dependencies; a service-account JWT is signed with node:crypto instead.
// ponytail: token + project cached per warm instance, one default database.
const crypto = require('node:crypto');
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/datastore';
let cached = null;

function creds() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (raw) {
    const json = JSON.parse(raw);
    return { project: json.project_id, email: json.client_email, key: json.private_key };
  }
  const project = process.env.FIREBASE_PROJECT_ID;
  const email = process.env.FIREBASE_CLIENT_EMAIL;
  const key = process.env.FIREBASE_PRIVATE_KEY;
  if (!project || !email || !key) {
    throw Error('Firebase credentials missing: set FIREBASE_SERVICE_ACCOUNT or FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY');
  }
  return { project, email, key: key.replace(/\\n/g, '\n') };
}

async function auth() {
  const account = creds();
  if (cached && cached.project === account.project && Date.now() < cached.expiresAt) return cached;
  const now = Math.floor(Date.now() / 1000);
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode({
    iss: account.email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600,
  });
  const assertion = unsigned + '.' + crypto.createSign('RSA-SHA256').update(unsigned).sign(account.key, 'base64url');
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  if (!res.ok) throw Error(`Firebase auth failed (${res.status})`);
  const { access_token: token } = await res.json();
  cached = { project: account.project, token, expiresAt: Date.now() + 55 * 60 * 1000 };
  return cached;
}

// Documents hold one JSON string so arbitrary nested app state needs no type mapping.
const toDocument = (value) => ({ fields: { payload: { stringValue: JSON.stringify(value) } } });
const fromDocument = (doc) => {
  const raw = doc?.fields?.payload?.stringValue;
  return raw ? JSON.parse(raw) : null;
};

async function endpoint(path) {
  const { project, token } = await auth();
  return {
    token,
    url: `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/${path}`,
  };
}

async function getJson(path) {
  const { url, token } = await endpoint(path);
  const res = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
  if (res.status === 404) return null;
  if (!res.ok) throw Error(`Firestore read failed (${res.status})`);
  return fromDocument(await res.json());
}

async function setJson(path, value) {
  const { url, token } = await endpoint(path);
  const res = await fetch(url + '?updateMask.fieldPaths=payload', {
    method: 'PATCH',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(toDocument(value)),
  });
  if (!res.ok) throw Error(`Firestore write failed (${res.status})`);
}

async function listAllJson(path) {
  const { url, token } = await endpoint(path);
  const results = [];
  let nextPageToken = '';
  do {
    const query = new URLSearchParams({ pageSize: '300' });
    if (nextPageToken) query.set('pageToken', nextPageToken);
    const res = await fetch(url + '?' + query, { headers: { Authorization: 'Bearer ' + token } });
    if (res.status === 404) return results;
    if (!res.ok) throw Error(`Firestore list failed (${res.status})`);
    const body = await res.json();
    results.push(...(body.documents || []).map((doc) => ({ path: doc.name.split('/documents/')[1], value: fromDocument(doc) })));
    nextPageToken = body.nextPageToken || '';
  } while (nextPageToken);
  return results;
}


async function createJson(path, value) {
  const { url, token } = await endpoint(path);
  const res = await fetch(url + '?currentDocument.exists=false', {
    method: 'PATCH',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(toDocument(value)),
  });
  if (!res.ok) {
    let details = {};
    try { details = await res.json(); } catch {}
    const apiStatus = details?.error?.status;
    if (res.status === 409 || res.status === 412 || apiStatus === 'ALREADY_EXISTS' || apiStatus === 'FAILED_PRECONDITION') {
      const error = Error('Document already exists');
      error.status = 409;
      throw error;
    }
    const error = Error(`Firestore create failed (${res.status})`);
    error.status = res.status;
    throw error;
  }
}

async function deleteJson(path) {
  const { url, token } = await endpoint(path);
  const res = await fetch(url, { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } });
  if (res.status === 404) return;
  if (!res.ok) throw Error(`Firestore delete failed (${res.status})`);
}

async function listJson(path) {
  const { url, token } = await endpoint(path);
  const res = await fetch(url + '?pageSize=300', { headers: { Authorization: 'Bearer ' + token } });
  if (res.status === 404) return [];
  if (!res.ok) throw Error(`Firestore list failed (${res.status})`);
  const body = await res.json();
  return (body.documents || []).map(fromDocument).filter(Boolean);
}

async function listEntries(path) {
  const { url, token } = await endpoint(path);
  const res = await fetch(url + '?pageSize=300', { headers: { Authorization: 'Bearer ' + token } });
  if (res.status === 404) return [];
  if (!res.ok) throw Error(`Firestore list failed (${res.status})`);
  const body = await res.json();
  return (body.documents || []).map((doc) => ({ id: doc.name.split('/').at(-1), value: fromDocument(doc) }));
}

module.exports = { getJson, setJson, createJson, listJson, listEntries, listAllJson, deleteJson };
