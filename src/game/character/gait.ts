/**
 * Where the feet go. A foot that is down stays exactly where it was put until it is picked up, whatever the speed, the turn or the frame rate,
 * and the step gets longer and quicker as you speed up. The clips only move the top half of the body.
 */
import { MathUtils } from 'three';
import { wrap } from '../camera/spring';

const { clamp, lerp, smoothstep } = MathUtils;
/** ankle above the ground, ankle to toe, half the stance width standing and running, how far behind the middle the ankles rest */
const ANKLE = 0.009, TOE = 0.13, WIDE = 0.234, NARROW = 0.165, BACK = -0.045, REACH = 0.42;
export interface Foot { x: number; y: number; z: number; yaw: number; /** toe down, radians */ pitch: number; down: boolean; /** ground under it */ g: number; fx: number; fz: number; fl: number; fp: number; fyaw: number; /** standing still: how far through a small step, or -1 */ step: number }
const foot = (): Foot => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, down: true, g: 0, fx: 0, fz: 0, fl: 0, fp: 0, fyaw: 0, step: -1 });
const ease = (u: number): number => u * u * (3 - 2 * u);

export class Gait {
  readonly feet: [Foot, Foot] = [foot(), foot()]; phase = 0; moving = false;
  /** share of a stride each foot is down, how much of a run it is, rise and fall of the hips, how far they are bent */
  duty = 0.6; run = 0; bob = 0; crouch = 0; onStep: ((side: 0 | 1) => void) | null = null;

  /** both feet under the body, for arriving somewhere or while in the air */
  home(x: number, z: number, heading: number, ground: (x: number, z: number) => number): void { for (const k of [0, 1] as const) { const f = this.feet[k], h = this.rest(k, x, z, heading, WIDE); f.x = h.x; f.z = h.z; f.g = ground(f.x, f.z); f.y = f.g + ANKLE; f.yaw = heading; f.pitch = 0; f.down = true; f.step = -1; } this.moving = false; }
  private h = { x: 0, z: 0 };
  private rest(k: 0 | 1, x: number, z: number, a: number, wide: number, ahead = 0): { x: number; z: number } { const s = Math.sin(a), c = Math.cos(a), w = k ? -wide : wide, b = BACK + ahead; this.h.x = x + c * w + s * b; this.h.z = z - s * w + c * b; return this.h; }
  private lift(f: Foot): void { f.down = false; f.fx = f.x; f.fz = f.z; f.fl = f.y - f.g - ANKLE; f.fp = f.pitch; f.fyaw = f.yaw; }

  update(dt: number, x: number, z: number, heading: number, vx: number, vz: number, ground: (x: number, z: number) => number): void {
    const v = Math.hypot(vx, vz); if (!this.moving && v > 0.16) this.set(true); else if (this.moving && v < 0.09) this.set(false);
    const r = this.run = smoothstep(v, 1.5, 4.2); this.crouch = this.moving ? 0.03 + 0.045 * r : 0; this.bob = 0; if (!this.moving) { this.stand(dt, x, z, heading, ground); return; }
    const D = this.duty = 0.18 + 0.45 * Math.exp(-(Math.max(v, 0.3) - 0.5) / 2), S = 0.2 + 0.42 * (1 - Math.exp(-v / 1.2)), T = S / (Math.max(v, 0.12) * D); this.phase = (this.phase + dt / T) % 1;
    this.bob = lerp(0.012, -0.028, r) * Math.cos(4 * Math.PI * (this.phase - D / 2)); const dx = vx / Math.max(v, 1e-4), dz = vz / Math.max(v, 1e-4), wide = lerp(0.2, NARROW, r), front = S * lerp(0.5, 0.44, r);
    for (const k of [0, 1] as const) {
      const f = this.feet[k], q = (this.phase + k * 0.5) % 1;
      if (q < D) {
        const u = q / D; if (!f.down) { const late = q * T, h = this.rest(k, x - vx * late, z - vz * late, heading, wide); f.x = h.x + dx * front; f.z = h.z + dz * front; f.g = ground(f.x, f.z); f.yaw = heading; f.down = true; this.onStep?.(k); }
        // only if a hard turn leaves it out of reach does it give way
        const h = this.rest(k, x, z, heading, wide), ex = f.x - h.x, ez = f.z - h.z, e = Math.hypot(ex, ez); if (e > REACH) { f.x = h.x + (ex / e) * REACH; f.z = h.z + (ez / e) * REACH; f.g = ground(f.x, f.z); }
        const off = clamp((u - 0.6) / 0.4, 0, 1), on = clamp(1 - u / 0.18, 0, 1); f.pitch = lerp(0.55, 0.95, r) * off * off - 0.22 * on; f.y = f.g + ANKLE + TOE * Math.sin(Math.max(0, f.pitch));
      } else {
        if (f.down) this.lift(f); const u = (q - D) / (1 - D), left = (1 - u) * (1 - D) * T, h = this.rest(k, x + vx * left, z + vz * left, heading, wide), e = ease(u); this.carry(f, h.x + dx * front, h.z + dz * front, heading, e, ground);
        f.pitch = lerp(f.fp, -0.22, ease(Math.min(1, u * 1.15))); f.y = f.g + ANKLE + f.fl * (1 - u) * (1 - u) + (0.05 + 0.15 * r) * Math.sin(Math.PI * Math.pow(u, 0.8));
      }
    }
  }
  private carry(f: Foot, tx: number, tz: number, yaw: number, e: number, ground: (x: number, z: number) => number): void { f.x = f.fx + (tx - f.fx) * e; f.z = f.fz + (tz - f.fz) * e; f.yaw = f.fyaw + wrap(yaw - f.fyaw) * e; f.g = ground(f.x, f.z); }
  private set(on: boolean): void {
    this.moving = on; const [a, b] = this.feet;
    if (on) { const first = a.down ? (b.down ? 0 : 1) : 0; this.phase = (0.66 + first * 0.5) % 1; this.feet[1 - first]!.down = true; if (this.feet[first]!.down) this.lift(this.feet[first]!); a.step = b.step = -1; }
    else for (const f of this.feet) if (!f.down) { this.lift(f); f.step = 0; }
  }
  /** standing: shuffle round one foot at a time when the body has turned or stopped away from them */
  private stand(dt: number, x: number, z: number, heading: number, ground: (x: number, z: number) => number): void {
    for (const k of [0, 1] as const) {
      const f = this.feet[k], o = this.feet[1 - k]!, h = this.rest(k, x, z, heading, WIDE);
      if (f.step < 0) { f.pitch *= Math.exp(-14 * dt); f.y = f.g + ANKLE + TOE * Math.sin(Math.max(0, f.pitch)); if (o.step < 0 || o.step > 0.7) if (Math.hypot(f.x - h.x, f.z - h.z) > 0.06 || Math.abs(wrap(heading - f.yaw)) > 0.4) { this.lift(f); f.step = 0; } }
      if (f.step >= 0) { const u = (f.step = Math.min(1, f.step + dt / 0.26)); this.carry(f, h.x, h.z, heading, ease(u), ground); f.pitch = f.fp * (1 - u); f.y = f.g + ANKLE + f.fl * (1 - u) * (1 - u) + 0.045 * Math.sin(Math.PI * u); if (u >= 1) { f.down = true; f.step = -1; f.y = f.g + ANKLE; this.onStep?.(k); } }
    }
  }
}
