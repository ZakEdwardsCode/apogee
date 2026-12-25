import * as THREE from 'three';
import type { SiteId } from '@/core/types';
import type { Meta } from './worker';
export const N = 1024, DN = 512, DTILE = 64, LEVELS = 5;
import { here } from '@/data/local';
export const ASSETS = `${import.meta.env.BASE_URL}assets/world/`;
/** circles where the ground is smoothed flat: x, z, inner radius, outer radius */
export type Pad = [number, number, number, number];
const ss = (a: number, b: number, x: number) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };

export class HeightField {
  meta!: Meta; pads: Pad[] = [];
  heights!: Float32Array; detail = new Float32Array(DN * DN); normals!: Uint16Array; detailHalf!: Uint16Array;
  private w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); private seq = 0; private wait = new Map<number, [(v: any) => void, (e: Error) => void]>();
  constructor(readonly site: SiteId) {
    this.w.onmessage = e => { const p = this.wait.get(e.data.id); if (!p) return; this.wait.delete(e.data.id); if (e.data.error) p[1](new Error(e.data.error)); else p[0](e.data); };
    this.w.onerror = e => { for (const p of this.wait.values()) p[1](new Error(e.message)); this.wait.clear(); };
  }
  call<T>(op: string, extra: object = {}): Promise<T> { const id = ++this.seq; return new Promise<T>((res, rej) => { this.wait.set(id, [res, rej]); this.w.postMessage({ id, op, site: this.site, base: new URL(ASSETS, location.href).href, here, ...extra }); }); }
  async load(): Promise<void> {
    const r = await this.call<{ heights: Float32Array; normals: Uint16Array; detail: Uint16Array; meta: Meta }>('heights');
    this.heights = r.heights; this.normals = r.normals; this.detailHalf = r.detail; this.meta = r.meta; for (let i = 0; i < DN * DN; i++) this.detail[i] = THREE.DataUtils.fromHalfFloat(r.detail[i * 4]!);
  }
  dispose(): void { this.w.terminate(); this.wait.clear(); }

  /** cubic B-spline over one level (the vertex shader does exactly the same) */
  private lev(l: number, x: number, z: number): number {
    const hf = this.meta.half[l]!, k = N / (2 * hf), u = (x + hf) * k - .5, v = (z + hf) * k - .5, iu = Math.floor(u), iv = Math.floor(v), f = u - iu, g = v - iv, H = this.heights, o = l * N * N, m = N - 1;
    const f2 = f * f, f3 = f2 * f, w0 = (1 - 3 * f + 3 * f2 - f3) / 6, w1 = (4 - 6 * f2 + 3 * f3) / 6, w3 = f3 / 6, w2 = 1 - w0 - w1 - w3;
    const c = (i: number) => (i < 0 ? 0 : i > m ? m : i), x0 = c(iu - 1), x1 = c(iu), x2 = c(iu + 1), x3 = c(iu + 2);
    const row = (j: number) => { const r = o + c(j) * N; return H[r + x0]! * w0 + H[r + x1]! * w1 + H[r + x2]! * w2 + H[r + x3]! * w3; };
    const g2 = g * g, g3 = g2 * g; return row(iv - 1) * (1 - 3 * g + 3 * g2 - g3) / 6 + row(iv) * (4 - 6 * g2 + 3 * g3) / 6 + row(iv + 2) * g3 / 6 + row(iv + 1) * (1 + 3 * g + 3 * g2 - 3 * g3) / 6;
  }
  /** broad ground without the centimetre detail */
  base(x: number, z: number): number {
    const e = Math.max(Math.abs(x), Math.abs(z));
    for (let l = 0; l < LEVELS - 1; l++) { const w = 1 - ss(.86, .97, e / this.meta.half[l]!); if (w >= 1) return this.lev(l, x, z); if (w > 0) { const a = this.lev(l + 1, x, z); return a + (this.lev(l, x, z) - a) * w; } }
    return this.lev(LEVELS - 1, x, z);
  }
  detailAt(x: number, z: number): number {
    const u = x * DN / DTILE, v = z * DN / DTILE, iu = Math.floor(u), iv = Math.floor(v), f = u - iu, g = v - iv, m = DN - 1, D = this.detail, a = (iv & m) * DN, b = ((iv + 1) & m) * DN, c = iu & m, d = (iu + 1) & m;
    let k = 1; for (const p of this.pads) k = Math.min(k, ss(p[2], p[3], Math.hypot(x - p[0], z - p[1])));
    return ((D[a + c]! * (1 - f) + D[a + d]! * f) * (1 - g) + (D[b + c]! * (1 - f) + D[b + d]! * f) * g) * k;
  }
  heightAt(x: number, z: number): number { return this.base(x, z) + (Math.abs(x) < 3000 && Math.abs(z) < 3000 ? this.detailAt(x, z) : 0); }
  normalAt(x: number, z: number, out = new THREE.Vector3(), e = .35): THREE.Vector3 { return out.set(this.heightAt(x - e, z) - this.heightAt(x + e, z), 2 * e, this.heightAt(x, z - e) - this.heightAt(x, z + e)).normalize(); }
}
