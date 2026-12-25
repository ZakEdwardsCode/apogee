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
import { bananaModel, hedgeModel, rng } from './trees';

type P2 = readonly [number, number];
const FENCE: P2[] = [[0, -39], [-16, -37.5], [-31, -31], [-36, -20], [-37, -2], [-36.5, 34], [-32, 45], [-16, 49.5], [8, 51], [24, 48.5], [34, 41], [33.5, 20], [36.5, 0], [36, -28], [22, -36]];
/** x, z, half width of the opening */
const GATES: [number, number, number][] = [[0, -39, 1.9], [-36.8, 8, 1.7], [36.7, -2, 1.7], [-12, 50, 1.4]];
const PATHS: P2[][] = [[[-12, 50], [-12.6, 40], [-13.4, 31], [-12.8, 22], [-14.4, 14.6]], [[-12.8, 24], [-4, 26.6], [6, 25.4], [14, 22.5], [18.8, 15], [18.6, 5], [12.6, -1.6], [10.4, -11], [10.6, -23], [7, -33], [0, -40]], [[-14.4, 14.6], [-24, 14.8], [-30, 9.6], [-37, 8]], [[18.7, 9], [27, 5], [31, -1], [37, -2]]];
const ISLES: [number, number, number][] = [[-26.5, 26, 3.6], [-25, -9, 3], [26.5, 14, 3], [-3, 44.5, 3.4], [22, -27.5, 2.6]];
export const POND = { x: 25, z: 37.4, rx: 5.4, rz: 4.6, y: -.17 }, LOOK = { x: -12, z: 62.5, r: 4.6, y: 3 };
/** nothing tall grows where it would hide the garden from the lookout, or lean over the fence */
export const view = (x: number, z: number) => (Math.abs(x - LOOK.x) < 6 + (LOOK.z - z) * .35 && z > 44 && z < LOOK.z + 5) || inside(x, z) > -3.4;

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function along(x: number, z: number, l: P2[], closed = false): number { let d = 1e9; for (let i = 0; i < l.length - (closed ? 0 : 1); i++) { const a = l[i]!, b = l[(i + 1) % l.length]!, ux = b[0] - a[0], uz = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * ux + (z - a[1]) * uz) / (ux * ux + uz * uz))); d = Math.min(d, Math.hypot(x - a[0] - ux * t, z - a[1] - uz * t)); } return d; }
/** metres in from the fence; below zero is outside */
export function inside(x: number, z: number): number { let m = false; for (let i = 0; i < FENCE.length; i++) { const a = FENCE[i]!, b = FENCE[(i + 1) % FENCE.length]!; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) m = !m; } const d = along(x, z, FENCE, true); return m ? d : -d; }
const pathAt = (x: number, z: number) => Math.min(...PATHS.map(p => along(x, z, p)));
const gateAt = (x: number, z: number) => Math.min(...GATES.map(g => Math.hypot(x - g[0], z - g[1]) - g[2] - 1.4));
/** how much of a planted bed this is, 0..1 */
function bed(x: number, z: number, f: number): number {
  const w = 4.3 + 1.4 * Math.sin(x * .31 + z * .23) + .8 * Math.sin(x * .13 - z * .41 + 2); let b = z > -30 ? ss(.9, -.9, f - w) : 0; b = Math.max(b, ss(.9, -.9, f - 1.4)) * (f > 0 ? 1 : 0) * ss(0, 1.6, gateAt(x, z)); for (const [a, c, r] of ISLES) b = Math.max(b, ss(r + .7, r - .7, Math.hypot(x - a, z - c))); return b * ss(1.2, 2.2, pathAt(x, z)) * ss(1, 1.25, Math.hypot((x - POND.x) / POND.rx, (z - POND.z) / POND.rz));
}
export interface Plot { sh: Shared; bag: Bag; group: THREE.Group; sc: Scatter; G: (x: number, z: number) => number; colliders: Collider[]; decks: Deck[]; furniture: THREE.Group; busy: (x: number, z: number) => boolean; lake: (L: { x: number; z: number; rx: number; rz: number; y: number }) => void }

export async function garden(o: Plot): Promise<void> {
  const hd = isXbox() ? '_hd' : '';   // the console has the big pictures on its own disk
  const { bag, sc, G, colliders, furniture } = o, r = rng(404), Y = new THREE.Vector3(0, 1, 0), S = { cast: 0 };
  const item = (x: number, z: number, s: number, yaw: number, v: number, sink = 0, y = G(x, z), tall = 1): Item => ({ x, y, z, s, v, m: new THREE.Matrix4().compose(new THREE.Vector3(x, y - sink * s, z), new THREE.Quaternion().setFromAxisAngle(Y, yaw), new THREE.Vector3(s, s * tall, s)) });
  const drum = (x: number, z: number, radius: number, h: number) => colliders.push({ type: 'cylinder', x, z, radius, y0: G(x, z) - 1, y1: G(x, z) + h });
  const wall = (x: number, z: number, hx: number, hz: number, rotation: number, h: number) => colliders.push({ type: 'box', x, z, hx, hz, rotation, y0: G(x, z) - 1, y1: G(x, z) + h });
  const [plank, post, banana, hedge, big, round, shrub, fern, faceA, faceB] = await Promise.all([bag.pbr('weathered_planks', { tint: '#ffe9c9', gain: 5.2 }), bag.pbr('rough_wood', { tint: '#ecd0a8', gain: 3.4 }), bananaModel(bag), hedgeModel(bag),
    bag.model('anthurium_botany_01', { leaf: { sway: .03, translucent: .5, up: .3, fill: 0 }, gain: 1.7 }), bag.model('calathea_orbifolia_01', { leaf: { sway: .03, translucent: .5, up: .3, fill: 0 }, gain: 1.9 }), bag.model('pachira_aquatica_01', { leaf: { sway: .02, translucent: .5, up: .3, fill: 0 }, gain: 1.8 }), bag.model('fern_02', { leaf: { sway: .03, up: .4, fill: 0 }, gain: 1.3 }),
    bag.model('rock_face_01' + hd, { gain: 1.9, grey: .25 }), bag.model('rock_face_02' + hd, { gain: 1.9, grey: .25 })]);
  const white = bag.paint('#fbfaf3', .55), k = new Kit(bag);

  // -- the fence: tall boards round three sides, low white pickets towards the lagoon
  const hedges: Item[] = [], open = (x: number, z: number) => GATES.some(g => Math.hypot(x - g[0], z - g[1]) < g[2] + .1);
  FENCE.forEach((a, i) => {
    const b = FENCE[(i + 1) % FENCE.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 2)), w = L / n, ry = Math.atan2(-(b[1] - a[1]), b[0] - a[0]), low = (a[1] + b[1]) / 2 < -31, rocks = (a[0] + b[0]) / 2 > 14 && a[1] > 40 && b[1] > 40;
    for (let j = 0; j < n; j++) {
      const t = (j + .5) / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; if (open(x, z) || Math.hypot(x - 31, z - 44.2) < 3.6) continue; const y = Math.min(G(x, z), .4), M = at(x, y, z, ry);
      if (low) {
        for (const h of [.34, .80]) k.add(white, new THREE.BoxGeometry(w, .08, .03), at(0, h, 0).premultiply(M)); for (let q = 0; q < 8; q++) k.add(white, new THREE.BoxGeometry(.11, .98, .022), at(-w / 2 + (q + .5) * w / 8, .55, .028).premultiply(M)); k.add(white, new THREE.BoxGeometry(.11, 1.2, .11), at(-w / 2, .55, 0).premultiply(M)); wall(x, z, w / 2, .07, ry, 1.05);
        if (Math.abs(x) > 5) hedges.push(item(x + Math.sin(ry) * .75, z + Math.cos(ry) * .75, .92 + r() * .12, ry, i * 3 + (j >> 2), .02, undefined, .82));
      } else {
        for (let q = 0; q < 8; q++) { const h = 1.86 + (r() - .5) * .10; k.add(plank, uvBox(new THREE.BoxGeometry(w / 8 - .012, h, .026), 1.5, 'y'), at(-w / 2 + (q + .5) * w / 8, h / 2 + .03, (q & 1) * .02, 0, 0, (r() - .5) * .012).premultiply(M)); }
        for (const h of [.4, 1.5]) for (const s of [-.05, .07]) k.add(post, uvBox(new THREE.BoxGeometry(w, .10, .035), 1.2, 'x'), at(0, h, s).premultiply(M)); k.add(post, uvBox(new THREE.BoxGeometry(.13, 2.3, .13), 1.2, 'y'), at(-w / 2, .98, 0).premultiply(M)); wall(x, z, w / 2, .09, ry, 1.95);
        if (!rocks && Math.sin(x * .19 + z * .27) > -.35) { const s = 1.0 + r() * .3, side = -1; const nx = Math.sin(ry) * side, nz = Math.cos(ry) * side, q = inside(x + nx, z + nz) > 0 ? .95 : -.95; hedges.push(item(x + nx * q, z + nz * q, s, ry, i * 5 + (j >> 2), .02)); }
      }
    }
  });
  for (const [gx, gz, w] of GATES) {   // a timber arch over each way out
    const ry = Math.abs(gx) > 30 ? Math.PI / 2 : 0, M = at(gx, G(gx, gz), gz, ry), p = (g: THREE.BufferGeometry, m: THREE.Matrix4, al: 'x' | 'y' | 'z') => k.add(post, uvBox(g, 1.2, al), m.premultiply(M)); for (const s of [-1, 1]) { for (const d of [-.35, .35]) p(new THREE.BoxGeometry(.14, 2.9, .14), at(s * w, 1.2, d), 'y'); const c = Math.cos(ry), n = Math.sin(ry); drum(gx + s * w * c, gz - s * w * n, .16, 2.6); }
    for (const d of [-.35, .35]) p(new THREE.BoxGeometry(w * 2 + .9, .16, .09), at(0, 2.66, d), 'x'); for (let j = 0; j < 9; j++) p(new THREE.BoxGeometry(.07, .09, 1.25), at(-w + j * w / 4, 2.78, 0), 'z');
    for (const s of [-1, 1]) hedges.push(item(gx + s * w * Math.cos(ry), gz - s * w * Math.sin(ry), .62, ry + 1.57, 1, -1.9, undefined, 1.1));
  }
  sc.add(hedge, hedges, [14, 140], 1.4, S);

  // -- what grows in the beds: tall at the back, broad leaves in the middle, ferns and flowers at the front
  const lists: Record<'banana' | 'shrub' | 'big' | 'round' | 'fern', Item[]> = { banana: [], shrub: [], big: [], round: [], fern: [] }, taken: [number, number, number][] = [[29.6, 43, 7], [27.5, 41, 5]];
  const free = (x: number, z: number, d: number, keep = d) => { for (const t of taken) if (Math.hypot(x - t[0], z - t[1]) < d * .5 + t[2] * .5) return false; taken.push([x, z, keep]); return true; };
  /** the view over your shoulder as you start: nothing taller than a knee */
  const low = (x: number, z: number) => Math.abs(x) < 9 && z > 40 && z < 48;
  const sow = (n: number, d: number, keep: number, ok: (f: number, b: number, x: number, z: number) => boolean, put: (x: number, z: number, f: number) => void) => { for (let i = 0; i < n; i++) { const x = -38 + r() * 77, z = -40 + r() * 93, f = inside(x, z); if (f < .5) continue; const b = bed(x, z, f); if (b < .5 || o.busy(x, z) || !ok(f, b, x, z) || !free(x, z, d, keep)) continue; put(x, z, f); } };
  sow(3200, 4.6, 1.2, (f, _, x, z) => f > 1.4 && f < 3.4 && !low(x, z), (x, z) => lists.banana.push(item(x, z, .95 + r() * .5, r() * 6.3, (r() * 9) | 0, .02))); for (const [x, z] of ISLES) { if (low(x, z)) continue; lists.banana.push(item(x, z, 1.25, r() * 6, 1, .02)); taken.push([x, z, 1]); }
  sow(3000, 3.4, 1, (f, _, x, z) => f > 1.4 && !low(x, z), (x, z) => { const s = 1.15 + r() * .8; lists.shrub.push(item(x, z, s, r() * 6.3, 0, .02)); });
  sow(9000, 1.3, 1.1, (f, b, x, z) => f > 1.7 && b > .7 && !low(x, z), (x, z) => lists.big.push(item(x, z, 1.7 + r() * .9, r() * 6.3, (r() * 9) | 0, .01)));
  sow(9000, .85, .75, (_, b) => b > .6, (x, z) => lists.round.push(item(x, z, 1.9 + r() * 1.0, r() * 6.3, (r() * 9) | 0, .01))); sow(6000, .8, .7, (_, b) => b > .5, (x, z) => lists.fern.push(item(x, z, .8 + r() * .5, r() * 6.3, (r() * 9) | 0, .02)));
  for (const l of [lists.banana, lists.shrub]) for (const t of l) drum(t.x, t.z, .16 * t.s, 1.6);
  // more of the same on the banks outside, so the fence stands in front of green
  for (let i = 0; i < 2600; i++) { const a = r() * 6.283, d = 30 + r() * 42, x = Math.cos(a) * d, z = 8 + Math.sin(a) * d * 1.15, f = inside(x, z); if (f > -1.3 || f < -15 || z < -24 || o.busy(x, z) || Math.hypot(x - LOOK.x, z - LOOK.z) < LOOK.r + 1.5 || (Math.abs(x - LOOK.x) < 3 && z < LOOK.z) || gateAt(x, z) < 1.2 || (Math.abs(z - 8) < 9 && x < -36) || (Math.abs(z - 2) < 7 && x > 36)) continue; const q = r(); if (!free(x, z, q < .45 ? 3 : 2.3)) continue; (q < .45 ? lists.banana : lists.shrub).push(item(x, z, (q < .45 ? 1.2 : 1.7) + r() * .8, r() * 6.3, (r() * 9) | 0, .03)); }
  sc.add(banana, lists.banana, [8, 420], 2.6, { cast: 1 }); sc.add(shrub, lists.shrub, [2.6, 30], 1.6, { cast: 1 }); sc.add(big, lists.big, [2.4, 18], .7, S); sc.add(round, lists.round, [1.7, 13], .5, S); sc.add(fern, lists.fern, [4, 26], .8, S);

  // -- stone edging along the paths and round the pond
  const edge: Item[] = [], rock = (x: number, z: number, s: number) => edge.push(item(x, z, s, r() * 6.3, (r() * 4) | 0, .28));
  for (const p of PATHS) for (let i = 0; i < p.length - 1; i++) { const a = p[i]!, b = p[i + 1]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L; for (let d = 0; d < L; d += .52) for (const s of [-1, 1]) { const x = a[0] + (b[0] - a[0]) * d / L + nx * s * 1.16 + (r() - .5) * .1, z = a[1] + (b[1] - a[1]) * d / L + nz * s * 1.16 + (r() - .5) * .1; if (pathAt(x, z) < 1.02 || inside(x, z) < .3) continue; rock(x, z, .30 + r() * .16); } }
  for (let i = 0; i < 46; i++) { const a = i / 46 * 6.283, x = POND.x + Math.cos(a) * POND.rx * 1.02, z = POND.z + Math.sin(a) * POND.rz * 1.02; edge.push(item(x, z, .6 + r() * .55, r() * 6.3, i, .22, .02)); }
  const small = pebbles(bag, faceB); sc.add(small, edge, [30, 160], .4, S); colliders.push({ type: 'cylinder', x: POND.x, z: POND.z, radius: POND.rz * 1.03, y0: -2, y1: .75 });

  // -- the rocks: a fall into the pond, and outcrops along the bank. The scans face +z
  const A: Item[] = [], B: Item[] = [], crag = (l: Item[], x: number, z: number, s: number, tx: number, tz: number, y: number) => { l.push(item(x, z, s, Math.atan2(tx - x, tz - z), 0, 0, y)); };
  crag(A, 31.0, 45.0, 1.42, 24.8, 37.2, -.5); crag(B, 26.6, 47.6, 1.5, 24.5, 38, -.4); crag(B, 34.4, 40.8, 1.5, 25, 37, -.4); crag(A, 33.6, 48.6, 1.9, 24, 37, .6); crag(A, 38, 48, 2.1, 24, 37, 1.6);
  crag(A, 6, 57, 1.5, 4, 30, .2); crag(B, -24, 54, 2.2, -14, 30, .1); crag(A, -40, 41, 1.7, -14, 26, -.2); crag(B, -41.5, 24, 2.1, -10, 22, .1); crag(A, 39.5, 33, 1.5, 12, 26, -.2); crag(B, -41, -9, 1.7, -10, -8, -.3);
  sc.add(faceA, A, [22, 400], 4, { cast: 2 }); sc.add(faceB, B, [18, 340], 2.6, { cast: 2 }); drum(31.0, 45, 2.9, 6); drum(27, 47.8, 1.9, 5); drum(34.2, 41.2, 1.9, 5);
  o.lake(POND); waterfall(o);

  // -- the lookout: steps up the bank, a paved terrace, a bench
  const slab = await bag.pbr('concrete_pavement', { tint: '#e6dccb', bump: 1.2 }), N = 15, z0 = 51.2, z1 = 57.8; for (let i = 0; i < N; i++) { const h = (i + 1) / N * LOOK.y + .02, z = z0 + (z1 - z0) * (i + .5) / N, d = (z1 - z0) / N; k.add(slab, rbox(2.3 + (r() - .5) * .1, .5, d + .10, .03, 1), at(LOOK.x, h - .25, z, (r() - .5) * .02), 1.5); o.decks.push({ x: LOOK.x, z, hx: 1.15, hz: d / 2 + .02, y: h }); }
  for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) k.add(post, uvBox(cyl(.045, .05, 1, 8), 1.2, 'y'), at(LOOK.x + s * 1.35, G(LOOK.x + s * 1.35, z0 + i * 2.1) + .45, z0 + i * 2.1)); k.add(post, uvBox(bar([LOOK.x + s * 1.35, .95, z0], [LOOK.x + s * 1.35, LOOK.y + .92, z0 + 6.3], .04, 8), 1.2, 'z')); }
  for (let i = 0; i < 40; i++) { const a = i * 2.39996, R = Math.sqrt(i / 40) * (LOOK.r - 1.1), x = LOOK.x + Math.cos(a) * R, z = LOOK.z + Math.sin(a) * R; k.add(slab, cyl(.36 + r() * .1, .34 + r() * .1, .08, 7), at(x, G(x, z) + .0, z, r() * 3), 1.4); }
  { const M = at(LOOK.x, G(LOOK.x, LOOK.z + 1.8), LOOK.z + 1.8, 0), p = (g: THREE.BufferGeometry, m: THREE.Matrix4) => k.add(plank, uvBox(g, 1.5, 'x'), m.premultiply(M)); for (let i = 0; i < 3; i++) p(rbox(1.9, .04, .14, .01, 1), at(0, .46, -.17 + i * .16)); for (let i = 0; i < 2; i++) p(rbox(1.9, .13, .035, .01, 1), at(0, .68 + i * .18, .25, 0, .12)); for (const s of [-.8, .8]) k.add(post, uvBox(rbox(.08, .92, .08, .01, 1), 1.2, 'y'), at(s, .4, .24).premultiply(M)).add(post, uvBox(rbox(.08, .46, .08, .01, 1), 1.2, 'y'), at(s, .22, -.2).premultiply(M)); wall(LOOK.x, LOOK.z + 1.8, 1, .3, 0, .9); }

  // -- a potting shed in the corner, with its pots and can
  await shed(o, k, plank, -29.6, 38.6, 2.35); const g = k.build('garden'); furniture.add(g);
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
