import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_BAG, fillYardages, PUTTER } from '../src/clubs.js';
import { YARD, DEG, puttSpeed } from '../src/flight.js';
import { playShot, powerNeeded } from '../src/game.js';
import { strikeQuality, explain, idealPutt, repeatability } from '../src/coach.js';

const player = { hand: 'right', bag: DEFAULT_BAG, yardages: fillYardages({}) };
const D = 135 * YARD;
const calm = { seed: 1, distance: D, pin: { x: 0, y: D }, green: { x: 0, y: D, rx: 14, ry: 12, turn: 0 }, bunkers: [], water: null, wind: { x: 0, y: 0, mph: 0 } };
const tell = (swing, { hole = calm, aim = 0, who = player } = {}) => {
  const need = powerNeeded(hole, who, '7i'), full = { power: need, face: 0, path: 0, source: 'phone', ...swing };
  return explain({ hole, player: who, club: '7i', swing: full, aim, need, attack: true, shot: playShot(hole, who, '7i', full, aim) });
};

test('a clean strike rates 1 and a twisted one 0, whichever way it twists', () => {
  assert.equal(strikeQuality({ face: 0, path: 0 }), 1);
  assert.equal(strikeQuality({ face: 3, path: 3 }), 1);
  assert.equal(strikeQuality({ face: 5, path: 0 }), strikeQuality({ face: -5, path: 0 }));
  assert.equal(strikeQuality({ face: -15, path: 2 }), 0);
});

test('names the fault that was put in', () => {
  assert.equal(tell({}).cause, 'holed');
  assert.equal(tell({ face: 0.6 }).cause, 'good');
  const open = tell({ face: 6 });
  assert.equal(open.cause, 'face');
  assert.match(open.text, /6° open, which sent it into the rough on the right/);
  assert.match(tell({ face: 3 }).text, /3° open, which sent it \d+ ft right/);
  assert.match(tell({ face: -6 }).text, /closed.* left/);
  assert.match(tell({ face: 6 }, { who: { ...player, hand: 'left' } }).text, /closed.* right/);
  assert.equal(tell({ path: 7 }).cause, 'path');
  assert.match(tell({ power: 0.8 }).text, /80% when it needed \d+%.* short/);
  assert.match(tell({ face: 6, source: 'thumb' }).text, /tap was early/);
  assert.equal(tell({}, { aim: 8 * DEG }).cause, 'aim');
  assert.match(tell({}, { hole: { ...calm, wind: { x: 7, y: 0, mph: 16 } } }).text, /wind took it .* right/);
});

const green = (slope, far = 6) => ({ seed: 1, distance: far, pin: { x: 0, y: far }, green: { x: 0, y: far, rx: 14, ry: 14, turn: 0 }, bunkers: [], water: null, slope, wind: { x: 0, y: 0, mph: 0 } });
const tellPutt = (hole, swing, aim = 0) => {
  const full = { face: 0, path: 0, power: 0.2, source: 'phone', ...swing };
  return explain({ hole, player, club: PUTTER.id, swing: full, aim, need: 1, attack: true, shot: playShot(hole, player, PUTTER.id, full, aim) });
};

test('a long straight drive is never a fault', () => {
  const swing = { power: 1.08, face: 0, path: 0, source: 'phone' }, hole = { ...calm, distance: 210 * YARD, pin: { x: 0, y: 340 }, green: { ...calm.green, y: 340 } };
  const shot = playShot(hole, player, 'D', swing, 0);
  assert.equal(explain({ hole, player, club: 'D', swing, aim: 0, need: 1, attack: false, shot }).cause, 'good');
});

test('the ideal putt finishes at the cup on any slope', () => {
  for (const slope of [{ x: 0, y: 0 }, { x: 0.02, y: 0.01 }, { x: -0.015, y: -0.015 }]) for (const far of [2, 6, 12]) {
    const hole = green(slope, far), { speed, azimuth } = idealPutt(hole);
    const { rest } = playShot({ ...hole, pin: { x: 90, y: 90 } }, player, PUTTER.id, { speed, face: 0 }, azimuth).flight;
    assert.ok(Math.hypot(rest.x, rest.y - far) < 0.1, `${JSON.stringify(slope)} ${far}: ${JSON.stringify(rest)}`);
  }
});

test('putts are blamed on pace, face or the read', () => {
  const flat = green({ x: 0, y: 0 });
  assert.equal(tellPutt(flat, { speed: puttSpeed(3) }).cause, 'pace');
  assert.match(tellPutt(flat, { speed: puttSpeed(6), face: 6 }).text, /open.* right of your line/);
  const tilted = green({ x: 0.02, y: 0 });
  const read = tellPutt(tilted, { speed: idealPutt(tilted).speed });
  assert.equal(read.cause, 'read');
  assert.match(read.text, /further right/); // rises to the right, so the ball falls left
});

test('repeatability waits for three swings', () => {
  assert.equal(repeatability([{ face: 1 }, { face: 2 }]), '');
  assert.equal(repeatability([{ face: 1 }, { face: -3 }, { face: 2 }]), 'Last 3: face within 5°');
});
