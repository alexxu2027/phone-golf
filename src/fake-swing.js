// Made-up swings with known answers, for tests and for trying the game without a phone.
// Asking for face 6 and path 0 gives roughly that; trueAnswer() says exactly what came out.
// The club turns in a tilted plane through address, the wrists roll the face open and shut again,
// and the plane can be turned to send the club left or right.
import { dot, cross, scale, add, unit, length, multiply, fromAxis, rotate } from './quat.js';

const DEG = Math.PI / 180;
const smooth = (k) => { const c = Math.max(0, Math.min(1, k)); return c * c * c * (10 - 15 * c + 6 * c * c); };

/** The phone's rotation from address at time t after the swing starts. */
function pose(t, o, frame) {
  const top = o.length * DEG, speed = (2 * top) / o.down;
  let swing, roll;
  if (t <= 0) { swing = 0; roll = 0; }
  else if (t < o.back) { const k = smooth(t / o.back); swing = -top * k; roll = o.roll * k; }
  else if (t < o.back + o.down) {
    const k = (t - o.back) / o.down;
    swing = -top * (1 - k * k);
    roll = o.roll * (1 - smooth((k - 0.35) / 1.3) * 2); // closes through the ball, square at impact
  } else {
    const d = t - o.back - o.down;
    swing = speed * 0.13 * (1 - Math.exp(-d / 0.13));
    roll = o.roll * (1 - smooth(0.5 + d / (1.3 * o.down)) * 2);
  }
  const during = smooth(t / (o.back + o.down)); // face and path errors creep in during the swing
  const side = o.hand === 'left' ? -1 : 1;
  // Turning about "up" clockwise from above moves the target direction right.
  const steer = fromAxis(frame.up, -o.path * DEG * during);
  const face = fromAxis([0, 1, 0], roll * DEG * side * frame.openSign + (o.face - o.path) * DEG * during * frame.openSign);
  return multiply(multiply(steer, fromAxis(frame.normal, swing)), face);
}

function build(options) {
  const o = { hand: 'right', length: 190, back: 0.8, down: 0.27, roll: 80, face: 0, path: 0, lean: 40, hold: 1.2, rate: 60, noise: 0, phase: 0, start: 0, ...options };
  // Address: screen facing the target, phone leaning out from the body by `lean` degrees.
  const side = o.hand === 'left' ? -1 : 1;
  const upBody = [side * Math.sin(o.lean * DEG), -Math.cos(o.lean * DEG), 0];
  const shaft = [0, 1, 0];
  const away = unit(add(shaft, scale(upBody, -dot(shaft, upBody))));
  const target = o.hand === 'left' ? cross(away, upBody) : cross(upBody, away);
  const normal = unit(cross(shaft, target)); // turning about this swings the clubhead toward the target
  // Which way to twist about the shaft so the face turns right of target.
  const right = cross(target, upBody);
  const openSign = Math.sign(dot(cross(shaft, target), right));
  const frame = { up: upBody, normal, openSign };

  return { o, frame, target, right, q: (t) => pose(t - o.hold, o, frame) };
}

/** Samples for the swing reader. noise is orientation jitter in degrees. */
export function fakeSwing(options = {}) {
  const { o, frame, q } = build(options);
  let seed = 1 + (o.seed ?? 0) * 7919;
  const rand = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647 - 0.5; };
  // The generator works relative to address; samples need z up, as a phone reports it.
  const axis = cross(frame.up, [0, 0, 1]);
  const level = fromAxis(unit(axis), Math.acos(Math.max(-1, Math.min(1, frame.up[2]))));
  const out = [];
  const end = o.hold + o.back + o.down + 0.9;
  for (let i = 0; ; i++) {
    const t = (i + o.phase) / o.rate;
    if (t > end) break;
    const shake = [rand(), rand(), rand()].map((v) => v * o.noise * DEG);
    out.push({ t: o.start + t, q: multiply(multiply(level, q(t)), fromAxis(unit(shake), length(shake))) });
  }
  return out;
}

/** The exact face and path (degrees) at impact, found from the clubhead's position rather than from rotation rates. */
export function trueAnswer(options = {}) {
  const { o, target, right, q } = build(options);
  const head = (t) => rotate(q(t), [0, 1, 0]);
  let lo = o.hold + o.back + o.down * 0.5, hi = o.hold + o.back + o.down + 0.05;
  for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (dot(head(mid), target) < 0) lo = mid; else hi = mid; }
  const h = 1e-5;
  const travel = add(head(lo + h), scale(head(lo - h), -1));
  const face = rotate(q(lo), target);
  const angle = (v) => Math.atan2(dot(v, right), dot(v, target)) / DEG;
  return { face: angle(face), path: angle(travel), speed: Math.hypot(...travel) / (2 * h), time: lo };
}
