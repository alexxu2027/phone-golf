import test from 'node:test';
import assert from 'node:assert/strict';
import { SwingReader, addressFrame, learnNormal, toShot, toPutt, PUTT_SETTINGS, CHIP_SETTINGS } from '../src/swing.js';
import { advance } from '../src/quat.js';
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
      const { swing } = read({ ...o, phase: i / 42, noise: 0.1, seed: i });
      assert.ok(swing, `missed: ${JSON.stringify(o)}`);
      assert.ok(Math.abs(swing.face - truth.face) < 2, `face ${swing.face} vs ${truth.face}`);
      assert.ok(Math.abs(swing.path - truth.path) < 1.5, `path ${swing.path} vs ${truth.path}`);
      assert.ok(Math.abs(swing.speed / truth.speed - 1) < 0.1, `speed ${swing.speed} vs ${truth.speed}`);
    }
  }
});

test('a waggle that goes straight into the swing still counts, and tempo starts at the takeaway', () => {
  const waggle = fakeSwing({ length: 9, back: 0.35, down: 0.3, roll: 0 });
  // The made-up waggle ends turned the other way, so play it forwards then backwards to come home.
  const there = waggle.filter((x) => x.t < 1.5), back = [...there].reverse();
  const samples = [];
  for (const x of [...there, ...back.slice(0, 32)]) samples.push({ t: samples.length / 60, q: x.q });
  for (const x of fakeSwing({ hold: 0.12 })) samples.push({ t: samples.length / 60, q: x.q });
  const { events, swing } = read({}, () => samples);
  assert.ok(swing, events.join(' '));
  assert.equal(events.filter((e) => e === 'set').length, 1);
  assert.ok(Math.abs(swing.backswing - 0.8) < 0.2, String(swing.backswing));
});

test('a slow roll of the wrists through the ball is not a swing', () => {
  assert.equal(read({ length: 40, back: 1.5, down: 1.4, roll: 0 }).swing, null);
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

test('a sensor that hit its limit is flagged', () => {
  const { swing } = read({}, (samples) => samples.map((x) => ({ ...x, clipped: x.t > 2.2 && x.t < 2.25 })));
  assert.ok(swing.issues.includes('clipped'));
});

test('creeping slowly away from the ball before swinging is handled', () => {
  const swing = fakeSwing({ hold: 1 });
  const samples = swing.filter((x) => x.t < 1);
  // One second turning at a speed between "still" and "swinging".
  for (let i = 1; i <= 60; i++) samples.push({ t: 1 + i / 60, q: advance(swing[0].q, [0, 0, 0.95], i / 60) });
  const from = samples.at(-1);
  for (const x of swing.filter((y) => y.t > 1.25)) samples.push({ t: from.t + x.t - 1.25, q: x.q });
  assert.doesNotThrow(() => read({}, () => samples));
});

test('putts of every length are read, and longer strokes roll further', () => {
  let last = 0;
  for (const turn of [0.65, 0.9, 1.3, 2, 2.6]) { // rad/s: roughly 3 to 50 feet
    const reader = new SwingReader({ settings: PUTT_SETTINGS });
    let swing = null;
    for (const x of fakeSwing({ down: 0.35, back: 0.7, length: ((turn * 0.35) / 2) * (180 / Math.PI), roll: 0, noise: 0.02 })) swing = reader.process(x)?.swing ?? swing;
    assert.ok(swing, `missed ${turn}`);
    const { speed } = toPutt(swing);
    assert.ok(speed > last, String(turn));
    last = speed;
  }
});

test('soft chips are read when one is asked for, and shaky hands are not', () => {
  for (const power of [0.08, 0.12, 0.2, 0.35]) for (const hand of ['right', 'left']) for (let seed = 0; seed < 10; seed++) {
    const reader = new SwingReader({ hand, settings: CHIP_SETTINGS });
    let swing = null;
    for (const x of fakeSwing({ hand, length: 190 * Math.sqrt(power), down: 0.27 / Math.sqrt(power), noise: 0.1, seed })) swing ??= reader.process(x)?.swing ?? null;
    assert.ok(swing && Math.abs(swing.face) < 3, `${power} ${hand} ${seed}`);
  }
  const reader = new SwingReader({ settings: CHIP_SETTINGS });
  for (const x of fakeSwing({ length: 0.5, roll: 0, noise: 0.4 })) assert.ok(!reader.process(x)?.swing);
});

test('the swing arc starts at the ball, comes back to it, and joins up', () => {
  const { arc } = read().swing;
  assert.deepEqual([arc.back.at(-1), arc.down.at(-1)], [arc.down[0], arc.through[0]]);
  assert.ok(Math.abs(arc.back[0][0]) < 0.15 && Math.abs(arc.down.at(-1)[0]) < 0.45 && arc.down.at(-1)[1] < 0);
  assert.ok(Math.min(...arc.back.map(([x]) => x)) < -0.7);
});
