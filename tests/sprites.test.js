import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPRITES, parseSprite } from '../public/js/scene/sprites.js';

const REQUIRED = ['planks', 'stoneBrick', 'glassWindow', 'door', 'tree', 'fireplace', 'fire0', 'fire1', 'fire2', 'desk',
  'paper', 'paperFolded', 'quill', 'inkwell', 'hopper', 'wireOff', 'wireOn', 'lampOff', 'lampOn', 'pistonBase',
  'pistonHead', 'conveyor0', 'conveyor1', 'conveyor2', 'sackOpen', 'sackTied', 'dispenser', 'leverUp', 'leverDown',
  'villageHouse', 'moon', 'garland0', 'garland1'];

test('every required sprite exists and parses', () => {
  for (const name of REQUIRED) {
    assert.ok(SPRITES[name], `missing sprite ${name}`);
    const s = parseSprite(SPRITES[name]);
    assert.ok(s.w > 0 && s.w <= 64, `${name} width ${s.w}`);
    assert.equal(s.pixels.length, s.w * s.h);
  }
});

test('all defined sprites parse', () => {
  for (const [name, def] of Object.entries(SPRITES)) {
    assert.doesNotThrow(() => parseSprite(def), name);
  }
});

test('parseSprite rejects ragged rows', () => {
  assert.throws(() => parseSprite({ rows: ['ab', 'a'], palette: { a: '#000', b: '#fff' } }));
});

test('parseSprite rejects unknown symbol', () => {
  assert.throws(() => parseSprite({ rows: ['a?'], palette: { a: '#000' } }));
});

test('dot is transparent', () => {
  const s = parseSprite({ rows: ['.a'], palette: { a: '#123456' } });
  assert.deepEqual(s.pixels, [null, '#123456']);
});
