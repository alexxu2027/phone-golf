import test from 'node:test';
import assert from 'node:assert/strict';
import { YARD } from '../src/flight.js';
import { DEFAULT_BAG, fillYardages } from '../src/clubs.js';
import { makeHole, distanceRange, playShot, suggestClub, powerNeeded, surfaceOf, newRound, recordShot, standings, formatMiss, MAX_MISS } from '../src/game.js';

const player = (entered = {}, name = 'A') => ({ name, bag: DEFAULT_BAG, yardages: fillYardages(entered) });
const straight = { power: 1, face: 0, path: 0 };

test('the pin is on the green, clear of sand and water, on 500 random holes', () => {
  for (let seed = 1; seed <= 500; seed++) {
    const hole = makeHole(seed, [50, 190], 'windy');
    assert.equal(surfaceOf(hole)(hole.pin.x, hole.pin.y), 'green');
    assert.equal(surfaceOf({ ...hole, green: { ...hole.green, rx: 0.01, ry: 0.01, x: -999 } })(0, hole.pin.y), 'rough', `seed ${seed}`);
    assert.notEqual(surfaceOf(hole)(0, 0), 'water', `tee in water, seed ${seed}`);
  }
});

test('the same seed gives the same hole', () => {
  assert.deepEqual(makeHole(42, [50, 190]), makeHole(42, [50, 190]));
});

test('holes suit the shortest hitter in the group', () => {
  const [, hi] = distanceRange([player(), player({ '7i': 80 }, 'B')]);
  assert.ok(hi <= 120);
});

test('the suggested club, aimed for wind and swung to the advised strength, finishes near the pin', () => {
  const p = player();
  for (let seed = 1; seed <= 40; seed++) {
    const hole = makeHole(seed, distanceRange([p]), 'breezy');
    const id = suggestClub(hole, p);
    const power = powerNeeded(hole, p, id);
    assert.ok(power > 0.6 && power < 1.2, `seed ${seed} ${id} ${power}`);
    const first = playShot(hole, p, id, { ...straight, power });
    const aim = -Math.atan2(first.flight.land.x, first.flight.land.y);
    const shot = playShot({ ...hole, water: null }, p, id, { ...straight, power }, aim);
    assert.ok(shot.toPin < 12 * YARD, `seed ${seed} ${id}: ${shot.toPin / YARD}`);
  }
});

test('a wild shot costs at most the cap', () => {
  const p = player();
  const shot = playShot(makeHole(3, [150, 160]), p, 'LW', { power: 0.3, face: 30, path: 0 });
  assert.equal(shot.miss, MAX_MISS);
});

test('a pass-around round takes turns, ends, and ranks by total distance', () => {
  const round = newRound({ players: [player({}, 'A'), player({}, 'B')], holes: 3, seed: 7 });
  const order = [];
  while (!round.done) {
    order.push(round.turn);
    recordShot(round, { miss: round.turn === 0 ? 5 : 3 });
  }
  assert.deepEqual(order, [0, 1, 0, 1, 0, 1]);
  const table = standings(round);
  assert.equal(table[0].player.name, 'B');
  assert.equal(table[0].total, 9);
});

test('distances read naturally', () => {
  assert.equal(formatMiss(0.2), '8 in');
  assert.equal(formatMiss(12 * 0.0254), '1 ft');
  assert.equal(formatMiss(171 * 0.0254), '14 ft 3 in');
  assert.equal(formatMiss(40 * YARD), '40 yd');
});
