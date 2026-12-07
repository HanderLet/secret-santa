import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../server/router.js';
import { hmac } from '../server/codes.js';

const SECRET = 'test-secret';
const NOW = 1_700_000_000_000;

function fakeDb(responses = {}) {
  const calls = [];
  return {
    calls,
    async rpc(name, args) {
      calls.push({ name, args });
      const r = responses[name];
      if (r instanceof Error) throw r;
      return typeof r === 'function' ? r(args) : r ?? { ok: true };
    },
  };
}

function deps(db, env = {}) {
  return { db, env: { ADMIN_PASSWORD: 'correct-horse-battery', SECRET, ...env }, now: () => NOW, loginDelayMs: 0 };
}

function req(path, { method = 'GET', body, headers = {} } = {}) {
  return new Request(`https://santa.test${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
}

test('GET /api/state proxies santa_state with no-store', async () => {
  const db = fakeDb({ santa_state: { ok: true, phase: 'collecting', total: 3 } });
  const res = await handle(req('/api/state'), deps(db));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), { ok: true, phase: 'collecting', total: 3 });
});

test('submit with honeypot filled is rejected without RPC', async () => {
  const db = fakeDb();
  const res = await handle(req('/api/submit', { method: 'POST', body: { name: 'Ivan_Petrov', website: 'spam' } }), deps(db));
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, 'invalid');
  assert.equal(db.calls.length, 0);
});

test('submit with bad name or long wish is invalid', async () => {
  const db = fakeDb();
  let res = await handle(req('/api/submit', { method: 'POST', body: { name: 'ab' } }), deps(db));
  assert.equal((await res.json()).error, 'invalid');
  res = await handle(req('/api/submit', { method: 'POST', body: { name: 'Ivan_Petrov', wish: 'x'.repeat(301) } }), deps(db));
  assert.equal((await res.json()).error, 'invalid');
  assert.equal(db.calls.length, 0);
});

test('valid submit calls santa_submit with key, hashes and returns code', async () => {
  const db = fakeDb({ santa_submit: { ok: true } });
  const res = await handle(req('/api/submit', {
    method: 'POST',
    body: { name: '  Ivan_Petrov ', wish: ' книгу ', noGift: '' },
    headers: { 'x-forwarded-for': '1.2.3.4, 10.0.0.1' },
  }), deps(db));
  const data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.name, 'Ivan_Petrov');
  assert.match(data.code, /^[A-HJ-NP-Z2-9]{3}-[A-HJ-NP-Z2-9]{3}$/);
  const a = db.calls[0].args;
  assert.equal(db.calls[0].name, 'santa_submit');
  assert.equal(a.p_name, 'Ivan_Petrov');
  assert.equal(a.p_name_key, 'ivan_petrov');
  assert.equal(a.p_wish, 'книгу');
  assert.equal(a.p_no_gift, null);
  assert.equal(a.p_code_hash, hmac(SECRET, data.code));
  assert.notEqual(a.p_code_hash, data.code);
  assert.equal(a.p_ip_hash, hmac(SECRET, 'ip:1.2.3.4'));
});

test('submit duplicate maps to 400 with error code', async () => {
  const db = fakeDb({ santa_submit: { ok: false, error: 'duplicate' } });
  const res = await handle(req('/api/submit', { method: 'POST', body: { name: 'Ivan_Petrov' } }), deps(db));
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.equal(data.error, 'duplicate');
  assert.equal(data.code, undefined);
});

test('draw normalizes the code before hashing', async () => {
  const db = fakeDb({ santa_draw: { ok: true, again: false, target: { name: 'X' } } });
  const res = await handle(req('/api/draw', { method: 'POST', body: { name: 'IVAN_petrov', code: 'k7mq3p' } }), deps(db));
  assert.equal(res.status, 200);
  assert.equal(db.calls[0].args.p_code_hash, hmac(SECRET, 'K7M-Q3P'));
  assert.equal(db.calls[0].args.p_name_key, 'ivan_petrov');
});

test('draw with malformed code is bad_credentials without RPC', async () => {
  const db = fakeDb();
  const res = await handle(req('/api/draw', { method: 'POST', body: { name: 'Ivan_Petrov', code: '12' } }), deps(db));
  assert.equal((await res.json()).error, 'bad_credentials');
  assert.equal(db.calls.length, 0);
});

test('locked and rate_limited map to 429', async () => {
  let db = fakeDb({ santa_draw: { ok: false, error: 'locked' } });
  let res = await handle(req('/api/draw', { method: 'POST', body: { name: 'Ivan_Petrov', code: 'K7M-Q3P' } }), deps(db));
  assert.equal(res.status, 429);
  db = fakeDb({ santa_submit: { ok: false, error: 'rate_limited' } });
  res = await handle(req('/api/submit', { method: 'POST', body: { name: 'Ivan_Petrov' } }), deps(db));
  assert.equal(res.status, 429);
});

test('admin routes require session', async () => {
  const db = fakeDb();
  const res = await handle(req('/api/admin/list'), deps(db));
  assert.equal(res.status, 401);
  assert.equal(db.calls.length, 0);
});

test('admin login rejects wrong password and empty configured password', async () => {
  let res = await handle(req('/api/admin/login', { method: 'POST', body: { password: 'nope' } }), deps(fakeDb()));
  assert.equal(res.status, 401);
  assert.equal(res.headers.get('set-cookie'), null);
  res = await handle(req('/api/admin/login', { method: 'POST', body: { password: '' } }), deps(fakeDb(), { ADMIN_PASSWORD: '' }));
  assert.equal(res.status, 401);
});

test('admin login sets cookie that unlocks admin list', async () => {
  const db = fakeDb({ santa_admin_list: { ok: true, items: [] } });
  const login = await handle(req('/api/admin/login', { method: 'POST', body: { password: 'correct-horse-battery' } }), deps(db));
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie');
  assert.ok(cookie.includes('HttpOnly') && cookie.includes('SameSite=Strict'));
  const token = cookie.split(';')[0];
  const res = await handle(req('/api/admin/list', { headers: { cookie: token } }), deps(db));
  assert.equal(res.status, 200);
  assert.equal(db.calls[0].name, 'santa_admin_list');
});

async function adminCookie(db) {
  const login = await handle(req('/api/admin/login', { method: 'POST', body: { password: 'correct-horse-battery' } }), deps(db));
  return login.headers.get('set-cookie').split(';')[0];
}

test('admin deadline validates and passes ISO or null', async () => {
  const db = fakeDb();
  const cookie = await adminCookie(db);
  let res = await handle(req('/api/admin/deadline', { method: 'POST', body: { deadline: 'not a date' }, headers: { cookie } }), deps(db));
  assert.equal(res.status, 400);
  res = await handle(req('/api/admin/deadline', { method: 'POST', body: { deadline: '2026-12-20T16:00:00.000Z' }, headers: { cookie } }), deps(db));
  assert.equal(res.status, 200);
  assert.deepEqual(db.calls.at(-1), { name: 'santa_admin_set_deadline', args: { p_deadline: '2026-12-20T16:00:00.000Z' } });
  res = await handle(req('/api/admin/deadline', { method: 'POST', body: { deadline: null }, headers: { cookie } }), deps(db));
  assert.deepEqual(db.calls.at(-1).args, { p_deadline: null });
  res = await handle(req('/api/admin/close', { method: 'POST', body: {}, headers: { cookie } }), deps(db));
  assert.deepEqual(db.calls.at(-1).args, { p_deadline: new Date(NOW).toISOString() });
});

test('admin reset-code returns new code and stores only its hash', async () => {
  const db = fakeDb();
  const cookie = await adminCookie(db);
  const res = await handle(req('/api/admin/reset-code', { method: 'POST', body: { id: '00000000-0000-0000-0000-000000000001' }, headers: { cookie } }), deps(db));
  const data = await res.json();
  assert.match(data.code, /^[A-HJ-NP-Z2-9]{3}-[A-HJ-NP-Z2-9]{3}$/);
  assert.equal(db.calls.at(-1).args.p_code_hash, hmac(SECRET, data.code));
});

test('admin delete requires uuid', async () => {
  const db = fakeDb();
  const cookie = await adminCookie(db);
  const res = await handle(req('/api/admin/delete', { method: 'POST', body: { id: "x'; drop" }, headers: { cookie } }), deps(db));
  assert.equal(res.status, 400);
});

test('oversized body is 413, bad JSON is 400, unknown path 404', async () => {
  const db = fakeDb();
  let res = await handle(req('/api/submit', { method: 'POST', body: JSON.stringify({ name: 'x'.repeat(5000) }) }), deps(db));
  assert.equal(res.status, 413);
  res = await handle(req('/api/submit', { method: 'POST', body: '{bad' }), deps(db));
  assert.equal(res.status, 400);
  res = await handle(req('/api/nope'), deps(db));
  assert.equal(res.status, 404);
});

test('db failure is 503 db_error', async () => {
  const db = fakeDb({ santa_state: new Error('db_error') });
  const res = await handle(req('/api/state'), deps(db));
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, 'db_error');
});

test('wrong method is 405', async () => {
  const res = await handle(req('/api/submit'), deps(fakeDb()));
  assert.equal(res.status, 405);
});

test('vercel entry restores rewritten path from ?route=', async () => {
  const { restorePath } = await import('../api/index.js');
  const r = restorePath(new Request('https://santa.test/api?route=admin/list', { headers: { cookie: 'a=1' } }));
  assert.equal(new URL(r.url).pathname, '/api/admin/list');
  assert.equal(r.headers.get('cookie'), 'a=1');
  const same = restorePath(new Request('https://santa.test/api/state'));
  assert.equal(new URL(same.url).pathname, '/api/state');
});

test('restorePath keeps POST body', async () => {
  const { restorePath } = await import('../api/index.js');
  const r = restorePath(new Request('https://santa.test/api?route=submit', { method: 'POST', body: '{"name":"Ivan_Petrov"}' }));
  assert.equal(new URL(r.url).pathname, '/api/submit');
  assert.equal(await r.text(), '{"name":"Ivan_Petrov"}');
});
