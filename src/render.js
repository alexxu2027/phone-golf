// Draws the hole on a canvas with a simple 3D camera. Units are metres; x right, y downrange, z up.
import { random } from './game.js';

const COLORS = {
  skyTop: '#7fb0c9', skyLow: '#f3dfbf', farTrees: '#3f6658', ground: '#5d8a4c', fairway: '#7db35c', groundFar: '#7d9f63',
  stripe: 'rgba(255,255,235,.055)', tee: '#8fbf69', fringe: '#7fb45c', green: '#a5d67a', greenLight: '#b4e088',
  sand: '#efdcae', sandLip: '#c2a873', water: '#3f86a6', waterLight: '#7db7cc',
  trunk: '#5a4636', leaves: ['#2f5b45', '#3a6b4a', '#4a7a4c'], flag: '#ee4b2b', ball: '#ffffff', line: '#ffd23f',
};
const NEAR = 0.6;

export class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.hole = null;
    this.resize();
  }

  resize() {
    const ratio = Math.min(2.5, window.devicePixelRatio || 1);
    this.w = this.canvas.clientWidth || window.innerWidth;
    this.h = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = Math.round(this.w * ratio);
    this.canvas.height = Math.round(this.h * ratio);
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  setHole(hole) {
    this.hole = hole;
    if (hole.trees) {
      this.trees = hole.trees.map((t) => ({ ...t, color: COLORS.leaves[t.tone] }));
      return;
    }
    const r = random(hole.seed ^ 0x5f3759df);
    this.trees = [];
    const D = hole.distance;
    for (let i = 0; i < 46; i++) {
      const side = i % 2 ? 1 : -1;
      const back = i > 27;
      const x = back ? (r() - 0.5) * 120 : side * (22 + D * 0.05 + r() * 34);
      const y = back ? D + 30 + r() * 45 : 18 + r() * (D + 30);
      this.trees.push({ x, y, size: 7 + r() * 8, color: COLORS.leaves[Math.floor(r() * 3)], round: r() < 0.45 });
    }
    this.trees.sort((a, b) => b.y - a.y);
  }

  /** Behind the tee, turned toward the aim line and zoomed so the green reads clearly. */
  teeCamera(aim = 0) {
    const D = this.hole.distance;
    const back = 11, height = 3.2 + D * 0.085;
    const s = Math.sin(aim), c = Math.cos(aim);
    const f = Math.max(this.w * 0.95, Math.min(this.h * 1.5, (this.w * D) / 72));
    return { x: -s * back, y: -c * back, z: height, tx: s * D, ty: c * D, tz: 0, f, horizon: 0.4 };
  }

  /** Just short of the green, watching the ball come in. */
  greenCamera(ball) {
    const pin = { x: 0, y: this.hole.distance }; // the target: the pin, or a landing spot
    const x = pin.x * 0.6 + ball.x * 0.4;
    const far = Math.hypot(ball.x - pin.x, ball.y - pin.y);
    const spread = Math.min(1, far / 60);
    return {
      x: x * 0.7, y: Math.min(pin.y, ball.y + 14) - 24 - spread * 22, z: 9 + spread * 14,
      tx: x, ty: pin.y * 0.6 + Math.max(ball.y, pin.y - 40) * 0.4, tz: 0.5, f: Math.max(this.w * 1.05, this.h * 0.55), horizon: 0.45,
    };
  }

  /** Low behind the ball on the green. */
  puttCamera(aim = 0) {
    const D = Math.max(2.5, this.hole.distance);
    const back = 2.2 + D * 0.4, s = Math.sin(aim), c = Math.cos(aim);
    return { x: -s * back, y: -c * back, z: 1.3 + D * 0.3, tx: s * D * 0.7, ty: c * D * 0.7, tz: 0, f: this.w * (1.15 + 2.2 / D), horizon: 0.42 };
  }

  /** Low and close to the cup, looking the way the ball is rolling. */
  cupCamera(ball) {
    const { pin } = this.hole;
    const dx = pin.x - ball.x, dy = pin.y - ball.y, far = Math.hypot(dx, dy) || 1;
    const back = Math.max(2.6, far + 1);
    return { x: pin.x - (dx / far) * back, y: pin.y - (dy / far) * back, z: 1.35, tx: pin.x, ty: pin.y, tz: 0, f: this.w * 2.3, horizon: 0.5 };
  }

  static blend(a, b, k) {
    const out = {};
    for (const key of Object.keys(a)) out[key] = a[key] + (b[key] - a[key]) * k;
    return out;
  }

  useCamera(cam) {
    const dx = cam.tx - cam.x, dy = cam.ty - cam.y, dz = cam.tz - cam.z;
    const flat = Math.hypot(dx, dy), len = Math.hypot(flat, dz);
    this.cam = cam;
    this.fwd = [dx / len, dy / len, dz / len];
    this.rgt = [dy / flat, -dx / flat, 0];
    this.up = [(-dx * dz) / (flat * len), (-dy * dz) / (flat * len), flat / len];
  }

  toCamera(x, y, z) {
    const a = x - this.cam.x, b = y - this.cam.y, c = z - this.cam.z;
    const dot = (v) => a * v[0] + b * v[1] + c * v[2];
    return [dot(this.rgt), dot(this.up), dot(this.fwd)];
  }

  toScreen([r, u, d]) {
    const k = this.cam.f / d;
    return { x: this.w / 2 + r * k, y: this.h * this.cam.horizon - u * k, k };
  }

  /** Screen position of a world point, or null when it is behind the camera. */
  project(x, y, z = 0) {
    const p = this.toCamera(x, y, z);
    return p[2] < NEAR ? null : this.toScreen(p);
  }

  polygon(points, fill) {
    const cam = points.map((p) => this.toCamera(p[0], p[1], p[2] ?? 0));
    const out = [];
    for (let i = 0; i < cam.length; i++) {
      const a = cam[i], b = cam[(i + 1) % cam.length];
      if (a[2] >= NEAR) out.push(a);
      if (a[2] >= NEAR !== b[2] >= NEAR) {
        const k = (NEAR - a[2]) / (b[2] - a[2]);
        out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, NEAR]);
      }
    }
    if (out.length < 3) return;
    const { ctx } = this;
    ctx.beginPath();
    out.forEach((p, i) => { const s = this.toScreen(p); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); });
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  ellipse(e, fill, grow = 0, dy = 0) {
    const pts = [];
    const c = Math.cos(e.turn), s = Math.sin(e.turn);
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * Math.PI * 2;
      const u = Math.cos(a) * (e.rx + grow), v = Math.sin(a) * (e.ry + grow);
      pts.push([e.x + u * c - v * s, e.y + dy + u * s + v * c]);
    }
    this.polygon(pts, fill);
  }

  draw({ camera, ball = null, trail = null, aim = null, marks = [], putting = false, drop = null }) {
    const { ctx, w, h, hole } = this;
    this.useCamera(camera);
    const far = this.project(this.cam.x + this.fwd[0] * 4000, this.cam.y + this.fwd[1] * 4000, 0);
    const horizon = far ? far.y : h * 0.3;

    const sky = ctx.createLinearGradient(0, 0, 0, Math.max(1, horizon));
    sky.addColorStop(0, COLORS.skyTop);
    sky.addColorStop(1, COLORS.skyLow);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    const ground = ctx.createLinearGradient(0, horizon, 0, h);
    ground.addColorStop(0, COLORS.groundFar);
    ground.addColorStop(0.5, COLORS.ground);
    ctx.fillStyle = ground;
    ctx.fillRect(0, horizon, w, h - horizon + 1);
    this.drawTreeLine(horizon);

    const D = hole.distance;
    for (let y = -10; y < D + 60; y += 16) this.polygon([[-140, y], [140, y], [140, y + 8], [-140, y + 8]], COLORS.stripe);
    if (hole.fairway) this.polygon(strip(hole.fairway), COLORS.fairway);
    const tee = hole.tee ?? { x: 0, y: 0 };
    this.polygon([[tee.x - 1.8, tee.y - 2.2], [tee.x + 1.8, tee.y - 2.2], [tee.x + 1.8, tee.y + 2.2], [tee.x - 1.8, tee.y + 2.2]], COLORS.tee);
    if (hole.water) {
      this.ellipse(hole.water, '#3d6b4a', 1);
      this.ellipse(hole.water, COLORS.water);
      this.ellipse({ ...hole.water, rx: hole.water.rx * 0.72, ry: hole.water.ry * 0.3 }, COLORS.waterLight, 0, hole.water.ry * 0.35);
    }
    this.ellipse(hole.green, COLORS.fringe, 2.5);
    this.ellipse(hole.green, COLORS.green);
    this.ellipse({ ...hole.green, rx: hole.green.rx * 0.6, ry: hole.green.ry * 0.55 }, COLORS.greenLight);
    for (const b of hole.bunkers) { this.ellipse(b, COLORS.sandLip, 0.5, 0.5); this.ellipse(b, COLORS.sand); }

    if (putting && hole.slope) this.drawSlope();
    if (aim) this.drawAim(aim);
    for (const m of marks) this.drawMark(m);

    // Leave out trees that would stand between the camera and the ball.
    const blocking = (t) => { const [r, , d] = this.toCamera(t.x, t.y, 0); return d < 26 && Math.abs(r) < 10; };
    const items = this.trees.filter((t) => !blocking(t)).map((t) => ({ y: t.y, draw: () => this.drawTree(t) }));
    items.push({ y: hole.pin.y, draw: () => this.drawFlag(drop) });
    items.sort((a, b) => b.y - a.y);
    for (const item of items) item.draw();
    if (trail?.length > 1) this.drawTrail(trail);
    if (ball) this.drawBall(ball);
  }

  drawTreeLine(horizon) {
    const { ctx, w } = this;
    const turn = Math.atan2(this.fwd[0], this.fwd[1]) * this.cam.f;
    ctx.fillStyle = COLORS.farTrees;
    ctx.beginPath();
    ctx.moveTo(0, horizon + 3);
    for (let x = 0; x <= w + 6; x += 6) {
      const q = (x + turn) / 26;
      ctx.lineTo(x, horizon - 13 - 5 * Math.sin(q) - 4 * Math.sin(q * 2.3 + 1) - 2 * Math.sin(q * 5.1));
    }
    ctx.lineTo(w, horizon + 3);
    ctx.fill();
  }

  drawTree(t) {
    const base = this.project(t.x, t.y, 0);
    if (!base || base.k > 60) return;
    const { ctx } = this;
    const s = t.size * base.k;
    if (base.x < -s || base.x > this.w + s) return;
    ctx.fillStyle = 'rgba(20,45,30,.25)';
    ctx.beginPath(); ctx.ellipse(base.x + s * 0.12, base.y, s * 0.3, s * 0.06, 0, 0, 7); ctx.fill();
    ctx.fillStyle = COLORS.trunk;
    ctx.fillRect(base.x - s * 0.03, base.y - s * 0.3, s * 0.06, s * 0.3);
    ctx.fillStyle = t.color;
    ctx.beginPath();
    if (t.round) {
      ctx.ellipse(base.x, base.y - s * 0.62, s * 0.32, s * 0.38, 0, 0, 7);
    } else {
      ctx.moveTo(base.x, base.y - s);
      ctx.lineTo(base.x + s * 0.25, base.y - s * 0.16);
      ctx.lineTo(base.x - s * 0.25, base.y - s * 0.16);
    }
    ctx.fill();
  }

  /** drop: 0 to 1 while a holed ball falls into the cup. */
  drawFlag(drop) {
    const { pin, wind } = this.hole;
    const a = this.project(pin.x, pin.y, 0), b = this.project(pin.x, pin.y, 2.4);
    if (!a || !b) return;
    const { ctx } = this;
    const tall = Math.max(30, a.y - b.y); // keep the flag visible from far away
    const top = a.y - tall;
    const cup = Math.max(1.6, a.k * 0.075), flat = Math.min(0.6, Math.max(0.2, -this.fwd[2]));
    ctx.fillStyle = '#1b3324';
    ctx.beginPath(); ctx.ellipse(a.x, a.y, cup, cup * flat, 0, 0, 7); ctx.fill();
    if (cup > 6) { // the white liner on the far wall
      ctx.strokeStyle = '#f4f1e2'; ctx.lineWidth = cup * 0.09;
      ctx.beginPath(); ctx.ellipse(a.x, a.y + cup * 0.07, cup * 0.95, cup * flat * 0.95, 0, Math.PI * 1.03, Math.PI * 1.97); ctx.stroke();
    }
    if (drop !== null) this.drawDrop(a, cup, flat, drop);
    // Up close the flag is out, as if someone had pulled it.
    if (Math.hypot(this.cam.x - pin.x, this.cam.y - pin.y) < 7) return;
    ctx.strokeStyle = '#fffdf3';
    ctx.lineWidth = Math.max(1.5, tall * 0.03);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x, top); ctx.stroke();
    const dir = wind.x < 0 ? -1 : 1;
    const wide = tall * 0.42, sag = tall * 0.12 * (1 - Math.min(1, wind.mph / 12));
    ctx.fillStyle = COLORS.flag;
    ctx.beginPath();
    ctx.moveTo(a.x, top);
    ctx.lineTo(a.x + dir * wide, top + tall * 0.14 + sag);
    ctx.lineTo(a.x, top + tall * 0.28);
    ctx.fill();
  }

  drawDrop(at, cup, flat, k) {
    const { ctx } = this, r = this.ballSize(at.k);
    ctx.save();
    ctx.beginPath(); // everything above the front lip of the cup
    ctx.rect(at.x - cup, at.y - 200, cup * 2, 200);
    ctx.ellipse(at.x, at.y, cup, cup * flat, 0, 0, Math.PI);
    ctx.clip();
    ctx.fillStyle = k < 0.6 ? COLORS.ball : '#c9d2c4';
    ctx.beginPath(); ctx.arc(at.x, at.y - r * 0.6 + k * k * r * 3.4, r, 0, 7); ctx.fill();
    ctx.restore();
  }

  ballSize(k) { return Math.max(3.2, Math.min(13, k * 0.035)); }

  /** Short dashes that drift downhill across the green, faster where it is steeper. */
  drawSlope() {
    const { ctx, hole: { green, slope } } = this;
    const steep = Math.hypot(slope.x, slope.y);
    if (steep < 0.002) return;
    const down = { x: -slope.x / steep, y: -slope.y / steep };
    const gap = 2.4, long = 0.35 + steep * 14;
    const drift = ((performance.now() / 1000) * steep * 45) % gap;
    ctx.strokeStyle = 'rgba(32,74,44,.42)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const size = Math.max(green.rx, green.ry);
    for (let a = -size; a <= size; a += gap) {
      for (let b = -size; b <= size; b += gap) {
        // a runs downhill, b across it; both are measured from the middle of the green.
        const x = green.x + down.x * (a + drift) - down.y * b, y = green.y + down.y * (a + drift) + down.x * b;
        if (!inside(green, x, y) || !inside(green, x + down.x * long, y + down.y * long)) continue;
        const p = this.project(x, y), q = this.project(x + down.x * long, y + down.y * long);
        if (p && q) { ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); }
      }
    }
    ctx.stroke();
  }

  drawAim({ angle, reach }) {
    const { ctx } = this;
    ctx.fillStyle = COLORS.line;
    const short = reach < 30;
    for (let d = short ? 0.4 : 8; d < reach; d += short ? Math.max(0.25, reach / 18) : Math.max(4, d * 0.07)) {
      const p = this.project(Math.sin(angle) * d, Math.cos(angle) * d);
      if (p) { ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.arc(p.x, p.y, 1.8, 0, 7); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
    const end = this.project(Math.sin(angle) * reach, Math.cos(angle) * reach);
    if (!end) return;
    const r = short ? 7 : Math.max(7, end.k * 2.5);
    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(end.x, end.y, r, r * 0.42, 0, 0, 7); ctx.stroke();
  }

  drawMark({ x, y, color }) {
    const p = this.project(x, y);
    if (!p) return;
    const { ctx } = this;
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(16,36,28,.7)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, 7); ctx.fill(); ctx.stroke();
  }

  drawTrail(points) {
    const { ctx } = this;
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    let pen = false;
    for (const q of points) {
      const p = this.project(q.x, q.y, q.z);
      if (!p) { pen = false; continue; }
      pen ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
      pen = true;
    }
    ctx.stroke();
  }

  drawBall({ x, y, z }) {
    const p = this.project(x, y, z + 0.02), s = this.project(x, y, 0);
    if (!p || !s) return;
    const { ctx } = this;
    const r = this.ballSize(p.k);
    ctx.fillStyle = 'rgba(15,35,20,.4)';
    ctx.beginPath(); ctx.ellipse(s.x, s.y, r, r * 0.45, 0, 0, 7); ctx.fill();
    ctx.fillStyle = COLORS.ball;
    ctx.beginPath(); ctx.arc(p.x, p.y - r * 0.6, r, 0, 7); ctx.fill();
  }
}

/** The outline of a mown strip along a line, with rounded ends. */
function strip({ line, half }) {
  const left = [], right = [];
  line.forEach((p, i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = (b.y - a.y) / len, ny = -(b.x - a.x) / len;
    left.push([p.x - nx * half, p.y - ny * half]);
    right.push([p.x + nx * half, p.y + ny * half]);
  });
  const cap = (p, q) => { // half circle from p to q, bulging away from the strip
    const cx = (p[0] + q[0]) / 2, cy = (p[1] + q[1]) / 2, start = Math.atan2(p[1] - cy, p[0] - cx);
    return Array.from({ length: 9 }, (_, i) => { const t = start - ((i + 1) / 10) * Math.PI; return [cx + half * Math.cos(t), cy + half * Math.sin(t)]; });
  };
  right.reverse();
  return [...left, ...cap(left.at(-1), right[0]), ...right, ...cap(right.at(-1), left[0])];
}

function inside(e, x, y) {
  const c = Math.cos(e.turn), s = Math.sin(e.turn), dx = x - e.x, dy = y - e.y;
  return ((dx * c + dy * s) / e.rx) ** 2 + ((-dx * s + dy * c) / e.ry) ** 2 <= 0.94;
}
