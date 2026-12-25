// Ball flight, bounce and roll. SI units inside: metres, seconds, radians.
// Axes: x right of the target line, y downrange, z up.

export const YARD = 0.9144;
export const MPH = 0.44704;
export const DEG = Math.PI / 180;
const RPM = (2 * Math.PI) / 60;

const G = 9.81;
const MASS = 0.04593;
const RADIUS = 0.02134;
const AIR = 1.2;
const K = (0.5 * AIR * Math.PI * RADIUS * RADIUS) / MASS;
const SPIN_DECAY = 24; // seconds for spin to fall to 1/e
const DT = 0.01;

// Drag and lift grow with spin ratio (surface speed over ball speed). Coefficients were chosen so that
// typical tour launch numbers give roughly tour carries; see tests/flight.test.js.
const dragCoefficient = (s) => 0.225 + 0.2 * s;
const liftCoefficient = (s) => Math.min(0.32, 0.08 + 1.05 * s - 0.9 * s * s);

// grip: how much backspin checks the bounce. keep: forward speed kept. roll: slowdown in m/s^2.
const SURFACES = {
  tee: { grip: 0.3, keep: 0.6, bounce: 0.95, roll: 1.5 },
  green: { grip: 0.38, keep: 0.6, bounce: 1, roll: 0.6 },
  fringe: { grip: 0.32, keep: 0.58, bounce: 0.95, roll: 1.4 },
  fairway: { grip: 0.3, keep: 0.6, bounce: 0.95, roll: 1.5 },
  rough: { grip: 0.15, keep: 0.4, bounce: 0.7, roll: 4 },
  bunker: { grip: 0, keep: 0.12, bounce: 0, roll: 12 },
};

const CUP_RADIUS = 0.054;
const CUP_SPEED = 1.6; // a ball rolling faster than this runs over the hole

/**
 * launch: { speed m/s, launch rad, spin rpm, azimuth rad (+ right), tilt rad (+ curves right) }
 * env: { wind: {x, y} m/s, surface: (x, y) => name, pin: {x, y}, slope: {x, y} rise per metre on the green }
 */
export function simulate(launch, env = {}) {
  const wind = env.wind ?? { x: 0, y: 0 };
  const surfaceAt = env.surface ?? (() => 'fairway');
  const p = { x: 0, y: 0, z: 0 };
  const h = launch.speed * Math.cos(launch.launch);
  const v = {
    x: h * Math.sin(launch.azimuth ?? 0),
    y: h * Math.cos(launch.azimuth ?? 0),
    z: launch.speed * Math.sin(launch.launch),
  };
  const tilt = launch.tilt ?? 0;
  let spin = launch.spin * RPM;
  let t = 0;
  let apex = 0;
  const points = [{ t, ...p }];

  while (t < 15) {
    // Wind is weaker near the ground.
    const w = Math.min(1.15, 0.55 + 0.45 * Math.min(1.4, p.z / 15));
    const rx = v.x - wind.x * w, ry = v.y - wind.y * w, rz = v.z;
    const speed = Math.hypot(rx, ry, rz) || 1e-6;
    const ratio = (spin * RADIUS) / speed;
    const drag = K * dragCoefficient(ratio) * speed;
    const lift = K * liftCoefficient(ratio) * speed * speed;
    // Lift is at right angles to travel; tilt leans it to the side.
    const flat = Math.hypot(rx, ry) || 1e-6;
    const right = { x: ry / flat, y: -rx / flat };
    const up = { x: (-rx * rz) / (flat * speed), y: (-ry * rz) / (flat * speed), z: flat / speed };
    const c = Math.cos(tilt), s = Math.sin(tilt);
    v.x += (-drag * rx + lift * (up.x * c + right.x * s)) * DT;
    v.y += (-drag * ry + lift * (up.y * c + right.y * s)) * DT;
    v.z += (-drag * rz + lift * up.z * c - G) * DT;
    p.x += v.x * DT;
    p.y += v.y * DT;
    p.z += v.z * DT;
    spin *= 1 - DT / SPIN_DECAY;
    t += DT;
    apex = Math.max(apex, p.z);
    if (p.z <= 0 && v.z < 0) {
      p.z = 0;
      points.push({ t, ...p });
      break;
    }
    points.push({ t, ...p });
  }

  const land = { x: p.x, y: p.y };
  const flightTime = t;
  const descent = Math.atan2(-v.z, Math.hypot(v.x, v.y));
  const ground = bounceAndRoll(p, v, spin, t, surfaceAt, env.pin, env.slope, points);
  return {
    points, land, apex, descent, flightTime,
    carry: Math.hypot(land.x, land.y),
    total: Math.hypot(p.x, p.y),
    rest: { x: p.x, y: p.y },
    ...ground,
  };
}

function bounceAndRoll(p, v, spin, t, surfaceAt, pin, slope, points) {
  for (let n = 0; n < 12; n++) {
    const name = surfaceAt(p.x, p.y);
    if (name === 'water') return { lie: 'water', holed: false };
    const s = SURFACES[name];
    const down = -v.z;
    const e = Math.max(0.16, 0.51 - 0.0375 * down + 0.0009 * down * down) * s.bounce;
    const flat = Math.hypot(v.x, v.y) || 1e-6;
    const kept = Math.max(0, flat * s.keep - spin * RADIUS * s.grip * Math.min(1, down / 12));
    v.x *= kept / flat;
    v.y *= kept / flat;
    v.z = down * e;
    spin *= 0.45;
    if (v.z < 0.6) break;
    while (true) {
      v.z -= G * DT;
      p.x += v.x * DT;
      p.y += v.y * DT;
      p.z += v.z * DT;
      t += DT;
      if (p.z <= 0) { p.z = 0; points.push({ t, ...p }); break; }
      points.push({ t, ...p });
    }
  }

  return roll(p, v, t, { surfaceAt, pin, slope }, points);
}

/** Rolls the ball until it stops, drops or gets wet. slope is the green's rise per metre, as {x, y}. */
function roll(p, v, t, { surfaceAt, pin, slope }, points) {
  for (let n = 0; n < 6000; n++) {
    const name = surfaceAt(p.x, p.y);
    if (name === 'water') return { lie: 'water', holed: false };
    const speed = Math.hypot(v.x, v.y);
    const tilted = slope && (name === 'green' || name === 'fringe');
    // A rolling ball feels 5/7 of gravity along the slope; the rest goes into its spin.
    const pull = tilted ? { x: (-5 / 7) * G * slope.x, y: (-5 / 7) * G * slope.y } : { x: 0, y: 0 };
    const friction = SURFACES[name].roll;
    if (speed <= friction * DT && Math.hypot(pull.x, pull.y) < friction) break;
    const dir = { x: v.x / (speed || 1), y: v.y / (speed || 1) };
    if (pin && speed < CUP_SPEED && distanceToSegment(pin, p, dir, speed * DT) < CUP_RADIUS) {
      p.x = pin.x; p.y = pin.y;
      points.push({ t: t + DT, ...p });
      return { lie: 'holed', holed: true };
    }
    p.x += v.x * DT;
    p.y += v.y * DT;
    v.x += (pull.x - friction * dir.x) * DT;
    v.y += (pull.y - friction * dir.y) * DT;
    t += DT;
    points.push({ t, ...p });
  }
  return { lie: surfaceAt(p.x, p.y), holed: false };
}

/** Ball speed that rolls this far (metres) on a flat green. */
export const puttSpeed = (distance) => Math.sqrt(2 * SURFACES.green.roll * distance);

/** Rolls a putt. speed in m/s, azimuth in radians right of straight ahead. */
export function putt({ speed, azimuth = 0 }, env = {}) {
  const p = { x: 0, y: 0, z: 0 };
  const v = { x: speed * Math.sin(azimuth), y: speed * Math.cos(azimuth) };
  const points = [{ t: 0, ...p }];
  const end = roll(p, v, 0, { surfaceAt: env.surface ?? (() => 'green'), pin: env.pin, slope: env.slope }, points);
  const total = Math.hypot(p.x, p.y);
  return { points, land: { x: 0, y: 0 }, apex: 0, flightTime: 0, carry: 0, total, rest: { x: p.x, y: p.y }, ...end };
}

function distanceToSegment(q, p, dir, length) {
  const along = Math.max(0, Math.min(length, (q.x - p.x) * dir.x + (q.y - p.y) * dir.y));
  return Math.hypot(q.x - p.x - dir.x * along, q.y - p.y - dir.y * along);
}
