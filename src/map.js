// The small overhead map: the hole from above, turned the way the player is facing.
import { themeFor } from './themes.js';
import { strip } from './render.js';

const WIDE = 84, TALL = 132;

export function makeMap() {
  const canvas = document.createElement('canvas');
  canvas.className = 'map';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Map of the hole from above, with your aim');
  canvas.width = WIDE * 2; canvas.height = TALL * 2;
  return canvas;
}

export function drawMap(canvas, hole, { angle, reach }) {
  const ctx = canvas.getContext('2d'), theme = themeFor(hole);
  const aim = { x: Math.sin(angle) * reach, y: Math.cos(angle) * reach };
  const see = [{ x: 0, y: 0 }, hole.pin, { x: 0, y: Math.min(reach, hole.distance * 1.3) }];
  const xs = see.map((p) => p.x), ys = see.map((p) => p.y);
  const lo = { x: Math.min(...xs), y: Math.min(...ys) }, hi = { x: Math.max(...xs), y: Math.max(...ys) };
  const scale = Math.min((TALL - 26) / Math.max(40, hi.y - lo.y), (WIDE - 26) / Math.max(24, hi.x - lo.x));
  const at = (p) => [WIDE / 2 + (p.x - (lo.x + hi.x) / 2) * scale, TALL / 2 - (p.y - (lo.y + hi.y) / 2) * scale];
  const oval = (e, color, least = 0) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.ellipse(...at(e), Math.max(least, e.rx * scale), Math.max(least, e.ry * scale), -e.turn, 0, 7); ctx.fill();
  };
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.fillStyle = theme.ground[1];
  ctx.fillRect(0, 0, WIDE, TALL);
  if (hole.trees) {
    ctx.fillStyle = theme.leaves[0];
    ctx.beginPath();
    for (const t of hole.trees) { const [x, y] = at(t); ctx.moveTo(x + 1.8, y); ctx.arc(x, y, 1.8, 0, 7); }
    ctx.fill();
  }
  if (hole.fairway) {
    ctx.fillStyle = theme.fairway[1];
    ctx.beginPath();
    strip(hole.fairway).forEach(([x, y], i) => { const p = at({ x, y }); i ? ctx.lineTo(...p) : ctx.moveTo(...p); });
    ctx.fill();
  }
  if (hole.water) oval(hole.water, theme.water[0]);
  oval(hole.green, theme.green[1], 4);
  for (const b of hole.bunkers) oval(b, theme.sand[1], 1.5);
  ctx.strokeStyle = '#ffd23f';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([3, 2.5]);
  ctx.beginPath(); ctx.moveTo(...at({ x: 0, y: 0 })); ctx.lineTo(...at(aim)); ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath(); ctx.arc(...at(aim), 3.4, 0, 7); ctx.stroke();
  const [px, py] = at(hole.pin);
  ctx.fillStyle = '#ee4b2b';
  ctx.beginPath(); ctx.moveTo(px, py - 9); ctx.lineTo(px + 6.5, py - 6.5); ctx.lineTo(px, py - 4); ctx.fill();
  ctx.strokeStyle = '#fffdf3'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, py - 9.5); ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(...at({ x: 0, y: 0 }), 2.6, 0, 7); ctx.fill();
}
