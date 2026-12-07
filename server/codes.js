// Личные коды участников и HMAC-хеши.
import { randomInt, createHmac } from 'node:crypto';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateCode() {
  let s = '';
  for (let i = 0; i < 6; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return `${s.slice(0, 3)}-${s.slice(3)}`;
}

export function normalizeCode(raw) {
  if (typeof raw !== 'string') return null;
  const clean = raw.toUpperCase().split('').filter((c) => ALPHABET.includes(c)).join('');
  if (clean.length !== 6) return null;
  return `${clean.slice(0, 3)}-${clean.slice(3)}`;
}

export function hmac(secret, value) {
  return createHmac('sha256', secret).update(value).digest('hex');
}
