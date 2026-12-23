/** Third-person camera on a spring arm: long enough for whatever is being carried, never inside the hill. */
import * as THREE from 'three';
import type { Solids } from '../field/colliders';
import type { Player } from '../field/Player';
import type { Input } from '../input';
import { Shot } from './Shot';

const { clamp, damp } = THREE.MathUtils;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export class FollowCamera {
  readonly shot = new Shot(); yaw = 0; pitch = 0.2; private zoom = 1; private dist = 5; private arm = 5; private lift = 0; private side = 0.35;
  private pivot = new THREE.Vector3(); private look = { x: 0, y: 0 }; private dir = new THREE.Vector3(); private right = new THREE.Vector3(); private o = new THREE.Vector3(); private runFov = 0; private ready = false;
  constructor(private solids: Solids) {}
  reset(p: Player, yaw = p.heading, pitch = 0.16): void { this.yaw = yaw; this.pitch = pitch; this.ready = false; }

  update(dt: number, p: Player, input: Input | null, aspect: number, reduced: boolean): Shot {
    if (input) {
      input.look(this.look); const kx = clamp(this.look.x, -0.6, 0.6), ky = clamp(this.look.y, -0.5, 0.5); this.yaw = wrap(this.yaw - kx); this.pitch = clamp(this.pitch + ky, -0.35, 1.2);
      this.zoom = clamp(this.zoom * Math.exp(input.zoom() * 0.12), 0.5, 2.4);
      if (p.moving && input.lookIdle > 1.6) { const d = wrap(p.heading - this.yaw); if (Math.abs(d) < 2.3) this.yaw = wrap(this.yaw + d * Math.min(1, dt * 0.7 * Math.min(1, input.lookIdle - 1.6))); this.pitch = damp(this.pitch, 0.17, 0.6, dt); }
    }
    const c = p.ch.carrying, over = p.ch.overhead, len = c?.length ?? 0;
    // portrait screens see less sideways, so they step back
    const back = (4.3 + Math.min(len, 9) * 0.78 + (over ? 0.8 : 0)) * (aspect < 1 ? 1.25 : 1) * this.zoom;
    this.arm = this.ready ? damp(this.arm, back, 3, dt) : back; this.lift = this.ready ? damp(this.lift, over ? 0.55 : 0, 3, dt) : over ? 0.55 : 0; this.side = damp(this.side, c && !over ? 0.05 : 0.42, 3, dt);
    const px = p.pos.x, py = p.pos.y + 1.28 + this.lift, pz = p.pos.z;
    if (!this.ready) this.pivot.set(px, py, pz); else { this.pivot.x = damp(this.pivot.x, px, 16, dt); this.pivot.z = damp(this.pivot.z, pz, 16, dt); this.pivot.y = damp(this.pivot.y, py, 7, dt); }
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch); this.dir.set(-Math.sin(this.yaw) * cp, sp, -Math.cos(this.yaw) * cp); this.right.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    this.o.copy(this.pivot).addScaledVector(this.right, this.solids.cast(this.pivot, this.right, this.side, 0.2));
    const free = this.solids.cast(this.o, this.dir, this.arm, 0.3); this.dist = !this.ready ? free : free < this.dist ? damp(this.dist, free, 22, dt) : damp(this.dist, free, 3, dt);
    const s = this.shot; s.pos.copy(this.o).addScaledVector(this.dir, Math.min(this.dist, free + 0.35)); const floor = this.solids.world.heightAt(s.pos.x, s.pos.z) + 0.3; if (s.pos.y < floor) s.pos.y = floor;
    s.target.copy(this.o).addScaledVector(this.dir, -2); s.target.y = this.o.y - this.dir.y * 2 + (s.pos.y - this.o.y - this.dir.y * this.dist) * 0.2;
    this.runFov = damp(this.runFov, reduced ? 0 : clamp((p.speed - 2.6) / 2.6, 0, 1), 4, dt); s.fov = (aspect < 1 ? 62 : 50) + this.runFov * 6; s.near = 0.08; s.up.set(0, 1, 0);
    this.ready = true; return s;
  }
}
