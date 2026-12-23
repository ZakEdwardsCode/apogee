import * as THREE from 'three';

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e = new THREE.Vector3(), d = new THREE.Vector3(), p = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3();
const q = new THREE.Quaternion(), pq = new THREE.Quaternion(), cq = new THREE.Quaternion();

/** Turns a bone by a world-space rotation, keeping its position. */
export function rotateWorld(bone: THREE.Object3D, delta: THREE.Quaternion): void {
  bone.parent!.getWorldQuaternion(pq); cq.copy(pq).invert();
  bone.quaternion.premultiply(pq).premultiply(delta).premultiply(cq);
  bone.updateMatrixWorld(true);
}

/** Two-bone solve. `end` is the tip in the lower bone's local space; everything else is world space. */
export function twoBone(upper: THREE.Object3D, lower: THREE.Object3D, end: THREE.Vector3, target: THREE.Vector3, pole: THREE.Vector3): void {
  a.setFromMatrixPosition(upper.matrixWorld); b.setFromMatrixPosition(lower.matrixWorld); c.copy(end).applyMatrix4(lower.matrixWorld);
  const l1 = a.distanceTo(b), l2 = b.distanceTo(c); if (l1 < 1e-5 || l2 < 1e-5) return;
  d.subVectors(target, a); const dist = THREE.MathUtils.clamp(d.length(), Math.abs(l1 - l2) * 1.01 + 1e-4, (l1 + l2) * 0.999); d.normalize();
  p.copy(pole).addScaledVector(d, -pole.dot(d)); if (p.lengthSq() < 1e-8) p.set(0, 0, 1).addScaledVector(d, -d.z); p.normalize();
  const cosA = THREE.MathUtils.clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
  e.copy(a).addScaledVector(d, l1 * cosA).addScaledVector(p, l1 * Math.sqrt(1 - cosA * cosA));
  u.subVectors(b, a).normalize(); w.subVectors(e, a).normalize(); rotateWorld(upper, q.setFromUnitVectors(u, w));
  b.setFromMatrixPosition(lower.matrixWorld); c.copy(end).applyMatrix4(lower.matrixWorld);
  u.subVectors(c, b).normalize(); w.copy(a).addScaledVector(d, dist).sub(b).normalize(); rotateWorld(lower, q.setFromUnitVectors(u, w));
}
