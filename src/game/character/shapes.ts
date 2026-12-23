/** Small solid-modelling helpers used to build the engineer. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = THREE.Vector3;
const spow = (v: number, e: number): number => Math.sign(v) * Math.abs(v) ** e;

/** Rounded solid between a box and an ellipsoid. e = 1 is an ellipsoid, towards 0 is a box. */
export function superEllipsoid(a: number, b: number, c: number, eV = 0.5, eH = 0.5, seg = 40): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.6));
  const p = g.attributes.position as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute;
  const cols = seg + 1;
  for (let i = 0; i < p.count; i++) {
    const row = Math.floor(i / cols), v = (row / Math.round(seg * 0.6)) * Math.PI - Math.PI / 2, u = ((i % cols) / seg) * Math.PI * 2;
    const cv = Math.cos(v), sv = Math.sin(v), cu = Math.cos(u), su = Math.sin(u);
    p.setXYZ(i, a * spow(cv, eV) * spow(cu, eH), -b * spow(sv, eV), -c * spow(cv, eV) * spow(su, eH));
    const nn = new V(spow(cv, 2 - eV) * spow(cu, 2 - eH) / a, -spow(sv, 2 - eV) / b, -spow(cv, 2 - eV) * spow(su, 2 - eH) / c).normalize();
    n.setXYZ(i, nn.x, nn.y, nn.z);
  }
  // the sphere's winding runs the other way once z is mirrored back by the sign above
  return fixWinding(g);
}

/** Makes every triangle face the way its vertex normals point. */
export function fixWinding(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const idx = g.index!; const p = g.attributes.position as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute;
  const a = new V(), b = new V(), c = new V(), na = new V();
  for (let i = 0; i < idx.count; i += 3) {
    const i0 = idx.getX(i), i1 = idx.getX(i + 1), i2 = idx.getX(i + 2);
    a.fromBufferAttribute(p, i0); b.fromBufferAttribute(p, i1).sub(a); c.fromBufferAttribute(p, i2).sub(a);
    na.fromBufferAttribute(n, i0); const m = new V().fromBufferAttribute(n, i1).add(new V().fromBufferAttribute(n, i2)); na.add(m);
    if (b.cross(c).dot(na) < 0) { idx.setX(i + 1, i2); idx.setX(i + 2, i1); }
  }
  return g;
}

/** Lathe from [radius, y] pairs with smooth corners. */
export function lathe(points: [number, number][], seg = 32, smooth = true): THREE.BufferGeometry {
  if (points[points.length - 1][1] < points[0][1]) points = [...points].reverse(); // keep the outside facing out
  let pts = points.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y));
  if (smooth) pts = new THREE.SplineCurve(pts).getPoints(pts.length * 3).map((p) => { p.x = Math.max(p.x, 1e-4); return p; });
  return new THREE.LatheGeometry(pts, seg);
}

export function capsule(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1 = r0, seg = 14): THREE.BufferGeometry {
  const len = a.distanceTo(b); const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 7; i++) { const t = -Math.PI / 2 + (i / 7) * (Math.PI / 2); pts.push(new THREE.Vector2(Math.max(1e-4, Math.cos(t) * r0), Math.sin(t) * r0)); }
  for (let i = 0; i <= 7; i++) { const t = (i / 7) * (Math.PI / 2); pts.push(new THREE.Vector2(Math.max(1e-4, Math.cos(t) * r1), len + Math.sin(t) * r1)); }
  const g = new THREE.LatheGeometry(pts, seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), b.clone().sub(a).normalize()));
  return g.translate(a.x, a.y, a.z);
}

export function tube(points: [number, number, number][], r: number, closed = false, seg = 40): THREE.BufferGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new V(...p)), closed), seg, r, 10, closed);
}

/** Radius of a body of revolution at a height, plus how much to squash it front to back. */
export interface Profile { r(y: number): number; sz: number }
export function profile(points: [number, number][], sz: number): Profile {
  const c = new THREE.SplineCurve(points.map(([r, y]) => new THREE.Vector2(r, y)));
  const s = c.getPoints(160);
  return { sz, r(y) {
    if (y <= s[0].y) return s[0].x;
    for (let i = 1; i < s.length; i++) if (s[i].y >= y) { const k = (y - s[i - 1].y) / Math.max(1e-6, s[i].y - s[i - 1].y); return s[i - 1].x + (s[i].x - s[i - 1].x) * k; }
    return s[s.length - 1].x;
  } };
}
export function onProfile(p: Profile, phi: number, y: number, off: number, out = new V()): THREE.Vector3 {
  const e = 0.01, r = p.r(y), dr = (p.r(y + e) - p.r(y - e)) / (2 * e);
  const n = new V(Math.sin(phi), -dr, Math.cos(phi) / p.sz).normalize();
  return out.set(Math.sin(phi) * r, y, Math.cos(phi) * r * p.sz).addScaledVector(n, off);
}

/** A slab of cloth or tape wrapped on a profile. phi = 0 is the front, +x is phi = 90 degrees. Edges may vary with height. */
export function patch(p: Profile, phiA: number | ((y: number) => number), phiB: number | ((y: number) => number), yA: number, yB: number, off: number, thick: number, nu = 32, nv = 14, puff = 0): THREE.BufferGeometry {
  const fa = typeof phiA === 'number' ? () => phiA : phiA, fb = typeof phiB === 'number' ? () => phiB : phiB;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const grid = (o: number): number => {
    const start = pos.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const y = yA + (yB - yA) * (j / nv), a = fa(y), b = fb(y), phi = a + (b - a) * (i / nu);
      const round = Math.min(1, Math.min(i, nu - i, j, nv - j) / 1.6); // soft rolled hem
      const q = onProfile(p, phi, y, o > off ? off + (o - off) * (0.45 + 0.55 * round) + puff * Math.sin(phi * 9 + y * 5) * round : o);
      pos.push(q.x, q.y, q.z); uv.push(i / nu, j / nv);
    }
    return start;
  };
  const W = nu + 1; const top = grid(off + thick), bot = grid(off);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = top + j * W + i; idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W);
    const b = bot + j * W + i; idx.push(b, b + W, b + 1, b + 1, b + W, b + W + 1);
  }
  const wall = (from: number[]): void => {
    const s = pos.length / 3; for (const k of from) { pos.push(...pos.slice((top + k) * 3, (top + k) * 3 + 3), ...pos.slice((bot + k) * 3, (bot + k) * 3 + 3)); uv.push(0, 0, 0, 0); }
    for (let i = 0; i < from.length - 1; i++) { const a = s + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  };
  const row = (j: number): number[] => Array.from({ length: W }, (_, i) => j * W + i), col = (i: number): number[] => Array.from({ length: nv + 1 }, (_, j) => j * W + i);
  wall(row(0)); wall(row(nv).reverse()); wall(col(0).reverse()); wall(col(nu));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals(); return g;
}

/** Flat outline pushed up with a rounded edge. Outline is in x/z, extrusion along +y. */
export function slab(outline: THREE.Vector2[], height: number, bevel: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth: Math.max(1e-4, height - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, steps: 1, curveSegments: 24 });
  g.rotateX(Math.PI / 2); g.scale(1, -1, 1); g.translate(0, bevel, 0);
  const ix = new THREE.BufferGeometry(); // non-indexed from extrude: flip winding after the mirror
  const p = g.attributes.position.array as Float32Array; for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; }
  ix.setAttribute('position', g.attributes.position); ix.setAttribute('uv', g.attributes.uv); ix.computeVertexNormals();
  return ix;
}

export function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const clean = list.map((g) => {
    const h = g.index ? g : (() => { const c = g.clone(); c.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i)); return c; })();
    for (const k of Object.keys(h.attributes)) if (!['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].includes(k)) h.deleteAttribute(k);
    if (!h.attributes.uv) h.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(h.attributes.position.count * 2), 2));
    h.morphAttributes = {}; return h;
  });
  return mergeGeometries(clean, false)!;
}
