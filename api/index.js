'use strict';
const crypto = require('node:crypto');
const store = require('./_firestore');
const limit = 1024 * 1024;
const STATE = 'app/state';

// Firestore when credentials exist, in-memory otherwise (local dev without creds).
const hasDb = () => Boolean(process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_PROJECT_ID);
const memory = new Map();
const db = {
  async get(key) {
    if (!hasDb()) return memory.get(key) ?? null;
    return (await store.getJson(key)) ?? null;
  },
  async set(key, value) {
    memory.set(key, value);
    if (hasDb()) await store.setJson(key, value);
  },
  async list(key) {
    return hasDb() ? store.listJson(key) : [];
  },
};

function reply(res, status, data) {
  if (res.headersSent) return;
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function readJson(req) {
  if (req.body !== undefined) return Promise.resolve(typeof req.body === 'string' ? JSON.parse(req.body) : req.body);
  return new Promise((resolve, reject) => {
    let body = '', size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) { reject(Error('Payload too large')); req.destroy(); return; }
      body += chunk;
    });
    req.on('end', () => { try { resolve(JSON.parse(body || '{}')); } catch { reject(Error('Invalid JSON')); } });
    req.on('error', reject);
  });
}

const sessionPath = (code) => `sessions/${code}`;
const attemptsPath = (code) => `sessions/${code}/attempts`;

async function createSession(body) {
  const valid = typeof body.title === 'string' && body.title.trim() && typeof body.html === 'string'
    && body.html.length <= limit && body.html.toLowerCase().includes('<html') && body.html.toLowerCase().includes('</html>');
  if (!valid) return { status: 400, data: { error: 'Valid HTML quiz required' } };
  // ponytail: random 6 digits with retry; a counter would need a transaction.
  let code;
  for (let i = 0; i < 5; i++) {
    code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    if (!(await db.get(sessionPath(code)))) break;
  }
  const title = body.title.trim();
  await db.set(sessionPath(code), {
    code, title: title.slice(0, 100), html: body.html,
    duration: Number.isInteger(body.duration) && body.duration >= 1 && body.duration <= 240 ? body.duration : 30,
    createdAt: Date.now(),
  });
  return { status: 201, data: { code, title, joinPath: `/join/${code}` } };
}

// Attempts live in a subcollection on Firestore; the in-memory fallback keeps
// them on the session document so local dev needs no extra state.
async function attemptsOf(code) {
  if (hasDb()) return db.list(attemptsPath(code));
  return (await db.get(sessionPath(code)))?.attempts ?? [];
}

async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.searchParams.has('path') ? '/api/' + url.searchParams.get('path') : url.pathname;
  try {
    if (pathname === '/api/data') {
      if (req.method === 'GET') return reply(res, 200, (await db.get(STATE)) || {});
      if (req.method === 'PUT') {
        const body = await readJson(req);
        if (!body || typeof body !== 'object' || JSON.stringify(body).length > limit) return reply(res, 400, { error: 'Invalid app state' });
        await db.set(STATE, body);
        return reply(res, 200, { ok: true });
      }
    }

    if (req.method === 'POST' && pathname === '/api/sessions') {
      const result = await createSession(await readJson(req));
      return reply(res, result.status, result.data);
    }

    const codeMatch = pathname.match(/^\/api\/session-code\/(\d{6})$/);
    if (req.method === 'GET' && codeMatch) {
      const session = await db.get(sessionPath(codeMatch[1]));
      return session
        ? reply(res, 200, { code: session.code, joinPath: `/join/${session.code}` })
        : reply(res, 404, { error: 'Session not found' });
    }

    const match = pathname.match(/^\/api\/join\/(\d{6})(?:\/(attempts))?$/);
    if (match) {
      const session = await db.get(sessionPath(match[1]));
      if (!session) return reply(res, 404, { error: 'Session not found' });
      if (req.method === 'GET' && !match[2]) {
        return reply(res, 200, { code: session.code, title: session.title, duration: session.duration, html: session.html });
      }
      if (req.method === 'GET' && match[2]) {
        return reply(res, 200, {
          code: session.code, title: session.title,
          attempts: (await attemptsOf(match[1])).map(({ id, name, joinedAt, answer }) => ({ id, name, joinedAt, submitted: Boolean(answer) })),
        });
      }
      if (req.method === 'POST' && match[2]) {
        const body = await readJson(req);
        const valid = typeof body.name === 'string' && body.name.trim() && body.name.trim().length <= 80
          && typeof body.answer === 'string' && body.answer.length <= 20000;
        if (!valid) return reply(res, 400, { error: 'Name and answer required' });
        const attempts = await attemptsOf(match[1]);
        if (attempts.length >= 200) return reply(res, 429, { error: 'Session response limit reached' });
        const attempt = { id: crypto.randomUUID(), name: body.name.trim(), joinedAt: Date.now(), answer: body.answer };
        if (hasDb()) await db.set(`${attemptsPath(match[1])}/${attempt.id}`, attempt);
        else await db.set(sessionPath(match[1]), { ...session, attempts: [...attempts, attempt] });
        return reply(res, 201, { ok: true });
      }
    }

    return reply(res, 404, { error: 'API route not found' });
  } catch (e) {
    const status = e.message === 'Payload too large' ? 413 : e.message === 'Invalid JSON' ? 400 : 500;
    return reply(res, status, { error: e.message || 'Bad request' });
  }
}

module.exports = handler;
