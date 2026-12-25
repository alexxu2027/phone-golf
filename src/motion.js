// Turns the browser's motion events into samples for the swing reader.
import { multiply, fromAxis } from './quat.js';
import { fakeSwing } from './fake-swing.js';

const DEG = Math.PI / 180;
const GYRO_LIMIT = 1990; // degrees/s: typical phone gyroscopes stop at 2000

/** The phone's orientation as a quaternion (z up), from deviceorientation's angles in degrees. */
export function fromAngles(alpha, beta, gamma) {
  return multiply(multiply(fromAxis([0, 0, 1], alpha * DEG), fromAxis([1, 0, 0], beta * DEG)), fromAxis([0, 1, 0], gamma * DEG));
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
    this.clipped = false;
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
    window.addEventListener('deviceorientation', this.handleOrientation);
    window.addEventListener('devicemotion', this.handleMotion);
    this.started = true;
    return 'granted';
  }

  /** Orientation is what the swing is read from. */
  handleOrientation(e) {
    if (e.alpha === null || e.beta === null || e.gamma === null || this.faking) return;
    const before = this.clock.t;
    const t = this.clock.next(e.timeStamp / 1000);
    if (before !== undefined && t > before) this.rate += (1 / (t - before) - this.rate) * 0.03;
    this.live = true;
    this.record(['o', e.timeStamp / 1000, t, e.alpha, e.beta, e.gamma]);
    this.onsample?.({ t, q: fromAngles(e.alpha, e.beta, e.gamma), clipped: this.clipped });
    this.clipped = false;
  }

  /** Rotation rate and acceleration are only used to spot a maxed-out sensor, and saved for tuning. */
  handleMotion(e) {
    const r = e.rotationRate, a = e.acceleration;
    if (!r || r.alpha === null || this.faking) return;
    if ([r.alpha, r.beta, r.gamma].some((v) => Math.abs(v) >= GYRO_LIMIT)) this.clipped = true;
    this.record(['m', e.timeStamp / 1000, this.clock.t, r.alpha, r.beta, r.gamma, a?.x, a?.y, a?.z]);
  }

  record(row) {
    this.log.push(row);
    if (this.log.length > 1600) this.log.splice(0, 400);
  }

  /** Plays a made-up swing in real time, then brings the "phone" back up, as a player would. */
  playFake(options) {
    this.stopFake();
    this.faking = true;
    const began = performance.now() / 1000;
    const samples = fakeSwing({ ...options, start: began });
    const last = samples.at(-1).t;
    for (let i = 1; i <= 60; i++) samples.push({ t: last + i / 60, q: fromAngles(0, 55, 0) });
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

// Rows marked o hold orientation angles; rows marked m hold rotation rates, then acceleration.
export const LOG_COLUMNS = 'kind,event_s,t_s,alpha,beta,gamma,acc_x,acc_y,acc_z';
