import * as THREE from 'three';
export class Vfx { group = new THREE.Group(); begin(): void {} update(): void {} onEvent(): void {} setForceArrows(): void {} setTrail(): void {} clear(): void {} }
export class Workshop {
  group = new THREE.Group(); mount = new THREE.Group(); private p = 'horizontal'; private len = 2;
  constructor() { const f = new THREE.Mesh(new THREE.CircleGeometry(8, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#dfe7f2' })); f.receiveShadow = true; const l = new THREE.DirectionalLight('#fff', 3); l.position.set(3, 6, 4); l.castShadow = true; this.group.add(f, this.mount, l, new THREE.HemisphereLight('#fff', '#aab', 1.5)); }
  setPose(p: string, len: number, r: number): void { this.p = p; this.len = len; if (p === 'vertical') { this.mount.rotation.set(0, 0, 0); this.mount.position.set(0, 0.05, 0); } else { this.mount.rotation.set(0, 0, -Math.PI / 2); this.mount.position.set(-len / 2, 1 + r, 0); } }
  cameraRig() { return { target: new THREE.Vector3(0, this.p === 'vertical' ? this.len / 2 : 1, 0), min: 0.5, max: 12, azimuth: 0.3, polar: 1.3 }; }
  update(): void {} dispose(): void { this.group.removeFromParent(); }
}
