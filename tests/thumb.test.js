import test from 'node:test';
import assert from 'node:assert/strict';
import { ThumbSwing } from '../src/thumb.js';

function swing(powerAt, strikeOffset, hand) {
  const s = new ThumbSwing(hand);
  s.tap(0);
  s.tap(powerAt);
  const strike = powerAt + (s.power * 0.95) / 1.15 + strikeOffset;
  return s.tap(strike) ?? s.update(strike + 1);
}

test('hitting the line gives a square face at the chosen power', () => {
  const r = swing(1.0, 0);
  assert.equal(Math.abs(r.face), 0);
  assert.ok(Math.abs(r.power - 1) < 0.001);
});

test('early is open, late is closed, mirrored for left-handers', () => {
  assert.ok(swing(1.0, -0.05).face > 2);
  assert.ok(swing(1.0, 0.05).face < -2);
  assert.ok(swing(1.0, -0.05, 'left').face < -2);
});

test('forgetting the last tap still ends the swing', () => {
  const s = new ThumbSwing();
  s.tap(0); s.tap(1);
  assert.ok(s.update(5).face < -10);
});
