/** Walks the character over the world. */
import * as THREE from 'three';
import type { IWorld } from '@/core/contracts';
import { SITES } from '@/core/sites';
import type { Character, MoveState } from '../character/Character';
import type { Input } from '../input';
import type { Solids } from './colliders';

const { clamp, damp } = THREE.MathUtils;
const RADIUS = 0.32;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export class Player {
  readonly pos = new THREE.Vector3(); heading = 0; private vel = new THREE.Vector3(); private grounded = true; private yawRate = 0;
  readonly g: number; readonly jumpSpeed: number;
  private mv = { x: 0, y: 0 }; private next = new THREE.Vector3(); private stuckY = 0;
  readonly state: MoveState;
  /** scripted walking for tests and for "take me there" */
  goal: THREE.Vector3 | null = null; goalRun = true;
  frozen = false; onLand: ((force: number) => void) | null = null;

  constructor(private world: IWorld, private solids: Solids, readonly ch: Character) {
    this.g = SITES[world.site].g0; this.jumpSpeed = clamp(3.7 * (0.72 + 0.28 * this.g / 9.8), 2.5, 3.8);
    this.state = { speed: 0, yawRate: 0, grounded: true, vy: 0, jumpSpeed: this.jumpSpeed, gravity: this.g, groundAt: (x, z) => solids.groundAt(x, z, this.pos.y) };
  }
  place(x: number, z: number, heading: number): void { this.pos.set(x, this.solids.groundAt(x, z, 1e6, 0), z); this.pos.y = this.world.heightAt(x, z); this.pos.y = this.solids.groundAt(x, z, this.pos.y + 0.6); this.heading = heading; this.vel.set(0, 0, 0); this.grounded = true; this.sync(); }
  /** turn to face a point */
  face(p: THREE.Vector3): void { this.heading = Math.atan2(p.x - this.pos.x, p.z - this.pos.z); }
  get speed(): number { return Math.hypot(this.vel.x, this.vel.z); }
  get moving(): boolean { return this.speed > 0.3; }

  private maxSpeed(run: boolean): number { const m = this.ch.carrying?.mass ?? 0; const load = 1 / (1 + m / 70); return Math.max(1.2, (run ? 5.2 : 2.3) * load); }

  update(dt: number, input: Input | null, camYaw: number): void {
    let tx = 0, tz = 0, run = false;
    if (!this.frozen) {
      if (this.goal) { const dx = this.goal.x - this.pos.x, dz = this.goal.z - this.pos.z, d = Math.hypot(dx, dz); if (d > 0.25) { tx = dx / d; tz = dz / d; run = this.goalRun; const s = clamp(d / 0.8, 0.35, 1); tx *= s; tz *= s; } else this.goal = null; }
      else if (input) { input.move(this.mv); const s = Math.sin(camYaw), c = Math.cos(camYaw); tx = s * this.mv.y - c * this.mv.x; tz = c * this.mv.y + s * this.mv.x; run = input.run; }
    }
    const top = this.maxSpeed(run), k = this.grounded ? (tx || tz ? 9 : 12) : 1.6; this.vel.x = damp(this.vel.x, tx * top, k, dt); this.vel.z = damp(this.vel.z, tz * top, k, dt);
    const mag = Math.hypot(tx, tz), old = this.heading;
    if (mag > 0.05) { const want = Math.atan2(tx, tz), rate = 11 / (1 + (this.ch.carrying?.length ?? 0) * 0.35); const d = wrap(want - this.heading); this.heading = wrap(this.heading + clamp(d * rate * dt, -7 * dt, 7 * dt)); }
    this.yawRate = damp(this.yawRate, dt > 0 ? wrap(this.heading - old) / dt : 0, 12, dt);

    if (this.grounded && !this.frozen && input?.takeJump() && !(this.ch.carrying && this.ch.carrying.mass > 60)) { this.vel.y = this.jumpSpeed; this.grounded = false; }
    if (this.grounded && this.g < 4 && this.speed > 1.8) { this.vel.y = 0.45 + 0.12 * this.speed; this.grounded = false; } // low gravity lope

    this.step(dt * this.vel.x, 0); this.step(0, dt * this.vel.z);
    const gy = this.solids.groundAt(this.pos.x, this.pos.z, this.pos.y);
    if (this.grounded) {
      if (gy < this.pos.y - 0.55) { this.grounded = false; this.vel.y = 0; } else { this.pos.y = damp(this.pos.y, gy, 24, dt); if (Math.abs(this.pos.y - gy) > 0.3) this.pos.y = gy + Math.sign(this.pos.y - gy) * 0.3; }
    } else {
      this.vel.y -= this.g * dt; this.pos.y += this.vel.y * dt;
      if (this.pos.y <= gy) { const f = -this.vel.y; this.pos.y = gy; this.vel.y = 0; this.grounded = true; this.ch.landed(clamp(f / 6, 0, 1)); this.onLand?.(clamp(f / 5, 0, 1)); }
    }
    this.stuckY = gy; this.sync(); const s = this.state; s.speed = this.speed; s.yawRate = this.yawRate; s.grounded = this.grounded; s.vy = this.vel.y; this.ch.update(dt, s);
  }
  /** one axis at a time, so walls, cliffs and water are slid along */
  private step(dx: number, dz: number): void {
    if (!dx && !dz) return; const n = this.next.copy(this.pos); n.x += dx; n.z += dz; this.solids.push(n, RADIUS);
    const run = Math.hypot(n.x - this.pos.x, n.z - this.pos.z); if (run < 1e-6) return;
    const m = 0.35 / Math.max(run, 1e-6), ax = this.pos.x + (n.x - this.pos.x) * m, az = this.pos.z + (n.z - this.pos.z) * m; // look a stride ahead
    const h0 = this.world.heightAt(this.pos.x, this.pos.z), rise = this.world.heightAt(ax, az) - h0;
    if (rise > 0.35 * 1.25) { this.damp(dx, dz); return; }
    if (this.world.isWater(ax, az) && !this.world.isWater(this.pos.x, this.pos.z)) { this.damp(dx, dz); return; }
    this.pos.x = n.x; this.pos.z = n.z;
  }
  private damp(dx: number, dz: number): void { if (dx) this.vel.x *= 0.2; if (dz) this.vel.z *= 0.2; }
  private sync(): void { this.ch.group.position.copy(this.pos); this.ch.group.rotation.set(0, this.heading, 0); void this.stuckY; }
}
