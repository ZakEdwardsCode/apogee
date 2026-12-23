/** Small numeric helpers shared by the engine. */
import type { Quat, Vec3 } from '../core/types';

export const G0 = 9.80665;
export const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
export const smooth = (e0: number, e1: number, x: number): number => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
/** a finite number, whatever the caller passed */
export const fin = (x: number, d = 0): number => (Number.isFinite(x) ? x : d);
export const pos = (x: number, min = 1e-6): number => (Number.isFinite(x) && x > min ? x : min);

/** mulberry32: tiny seeded generator, same sequence on every machine */
export class Rng {
  private s: number;
  constructor(seed: number) { this.s = (Math.imul((Number.isFinite(seed) ? Math.floor(seed) : 1) | 0, 0x9e3779b1) ^ 0x5bd1e995) >>> 0; }
  next(): number {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  gauss(): number { return Math.sqrt(-2 * Math.log(1 - this.next())) * Math.cos(6.283185307179586 * this.next()); }
}

/** axis of a tilted rail; azimuth is clockwise from north (-Z) */
export const railDirection = (tilt: number, azimuth: number): Vec3 =>
  [Math.sin(tilt) * Math.sin(azimuth), Math.cos(tilt), -Math.sin(tilt) * Math.cos(azimuth)];

export function qMulInto(o: Quat, a: Quat, b: Quat): void {
  const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
  o[0] = aw * bx + ax * bw + ay * bz - az * by;
  o[1] = aw * by - ax * bz + ay * bw + az * bx;
  o[2] = aw * bz + ax * by - ay * bx + az * bw;
  o[3] = aw * bw - ax * bx - ay * by - az * bz;
}
export function qNorm(q: Quat): void {
  const l = Math.hypot(q[0], q[1], q[2], q[3]);
  if (!(l > 1e-9)) { q[0] = q[1] = q[2] = 0; q[3] = 1; return; }
  q[0] /= l; q[1] /= l; q[2] /= l; q[3] /= l;
}
/** shortest rotation taking unit a to unit b */
export function qFromTo(o: Quat, ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
  const d = ax * bx + ay * by + az * bz;
  if (d < -0.999999) {                       // opposite: any perpendicular axis will do
    if (Math.abs(ax) < 0.9) { o[0] = 0; o[1] = az; o[2] = -ay; } else { o[0] = -az; o[1] = 0; o[2] = ax; }
    o[3] = 0;
  } else { o[0] = ay * bz - az * by; o[1] = az * bx - ax * bz; o[2] = ax * by - ay * bx; o[3] = 1 + d; }
  qNorm(o);
}
/** rotates (x,y,z) by q */
export function qRot(o: Vec3, q: Quat, x: number, y: number, z: number): void {
  const tx = 2 * (q[1] * z - q[2] * y), ty = 2 * (q[2] * x - q[0] * z), tz = 2 * (q[0] * y - q[1] * x);
  o[0] = x + q[3] * tx + q[1] * tz - q[2] * ty;
  o[1] = y + q[3] * ty + q[2] * tx - q[0] * tz;
  o[2] = z + q[3] * tz + q[0] * ty - q[1] * tx;
}
