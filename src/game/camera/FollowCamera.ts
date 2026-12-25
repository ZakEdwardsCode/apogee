/** Third-person camera on a spring arm: long enough for whatever is being carried, never inside the hill. */
import * as THREE from 'three';
import { TV } from '@/xbox/tv';
import { aimOff } from './offset';
import type { Solids } from '../field/colliders';
import type { Player } from '../field/Player';
import type { Input } from '../input';
import { Shot } from './Shot';
import { Chaser, Spring, wrap } from './spring';

const { clamp } = THREE.MathUtils;
/** tree trunks and posts thinner than this sweep past the lens instead of shoving the camera about */
const THIN = 0.6;

export class FollowCamera {
  readonly shot = new Shot(); yaw = 0; pitch = 0.2; private zoom = 1;
  private px = new Chaser(); private py = new Chaser(); private pz = new Chaser(); private arm = new Spring(5); private lift = new Spring(); private side = new Spring(0.42); private shy = new Spring(1); private near = new Spring(); private wide = new Spring(); private drift = new Spring(); private floor = new Spring();
  private pivot = new THREE.Vector3(); private look = { x: 0, y: 0 }; private dir = new THREE.Vector3(); private right = new THREE.Vector3(); private o = new THREE.Vector3(); private ready = false;
  constructor(private solids: Solids) {}
  /** closer, further, back to normal */
  step(): void { this.zoom = this.zoom < 0.85 ? 1.6 : this.zoom > 1.3 ? 1 : 0.7; }
  /** swing round behind the player */
  private back = false; behind(): void { this.back = true; }
  reset(p: Player, yaw = p.heading, pitch = 0.16): void { this.yaw = yaw; this.pitch = pitch; this.ready = false; }

  update(dt: number, p: Player, input: Input | null, aspect: number, reduced: boolean): Shot {
    const c = p.ch.carrying, over = p.ch.overhead, len = c?.length ?? 0, first = !this.ready;
    if (input) {
      input.look(this.look); const kx = clamp(this.look.x, -0.6, 0.6), ky = clamp(this.look.y, -0.5, 0.5); this.yaw = wrap(this.yaw - kx); this.pitch = clamp(this.pitch + ky, -0.35, 1.2);
      this.zoom = clamp(this.zoom * Math.exp(input.zoom() * 0.12), 0.5, 2.4);
      if (this.back) { const d = wrap(p.heading - this.yaw); this.yaw = wrap(this.yaw + d * (1 - Math.exp(-9 * dt))); if (Math.abs(d) < 0.02 || input.lookIdle < 0.1) this.back = false; }
      // left alone while you walk, it drifts round behind you; walking straight at it is left be
      const on = p.moving && input.lookIdle > 1.2 ? Math.min(1, input.lookIdle - 1.2) * Math.min(1, p.speed / 2) : 0; if (first) this.drift.set(0); this.drift.to(on * Math.sin(wrap(p.heading - this.yaw)) * 0.95, 5, dt); this.yaw = wrap(this.yaw + this.drift.x * dt); if (on) this.pitch += (0.17 - this.pitch) * (1 - Math.exp(-0.6 * on * dt));
    }
    // portrait screens see less sideways, so they step back
    const back = (4.3 + Math.min(len, 9) * 0.78 + (over ? 0.8 : 0)) * (aspect < 1 ? 1.25 : 1) * this.zoom, up = over ? 0.55 : 0, off = c && !over ? 0.05 : 0.42;
    if (first) { this.arm.set(back); this.lift.set(up); this.side.set(off); this.px.reset(p.pos.x); this.py.reset(p.pos.y); this.pz.reset(p.pos.z); this.wide.set(0); this.floor.set(0); }
    this.arm.to(back, 5, dt); this.lift.to(up, 5, dt); this.side.to(off, 5, dt);
    this.pivot.set(this.px.follow(p.pos.x, 20, dt), this.py.follow(p.pos.y, 11, dt) + 1.28 + this.lift.x, this.pz.follow(p.pos.z, 20, dt));
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch); this.dir.set(-Math.sin(this.yaw) * cp, sp, -Math.cos(this.yaw) * cp); this.right.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    const room = this.solids.cast(this.pivot, this.right, this.side.x, 0.2, THIN); if (first) this.near.set(room); this.near.to(room, 9, dt); this.o.copy(this.pivot).addScaledVector(this.right, this.near.x);
    // `shy` is the share of the arm that is clear: in quickly, back out slowly
    const free = this.solids.cast(this.o, this.dir, this.arm.x, 0.3, THIN) / this.arm.x; if (first) this.shy.set(free); this.shy.to(free, free < this.shy.x ? 16 : 3.5, dt); if (this.shy.x > 1) this.shy.set(1);
    const s = this.shot; s.pos.copy(this.o).addScaledVector(this.dir, this.arm.x * this.shy.x); const low = this.solids.world.heightAt(s.pos.x, s.pos.z) + 0.3 - s.pos.y; if (first) this.floor.set(Math.max(0, low)); this.floor.to(Math.max(0, low + 0.08), low > this.floor.x ? 22 : 6, dt); s.pos.y += Math.max(this.floor.x, low, 0);
    s.target.copy(this.o).addScaledVector(this.dir, -2); s.target.y += Math.max(this.floor.x, low, 0) * 0.2;
    this.wide.to(reduced ? 0 : clamp((p.speed - 2.6) / 2.6, 0, 1), 5, dt); s.fov = (aspect < 1 ? 62 : 50) + this.wide.x * 6; s.near = 0.08; s.up.set(0, 1, 0); if (TV) aimOff(s, 0, 0.2, aspect); // boots clear of the buttons along the bottom
    this.ready = true; return s;
  }
}
