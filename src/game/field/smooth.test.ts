/** Walking has to look the same whatever the frame rate does. Frames here take anything from 12 to 45 ms, as they do on a console. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Collider, IWorld } from '@/core/contracts';
import { FollowCamera } from '../camera/FollowCamera';
import type { Character, MoveState } from '../character/Character';
import type { Input } from '../input';
import { Solids } from './colliders';
import { Player } from './Player';

const hill = (x: number, z: number): number => 1.1 * Math.sin(x * 0.07) + 0.8 * Math.cos(z * 0.09) + 0.06 * Math.sin(x * 1.9 + z * 1.3);
const world = (h: (x: number, z: number) => number, colliders: Collider[] = []): IWorld => ({ site: 'coast', heightAt: h, isWater: () => false, normalAt: () => [0, 1, 0], colliders, launchSpots: [], spawn: { position: [0, 0, 0], heading: 0 } }) as unknown as IWorld;
const steps = (seed: number): (() => number) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return 0.012 + (s / 2147483647) * 0.033; }; };
type Stick = (t: number) => { x: number; y: number; run: boolean; look?: number };
interface Frame { t: number; dt: number; p: THREE.Vector3; cam: THREE.Vector3; look: THREE.Vector3; heading: number; speed: number }

function walk(seconds: number, dt: () => number, stick: Stick, h = hill, colliders: Collider[] = []): Frame[] {
  const w = world(h, colliders), solids = new Solids(w); let t = 0; const out: Frame[] = [];
  const ch = { group: new THREE.Group(), carrying: null, overhead: false, landed() {}, update(_: number, _s: MoveState) {} } as unknown as Character;
  const p = new Player(w, solids, ch), cam = new FollowCamera(solids); p.place(0, 0, 0); cam.reset(p, 0);
  const input = { move: (o: { x: number; y: number }) => { const s = stick(t); o.x = s.x; o.y = s.y; return o; }, get run() { return stick(t).run; }, look: (o: { x: number; y: number }) => { o.x = 0; o.y = 0; return o; }, zoom: () => 0, takeJump: () => false, lookIdle: 0 } as unknown as Input;
  while (t < seconds) { const d = Math.min(dt(), seconds - t + 1e-9); t += d; p.update(d, input, cam.yaw); const s = cam.update(d, p, input, 16 / 9, false); out.push({ t, dt: d, p: p.pos.clone(), cam: s.pos.clone(), look: s.target.clone(), heading: p.heading, speed: p.speed }); }
  return out;
}
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const rms = (v: number[]): number => { const m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); };
const flat = (): number => 0;

/** how far the figure slides about on the screen while running steadily, mm */
const wobble = (f: Frame[]): number => { const g = f.filter((q) => q.t > 2).map((q) => Math.hypot(q.p.x - q.cam.x, q.p.z - q.cam.z)); return (Math.max(...g) - Math.min(...g)) * 1000; };
/** unevenness of the camera's own speed, mm/s */
const surge = (f: Frame[]): number => rms(f.slice(1).map((q, i) => Math.hypot(q.cam.x - f[i]!.cam.x, q.cam.z - f[i]!.cam.z) / q.dt).slice(60)) * 1000;
/** biggest change in the camera's speed between frames once under way, per 60th of a second, m/s */
const kick = (f: Frame[]): number => { const v = f.slice(1).map((q, i) => ({ t: q.t, dt: q.dt, v: q.cam.clone().sub(f[i]!.cam).divideScalar(q.dt) })); return Math.max(...v.slice(1).map((q, i) => (q.t < 1.5 ? 0 : (q.v.distanceTo(v[i]!.v) / ((q.dt + v[i]!.dt) / 2)) / 60))); };
const at = (f: Frame[], t: number): THREE.Vector3 => { const i = f.findIndex((q) => q.t >= t), a = f[i - 1]!, b = f[i]!; return a.p.clone().lerp(b.p, (t - a.t) / (b.t - a.t)); };
/** how far a walk with uneven frames ends up from the same walk with perfect ones, mm */
const drift = (a: Frame[], b: Frame[]): number => { let m = 0; for (let t = 0.2; t < 7.8; t += 0.1) m = Math.max(m, at(a, t).distanceTo(at(b, t))); return m * 1000; };
/** sharpest change of turning speed between frames, per 60th of a second, rad/s */
const snap = (f: Frame[]): number => { const r = f.slice(1).map((q, i) => wrap(q.heading - f[i]!.heading) / q.dt); return Math.max(...r.slice(1).map((q, i) => Math.abs(q - r[i]!) / ((f[i + 2]!.dt + f[i + 1]!.dt) / 2) / 60)); };
/** sharpest speeding up or slowing down between frames, m/s */
const jolt = (f: Frame[]): number => Math.max(...f.slice(1).map((q, i) => Math.abs(q.speed - f[i]!.speed) / Math.max(1, q.dt / 0.0167)));

const run: Stick = () => ({ x: 0, y: 1, run: true });
/** round corners, slowing and speeding up, the way a thumb moves */
const route: Stick = (t) => { const a = 1.4 * Math.sin(t * 0.9), m = 0.6 + 0.4 * Math.cos(t * 0.7); return { x: m * Math.sin(a), y: m * Math.cos(a), run: true }; };
/** straight, sharp right, back on yourself, stop, off again */
const sharp: Stick = (t) => (t < 2 ? { x: 0, y: 1, run: true } : t < 3.5 ? { x: 1, y: 0.2, run: true } : t < 5 ? { x: -0.7, y: -0.7, run: false } : t < 6 ? { x: 0, y: 0, run: false } : { x: 0.5, y: 0.8, run: true });
export function measure(): Record<string, number> {
  const f = walk(8, steps(7), run, flat), r = walk(8, steps(11), route), best = walk(8, () => 1 / 480, route), z = walk(8, steps(11), sharp);
  const trees: Collider[] = Array.from({ length: 12 }, (_, i) => ({ type: 'cylinder', x: i % 2 ? 1.1 : -1.2, z: 4 + i * 2.6, radius: 0.35, y0: -5, y1: 9 }) as Collider);
  return { wobble: wobble(f), surge: surge(f), drift: drift(r, best), snap: snap(z), jolt: jolt(z), hills: kick(walk(8, steps(5), run)), trees: kick(walk(6, steps(3), run, flat, trees)) };
}
describe('walking on uneven frames', () => {
  it('stays smooth', () => {
    const m = measure(); console.log(Object.entries(m).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '));
    expect(m.wobble).toBeLessThan(2); // was 49 mm
    expect(m.surge).toBeLessThan(5); // was 306 mm/s
    expect(m.drift).toBeLessThan(100);
    expect(m.snap).toBeLessThan(4);
    expect(m.hills).toBeLessThan(0.1);
    expect(m.trees).toBeLessThan(0.05);
  });
});
