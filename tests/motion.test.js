import test from 'node:test';
import assert from 'node:assert/strict';
import { fromAngles, SteadyClock } from '../src/motion.js';
import { rotate, conjugate } from '../src/quat.js';

const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} vs ${b}`));

const upAt = (...angles) => rotate(conjugate(fromAngles(...angles)), [0, 0, 1]);

test('up is out of the screen when flat, toward the top edge when upright', () => {
  near(upAt(0, 0, 0), [0, 0, 1]);
  near(upAt(200, 90, 0), [0, 1, 0]);
  near(upAt(70, 0, 90), [-1, 0, 0]);
});

test('turning the phone clockwise on a table lowers alpha', () => {
  near(rotate(fromAngles(90, 0, 0), [0, 1, 0]), [-1, 0, 0]);
});

test('the clock evens out jitter without drifting', () => {
  const clock = new SteadyClock();
  let worst = 0, last = null;
  for (let i = 0; i < 600; i++) {
    const t = clock.next(10 + i / 60 + (i % 3) * 0.003);
    if (i > 60) worst = Math.max(worst, Math.abs(t - last - 1 / 60));
    last = t;
  }
  assert.ok(worst < 0.002, String(worst));
  assert.ok(Math.abs(last - (10 + 599 / 60)) < 0.02);
});
