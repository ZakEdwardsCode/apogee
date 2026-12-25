/**
 * Critically damped springs worked out exactly, so 12 ms frames and 45 ms frames land in the same place.
 * Nothing here takes small steps: each update is the true answer after `dt` seconds.
 */
export class Spring {
  v = 0;
  constructor(public x = 0) {}
  set(x: number, v = 0): void { this.x = x; this.v = v; }
  /** towards a target that stays put during the frame. `w` is quickness: it is nearly there after 4 / w seconds. Returns how far x would carry something moving at x, i.e. its integral over the frame */
  to(target: number, w: number, dt: number): number {
    const a = this.x - target, b = this.v + w * a, e = Math.exp(-w * dt); this.x = target + (a + b * dt) * e; this.v = (b - w * (a + b * dt)) * e;
    return target * dt + a / w + b / (w * w) - e * (a / w + (b * dt) / w + b / (w * w));
  }
}
/** Follows something that moves. It knows where the target was last frame, so the distance it trails behind depends only on speed, never on the frame rate. */
export class Chaser extends Spring {
  private last = 0;
  reset(x: number): void { this.set(x); this.last = x; }
  follow(target: number, w: number, dt: number): number {
    if (dt < 1e-6) return this.x; const u = (target - this.last) / dt, lag = (2 * u) / w, a = this.x - this.last + lag, b = this.v - u + w * a, e = Math.exp(-w * dt); this.last = target;
    this.x = target - lag + (a + b * dt) * e; this.v = u + (b - w * (a + b * dt)) * e; return this.x;
  }
}
export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
