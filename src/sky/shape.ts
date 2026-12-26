/** Small solid shapes joined into one, each corner carrying its own colour. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export const rnd = (seed: number): (() => number) => { let s = (seed * 7919 + 13) % 2147483647; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
type C = string | ((p: THREE.Vector3, n: THREE.Vector3) => THREE.Color);
export class Shape {
  private g: THREE.BufferGeometry[] = []; private base = new THREE.Matrix4();
  at(x: number, y: number, z: number, ry = 0, s = 1): this { this.base.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(s, s, s)); return this; }
  add(geo: THREE.BufferGeometry, col: C, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, glow = 0, sway = 0): this {
    let g = geo.index ? geo.toNonIndexed() : geo; g = g.clone(); g.deleteAttribute('uv'); g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1))); g.applyMatrix4(this.base);
    const P = g.attributes.position!, N = g.attributes.normal!, n = P.count, c = new Float32Array(n * 3), e = new Float32Array(n * 2), p = new THREE.Vector3(), q = new THREE.Vector3(), f = typeof col === 'string' ? new THREE.Color(col) : null;
    for (let i = 0; i < n; i++) { const k = f ?? (col as Exclude<C, string>)(p.fromBufferAttribute(P, i), q.fromBufferAttribute(N, i)); c[i * 3] = k.r; c[i * 3 + 1] = k.g; c[i * 3 + 2] = k.b; e[i * 2] = glow; e[i * 2 + 1] = sway; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aE', new THREE.BufferAttribute(e, 2)); this.g.push(g); return this;
  }
  box(w: number, h: number, d: number, col: C, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, glow = 0): this { return this.add(new THREE.BoxGeometry(w, h, d), col, x, y + h / 2, z, rx, ry, rz, glow); }
  cyl(a: number, b: number, h: number, col: C, x = 0, y = 0, z = 0, seg = 12, rx = 0, ry = 0, rz = 0, glow = 0): this { return this.add(new THREE.CylinderGeometry(a, b, h, seg), col, x, y + h / 2, z, rx, ry, rz, glow); }
  ball(r: number, col: C, x = 0, y = 0, z = 0, d = 2, glow = 0): this { return this.add(new THREE.IcosahedronGeometry(r, d), col, x, y, z, 0, 0, 0, glow); }
  /** a beam between two points */
  bar(a: number[], b: number[], r: number, col: C, seg = 6): this { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), e = new THREE.Euler().setFromQuaternion(q), m = A.add(B).multiplyScalar(.5); return this.add(new THREE.CylinderGeometry(r, r, L, seg), col, m.x, m.y, m.z, e.x, e.y, e.z); }
  get empty(): boolean { return !this.g.length; }
  done(): THREE.BufferGeometry { const g = mergeGeometries(this.g.map(x => { for (const k of Object.keys(x.attributes)) if (!['position', 'normal', 'color', 'aE'].includes(k)) x.deleteAttribute(k); return x; })); this.g = []; g.computeBoundingSphere(); return g; }
}
/** a lumpy ball with soft normals: leaves, bushes, boulders */
export function blob(r: number, detail: number, lump: number, seed: number, flat = 1): THREE.BufferGeometry { const g = new THREE.IcosahedronGeometry(r, detail), P = g.attributes.position!, N = g.attributes.normal!, v = new THREE.Vector3(); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).normalize(); const k = 1 + lump * (Math.sin(v.x * 5 + seed) * Math.sin(v.y * 6 + seed * 2) + .6 * Math.sin(v.z * 9 + seed * 3) * Math.sin(v.x * 8 - seed)); P.setXYZ(i, v.x * r * k, v.y * r * k * flat, v.z * r * k); N.setXYZ(i, v.x, v.y, v.z); } return g; }
