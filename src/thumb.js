// Thumb swing: tap to start, tap for power, tap again on the line for a square face.
export const TOP = 1.15; // the marker turns around here
const OUT_TIME = 1.15, BACK_TIME = 0.95; // seconds for a full sweep each way
const MISS = -0.16; // the swing ends here if the last tap never comes
const FACE_PER_UNIT = 110; // degrees of face for missing the line by the whole bar
const SQUARE_ZONE = 0.012;

export class ThumbSwing {
  constructor(hand = 'right') {
    this.side = hand === 'left' ? -1 : 1;
    this.phase = 'idle';
    this.power = null;
    this.marker = 0;
  }

  /** Moves the marker to time t (seconds). Returns the swing once it is finished. */
  update(t) {
    if (this.phase === 'back') {
      this.marker = (TOP * (t - this.start)) / OUT_TIME;
      if (this.marker >= TOP) this.setPower(TOP, t);
    } else if (this.phase === 'down') {
      this.marker = this.power - (TOP * (t - this.turned)) / BACK_TIME;
      if (this.marker <= MISS) return this.finish(MISS);
    }
    return null;
  }

  tap(t) {
    if (this.phase === 'idle') { this.phase = 'back'; this.start = t; return null; }
    const ended = this.update(t);
    if (ended) return ended;
    if (this.phase === 'back') {
      if (this.marker > 0.12) this.setPower(this.marker, t); // ignores an accidental double tap
    } else if (this.phase === 'down' && this.marker < 0.35) {
      return this.finish(this.marker);
    }
    return null;
  }

  setPower(power, t) {
    this.power = Math.min(TOP, power);
    this.marker = this.power;
    this.turned = t;
    this.phase = 'down';
  }

  finish(at) {
    this.phase = 'done';
    this.marker = at;
    // Early (before the line) leaves the face open; late closes it.
    const off = Math.abs(at) <= SQUARE_ZONE ? 0 : at - Math.sign(at) * SQUARE_ZONE;
    return { power: this.power, face: off * FACE_PER_UNIT * this.side, path: 0, source: 'thumb' };
  }
}
