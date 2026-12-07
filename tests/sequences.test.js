import { test } from 'node:test';
import assert from 'node:assert/strict';
import { submitSequence, drawSequence, introSequence, skipTo } from '../public/js/scene/sequences.js';

function fakeDiorama() {
  return {
    state: {
      mode: 'outside', camera: { x: 160, y: 90, zoom: 1 }, wire: 0, wireDir: 1, lamps: [0, 0, 0, 0], piston: 0,
      conveyorT: 0, conveyorRun: false, note: { x: 47, y: 124, visible: true, folded: false, scale: 1, rot: 0 },
      sack: 0, sackSquash: 0, lever: 0, shake: 0, dispenserFlash: 0, fade: 0, hum: 0,
    },
    path: {
      desk: { x: 47, y: 124 }, hopperIn: { x: 204, y: 24 }, shaftBottom: { x: 204, y: 108 },
      conveyor: [{ x: 216, y: 108 }, { x: 276, y: 108 }], sackIn: { x: 290, y: 126 },
      dispenserOut: { x: 252, y: 32 }, lever: { x: 310, y: 46 },
    },
    lamps: [216, 238, 260, 282].map((x) => ({ x, y: 50 })),
    particles: { burst() {} },
  };
}

test('submit sequence ends with tied sack, one count, lamps off, note gone', () => {
  const d = fakeDiorama();
  d.state.mode = 'inside';
  let counts = 0;
  const tl = submitSequence(d, { onCount: () => counts++ });
  assert.ok(Math.abs(tl.duration - 7.6) < 1e-9, `duration ${tl.duration}`);
  tl.update(2.5);
  const lit = d.state.lamps.filter((v) => v > 0).length;
  assert.ok(lit >= 1 && lit < 4, `lamps lit at 2.5s: ${lit}`);
  tl.update(7.6);
  assert.equal(d.state.sack, 1);
  assert.equal(counts, 1);
  assert.deepEqual(d.state.lamps, [0, 0, 0, 0]);
  assert.equal(d.state.note.visible, false);
});

test('draw sequence pulls lever and reveals once', () => {
  const d = fakeDiorama();
  d.state.mode = 'inside';
  let reveals = 0;
  const tl = drawSequence(d, { onReveal: () => reveals++ });
  assert.ok(tl.duration >= 4.5);
  tl.update(3.9);
  assert.equal(reveals, 1);
  assert.equal(d.state.lever, 1);
  tl.update(tl.duration);
  assert.equal(reveals, 1);
});

test('intro switches outside to inside', () => {
  const d = fakeDiorama();
  const tl = introSequence(d);
  tl.update(tl.duration);
  assert.equal(d.state.mode, 'inside');
  assert.equal(d.state.camera.zoom, 1);
  assert.equal(d.state.fade, 0);
});

test('skipTo runs timeline to the end', () => {
  const d = fakeDiorama();
  d.state.mode = 'inside';
  let counts = 0;
  const tl = submitSequence(d, { onCount: () => counts++ });
  skipTo(tl);
  assert.equal(counts, 1);
  assert.equal(d.state.sack, 1);
});

test('note flips in 3D while flying and lands flat', () => {
  const d = fakeDiorama();
  d.state.mode = 'inside';
  const tl = submitSequence(d, {});
  let minCos = 1;
  for (let t = 0.85; t < 1.8; t += 0.05) {
    tl.update(t);
    minCos = Math.min(minCos, Math.cos(d.state.note.flip));
  }
  assert.ok(minCos < 0, `back side never shown, min cos ${minCos}`);
  tl.update(4.0);
  assert.ok(Math.abs(Math.cos(d.state.note.flip) - 1) < 1e-9);
});

test('+1 pops above the sack after counting, then fades', () => {
  const d = fakeDiorama();
  d.state.mode = 'inside';
  const tl = submitSequence(d, {});
  tl.update(7.2);
  assert.ok(d.state.plusOne > 0 && d.state.plusOne < 1);
  tl.update(tl.duration);
  assert.equal(d.state.plusOne, 0);
});

test('draw sequence unfolds the note fully before reveal', () => {
  const d = fakeDiorama();
  d.state.mode = 'inside';
  const tl = drawSequence(d, { onReveal() {} });
  tl.update(3.0);
  assert.ok(d.state.note.open < 0.5);
  tl.update(3.8);
  assert.equal(d.state.note.open, 1);
  assert.equal(d.state.note.folded, false);
});
