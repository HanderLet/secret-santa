// Сессия админки: подписанный срок действия в httpOnly-куке.
import { timingSafeEqual } from 'node:crypto';
import { hmac } from './codes.js';

const TTL_MS = 12 * 3600 * 1000;
const COOKIE = 'santa_admin';

export function signSession(secret, nowMs) {
  const exp = nowMs + TTL_MS;
  return `${exp}.${hmac(secret, `admin:${exp}`)}`;
}

export function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

export function verifySession(secret, token, nowMs) {
  if (typeof token !== 'string' || !secret) return false;
  const [expStr, sig] = token.split('.');
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || !sig) return false;
  if (!safeEqual(sig, hmac(secret, `admin:${exp}`))) return false;
  return nowMs <= exp;
}

export function sessionCookie(token) {
  return `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/api/admin; Max-Age=43200`;
}

export function clearCookie() {
  return `${COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/api/admin; Max-Age=0`;
}

export function readCookie(request, name) {
  const header = request.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
