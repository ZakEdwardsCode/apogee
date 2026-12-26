/**
 * Pelican Key's garden: the fence, the gates, the beds, the pond under the rocks and the lookout. The ground itself (banks, paths,
 * pond bowl, terrace) is baked by tools/world/bake_terrain.py, which holds the same FENCE, PATHS, ISLES, POND and LOOK.
 */
import * as THREE from 'three';
import type { Collider } from '@/core/contracts';
import { isXbox } from '@/render/guard';
import type { Bag, Model } from './assets';
import type { Deck } from './dress';
import { at, bar, cyl, Kit, rbox, uvBox } from './kit';
import type { Item, Scatter } from './scatter';
import { patch, propMaterial, type Shared } from './shared';
import { bananaModel, bougainvillea, hedgeModel, rng, treeFernModel } from './trees';

type P2 = readonly [number, number];
const FENCE: P2[] = [[0, -39], [-16, -37.5], [-31, -31], [-36, -20], [-37, -2], [-36.5, 34], [-32, 45], [-16, 49.5], [8, 51], [24, 48.5], [34, 41], [33.5, 20], [36.5, 0], [36, -28], [22, -36]];
/** x, z, half width of the opening */
const GATES: [number, number, number][] = [[0, -39, 1.9], [-36.8, 8, 1.7], [36.7, -2, 1.7], [-12, 50, 1.4]];
const PATHS: P2[][] = [[[-12, 50], [-12.6, 40], [-13.4, 31], [-12.8, 22], [-14.4, 14.6]], [[-12.8, 24], [-4, 26.6], [6, 25.4], [14, 22.5], [18.8, 15], [18.6, 5], [13, -1.6], [6.4, -9], [7, -15], [10.2, -22], [7, -33], [0, -40]], [[-14.4, 14.6], [-20, 17.4], [-28, 16], [-33, 10.6], [-37, 8]], [[18.7, 9], [27, 5], [31, -1], [37, -2]]];
const ISLES: [number, number, number, number][] = [[-19.5, 32.5, 3.6, 0.9], [15.6, 30.6, 3, 0.75], [-7.4, 17.4, 2.4, 0.55], [-26, -2.4, 3, 0.7], [24.6, 14, 3.2, 0.85], [20.5, -4.4, 2.5, 0.6], [-19.5, -23, 3, 0.6], [8.6, 42.6, 2.2, 0.5]];
export const POND = { x: 25, z: 37.4, rx: 5.4, rz: 4.6, y: -.17 }, LOOK = { x: -12, z: 62.5, r: 4.6, y: 3 };
/** nothing tall grows where it would hide the garden from the lookout, or lean over the fence */
export const view = (x: number, z: number) => (Math.abs(x - LOOK.x) < 6 + (LOOK.z - z) * .35 && z > 44 && z < LOOK.z + 5) || inside(x, z) > -3.4;

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function along(x: number, z: number, l: P2[], closed = false): number { let d = 1e9; for (let i = 0; i < l.length - (closed ? 0 : 1); i++) { const a = l[i]!, b = l[(i + 1) % l.length]!, ux = b[0] - a[0], uz = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * ux + (z - a[1]) * uz) / (ux * ux + uz * uz))); d = Math.min(d, Math.hypot(x - a[0] - ux * t, z - a[1] - uz * t)); } return d; }
/** metres in from the fence; below zero is outside */
export function inside(x: number, z: number): number { let m = false; for (let i = 0; i < FENCE.length; i++) { const a = FENCE[i]!, b = FENCE[(i + 1) % FENCE.length]!; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) m = !m; } const d = along(x, z, FENCE, true); return m ? d : -d; }
const pathAt = (x: number, z: number) => Math.min(...PATHS.map(p => along(x, z, p)));
const gateAt = (x: number, z: number) => Math.min(...GATES.map(g => Math.hypot(x - g[0], z - g[1]) - g[2] - 1.4));
/** metres behind the front of a retaining wall; below zero is lawn (the same sum as raised() in the baker) */
function raised(x: number, z: number): number {
  const f = inside(x, z); if (f < -3) return -9; const gt = Math.min(...GATES.map((g, i) => Math.hypot(x - g[0], z - g[1]) - [4, 3.5, 3.5, 3][i]!));
  const a = Math.max((z < -24 ? 4.6 : 6.4) - f + .5 * Math.sin(x * .33 + z * .27), Math.min(1.8 - Math.abs(z + 11.2), Math.max(-4.4 - x, x - 10.2)));
  return Math.min(a, pathAt(x, z) - 1.7, gt - .6, (Math.hypot((x - POND.x) / POND.rx, (z - POND.z) / POND.rz) - 1.25) * 5);
}
const TERRACE = 1.15;
/** how much of a planted bed this is, 0..1 */
function bed(x: number, z: number, f: number): number { let b = f > .3 ? ss(.35, .8, raised(x, z)) : 0; for (const [a, c, r] of ISLES) b = Math.max(b, ss(r, r - .7, Math.hypot(x - a, z - c))); return b; }
export interface Plot { sh: Shared; bag: Bag; group: THREE.Group; sc: Scatter; G: (x: number, z: number) => number; colliders: Collider[]; decks: Deck[]; furniture: THREE.Group; busy: (x: number, z: number) => boolean; lake: (L: { x: number; z: number; rx: number; rz: number; y: number }) => void }

export async function garden(o: Plot): Promise<void> {
  const hd = isXbox() ? '_hd' : '';   // the console has the big pictures on its own disk
  const { bag, sc, G, colliders, furniture } = o, r = rng(404), Y = new THREE.Vector3(0, 1, 0), S = { cast: 0 };
  const item = (x: number, z: number, s: number, yaw: number, v: number, sink = 0, y = G(x, z), tall = 1): Item => ({ x, y, z, s, v, m: new THREE.Matrix4().compose(new THREE.Vector3(x, y - sink * s, z), new THREE.Quaternion().setFromAxisAngle(Y, yaw), new THREE.Vector3(s, s * tall, s)) });
  const drum = (x: number, z: number, radius: number, h: number) => colliders.push({ type: 'cylinder', x, z, radius, y0: G(x, z) - 1, y1: G(x, z) + h });
  const wall = (x: number, z: number, hx: number, hz: number, rotation: number, h: number) => colliders.push({ type: 'box', x, z, hx, hz, rotation, y0: G(x, z) - 1, y1: G(x, z) + h });
  const [plank, post, banana, hedge, vine, tfern, big, round, shrub, fern, faceA, faceB] = await Promise.all([bag.pbr('weathered_planks', { tint: '#ffe9c9', gain: 5.2 }), bag.pbr('rough_wood', { tint: '#ecd0a8', gain: 3.4 }), bananaModel(bag), hedgeModel(bag), bougainvillea(bag), treeFernModel(bag),
    bag.model('anthurium_botany_01', { leaf: { sway: .03, translucent: .5, up: .3, fill: 0 }, gain: 1.7 }), bag.model('calathea_orbifolia_01', { leaf: { sway: .03, translucent: .5, up: .3, fill: 0 }, gain: 1.9 }), bag.model('pachira_aquatica_01', { leaf: { sway: .02, translucent: .5, up: .3, fill: 0 }, gain: 1.8 }), bag.model('fern_02', { leaf: { sway: .03, up: .4, fill: 0 }, gain: 1.3 }),
    bag.model('rock_face_01' + hd, { gain: 1.9, grey: .25 }), bag.model('rock_face_02' + hd, { gain: 1.9, grey: .25 })]);
  const k = new Kit(bag), flat = new Kit(bag);

  // -- the fence: tall boards all the way round, standing on the terrace, and again along the bank that crosses the garden
  const hedges: Item[] = [], vines: Item[] = [], open = (x: number, z: number) => GATES.some(g => Math.hypot(x - g[0], z - g[1]) < g[2] + .1);
  const boards = (a: P2, b: P2, i: number, hedged: number): void => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 2)), w = L / n, ry = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    for (let j = 0; j < n; j++) {
      const t = (j + .5) / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; if (open(x, z) || Math.hypot(x - 31, z - 44.2) < 3.6) continue; let nx = -Math.sin(ry), nz = -Math.cos(ry); if (inside(x + nx, z + nz) < 0) { nx = -nx; nz = -nz; } const y = G(x + nx * .8, z + nz * .8) - .05, M = at(x, y, z, ry);
      for (let q = 0; q < 8; q++) { const h = 2.06 + (r() - .5) * .10; k.add(plank, uvBox(new THREE.BoxGeometry(w / 8 - .012, h, .026), 1.5, 'y'), at(-w / 2 + (q + .5) * w / 8, h / 2 + .03, (q & 1) * .02, 0, 0, (r() - .5) * .012).premultiply(M)); }
      for (const h of [.4, 1.7]) for (const s of [-.05, .07]) k.add(post, uvBox(new THREE.BoxGeometry(w, .10, .035), 1.2, 'x'), at(0, h, s).premultiply(M)); k.add(post, uvBox(new THREE.BoxGeometry(.13, 2.5, .13), 1.2, 'y'), at(-w / 2, 1.02, 0).premultiply(M)); colliders.push({ type: 'box', x, z, hx: w / 2, hz: .09, rotation: ry, y0: y - 1, y1: y + 2.1 });
      if (j % 6 === (i * 2) % 6) vines.push(item(x + nx * .25, z + nz * .25, 1.15 + r() * .35, ry, i + j, .1, y + 1.0, 1.25)); else if (Math.sin(x * .19 + z * .27) > -.35 || hedged) hedges.push(item(x + nx * .95, z + nz * .95, 1.0 + r() * .3, ry, i * 5 + (j >> 2), .02));
    }
  };
  FENCE.forEach((a, i) => boards(a, FENCE[(i + 1) % FENCE.length]!, i, 0)); boards([-32, -11.2], [-6.2, -11.2], 3, 1); boards([11.8, -11.2], [34, -11.2], 4, 1);
  for (const [x, z, s] of [[-5.3, -11.2, 1.3], [11, -11.2, 1.3], [-5.6, -9.9, 1], [11.4, -9.9, 1]] as const) vines.push(item(x, z, s, r() * 6, x > 0 ? 1 : 0, .02));

  // -- dry-stone walls wherever the lawn meets a terrace: walk the edge of raised() cell by cell
  const wallStone = await bag.pbr('concrete_pavement', { tint: '#efe4cc', bump: 1.8, gain: 2.5 });
  { const W = 1.1, T = .12, X0 = -40, Z0 = -44, nx = 74, nz = 90, F = Array.from({ length: (nx + 1) * (nz + 1) }, (_, i) => raised(X0 + i % (nx + 1) * W, Z0 + Math.floor(i / (nx + 1)) * W) - T);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => [X0 + a! * W, Z0 + b! * W, F[b! * (nx + 1) + a!]!] as const), pts: P2[] = [];
      for (let e = 0; e < 4; e++) { const a = q[e]!, b = q[(e + 1) & 3]!; if ((a[2] > 0) !== (b[2] > 0)) { const t = a[2] / (a[2] - b[2]); pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } }
      for (let e = 0; e + 1 < pts.length; e += 2) { const [a, b] = [pts[e]!, pts[e + 1]!], x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ry = Math.atan2(-(b[1] - a[1]), b[0] - a[0]); if (inside(x, z) < .3 || L < .05) continue; const top = TERRACE + .12;
        for (let c = 0; c < 3; c++) k.add(wallStone, uvBox(new THREE.BoxGeometry(L + .10 + r() * .1, top / 3 + .12 - .015, .38 + r() * .07), .9), at(x + (r() - .5) * .04, (c + .5) * top / 3 - .06, z + (r() - .5) * .04, ry + (r() - .5) * .05)); k.add(wallStone, uvBox(new THREE.BoxGeometry(L + .16, .08, .54), .9), at(x, top + .03, z, ry)); colliders.push({ type: 'box', x, z, hx: L / 2 + .06, hz: .22, rotation: ry, y0: -1, y1: top + .08 }); }
    } }
  for (const [gx, gz, w] of GATES) {   // a timber arch over each way out
    const ry = Math.abs(gx) > 30 ? Math.PI / 2 : 0, M = at(gx, G(gx, gz), gz, ry), p = (g: THREE.BufferGeometry, m: THREE.Matrix4, al: 'x' | 'y' | 'z') => k.add(post, uvBox(g, 1.2, al), m.premultiply(M)); for (const s of [-1, 1]) { for (const d of [-.35, .35]) p(new THREE.BoxGeometry(.14, 2.9, .14), at(s * w, 1.2, d), 'y'); const c = Math.cos(ry), n = Math.sin(ry); drum(gx + s * w * c, gz - s * w * n, .16, 2.6); }
    for (const d of [-.35, .35]) p(new THREE.BoxGeometry(w * 2 + .9, .16, .09), at(0, 2.66, d), 'x'); for (let j = 0; j < 9; j++) p(new THREE.BoxGeometry(.07, .09, 1.25), at(-w + j * w / 4, 2.78, 0), 'z');
    for (const s of [-1, 1]) hedges.push(item(gx + s * w * Math.cos(ry), gz - s * w * Math.sin(ry), .62, ry + 1.57, 1, -1.9, undefined, 1.1));
  }
  sc.add(hedge, hedges, [14, 140], 1.4, S);

  // -- what grows in the beds: tall at the back, broad leaves in the middle, ferns and flowers at the front
  const lists: Record<'banana' | 'tfern' | 'shrub' | 'big' | 'round' | 'fern', Item[]> = { banana: [], tfern: [], shrub: [], big: [], round: [], fern: [] }, taken: [number, number, number][] = [[29.6, 43, 7], [27.5, 41, 5]];
  const free = (x: number, z: number, d: number, keep = d) => { for (const t of taken) if (Math.hypot(x - t[0], z - t[1]) < d * .5 + t[2] * .5) return false; taken.push([x, z, keep]); return true; };
  /** the view over your shoulder as you start: nothing taller than a knee */
  const low = (x: number, z: number) => Math.abs(x) < 9 && z > 40 && z < 48;
  const sow = (n: number, d: number, keep: number, ok: (f: number, b: number, x: number, z: number) => boolean, put: (x: number, z: number, f: number) => void) => { for (let i = 0; i < n; i++) { const x = -38 + r() * 77, z = -40 + r() * 93, f = inside(x, z); if (f < 1.5) continue; const b = bed(x, z, f); if (b < .5 || o.busy(x, z) || !ok(f, b, x, z) || !free(x, z, d, keep)) continue; put(x, z, f); } };
  const cross = (z: number) => Math.abs(z + 11.2) < 1.7, top = (x: number, z: number) => raised(x, z) + (cross(z) ? .7 : 0), clearOf = (x: number, z: number) => !low(x, z) && !(Math.abs(x - 3) < 9 && z > -14 && z < 40);   // the launch pad is always in sight
  for (const [i, [x, z, R]] of ISLES.entries()) { if (low(x, z)) continue; if (i % 3 === 2) lists.shrub.push(item(x, z, 1.7, r() * 6, 0, .02)); else if (i % 3 === 0) lists.tfern.push(item(x, z, 1.05, r() * 6, i, .02)); else lists.banana.push(item(x, z, 1.05, r() * 6, 1, .02)); taken.push([x, z, 1.2]); vines.push(item(x + R * .35, z - R * .3, .75, r() * 6, i, .05)); taken.push([x + R * .35, z - R * .3, 1.4]); }
  for (const [i, x] of [-15.5, -13, -8.6, -6.9, 12.6, 14.4, 18, 24.5].entries()) { (i % 3 === 1 ? lists.tfern : lists.banana).push(item(x, -11.6 - (i & 1) * .5, i % 3 === 1 ? 1.35 : 1.45, i * 1.7, i, .02)); taken.push([x, -11.8, 1.2]); }
  sow(3200, 5.4, 1.2, (f, _, x, z) => top(x, z) > 1.6 && (f < 4.6 || cross(z)) && clearOf(x, z), (x, z) => lists.tfern.push(item(x, z, .95 + r() * .45, r() * 6.3, (r() * 9) | 0, .02)));
  sow(3200, 3.9, 1.2, (f, _, x, z) => top(x, z) > 1.4 && (f < 5 || cross(z)) && clearOf(x, z), (x, z) => lists.banana.push(item(x, z, 1.05 + r() * .5, r() * 6.3, (r() * 9) | 0, .02)));
  sow(3000, 3.6, 1, (_, b, x, z) => top(x, z) > 1.2 && b > .8 && clearOf(x, z), (x, z) => { const s = 1.15 + r() * .8; lists.shrub.push(item(x, z, s, r() * 6.3, 0, .02)); });
  sow(9000, 1.6, 1.2, (_, b, x, z) => b > .7 && (raised(x, z) < 0 || raised(x, z) > 1.5), (x, z) => lists.big.push(item(x, z, 1.7 + r() * .9, r() * 6.3, (r() * 9) | 0, .01)));
  sow(9000, 1.0, .85, (_, b) => b > .6, (x, z) => lists.round.push(item(x, z, 1.9 + r() * 1.0, r() * 6.3, (r() * 9) | 0, .01))); sow(6000, .95, .8, (_, b) => b > .5, (x, z) => lists.fern.push(item(x, z, .8 + r() * .5, r() * 6.3, (r() * 9) | 0, .02)));
  for (const l of [lists.banana, lists.tfern, lists.shrub]) for (const t of l) drum(t.x, t.z, .16 * t.s, 1.6);
  // more of the same on the banks outside, so the fence stands in front of green
  for (let i = 0; i < 2600; i++) { const a = r() * 6.283, d = 30 + r() * 42, x = Math.cos(a) * d, z = 8 + Math.sin(a) * d * 1.15, f = inside(x, z); if (f > -1.3 || f < -15 || (z < -24 && Math.abs(x - 3 * Math.max(0, -z - 40) / 16) < 3.4) || o.busy(x, z) || Math.hypot(x - LOOK.x, z - LOOK.z) < LOOK.r + 1.5 || (Math.abs(x - LOOK.x) < 3 && z < LOOK.z) || gateAt(x, z) < 1.2 || (Math.abs(z - 8) < 9 && x < -36) || (Math.abs(z - 2) < 7 && x > 36)) continue; const q = r(); if (!free(x, z, q < .45 ? 3 : 2.3)) continue; (q < .45 ? lists.banana : lists.shrub).push(item(x, z, (q < .45 ? 1.2 : 1.7) + r() * .8, r() * 6.3, (r() * 9) | 0, .03)); }

  // the steep slope behind the pond catches the low sun: cover it well
  for (let i = 0; i < 700; i++) { const x = 6 + r() * 20, z = 49 + r() * 12, f = inside(x, z), q = r(); if (f > -1.2 || Math.hypot(x - 29, z - 45) < 6 || !free(x, z, 1.7)) continue; if (q < .4) lists.tfern.push(item(x, z, .9 + r() * .6, r() * 6.3, i, .05)); else if (q < .75) lists.banana.push(item(x, z, 1 + r() * .7, r() * 6.3, i, .03)); else vines.push(item(x, z, 1.5 + r() * .7, r() * 6.3, i, .15)); }

  // -- stone edging along the paths and round the pond
  const edge: Item[] = [], rock = (x: number, z: number, s: number) => edge.push(item(x, z, s, r() * 6.3, (r() * 4) | 0, .28));
  for (const p of PATHS) for (let i = 0; i < p.length - 1; i++) { const a = p[i]!, b = p[i + 1]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L; for (let d = 0; d < L; d += .52) for (const s of [-1, 1]) { const x = a[0] + (b[0] - a[0]) * d / L + nx * s * 1.16 + (r() - .5) * .1, z = a[1] + (b[1] - a[1]) * d / L + nz * s * 1.16 + (r() - .5) * .1; if (pathAt(x, z) < 1.02 || inside(x, z) < .3) continue; rock(x, z, .30 + r() * .16); } }
  for (let i = 0; i < 46; i++) { const a = i / 46 * 6.283, x = POND.x + Math.cos(a) * POND.rx * 1.02, z = POND.z + Math.sin(a) * POND.rz * 1.02; edge.push(item(x, z, .6 + r() * .55, r() * 6.3, i, .22, .02)); }
  const small = pebbles(bag, faceB); sc.add(small, edge, [30, 160], .4, S); colliders.push({ type: 'cylinder', x: POND.x, z: POND.z, radius: POND.rz * 1.03, y0: -2, y1: .75 });

  // -- the rocks: a fall into the pond, and outcrops along the bank. The scans face +z
  const A: Item[] = [], B: Item[] = [], crag = (l: Item[], x: number, z: number, s: number, tx: number, tz: number, y: number) => { l.push(item(x, z, s, Math.atan2(tx - x, tz - z), 0, 0, y)); };
  crag(A, 31.0, 45.0, 1.42, 24.8, 37.2, -.5); crag(B, 26.6, 47.6, 1.5, 24.5, 38, -.4); crag(B, 34.4, 40.8, 1.5, 25, 37, -.4); crag(A, 33.6, 48.6, 1.9, 24, 37, .6); crag(A, 38, 48, 2.1, 24, 37, 1.6);
  crag(A, 6, 57, 1.5, 4, 30, .2); crag(B, -24, 54, 2.2, -14, 30, .1); crag(A, -40, 41, 1.7, -14, 26, -.2); crag(B, -41.5, 24, 2.1, -10, 22, .1); crag(A, 39.5, 33, 1.5, 12, 26, -.2); crag(B, -41, -9, 1.7, -10, -8, -.3);
  sc.add(faceA, A, [22, 400], 4, { cast: 1 }); sc.add(faceB, B, [18, 340], 2.6, { cast: 1 }); drum(31.0, 45, 2.9, 6); drum(27, 47.8, 1.9, 5); drum(34.2, 41.2, 1.9, 5);
  o.lake(POND); waterfall(o);

  // -- the lookout: steps up the bank, a paved terrace, a bench
  const slab = await bag.pbr('concrete_pavement', { tint: '#e6dccb', bump: 1.2 }), N = 15, z0 = 51.2, z1 = 57.8; for (let i = 0; i < N; i++) { const h = (i + 1) / N * LOOK.y + .02, z = z0 + (z1 - z0) * (i + .5) / N, d = (z1 - z0) / N; k.add(slab, rbox(2.3 + (r() - .5) * .1, .5, d + .10, .03, 1), at(LOOK.x, h - .25, z, (r() - .5) * .02), 1.5); o.decks.push({ x: LOOK.x, z, hx: 1.15, hz: d / 2 + .02, y: h }); }
  for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) k.add(post, uvBox(cyl(.045, .05, 1, 8), 1.2, 'y'), at(LOOK.x + s * 1.35, G(LOOK.x + s * 1.35, z0 + i * 2.1) + .45, z0 + i * 2.1)); k.add(post, uvBox(bar([LOOK.x + s * 1.35, .95, z0], [LOOK.x + s * 1.35, LOOK.y + .92, z0 + 6.3], .04, 8), 1.2, 'z')); }
  for (let i = 0; i < 40; i++) { const a = i * 2.39996, R = Math.sqrt(i / 40) * (LOOK.r - 1.1), x = LOOK.x + Math.cos(a) * R, z = LOOK.z + Math.sin(a) * R; k.add(slab, cyl(.36 + r() * .1, .34 + r() * .1, .08, 7), at(x, G(x, z) + .0, z, r() * 3), 1.4); }
  { const M = at(LOOK.x, G(LOOK.x, LOOK.z + 1.8), LOOK.z + 1.8, 0), p = (g: THREE.BufferGeometry, m: THREE.Matrix4) => k.add(plank, uvBox(g, 1.5, 'x'), m.premultiply(M)); for (let i = 0; i < 3; i++) p(rbox(1.9, .04, .14, .01, 1), at(0, .46, -.17 + i * .16)); for (let i = 0; i < 2; i++) p(rbox(1.9, .13, .035, .01, 1), at(0, .68 + i * .18, .25, 0, .12)); for (const s of [-.8, .8]) k.add(post, uvBox(rbox(.08, .92, .08, .01, 1), 1.2, 'y'), at(s, .4, .24).premultiply(M)).add(post, uvBox(rbox(.08, .46, .08, .01, 1), 1.2, 'y'), at(s, .22, -.2).premultiply(M)); wall(LOOK.x, LOOK.z + 1.8, 1, .3, 0, .9); }

  // -- raised beds, stepping stones and a pergola, all within a short walk of where you start
  { const soil = bag.paint('#4a3322', .95); for (const [x, z] of [[-9, 34.2], [-9, 30.4], [10.4, 36.6], [10.4, 32.8]] as const) { const y = G(x, z), M = at(x, y, z), p = (m: THREE.Material, g: THREE.BufferGeometry, t: THREE.Matrix4, al: 'x' | 'z') => k.add(m, uvBox(g, 1.5, al), t.premultiply(M)); for (const s of [-1, 1]) for (const h of [.13, .39]) { p(plank, new THREE.BoxGeometry(.05, .25, 2.9), at(s * .75, h, 0), 'z'); p(plank, new THREE.BoxGeometry(1.5, .25, .05), at(0, h, s * 1.45), 'x'); } flat.add(soil, new THREE.BoxGeometry(1.46, .1, 2.86), at(x, y + .42, z)); wall(x, z, .8, 1.5, 0, .55);
      for (let i = 0; i < 9; i++) { const l = i % 3 === 0 ? lists.big : i % 3 === 1 ? lists.round : lists.fern; l.push(item(x + (i % 2 ? .32 : -.32), z - 1.15 + i * .29, i % 3 === 2 ? .7 : 1.15 + r() * .35, r() * 6, i, 0, y + .46)); } } }
  for (const l of [[[-1.5, 37.5], [5, 38.5], [12, 40], [18, 38]], [[-3, 30.5], [1, 25], [4, 20], [7.2, 15.6]]] as P2[][]) for (let i = 0; i < l.length - 1; i++) { const a = l[i]!, b = l[i + 1]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(L / .82); for (let j = 0; j < n; j++) { const x = a[0] + (b[0] - a[0]) * j / n + (r() - .5) * .12, z = a[1] + (b[1] - a[1]) * j / n + (r() - .5) * .12; if (pathAt(x, z) < 1.1) continue; k.add(wallStone, uvBox(cyl(.31 + r() * .07, .33 + r() * .07, .09, 9), 1.3), at(x, G(x, z) + .005, z, r() * 6)); } }
  { const cx = 16.5, cz = 18.6, ry = Math.atan2(18.8 - 14, 15 - 22.5), M = at(cx, G(cx, cz), cz, ry), p = (g: THREE.BufferGeometry, m: THREE.Matrix4, al: 'x' | 'y' | 'z') => k.add(post, uvBox(g, 1.2, al), m.premultiply(M)), v = new THREE.Vector3(); for (const s of [-1, 1]) { for (const d of [-2.4, 0, 2.4]) { p(new THREE.BoxGeometry(.15, 2.7, .15), at(s * 1.45, 1.2, d), 'y'); v.set(s * 1.45, 0, d).applyMatrix4(M); drum(v.x, v.z, .14, 2.5); } p(new THREE.BoxGeometry(.09, .17, 5.8), at(s * 1.45, 2.6, 0), 'z'); }
    for (let i = 0; i < 10; i++) p(new THREE.BoxGeometry(3.6, .13, .06), at(0, 2.74, -2.7 + i * .6), 'x'); for (const [a, d, s] of [[-1.45, -2, .95], [1.45, 1.6, 1.05], [-1.3, 1.5, .85], [.4, -.6, .8]] as const) { v.set(a, 0, d).applyMatrix4(M); vines.push(item(v.x, v.z, s, ry + 1.57, 0, 0, G(cx, cz) + 2.25, .8)); } }

  // -- a potting shed in the corner, with its pots and can
  await shed(o, k, plank, -29.6, 38.6, 2.35); sc.add(vine, vines, [14, 420], 1.4, S); sc.add(tfern, lists.tfern, [10, 420], 2.4, S); sc.add(banana, lists.banana, [8, 420], 2.6, { cast: 1 }); sc.add(shrub, lists.shrub, [2, 20], 1.6, S); sc.add(big, lists.big, [1.3, 13], .7, S); sc.add(round, lists.round, [1.7, 11], .5, S); sc.add(fern, lists.fern, [3, 22], .8, S);
  const g = k.build('garden'); g.add(flat.build('soil', false)); furniture.add(g);
}
/** small rounded stones that share the boulder's scan */
function pebbles(bag: Bag, boulder: Model): Model {
  const m = boulder[0]![0]![0]!.material as THREE.MeshStandardMaterial, material = propMaterial(bag.own(new THREE.MeshStandardMaterial({ map: m.map, normalMap: m.normalMap, roughness: .95, color: new THREE.Color('#dfe6f0').multiplyScalar(3.6) })), bag.sh); return [1, 3].map(s => { const make = (d: number) => { const g = new THREE.IcosahedronGeometry(.5, d), q = g.attributes.position!, r = rng(s * 31), a = [r() * 6, r() * 6, r() * 6], u = new Float32Array(q.count * 2); for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), w = 1 + .22 * Math.sin(x * 5 + a[0]!) * Math.cos(z * 5 + a[1]!) + .12 * Math.sin(y * 9 + a[2]!); q.setXYZ(i, x * w * 1.15, y * w * .72 + .2, z * w * .9); u[i * 2] = .5 + x * .16 + s * .07; u[i * 2 + 1] = .5 + z * .16 + y * .1; } g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.computeVertexNormals(); const n = g.attributes.normal!; for (let i = 0; i < n.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(q as THREE.BufferAttribute, i).setY(q.getY(i) - .2).normalize(); n.setXYZ(i, v.x, v.y, v.z); } return bag.own(g); }; return [[{ geometry: make(1), material }], [{ geometry: make(0), material }]]; });
}
async function shed({ bag, G, colliders }: Plot, k: Kit, plank: THREE.Material, x: number, z: number, ry: number): Promise<void> {
  const roof = await bag.pbr('corrugated_iron_02', { tint: '#ff7a5c', rough: .55, gain: 2.6 }), y = G(x, z), M = at(x, y, z, ry), W = 2.8, D = 2.2, H = 2.1, door = bag.paint('#1f9c95', .5), white = bag.paint('#fbfaf3', .55), dark = bag.paint('#2a323c', .8), p = (m: THREE.Material, g: THREE.BufferGeometry, t: THREE.Matrix4, u = 1.4, al: 'x' | 'y' | 'z' = 'y') => k.add(m, uvBox(g, u, al), t.premultiply(M));
  p(dark, new THREE.BoxGeometry(W - .1, H, D - .1), at(0, H / 2, 0)); for (const s of [-1, 1]) { for (let i = 0; i < 14; i++) p(plank, new THREE.BoxGeometry(W / 14 - .01, H + .1 + (s < 0 ? -.2 : .2), .03), at(-W / 2 + (i + .5) * W / 14, (H + .1 + (s < 0 ? -.2 : .2)) / 2, s * D / 2)); for (let i = 0; i < 11; i++) { const h = H + .1 + ((i + .5) / 11 - .5) * .4; p(plank, new THREE.BoxGeometry(.03, h, D / 11 - .01), at(s * W / 2, h / 2, -D / 2 + (i + .5) * D / 11)); } for (const c of [-1, 1]) p(white, rbox(.09, H + .1 + c * .2, .09, .01, 1), at(s * W / 2, (H + .1 + c * .2) / 2, c * D / 2)); }
  p(roof, new THREE.BoxGeometry(W + .5, .05, D + .6), at(0, H + .16, .02, 0, -.18), 1.1, 'z'); p(door, rbox(.86, 1.86, .05, .01, 1), at(-.6, .96, D / 2 + .03)); for (const h of [.4, 1.5]) p(white, rbox(.8, .10, .03, .01, 1), at(-.6, h, D / 2 + .065)); p(white, rbox(.78, .66, .05, .01, 1), at(.62, 1.4, D / 2 + .03)); p(bag.paint('#7fa9bf', .06, .1), rbox(.64, .52, .05, .01, 1), at(.62, 1.4, D / 2 + .045)); colliders.push({ type: 'box', x, z, hx: W / 2, hz: D / 2, rotation: ry, y0: y - 1, y1: y + H + .3 });
  const [pot, can] = await Promise.all([bag.model('planter_pot_clay', { gain: 1.4 }), bag.model('watering_can_metal_01', { gain: 1.3 })]), near = (m: Model, dx: number, dz: number, s: number, dy = 0) => { for (const q of m[0]![0]!) k.add(q.material, q.geometry, at(dx, dy, dz, dx * 7, 0, 0, s).premultiply(M)); }; near(pot, .4, 1.5, 1.7); near(pot, .85, 1.6, 1.3); near(pot, .85, 1.6, 1.3, .1); near(pot, 1.3, 1.45, 1.9); near(can, 0, 1.55, 1.35);
}
/** falling water: a curved sheet with streaks running down it, and foam where it lands */
function waterfall({ sh, bag, group }: Plot): void {
  const from = new THREE.Vector3(29.1, 4.0, 42.5), dir = new THREE.Vector3(POND.x - 29.1, 0, POND.z - 42.5).normalize(), side = new THREE.Vector3(-dir.z, 0, dir.x), n = 14, m = 8, p: number[] = [], uv: number[] = [], ix: number[] = [], H = from.y - POND.y;
  for (let i = 0; i <= n; i++) { const t = i / n, q = t < .15 ? t / .15 : 1, f = Math.max(0, (t - .15) / .85), out = -1.1 + q * 1.1 + f * 1.5, y = from.y - f * f * H * .75 - f * H * .25 - .05; for (let j = 0; j <= m; j++) { const s = j / m * 2 - 1, w = .85 + f * .35; p.push(from.x + dir.x * out + side.x * s * w, y + (1 - q) * .1 - Math.abs(s) * .06, from.z + dir.z * out + side.z * s * w); uv.push(s, t); } }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j; ix.push(a, a + m + 1, a + 1, a + 1, a + m + 1, a + m + 2); }
  const g = bag.own(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
  const NOISE = 'float wfH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float wfN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wfH(i), wfH(i + vec2(1.0, 0.0)), f.x), mix(wfH(i + vec2(0.0, 1.0)), wfH(i + 1.0), f.x), f.y); }';
  const mk = (key: string, body: string) => { const mt = bag.own(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .25, transparent: true, depthWrite: false, side: THREE.DoubleSide })); mt.defines = { USE_UV: '' }; patch(mt, key, { wT: sh.u.wT! }, s => { s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float wT; ${NOISE}`).replace('#include <map_fragment>', body); }); return propMaterial(mt, sh); };
  const fall = new THREE.Mesh(g, mk('wfall', `{ float v = pow(vUv.y, 0.7); float a = wfN(vec2(vUv.x * 9.0, v * 5.0 - wT * 2.6)), b = wfN(vec2(vUv.x * 23.0 + 4.0, v * 9.0 - wT * 4.1)); float k = a * 0.6 + b * 0.4; diffuseColor.rgb = mix(vec3(0.42, 0.70, 0.72), vec3(0.96), smoothstep(0.35, 0.75, k + vUv.y * 0.2)); diffuseColor.a = smoothstep(1.0, 0.72, abs(vUv.x) + (a - 0.5) * 0.5) * (0.45 + 0.55 * smoothstep(0.3, 0.7, k)); }`)); fall.renderOrder = 4; fall.name = 'fall'; fall.receiveShadow = true; group.add(fall);
  const d = bag.own(new THREE.CircleGeometry(1.9, 28).rotateX(-Math.PI / 2)), foam = new THREE.Mesh(d, mk('wfoam', `{ vec2 q = (vUv - 0.5) * 2.0; float R = length(q), k = wfN(q * 7.0 + vec2(0.0, wT * 0.7)) * 0.6 + wfN(q * 15.0 - vec2(wT * 1.1, 0.0)) * 0.4, ring = 0.5 + 0.5 * sin(R * 16.0 - wT * 4.0); diffuseColor.rgb = vec3(0.94); diffuseColor.a = smoothstep(1.0, 0.15, R) * smoothstep(0.28 + R * 0.3, 0.62 + R * 0.2, k + ring * 0.12); }`)); foam.position.set(from.x + dir.x * 1.6, POND.y + .025, from.z + dir.z * 1.6); foam.renderOrder = 5; foam.name = 'foam'; group.add(foam);
}
