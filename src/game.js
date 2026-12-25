// Closest to the pin: hole generation, wind, scoring, club advice.
import { simulate, putt, puttSpeed, YARD, MPH, DEG } from './flight.js';
import { launchFor, clubById, PUTTER } from './clubs.js';

export const MAX_MISS = 50 * YARD; // the most one bad shot can cost

/** Small seeded random generator, so a hole can be replayed exactly. */
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const between = (r, lo, hi) => lo + r() * (hi - lo);

/** Hole distances every player in the group can reach without needing their longest club. */
export function distanceRange(players) {
  let lo = 0, hi = Infinity;
  for (const p of players) {
    const carries = p.bag.map((id) => p.yardages[id]).sort((a, b) => a - b);
    lo = Math.max(lo, carries[0] * 0.85);
    hi = Math.min(hi, carries[Math.floor((carries.length - 1) * 0.75)]);
  }
  lo = Math.max(35, lo);
  hi = Math.min(225, hi);
  return hi - lo >= 10 ? [lo, hi] : [Math.max(35, hi - 10), Math.max(45, hi)];
}

export function makeHole(seed, [lo, hi], windLevel = 'breezy') {
  const r = random(seed);
  const distance = Math.round(between(r, lo, hi)) * YARD;
  const green = {
    x: between(r, -4, 4), y: distance,
    rx: between(r, 10, 15), ry: between(r, 9, 14), turn: between(r, -0.6, 0.6),
  };
  const pinAngle = between(r, 0, Math.PI * 2), pinOut = Math.sqrt(r()) * 0.62;
  const offset = fromGreen(green, Math.cos(pinAngle) * pinOut, Math.sin(pinAngle) * pinOut);
  // Slide everything so the pin is dead ahead at exactly the stated distance.
  green.x -= offset.x;
  green.y -= offset.y - distance;
  const pin = { x: 0, y: distance };

  const bunkers = [];
  const count = 1 + Math.floor(r() * 3);
  const first = between(r, 0, Math.PI * 2);
  for (let i = 0; i < count; i++) {
    const a = first + (i * 2 * Math.PI) / count + between(r, -0.4, 0.4);
    const c = fromGreen(green, Math.cos(a) * 1.5, Math.sin(a) * 1.5);
    bunkers.push({ x: c.x, y: c.y, rx: between(r, 3.5, 6), ry: between(r, 2.5, 4), turn: between(r, -1, 1) });
  }
  let water = null;
  if (r() < 0.4 && distance > 70) {
    const side = r() < 0.5 ? -1 : 1;
    const ry = between(r, 7, 11);
    water = {
      x: green.x + side * between(r, 4, 14), y: green.y - green.ry - ry - 7,
      rx: between(r, 14, 22), ry, turn: side * 0.12,
    };
  }
  const max = { calm: 3, breezy: 12, windy: 22 }[windLevel] ?? 12;
  const speed = Math.round(r() * max);
  const angle = between(r, 0, Math.PI * 2);
  const wind = { mph: speed, x: Math.sin(angle) * speed * MPH, y: Math.cos(angle) * speed * MPH, angle };
  return { seed, distance, green, pin, bunkers, water, wind };
}

function fromGreen(g, u, v) {
  const c = Math.cos(g.turn), s = Math.sin(g.turn);
  return { x: g.x + u * g.rx * c - v * g.ry * s, y: g.y + u * g.rx * s + v * g.ry * c };
}

/** 1 at the edge of an ellipse, less inside; grow widens it by that many metres. */
function inEllipse(e, x, y, grow = 0) {
  const c = Math.cos(e.turn), s = Math.sin(e.turn);
  const dx = x - e.x, dy = y - e.y;
  return ((dx * c + dy * s) / (e.rx + grow)) ** 2 + ((-dx * s + dy * c) / (e.ry + grow)) ** 2 <= 1;
}

export function surfaceOf(hole) {
  return (x, y) => {
    if (hole.green && inEllipse(hole.green, x, y)) return 'green';
    if (hole.bunkers.some((b) => inEllipse(b, x, y))) return 'bunker';
    if (hole.water && inEllipse(hole.water, x, y)) return 'water';
    if (hole.green && inEllipse(hole.green, x, y, 2.5)) return 'fringe';
    if (hole.fairway && nearLine(hole.fairway.line, x, y) <= hole.fairway.half) return 'fairway';
    if (hole.tee && Math.hypot(x - hole.tee.x, y - hole.tee.y) < 3) return 'tee';
    return 'rough';
  };
}

function nearLine(line, x, y) {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    const dx = b.x - a.x, dy = b.y - a.y;
    const k = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - a.x - dx * k, y - a.y - dy * k));
  }
  return best;
}

// Share of the usual ball speed and spin that a poor lie leaves you with.
const LIES = { rough: { speed: 0.92, spin: 0.7 }, bunker: { speed: 0.82, spin: 0.85 } };

/** Plays one shot. swing is { power, face, path }; aim is radians right of straight ahead. */
export function playShot(hole, player, clubId, swing, aim = 0) {
  const env = { wind: hole.wind, surface: surfaceOf(hole), pin: hole.pin, slope: hole.slope };
  let launch, flight;
  if (clubId === PUTTER.id) {
    launch = { speed: swing.speed ?? puttSpeed(swing.power * puttReach(hole)), azimuth: aim + swing.face * DEG };
    flight = putt(launch, env);
  } else {
    launch = launchFor(clubById(clubId), player.yardages[clubId], swing, aim);
    const lie = LIES[hole.lie];
    if (lie) { launch.speed *= lie.speed; launch.spin *= lie.spin; }
    flight = simulate(launch, env);
  }
  const toPin = Math.hypot(flight.rest.x - hole.pin.x, flight.rest.y - hole.pin.y);
  const miss = flight.holed ? 0 : flight.lie === 'water' ? MAX_MISS : Math.min(MAX_MISS, toPin);
  return { clubId, launch, flight, toPin, miss, lie: flight.lie, holed: flight.holed };
}

/** How far a full thumb stroke rolls on a flat green: a round number of feet with room to spare. */
export function puttReach(hole) {
  const feet = Math.hypot(hole.pin.x, hole.pin.y) / 0.3048;
  return ([6, 12, 20, 35, 60, 100].find((f) => f >= feet * 1.25) ?? feet * 1.4) * 0.3048;
}

/** The club that finishes closest with a normal straight swing, wind included. */
export function suggestClub(hole, player) {
  let best = null;
  for (const id of player.bag) {
    const shot = playShot({ ...hole, water: null }, player, id, { power: 1, face: 0, path: 0 });
    const long = shot.flight.rest.y - hole.pin.y;
    // Judge on length only; aiming handles the crosswind.
    if (!best || Math.abs(long) < Math.abs(best.long)) best = { id, long };
  }
  return best.id;
}

/** How hard to swing this club to finish pin high, as a share of a normal full swing. */
export function powerNeeded(hole, player, clubId) {
  if (clubId === PUTTER.id) return Math.hypot(hole.pin.x, hole.pin.y) / puttReach(hole);
  let lo = 0.1, hi = 1.2;
  const long = (power) =>
    playShot({ ...hole, water: null, bunkers: [] }, player, clubId, { power, face: 0, path: 0 }).flight.rest.y - hole.pin.y;
  if (long(hi) < 0) return null;
  for (let i = 0; i < 10; i++) {
    const mid = (lo + hi) / 2;
    if (long(mid) < 0) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

export function newRound({ players, holes = 5, wind = 'breezy', seed = Math.floor(Math.random() * 2 ** 31) }) {
  const range = distanceRange(players);
  const r = random(seed);
  return {
    players, seed,
    holes: Array.from({ length: holes }, () => makeHole(Math.floor(r() * 2 ** 31), range, wind)),
    shots: players.map(() => []),
    hole: 0, turn: 0, done: false,
  };
}

/** Records the current player's shot and moves on to the next turn. */
export function recordShot(round, shot) {
  round.shots[round.turn].push(shot);
  round.turn++;
  if (round.turn === round.players.length) { round.turn = 0; round.hole++; }
  if (round.hole === round.holes.length) round.done = true;
}

/** Lowest total distance from the pin wins. */
export function standings(round) {
  return round.players
    .map((player, i) => {
      const misses = round.shots[i].map((s) => s.miss);
      return { player, index: i, total: misses.reduce((a, b) => a + b, 0), best: misses.length ? Math.min(...misses) : null };
    })
    .sort((a, b) => a.total - b.total);
}

/** "14 ft 3 in" for close shots, whole feet, then yards from 30 yards out. */
export function formatMiss(metres) {
  const inches = Math.round(metres / 0.0254);
  if (inches >= 30 * 36) return `${Math.round(inches / 36)} yd`;
  if (inches >= 30 * 12) return `${Math.round(inches / 12)} ft`;
  const ft = Math.floor(inches / 12), rest = inches % 12;
  return ft ? `${ft} ft${rest ? ` ${rest} in` : ''}` : `${rest} in`;
}
