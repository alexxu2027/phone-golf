// Reads a golf swing from phone motion. The phone is the club: its top edge is the clubhead.
//
// Hold still at address -> "set" -> swing. Everything is measured against the address position, so
// how the phone is gripped doesn't matter as long as its top points down at the ball and the phone
// leans out from the body like a club. "Impact" is the moment the phone comes back through the ball
// position. Hand movement through space can't be measured, only rotation.
import { dot, cross, scale, add, length, unit, lerp, multiply, conjugate, rotate, rateBetween, advance } from './quat.js';

const DEG = Math.PI / 180;
const SHAFT = [0, 1, 0]; // the phone's long axis, toward its top edge

// Chosen using 42 real strokes from a golfer's wrist sensor; see docs/testing.md.
export const SETTINGS = {
  stillSpeed: 0.7, // rad/s: slower than this counts as holding still
  holdTime: 0.4, // seconds of stillness before "set"
  startSpeed: 1.2, // rad/s: faster than this starts the swing
  startAngle: 15, // degrees: so does moving this far, however slowly
  minBackswing: 25, // degrees the club must travel back
  minImpactSpeed: 3, // rad/s through the ball; slower is a waggle
  waggleReturn: 15, // degrees: a waggle that comes back this close to address keeps you set
  waggleSettle: 0.05, // seconds of stillness that end a waggle
  giveUp: 0.7, // stillness that ends an unfinished swing; a pause at the top is shorter than this
  maxDuration: 6,
  takeaway: 4, // degrees from address that count as having left the ball
  settle: 0.12, // seconds of follow-through to collect before measuring
  gap: 0.08, // a hole in the data longer than this makes the swing unreliable
};

// When the game asks for a soft chip it listens for smaller swings. Used all the time, these would take
// some waggles for swings.
export const CHIP_SETTINGS = { minImpactSpeed: 1.2, minBackswing: 12, waggleReturn: 8, startAngle: 8 };
export const CHIP_POWER = 0.4;

// Putts are far smaller and slower. Chosen using 23 real putts from a sensor on the putter shaft.
export const PUTT_SETTINGS = {
  stillSpeed: 0.2, holdTime: 0.35, startSpeed: 0.3, startAngle: 1, minBackswing: 2.5, minImpactSpeed: 0.35,
  waggleReturn: 1.5, waggleSettle: 0.25, giveUp: 1, takeaway: 0.6,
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
 * samples: { t seconds, q [w,x,y,z] phone orientation with z up, clipped: true if a sensor hit its limit }
 *
 * Only orientation is used, never the phone's rotation-rate readings: devices disagree about whether a
 * rate describes an instant or the interval before it, and guessing wrong costs about 10 degrees at impact.
 *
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
    this.lastStill = null;
    this.speed = 0;
  }

  process({ t, q, clipped = false }) {
    const { s } = this;
    const last = this.recent.at(-1);
    if (last && t <= last.t) return null;
    const dt = last ? t - last.t : 0;
    const now = { t, q, clipped, w: last ? rateBetween(last.q, q, dt) : [0, 0, 0] };
    // Smooth over about 50 ms so one noisy reading doesn't count as movement.
    this.speed += (length(now.w) - this.speed) * Math.min(1, dt / 0.05);
    now.speed = this.speed;
    this.recent.push(now);
    // Keep the last still moment: someone can creep away from the ball for a while before really swinging.
    if (this.state !== 'swinging') while (this.recent[0].t < t - 0.6 && !(this.state === 'set' && this.recent[0] === this.lastStill)) this.recent.shift();
    const still = this.speed < s.stillSpeed;
    if (this.state === 'swinging') return this.follow(now, still);
    if (this.state === 'done') return null; // call reset() for another swing

    if (!still) {
      this.stillSince = null;
      if (this.state === 'set') return this.speed >= s.startSpeed || degreesBetween(this.lastStill.q, q) >= s.startAngle ? this.begin() : null;
      this.hint = 'Hold still.';
      return null;
    }
    const frame = addressFrame(upIn(q), this.hand);
    if (frame.error) {
      this.hint = frame.error;
      this.stillSince = null;
      if (this.state !== 'set') return null;
      this.state = 'waiting';
      return { type: 'unset' };
    }
    this.stillSince ??= t;
    this.stillFrom = this.stillSince;
    this.lastStill = now;
    if (this.state === 'waiting') {
      this.hint = 'Hold still.';
      if (t - this.stillSince >= s.holdTime) { this.state = 'set'; this.hint = 'Swing when ready.'; return { type: 'set' }; }
    }
    return null;
  }

  begin() {
    // "Still" allows a little drift, so walk back to the quietest moment before the takeaway.
    let i = this.recent.indexOf(this.lastStill);
    while (i > 0 && this.recent[i - 1].t >= this.stillFrom && this.recent[i - 1].speed <= this.recent[i].speed) i--;
    this.home = this.recent[i].q;
    this.frame = addressFrame(upIn(this.home), this.hand);
    this.track = [];
    this.back = 0;
    this.hit = null;
    this.stillSince = null;
    this.state = 'swinging';
    for (const r of this.recent) if (r.t >= this.recent[i].t) this.step(r);
    return { type: 'start' };
  }

  /** Adds a reading, turned to be relative to address. Returns true when the club comes through the ball. */
  step({ t, q, w, clipped }) {
    const prev = this.track.at(-1);
    const now = { t, clipped, w, q: multiply(conjugate(this.home), q) };
    now.shaft = rotate(now.q, SHAFT);
    this.track.push(now);
    this.away = Math.acos(Math.max(-1, Math.min(1, dot(now.shaft, SHAFT)))) / DEG;
    now.away = this.away;
    this.back = Math.max(this.back, this.away);
    const { target, up } = this.frame;
    return !this.hit && prev && dot(prev.shaft, target) < 0 && dot(now.shaft, target) >= 0 && dot(now.shaft, up) < 0
      && this.back >= this.s.minBackswing && length(cross(w, SHAFT)) >= this.s.minImpactSpeed;
  }

  follow(now, still) {
    const { s } = this;
    if (this.step(now)) {
      this.hit = this.track.length - 1;
      return { type: 'impact', speed: length(cross(now.w, SHAFT)) };
    }
    if (this.hit) {
      if (now.t - this.track[this.hit].t < s.settle) return null;
      this.state = 'done';
      return { type: 'swing', swing: measure(this.track, this.hit, this.frame, s) };
    }
    this.stillSince = still ? this.stillSince ?? now.t : null;
    const stillFor = still ? now.t - this.stillSince : 0;
    if (this.back < s.minBackswing && this.away < s.waggleReturn && stillFor >= s.waggleSettle) {
      // A waggle that came back to the ball. Golfers often go straight from one into the swing,
      // so stay set, from the new position.
      const frame = addressFrame(upIn(now.q), this.hand);
      if (!frame.error) {
        this.state = 'set';
        this.lastStill = this.recent.at(-1);
        this.stillFrom = this.stillSince;
        return { type: 'waggle' };
      }
    }
    if (stillFor > s.giveUp || now.t - this.track[0].t > s.maxDuration) {
      this.reset();
      return { type: 'waggle', reset: true };
    }
    return null;
  }
}

const degreesBetween = (a, b) => (2 * Math.acos(Math.min(1, Math.abs(multiply(conjugate(a), b)[0])))) / DEG;
const upIn = (q) => rotate(conjugate(q), [0, 0, 1]);

/** Everything about the swing at the instant the club passes the ball. Angles in degrees, + is right of target. */
function measure(track, hit, frame, s) {
  const a = track[hit - 1], b = track[hit];
  const dt = b.t - a.t;
  const between = rateBetween(a.q, b.q, dt);
  const poseAt = (k) => advance(a.q, between, dt * k);
  let lo = 0, hi = 1;
  for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (dot(rotate(poseAt(mid), SHAFT), frame.target) < 0) lo = mid; else hi = mid; }
  const k = (lo + hi) / 2;
  const q = poseAt(k);
  // Each reading's rate is the average over the interval before it, so blend with the nearer neighbour.
  const after = track[hit + 1] ?? b;
  const w = k < 0.5 ? lerp(a.w, b.w, k + 0.5) : lerp(b.w, after.w, k - 0.5);

  const world = rotate(q, w);
  const head = cross(world, rotate(q, SHAFT));
  const flat = (v) => Math.atan2(dot(v, frame.right), dot(v, frame.target)) / DEG;

  // The top is where rotation about the swing's own axis last changes direction before impact.
  const axis = unit(world);
  const turning = (i) => dot(rotate(track[i].q, track[i].w), axis);
  let top = hit - 1;
  while (top > 0 && turning(top) > 0) top--;
  // The takeaway is when the club last left the ball, so a waggle or forward press isn't counted.
  let start = top;
  while (start > 0 && track[start].away > s.takeaway) start--;

  const impactTime = a.t + dt * k;
  const backswing = track[top].t - track[start].t, downswing = impactTime - track[top].t;
  const issues = [];
  for (let i = start + 1; i < track.length; i++) if (track[i].t - track[i - 1].t > s.gap) { issues.push('gap'); break; }
  if (track.some((r) => r.clipped)) issues.push('clipped');

  return {
    speed: length(head), // clubhead turning speed through the ball, rad/s; twist is left out
    face: flat(rotate(q, frame.target)),
    path: flat(head),
    twist: dot(w, SHAFT) / DEG, // how fast the face is turning over, degrees/s
    backswing, downswing,
    tempo: downswing > 0 ? backswing / downswing : 0,
    impactTime,
    issues,
    arc: drawArc(track.slice(start), top - start, hit - start, frame),
  };
}

/** Where the clubhead went around the hands, seen face-on: [toward target, up], hands at 0,0. */
function drawArc(track, top, hit, frame) {
  const points = track.map((r) => [dot(r.shaft, frame.target), dot(r.shaft, frame.up)].map((v) => Math.round(v * 1000) / 1000));
  return { back: points.slice(0, top + 1), down: points.slice(top, hit + 1), through: points.slice(hit) };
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
    arc: swing.arc,
    source: 'phone',
  };
}

// Ball speed (m/s) for each rad/s the phone turns through the ball: a putter head about 1.25 m from the
// pivot, and a ball that leaves about 1.6 times faster than the head. A starting guess until tuned.
export const PUTT_PACE = 2;

/** Turns a measured stroke into a putt. Path is ignored: it barely matters for putts and is the noisier reading. */
export function toPutt(swing, forgiveness = 'normal') {
  const k = FORGIVENESS[forgiveness] ?? FORGIVENESS.normal;
  return { speed: swing.speed * PUTT_PACE, power: 0.2, face: Math.max(-15, Math.min(15, swing.face * k)), path: 0, tempo: swing.tempo, source: 'phone' };
}
