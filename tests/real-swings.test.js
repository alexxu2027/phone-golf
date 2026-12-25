import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SwingReader } from '../src/swing.js';

// Real golf swings from motion capture; see docs/testing.md.
const { rate, swings } = JSON.parse(readFileSync(new URL('./data/cmu-swings.json', import.meta.url)));

function read(poses, every, offset = 0) {
  const reader = new SwingReader();
  let swing = null, impacts = 0;
  poses.forEach((q, i) => {
    if (i % every !== offset) return;
    const e = reader.process({ t: i / rate, q });
    if (e?.type === 'impact') impacts++;
    if (e?.swing) swing = e.swing;
  });
  return { swing, impacts };
}

test('reads real golf swings, and 60 readings a second agrees with 120', () => {
  for (const [name, poses] of Object.entries(swings)) {
    const full = read(poses, 1), half = read(poses, 2);
    assert.equal(full.impacts, 1, name);
    assert.ok(half.swing, `${name} missed at 60`);
    assert.ok(Math.abs(full.swing.face - half.swing.face) < 1.5, `${name} face`);
    assert.ok(Math.abs(full.swing.path - half.swing.path) < 1.5, `${name} path`);
    assert.ok(Math.abs(full.swing.speed / half.swing.speed - 1) < 0.1, `${name} speed`);
    assert.ok(half.swing.tempo > 1.2 && half.swing.tempo < 4, `${name} tempo ${half.swing.tempo}`);
  }
});
