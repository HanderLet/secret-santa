import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideScreen, messageFor, formatCountdown } from '../public/js/flow.js';

const me = { name: 'Ivan_Petrov', code: 'K7M-Q3P' };

test('collecting: guest sees form, participant sees in-bag', () => {
  assert.equal(decideScreen({ phase: 'collecting' }, null), 'collect');
  assert.equal(decideScreen({ phase: 'collecting' }, me), 'in-bag');
});

test('drawing: everyone gets the draw screen', () => {
  assert.equal(decideScreen({ phase: 'drawing' }, null), 'draw');
  assert.equal(decideScreen({ phase: 'drawing' }, me), 'draw');
});

test('finished: participant can re-open their note, guest sees all taken', () => {
  assert.equal(decideScreen({ phase: 'finished' }, me), 'draw');
  assert.equal(decideScreen({ phase: 'finished' }, null), 'finished-guest');
});

test('too_few', () => {
  assert.equal(decideScreen({ phase: 'too_few' }, me), 'too-few');
});

test('messages', () => {
  assert.match(messageFor('bad_credentials'), /организатору/);
  assert.match(messageFor('duplicate'), /уже в мешке/);
  for (const code of ['invalid', 'closed', 'rate_limited', 'locked', 'not_open', 'too_few', 'network', 'db_error', 'drawing_started', 'bad_password', 'unauthorized']) {
    assert.ok(messageFor(code).length > 5, code);
  }
  assert.ok(messageFor('weird').length > 5);
});

test('formatCountdown', () => {
  assert.equal(formatCountdown(90061000), '1 д 01:01:01');
  assert.equal(formatCountdown(3661000), '01:01:01');
  assert.equal(formatCountdown(-5), '00:00:00');
});
