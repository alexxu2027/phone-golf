// The daily hole: laid out from the date, so everyone gets the same one.
import { random, between } from './game.js';
import { THEMES } from './themes.js';

const FIRST = ['Crow', 'Fox', 'Otter', 'Clover', 'Bramble', 'Lantern', 'Quarry', 'Willow', 'Badger', 'Harbor', 'Juniper', 'Magpie', 'Thistle', 'Orchard', 'Cinder', 'Marsh'];
const SECOND = ['Hollow', 'Corner', 'Rest', 'Bend', 'Rise', 'Gate', 'Run', 'Landing', 'Turn', 'Reach', 'Crossing', 'Shelf'];

/** Today as 2026-01-31, by the clock on this phone. */
export const today = (d = new Date()) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

export const seedFor = (date) => [...date].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

/** A hole plan in the same form as the ones in course.js. */
export function dailyPlan(date) {
  const r = random(seedFor(date)), pick = (list) => list[Math.floor(r() * list.length)], side = () => (r() < 0.5 ? -1 : 1);
  const name = `${pick(FIRST)} ${pick(SECOND)}`, theme = pick(Object.keys(THEMES));
  const par = pick([3, 3, 4, 4, 4, 5, 5]);
  const long = Math.round(between(r, ...{ 3: [115, 185], 4: [295, 400], 5: [445, 510] }[par]));
  const bend = par === 3 ? 0 : side() * between(r, 5, 48);
  const line = par === 3 ? [[0, 0], [0, long]] : [[0, 0], [0, long * 0.34], [bend * 0.3, long * 0.62], [bend, long]];
  const green = { rx: between(r, 12, 15), ry: between(r, 11, 14.5), turn: between(r, -0.4, 0.4) };

  const bunkers = [];
  const wet = r() < 0.5, wetSide = side();
  const start = between(r, 0, Math.PI * 2), count = 1 + Math.floor(r() * 3);
  for (let i = 0; i < count; i++) {
    const a = start + (i * Math.PI * 2) / 3;
    if (wet && par === 3 && Math.sin(a) < -0.3) continue; // that side is water
    if (wet && par !== 3 && Math.cos(a) * wetSide > 0.3) continue;
    bunkers.push([bend + Math.cos(a) * 21, long + Math.sin(a) * 20, between(r, 4.5, 6.5), between(r, 3.5, 4.5), between(r, -1, 1)]);
  }
  if (par !== 3) bunkers.push([bend * 0.2 + side() * 24, between(r, 205, 235), 8, 5, between(r, -1, 1)]);
  let water = null;
  if (wet) water = par === 3 ? [between(r, -8, 8), long - 32, between(r, 18, 26), 11, 0.08 * wetSide] : [bend + wetSide * 37, long - 8, 14, 19, 0.1];

  const tilt = between(r, 0, Math.PI * 2), steep = between(r, 0.007, 0.02);
  return {
    name, theme, par, line, green, bunkers, water, half: between(r, 16, 20), fairway: par === 3 ? null : [95, long - 30],
    slope: [Math.sin(tilt) * steep, Math.cos(tilt) * steep], pin: [between(r, -0.4, 0.4), between(r, -0.4, 0.4)],
  };
}
