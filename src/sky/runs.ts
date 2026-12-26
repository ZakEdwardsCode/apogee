/** Hoop runs. Light a beacon and a line of hoops hangs in the air from it: ride up, then glide through them against the clock. Gold pays in things that are hard to find. */
import * as THREE from 'three';
import { hazy } from './air';
import type { Mat } from './craft';
import { ground } from './land';
import type { Beacon } from './world';
export interface Run { id: string; hoops: THREE.Vector3[]; aim: THREE.Vector3[]; gold: number; pay: Mat }
export const MEDAL = ['Gold', 'Silver', 'Bronze', 'Finished'] as const;
const N = 9, R = 17, PAY: Mat[] = ['alloy', 'glass', 'resin', 'copper'];
export class Runs {
  readonly group = new THREE.Group(); readonly list: Run[] = []; active: Run | null = null; at = 0; t = 0; private going = false; private mesh: THREE.Mesh[] = []; private burst = 0; private was = new THREE.Vector3(); onHoop: (i: number, n: number) => void = () => {}; onEnd: (r: Run, t: number, medal: number) => void = () => {}; private m: THREE.MeshStandardMaterial[];
  constructor(beacons: readonly Beacon[]) {
    beacons.forEach((b, i) => { let best: { h: THREE.Vector3[]; c: number } | null = null; for (let q = 0; q < 24; q++) { const a0 = q / 24 * 6.283, bend = (q % 2 ? 1 : -1) * (.11 + .05 * (i % 4)), h: THREE.Vector3[] = []; let a = a0, x = b.x + Math.sin(a) * 70, z = b.z + Math.cos(a) * 70, y = b.y + 215, low = 1e9; for (let k = 0; k < N; k++) { h.push(new THREE.Vector3(x, y, z)); low = Math.max(Math.abs(x), Math.abs(z)) > 4800 ? -1 : Math.min(low, y - Math.max(0, ground(x, z))); const L = 125 + 18 * Math.sin(k * 2 + i); a += bend * Math.sin(k * .9 + i) * 2.4; x += Math.sin(a) * L; z += Math.cos(a) * L; y -= L / 8.2 - (k % 3 === 1 ? 5 : 0); } if (low > (best?.c ?? 0)) best = { h, c: low }; } if (!best || best.c < 32) return; const h = best.h, aim = h.map((p, k) => (h[k + 1] ?? p).clone().sub(h[k + 1] ? p : h[k - 1]!).normalize()); let L = 215; for (let k = 1; k < h.length; k++) L += h[k]!.distanceTo(h[k - 1]!); this.list.push({ id: b.id, hoops: h, aim, gold: Math.round(L / 27 + 8), pay: PAY[i % PAY.length]! }); });
    const g = new THREE.TorusGeometry(R, .85, 14, 72), mk = (c: string, e: number): THREE.MeshStandardMaterial => hazy(new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: e, roughness: .45 })); this.m = [mk('#ff7a2a', .75), mk('#fff1d0', .35)]; for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(g, this.m[i ? 1 : 0]); m.visible = false; this.mesh.push(m); this.group.add(m); } }
  of(id: string): Run | undefined { return this.list.find(r => r.id === id); }
  start(r: Run): void { this.active = r; this.at = 0; this.t = 0; this.going = false; this.lay(); }
  stop(): void { this.active = null; for (const m of this.mesh) m.visible = false; }
  private lay(): void { const r = this.active!; this.mesh.forEach((m, i) => { const h = r.hoops[this.at + i]; m.visible = !!h; if (h) { m.position.copy(h); m.scale.setScalar(1); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), r.aim[this.at + i]!); } }); }
  get next(): THREE.Vector3 | null { return this.active?.hoops[this.at] ?? null; }
  update(dt: number, p: THREE.Vector3, flying: boolean, burning: boolean): void { const r = this.active; if (!r) { this.was.copy(p); return; } if (burning) this.going = true; if (this.going) this.t += dt; this.burst = Math.max(0, this.burst - dt * 2); this.mesh[0]!.scale.setScalar(1 + .04 * Math.sin(this.t * 5) + this.burst * .3);
    const h = r.hoops[this.at]!, a = r.aim[this.at]!, d0 = this.was.clone().sub(h).dot(a), d1 = p.clone().sub(h).dot(a); if (flying && d0 * d1 <= 0 && d0 !== d1) { const x = this.was.clone().lerp(p, d0 / (d0 - d1)); if (x.distanceTo(h) < R + 3) { this.at++; this.burst = 1; this.onHoop(this.at, r.hoops.length); if (this.at >= r.hoops.length) { const k = this.t / r.gold, medal = k <= 1 ? 0 : k <= 1.22 ? 1 : k <= 1.6 ? 2 : 3; this.stop(); this.onEnd(r, this.t, medal); } else this.lay(); } } this.was.copy(p); }
}
