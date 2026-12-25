import test from 'node:test';
import assert from 'node:assert/strict';
import { upFromOrientation, AxisFinder, SteadyClock } from '../src/motion.js';
import { fakeSwing } from '../src/fake-swing.js';

const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} vs ${b}`));

test('up is out of the screen when flat, toward the top edge when upright', () => {
  near(upFromOrientation(0, 0), [0, 0, 1]);
  near(upFromOrientation(90, 0), [0, 1, 0]);
  near(upFromOrientation(0, 90), [-1, 0, 0]);
});

test('works out which axis convention the browser uses', () => {
  const D = 180 / Math.PI;
  const conventions = {
    xyz: ([x, y, z]) => ({ alpha: x * D, beta: y * D, gamma: z * D }),
    zxy: ([x, y, z]) => ({ alpha: z * D, beta: x * D, gamma: y * D }),
  };
  for (const [name, toRate] of Object.entries(conventions)) {
    const finder = new AxisFinder();
    for (const s of fakeSwing({ path: 3 })) finder.add(toRate(s.w), s.up, 1 / 60);
    assert.equal(finder.name, name);
    near(finder.map(toRate([1, 2, 3])), [1, 2, 3]);
  }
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
