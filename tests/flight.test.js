import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate, YARD, MPH, DEG } from '../src/flight.js';
import { CLUBS, clubById, launchFor, fillYardages } from '../src/clubs.js';

const fly = (mph, launch, spin, env) => simulate({ speed: mph * MPH, launch: launch * DEG, spin }, env);
const straight = { power: 1, face: 0, path: 0 };

test('typical tour launch numbers carry within 10% of typical tour distances', () => {
  // Published-style tour averages from general knowledge: ball mph, launch, spin, carry yards.
  for (const [name, mph, launch, spin, carry] of [
    ['driver', 167, 10.9, 2686, 275], ['5 iron', 132, 12.1, 5361, 194],
    ['7 iron', 120, 16.3, 7097, 172], ['wedge', 102, 24.2, 9304, 136],
  ]) {
    const got = fly(mph, launch, spin).carry / YARD;
    assert.ok(Math.abs(got - carry) / carry < 0.1, `${name}: ${got.toFixed(0)} vs ${carry}`);
  }
});

test('every club carries exactly the yardage the player entered', () => {
  for (const club of CLUBS) {
    for (const yards of [club.carry * 0.7, club.carry, club.carry * 1.2]) {
      const got = simulate(launchFor(club, yards, straight)).carry / YARD;
      assert.ok(Math.abs(got - yards) < 0.5, `${club.id} ${yards}: ${got}`);
    }
  }
});

test('an open face goes right, a closed face left, and driver curves more than wedge', () => {
  const side = (id, face) => simulate(launchFor(clubById(id), clubById(id).carry, { ...straight, face })).land.x;
  assert.ok(side('7i', 5) > 5);
  assert.ok(Math.abs(side('7i', 5) + side('7i', -5)) < 0.1);
  const share = (id) => side(id, 5) / clubById(id).carry;
  assert.ok(share('D') > share('PW') * 1.5);
});

test('a face square to the path flies straight along the path', () => {
  const { land } = simulate(launchFor(clubById('7i'), 140, { power: 1, face: 4, path: 4 }));
  assert.ok(Math.abs(Math.atan2(land.x, land.y) / DEG - 4) < 0.2);
});

test('headwind costs more than the same tailwind gains, crosswind pushes the ball', () => {
  const carry = (wind) => simulate(launchFor(clubById('7i'), 140, straight), { wind }).carry;
  const calm = carry({ x: 0, y: 0 });
  assert.ok(calm - carry({ x: 0, y: -7 }) > carry({ x: 0, y: 7 }) - calm);
  assert.ok(simulate(launchFor(clubById('7i'), 140, straight), { wind: { x: 5, y: 0 } }).land.x > 4);
});

test('softer swings go shorter', () => {
  const carry = (power) => simulate(launchFor(clubById('PW'), 105, { ...straight, power })).carry;
  assert.ok(carry(0.5) < carry(0.75) && carry(0.75) < carry(1) && carry(1) < carry(1.1));
});

test('a rolling ball drops when it crosses the cup slowly, and runs over when fast', () => {
  const base = simulate(launchFor(clubById('PW'), 105, straight), { surface: () => 'green' });
  const slow = simulate(launchFor(clubById('PW'), 105, straight), { surface: () => 'green', pin: { x: 0, y: base.rest.y - 0.3 } });
  assert.equal(slow.holed, true);
  const driver = launchFor(clubById('D'), 215, straight);
  const d = simulate(driver, { surface: () => 'green' });
  const fast = simulate(driver, { surface: () => 'green', pin: { x: 0, y: d.rest.y - 6 } });
  assert.equal(fast.holed, false);
});

test('blank yardages are filled in from the ones entered', () => {
  assert.equal(fillYardages({})['7i'], clubById('7i').carry);
  const y = fillYardages({ '7i': 168 });
  assert.equal(y['7i'], 168);
  assert.equal(y.PW, Math.round(105 * 1.2));
  const two = fillYardages({ '5i': 160, PW: 126 });
  assert.ok(two['8i'] > clubById('8i').carry && two['8i'] < 129 * 1.2);
});
