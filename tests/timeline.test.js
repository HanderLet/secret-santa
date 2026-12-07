import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ease, lerp, Timeline } from '../public/js/scene/timeline.js';

test('ease functions map 0..1', () => {
  assert.equal(ease.linear(0.5), 0.5);
  assert.ok(Math.abs(ease.outBack(1) - 1) < 1e-9);
  assert.ok(Math.abs(ease.outBounce(1) - 1) < 1e-9);
  assert.equal(ease.inOutQuad(0), 0);
  assert.equal(lerp(10, 20, 0.25), 12.5);
});

test('track receives progress, then exactly one final p=1', () => {
  const calls = [];
  const tl = new Timeline().add(1, 2, (p) => calls.push(p));
  tl.update(0);
  assert.deepEqual(calls, []);
  tl.update(2);
  assert.deepEqual(calls, [0.5]);
  tl.update(5);
  assert.deepEqual(calls, [0.5, 1]);
  tl.update(6);
  assert.deepEqual(calls, [0.5, 1]);
});

test('track jumped over entirely still gets p=1 once', () => {
  const calls = [];
  const tl = new Timeline().add(1, 1, (p) => calls.push(p));
  tl.update(10);
  assert.deepEqual(calls, [1]);
});

test('call fires exactly once when time reaches it', () => {
  let n = 0;
  const tl = new Timeline().call(3, () => n++);
  tl.update(2.9);
  assert.equal(n, 0);
  tl.update(3);
  tl.update(4);
  assert.equal(n, 1);
});

test('duration is max end; done() reports completion; ease applied', () => {
  const seen = [];
  const tl = new Timeline().add(0, 2, () => {}).add(1, 4, (p) => seen.push(p), (p) => p * p).call(3, () => {});
  assert.equal(tl.duration, 5);
  tl.update(3);
  assert.equal(seen[0], 0.25);
  assert.equal(tl.done(4.9), false);
  assert.equal(tl.done(5), true);
});

test('events apply in time order when jumping past several', () => {
  const log = [];
  const tl = new Timeline().add(2, 1, (p) => log.push(`track${p}`)).call(1, () => log.push('call'));
  tl.update(10);
  assert.deepEqual(log, ['call', 'track1']);
});

test('float rounding at track end still yields exactly p=1', () => {
  const seen = [];
  const tl = new Timeline().add(7.0, 0.6, (p) => seen.push(p));
  tl.update(7.6);
  assert.equal(seen.at(-1), 1);
});
