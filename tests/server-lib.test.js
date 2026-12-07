import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeName, limitText } from '../server/names.js';
import { generateCode, normalizeCode, hmac } from '../server/codes.js';
import { signSession, verifySession, sessionCookie, clearCookie, readCookie } from '../server/session.js';
import { createDb } from '../server/supabase.js';

test('normalizeName trims and collapses spaces, key is lowercase', () => {
  assert.deepEqual(normalizeName('  Ivan   Petrov '), { name: 'Ivan Petrov', key: 'ivan petrov' });
  assert.equal(normalizeName('Иван_Петров').key, 'иван_петров');
  assert.equal(normalizeName('ЁЖИК-Ёлкин').key, 'ёжик-ёлкин');
});

test('normalizeName rejects too short, too long, odd chars, non-strings', () => {
  assert.equal(normalizeName('ab'), null);
  assert.equal(normalizeName('a'.repeat(33)), null);
  assert.equal(normalizeName('<script>'), null);
  assert.equal(normalizeName(42), null);
  assert.equal(normalizeName(null), null);
});

test('limitText returns null for empty, trims, throws when too long', () => {
  assert.equal(limitText(''), null);
  assert.equal(limitText('   '), null);
  assert.equal(limitText(undefined), null);
  assert.equal(limitText('  книгу  '), 'книгу');
  assert.throws(() => limitText('x'.repeat(301)), RangeError);
  assert.equal(limitText('x'.repeat(300)).length, 300);
});

test('generateCode has the XXX-XXX alphabet format', () => {
  const re = /^[A-HJ-NP-Z2-9]{3}-[A-HJ-NP-Z2-9]{3}$/;
  for (let i = 0; i < 1000; i++) assert.match(generateCode(), re);
});

test('normalizeCode accepts lowercase and spaces, rejects wrong length', () => {
  assert.equal(normalizeCode('k7m q3p'), 'K7M-Q3P');
  assert.equal(normalizeCode('K7M-Q3P'), 'K7M-Q3P');
  assert.equal(normalizeCode('K7M-Q3'), null);
  assert.equal(normalizeCode(null), null);
});

test('hmac is deterministic hex and secret-dependent', () => {
  assert.match(hmac('s', 'v'), /^[0-9a-f]{64}$/);
  assert.equal(hmac('s', 'v'), hmac('s', 'v'));
  assert.notEqual(hmac('s', 'v'), hmac('t', 'v'));
});

test('session valid for 12h, invalid after or when tampered', () => {
  const now = 1_000_000;
  const tok = signSession('sec', now);
  assert.equal(verifySession('sec', tok, now + 1000), true);
  assert.equal(verifySession('sec', tok, now + 12 * 3600 * 1000 + 1), false);
  assert.equal(verifySession('other', tok, now + 1000), false);
  const [exp, sig] = tok.split('.');
  assert.equal(verifySession('sec', `${Number(exp) + 99999}.${sig}`, now), false);
  assert.equal(verifySession('sec', 'garbage', now), false);
  assert.equal(verifySession('sec', null, now), false);
});

test('cookies', () => {
  const c = sessionCookie('abc');
  assert.match(c, /^santa_admin=abc;/);
  for (const part of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/api/admin', 'Max-Age=43200']) assert.ok(c.includes(part), part);
  assert.match(clearCookie(), /Max-Age=0/);
  const req = new Request('http://x/api/admin/list', { headers: { cookie: 'a=1; santa_admin=tok.123; b=2' } });
  assert.equal(readCookie(req, 'santa_admin'), 'tok.123');
  assert.equal(readCookie(new Request('http://x/'), 'santa_admin'), null);
});

function fakeFetch(status, body) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  };
  fn.calls = calls;
  return fn;
}

test('createDb posts to rpc with apikey only for sb_secret keys', async () => {
  const f = fakeFetch(200, { ok: true, phase: 'collecting' });
  const db = createDb({ url: 'https://p.supabase.co', key: 'sb_secret_x', fetchImpl: f });
  const r = await db.rpc('santa_state');
  assert.deepEqual(r, { ok: true, phase: 'collecting' });
  assert.equal(f.calls[0].url, 'https://p.supabase.co/rest/v1/rpc/santa_state');
  assert.equal(f.calls[0].init.method, 'POST');
  assert.equal(f.calls[0].init.headers.apikey, 'sb_secret_x');
  assert.equal(f.calls[0].init.headers.Authorization, undefined);
  assert.equal(f.calls[0].init.body, '{}');
});

test('createDb adds bearer for legacy JWT keys and passes args', async () => {
  const f = fakeFetch(200, { ok: true });
  const db = createDb({ url: 'https://p.supabase.co/', key: 'eyJx', fetchImpl: f });
  await db.rpc('santa_draw', { p_name_key: 'a' });
  assert.equal(f.calls[0].url, 'https://p.supabase.co/rest/v1/rpc/santa_draw');
  assert.equal(f.calls[0].init.headers.Authorization, 'Bearer eyJx');
  assert.equal(f.calls[0].init.body, '{"p_name_key":"a"}');
});

test('createDb rejects on non-2xx', async () => {
  const db = createDb({ url: 'https://p', key: 'k', fetchImpl: fakeFetch(500, { message: 'boom' }) });
  await assert.rejects(db.rpc('santa_state'), /db_error/);
});
