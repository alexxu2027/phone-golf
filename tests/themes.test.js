import test from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, themeFor, mix } from '../src/themes.js';
import { newCourseRound, viewFrom } from '../src/course.js';
import { DEFAULT_BAG, fillYardages } from '../src/clubs.js';

test('every hole has a real theme and keeps it from any viewpoint', () => {
  const player = { name: 'A', bag: DEFAULT_BAG, yardages: fillYardages({}) };
  for (const hole of newCourseRound({ players: [player], seed: 2 }).holes) {
    assert.ok(THEMES[hole.theme], hole.name);
    assert.equal(themeFor(viewFrom(hole, { x: 3, y: 40 }, hole.pin, 'rough')), THEMES[hole.theme]);
  }
  for (let seed = 0; seed < 20; seed++) assert.ok(themeFor({ seed }));
});

test('skies stay pale enough for dark text', () => {
  const light = (c) => [1, 3, 5].reduce((sum, i, n) => { const v = parseInt(c.slice(i, i + 2), 16) / 255; return sum + [0.2126, 0.7152, 0.0722][n] * (v <= 0.04 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0);
  for (const [name, { sky }] of Object.entries(THEMES)) for (const c of sky) assert.ok((light(c) + 0.05) / (light('#12261f') + 0.05) > 4.5, name);
});

test('colours mix evenly', () => { assert.equal(mix('#000000', '#ffffff', 0.5), '#808080'); assert.equal(mix('#102030', '#ffffff', 0), '#102030'); });
