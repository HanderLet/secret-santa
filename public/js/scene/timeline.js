// Чистые функции анимации: easing, интерполяция и таймлайн из треков.

const clamp01 = (p) => (p < 0 ? 0 : p > 1 ? 1 : p);

export const ease = {
  linear: (p) => p,
  inQuad: (p) => p * p,
  outQuad: (p) => 1 - (1 - p) * (1 - p),
  inOutQuad: (p) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2),
  outBack: (p) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
  },
  outBounce: (p) => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (p < 1 / d1) return n1 * p * p;
    if (p < 2 / d1) return n1 * (p -= 1.5 / d1) * p + 0.75;
    if (p < 2.5 / d1) return n1 * (p -= 2.25 / d1) * p + 0.9375;
    return n1 * (p -= 2.625 / d1) * p + 0.984375;
  },
};

export const lerp = (a, b, p) => a + (b - a) * p;

export class Timeline {
  constructor() {
    this.tracks = [];
    this.calls = [];
  }

  add(at, dur, fn, easeFn = ease.linear) {
    this.tracks.push({ at, dur, fn, easeFn, finished: false });
    return this;
  }

  call(at, fn) {
    this.calls.push({ at, fn, fired: false });
    return this;
  }

  get duration() {
    let d = 0;
    for (const t of this.tracks) d = Math.max(d, t.at + t.dur);
    for (const c of this.calls) d = Math.max(d, c.at);
    return d;
  }

  update(t) {
    for (const tr of this.tracks) {
      if (tr.finished || t < tr.at) continue;
      const p = tr.dur > 0 ? clamp01((t - tr.at) / tr.dur) : 1;
      tr.fn(tr.easeFn(p));
      if (p >= 1) tr.finished = true;
    }
    for (const c of this.calls) {
      if (!c.fired && t >= c.at) {
        c.fired = true;
        c.fn();
      }
    }
  }

  done(t) {
    return t >= this.duration;
  }
}
