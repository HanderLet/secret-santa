// Все маршруты /api/*. Чистая функция от Request и зависимостей — так её легко тестировать.
import { normalizeName, limitText } from './names.js';
import { generateCode, normalizeCode, hmac } from './codes.js';
import { signSession, verifySession, sessionCookie, clearCookie, readCookie, safeEqual } from './session.js';

const MAX_BODY = 4096;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOO_MANY = new Set(['rate_limited', 'locked']);

class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
  });
}

function fromRpc(result) {
  if (result && result.ok === false) return json(result, TOO_MANY.has(result.error) ? 429 : 400);
  return json(result);
}

async function readBody(request) {
  const text = await request.text();
  if (text.length > MAX_BODY) throw new HttpError(413, 'too_large');
  if (!text) return {};
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('not object');
    return data;
  } catch {
    throw new HttpError(400, 'invalid');
  }
}

function clientIp(request) {
  const fwd = request.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return request.headers.get('x-real-ip') || 'unknown';
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function submit(request, { db, env }) {
  const body = await readBody(request);
  if (typeof body.website === 'string' && body.website.trim()) throw new HttpError(400, 'invalid');
  const n = normalizeName(body.name);
  if (!n) throw new HttpError(400, 'invalid');
  let wish;
  let noGift;
  try {
    wish = limitText(body.wish);
    noGift = limitText(body.noGift);
  } catch {
    throw new HttpError(400, 'invalid');
  }
  const code = generateCode();
  const result = await db.rpc('santa_submit', {
    p_name: n.name,
    p_name_key: n.key,
    p_wish: wish,
    p_no_gift: noGift,
    p_code_hash: hmac(env.SECRET, code),
    p_ip_hash: hmac(env.SECRET, `ip:${clientIp(request)}`),
  });
  if (!result || result.ok !== true) return fromRpc(result);
  return json({ ok: true, name: n.name, code });
}

async function draw(request, { db, env }) {
  const body = await readBody(request);
  const n = normalizeName(body.name);
  const code = normalizeCode(body.code);
  if (!n || !code) throw new HttpError(400, 'bad_credentials');
  return fromRpc(await db.rpc('santa_draw', { p_name_key: n.key, p_code_hash: hmac(env.SECRET, code) }));
}

async function login(request, { env, now, loginDelayMs = 500 }) {
  const body = await readBody(request);
  const ok = !!env.ADMIN_PASSWORD && typeof body.password === 'string' && safeEqual(body.password, env.ADMIN_PASSWORD);
  if (!ok) {
    await sleep(loginDelayMs);
    throw new HttpError(401, 'bad_password');
  }
  return json({ ok: true }, 200, { 'set-cookie': sessionCookie(signSession(env.SECRET, now())) });
}

async function admin(action, request, deps) {
  const { db, env, now } = deps;
  if (!verifySession(env.SECRET, readCookie(request, 'santa_admin'), now())) throw new HttpError(401, 'unauthorized');
  const method = request.method;
  const need = (m) => {
    if (method !== m) throw new HttpError(405, 'method_not_allowed');
  };
  switch (action) {
    case 'list':
      need('GET');
      return fromRpc(await db.rpc('santa_admin_list'));
    case 'pairs':
      need('GET');
      return fromRpc(await db.rpc('santa_admin_pairs'));
    case 'deadline': {
      need('POST');
      const body = await readBody(request);
      let iso = null;
      if (body.deadline !== null && body.deadline !== undefined) {
        const d = new Date(body.deadline);
        if (typeof body.deadline !== 'string' || Number.isNaN(d.getTime())) throw new HttpError(400, 'invalid');
        iso = d.toISOString();
      }
      return fromRpc(await db.rpc('santa_admin_set_deadline', { p_deadline: iso }));
    }
    case 'close':
      need('POST');
      await readBody(request);
      return fromRpc(await db.rpc('santa_admin_set_deadline', { p_deadline: new Date(now()).toISOString() }));
    case 'delete': {
      need('POST');
      const body = await readBody(request);
      if (typeof body.id !== 'string' || !UUID_RE.test(body.id)) throw new HttpError(400, 'invalid');
      return fromRpc(await db.rpc('santa_admin_delete', { p_id: body.id }));
    }
    case 'reset-code': {
      need('POST');
      const body = await readBody(request);
      if (typeof body.id !== 'string' || !UUID_RE.test(body.id)) throw new HttpError(400, 'invalid');
      const code = generateCode();
      const result = await db.rpc('santa_admin_reset_code', { p_id: body.id, p_code_hash: hmac(env.SECRET, code) });
      if (!result || result.ok !== true) return fromRpc(result);
      return json({ ok: true, code });
    }
    default:
      throw new HttpError(404, 'not_found');
  }
}

export async function handle(request, deps) {
  try {
    const { pathname } = new URL(request.url);
    const path = pathname.replace(/\/+$/, '');
    const method = request.method;

    if (path === '/api/state') {
      if (method !== 'GET') throw new HttpError(405, 'method_not_allowed');
      return fromRpc(await deps.db.rpc('santa_state'));
    }
    if (path === '/api/submit') {
      if (method !== 'POST') throw new HttpError(405, 'method_not_allowed');
      return await submit(request, deps);
    }
    if (path === '/api/draw') {
      if (method !== 'POST') throw new HttpError(405, 'method_not_allowed');
      return await draw(request, deps);
    }
    if (path === '/api/admin/login') {
      if (method !== 'POST') throw new HttpError(405, 'method_not_allowed');
      return await login(request, deps);
    }
    if (path === '/api/admin/logout') {
      return json({ ok: true }, 200, { 'set-cookie': clearCookie() });
    }
    if (path.startsWith('/api/admin/')) {
      return await admin(path.slice('/api/admin/'.length), request, deps);
    }
    throw new HttpError(404, 'not_found');
  } catch (e) {
    if (e instanceof HttpError) return json({ ok: false, error: e.code }, e.status);
    console.error('api error', e && e.message, e && e.detail);
    return json({ ok: false, error: 'db_error' }, 503);
  }
}
