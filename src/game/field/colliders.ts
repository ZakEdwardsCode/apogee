/** Colliders in a coarse grid: who is in the way, what can be stood on, what blocks the camera. */
import * as THREE from 'three';
import type { Collider, IWorld } from '@/core/contracts';

const CELL = 8; const key = (i: number, j: number): number => (i + 4096) * 8192 + (j + 4096);
export class Solids {
  private grid = new Map<number, Collider[]>(); private empty: Collider[] = [];
  /** anything we add ourselves, such as the planted rail */
  readonly extra: Collider[] = [];
  /** things the camera should not be inside, though people may lean over them */
  readonly soft: Collider[] = [];
  constructor(readonly world: IWorld) { this.refresh(); }
  /** after the world has gained or lost something solid */
  refresh(): void {
    this.grid.clear(); const { world } = this;
    for (const c of world.colliders) {
      const r = c.type === 'cylinder' ? c.radius : Math.hypot(c.hx, c.hz);
      for (let i = Math.floor((c.x - r) / CELL); i <= Math.floor((c.x + r) / CELL); i++) for (let j = Math.floor((c.z - r) / CELL); j <= Math.floor((c.z + r) / CELL); j++) { const k = key(i, j); const l = this.grid.get(k); if (l) l.push(c); else this.grid.set(k, [c]); }
    }
  }
  at(x: number, z: number): Collider[] { return this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? this.empty; }

  /** ground including any low platform the player could be standing on */
  groundAt(x: number, z: number, feet: number, step = 0.42): number {
    let h = this.world.heightAt(x, z);
    for (const c of this.at(x, z)) if (c.y1 <= feet + step && c.y1 > h && inside(c, x, z, 0)) h = c.y1;
    return h;
  }
  /** pushes a circle out of anything taller than a step */
  push(p: THREE.Vector3, r: number, step = 0.42, height = 1.7): boolean {
    let hit = false; const cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL);
    const one = (c: Collider): void => {
      if (c.y1 <= p.y + step || c.y0 >= p.y + height) return;
      if (c.type === 'cylinder') { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.radius + r; if (d < m) { const k = d > 1e-4 ? m / d : 0; p.x = c.x + (k ? dx * k : m); p.z = c.z + dz * k; hit = true; } return; }
      const [lx, lz] = local(c, p.x, p.z); const qx = Math.max(-c.hx, Math.min(c.hx, lx)), qz = Math.max(-c.hz, Math.min(c.hz, lz)); let ox = lx - qx, oz = lz - qz; const d = Math.hypot(ox, oz);
      if (d >= r) return; let nx = lx, nz = lz;
      if (d < 1e-5) { const ex = c.hx - Math.abs(lx), ez = c.hz - Math.abs(lz); if (ex < ez) nx = Math.sign(lx || 1) * (c.hx + r); else nz = Math.sign(lz || 1) * (c.hz + r); } else { ox *= r / d; oz *= r / d; nx = qx + ox; nz = qz + oz; }
      const co = Math.cos(c.rotation), s = Math.sin(c.rotation); p.x = c.x + nx * co + nz * s; p.z = c.z - nx * s + nz * co; hit = true;
    };
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const c of this.grid.get(key(cx + i, cz + j)) ?? this.empty) one(c);
    for (const c of this.extra) one(c); return hit;
  }
  /** is there room for a circle here? */
  clear(x: number, z: number, r: number): boolean {
    const n = Math.ceil(r / CELL) + 1, cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const c of this.grid.get(key(cx + i, cz + j)) ?? this.empty) if (c.y1 - this.world.heightAt(x, z) > 0.12 && inside(c, x, z, r)) return false;
    return true;
  }
  /** first distance along a ray blocked by ground or something solid, or max. Posts no thicker than `thin` are looked past. The answer is exact to a centimetre, so nothing leaning on it moves in jumps */
  cast(o: THREE.Vector3, d: THREE.Vector3, max: number, r = 0.22, thin = 0.2): number {
    const n = Math.max(6, Math.ceil(max / 0.45)); for (let i = 1; i <= n; i++) { const t = (i / n) * max; if (!this.blocked(o, d, t, r, thin)) continue; let a = t - max / n, b = t; while (b - a > 0.008) { const m = (a + b) / 2; if (this.blocked(o, d, m, r, thin)) b = m; else a = m; } return a; }
    return max;
  }
  private blocked(o: THREE.Vector3, d: THREE.Vector3, t: number, r: number, thin: number): boolean {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (y < this.world.heightAt(x, z) + r) return true;
    for (const c of this.soft) if (y > c.y0 - r && y < c.y1 + r && inside(c, x, z, r)) return true;
    for (const c of this.at(x, z)) if (y > c.y0 - r && y < c.y1 + r && (c.type === 'box' || c.radius > thin) && inside(c, x, z, r)) return true; return false;
  }
}
function local(c: Extract<Collider, { type: 'box' }>, x: number, z: number): [number, number] { const dx = x - c.x, dz = z - c.z, co = Math.cos(c.rotation), s = Math.sin(c.rotation); return [dx * co - dz * s, dx * s + dz * co]; }
function inside(c: Collider, x: number, z: number, r: number): boolean {
  if (c.type === 'cylinder') return Math.hypot(x - c.x, z - c.z) < c.radius + r;
  const [a, b] = local(c, x, z); return Math.abs(a) < c.hx + r && Math.abs(b) < c.hz + r;
}
