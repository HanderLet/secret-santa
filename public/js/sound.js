// Звуки синтезируются WebAudio: без файлов и чужих сэмплов. AudioContext создаётся после первого жеста.

let ctx = null;
let master = null;
let muted = false;

try {
  muted = localStorage.getItem('santa_muted') === '1';
} catch {
  muted = false;
}

function ac() {
  if (muted) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.35;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone({ freq, to = freq, dur = 0.15, type = 'square', vol = 0.3, delay = 0 }) {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function noise({ dur = 0.2, vol = 0.25, from = 1200, to = 300, delay = 0, q = 1 }) {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + delay;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = q;
  f.frequency.setValueAtTime(from, t0);
  f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t0);
}

export const sfx = {
  click: () => { tone({ freq: 900, to: 500, dur: 0.05, vol: 0.25 }); tone({ freq: 300, to: 200, dur: 0.08, vol: 0.2, delay: 0.04 }); },
  clunk: () => { tone({ freq: 140, to: 60, dur: 0.18, type: 'triangle', vol: 0.5 }); noise({ dur: 0.12, vol: 0.2, from: 600, to: 200 }); },
  ding: () => { tone({ freq: 1318, dur: 0.25, type: 'triangle', vol: 0.18 }); tone({ freq: 1976, dur: 0.18, type: 'sine', vol: 0.08, delay: 0.02 }); },
  pop: () => { tone({ freq: 500, to: 1200, dur: 0.12, type: 'square', vol: 0.18 }); noise({ dur: 0.3, vol: 0.12, from: 3000, to: 800 }); },
  whoosh: () => noise({ dur: 0.45, vol: 0.25, from: 400, to: 2400, q: 0.7 }),
  hum: () => { tone({ freq: 70, to: 90, dur: 1.2, type: 'sawtooth', vol: 0.08 }); tone({ freq: 140, to: 160, dur: 1.2, type: 'square', vol: 0.03 }); },
  rustle: () => noise({ dur: 0.25, vol: 0.15, from: 4000, to: 2500, q: 0.5 }),
  firework: () => {
    noise({ dur: 0.6, vol: 0.25, from: 1500, to: 200 });
    [0.15, 0.25, 0.32, 0.45].forEach((d) => noise({ dur: 0.08, vol: 0.12, from: 5000, to: 3000, delay: d }));
  },
  chime: () => [784, 988, 1175, 1568].forEach((f, i) => tone({ freq: f, dur: 0.3, type: 'triangle', vol: 0.15, delay: i * 0.09 })),
};

export function setMuted(b) {
  muted = !!b;
  try {
    localStorage.setItem('santa_muted', muted ? '1' : '0');
  } catch {
    /* хранилище недоступно — звук просто не запомнится */
  }
  if (muted && ctx) ctx.suspend();
}

export function isMuted() {
  return muted;
}

// Разблокировать звук на первом жесте пользователя.
export function unlock() {
  ac();
}
