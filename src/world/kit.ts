/** Small modelling kit: pieces are gathered per material and merged into a few meshes. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Bag } from './assets';
export type M = THREE.Material;
export function at(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1): THREE.Matrix4 { return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s)); }
/** UVs in metres / scale, projected from the dominant axis of each face; along = grain runs along this axis */
export function uvBox(g: THREE.BufferGeometry, scale = 1, along: 'x' | 'y' | 'z' | null = null): THREE.BufferGeometry {
  const o = g.index ? g.toNonIndexed() : g, p = o.attributes.position!, n = o.attributes.normal!, u = new Float32Array(p.count * 2), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), f = new THREE.Vector3(), off = Math.abs(Math.sin(p.getX(0) * 12.99 + p.getY(0) * 78.2 + p.getZ(0) * 37.7)) * 7;
  for (let i = 0; i < p.count; i += 3) { f.set(0, 0, 0); for (let k = 0; k < 3; k++) f.add(a.fromBufferAttribute(n, i + k)); const x = Math.abs(f.x), y = Math.abs(f.y), z = Math.abs(f.z); void b; void c;
    for (let k = 0; k < 3; k++) { const X = p.getX(i + k), Y = p.getY(i + k), Z = p.getZ(i + k); let U: number, V: number; if (y >= x && y >= z) { U = X; V = Z; } else if (x >= z) { U = Z; V = Y; } else { U = X; V = Y; }
      if (along) { const L = along === 'x' ? X : along === 'y' ? Y : Z; const W = U === L ? V : U; U = W; V = L; } u[(i + k) * 2] = U / scale + off; u[(i + k) * 2 + 1] = V / scale + off; } }
  o.setAttribute('uv', new THREE.BufferAttribute(u, 2)); return o;
}
export const rbox = (w: number, h: number, d: number, r = .01, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
export const cyl = (r0: number, r1: number, h: number, s = 20, open = false) => new THREE.CylinderGeometry(r1, r0, h, s, 1, open);
/** round bar between two points */
export function bar(a: THREE.Vector3Tuple, b: THREE.Vector3Tuple, r: number, s = 10): THREE.BufferGeometry { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), s); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); g.translate(...A.add(B).multiplyScalar(.5).toArray()); return g; }
export function bevelCyl(r: number, h: number, b = .01, s = 32): THREE.BufferGeometry { const p = [[0, 0], [r - b, 0], [r - b * .3, b * .3], [r, b], [r, h - b], [r - b * .3, h - b * .3], [r - b, h], [0, h]].map(q => new THREE.Vector2(q[0], q[1])); return new THREE.LatheGeometry(p, s).toNonIndexed(); }
export class Kit {
  private m = new Map<M, THREE.BufferGeometry[]>(); constructor(private bag: Bag) {}
  add(mat: M, g: THREE.BufferGeometry, t?: THREE.Matrix4, uv?: number, along?: 'x' | 'y' | 'z'): this { let q = uv ? uvBox(g, uv, along ?? null) : g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) { q = q.clone(); q.deleteAttribute(k); } if (t) { q = q.clone(); q.applyMatrix4(t); } (this.m.get(mat) ?? this.m.set(mat, []).get(mat)!).push(q); return this; }
  /** one mesh per material; a material used only for things smaller than a football throws no shadow */
  build(name: string, cast = true): THREE.Group { const g = new THREE.Group(); g.name = name; for (const [mat, l] of this.m) { const big = l.some(q => { q.computeBoundingSphere(); return q.boundingSphere!.radius > .3; }), x = new THREE.Mesh(this.bag.own(mergeGeometries(l)!), mat); x.castShadow = cast && big; x.receiveShadow = true; g.add(x); } this.m.clear(); return g; }
}
export function canvasTex(bag: Bag, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return bag.own(t); }
