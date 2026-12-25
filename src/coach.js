// Explains a shot in words: how cleanly it was struck, and what sent it where it went.
// The cause is found by playing the same shot again with one thing put right at a time.
import { YARD, DEG, putt, puttSpeed } from './flight.js';
import { PUTTER } from './clubs.js';
import { playShot, surfaceOf } from './game.js';

/** 0 for a badly twisted strike, 1 for a clean one. Drives the sound. */
export const strikeQuality = ({ face, path }) => Math.max(0, 1 - Math.abs(face - path) / 10);

/** Yards for a full shot, feet once you're close. */
export const formatLeft = (metres) => (metres < 30 * YARD ? `${Math.max(1, Math.round(metres / 0.3048))} ft` : `${Math.round(metres / YARD)} yd`);

const degrees = (v) => { const n = Math.abs(v); return n < 2 ? `${Math.max(0.1, n).toFixed(1).replace('.0', '')}°` : `${Math.round(n)}°`; };
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/** The face is open when it points away from the player: right for right-handers, left for left-handers. */
const faceWord = (face, hand) => (face > 0 === (hand !== 'left') ? 'open' : 'closed');

/** "20 ft right", for how the ball's finish moved from `was` to `is`. */
function moved(is, was) {
  const x = is.x - was.x, y = is.y - was.y;
  return Math.abs(x) >= Math.abs(y) ? `${formatLeft(Math.abs(x))} ${x > 0 ? 'right' : 'left'}` : `${formatLeft(Math.abs(y))} ${y > 0 ? 'long' : 'short'}`;
}

/** The one thing that would have helped most: { cause, text }. shot comes from playShot; need is the power asked for. */
export function explain({ hole, player, club, swing, aim, need, attack, shot }) {
  if (shot.holed) return { cause: 'holed', text: '' };
  return club === PUTTER.id ? explainPutt(hole, player, swing, aim, shot) : explainShot({ hole, player, club, swing, aim, need, attack, shot });
}

function explainShot({ hole, player, club, swing, aim, need, attack, shot }) {
  const rest = shot.flight.rest;
  // Laying up, only the line and coming up short matter: extra distance down the hole is no fault.
  const target = attack ? hole.pin : { x: 0, y: Math.max(hole.distance, rest.y) };
  const miss = far(rest, target);
  if (miss < Math.max(3, target.y * 0.03)) return { cause: 'good', text: 'Well struck, and just where you wanted it.' };
  const replay = (change, at = hole) => playShot(at, player, club, { ...swing, ...change }, aim).flight.rest;
  const at = surfaceOf(hole), trouble = { rough: 'into the rough', bunker: 'into the sand', water: 'into the water' };
  const { face, path, power } = swing, wanted = need ?? 1;
  const thumb = swing.source === 'thumb', open = faceWord(face, player.hand);
  const causes = [
    { cause: 'face', rest: replay({ face: 0 }), say: (to) => (thumb
      ? `Your last tap was ${open === 'open' ? 'early' : 'late'}, so the face was ${degrees(face)} ${open} and sent it ${to}.`
      : `The face was ${degrees(face)} ${open}, which sent it ${to}.`) },
    { cause: 'path', rest: replay({ path: 0 }), say: (to) => `You swung ${degrees(path)} to the ${path > 0 ? 'right' : 'left'}, which sent it ${to}.` },
    { cause: 'power', rest: replay({ power: wanted }), say: (to) => `You swung ${Math.round(power * 100)}% when it needed ${Math.round(wanted * 100)}%, which sent it ${to}.` },
    { cause: 'aim', rest: playShot(hole, player, club, swing, 0).flight.rest, say: (to) => `The swing was fine. Your aim took it ${to}.` },
    { cause: 'wind', rest: replay({}, { ...hole, wind: { ...hole.wind, x: 0, y: 0, mph: 0 } }), say: (to) => `The swing was fine. The wind took it ${to}.` },
  ].filter((c) => !(c.cause === 'aim' && Math.abs(aim) < 0.5 * DEG));
  for (const c of causes) c.gain = miss - far(c.rest, target);
  const worst = causes.reduce((a, b) => (b.gain > a.gain ? b : a));
  if (worst.gain < Math.max(1.5, miss * 0.2)) return { cause: 'none', text: need === null ? 'That club can’t get there from here.' : 'No single thing to blame. A little of everything, and the bounce.' };
  const across = rest.x - worst.rest.x, side = Math.abs(across) < 2 ? '' : ` on the ${across > 0 ? 'right' : 'left'}`;
  return { cause: worst.cause, text: worst.say(worst.cause !== 'power' && at(worst.rest.x, worst.rest.y) !== shot.lie && trouble[shot.lie] ? trouble[shot.lie] + side : moved(rest, worst.rest)) };
}

/** The pace and line that would finish at the cup, slope included. Speed in m/s, aim in radians right. */
export function idealPutt(hole) {
  const D = Math.hypot(hole.pin.x, hole.pin.y), env = { surface: surfaceOf(hole), slope: hole.slope };
  let speed = puttSpeed(D), azimuth = Math.atan2(hole.pin.x, hole.pin.y);
  for (let i = 0; i < 25; i++) {
    const { rest } = putt({ speed, azimuth }, env);
    speed *= Math.max(0.8, Math.min(1.25, (D / Math.max(0.1, Math.hypot(rest.x, rest.y))) ** 0.5));
    azimuth += (Math.atan2(hole.pin.x, hole.pin.y) - Math.atan2(rest.x, rest.y)) * 0.8;
  }
  return { speed, azimuth };
}

function explainPutt(hole, player, swing, aim, shot) {
  const D = Math.hypot(hole.pin.x, hole.pin.y), { rest } = shot.flight, miss = far(rest, hole.pin);
  if (miss < Math.max(0.3, D * 0.05)) return { cause: 'good', text: 'Good pace and a good line.' };
  const ideal = idealPutt(hole), hit = shot.launch.speed, turned = swing.face * DEG;
  const env = { surface: surfaceOf(hole), slope: hole.slope };
  const end = (speed, azimuth) => far(putt({ speed, azimuth }, env).rest, hole.pin);
  const pace = (v) => formatLeft(v ** 2 / puttSpeed(1) ** 2);
  const more = (ideal.azimuth - aim) * D / 0.0254; // inches at the cup
  const causes = [
    { cause: 'pace', miss: end(ideal.speed, aim + turned), text: `You hit it hard enough for ${pace(hit)}. This one needed about ${pace(ideal.speed)}.` },
    { cause: 'face', miss: end(hit, aim), text: `The face was ${degrees(swing.face)} ${faceWord(swing.face, player.hand)}, which started it ${swing.face > 0 ? 'right' : 'left'} of your line.` },
    { cause: 'read', miss: end(hit, ideal.azimuth + turned), text: `The slope took it. Aim about ${Math.max(1, Math.round(Math.abs(more)))} inches further ${more > 0 ? 'right' : 'left'} next time.` },
  ];
  const worst = causes.reduce((a, b) => (b.miss < a.miss ? b : a));
  return miss - worst.miss < Math.max(0.15, miss * 0.15) ? { cause: 'none', text: 'Pace and line were both a little off.' } : worst;
}

/** How much the last few full swings agree, or '' until there are three. swings are the game's { face, path }. */
export function repeatability(swings) {
  if (swings.length < 3) return '';
  const faces = swings.map((s) => s.face), spread = Math.max(...faces) - Math.min(...faces);
  return `Last ${swings.length}: face within ${degrees(Math.max(spread, 0.5))}`;
}
