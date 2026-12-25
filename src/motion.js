// Turns the browser's motion events into samples for the swing reader.
import { cross, scale, add, dot } from './quat.js';
import { fakeSwing } from './fake-swing.js';

const DEG = Math.PI / 180;

/** Which way is up, in the phone's axes, from deviceorientation's beta and gamma (degrees). */
export function upFromOrientation(beta, gamma) {
  const b = beta * DEG, g = gamma * DEG;
  return [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)];
}

// Browsers disagree about which axis rotationRate.alpha, beta and gamma describe.
const MAPPINGS = {
  xyz: (r) => [r.alpha * DEG, r.beta * DEG, r.gamma * DEG],
  zxy: (r) => [r.beta * DEG, r.gamma * DEG, r.alpha * DEG],
};

/** Works out the right mapping by checking which one explains how "up" moves as the phone turns. */
export class AxisFinder {
  constructor() {
    this.error = { xyz: 0, zxy: 0 };
    this.moved = 0;
    this.name = 'xyz';
  }

  add(rate, up, dt) {
    if (this.up) {
      const change = add(up, scale(this.up, -1));
      for (const [name, map] of Object.entries(MAPPINGS)) {
        const miss = add(change, scale(cross(this.up, map(rate)), -dt));
        this.error[name] += dot(miss, miss);
      }
      this.moved += dot(change, change);
      if (this.moved > 0.002) this.name = this.error.zxy < this.error.xyz * 0.5 ? 'zxy' : this.error.xyz < this.error.zxy * 0.5 ? 'xyz' : this.name;
    }
    this.up = up;
  }

  map(rate) { return MAPPINGS[this.name](rate); }
}

/** Evens out jittery event times: follows the average spacing, corrected gently toward the real clock. */
export class SteadyClock {
  next(t) {
    if (this.t === undefined || t - this.raw > 0.06 || t <= this.raw) {
      this.t = t <= this.raw ? this.t + (this.period ?? 1 / 60) : t;
    } else {
      const gap = t - this.raw;
      this.period = this.period ? this.period + (gap - this.period) * 0.05 : gap;
      const guess = this.t + this.period;
      this.t = Math.abs(t - guess) > 0.05 ? t : guess + (t - guess) * 0.1;
    }
    this.raw = t;
    return this.t;
  }
}

export class Motion {
  constructor() {
    this.onsample = null;
    this.live = false; // true once real readings arrive
    this.rate = 0;
    this.log = []; // the last few seconds of raw readings, for saving
    this.faking = false;
    this.handleMotion = this.handleMotion.bind(this);
    this.handleOrientation = this.handleOrientation.bind(this);
  }

  /** Must be called from a tap: iPhones ask for permission. Resolves to 'granted', 'denied' or 'missing'. */
  async start() {
    if (this.started) return 'granted';
    if (!('DeviceMotionEvent' in window)) return 'missing';
    try {
      const asks = [window.DeviceMotionEvent, window.DeviceOrientationEvent]
        .filter((e) => typeof e?.requestPermission === 'function')
        .map((e) => e.requestPermission());
      if ((await Promise.all(asks)).some((answer) => answer !== 'granted')) return 'denied';
    } catch { return 'denied'; }
    this.clock = new SteadyClock();
    this.axes = new AxisFinder();
    window.addEventListener('deviceorientation', this.handleOrientation);
    window.addEventListener('devicemotion', this.handleMotion);
    this.started = true;
    return 'granted';
  }

  handleOrientation(e) {
    if (e.beta === null || e.gamma === null) return;
    this.orientation = e;
    this.up = upFromOrientation(e.beta, e.gamma);
  }

  handleMotion(e) {
    const r = e.rotationRate;
    if (!r || r.alpha === null || this.faking) return;
    const before = this.clock.t;
    const t = this.clock.next(e.timeStamp / 1000);
    const dt = before === undefined ? 0 : t - before;
    this.live = true;
    if (dt > 0) this.rate += (1 / dt - this.rate) * 0.03;
    const known = this.axes.name;
    if (this.up && dt > 0) this.axes.add(r, this.up, dt);
    const o = this.orientation, a = e.acceleration;
    this.log.push([e.timeStamp / 1000, t, r.alpha, r.beta, r.gamma, o?.alpha, o?.beta, o?.gamma, a?.x, a?.y, a?.z]);
    if (this.log.length > 800) this.log.splice(0, 200);
    this.onsample?.({ t, w: this.axes.map(r), up: this.up ?? null, restart: this.axes.name !== known });
  }

  /** Plays a made-up swing in real time, then brings the "phone" back up, as a player would. */
  playFake(options) {
    this.stopFake();
    this.faking = true;
    const began = performance.now() / 1000;
    const samples = fakeSwing({ ...options, start: began });
    const last = samples.at(-1).t;
    for (let i = 1; i <= 60; i++) samples.push({ t: last + i / 60, w: [0, 0, 0], up: [0, 0.8, 0.6] });
    let i = 0;
    this.timer = setInterval(() => {
      const now = performance.now() / 1000;
      while (i < samples.length && samples[i].t <= now) this.onsample?.(samples[i++]);
      if (i === samples.length) this.stopFake();
    }, 8);
  }

  stopFake() {
    clearInterval(this.timer);
    this.faking = false;
  }
}

export const LOG_COLUMNS = 'event_s,t_s,rate_alpha,rate_beta,rate_gamma,alpha,beta,gamma,acc_x,acc_y,acc_z';
