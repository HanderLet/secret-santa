// Нормализация РП-имени и необязательных текстов.

const NAME_RE = /^[\p{L}\p{N} _\-'.]+$/u;

export function normalizeName(raw) {
  if (typeof raw !== 'string') return null;
  const name = raw.trim().replace(/\s+/g, ' ');
  if (name.length < 3 || name.length > 32) return null;
  if (!NAME_RE.test(name)) return null;
  return { name, key: name.toLowerCase() };
}

export function limitText(raw, max = 300) {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;
  if (text.length > max) throw new RangeError('too_long');
  return text;
}
