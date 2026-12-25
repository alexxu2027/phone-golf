// Draws the hole on a canvas with a simple 3D camera. Units are metres; x right, y downrange, z up.
// The ground is flat for the physics. ground() raises and tilts the greens for the eye only.
import { random, between, surfaceOf } from './game.js';
import { themeFor, mix } from './themes.js';

const FLAG = '#ee4b2b', LINE = '#ffd23f', BALL = '#ffffff', INK = '18,38,31';
const NEAR = 0.6;
const RAISE = 0.9, APRON = 8; // metres a green stands above its surroundings, and how far the bank runs out

export class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.hole = null;
    this.sprites = new Map();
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
    const theme = themeFor(hole);
    if (theme !== this.theme) this.sprites.clear();
    this.theme = theme;
    const r = random(hole.seed ^ 0x5f3759df), D = hole.distance;
    this.trees = hole.trees ?? Array.from({ length: 46 }, (_, i) => {
      const back = i > 27;
      return {
        x: back ? (r() - 0.5) * 120 : (i % 2 ? 1 : -1) * (22 + D * 0.05 + r() * 34), y: back ? D + 30 + r() * 45 : 18 + r() * (D + 30),
        size: 7 + r() * 8, tone: Math.floor(r() * 3), round: r() < 0.45,
      };
    });
    // Uneven light on the rough, and tufts of longer grass.
    this.patches = Array.from({ length: 34 }, (_, i) => ({ x: between(r, -90, 90), y: between(r, 0, D + 70), rx: between(r, 6, 20), ry: between(r, 3, 8), turn: between(r, -0.4, 0.4), dark: i % 2 === 0 }));
    const at = surfaceOf(hole);
    this.tufts = Array.from({ length: 260 }, () => ({ x: between(r, -34, 34), y: 2 + r() * r() * 95, size: between(r, 0.12, 0.32) })).filter((t) => at(t.x, t.y) === 'rough' && !(Math.abs(t.x) < 4 && t.y < 5));
    this.clouds = Array.from({ length: 5 }, () => ({ x: r(), y: between(r, 0.12, 0.72), wide: between(r, 70, 190) }));
  }

  /** Height of the land, as drawn. */
  ground(x, y) {
    const { green, slope } = this.hole;
    const c = Math.cos(green.turn), s = Math.sin(green.turn), dx = x - green.x, dy = y - green.y;
    const out = Math.hypot((dx * c + dy * s) / green.rx, (-dx * s + dy * c) / green.ry);
    const past = Math.max(0, (out - 1) * Math.min(green.rx, green.ry)) / APRON;
    if (past >= 1) return 0;
    const k = 1 - past * past * (3 - 2 * past);
    return k * (RAISE + (slope ? slope.x * dx + slope.y * dy : 0));
  }

  // ---------- cameras ----------

  /** Behind the tee, turned toward the aim line and zoomed so the green reads clearly. */
  teeCamera(aim = 0) {
    const D = this.hole.distance;
    const back = 11, height = 3.2 + D * 0.085;
    const s = Math.sin(aim), c = Math.cos(aim);
    const f = Math.max(this.w * 0.95, Math.min(this.h * 1.5, (this.w * D) / 72));
    return { x: -s * back, y: -c * back, z: height + this.ground(0, 0), tx: s * D, ty: c * D, tz: 0, f, horizon: 0.4 };
  }

  /** Just short of the green, watching the ball come in. */
  greenCamera(ball) {
    const pin = { x: 0, y: this.hole.distance }; // the target: the pin, or a landing spot
    const x = pin.x * 0.6 + ball.x * 0.4;
    const far = Math.hypot(ball.x - pin.x, ball.y - pin.y);
    const spread = Math.min(1, far / 60);
    return {
      x: x * 0.7, y: Math.min(pin.y, ball.y + 14) - 24 - spread * 22, z: 7.5 + spread * 14,
      tx: x, ty: pin.y * 0.6 + Math.max(ball.y, pin.y - 40) * 0.4, tz: 0.5, f: Math.max(this.w * 1.15, this.h * 0.6), horizon: 0.45,
    };
  }

  /** Low behind the ball on the green. */
  puttCamera(aim = 0) {
    const D = Math.max(2.5, this.hole.distance), up = this.ground(0, 0);
    const back = 2.2 + D * 0.4, s = Math.sin(aim), c = Math.cos(aim);
    return { x: -s * back, y: -c * back, z: up + 1.3 + D * 0.3, tx: s * D * 0.7, ty: c * D * 0.7, tz: up, f: this.w * (1.15 + 2.2 / D), horizon: 0.42 };
  }

  /** Low and close to the cup, looking the way the ball is rolling. */
  cupCamera(ball) {
    const { pin } = this.hole, up = this.ground(pin.x, pin.y);
    const dx = pin.x - ball.x, dy = pin.y - ball.y, far = Math.hypot(dx, dy) || 1;
    const back = Math.max(2.6, far + 1);
    return { x: pin.x - (dx / far) * back, y: pin.y - (dy / far) * back, z: up + 1.35, tx: pin.x, ty: pin.y, tz: up, f: this.w * 2.3, horizon: 0.5 };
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

  /** Screen position of a point this far above the ground, or null when it is behind the camera. */
  project(x, y, above = 0) {
    const p = this.toCamera(x, y, above + this.ground(x, y));
    return p[2] < NEAR ? null : this.toScreen(p);
  }

  // ---------- shapes on the ground ----------

  /** Starts a path around ground points [x, y]. False when none of it is in front of the camera. */
  trace(points) {
    const cam = points.map(([x, y]) => this.toCamera(x, y, this.ground(x, y)));
    const out = [];
    for (let i = 0; i < cam.length; i++) {
      const a = cam[i], b = cam[(i + 1) % cam.length];
      if (a[2] >= NEAR) out.push(a);
      if (a[2] >= NEAR !== b[2] >= NEAR) {
        const k = (NEAR - a[2]) / (b[2] - a[2]);
        out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, NEAR]);
      }
    }
    if (out.length < 3) return false;
    const { ctx } = this;
    ctx.beginPath();
    out.forEach((p, i) => { const s = this.toScreen(p); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); });
    ctx.closePath();
    return true;
  }

  fill(points, color) {
    if (!this.trace(points)) return;
    this.ctx.fillStyle = color;
    this.ctx.fill();
  }

  /** Draws inside a shape only. */
  within(points, draw) {
    this.ctx.save();
    if (this.trace(points)) { this.ctx.clip(); draw(); }
    this.ctx.restore();
  }

  // ---------- the picture ----------

  draw({ camera, ball = null, trail = null, aim = null, marks = [], putting = false, drop = null }) {
    const { hole } = this;
    this.useCamera(camera);
    this.time = performance.now() / 1000;
    const far = this.project(this.cam.x + this.fwd[0] * 4000, this.cam.y + this.fwd[1] * 4000);
    this.horizon = far ? far.y : this.h * 0.3;
    this.drawSky(this.horizon);
    for (const p of this.patches) this.fill(oval(p), p.dark ? 'rgba(20,50,30,.045)' : 'rgba(255,250,200,.05)');
    this.drawTreeShadows();
    if (hole.fairway) this.drawFairway(hole.fairway);
    this.drawTee(hole.tee ?? { x: 0, y: 0 });
    this.drawGreen(hole.green);
    if (hole.water) this.drawWater(hole.water);
    for (const b of hole.bunkers) this.drawBunker(b);
    this.drawTufts();

    if (putting && hole.slope) this.drawSlope();
    if (aim) this.drawAim(aim);
    for (const m of marks) this.drawMark(m);

    // Leave out trees that would stand between the camera and the ball.
    const depth = (p) => this.toCamera(p.x, p.y, 0)[2];
    const items = [{ d: depth(hole.pin), draw: () => this.drawFlag(drop) }];
    for (const t of this.trees) {
      const [r, , d] = this.toCamera(t.x, t.y, 0);
      if (d > NEAR && !(d < 26 && Math.abs(r) < 10)) items.push({ d, draw: () => this.drawTree(t, d) });
    }
    items.sort((a, b) => b.d - a.d);
    for (const item of items) item.draw();
    if (trail?.length > 1) this.drawTrail(trail);
    if (ball) this.drawBall(ball);
  }

  drawSky(horizon) {
    const { ctx, w, h, theme } = this;
    const sky = ctx.createLinearGradient(0, 0, 0, Math.max(1, horizon));
    sky.addColorStop(0, theme.sky[0]);
    sky.addColorStop(1, theme.sky[1]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    const turn = Math.atan2(this.fwd[0], this.fwd[1]) * this.cam.f;
    // The sun is low on the left, so every shadow falls to the right.
    const glow = ctx.createRadialGradient(w * 0.12, horizon - 30, 0, w * 0.12, horizon - 30, w * 0.75);
    glow.addColorStop(0, theme.glow);
    glow.addColorStop(1, `${theme.glow}00`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, Math.max(0, horizon));
    ctx.fillStyle = theme.cloud;
    ctx.globalAlpha = 0.5;
    for (const c of this.clouds) {
      const span = w + 420, x = ((((c.x * span - turn * 0.5 + this.time * 2.2) % span) + span) % span) - 210, y = horizon * c.y;
      ctx.beginPath();
      ctx.roundRect(x - c.wide / 2, y, c.wide, 9, 4.5);
      ctx.roundRect(x - c.wide * 0.28, y - 7, c.wide * 0.5, 12, 6);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    this.drawHills(horizon, turn * 0.6, theme.hills[0], 24, 70);
    const ground = ctx.createLinearGradient(0, horizon, 0, h);
    ground.addColorStop(0, mix(theme.ground[0], theme.sky[1], 0.25));
    ground.addColorStop(0.12, theme.ground[0]);
    ground.addColorStop(0.6, theme.ground[1]);
    ctx.fillStyle = ground;
    ctx.fillRect(0, horizon, w, h - horizon + 1);
    this.drawHills(horizon, turn, theme.hills[1], 11, 27);
  }

  drawHills(horizon, turn, color, high, long) {
    const { ctx, w } = this;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, horizon + 1);
    for (let x = 0; x <= w + 6; x += 6) {
      const q = (x + turn) / long;
      ctx.lineTo(x, horizon - high * (1 + 0.42 * Math.sin(q) + 0.3 * Math.sin(q * 2.3 + 1) + 0.12 * Math.sin(q * 5.1)));
    }
    ctx.lineTo(w, horizon + 1);
    ctx.fill();
  }

  drawFairway({ line, half }) {
    const { theme } = this;
    this.fill(strip({ line, half: half + 3 }), mix(theme.fairway[0], theme.ground[1], 0.5)); // first cut
    this.fill(strip({ line, half }), theme.fairway[0]);
    const { left, right } = edges({ line, half });
    for (let i = 0; i + 1 < line.length; i += 4) { // mown in bands
      const j = Math.min(line.length - 1, i + 2);
      this.fill([...left.slice(i, j + 1), ...right.slice(i, j + 1).reverse()], theme.fairway[1]);
    }
  }

  drawTee({ x, y }) {
    const box = (grow, dy) => [[x - 2.4 - grow, y - 3 - dy], [x + 2.4 + grow, y - 3 - dy], [x + 2.4 + grow, y + 3 + grow], [x - 2.4 - grow, y + 3 + grow]];
    this.fill(box(0.5, 0.5), mix(this.theme.ground[1], '#12261f', 0.18));
    this.fill(box(0, 0), this.theme.fairway[1]);
    for (const side of [-1.9, 1.9]) {
      const p = this.project(x + side, y + 0.3, 0.1);
      if (p) { this.ctx.fillStyle = FLAG; this.ctx.beginPath(); this.ctx.arc(p.x, p.y, Math.max(1.5, Math.min(6, p.k * 0.1)), 0, 7); this.ctx.fill(); }
    }
  }

  /** The bank up to the green, lit from the left, then the green itself. */
  drawGreen(green) {
    const { theme } = this, steps = 40;
    const outer = oval(green, APRON, steps), inner = oval(green, 2.5, steps);
    const order = outer.map((p, i) => ({ i, d: this.toCamera(p[0], p[1], 0)[2] })).sort((a, b) => b.d - a.d);
    for (const { i } of order) {
      const j = (i + 1) % steps;
      const out = [outer[i][0] - green.x, outer[i][1] - green.y], len = Math.hypot(...out);
      const lit = -(out[0] * this.rgt[0] + out[1] * this.rgt[1]) / len; // 1 facing the sun, -1 away from it
      const color = mix(mix(theme.ground[1], theme.fairway[0], 0.45), lit > 0 ? '#fff3c4' : '#12261f', Math.abs(lit) * (lit > 0 ? 0.16 : 0.24));
      this.fill([outer[i], outer[j], inner[j], inner[i]], color);
    }
    this.fill(inner, mix(theme.fairway[0], theme.green[0], 0.25));
    const edge = oval(green);
    this.fill(edge, theme.green[0]);
    this.within(edge, () => { // mown in stripes
      const c = Math.cos(green.turn + 0.5), s = Math.sin(green.turn + 0.5), size = Math.max(green.rx, green.ry) + 1;
      const at = (u, v) => [green.x + u * c - v * s, green.y + u * s + v * c];
      for (let u = -size; u < size; u += 3) this.fill([at(u, -size), at(u + 1.5, -size), at(u + 1.5, size), at(u, size)], theme.green[1]);
    });
  }

  drawWater(water) {
    const { ctx, theme } = this;
    this.fill(oval(water, 1.3), mix(theme.ground[1], '#12261f', 0.3));
    const edge = oval(water);
    this.within(edge, () => {
      const ys = edge.map(([x, y]) => this.project(x, y)?.y).filter((y) => y !== undefined);
      const top = Math.min(...ys), low = Math.max(...ys);
      // Water mirrors the sky far off and shows its own colour close by.
      const shine = ctx.createLinearGradient(0, this.horizon + this.h * 0.06, 0, this.horizon + this.h * 0.34);
      shine.addColorStop(0, theme.water[1]);
      shine.addColorStop(0.35, mix(theme.water[1], theme.water[0], 0.6));
      shine.addColorStop(1, theme.water[0]);
      ctx.fillStyle = shine;
      ctx.fillRect(0, top - 2, this.w, low - top + 4);
      ctx.strokeStyle = '#ffffff';
      for (let i = 0; i < 46; i++) { // ripples that slide with the wind and fade in and out
        const u = ((i * 0.7549) % 1) * 2 - 1, v = ((i * 0.5698) % 1) * 2 - 1;
        const x = water.x + u * water.rx + Math.sin(this.time * 0.5 + i) * 0.7, y = water.y + v * water.ry;
        const a = this.project(x - 0.9, y), b = this.project(x + 0.9, y);
        if (!a || !b) continue;
        ctx.globalAlpha = 0.32 * Math.max(0, Math.sin(this.time * 0.9 + i * 2.4));
        ctx.lineWidth = Math.max(0.8, Math.min(2.5, a.k * 0.05));
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    });
  }

  /** A hollow: the wall nearest the sun is in shadow, and the sand below it is lit. */
  drawBunker(b) {
    const { theme } = this, edge = oval(b);
    this.fill(oval(b, 0.7), mix(theme.fairway[0], '#12261f', 0.12));
    this.fill(edge, theme.sand[0]);
    this.within(edge, () => {
      const away = 0.55; // the wall hides the far left of the floor
      const move = (e) => ({ ...e, x: e.x + this.rgt[0] * 0.5 - this.fwd[0] * away, y: e.y + this.rgt[1] * 0.5 - this.fwd[1] * away });
      this.fill(oval(move(b), -0.1), theme.sand[1]);
    });
  }

  drawTufts() {
    const { ctx, theme } = this;
    ctx.strokeStyle = mix(theme.ground[1], '#12261f', 0.28);
    ctx.lineWidth = 1.2;
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    for (const t of this.tufts) {
      const p = this.project(t.x, t.y);
      if (!p || p.k < 5 || p.x < -9 || p.x > this.w + 9) continue;
      const s = Math.min(11, t.size * p.k), lean = Math.sin(this.time * 1.3 + t.x) * s * 0.12;
      for (const k of [-0.5, 0, 0.5]) { ctx.moveTo(p.x + k * s * 0.4, p.y); ctx.lineTo(p.x + k * s + lean, p.y - s * (k ? 0.75 : 1)); }
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  drawTreeShadows() {
    const { ctx } = this;
    ctx.fillStyle = `rgba(${INK},.2)`;
    ctx.beginPath();
    for (const t of this.trees) {
      const p = this.project(t.x, t.y);
      if (!p || p.k > 60) continue;
      const s = t.size * p.k, x = p.x + s * 0.3;
      if (x < -s || x > this.w + s) continue;
      ctx.moveTo(x + s * 0.42, p.y);
      ctx.ellipse(x, p.y, s * 0.42, s * 0.055, 0, 0, 7);
    }
    ctx.fill();
  }

  drawTree(t, depth) {
    const p = this.project(t.x, t.y);
    if (!p || p.k > 60) return;
    const s = t.size * p.k;
    if (p.x < -s || p.x > this.w + s) return;
    const kind = this.theme.trees[t.round ? 1 : 0], haze = Math.min(3, Math.floor(depth / 130));
    const tall = kind === 'bush' ? s * 0.4 : s;
    this.ctx.drawImage(this.sprite(kind, t.tone, haze), p.x - tall / 2, p.y - tall * 0.97, tall, tall);
  }

  /** A tree painted once and reused at every size. haze 0 to 3 fades it toward the sky. */
  sprite(kind, tone, haze) {
    const key = `${kind}${tone}${haze}`;
    if (!this.sprites.has(key)) this.sprites.set(key, paintTree(kind, this.theme.leaves[tone], (c) => mix(c, this.theme.hills[0], haze * 0.12)));
    return this.sprites.get(key);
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
    if (Math.hypot(this.cam.x - pin.x, this.cam.y - pin.y) < 9) return;
    ctx.strokeStyle = `rgba(${INK},.28)`;
    ctx.lineWidth = Math.max(1, tall * 0.025);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x + tall * 0.75, a.y + tall * 0.05); ctx.stroke();
    ctx.strokeStyle = '#fffdf3';
    ctx.lineWidth = Math.max(1.5, tall * 0.03);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x, top); ctx.stroke();
    const dir = wind.x < 0 ? -1 : 1, blow = Math.min(1, wind.mph / 12);
    const wide = tall * 0.42, sag = tall * 0.12 * (1 - blow), wave = Math.sin(this.time * (2 + blow * 5)) * tall * 0.03;
    ctx.fillStyle = FLAG;
    ctx.beginPath();
    ctx.moveTo(a.x, top);
    ctx.quadraticCurveTo(a.x + dir * wide * 0.5, top + tall * 0.05 + wave, a.x + dir * wide, top + tall * 0.14 + sag - wave);
    ctx.quadraticCurveTo(a.x + dir * wide * 0.5, top + tall * 0.23 + wave, a.x, top + tall * 0.28);
    ctx.fill();
  }

  drawDrop(at, cup, flat, k) {
    const { ctx } = this, r = this.ballSize(at.k);
    ctx.save();
    ctx.beginPath(); // everything above the front lip of the cup
    ctx.rect(at.x - cup, at.y - 200, cup * 2, 200);
    ctx.ellipse(at.x, at.y, cup, cup * flat, 0, 0, Math.PI);
    ctx.clip();
    ctx.fillStyle = k < 0.6 ? BALL : '#c9d2c4';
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
    const drift = (this.time * steep * 45) % gap;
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
        if (!p || !q) continue;
        const short = Math.min(1, 34 / (Math.hypot(q.x - p.x, q.y - p.y) || 1)); // close dashes would look like scratches
        ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + (q.x - p.x) * short, p.y + (q.y - p.y) * short);
      }
    }
    ctx.stroke();
  }

  drawAim({ angle, reach }) {
    const { ctx } = this;
    ctx.fillStyle = LINE;
    const short = reach < 30;
    ctx.globalAlpha = 0.9;
    for (let d = short ? 0.4 : 8; d < reach; d += short ? Math.max(0.25, reach / 18) : Math.max(4, d * 0.07)) {
      const p = this.project(Math.sin(angle) * d, Math.cos(angle) * d);
      if (p) { ctx.beginPath(); ctx.arc(p.x, p.y, 1.8, 0, 7); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
    const end = this.project(Math.sin(angle) * reach, Math.cos(angle) * reach);
    if (!end) return;
    const r = short ? 7 : Math.max(7, end.k * 2.5);
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(end.x, end.y, r, r * 0.42, 0, 0, 7); ctx.stroke();
  }

  drawMark({ x, y, color }) {
    const p = this.project(x, y);
    if (!p) return;
    const { ctx } = this;
    ctx.fillStyle = color;
    ctx.strokeStyle = `rgba(${INK},.7)`;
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
    ctx.fillStyle = `rgba(${INK},.38)`;
    ctx.beginPath(); ctx.ellipse(s.x + r * 0.35, s.y, r * 1.1, r * 0.42, 0, 0, 7); ctx.fill();
    ctx.fillStyle = BALL;
    ctx.beginPath(); ctx.arc(p.x, p.y - r * 0.6, r, 0, 7); ctx.fill();
    if (r > 5) { // shaded side
      ctx.fillStyle = 'rgba(70,95,85,.22)';
      ctx.beginPath(); ctx.arc(p.x, p.y - r * 0.6, r, -0.9, 2.2); ctx.fill();
    }
  }
}

function paintTree(kind, leaf, tint) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 160;
  const ctx = canvas.getContext('2d');
  ctx.scale(160, 160);
  const dark = tint(mix(leaf, '#12261f', 0.32)), mid = tint(leaf), light = tint(mix(leaf, '#ffeeb0', 0.28));
  const blob = (color, list) => { ctx.fillStyle = color; for (const [x, y, r, ry = r] of list) { ctx.beginPath(); ctx.ellipse(x, y, r, ry, 0, 0, 7); ctx.fill(); } };
  const trunk = (color, wide, top) => { ctx.fillStyle = tint(color); ctx.fillRect(0.5 - wide / 2, top, wide, 0.97 - top); };
  if (kind === 'pine') {
    trunk('#5a4636', 0.05, 0.75);
    for (const [top, low, half] of [[0.42, 0.88, 0.25], [0.2, 0.64, 0.2], [0.02, 0.4, 0.14]]) {
      const side = (color, x) => { ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0.5, top); ctx.lineTo(x, low); ctx.quadraticCurveTo(0.5, low + 0.05, 0.5, low + 0.02); ctx.fill(); };
      side(mid, 0.5 - half); side(dark, 0.5 + half);
      ctx.fillStyle = light; ctx.beginPath(); ctx.moveTo(0.5, top); ctx.lineTo(0.5 - half, low); ctx.lineTo(0.5 - half * 0.45, low - 0.02); ctx.fill();
    }
  } else if (kind === 'poplar') {
    trunk('#d8d2c0', 0.035, 0.55);
    blob(dark, [[0.53, 0.46, 0.14, 0.4]]); blob(mid, [[0.48, 0.45, 0.13, 0.39]]); blob(light, [[0.44, 0.38, 0.06, 0.25]]);
  } else if (kind === 'bush') {
    blob(dark, [[0.3, 0.8, 0.2, 0.17], [0.66, 0.78, 0.26, 0.2]]); blob(mid, [[0.46, 0.72, 0.24, 0.22], [0.25, 0.83, 0.17, 0.13]]); blob(light, [[0.4, 0.64, 0.12, 0.08], [0.6, 0.68, 0.08, 0.05]]);
  } else {
    trunk('#5a4636', 0.06, 0.6);
    blob(dark, [[0.64, 0.5, 0.2], [0.5, 0.6, 0.24, 0.17], [0.52, 0.3, 0.2]]);
    blob(mid, [[0.36, 0.5, 0.2], [0.47, 0.32, 0.21], [0.54, 0.5, 0.2]]);
    blob(light, [[0.3, 0.45, 0.12, 0.13], [0.41, 0.26, 0.13, 0.12]]);
  }
  return canvas;
}

/** Points around an ellipse, grown by this many metres. */
function oval(e, grow = 0, steps = 44) {
  const c = Math.cos(e.turn), s = Math.sin(e.turn);
  return Array.from({ length: steps }, (_, i) => {
    const a = (i / steps) * Math.PI * 2, u = Math.cos(a) * (e.rx + grow), v = Math.sin(a) * (e.ry + grow);
    return [e.x + u * c - v * s, e.y + u * s + v * c];
  });
}

function edges({ line, half }) {
  const left = [], right = [];
  line.forEach((p, i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = (b.y - a.y) / len, ny = -(b.x - a.x) / len;
    left.push([p.x - nx * half, p.y - ny * half]);
    right.push([p.x + nx * half, p.y + ny * half]);
  });
  return { left, right };
}

/** The outline of a mown strip along a line, with rounded ends. */
export function strip({ line, half }) {
  const { left, right } = edges({ line, half });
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
