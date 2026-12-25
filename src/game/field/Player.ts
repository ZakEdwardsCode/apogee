/** Walks the character over the world. */
import * as THREE from 'three';
import type { IWorld } from '@/core/contracts';
import { SITES } from '@/core/sites';
import type { Character, MoveState } from '../character/Character';
import { Chaser, Spring, wrap } from '../camera/spring';
import type { Input } from '../input';
import type { Solids } from './colliders';

const { clamp } = THREE.MathUtils;
/** m/s empty-handed, and the quickest turn in rad/s */
const RADIUS = 0.32, WALK = 2.3, RUN = 5.2, TURN = 8;

export class Player {
  readonly pos = new THREE.Vector3(); heading = 0; private vx = new Spring(); private vz = new Spring(); private vy = 0; private turn = new Spring(); private rise = new Chaser(); private grounded = true;
  readonly g: number; readonly jumpSpeed: number;
  private mv = { x: 0, y: 0 }; private next = new THREE.Vector3();
  readonly state: MoveState;
  /** scripted walking for tests and for "take me there" */
  goal: THREE.Vector3 | null = null; goalRun = true;
  frozen = false; onLand: ((force: number) => void) | null = null;

  constructor(private world: IWorld, private solids: Solids, readonly ch: Character) {
    this.g = SITES[world.site].g0; this.jumpSpeed = clamp(3.7 * (0.72 + 0.28 * this.g / 9.8), 2.5, 3.8);
    this.state = { speed: 0, yawRate: 0, grounded: true, vy: 0, jumpSpeed: this.jumpSpeed, gravity: this.g, groundAt: (x, z) => solids.groundAt(x, z, this.pos.y) };
  }
  place(x: number, z: number, heading: number): void { this.pos.set(x, this.solids.groundAt(x, z, 1e6, 0), z); this.pos.y = this.world.heightAt(x, z); this.pos.y = this.solids.groundAt(x, z, this.pos.y + 0.6); this.heading = heading; this.vx.set(0); this.vz.set(0); this.vy = 0; this.turn.set(0); this.rise.reset(this.pos.y); this.grounded = true; this.sync(); }
  /** turn to face a point */
  face(p: THREE.Vector3): void { this.heading = Math.atan2(p.x - this.pos.x, p.z - this.pos.z); }
  /** the same, but turning round to it */
  turnTo(p: THREE.Vector3, dt: number): void { this.heading = wrap(this.heading + wrap(Math.atan2(p.x - this.pos.x, p.z - this.pos.z) - this.heading) * (1 - Math.exp(-9 * dt))); }
  get speed(): number { return Math.hypot(this.vx.x, this.vz.x); }
  get moving(): boolean { return this.speed > 0.3; }

  private maxSpeed(run: number): number { const m = this.ch.carrying?.mass ?? 0; return Math.max(1.2, (WALK + (RUN - WALK) * run) / (1 + m / 70)); }

  update(dt: number, input: Input | null, camYaw: number): void {
    let tx = 0, tz = 0, run = 0;
    if (!this.frozen) {
      if (this.goal) { const dx = this.goal.x - this.pos.x, dz = this.goal.z - this.pos.z, d = Math.hypot(dx, dz); if (d > 0.25) { tx = dx / d; tz = dz / d; run = +this.goalRun; const s = clamp(d / 0.8, 0.35, 1); tx *= s; tz *= s; } else this.goal = null; }
      else if (input) { input.move(this.mv); const s = Math.sin(camYaw), c = Math.cos(camYaw); tx = s * this.mv.y - c * this.mv.x; tz = c * this.mv.y + s * this.mv.x; run = input.pace ?? +input.run; }
    }
    if (dt <= 0) { this.sync(); return; }
    // speed eases in and out rather than snapping; in the air you mostly keep what you had
    const mag = Math.hypot(tx, tz), top = this.maxSpeed(run), k = this.grounded ? (mag ? 10.5 : 13) : 2.4, dx = this.vx.to(tx * top, k, dt), dz = this.vz.to(tz * top, k, dt);
    // turning: the further round, the quicker, up to a limit; long loads swing round slowly
    const w = 13 / (1 + (this.ch.carrying?.length ?? 0) * 0.22), most = (TURN * Math.E) / w; this.turn.x = 0; this.turn.to(mag > 0.05 ? clamp(wrap(Math.atan2(tx, tz) - this.heading), -most, most) : 0, w, dt); this.heading = wrap(this.heading + this.turn.x);

    if (input?.takeJump() && this.grounded && !this.frozen && !(this.ch.carrying && this.ch.carrying.mass > 60)) this.hop();
    if (this.grounded && this.g < 4 && this.speed > 1.8) { this.vy = 0.45 + 0.12 * this.speed; this.grounded = false; } // low gravity lope

    const ox = this.pos.x, oz = this.pos.z; this.step(dx, 0); this.step(0, dz);
    // against a wall the speed is what was really covered, so it neither builds up nor marches on the spot
    this.rein(this.vx, dx, this.pos.x - ox); this.rein(this.vz, dz, this.pos.z - oz);
    const gy = this.solids.groundAt(this.pos.x, this.pos.z, this.pos.y);
    if (this.grounded) {
      if (gy < this.pos.y - 0.55) { this.grounded = false; this.vy = 0; } else { this.pos.y = this.rise.follow(gy, 30, dt); if (Math.abs(this.pos.y - gy) > 0.3) this.rise.set((this.pos.y = gy + Math.sign(this.pos.y - gy) * 0.3), this.rise.v); }
    } else {
      this.pos.y += this.vy * dt - 0.5 * this.g * dt * dt; this.vy -= this.g * dt;
      if (this.pos.y <= gy) { const f = -this.vy; this.pos.y = gy; this.vy = 0; this.rise.reset(gy); this.grounded = true; this.ch.landed(clamp(f / 6, 0, 1)); this.onLand?.(clamp(f / 5, 0, 1)); }
    }
    this.sync(); const s = this.state; s.speed = this.speed; s.yawRate = this.turn.v; s.grounded = this.grounded; s.vy = this.vy; this.ch.update(dt, s);
  }
  hop(): void { if (!this.grounded || this.frozen) return; this.vy = this.jumpSpeed; this.grounded = false; }
  private rein(v: Spring, want: number, got: number): void { if (Math.abs(got - want) < 1e-5 || Math.abs(want) < 1e-6) return; const k = clamp(got / want, 0, 1); v.set(v.x * k, 0); }
  /** one axis at a time, so walls, cliffs and water are slid along */
  private step(dx: number, dz: number): void {
    if (!dx && !dz) return; const n = this.next.copy(this.pos); n.x += dx; n.z += dz; this.solids.push(n, RADIUS);
    const run = Math.hypot(n.x - this.pos.x, n.z - this.pos.z); if (run < 1e-6) return;
    const m = 0.35 / Math.max(run, 1e-6), ax = this.pos.x + (n.x - this.pos.x) * m, az = this.pos.z + (n.z - this.pos.z) * m; // look a stride ahead
    if (this.world.heightAt(ax, az) - this.world.heightAt(this.pos.x, this.pos.z) > 0.35 * 1.25) return;
    if (this.world.isWater(ax, az) && !this.world.isWater(this.pos.x, this.pos.z)) return;
    this.pos.x = n.x; this.pos.z = n.z;
  }
  private sync(): void { this.ch.group.position.copy(this.pos); this.ch.group.rotation.set(0, this.heading, 0); }
}
