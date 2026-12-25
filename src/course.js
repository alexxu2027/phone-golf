// Three original holes, played from tee to cup.
//
// Holes are drawn on a fixed map (metres, y up the hole from the tee). For each shot, viewFrom() turns
// that map so the ball is at 0,0 and the target is straight ahead, which is what the rest of the game expects.
import { YARD, MPH } from './flight.js';
import { PUTTER } from './clubs.js';
import { random, between, playShot, surfaceOf } from './game.js';

export const GIMME = 0.75; // metres: anything this close is picked up for one more stroke

// Yards. line runs from tee to green; fairway is the stretch of it (start, end) that is mown.
const HOLES = [
  {
    name: 'First Light', theme: 'morning', par: 4, line: [[0, 0], [0, 120], [6, 215], [34, 345]], fairway: [95, 315], half: 17,
    green: { rx: 14, ry: 12, turn: 0.3 }, bunkers: [[-26, 218, 9, 5, 0.6], [17, 338, 6, 4, 1], [48, 352, 5, 4, -0.6]],
    slope: [0.006, 0.018], pin: [-0.25, 0.3],
  },
  {
    name: 'Heron Pond', theme: 'mist', par: 3, line: [[0, 0], [0, 148]], fairway: null, half: 0,
    green: { rx: 15, ry: 11, turn: -0.2 }, bunkers: [[-17, 158, 6, 4, 0.9]], water: [3, 116, 27, 13, 0.08],
    slope: [-0.014, 0.012], pin: [0.35, -0.1],
  },
  {
    name: 'The Long Way Home', theme: 'evening', par: 5, line: [[0, 0], [-4, 130], [-14, 235], [14, 350], [40, 468]], fairway: [100, 435], half: 18,
    green: { rx: 13, ry: 14, turn: 0 }, bunkers: [[12, 245, 9, 5, 1.2], [23, 462, 6, 4, 1.4], [57, 474, 5, 4, 1.6]], water: [48, 372, 17, 26, -0.2],
    slope: [0.015, -0.01], pin: [0.1, 0.35],
  },
];

/** A gentle curve through the points, about every 5 metres. */
function curve(points) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
    const steps = Math.max(2, Math.ceil(Math.hypot(p[2].x - p[1].x, p[2].y - p[1].y) / 5));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const at = (k) => 0.5 * (2 * p[1][k] + (p[2][k] - p[0][k]) * t + (2 * p[0][k] - 5 * p[1][k] + 4 * p[2][k] - p[3][k]) * t * t + (3 * p[1][k] - p[0][k] - 3 * p[2][k] + p[3][k]) * t ** 3);
      out.push({ x: at('x'), y: at('y') });
    }
  }
  out.push(points.at(-1));
  return out;
}

/** size stretches the hole so shorter hitters play a shorter course. */
function buildHole(plan, seed, size, windLevel) {
  const r = random(seed);
  const at = ([x, y]) => ({ x: x * YARD * size, y: y * YARD * size });
  const line = curve(plan.line.map(at));
  const middle = line.at(-1);
  // Things around the green keep their real distance from it however much the hole is stretched.
  const [endX, endY] = plan.line.at(-1);
  const blob = ([x, y, rx, ry, turn]) => ({
    ...(endY - y < 45 ? { x: middle.x + (x - endX) * YARD, y: middle.y + (y - endY) * YARD } : at([x, y])), rx, ry, turn,
  });
  const green = { ...middle, ...plan.green };
  const c = Math.cos(green.turn), s = Math.sin(green.turn);
  const [u, v] = [plan.pin[0] * green.rx, plan.pin[1] * green.ry];
  const pin = { x: green.x + u * c - v * s, y: green.y + u * s + v * c };
  const along = [0];
  for (let i = 1; i < line.length; i++) along.push(along[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y));
  const mown = plan.fairway && line.filter((_, i) => along[i] >= plan.fairway[0] * YARD * size && along[i] <= plan.fairway[1] * YARD * size);
  const top = { calm: 3, breezy: 12, windy: 22 }[windLevel] ?? 12;
  const mph = Math.round(r() * top), angle = between(r, 0, Math.PI * 2);
  const hole = {
    seed, theme: plan.theme, name: plan.name, par: plan.par, length: along.at(-1), line, green, pin,
    tee: { x: 0, y: 0 }, fairway: mown ? { line: mown, half: plan.half * YARD } : null,
    bunkers: plan.bunkers.map(blob), water: plan.water ? blob(plan.water) : null,
    slope: { x: plan.slope[0], y: plan.slope[1] },
    wind: { mph, x: Math.sin(angle) * mph * MPH, y: Math.cos(angle) * mph * MPH },
  };
  hole.trees = plantTrees(hole, r);
  return hole;
}

function plantTrees(hole, r) {
  const trees = [];
  const clear = (x, y) => {
    const wet = hole.water && Math.hypot(x - hole.water.x, y - hole.water.y) < Math.max(hole.water.rx, hole.water.ry) + 5;
    return !wet && hole.line.every((p) => Math.hypot(p.x - x, p.y - y) > 27) && Math.hypot(x, y) > 24;
  };
  for (let i = 0; i < 260 && trees.length < 130; i++) {
    const p = hole.line[Math.floor(r() * hole.line.length)];
    const x = p.x + (r() < 0.5 ? -1 : 1) * between(r, 27, 62), y = p.y + between(r, -12, 45);
    if (clear(x, y)) trees.push({ x, y, size: between(r, 7, 15), tone: Math.floor(r() * 3), round: r() < 0.45 });
  }
  return trees;
}

/** The hole as seen from the ball, looking at target: ball at 0,0 and target straight ahead. */
export function viewFrom(hole, ball, target, lie) {
  const away = Math.hypot(target.x - ball.x, target.y - ball.y) || 1;
  const h = { x: (target.x - ball.x) / away, y: (target.y - ball.y) / away };
  const turnBy = Math.atan2(h.x, h.y); // how far the view is turned clockwise
  const spin = (v) => ({ x: v.x * h.y - v.y * h.x, y: v.x * h.x + v.y * h.y });
  const point = (p) => ({ ...p, ...spin({ x: p.x - ball.x, y: p.y - ball.y }) });
  const blob = (e) => ({ ...point(e), turn: e.turn + turnBy });
  const wind = spin(hole.wind);
  return {
    seed: hole.seed, theme: hole.theme, distance: away, lie,
    green: blob(hole.green), pin: point(hole.pin), bunkers: hole.bunkers.map(blob), water: hole.water && blob(hole.water),
    tee: point(hole.tee), trees: hole.trees.map(point),
    fairway: hole.fairway && { line: hole.fairway.line.map(point), half: hole.fairway.half },
    slope: spin(hole.slope),
    wind: { ...wind, mph: hole.wind.mph, angle: Math.atan2(wind.x, wind.y) },
    /** Turns a spot in this view back into a spot on the map. */
    toMap: (p) => ({ x: ball.x + p.x * h.y + p.y * h.x, y: ball.y - p.x * h.x + p.y * h.y }),
  };
}

const STRAIGHT = { power: 1, face: 0, path: 0 };

/** Picks a sensible target and club from here, and returns the view toward that target. */
export function planShot(hole, player, ball, lie) {
  const pinView = viewFrom(hole, ball, hole.pin, lie);
  if (lie === 'green') return { view: pinView, club: PUTTER.id, attack: true };
  const longestFirst = [...player.bag].sort((a, b) => player.yardages[b] - player.yardages[a]);
  const clubs = lie === 'tee' ? longestFirst : longestFirst.filter((id) => id !== 'D' || longestFirst.length === 1);
  const dry = { ...pinView, water: null, bunkers: [] };
  const lengths = clubs.map((id) => ({ id, y: playShot(dry, player, id, STRAIGHT).flight.rest.y }));
  if (lengths[0].y >= pinView.distance * 0.97) {
    const club = lengths.reduce((a, b) => (Math.abs(b.y - pinView.distance) < Math.abs(a.y - pinView.distance) ? b : a)).id;
    return { view: pinView, club, attack: true };
  }
  // Can't reach: take the longest club that finishes safely along the hole.
  let fallback = null;
  for (const { id, y } of lengths) {
    const target = spotAlong(hole, ball, y);
    const view = viewFrom(hole, ball, target, lie);
    const rest = playShot(view, player, id, STRAIGHT).lie;
    const option = { view, club: id, attack: false };
    if (rest === 'fairway' || rest === 'fringe' || rest === 'green') return option;
    if (rest !== 'water') fallback ??= option;
  }
  return fallback ?? { view: pinView, club: clubs[0], attack: false };
}

/** The point on the hole's centre line about this far from the ball, never backwards. */
function spotAlong(hole, ball, distance) {
  let nearest = 0, closest = Infinity;
  hole.line.forEach((p, i) => { const d = Math.hypot(p.x - ball.x, p.y - ball.y); if (d < closest) { closest = d; nearest = i; } });
  for (let i = nearest; i < hole.line.length; i++) if (Math.hypot(hole.line[i].x - ball.x, hole.line[i].y - ball.y) >= distance) return hole.line[i];
  return hole.pin;
}

// ---------- the round ----------

export function newCourseRound({ players, wind = 'breezy', seed = Math.floor(Math.random() * 2 ** 31) }) {
  // Built around a 215 yard driver; everyone plays the length that suits the shortest hitter.
  const longest = Math.min(...players.map((p) => Math.max(...p.bag.map((id) => p.yardages[id]))));
  const size = Math.max(0.45, Math.min(1.25, longest / 215));
  const r = random(seed);
  const round = {
    course: true, players, seed, holes: HOLES.map((plan) => buildHole(plan, Math.floor(r() * 2 ** 31), size, wind)),
    scores: players.map(() => []), hole: 0, turn: 0, done: false,
  };
  teeOff(round);
  return round;
}

function teeOff(round) {
  round.ball = { ...round.holes[round.hole].tee };
  round.lie = 'tee';
  round.strokes = 0;
}

export const strokeLimit = (hole) => hole.par * 2 + 2;

/**
 * Counts a shot played in view and moves the ball. Returns what happened:
 * { strokes, finished, holed, gimme, penalty, pickedUp, left (metres to the pin) }
 */
export function takeShot(round, view, shot) {
  const hole = round.holes[round.hole];
  const out = { holed: shot.holed, gimme: false, penalty: false, pickedUp: false, left: shot.toPin };
  round.strokes++;
  if (shot.lie === 'water') {
    round.strokes++;
    out.penalty = true;
    const drop = dropSpot(view, shot);
    round.ball = drop ? view.toMap(drop) : round.ball;
    round.lie = drop ? surfaceOf(view)(drop.x, drop.y) : round.lie;
  } else if (!shot.holed) {
    round.ball = view.toMap(shot.flight.rest);
    round.lie = shot.lie;
    if (shot.toPin <= GIMME && shot.lie === 'green') { round.strokes++; out.gimme = true; }
  }
  out.left = Math.hypot(round.ball.x - hole.pin.x, round.ball.y - hole.pin.y);
  if (!out.holed && !out.gimme && round.strokes >= strokeLimit(hole)) { round.strokes = strokeLimit(hole); out.pickedUp = true; }
  out.strokes = round.strokes;
  out.finished = out.holed || out.gimme || out.pickedUp;
  if (out.finished) {
    round.scores[round.turn].push(round.strokes);
    round.turn++;
    if (round.turn === round.players.length) { round.turn = 0; round.hole++; }
    if (round.hole === round.holes.length) round.done = true; else teeOff(round);
  }
  return out;
}

/** Dry land where the ball last crossed into the water, a step back toward where it was hit from. */
function dropSpot(view, shot) {
  const at = surfaceOf(view);
  const path = shot.flight.points;
  let i = path.length - 1;
  while (i > 0 && at(path[i].x, path[i].y) === 'water') i--;
  const edge = path[i], far = Math.hypot(edge.x, edge.y);
  if (far < 4) return null; // straight in from the bank: play it again from the same place
  const k = (far - 2) / far;
  return { x: edge.x * k, y: edge.y * k };
}

/** Lowest strokes first, with the score against par. */
export function leaderboard(round) {
  return round.players.map((player, index) => {
    const strokes = round.scores[index];
    const total = strokes.reduce((a, b) => a + b, 0);
    const par = round.holes.slice(0, strokes.length).reduce((a, h) => a + h.par, 0);
    return { player, index, strokes, total, toPar: total - par };
  }).sort((a, b) => a.total - b.total);
}

export const formatToPar = (n) => (n === 0 ? 'Even' : n > 0 ? `+${n}` : `−${-n}`);

export function scoreName(strokes, par) {
  if (strokes === 1) return 'Hole in one';
  return { '-3': 'Albatross', '-2': 'Eagle', '-1': 'Birdie', 0: 'Par', 1: 'Bogey', 2: 'Double bogey', 3: 'Triple bogey' }[strokes - par] ?? `${strokes} strokes`;
}
