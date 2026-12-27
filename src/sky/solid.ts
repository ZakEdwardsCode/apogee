/** What is really there: collisions read straight from the triangles that are drawn, so nothing can be walked through and nothing invisible gets in the way. */
import * as THREE from 'three';
const C = 3, key = (i: number, j: number): number => (i + 4096) * 8192 + (j + 4096);
export class Solids {
  /** things that can be taken away again, each with its own say in whether it is there */ readonly more: { s: Solids; on: () => boolean }[] = [];
  private T: number[] = []; private g = new Map<number, number[]>(); private lo = 1e9; private hi = -1e9; count = 0;
  /** nine numbers for each triangle */
  add(t: ArrayLike<number>): this {
    for (let k = 0; k + 8 < t.length; k += 9) {
      const ax = t[k]!, ay = t[k + 1]!, az = t[k + 2]!, bx = t[k + 3]!, by = t[k + 4]!, bz = t[k + 5]!, cx = t[k + 6]!, cy = t[k + 7]!, cz = t[k + 8]!; let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); const L = Math.hypot(nx, ny, nz); if (L < 1e-6) continue; nx /= L; ny /= L; nz /= L;
      const id = this.count++; this.T.push(ax, ay, az, bx, by, bz, cx, cy, cz, ny, Math.min(ay, by, cy), Math.max(ay, by, cy)); this.lo = Math.min(this.lo, ay, by, cy); this.hi = Math.max(this.hi, ay, by, cy); const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), z0 = Math.min(az, bz, cz), z1 = Math.max(az, bz, cz);
      for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++) { const q = key(i, j), l = this.g.get(q); if (l) l.push(id); else this.g.set(q, [id]); }
    } return this;
  }
  /** the highest surface under a point, no higher than y */
  floor(x: number, z: number, y: number): number | null { let b = this.floor1(x, z, y); for (const q of this.more) if (q.on()) { const h = q.s.floor(x, z, y); if (h !== null && (b === null || h > b)) b = h; } return b; }
  private floor1(x: number, z: number, y: number): number | null {
    const l = this.g.get(key(Math.floor(x / C), Math.floor(z / C))); if (!l || y < this.lo) return null; const T = this.T; let best = -1e9;
    for (const id of l) { const o = id * 12; if (Math.abs(T[o + 9]!) < .42 || T[o + 10]! > y || T[o + 11]! < best) continue; const ax = T[o]!, az = T[o + 2]!, ux = T[o + 3]! - ax, uz = T[o + 5]! - az, vx = T[o + 6]! - ax, vz = T[o + 8]! - az, d = ux * vz - uz * vx; if (Math.abs(d) < 1e-9) continue; const px = x - ax, pz = z - az, u = (px * vz - pz * vx) / d, v = (ux * pz - uz * px) / d; if (u < -.002 || v < -.002 || u + v > 1.002) continue; const h = T[o + 1]! + u * (T[o + 4]! - T[o + 1]!) + v * (T[o + 7]! - T[o + 1]!); if (h <= y && h > best) best = h; }
    return best > -1e8 ? best : null;
  }
  /** moves a ball out of whatever it is in. Sideways only unless `all`. Returns the way it was pushed, or null */
  private n = new THREE.Vector3(); private q = new THREE.Vector3();
  push(p: THREE.Vector3, up: number, r: number, all = false): THREE.Vector3 | null { let b = this.push1(p, up, r, all); for (const q of this.more) if (q.on()) b = q.s.push(p, up, r, all) ?? b; return b; }
  private push1(p: THREE.Vector3, up: number, r: number, all: boolean): THREE.Vector3 | null {
    const y = p.y + up; if (y + r < this.lo || y - r > this.hi) return null; let hit = false; const n = this.n.set(0, 0, 0), T = this.T;
    for (let i = Math.floor((p.x - r) / C); i <= Math.floor((p.x + r) / C); i++) for (let j = Math.floor((p.z - r) / C); j <= Math.floor((p.z + r) / C); j++) { const l = this.g.get(key(i, j)); if (l) for (const id of l) { const o = id * 12; if (T[o + 10]! > y + r || T[o + 11]! < y - r || (!all && Math.abs(T[o + 9]!) > .8)) continue; closest(p.x, p.y + up, p.z, T, o, this.q); const dx = p.x - this.q.x, dy = p.y + up - this.q.y, dz = p.z - this.q.z, d2 = dx * dx + dy * dy + dz * dz; if (d2 >= r * r) continue; if (all) { const d = Math.sqrt(d2) || 1e-4, k = (r - d) / d; p.x += dx * k; p.y += dy * k; p.z += dz * k; n.x += dx / d; n.y += dy / d; n.z += dz / d; } else { const h = Math.hypot(dx, dz); if (h < 1e-4) continue; const w = Math.sqrt(Math.max(0, r * r - dy * dy)) - h; if (w <= 0) continue; p.x += dx / h * w; p.z += dz / h * w; n.x += dx / h; n.z += dz / h; } hit = true; } }
    return hit ? n.normalize() : null;
  }
  /** how far along a line until something is in the way */
  ray(o: THREE.Vector3, dx: number, dy: number, dz: number, max: number, min = .02): number { let b = this.ray1(o, dx, dy, dz, max, min); for (const q of this.more) if (q.on()) b = Math.min(b, q.s.ray(o, dx, dy, dz, b, min)); return b; }
  private ray1(o: THREE.Vector3, dx: number, dy: number, dz: number, max: number, min: number): number {
    if (!this.count) return max; const T = this.T, seen = new Set<number>(), n = Math.max(1, Math.ceil(max / (C * .6))); let best = max;
    for (let s = 0; s <= n; s++) { const u = s / n * max; if (u > best + C) break; const k = key(Math.floor((o.x + dx * u) / C), Math.floor((o.z + dz * u) / C)); if (seen.has(k)) continue; seen.add(k); const l = this.g.get(k); if (l) for (const id of l) { const q = id * 12; { /* wholly above or below the line: most of them, and quick to see */ const y1 = o.y + dy * min, y2 = o.y + dy * best; if (T[q + 11]! < (y1 < y2 ? y1 : y2) - .001 || T[q + 10]! > (y1 > y2 ? y1 : y2) + .001) continue; } const ax = T[q]!, ay = T[q + 1]!, az = T[q + 2]!, e1x = T[q + 3]! - ax, e1y = T[q + 4]! - ay, e1z = T[q + 5]! - az, e2x = T[q + 6]! - ax, e2y = T[q + 7]! - ay, e2z = T[q + 8]! - az, hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x, a = e1x * hx + e1y * hy + e1z * hz; if (Math.abs(a) < 1e-9) continue; const f = 1 / a, sx = o.x - ax, sy = o.y - ay, sz = o.z - az, U = f * (sx * hx + sy * hy + sz * hz); if (U < 0 || U > 1) continue; const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, V = f * (dx * qx + dy * qy + dz * qz); if (V < 0 || U + V > 1) continue; const t = f * (e2x * qx + e2y * qy + e2z * qz); if (t > min && t < best) best = t; } }
    return best;
  }
}
/** nearest point of triangle o to a point (Ericson) */
function closest(px: number, py: number, pz: number, T: number[], o: number, out: THREE.Vector3): void {
  const ax = T[o]!, ay = T[o + 1]!, az = T[o + 2]!, bx = T[o + 3]!, by = T[o + 4]!, bz = T[o + 5]!, cx = T[o + 6]!, cy = T[o + 7]!, cz = T[o + 8]!, abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az, apx = px - ax, apy = py - ay, apz = pz - az, d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz; if (d1 <= 0 && d2 <= 0) { out.set(ax, ay, az); return; }
  const bpx = px - bx, bpy = py - by, bpz = pz - bz, d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz; if (d3 >= 0 && d4 <= d3) { out.set(bx, by, bz); return; } const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); out.set(ax + abx * v, ay + aby * v, az + abz * v); return; }
  const cpx = px - cx, cpy = py - cy, cpz = pz - cz, d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz; if (d6 >= 0 && d5 <= d6) { out.set(cx, cy, cz); return; } const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); out.set(ax + acx * w, ay + acy * w, az + acz * w); return; }
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); out.set(bx + (cx - bx) * w, by + (cy - by) * w, bz + (cz - bz) * w); return; } const q = 1 / (va + vb + vc), v = vb * q, w = vc * q; out.set(ax + abx * v + acx * w, ay + aby * v + acy * w, az + abz * v + acz * w);
}
/** something solid that moves: the same sums, done in its own space */
export class Mover {
  readonly solids = new Solids(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); constructor(readonly mesh: THREE.Object3D, tris: ArrayLike<number>, private size: number) { this.solids.add(tris); }
  private near(p: THREE.Vector3): boolean { return this.mesh.visible && this.mesh.position.distanceToSquared(p) < this.size * this.size; }
  floor(x: number, z: number, y: number): number | null { if (!this.near(this.a.set(x, y, z))) return null; this.mesh.updateMatrixWorld(); this.mesh.worldToLocal(this.a); const h = this.solids.floor(this.a.x, this.a.z, this.a.y); return h === null ? null : this.mesh.localToWorld(this.a.setY(h)).y; }
  push(p: THREE.Vector3, up: number, r: number): THREE.Vector3 | null { if (!this.near(p)) return null; this.mesh.updateMatrixWorld(); const k = this.mesh.scale.x; this.a.set(p.x, p.y + up, p.z); this.mesh.worldToLocal(this.a); const n = this.solids.push(this.a, 0, r / k, true); if (!n) return null; this.b.copy(n).transformDirection(this.mesh.matrixWorld); this.mesh.localToWorld(this.a); p.set(this.a.x, this.a.y - up, this.a.z); return this.b; }
}
