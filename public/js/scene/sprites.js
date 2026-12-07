// Оригинальные пиксельные спрайты сцены. Каждый спрайт — строки символов, символ → цвет палитры.
// Часть спрайтов нарисована вручную, текстуры (доски, камень, огонь) собираются кодом из сида.

export const PALETTE = {
  k: '#1a1410', w: '#f4f8ff', g: '#c9d3e6', G: '#8f9bb3',
  s: '#7b7b83', S: '#5b5b63', l: '#a3a3ab', d: '#45454c',
  p: '#a0703f', P: '#7d5530', q: '#bb8650', b: '#5a3a1f', j: '#3f2714',
  r: '#ff3b2f', R: '#6e1d16', y: '#ffe27a', Y: '#ffad33', o: '#ff7a1f', O: '#d9461a',
  e: '#2f7d3a', E: '#1d5527', f: '#4fa84a',
  n: '#f3e6c4', N: '#c9b27a', i: '#1c2440',
  c: '#c0392b', C: '#86261d', h: '#e8574a', u: '#ffd23f', U: '#c99a1a',
  a: '#3b2a1a', m: '#5e4128', z: '#4a4a52', Z: '#2c2c33', x: '#74747e',
  B: '#4c86ff', v: '#7ec8ff', V: '#cdeeff', t: '#ff5ea8', T: '#7cff6b',
};

// ---------- утилиты ----------

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function grid(w, h, fn) {
  const rows = [];
  for (let y = 0; y < h; y++) {
    let row = '';
    for (let x = 0; x < w; x++) row += fn(x, y) || '.';
    rows.push(row);
  }
  return rows;
}

// Ручные спрайты пишутся без хвостовых точек: дополняем до самой длинной строки.
function hand(rows, palette) {
  const w = Math.max(...rows.map((r) => r.length));
  return { rows: rows.map((r) => r.padEnd(w, '.')), palette };
}

// ---------- текстуры ----------

function planks(seed) {
  const r = rng(seed);
  const offs = [0, 1, 2, 3].map(() => 4 + Math.floor(r() * 8));
  return grid(16, 16, (x, y) => {
    const band = Math.floor(y / 4);
    if (y % 4 === 3) return 'P';
    if (x === offs[band]) return 'P';
    if (y % 4 === 0) return 'q';
    const n = r();
    return n < 0.06 ? 'q' : n > 0.94 ? 'P' : 'p';
  });
}

function stoneBrick(seed) {
  const r = rng(seed);
  return grid(16, 16, (x, y) => {
    if (y === 7 || y === 15) return 'd';
    if ((y < 7 && x === 15) || (y > 7 && x === 7)) return 'd';
    if (y === 0 || y === 8) return 'l';
    const n = r();
    return n < 0.15 ? 'S' : n > 0.88 ? 'l' : 's';
  });
}

function fire(frame) {
  const r = rng(77 + frame * 13);
  const heights = Array.from({ length: 20 }, (_, x) => {
    const c = 1 - Math.abs(x - 9.5) / 10;
    return Math.floor(4 + c * 9 + r() * 4 * c);
  });
  return grid(20, 14, (x, y) => {
    const h = heights[x];
    const fromBottom = 13 - y;
    if (fromBottom > h) return null;
    const k = fromBottom / h;
    if (k > 0.85) return r() < 0.5 ? 'O' : null;
    if (k > 0.55) return 'o';
    if (k > 0.25) return 'Y';
    return 'y';
  });
}

function lamp(on) {
  return grid(16, 16, (x, y) => {
    const edge = x === 0 || y === 0 || x === 15 || y === 15;
    if (edge) return on ? 'U' : 'a';
    const inner = x === 1 || y === 1 || x === 14 || y === 14;
    if (inner) return on ? 'Y' : 'j';
    const cell = ((Math.floor(x / 3) + Math.floor(y / 3)) % 2 === 0);
    if (on) return cell ? 'y' : (x + y) % 5 === 0 ? 'w' : 'Y';
    return cell ? 'm' : 'b';
  });
}

function wire(on) {
  return grid(16, 3, (x, y) => {
    if (y === 1) return on ? 'r' : 'R';
    return (x % 5 === 2) ? (on ? 'r' : 'R') : null;
  });
}

function conveyor(frame) {
  return grid(16, 8, (x, y) => {
    if (y === 0 || y === 7) return 'Z';
    if (y === 1) return ((x + frame * 2) % 6 < 3) ? 'x' : 'z';
    if (y === 6) return ((x - frame * 2 + 60) % 6 < 3) ? 'x' : 'z';
    if (x === 0 || x === 15) return 'Z';
    return ((x + frame * 2) % 8 === 0) ? 'Z' : 'z';
  });
}

function tree() {
  const r = rng(5);
  const w = 40, h = 64;
  const tiers = [
    { top: 6, bottom: 22, half: 9 },
    { top: 16, bottom: 36, half: 14 },
    { top: 28, bottom: 50, half: 19 },
  ];
  return grid(w, h, (x, y) => {
    const cx = 19.5;
    // звезда
    if (y <= 5) {
      const dx = Math.abs(x - cx);
      if (y === 2 && dx < 3) return 'u';
      if ((y === 1 || y === 3) && dx < 1.5) return 'u';
      if ((y === 0 || y === 4) && dx < 0.6) return 'y';
      if (y === 5 && dx < 0.6) return 'U';
      return null;
    }
    // ствол
    if (y >= 50) return Math.abs(x - cx) < 3 ? (y > 59 ? null : (x % 2 ? 'b' : 'j')) : null;
    for (let i = tiers.length - 1; i >= 0; i--) {
      const t = tiers[i];
      if (y < t.top || y > t.bottom) continue;
      const k = (y - t.top) / (t.bottom - t.top);
      const half = 1 + k * t.half;
      const dx = Math.abs(x - cx);
      if (dx > half) continue;
      if (y === t.bottom || dx > half - 1) return 'E';
      if (y > t.bottom - 2 && r() < 0.6) return 'w'; // снег на кромке яруса
      const n = r();
      return n < 0.18 ? 'f' : n > 0.85 ? 'E' : 'e';
    }
    return null;
  });
}

function garland(frame) {
  // огоньки на ёлке поверх спрайта tree, цвета чередуются по кадрам
  const spots = [[17, 12], [22, 15], [14, 20], [25, 24], [11, 28], [19, 30], [28, 33], [9, 38], [16, 42], [24, 44], [31, 46], [7, 47], [20, 37]];
  const colors = frame ? ['t', 'u', 'B', 'T'] : ['u', 'B', 'T', 't'];
  const set = new Map(spots.map(([x, y], i) => [`${x},${y}`, colors[i % 4]]));
  return grid(40, 64, (x, y) => set.get(`${x},${y}`) || null);
}

function fireplace() {
  const r = rng(31);
  const w = 44, h = 48;
  return grid(w, h, (x, y) => {
    // полка
    if (y < 4) return y === 3 ? 'j' : (x > 0 && x < w - 1 ? 'b' : null);
    // проём
    const openL = 10, openR = 33, openT = 22;
    if (x >= openL && x <= openR && y >= openT) {
      if (y === h - 1) return 'd';
      return y < openT + 2 ? 'd' : 'k';
    }
    // кирпич
    const by = Math.floor((y - 4) / 5);
    const off = by % 2 ? 4 : 0;
    if ((y - 4) % 5 === 4) return 'S';
    if ((x + off) % 9 === 0) return 'S';
    const n = r();
    return n < 0.15 ? 'd' : n > 0.85 ? 'l' : 's';
  });
}

function desk() {
  const w = 64, h = 32;
  return grid(w, h, (x, y) => {
    if (y < 2) return 'q';
    if (y < 5) return x % 16 === 0 ? 'b' : 'p';
    if (y === 5) return 'j';
    if (y < 14 && x > 6 && x < 57) return (y === 13 ? 'j' : (x === 31 || x === 32) ? 'b' : (y === 9 && (x === 18 || x === 45)) ? 'u' : 'P');
    const leg = (x >= 3 && x <= 6) || (x >= 57 && x <= 60);
    if (leg) return x === 3 || x === 57 ? 'b' : 'P';
    return null;
  });
}

function hopper() {
  return grid(16, 16, (x, y) => {
    if (y < 2) return y === 0 ? 'Z' : 'x';
    if (y < 8) {
      if (x < 1 || x > 14) return 'Z';
      if (x < 3 || x > 12) return 'z';
      return y === 2 ? 'Z' : 'k';
    }
    const inset = y - 7;
    if (x < inset || x > 15 - inset) return null;
    if (x === inset || x === 15 - inset) return 'Z';
    return y % 3 === 0 ? 'x' : 'z';
  });
}

function dispenser() {
  const base = stoneBrick(91);
  return base.map((row, y) =>
    row.split('').map((ch, x) => {
      if (x >= 5 && x <= 10 && y >= 5 && y <= 10) {
        if (x === 5 || x === 10 || y === 5 || y === 10) return 'Z';
        return 'k';
      }
      return ch;
    }).join(''));
}

function piston(part) {
  if (part === 'base') {
    return grid(16, 16, (x, y) => {
      if (x === 15) return 'b';
      if (x > 11) return (y % 4 === 0) ? 'P' : 'q';
      if (x === 0 || y === 0 || y === 15) return 'd';
      if (x > 4 && x < 11 && y > 5 && y < 10) return 'x';
      return ((x + y) % 7 === 0) ? 'S' : 's';
    });
  }
  return grid(16, 16, (x, y) => {
    if (x > 11) return (x === 15 ? 'b' : y % 4 === 0 ? 'P' : 'q');
    if (y > 6 && y < 9) return x < 12 ? 'x' : null;
    return null;
  });
}

function sack(tied) {
  const w = 48, h = 48;
  const r = rng(tied ? 8 : 9);
  return grid(w, h, (x, y) => {
    const cx = 23.5;
    const dx = Math.abs(x - cx);
    if (y < 14) {
      if (!tied) {
        // открытое горло: обод, тёмная глубина, складки
        if (y < 2) return null;
        const half = 15 + (y - 2) * 0.35;
        if (dx > half) return null;
        if (y < 5) return dx > half - 2 ? 'C' : (y === 2 ? 'C' : 'k');
        if (y === 5 || y === 6) return (x % 5 === 0) ? 'C' : 'h';
        return (x % 6 === 0) ? 'C' : 'c';
      }
      // завязанное горлышко и бант
      if (y >= 9 && y <= 12 && dx < 8) return y === 9 || y === 12 ? 'U' : 'u';
      if (y < 9) {
        if (dx < 2 + (8 - y) * 0.7) return (x + y) % 4 === 0 ? 'C' : 'c';
        if (y >= 2 && y <= 8 && dx >= 4 && dx <= 11) {
          const lx = dx - 7.5, ly = y - 5;
          if (lx * lx / 16 + ly * ly / 9 <= 1) return (lx * lx / 16 + ly * ly / 9 > 0.45) ? 'U' : 'u';
        }
        return null;
      }
      if (dx < 7) return 'c';
      return null;
    }
    const k = (y - 14) / 33;
    const half = 9 + 14 * Math.sin(Math.min(1, 0.25 + k) * Math.PI * 0.7) - (k > 0.85 ? (k - 0.85) * 40 : 0);
    if (dx > half) return null;
    if (dx > half - 1.5 || y === h - 1) return 'C';
    if (x < cx - half * 0.4 && x > cx - half * 0.8 && y < 38 && y > 18) return 'h';
    if (x > cx + half * 0.55) return 'C';
    if (r() < 0.05) return 'C';
    return 'c';
  });
}

function glassWindow() {
  return grid(32, 32, (x, y) => {
    if (x < 2 || x > 29 || y < 2 || y > 29) return x === 0 || y === 0 || x === 31 || y === 31 ? 'j' : 'b';
    if (x === 15 || x === 16 || y === 15 || y === 16) return 'b';
    if ((x - y === 6 || x - y === 7) && y < 14) return 'V';
    return null; // прозрачное стекло: за ним рисуется улица
  });
}

function door() {
  return grid(16, 32, (x, y) => {
    if (x === 0 || x === 15 || y === 0) return 'j';
    if (y === 31) return 'j';
    if ((y === 10 || y === 22) && x > 1 && x < 14) return 'b';
    if (x === 12 && y === 16) return 'u';
    if (y > 2 && y < 9 && x > 3 && x < 12) return (x === 7 || x === 8) ? 'b' : 'y';
    return x % 5 === 0 ? 'P' : 'p';
  });
}

function villageHouse() {
  const r = rng(12);
  return grid(32, 28, (x, y) => {
    // крыша ступеньками со снегом
    if (y < 10) {
      const half = 6 + y * 1.0;
      const dx = Math.abs(x - 15.5);
      if (dx > half) return null;
      if (dx > half - 2.5) return 'w';
      return y % 3 === 0 ? 'j' : 'b';
    }
    if (x < 2 || x > 29) return null;
    if (y === 10) return 'j';
    if (x >= 6 && x <= 11 && y >= 14 && y <= 19) return x === 8 || y === 16 ? 'b' : 'y';
    if (x >= 19 && x <= 24 && y >= 16) return y === 16 ? 'j' : 'P';
    if (x === 2 || x === 29) return 'j';
    const n = r();
    return n < 0.2 ? 'q' : (y % 4 === 0 ? 'P' : 'p');
  });
}

const MOON = hand([
  '.....wwwwww',
  '...wwwwwwwwww',
  '..wwwwwwwwggww',
  '.wwwggwwwwggwww',
  '.wwwggwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwgwww',
  'wwwwwwwwwwwggwww',
  'wwwgwwwwwwwwwwww',
  'wwwggwwwwwwwwwww',
  '.wwwwwwwwggwwww',
  '.wwwwwwwwggwwww',
  '..wwwwwwwwwwww',
  '...wwwwwwwwww',
  '.....wwwwww',
]);

const PAPER = hand([
  'NNNNNNNNNNNNNN',
  'Nwnnnnnnnnnnnn',
  'NwGGGGGnnnnnnN',
  'NnnnnnnnnnnnnN',
  'NnGGGGGGGGGnnN',
  'NnnnnnnnnnnnnN',
  'NnGGGGGGnnnnnN',
  'NnnnnnnnnnnnnN',
  'NnnnnnnnnnnnNN',
  'NNNNNNNNNNNNNN',
]);

// сложенное письмо с клапаном и сургучной печатью
const PAPER_FOLDED = hand([
  'NNNNNNNNNN',
  'NwnnnnnnnN',
  'NnNnnnnNnN',
  'NnnNnnNnnN',
  'NnnnNcNnnN',
  'NnnnccCnnN',
  'NnnnnCnnnN',
  'NNNNNNNNNN',
]);

const BACK = { n: '#d6c491', w: '#e6d6a8', G: '#a8976a', N: '#9c8452' };

const CAT = hand([
  '...........o.',
  '..o.o.....oo.',
  '.ooooo...oo..',
  '.okoko.ooooo.',
  'oooooooOooooo',
  'oOooooOoooooo',
  '.ooooooooooo.',
]);
const CAT_BREATH = hand([
  '.............',
  '..o.o......o.',
  '.ooooo...ooo.',
  '.okoko.ooooo.',
  'oooooooOooooo',
  'oOooooOoooooo',
  '.ooooooooooo.',
]);

const PLUS_ONE = hand([
  '..u...uu',
  '..u..uuu',
  'uuuuu.uu',
  '..u...uu',
  '..u..uuuu',
]);

const QUILL = hand([
  '.......ww',
  '......wgw',
  '.....wgw',
  '....wgw',
  '...wgw',
  '...gw',
  '..gw',
  '..k',
  '.k',
  'k',
]);

const INKWELL = hand([
  '..jj',
  '.iiii',
  'iiiiii',
  'iVViii',
  'iiiiii',
  'iiiiii',
]);

const LEVER_UP = hand([
  '.......uu',
  '.......uU',
  '......bb',
  '......b',
  '.....bb',
  '.....b',
  '....bb',
  '....b',
  '.ddddddd',
  'dllllllld',
  'dsssssssd',
  'dsssssssd',
  'ddddddddd',
]);

const LEVER_DOWN = hand([
  '',
  '',
  '',
  '',
  '',
  '',
  '.....bbuu',
  '...bbbbuU',
  '.dbdddddd',
  'dllllllld',
  'dsssssssd',
  'dsssssssd',
  'ddddddddd',
]);

export const SPRITES = {
  planks: { rows: planks(1) },
  planks2: { rows: planks(2) },
  stoneBrick: { rows: stoneBrick(3) },
  stoneBrick2: { rows: stoneBrick(4) },
  glassWindow: { rows: glassWindow() },
  door: { rows: door() },
  tree: { rows: tree() },
  fireplace: { rows: fireplace() },
  fire0: { rows: fire(0) },
  fire1: { rows: fire(1) },
  fire2: { rows: fire(2) },
  desk: { rows: desk() },
  paper: PAPER,
  paperBack: { rows: PAPER.rows, palette: BACK },
  paperFolded: PAPER_FOLDED,
  paperFoldedBack: { rows: PAPER_FOLDED.rows.map((r) => r.replace(/[cC]/g, 'n')), palette: BACK },
  cat: { rows: CAT.rows, palette: { o: '#e08a3a', O: '#b8652a' } },
  catBreath: { rows: CAT_BREATH.rows, palette: { o: '#e08a3a', O: '#b8652a' } },
  plusOne: PLUS_ONE,
  quill: QUILL,
  inkwell: INKWELL,
  hopper: { rows: hopper() },
  wireOff: { rows: wire(false) },
  wireOn: { rows: wire(true) },
  lampOff: { rows: lamp(false) },
  lampOn: { rows: lamp(true) },
  pistonBase: { rows: piston('base') },
  pistonHead: { rows: piston('head') },
  conveyor0: { rows: conveyor(0) },
  conveyor1: { rows: conveyor(1) },
  conveyor2: { rows: conveyor(2) },
  sackOpen: { rows: sack(false) },
  sackTied: { rows: sack(true) },
  dispenser: { rows: dispenser() },
  leverUp: LEVER_UP,
  leverDown: LEVER_DOWN,
  villageHouse: { rows: villageHouse() },
  moon: MOON,
  garland0: { rows: garland(0) },
  garland1: { rows: garland(1) },
};

export function parseSprite(def) {
  const palette = { ...PALETTE, ...(def.palette || {}) };
  const rows = def.rows;
  if (!rows || !rows.length) throw new Error('empty sprite');
  const w = rows[0].length;
  const pixels = [];
  for (const row of rows) {
    if (row.length !== w) throw new Error(`ragged row: ${row.length} != ${w}`);
    for (const ch of row) {
      if (ch === '.') pixels.push(null);
      else if (palette[ch]) pixels.push(palette[ch]);
      else throw new Error(`unknown symbol "${ch}"`);
    }
  }
  return { w, h: rows.length, pixels };
}

const cache = new Map();

export function getSprite(name) {
  if (cache.has(name)) return cache.get(name);
  const def = SPRITES[name];
  if (!def) throw new Error(`no sprite ${name}`);
  const { w, h, pixels } = parseSprite(def);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  pixels.forEach((col, i) => {
    if (!col) return;
    ctx.fillStyle = col;
    ctx.fillRect(i % w, Math.floor(i / w), 1, 1);
  });
  cache.set(name, c);
  return c;
}

const silCache = new Map();

// Чёрный силуэт спрайта — для мягкой тени под запиской.
export function getSilhouette(name) {
  if (silCache.has(name)) return silCache.get(name);
  const src = getSprite(name);
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(src, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, c.width, c.height);
  silCache.set(name, c);
  return c;
}
