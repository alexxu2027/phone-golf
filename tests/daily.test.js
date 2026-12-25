import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_BAG, fillYardages } from '../src/clubs.js';
import { powerNeeded, playShot, surfaceOf } from '../src/game.js';
import { newCourseRound, planShot, takeShot } from '../src/course.js';
import { dailyPlan, today } from '../src/daily.js';
import { noteRound, noteClosest, noteDaily, streakOn } from '../src/records.js';

const player = { name: 'A', bag: DEFAULT_BAG, yardages: fillYardages({}) };
const dates = Array.from({ length: 366 }, (_, i) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10));

test('everyone gets the same hole on the same day, and days differ', () => {
  const see = (date) => JSON.stringify(newCourseRound({ players: [player], date }).holes);
  assert.equal(see('2027-03-04'), see('2027-03-04'));
  assert.ok(new Set(dates.map((d) => JSON.stringify(dailyPlan(d)))).size === dates.length);
  assert.equal(today(new Date(2027, 0, 5, 23, 59)), '2027-01-05');
});

test('a year of daily holes are all playable', () => {
  let toPar = 0;
  for (const date of dates) {
    const round = newCourseRound({ players: [player], date }), [hole] = round.holes, at = surfaceOf(hole);
    assert.equal(at(hole.pin.x, hole.pin.y), 'green', date);
    assert.equal(at(0, 0), 'tee', date);
    if (hole.water) assert.notEqual(surfaceOf({ ...hole, green: null })(hole.pin.x, hole.pin.y), 'water', date);
    // A straight hitter following the advice should get round without trouble.
    while (!round.done) {
      const { view, club, attack } = planShot(hole, player, round.ball, round.lie);
      takeShot(round, view, playShot(view, player, club, { power: attack ? powerNeeded(view, player, club) ?? 1.1 : 1, face: 0.4, path: 0 }));
    }
    assert.ok(round.scores[0][0] <= hole.par + 3, `${date}: ${round.scores[0][0]} on a par ${hole.par}`);
    toPar += round.scores[0][0] - hole.par;
  }
  assert.ok(Math.abs(toPar / dates.length) < 1, `average ${toPar / dates.length}`);
});

test('bests only move when beaten', () => {
  const r = {};
  assert.deepEqual(noteRound(r, 'course', 13), { best: 13, isNew: false, isFirst: true });
  assert.equal(noteRound(r, 'course', 14).isNew, false);
  assert.deepEqual(noteRound(r, 'course', 11), { best: 11, isNew: true, isFirst: false });
  assert.ok(noteClosest(r, { left: 3, yards: 150, club: '7i' }));
  assert.ok(!noteClosest(r, { left: 4, yards: 90, club: 'SW' }));
  assert.equal(r.closest.yards, 150);
});

test('the first try each day counts, and streaks end after a missed day', () => {
  const r = {}, play = (date, strokes = 4) => noteDaily(r, { date, name: 'x', strokes, par: 4 });
  assert.ok(play('2027-02-28', 5));
  assert.ok(!play('2027-02-28', 3));
  assert.equal(r.daily.strokes, 5);
  assert.ok(play('2027-03-01'));
  assert.equal(streakOn(r, '2027-03-02'), 2);
  assert.equal(streakOn(r, '2027-03-03'), 0);
  assert.ok(!play('2027-02-27'));
  play('2027-03-05');
  assert.equal(r.daily.streak, 1);
  assert.equal(streakOn(undefined, '2027-03-05'), 0);
});
