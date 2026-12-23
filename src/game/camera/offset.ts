/** Turns the camera so its subject sits at (x, y) on the picture, -1..1, instead of the middle. A turn, not a lens shift: the sky needs a symmetric lens. */
import * as THREE from 'three';
import type { Shot } from './Shot';

const f = new THREE.Vector3(), r = new THREE.Vector3(), u = new THREE.Vector3();
export function aimOff(s: Shot, x: number, y: number, aspect: number): void {
  f.subVectors(s.target, s.pos); const d = f.length(); f.divideScalar(d || 1); r.crossVectors(f, s.up).normalize(); u.crossVectors(r, f); const t = Math.tan(THREE.MathUtils.degToRad(s.fov) / 2);
  s.target.addScaledVector(r, -x * t * aspect * d).addScaledVector(u, -y * t * d);
}
