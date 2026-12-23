/** A camera pose, and a camera that can ease from wherever it is to any live pose. */
import * as THREE from 'three';

export class Shot {
  readonly pos = new THREE.Vector3(); readonly target = new THREE.Vector3(0, 0, -1); readonly up = new THREE.Vector3(0, 1, 0); fov = 50; near = 0.08;
  copy(s: Shot): this { this.pos.copy(s.pos); this.target.copy(s.target); this.up.copy(s.up); this.fov = s.fov; this.near = s.near; return this; }
}
const m = new THREE.Matrix4(), q = new THREE.Quaternion();
export const smooth = (t: number): number => { const k = Math.min(1, Math.max(0, t)); return k * k * k * (k * (k * 6 - 15) + 10); };

export class CameraOperator {
  private from = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 50 }; private t = 1; private len = 1; private moving = new THREE.Vector3(); private ref: THREE.Vector3 | null = null;
  constructor(readonly camera: THREE.PerspectiveCamera) {}
  /** start easing from the current view. `ref`: keep the start point fixed relative to this moving point */
  blend(seconds: number, ref: THREE.Vector3 | null = null): void { this.from.pos.copy(this.camera.position); this.from.quat.copy(this.camera.quaternion); this.from.fov = this.camera.fov; this.t = seconds > 0 ? 0 : 1; this.len = Math.max(0.001, seconds); this.ref = ref; if (ref) this.moving.copy(ref); }
  cut(): void { this.t = 1; }
  get blending(): boolean { return this.t < 1; }
  apply(s: Shot, dt: number): void {
    const c = this.camera; m.lookAt(s.pos, s.target, s.up); q.setFromRotationMatrix(m); let fov = s.fov;
    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / this.len); const k = smooth(this.t); if (this.ref) { this.from.pos.add(this.ref).sub(this.moving); this.moving.copy(this.ref); }
      c.position.lerpVectors(this.from.pos, s.pos, k); c.quaternion.slerpQuaternions(this.from.quat, q, k); fov = this.from.fov + (s.fov - this.from.fov) * k;
    } else { c.position.copy(s.pos); c.quaternion.copy(q); }
    if (Math.abs(c.fov - fov) > 1e-3 || Math.abs(c.near - s.near) > 1e-4) { c.fov = fov; c.near = s.near; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }
}
