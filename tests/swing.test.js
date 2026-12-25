import test from 'node:test';
import assert from 'node:assert/strict';
import { SwingReader, addressFrame, learnNormal, toShot } from '../src/swing.js';
import { fakeSwing, trueAnswer } from '../src/fake-swing.js';

function read(options = {}, change = (s) => s) {
  const reader = new SwingReader({ hand: options.hand });
  const events = [];
  let swing = null;
  for (const sample of change(fakeSwing(options))) {
    const e = reader.process(sample);
    if (e) { events.push(e.type); if (e.swing) swing = e.swing; }
  }
  return { events, swing, reader };
}

test('a normal swing goes set, start, impact, swing, for both hands', () => {
  for (const hand of ['right', 'left']) {
    assert.deepEqual(read({ hand }).events, ['set', 'start', 'impact', 'swing'], hand);
  }
});

const cases = [];
for (const hand of ['right', 'left']) for (const [face, path] of [[0, 0], [8, 0], [-8, 0], [0, 6], [0, -6], [6, 6], [-9, 5]]) cases.push({ hand, face, path });

test('face, path and speed match the true answer, for both hands', () => {
  for (const c of cases) {
    const truth = trueAnswer(c), { swing } = read({ ...c, rate: 1000 });
    const label = JSON.stringify(c);
    assert.ok(Math.abs(swing.face - truth.face) < 0.1, `${label} face ${swing.face} vs ${truth.face}`);
    assert.ok(Math.abs(swing.path - truth.path) < 0.1, `${label} path ${swing.path} vs ${truth.path}`);
    assert.ok(Math.abs(swing.speed / truth.speed - 1) < 0.02, `${label} speed`);
  }
  assert.ok(trueAnswer({ face: 8 }).face > 4 && trueAnswer({ path: 6 }).path > 3);
});

test('at 60 readings a second with noise, it stays close to the true answer', () => {
  for (const down of [0.2, 0.27, 0.4]) {
    for (let i = 0; i < 42; i++) {
      const o = { ...cases[i % cases.length], down };
      const truth = trueAnswer(o);
      const { swing } = read({ ...o, phase: i / 42, noise: 0.05, seed: i });
      assert.ok(swing, `missed: ${JSON.stringify(o)}`);
      assert.ok(Math.abs(swing.face - truth.face) < 2, `face ${swing.face} vs ${truth.face}`);
      assert.ok(Math.abs(swing.path - truth.path) < 1.5, `path ${swing.path} vs ${truth.path}`);
      assert.ok(Math.abs(swing.speed / truth.speed - 1) < 0.1, `speed ${swing.speed} vs ${truth.speed}`);
    }
  }
});

test('if the sensor axes turn out to be labelled differently, it starts over instead of guessing', () => {
  const reader = new SwingReader();
  for (const s of fakeSwing()) if (s.t < 1.6) reader.process(s);
  assert.equal(reader.state, 'swinging');
  assert.equal(reader.process({ t: 1.61, w: [0, 0, 0], up: [0, 1, 0], restart: true }), null);
  assert.equal(reader.state, 'waiting');
});

test('tempo is measured from the top of the swing', () => {
  const { swing } = read({ back: 0.81, down: 0.27 });
  assert.ok(Math.abs(swing.tempo - 3) < 0.5, String(swing.tempo));
});

test('a faster swing reads faster, and a chip still counts', () => {
  assert.ok(read({ down: 0.22 }).swing.speed > read({ down: 0.3 }).swing.speed * 1.2);
  assert.ok(read({ length: 70, down: 0.4, roll: 15 }).swing);
});

test('a small waggle is not a swing, and the reader is ready again afterwards', () => {
  const { events, reader } = read({ length: 12, down: 0.4, back: 0.4, roll: 0 });
  assert.ok(!events.includes('impact'));
  assert.notEqual(reader.state, 'done');
});

test('a gap in the readings is flagged', () => {
  const { swing } = read({}, (samples) => samples.filter((s) => s.t < 1.5 || s.t > 1.65));
  assert.ok(!swing || swing.issues.includes('gap'));
});

test('address needs the phone pointing down and leaning out', () => {
  assert.ok(addressFrame([0, 1, 0], 'right').error);
  assert.ok(addressFrame([0, -1, 0], 'right').error);
  assert.ok(!addressFrame([0.6, -0.8, 0], 'right').error);
});

test('shots are judged against the player’s own normal swing', () => {
  const normal = learnNormal([{ speed: 20, face: 8, path: 2 }, { speed: 22, face: 9, path: 3 }, { speed: 40, face: -30, path: 3 }]);
  assert.deepEqual(normal, { speed: 22, face: 8, path: 3 });
  const shot = toShot({ speed: 11, face: 12, path: 3, tempo: 3 }, normal, 'real');
  assert.equal(shot.power, 0.5);
  assert.equal(shot.face, 4);
  assert.equal(shot.path, 0);
  assert.equal(toShot({ speed: 22, face: 12, path: 3 }, normal, 'normal').face, 2);
});

test('made-up swings report a proper up direction throughout', () => {
  for (const s of fakeSwing({ face: 5, path: 5 })) assert.ok(Math.abs(Math.hypot(...s.up) - 1) < 1e-6);
});
