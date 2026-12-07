// Раскадровки: въезд в домик, «записка → машина → мешок» и «рычаг → раздатчик → имя».
import { Timeline, ease, lerp } from './timeline.js';

const WIRE_X0 = 212;
const WIRE_SPAN = 90;

function sfxCall(hooks, name) {
  const f = hooks && hooks.sfx && hooks.sfx[name];
  if (f) f();
}

function burst(d, kind, x, y) {
  if (d.particles) d.particles.burst(kind, x, y);
}

function camTo(tl, s, at, dur, to, easeFn = ease.inOutQuad) {
  let from = null;
  tl.add(at, dur, (p) => {
    if (!from) from = { ...s.camera };
    s.camera.x = lerp(from.x, to.x, p);
    s.camera.y = lerp(from.y, to.y, p);
    s.camera.zoom = lerp(from.zoom, to.zoom, p);
  }, easeFn);
}

// Когда голова сигнала проходит лампу, лампа разгорается за ~10 пикселей провода.
function lampsFromHead(d, head, dir) {
  d.lamps.forEach((l, i) => {
    const center = l.x + 4;
    const v = dir === 1 ? (head - center) / 10 : (center + 8 - head) / 10;
    d.state.lamps[i] = Math.max(0, Math.min(1, v));
  });
}

function lampTimes(d, at, dur, dir) {
  return d.lamps.map((l) => {
    const pos = dir === 1 ? (l.x + 4 - WIRE_X0) / WIRE_SPAN : (WIRE_X0 + WIRE_SPAN - (l.x + 12)) / WIRE_SPAN;
    return at + dur * Math.max(0, Math.min(1, pos));
  });
}

export function introSequence(d) {
  const s = d.state;
  s.mode = 'outside';
  s.camera = { x: 160, y: 90, zoom: 1 };
  s.fade = 0;
  const tl = new Timeline();
  camTo(tl, s, 0.2, 1.5, { x: 160, y: 112, zoom: 5 }, ease.inQuad);
  tl.add(1.3, 0.4, (p) => { s.fade = p; });
  tl.call(1.7, () => {
    s.mode = 'inside';
    s.camera = { x: 150, y: 95, zoom: 1.35 };
  });
  tl.add(1.7, 0.8, (p) => { s.fade = 1 - p; });
  camTo(tl, s, 1.7, 0.8, { x: 160, y: 90, zoom: 1 }, ease.outQuad);
  return tl;
}

export function submitSequence(d, hooks = {}) {
  const s = d.state;
  const P = d.path;
  Object.assign(s, {
    mode: 'inside', wire: 0, wireDir: 1, piston: 0, conveyorRun: false, sack: 0, sackSquash: 0, lever: 0, shake: 0, hum: 0,
  });
  s.lamps = d.lamps.map(() => 0);
  s.note = { x: P.desk.x, y: P.desk.y, visible: true, folded: false, open: 1, flip: 0, scale: 1, rot: 0 };
  s.plusOne = 0;
  const n = s.note;
  const tl = new Timeline();

  // 0–0.8: листок складывается пополам и поднимается со стола
  tl.add(0, 0.8, (p) => {
    n.rot = Math.sin(p * Math.PI * 3) * 0.15 * (1 - p);
    n.scale = 1 + Math.sin(p * Math.PI) * 0.35;
    n.y = P.desk.y - Math.sin(p * Math.PI) * 6;
    n.open = 1 - p;
    n.folded = n.open < 0.5;
  }, ease.inOutQuad);
  tl.call(0.3, () => sfxCall(hooks, 'rustle'));

  // 0.8–1.8: дуга в воронку
  tl.call(0.8, () => sfxCall(hooks, 'whoosh'));
  tl.add(0.8, 1.0, (p) => {
    n.x = lerp(P.desk.x, P.hopperIn.x, ease.inOutQuad(p));
    n.y = lerp(P.desk.y, P.hopperIn.y, p) - Math.sin(p * Math.PI) * 42;
    n.flip = p * Math.PI * 4; // кувыркается в воздухе: видна то лицевая, то оборотная сторона
    n.rot = Math.sin(p * Math.PI * 2) * 0.5;
    n.scale = 1.3 + Math.sin(p * Math.PI) * 0.5 - 0.3 * p;
  });
  camTo(tl, s, 0.8, 1.2, { x: 205, y: 82, zoom: 1.2 });

  // 1.8–2.6: падение по шахте
  tl.add(1.8, 0.8, (p) => {
    n.x = P.hopperIn.x;
    n.y = lerp(P.hopperIn.y, P.shaftBottom.y, p);
    n.flip = 0;
    n.rot = Math.sin(p * Math.PI * 3) * 0.25;
  }, ease.inQuad);

  // 1.8–3.0: сигнал бежит по проводу, лампы загораются по очереди
  tl.add(1.8, 1.2, (p) => {
    s.wireDir = 1;
    s.wire = p;
    lampsFromHead(d, WIRE_X0 + p * WIRE_SPAN, 1);
  });
  for (const at of lampTimes(d, 1.8, 1.2, 1)) tl.call(at, () => sfxCall(hooks, 'ding'));

  // 2.6–3.0: записка лежит, слегка покачивается
  tl.add(2.6, 0.4, (p) => { n.rot = Math.sin(p * Math.PI * 2) * 0.1; });

  // 3.0–3.6: поршень толкает
  tl.call(3.0, () => { sfxCall(hooks, 'clunk'); burst(d, 'steam', 190, 110); });
  tl.add(3.0, 0.25, (p) => {
    s.piston = p;
    n.x = lerp(P.shaftBottom.x, P.conveyor[0].x, p);
  }, ease.outBack);
  tl.add(3.35, 0.25, (p) => { s.piston = 1 - p; });

  // 3.6–5.4: конвейер
  tl.call(3.6, () => { s.conveyorRun = true; sfxCall(hooks, 'hum'); });
  tl.add(3.6, 1.8, (p) => {
    n.x = lerp(P.conveyor[0].x, P.conveyor[1].x, p);
    n.y = P.conveyor[0].y - (Math.floor(p * 18) % 2);
    n.rot = 0;
  }, ease.linear);
  camTo(tl, s, 4.0, 1.6, { x: 252, y: 104, zoom: 1.45 });
  tl.call(5.4, () => { s.conveyorRun = false; });

  // 5.4–6.0: падение в мешок
  tl.add(5.4, 0.6, (p) => {
    n.x = lerp(P.conveyor[1].x, P.sackIn.x, p);
    n.y = lerp(P.conveyor[1].y, P.sackIn.y, ease.inQuad(p)) - Math.sin(p * Math.PI) * 8;
    n.rot = p * 1.5;
    n.flip = p * Math.PI;
    if (p >= 1) n.visible = false;
  });
  tl.call(5.9, () => sfxCall(hooks, 'rustle'));

  // 6.0–7.0: мешок завязывается
  tl.add(6.0, 0.5, (p) => { s.sack = p * 0.49; });
  tl.call(6.5, () => {
    s.sack = 1;
    burst(d, 'snowPuff', P.sackIn.x, P.sackIn.y - 10);
    sfxCall(hooks, 'pop');
  });
  tl.add(6.5, 0.5, (p) => { s.sackSquash = Math.sin(p * Math.PI) * (1 - p * 0.3); });
  tl.call(7.0, () => {
    s.sackSquash = 0;
    if (hooks.onCount) hooks.onCount();
  });

  // 7.0–7.6: всё гаснет, над мешком всплывает «+1»
  tl.add(7.0, 0.6, (p) => {
    s.wire = 1 - p;
    s.lamps = s.lamps.map(() => 1 - p);
    s.plusOne = p >= 1 ? 0 : Math.max(0.001, p);
  });
  return tl;
}

export function drawSequence(d, hooks = {}) {
  const s = d.state;
  const P = d.path;
  Object.assign(s, {
    mode: 'inside', wire: 0, wireDir: -1, piston: 0, conveyorRun: false, sack: 1, sackSquash: 0, lever: 0, shake: 0,
    hum: 0, dispenserFlash: 0,
  });
  s.lamps = d.lamps.map(() => 0);
  s.note = { x: P.dispenserOut.x, y: P.dispenserOut.y, visible: false, folded: true, open: 0, flip: 0, scale: 1, rot: 0 };
  s.camera = { x: 160, y: 90, zoom: 1 };
  const n = s.note;
  const focus = { x: 254, y: 74, zoom: 1.6 };
  const tl = new Timeline();
  camTo(tl, s, 0, 0.6, focus);

  // 0–0.6: рычаг
  tl.add(0, 0.6, (p) => { s.lever = p; }, ease.outBack);
  tl.call(0.3, () => sfxCall(hooks, 'click'));
  tl.call(0.6, () => { s.lever = 1; });

  // 0.6–1.8: сигнал бежит назад по проводу
  tl.add(0.6, 1.2, (p) => {
    s.wireDir = -1;
    s.wire = p;
    lampsFromHead(d, WIRE_X0 + WIRE_SPAN - p * WIRE_SPAN, -1);
  });
  for (const at of lampTimes(d, 0.6, 1.2, -1)) tl.call(at, () => sfxCall(hooks, 'ding'));

  // 1.8–2.8: машина гудит и трясётся
  tl.call(1.8, () => sfxCall(hooks, 'hum'));
  tl.add(1.8, 1.0, (p) => {
    s.shake = hooks.noShake ? 0 : Math.sin(p * Math.PI) * (0.6 + p * 0.6);
    s.hum = Math.sin(p * Math.PI);
    s.sackSquash = Math.sin(p * Math.PI * 6) * 0.4 * (1 - p);
  });
  tl.call(1.9, () => burst(d, 'dust', 252, 42));
  tl.call(2.4, () => burst(d, 'dust', 268, 42));

  // 2.8–3.8: раздатчик выстреливает записку в камеру
  tl.call(2.8, () => {
    s.shake = 0;
    s.hum = 0;
    s.sackSquash = 0;
    n.visible = true;
    sfxCall(hooks, 'whoosh');
  });
  tl.add(2.8, 0.4, (p) => { s.dispenserFlash = 1 - p; });
  tl.add(2.8, 0.7, (p) => {
    n.x = lerp(P.dispenserOut.x, focus.x, p);
    n.y = lerp(P.dispenserOut.y, focus.y, p);
    n.scale = lerp(1, 5, p);
    n.flip = (1 - p) * Math.PI * 3; // летит в камеру, переворачиваясь
    n.rot = (1 - p) * 0.6;
  }, ease.outQuad);
  // 3.5–3.8: письмо раскрывается
  tl.call(3.5, () => sfxCall(hooks, 'rustle'));
  tl.add(3.5, 0.3, (p) => {
    n.flip = 0;
    n.rot = 0;
    n.open = p;
    n.folded = p < 0.5;
    n.scale = lerp(5, 7, p);
  }, ease.inOutQuad);

  // 3.8: имя
  tl.call(3.8, () => {
    if (hooks.onReveal) hooks.onReveal();
    sfxCall(hooks, 'firework');
    burst(d, "firework", focus.x - 62, focus.y - 26);
  });
  tl.call(4.05, () => burst(d, "firework", focus.x + 64, focus.y - 20));
  tl.call(4.3, () => { burst(d, "firework", focus.x + 10, focus.y - 44); sfxCall(hooks, 'firework'); });
  tl.add(4.3, 0.5, (p) => {
    s.wire = 1 - p;
    s.lamps = s.lamps.map(() => Math.max(0.35, 1 - p));
  });
  return tl;
}

export function skipTo(tl) {
  tl.update(tl.duration);
}
