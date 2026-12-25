// Minimal 3D vector and quaternion math. Vectors are [x, y, z]; quaternions are [w, x, y, z].
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const length = (a) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a) => scale(a, 1 / (length(a) || 1));
export const lerp = (a, b, k) => add(scale(a, 1 - k), scale(b, k));

export const multiply = (a, b) => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];
export const conjugate = (q) => [q[0], -q[1], -q[2], -q[3]];
export const fromAxis = (axis, angle) => {
  const s = Math.sin(angle / 2);
  return [Math.cos(angle / 2), axis[0] * s, axis[1] * s, axis[2] * s];
};
export const rotate = (q, v) => {
  const u = [q[1], q[2], q[3]], t = scale(cross(u, v), 2);
  return add(add(v, scale(t, q[0])), cross(u, t));
};

/** The steady rotation rate (rad/s, in the body's own axes) that turns a into b in dt seconds. */
export function rateBetween(a, b, dt) {
  let d = multiply(conjugate(a), b);
  if (d[0] < 0) d = scale4(d, -1);
  const s = Math.hypot(d[1], d[2], d[3]);
  if (s < 1e-9 || dt <= 0) return [0, 0, 0];
  return scale([d[1], d[2], d[3]], (2 * Math.atan2(s, d[0])) / (s * dt));
}
const scale4 = (q, k) => q.map((v) => v * k);

/** Turns q by body-axis rotation rate w (rad/s) for dt seconds. */
export function advance(q, w, dt) {
  const angle = length(w) * dt;
  return angle < 1e-12 ? q : multiply(q, fromAxis(unit(w), angle));
}
