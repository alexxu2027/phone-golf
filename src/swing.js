// Reads a golf swing from phone motion. The phone is the club: its top edge is the clubhead.
//
// Hold still at address -> "set" -> swing. Everything is measured against the address position, so
// how the phone is gripped doesn't matter as long as its top points down at the ball and the phone
// leans out from the body like a club. "Impact" is the moment the phone comes back through the ball
// position. Hand movement through space can't be measured, only rotation.
import { dot, cross, scale, add, length, unit, lerp, rotate, advance } from './quat.js';

const DEG = Math.PI / 180;
const SHAFT = [0, 1, 0]; // the phone's long axis, toward its top edge

export const SETTINGS = {
  stillSpeed: 0.45, // rad/s: slower than this counts as holding still
  holdTime: 0.7, // seconds of stillness before "set"
  startSpeed: 1.2, // rad/s: faster than this starts the swing
  minBackswing: 25, // degrees the club must travel back
  minImpactSpeed: 3, // rad/s through the ball; slower is a waggle
  maxDuration: 6,
  giveUp: 0.7, // stillness that ends an unfinished swing; a pause at the top is shorter than this
  settle: 0.12, // seconds of follow-through to collect before measuring
  gap: 0.08, // a hole in the data longer than this makes the swing unreliable
  clip: 1990 * DEG, // typical phone gyroscope limit per axis
};

/**
 * Directions at address, in the phone's own axes: up, target, right of target.
 * Returns null when the phone isn't pointing down and out like a club.
 */
export function addressFrame(up, hand) {
  const u = unit(up);
  if (u[1] > -0.2) return { error: 'Point the top of the phone down at the ball.' };
  const out = add(SHAFT, scale(u, -dot(SHAFT, u)));
  if (length(out) < 0.17) return { error: 'Lean the phone out from your body, like a club.' };
  const away = unit(out);
  // Looking out over the ball, a right-hander's target is to the left.
  const target = hand === 'left' ? cross(away, u) : cross(u, away);
  return { up: u, target, right: cross(target, u) };
}

/**
 * samples: { t seconds, w [x,y,z] rad/s in phone axes, up [x,y,z] in phone axes or null,
 *   restart: true when earlier readings can't be trusted }
 * process() returns null or an event: { type: 'set' | 'unset' | 'start' | 'impact' | 'waggle' | 'swing', ... }
 */
export class SwingReader {
  constructor({ hand = 'right', settings = {} } = {}) {
    this.hand = hand;
    this.s = { ...SETTINGS, ...settings };
    this.reset();
  }

  reset() {
    this.state = 'waiting';
    this.hint = 'Get into your setup and hold still.';
    this.recent = [];
    this.stillSince = null;
    this.speed = 0;
  }

  process(sample) {
    if (sample.restart && this.state !== 'done') this.reset(); // earlier readings used the wrong axes
    const { s } = this;
    const last = this.recent.at(-1);
    if (last && sample.t <= last.t) return null;
    // Smooth over about 50 ms so one noisy reading doesn't count as movement.
    const dt = last ? sample.t - last.t : 0.0167;
    this.speed += (length(sample.w) - this.speed) * Math.min(1, dt / 0.05);
    this.recent.push(sample);
    if (this.state !== 'swinging') while (this.recent[0].t < sample.t - 0.6) this.recent.shift();
    const still = this.speed < s.stillSpeed;

    if (this.state === 'waiting' || this.state === 'set') {
      if (still) {
        this.stillSince ??= sample.t;
        this.lastStill = sample.t;
        const frame = sample.up && addressFrame(sample.up, this.hand);
        if (!frame || frame.error) {
          this.hint = frame?.error ?? 'Waiting for the motion sensors.';
          this.stillSince = null;
          if (this.state === 'set') { this.state = 'waiting'; return { type: 'unset' }; }
          return null;
        }
        if (this.state === 'waiting') {
          this.hint = 'Hold still.';
          if (sample.t - this.stillSince >= s.holdTime) { this.state = 'set'; this.hint = 'Swing when ready.'; return { type: 'set' }; }
        }
        return null;
      }
      this.stillSince = null;
      if (this.state === 'waiting') { this.hint = 'Hold still.'; return null; }
      return this.speed >= s.startSpeed ? this.begin() : null;
    }
    if (this.state === 'swinging') return this.follow(sample, still);
    return null; // done: call reset() for another swing
  }

  begin() {
    // Address is the average of the last still moment, before the smoothing noticed movement.
    const hold = this.recent.filter((r) => r.up && r.t <= this.lastStill - 0.05);
    const pool = hold.length ? hold : this.recent.filter((r) => r.up).slice(0, 1);
    const up = pool.reduce((sum, r) => add(sum, r.up), [0, 0, 0]);
    this.frame = addressFrame(up, this.hand);
    if (this.frame.error) { this.reset(); return { type: 'waggle' }; }
    const from = Math.max(0, this.recent.findIndex((r) => r.t >= this.lastStill - 0.05));
    this.swing = this.recent.slice(from);
    this.track = [{ t: this.swing[0].t, q: [1, 0, 0, 0], w: this.swing[0].w }];
    this.back = 0;
    this.hit = null;
    this.stillSince = null;
    this.state = 'swinging';
    for (const r of this.swing.slice(1)) this.step(r);
    return { type: 'start' };
  }

  /** Adds one reading to the tracked rotation. Returns true when the club comes through the ball. */
  step(r) {
    const prev = this.track.at(-1);
    const q = integrate(prev.q, prev.w, r.w, r.t - prev.t);
    const now = { t: r.t, q, w: r.w };
    this.track.push(now);
    const shaft = rotate(q, SHAFT);
    this.back = Math.max(this.back, Math.acos(Math.max(-1, Math.min(1, dot(shaft, SHAFT)))) / DEG);
    const before = dot(rotate(prev.q, SHAFT), this.frame.target), after = dot(shaft, this.frame.target);
    return !this.hit && before < 0 && after >= 0 && dot(shaft, this.frame.up) < 0 && this.back >= this.s.minBackswing
      && length(r.w) >= this.s.minImpactSpeed;
  }

  follow(sample, still) {
    const { s } = this;
    if (this.step(sample)) {
      this.hit = this.track.length - 1;
      return { type: 'impact', speed: length(sample.w) };
    }
    if (this.hit) {
      if (sample.t - this.track[this.hit].t < s.settle) return null;
      this.state = 'done';
      return { type: 'swing', swing: measure(this.track, this.hit, this.frame, s) };
    }
    this.stillSince = still ? this.stillSince ?? sample.t : null;
    if ((still && sample.t - this.stillSince > s.giveUp) || sample.t - this.track[0].t > s.maxDuration) {
      this.reset();
      return { type: 'waggle' };
    }
    return null;
  }
}

/** Integrates rotation between two readings, blending the rate and taking small steps. */
function integrate(q, w0, w1, dt, steps = 8) {
  for (let i = 0; i < steps; i++) q = advance(q, lerp(w0, w1, (i + 0.5) / steps), dt / steps);
  return q;
}

/** Everything about the swing at the instant the club passes the ball. Angles in degrees, + is right of target. */
function measure(track, hit, frame, s) {
  const a = track[hit - 1], b = track[hit];
  const dt = b.t - a.t;
  const behind = (k) => dot(rotate(integrate(a.q, a.w, lerp(a.w, b.w, k), dt * k), SHAFT), frame.target);
  let lo = 0, hi = 1;
  for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (behind(mid) < 0) lo = mid; else hi = mid; }
  const k = (lo + hi) / 2;
  const w = lerp(a.w, b.w, k);
  const q = integrate(a.q, a.w, w, dt * k);

  const faceDir = rotate(q, frame.target);
  const world = rotate(q, w);
  const head = cross(world, rotate(q, SHAFT));
  const flat = (v) => Math.atan2(dot(v, frame.right), dot(v, frame.target)) / DEG;

  // The top is where rotation about the swing's own axis last changes direction before impact.
  const axis = unit(world);
  let top = hit - 1;
  while (top > 0 && dot(rotate(track[top].q, track[top].w), axis) > 0) top--;
  const impactTime = a.t + dt * k;
  const backswing = track[top].t - track[0].t, downswing = impactTime - track[top].t;

  const issues = [];
  for (let i = 1; i < track.length; i++) if (track[i].t - track[i - 1].t > s.gap) { issues.push('gap'); break; }
  if (track.some((r) => r.w.some((v) => Math.abs(v) >= s.clip))) issues.push('clipped');

  return {
    speed: length(head), // clubhead turning speed through the ball, rad/s; twist is left out
    face: flat(faceDir),
    path: flat(head),
    twist: dot(w, SHAFT) / DEG, // how fast the face is turning over, degrees/s
    backswing, downswing,
    tempo: downswing > 0 ? backswing / downswing : 0,
    impactTime,
    issues,
  };
}

const median = (values) => {
  const v = [...values].sort((a, b) => a - b), m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

export const WARMUPS = 3;

/** The player's normal full swing, learned from a few warm-ups. */
export function learnNormal(swings) {
  return { speed: median(swings.map((s) => s.speed)), face: median(swings.map((s) => s.face)), path: median(swings.map((s) => s.path)) };
}

// How much of the measured face and path reach the ball. The phone shows far more face change than a
// real club would, so "real" is demanding on purpose. These are starting guesses until tuned.
export const FORGIVENESS = { easy: 0.25, normal: 0.5, real: 1 };

/** Turns a measured swing into the game's { power, face, path }, judged against the player's normal one. */
export function toShot(swing, normal, forgiveness = 'normal') {
  const k = FORGIVENESS[forgiveness] ?? FORGIVENESS.normal;
  const limit = (v) => Math.max(-40, Math.min(40, v));
  return {
    power: Math.max(0.05, Math.min(1.25, swing.speed / normal.speed)),
    face: limit((swing.face - normal.face) * k),
    path: limit((swing.path - normal.path) * k),
    tempo: swing.tempo,
    source: 'phone',
  };
}
