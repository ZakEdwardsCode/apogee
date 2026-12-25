/** Thousands of placed rocks, shrubs and trees: one instanced mesh per variant and level of detail, refilled when the view moves. */
import * as THREE from 'three';
import type { Quality } from '@/core/contracts';
import type { Model } from './assets';
import { CONSOLE } from '@/render/console';
import { MELT } from './shared';
export interface Item { x: number; y: number; z: number; s: number; m: THREE.Matrix4; v: number }
interface Chunk { a: number; b: number; s: THREE.Sphere }
interface Kind { chunks: Chunk[]; smax: number; items: Item[]; pack: Float32Array; var: Uint16Array; meshes: THREE.InstancedMesh[][][]; dist: number[]; radius: number; cast: boolean; gone: Uint8Array | null }
const QK: Record<Quality, number> = { low: .5, medium: .75, high: 1, ultra: 1.4 };

/** how far past its hand-over a shape is still melting away, and room for the view to move before the next refill */
const REACH = CONSOLE ? 1 + MELT * 2 : 1, SLACK = CONSOLE ? 2 : 0;

export class Scatter {
  readonly group = new THREE.Group(); private kinds: Kind[] = []; private pos = new THREE.Vector3(1e9, 0, 0); private dir = new THREE.Vector3(); private tmp = new THREE.Vector3(); private fr = new THREE.Frustum(); private pm = new THREE.Matrix4(); private sp = new THREE.Sphere(); private q: Quality | '' = ''; private fov = 0;
  /** dist[i] = metres (per unit of instance scale) at which lod i hands over; the last one is the cull distance */
  add(model: Model, items: Item[], dist: number[], radius: number, o: { cast?: number; receive?: boolean } = {}): void {
    if (!items.length) return; const CS = 96, ck = (t: Item) => (Math.floor(t.x / CS) + 2048) * 4096 + Math.floor(t.z / CS) + 2048; items = items.slice().sort((a, b) => ck(a) - ck(b)); const chunks: Chunk[] = []; let smax = 0;
    for (let i = 0; i < items.length;) { const k = ck(items[i]!), bx = new THREE.Box3(); let j = i, sm = 0; for (; j < items.length && ck(items[j]!) === k; j++) { const t = items[j]!; bx.expandByPoint(new THREE.Vector3(t.x, t.y, t.z)); sm = Math.max(sm, t.s); } const s = bx.getBoundingSphere(new THREE.Sphere()); s.radius += radius * sm * 2 + 2; smax = Math.max(smax, sm); chunks.push({ a: i, b: j, s }); i = j; }
    const n = items.length, pack = new Float32Array(n * 16), va = new Uint16Array(n); items.forEach((t, i) => { t.m.toArray(pack, i * 16); va[i] = t.v % model.length; });
    const meshes = model.map((lods, v) => { const c = va.reduce((a, b) => a + (b === v ? 1 : 0), 0); return lods.map((parts, l) => parts.map(p => { let g = p.geometry; if (CONSOLE) { p.material.alphaToCoverage = true; const o = g; g = new THREE.BufferGeometry(); g.index = o.index; for (const [n, a] of Object.entries(o.attributes)) g.setAttribute(n, a); for (const q of o.groups) g.addGroup(q.start, q.count, q.materialIndex); const lod = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, c) * 2), 2); lod.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aLod', lod); } const m = new THREE.InstancedMesh(g, p.material, Math.max(1, c)); m.frustumCulled = false; m.castShadow = l < (o.cast ?? 2); m.receiveShadow = o.receive ?? true; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(m); return m; })); });
    this.kinds.push({ chunks, smax, items, pack, var: va, meshes, dist, radius, cast: true, gone: null });
  }
  /** leaves some plants and rocks out, to make room for buildings */
  hide(f: ((x: number, z: number) => boolean) | null): void { for (const k of this.kinds) k.gone = f ? Uint8Array.from(k.items, t => f(t.x, t.z) ? 1 : 0) : null; this.q = ''; }
  /** everything within `r` metres of the middle, in one middling shape, for the contact shade */
  standing(r: number): THREE.InstancedMesh[] {
    return this.kinds.flatMap(k => k.meshes.flatMap((v, vi) => { const at = k.items.flatMap((t, i) => k.var[i] === vi && !k.gone?.[i] && Math.abs(t.x) < r && Math.abs(t.z) < r ? [i] : []); if (!at.length) return []; return v[Math.min(1, v.length - 1)]!.map(p => { const m = new THREE.InstancedMesh(p.geometry, p.material, at.length); at.forEach((i, j) => (m.instanceMatrix.array as Float32Array).set(k.pack.subarray(i * 16, i * 16 + 16), j * 16)); return m; }); }));
  }
  update(cam: THREE.PerspectiveCamera, q: Quality): void {
    const d = cam.getWorldDirection(this.tmp); if (q === this.q && cam.fov === this.fov && cam.position.distanceToSquared(this.pos) < 2.2 && d.dot(this.dir) > .9945) return; this.q = q; this.fov = cam.fov; this.pos.copy(cam.position); this.dir.copy(d);
    this.fr.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const zoom = Math.max(1, 50 / cam.fov);
    for (const k of this.kinds) {
      const lodN = k.meshes[0]!.length, cnt = k.meshes.map(v => v.map(() => 0)), kq = QK[q] * zoom;
      const far = k.dist[lodN - 1]! * kq * k.smax * REACH + SLACK;
      for (const ch of k.chunks) { const cd = ch.s.center.distanceTo(this.pos); if (cd - ch.s.radius > far) continue; if (cd > 90 + ch.s.radius) { this.sp.center.copy(ch.s.center); this.sp.radius = ch.s.radius + cd * .11; if (!this.fr.intersectsSphere(this.sp)) continue; }
      for (let i = ch.a; i < ch.b; i++) {
        if (k.gone?.[i]) continue; const t = k.items[i]!, dx = t.x - this.pos.x, dy = t.y - this.pos.y, dz = t.z - this.pos.z, D = Math.sqrt(dx * dx + dy * dy + dz * dz), r = k.radius * t.s; let l = 0; while (l < lodN && D > k.dist[l]! * kq * t.s * REACH + SLACK) l++; if (l >= lodN) continue;
        if (D > 70 + r) { this.sp.center.set(t.x, t.y, t.z); this.sp.radius = r * 2 + 4 + D * .11; if (!this.fr.intersectsSphere(this.sp)) continue; }
        const v = k.var[i]!, c = cnt[v]!, o = i * 16;
        // while one shape melts into the next, both are there
        for (;;) { const j = c[l]!++; for (const m of k.meshes[v]![l]!) { const a = m.instanceMatrix.array as Float32Array; for (let e = 0; e < 16; e++) a[j * 16 + e] = k.pack[o + e]!; if (CONSOLE) { const b = m.geometry.attributes.aLod!.array as Float32Array; b[j * 2] = l ? k.dist[l - 1]! * kq * t.s : 0; b[j * 2 + 1] = k.dist[l]! * kq * t.s; } } if (!CONSOLE || l + 1 >= lodN || D < k.dist[l]! * kq * t.s - SLACK) break; l++; }
      } }
      k.meshes.forEach((v, vi) => v.forEach((parts, l) => parts.forEach(m => { m.count = cnt[vi]![l]!; m.visible = m.count > 0; if (m.count) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true; if (CONSOLE) { const b = m.geometry.attributes.aLod as THREE.InstancedBufferAttribute; b.clearUpdateRanges(); b.addUpdateRange(0, m.count * 2); b.needsUpdate = true; } } })));
    }
  }
  dispose(): void { for (const k of this.kinds) k.meshes.flat(2).forEach(m => m.dispose()); this.kinds = []; }
}
