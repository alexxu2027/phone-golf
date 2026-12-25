import test from 'node:test';
import assert from 'node:assert/strict';
import { YARD, putt, puttSpeed } from '../src/flight.js';
import { DEFAULT_BAG, fillYardages, PUTTER } from '../src/clubs.js';
import { playShot, powerNeeded, surfaceOf, random } from '../src/game.js';
import { newCourseRound, viewFrom, planShot, takeShot, leaderboard, strokeLimit, scoreName, GIMME, packRound, unpackRound } from '../src/course.js';

const player = (entered = {}, bag = DEFAULT_BAG) => ({ name: 'A', bag, yardages: fillYardages(entered) });

test('putts roll the distance asked for, further downhill, and break downhill', () => {
  for (const d of [1, 3, 10]) assert.ok(Math.abs(putt({ speed: puttSpeed(d) }).rest.y - d) < 0.05);
  const speed = puttSpeed(5);
  assert.ok(putt({ speed }, { slope: { x: 0, y: 0.02 } }).rest.y < 4.5);
  assert.ok(putt({ speed }, { slope: { x: 0, y: -0.02 } }).rest.y > 5.5);
  assert.ok(putt({ speed }, { slope: { x: 0.02, y: 0 } }).rest.x < -0.3); // rises to the right, so breaks left
});

test('a putt with the right pace drops and a hammered one runs over', () => {
  const pin = { x: 0, y: 3 };
  assert.equal(putt({ speed: puttSpeed(3.4) }, { pin }).holed, true);
  assert.equal(putt({ speed: puttSpeed(9) }, { pin }).holed, false);
});

test('views keep every distance, and convert back to the map', () => {
  const [hole] = newCourseRound({ players: [player()], seed: 3 }).holes;
  const ball = { x: 12, y: 150 };
  const view = viewFrom(hole, ball, hole.pin, 'fairway');
  const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  assert.ok(Math.abs(view.pin.x) < 1e-9 && Math.abs(view.pin.y - far(ball, hole.pin)) < 1e-9);
  assert.ok(Math.abs(far(view.bunkers[0], view.green) - far(hole.bunkers[0], hole.green)) < 1e-9);
  assert.ok(far(view.toMap(view.green), hole.green) < 1e-9);
  // The ground is the same whichever way it is looked at.
  const map = { ...hole, tee: hole.tee };
  const r = random(9);
  for (let i = 0; i < 400; i++) {
    const p = { x: (r() - 0.5) * 120, y: r() * 260 };
    const q = view.toMap(p);
    assert.equal(surfaceOf(view)(p.x, p.y), surfaceOf(map)(q.x, q.y));
  }
});

test('tees, pins and greens are where they should be for short and long hitters', () => {
  for (const seven of [70, 140, 185]) {
    for (const hole of newCourseRound({ players: [player({ '7i': seven })], seed: 5, count: 9 }).holes) {
      const at = surfaceOf(hole);
      assert.equal(at(hole.pin.x, hole.pin.y), 'green', hole.name);
      assert.equal(at(0, 0), 'tee', hole.name);
      if (hole.water) assert.notEqual(surfaceOf({ ...hole, green: null })(hole.pin.x, hole.pin.y), 'water', hole.name);
    }
  }
});

/** Plays a round following the game's advice, with some human error. */
function playRound(p, seed, error, setup = {}) {
  const round = newCourseRound({ players: [p], seed, ...setup });
  const r = random(seed + 1);
  const wobble = (v) => (r() + r() + r() - 1.5) * 1.15 * v;
  let shots = 0, putts = 0;
  while (!round.done) {
    assert.ok(++shots < 130, 'round never ends');
    const { view, club, attack } = planShot(round.holes[round.hole], p, round.ball, round.lie);
    const need = attack ? powerNeeded(view, p, club) ?? 1.1 : 1;
    const isPutt = club === PUTTER.id;
    if (isPutt) putts++;
    const swing = { power: need * (1 + wobble(isPutt ? error * 0.012 : error * 0.008)), face: wobble(isPutt ? error * 0.15 : error * 0.45), path: 0 };
    takeShot(round, view, playShot(view, p, club, swing));
  }
  return { toPar: leaderboard(round)[0].toPar, putts };
}

test('advice gets round in a sensible score: near par when steady, well over when wild', () => {
  const average = (p, error) => { let sum = 0; for (let s = 1; s <= 25; s++) sum += playRound(p, s, error).toPar; return sum / 25; };
  for (const p of [player(), player({ '7i': 80 }), player({}, ['7i', 'PW'])]) {
    const steady = average(p, 2), wild = average(p, 14);
    assert.ok(steady > -4 && steady < 5, `steady ${steady}`);
    assert.ok(wild > steady, `wild ${wild} vs ${steady}`);
  }
});

test('the nine is par 36 and plays fairly from first to last', () => {
  assert.equal(newCourseRound({ players: [player()], seed: 1, count: 9 }).holes.reduce((a, h) => a + h.par, 0), 36);
  let sum = 0;
  for (let s = 1; s <= 12; s++) sum += playRound(player(), s, 5, { count: 9 }).toPar;
  assert.ok(sum / 12 > -5 && sum / 12 < 12, `average ${sum / 12}`);
});

test('a round picked up again carries on exactly where it was', () => {
  const p = player(), round = newCourseRound({ players: [p], seed: 8, count: 9 });
  const swing = { power: 1, face: 1, path: 0 };
  const step = (r) => { const { view, club } = planShot(r.holes[r.hole], p, r.ball, r.lie); return takeShot(r, view, playShot(view, p, club, swing)); };
  for (let i = 0; i < 9; i++) step(round);
  const again = unpackRound(JSON.parse(JSON.stringify(packRound(round))));
  assert.deepEqual([again.hole, again.ball, again.scores], [round.hole, round.ball, round.scores]);
  assert.deepEqual(step(again), step(round));
  assert.equal(unpackRound(null), null);
  assert.equal(unpackRound({ layout: -1 }), null);
});

test('water costs a stroke and drops the ball on dry land short of it', () => {
  const p = player();
  const round = newCourseRound({ players: [p], seed: 1, wind: 'calm' });
  round.hole = 1;
  round.ball = { x: 0, y: 0 };
  const hole = round.holes[1];
  const view = viewFrom(hole, round.ball, hole.pin, 'tee');
  let shot;
  for (let power = 0.4; power < 1.2; power += 0.02) { shot = playShot(view, p, '7i', { power, face: 0, path: 0 }); if (shot.lie === 'water') break; }
  assert.equal(shot.lie, 'water');
  const out = takeShot(round, view, shot);
  assert.equal(out.strokes, 2);
  assert.ok(out.penalty && !out.finished);
  assert.notEqual(round.lie, 'water');
  assert.ok(round.ball.y > 40 && round.ball.y < hole.water.y);
});

test('close putts are given, and a hole never runs past the limit', () => {
  const p = player();
  const round = newCourseRound({ players: [p], seed: 1 });
  const hole = round.holes[0];
  round.ball = { x: hole.pin.x, y: hole.pin.y - 3 };
  round.lie = 'green';
  const view = viewFrom(hole, round.ball, hole.pin, 'green');
  const near = { holed: false, lie: 'green', toPin: GIMME - 0.1, flight: { rest: { x: 0, y: 2.4 } } };
  assert.deepEqual([takeShot(round, view, near).gimme, round.scores[0][0], round.hole], [true, 2, 1]);
  const topped = { holed: false, lie: 'rough', toPin: 90, flight: { rest: { x: 0, y: 1 } } };
  let out;
  do out = takeShot(round, viewFrom(round.holes[1], round.ball, round.holes[1].pin, 'rough'), topped); while (!out.finished);
  assert.ok(out.pickedUp && round.scores[0][1] === strokeLimit(round.holes[1]));
});

test('scores have their usual names', () => {
  assert.deepEqual([scoreName(1, 3), scoreName(3, 4), scoreName(5, 5), scoreName(7, 4), scoreName(9, 4)], ['Hole in one', 'Birdie', 'Par', 'Triple bogey', '9 strokes']);
});
