// Clubs, the player's yardages, and turning a swing into launch numbers.
import { simulate, YARD, MPH, DEG } from './flight.js';

// carry: default yards for someone who hasn't entered theirs.
// launch (degrees) and spin (rpm) are typical for a full shot; spinLoft (degrees) sets how much an
// open or closed face curves the ball: low-lofted clubs curve more.
export const CLUBS = [
  { id: 'D', name: 'Driver', carry: 215, launch: 13, spin: 2800, spinLoft: 15, faceShare: 0.85 },
  { id: '3W', name: '3 wood', carry: 200, launch: 12, spin: 3700, spinLoft: 18, faceShare: 0.82 },
  { id: '5W', name: '5 wood', carry: 188, launch: 13, spin: 4300, spinLoft: 21, faceShare: 0.8 },
  { id: '7W', name: '7 wood', carry: 178, launch: 14.5, spin: 4700, spinLoft: 23, faceShare: 0.8 },
  { id: '3H', name: '3 hybrid', carry: 183, launch: 13, spin: 4400, spinLoft: 21, faceShare: 0.8 },
  { id: '4H', name: '4 hybrid', carry: 174, launch: 14, spin: 4700, spinLoft: 23, faceShare: 0.79 },
  { id: '5H', name: '5 hybrid', carry: 165, launch: 15, spin: 5000, spinLoft: 25, faceShare: 0.78 },
  { id: '3i', name: '3 iron', carry: 176, launch: 12, spin: 4600, spinLoft: 21, faceShare: 0.79 },
  { id: '4i', name: '4 iron', carry: 168, launch: 13, spin: 4900, spinLoft: 23, faceShare: 0.78 },
  { id: '5i', name: '5 iron', carry: 160, launch: 14, spin: 5300, spinLoft: 26, faceShare: 0.77 },
  { id: '6i', name: '6 iron', carry: 150, launch: 15.5, spin: 6000, spinLoft: 29, faceShare: 0.76 },
  { id: '7i', name: '7 iron', carry: 140, launch: 17.5, spin: 6700, spinLoft: 32, faceShare: 0.75 },
  { id: '8i', name: '8 iron', carry: 129, launch: 20, spin: 7500, spinLoft: 36, faceShare: 0.74 },
  { id: '9i', name: '9 iron', carry: 117, launch: 22.5, spin: 8200, spinLoft: 40, faceShare: 0.72 },
  { id: 'PW', name: 'Pitching wedge', carry: 105, launch: 25.5, spin: 8800, spinLoft: 44, faceShare: 0.7 },
  { id: 'GW', name: 'Gap wedge', carry: 92, launch: 28, spin: 9200, spinLoft: 48, faceShare: 0.68 },
  { id: 'SW', name: 'Sand wedge', carry: 78, launch: 31, spin: 9400, spinLoft: 52, faceShare: 0.66 },
  { id: 'LW', name: 'Lob wedge', carry: 63, launch: 34, spin: 9300, spinLoft: 56, faceShare: 0.64 },
];

// Everyone carries a putter; it isn't one of the clubs you pick.
export const PUTTER = { id: 'PT', name: 'Putter' };
export const MAX_CLUBS = 13; // the putter makes 14
export const CARRY_LIMITS = [20, 380];
export const DEFAULT_BAG = ['D', '3W', '5W', '4H', '5i', '6i', '7i', '8i', '9i', 'PW', 'GW', 'SW', 'LW'];

const byId = new Map([...CLUBS, PUTTER].map((c) => [c.id, c]));
export const clubById = (id) => byId.get(id);

/**
 * Fills in clubs the player left blank by scaling the defaults to the yardages they did enter:
 * between two known clubs the scale is blended, outside them the nearest one is used.
 * entered: { clubId: yards }
 */
export function fillYardages(entered) {
  const known = CLUBS.filter((c) => entered[c.id] > 0)
    .map((c) => ({ carry: c.carry, scale: entered[c.id] / c.carry }))
    .sort((a, b) => a.carry - b.carry);
  const out = {};
  for (const c of CLUBS) {
    if (entered[c.id] > 0) { out[c.id] = entered[c.id]; continue; }
    out[c.id] = Math.round(c.carry * scaleAt(known, c.carry));
  }
  return out;
}

function scaleAt(known, carry) {
  if (!known.length) return 1;
  if (carry <= known[0].carry) return known[0].scale;
  for (let i = 1; i < known.length; i++) {
    const a = known[i - 1], b = known[i];
    if (carry <= b.carry) return a.scale + ((carry - a.carry) / (b.carry - a.carry || 1)) * (b.scale - a.scale);
  }
  return known.at(-1).scale;
}

const speedCache = new Map();

/** Ball speed (m/s) that carries this club exactly the player's yardage in still air. */
export function ballSpeedFor(club, carryYards) {
  const key = `${club.id}:${carryYards}`;
  if (speedCache.has(key)) return speedCache.get(key);
  let lo = 8, hi = 110;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    const { carry } = simulate({ speed: mid, launch: club.launch * DEG, spin: club.spin });
    if (carry < carryYards * YARD) lo = mid; else hi = mid;
  }
  const speed = (lo + hi) / 2;
  speedCache.set(key, speed);
  return speed;
}

/**
 * swing: { power (1 = the player's normal full swing), face, path (degrees, + right of target) }
 * aim: radians, + right.
 */
export function launchFor(club, carryYards, swing, aim = 0) {
  const power = Math.max(0.05, Math.min(1.25, swing.power));
  const faceToPath = Math.max(-45, Math.min(45, swing.face - swing.path));
  const start = swing.path + faceToPath * club.faceShare;
  // A badly twisted face also loses ball speed.
  const strike = Math.cos(faceToPath * DEG);
  return {
    speed: ballSpeedFor(club, carryYards) * power * strike,
    launch: club.launch * DEG,
    spin: club.spin * power,
    azimuth: aim + start * DEG,
    tilt: Math.atan(faceToPath / club.spinLoft),
  };
}

export const toMph = (metresPerSecond) => metresPerSecond / MPH;
