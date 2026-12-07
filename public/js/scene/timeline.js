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
    this.events = [];
    this.sorted = true;
  }

  add(at, dur, fn, easeFn = ease.linear) {
    this.events.push({ kind: 'track', at, dur, fn, easeFn, finished: false, order: this.events.length });
    this.sorted = false;
    return this;
  }

  call(at, fn) {
    this.events.push({ kind: 'call', at, fn, fired: false, order: this.events.length });
    this.sorted = false;
    return this;
  }

  get duration() {
    let d = 0;
    for (const e of this.events) d = Math.max(d, e.kind === 'track' ? e.at + e.dur : e.at);
    return d;
  }

  update(t) {
    if (!this.sorted) {
      this.events.sort((a, b) => a.at - b.at || a.order - b.order);
      this.sorted = true;
    }
    for (const e of this.events) {
      if (t < e.at) break;
      if (e.kind === 'call') {
        if (!e.fired) {
          e.fired = true;
          e.fn();
        }
        continue;
      }
      if (e.finished) continue;
      const end = e.at + e.dur;
      const p = e.dur > 0 && t < end - 1e-9 ? clamp01((t - e.at) / e.dur) : 1;
      e.fn(e.easeFn(p));
      if (p >= 1) e.finished = true;
    }
  }

  done(t) {
    return t >= this.duration;
  }
}
