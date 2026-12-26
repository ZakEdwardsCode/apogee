/** Lays out each site: launch spots, furniture, buildings, trees, rocks, ground cover. Everything here sits on the real ground height. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Collider } from '@/core/contracts';
import type { SiteId, Vec3 } from '@/core/types';
import { Bag, type LeafOpt, type Model } from './assets';
import { alpineHut, desertShelter, gardenHouse, marsDome, moonLander, solarWing, tripodLight, type Building } from './buildings';
import { bladeClump, Cover, flowerHeads, type CoverSpec } from './foliage';
import { at, bar, cyl, Kit, rbox, uvBox } from './kit';
import { cable, controlDesk, cradle, pad, pennants, railRack, rangeSign, stakedCircle, Windsock } from './props';
import { Scatter, type Item } from './scatter';
import { garden, view } from './garden';
import { patch, propMaterial, type Shared } from './shared';
import { broadModel, firModel, palmModel, rng } from './trees';

export interface Deck { x: number; z: number; hx: number; hz: number; y: number }
export interface Lake { x: number; z: number; rx: number; rz: number; y: number }
export interface Spot { position: Vec3; heading: number }
/** the ready-made hut, windsock and flags of the first field: put away while a career builds its own */
export interface Stock { hut: THREE.Group; sock: THREE.Group; flags: THREE.Group; solid: { hut: Collider[]; sock: Collider[] } }
export interface Dressing {
  stock: Stock; /** first unused bare patch */ freeSlab: number;
  props: { rocketStand: Spot; railRack: Spot; console: Spot }; launchSpots: { name: string; position: Vec3; blurb: string }[]; colliders: Collider[]; decks: Deck[]; lake: Lake | null;
  scatter: Scatter; cover: Cover; socks: Windsock[]; desk: { button: THREE.Object3D; cover: THREE.Object3D; lamp: THREE.MeshStandardMaterial };
}
interface SpotDef { name: string; x: number; z: number; size: number; blurb: string }
interface Plan { spots: SpotDef[]; building: (b: Bag) => Promise<Building>; at: [number, number, number]; range: number; crates: string[]; air: boolean }
const PLAN: Record<SiteId, Plan> = {
  coast: { building: gardenHouse, at: [-22.5, 8, .85], range: 1.35, air: true, crates: ['wooden_crate_01', 'plastic_jerrycan', 'plastic_crate_03', 'metal_toolbox'], spots: [
    { name: 'Palm Field', x: 0, z: -25, size: 9, blurb: 'Mown grass at the end of the garden, and a solid pad. The easy one.' }, { name: 'West Point', x: -205, z: 60, size: 6, blurb: 'Out on the tip. Mind the breeze, or you will be swimming for it.' }, { name: 'Sandpiper Rise', x: 235, z: 95, size: 0, blurb: 'A roped circle by the hill, with a fine view back along the island.' }] },
  desert: { building: desertShelter, at: [-19, 8, .5], range: .55, air: true, crates: ['wooden_military_crate', 'metal_jerrycan_green', 'wooden_crate_01', 'metal_toolbox'], spots: [
    { name: 'Salt Pan', x: 0, z: -25, size: 9, blurb: 'Miles of flat, cracked salt. You can see it land from anywhere.' }, { name: 'Mesa View', x: -190, z: -120, size: 6, blurb: 'Red walls behind you and warm air rising in the afternoon.' }, { name: 'Roadside', x: 215, z: 70, size: 0, blurb: 'A roped circle past the dirt road. Short walk home.' }] },
  alpine: { building: alpineHut, at: [-22, 2, .55], range: .75, air: true, crates: ['wooden_crate_01', 'wooden_military_crate', 'metal_toolbox', 'metal_jerrycan_green'], spots: [
    { name: 'Flower Meadow', x: 0, z: -25, size: 9, blurb: 'Thin air at 2900 m, with peaks on every side.' }, { name: 'Pine Edge', x: -185, z: 70, size: 6, blurb: 'Tucked out of the wind by the trees. Do not aim for them.' }, { name: 'East Shelf', x: 200, z: 20, size: 0, blurb: 'A roped circle on the open side of the valley. Gusty.' }] },
  moon: { building: moonLander, at: [-20, -2, .7], range: .5, air: false, crates: ['plastic_crate_03', 'metal_tool_chest', 'plastic_container', 'utility_box_02'], spots: [
    { name: 'First Pad', x: 0, z: -25, size: 9, blurb: 'Level ground by the lander. No wind, no sound, no second chances.' }, { name: 'Boulder Rim', x: -190, z: -60, size: 6, blurb: 'Between old craters. A good place to watch a long arc.' }, { name: 'Long Shadow', x: 180, z: 110, size: 0, blurb: 'A marked circle on the quiet side of the plain.' }] },
  mars: { building: marsDome, at: [-24, 0, .7], range: .6, air: true, crates: ['plastic_crate_03', 'metal_tool_chest', 'plastic_container', 'propane_tank'], spots: [
    { name: 'Dome Pad', x: 0, z: -25, size: 9, blurb: 'Home base. Swept most mornings, dusty by lunch.' }, { name: 'Dune Edge', x: -175, z: 95, size: 6, blurb: 'Soft ground and ripples of rust-red sand.' }, { name: 'Rim View', x: 190, z: -40, size: 0, blurb: 'A marked circle facing the great crater wall.' }] },
};
/** placed by hand to frame the first view: x, z, size */
const EXTRA: Partial<Record<SiteId, Record<string, [number, number, number][]>>> = {
  coast: { tree: [[-7.4, 17.4, .55], [16.2, 30.6, .56], [20.5, -4.4, .6], [-19.8, 31.6, .6], [-10.8, -12, .62], [16.2, -12, .62], [-24.5, 34.5, .72], [28.5, 17, .7], [-29.5, -1, .74], [-20, -11.4, .62], [21, -11.2, .66], [30.5, 27, .7], [-33, 22, .8], [-50.7, -46.1, 1.11], [-44.9, -46.2, 1.11], [-36.9, -44.2, 1.26], [-32.7, -44.9, 1.06], [-26.9, -46.1, 1.04], [-18.9, -44.1, 1.27], [-13.2, -45.9, 1.07], [-7.7, -44.4, 1.29], [10.0, -45.9, 1.14], [14.9, -43.8, 1.30], [22.1, -45.6, 1.31], [28.2, -43.9, 1.29], [34.0, -45.2, 1.19], [39.8, -45.9, 1.07], [46.8, -46.3, 0.97], [52.3, -45.6, 1.16], [-47.6, -51.4, 1.35], [-42.3, -51.2, 1.03], [-35.2, -51.6, 1.09], [-28.9, -51.5, 1.17], [-22.4, -52.1, 0.97], [-18.2, -50.3, 1.20], [-12.2, -51.5, 1.02], [-5.6, -52.3, 1.23], [7.1, -49.7, 0.96], [12.0, -49.7, 1.26], [18.3, -49.8, 1.20], [25.3, -51.6, 1.03], [30.4, -52.0, 1.10], [37.7, -51.5, 0.95], [41.3, -51.9, 1.26], [48.1, -51.6, 0.99], [-43.7, -58.2, 1.03], [-40.1, -59.2, 1.02], [-32.5, -59.0, 0.97], [-27.0, -58.7, 1.35], [-22.0, -57.9, 1.26], [-15.2, -56.6, 1.14], [-9.7, -58.3, 0.96], [-3.2, -58.7, 1.31], [14.3, -58.8, 1.04], [22.0, -59.0, 0.97], [28.1, -57.8, 1.35], [32.7, -56.9, 1.21], [39.8, -57.3, 1.15], [43.9, -58.8, 1.30], [52.0, -56.8, 1.08]],
    palm: [[-28.5, -5, 1.05], [-33, 1, .85], [-29, 19.5, .92], [-33.2, 14.5, 1.12], [27.5, 9.8, .95], [30, 8.5, 1.12], [30.5, 25, .8], [-13, -34, .9], [-19.5, -33.2, 1.1], [15.5, -35, 1], [20.5, -31.5, .82], [17.5, 45.5, 1.05], [-19.5, 47, 1], [-34, -14, 1], [33.8, -14, .95], [2, 47.5, .9]], rock: [[28.6, 10.5, 1.4], [-31.5, 21, 1.2], [21.5, -30, 1.2], [-9.5, -36.2, .9]] },
  desert: { shrub: [[-24, 3, 1.2], [-26, 6, .9], [17, 5, 1.1], [19, 2.4, .8], [-12, -44, 1], [15, -41, 1.2], [14, 36, 1], [-13, 42, 1.1]], quiver: [[-29, -4, 2.6], [24, -6, 2.2], [21, 24, 2.4]], rock: [[-27, 9, 2.6], [-29.5, 6, 1.4], [20, -1, 2.2], [22.5, 1.4, 1.1], [18, -44, 2.8], [-20, -40, 1.8], [15.4, 30, 1.1]] },
  alpine: { fir: [[-33, -6, 1.1], [-37, 1, .85], [-31, -13, .72], [-39, -9, 1.25], [27, -2, 1], [31, 4, 1.25], [33, -7, .8], [-31, 20, .9], [30, 22, 1.1]], rock: [[18, 6, 2.6], [20.5, 3.6, 1.3], [-28, -7, 2], [16, -43, 3], [-17, -42, 1.7], [-12, 45, 1.2]] },
  moon: { rock: [[15, 8, 2.4], [17.6, 6, 1], [-15, 26, 1.4], [16, -42, 3.2], [-14, -44, 1.8], [22, 28, 1.6], [12.6, 24, .6]] },
  mars: { rock: [[15.5, 8, 2.2], [18, 5.5, 1.2], [-15, 27, 1.5], [17, -43, 2.8], [-15, -43, 2], [21, 26, 1.8], [13, 23, .7], [-12.5, 23.5, .5]] },
};
const ROCK: Record<SiteId, number> = { coast: 2.0, desert: 1.6, alpine: 2.2, moon: 1.3, mars: 1.6 };
const UP = new THREE.Vector3(0, 1, 0);
export const LAKES: Partial<Record<SiteId, Lake>> = { alpine: { x: -70, z: -255, rx: 175, rz: 88, y: -5 } };

export async function dress(sh: Shared, maps: { macro: THREE.Texture; splat: THREE.Texture }, bag: Bag, group: THREE.Group, sea: number | null, onProgress: (k: number, what?: string) => void): Promise<Dressing> {
  const site = sh.site, hf = sh.hf, P = PLAN[site], G = (x: number, z: number) => hf.heightAt(x, z), colliders: Collider[] = [], decks: Deck[] = [], socks: Windsock[] = [], furniture = new THREE.Group(); furniture.name = 'furniture'; group.add(furniture);
  const slabs = sh.u.wSlab!.value as THREE.Vector4[]; let nSlab = 0; const slab = (x: number, z: number, hx: number, hz: number) => { if (nSlab < 16) slabs[nSlab++]!.set(x, z, hx, hz); };
  const put = (o: THREE.Object3D, x: number, z: number, ry = 0, dy = 0) => { o.position.set(x, G(x, z) + dy, z); o.rotation.y = ry; furniture.add(o); return o; };
  const box = (x: number, z: number, hx: number, hz: number, rotation: number, h: number) => colliders.push({ type: 'box', x, z, hx, hz, rotation, y0: G(x, z) - 1, y1: G(x, z) + h });
  const drum = (x: number, z: number, radius: number, h: number) => colliders.push({ type: 'cylinder', x, z, radius, y0: G(x, z) - 1, y1: G(x, z) + h });
  const one = async (id: string, x: number, z: number, ry: number, dy = 0, s = 1) => { const m = await bag.model(id, id.startsWith('wooden') ? { gain: 2.8, grey: .45 } : { gain: 1.25 }); const g = new THREE.Group(); for (const p of m[0]![0]!) { const q = new THREE.Mesh(p.geometry, p.material); q.castShadow = q.receiveShadow = true; g.add(q); } g.scale.setScalar(s); g.name = id; put(g, x, z, ry, dy); return g; };

  const stock: Stock = { hut: new THREE.Group(), sock: new THREE.Group(), flags: new THREE.Group(), solid: { hut: [], sock: [] } }; group.add(stock.hut, stock.sock, stock.flags); const note = (l: Collider[], from: number) => { l.push(...colliders.slice(from)); };
  // -- the first field: stand, rack, desk, building
  const face = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, -(tz - z)), S0 = P.spots[0]!; const stand: [number, number] = [-3.4, 33.6], rack: [number, number] = [3.6, 33.2], desk: [number, number] = [8.5, 14];
  const hDesk = face(...desk, S0.x, S0.z), [cr, rr, dk, b] = await Promise.all([cradle(bag, site), railRack(bag, site), controlDesk(bag, site), P.building(bag)]);
  dk.cover.rotation.x = 0; put(cr, ...stand, .5); put(rr, ...rack, -.35); put(dk.group, ...desk, -hDesk); drum(...stand, .75, 1.2); box(...rack, .95, .4, -.35, 1.4); box(...desk, .92, .42, -hDesk, 1.4);
  const [bx, bz, br] = P.at, before = colliders.length; put(b.group, bx, bz, br, site === 'desert' ? 0 : .02); if (site === 'coast') stock.hut.add(b.group); if (b.hx) { if (site === 'moon' || site === 'mars') drum(bx, bz, b.hx, b.h); else box(bx, bz, b.hx, b.hz, br, b.h); slab(bx, bz, b.hx * .92, b.hz * .92); } else for (const x of [-3.2, 0, 3.2]) for (const z of [-2, 2]) drum(bx + x * Math.cos(br) + z * Math.sin(br), bz - x * Math.sin(br) + z * Math.cos(br), .14, 3); note(stock.solid.hut, before); onProgress(.68);
  const sideways = (x: number, z: number): [number, number] => [bx + x * Math.cos(br) + z * Math.sin(br), bz - x * Math.sin(br) + z * Math.cos(br)];

  // -- every launch spot
  const launchSpots: Dressing['launchSpots'] = []; await Promise.all(P.spots.map(async (s, i) => {
    const rot = i ? .4 * i : 0, up = s.size ? .05 : 0; launchSpots[i] = { name: s.name, position: [s.x, G(s.x, s.z) + up, s.z], blurb: s.blurb }; const R = s.size ? s.size * .5 : 4.2;
    if (s.size) { put(await pad(bag, site, s.size, s.name.toUpperCase()), s.x, s.z); decks.push({ x: s.x, z: s.z, hx: s.size / 2, hz: s.size / 2, y: G(s.x, s.z) + .05 }); slab(s.x, s.z, s.size / 2 + .05, s.size / 2 + .05); } else furniture.add(await stakedCircle(bag, site, s.x, s.z, R, G));
    const k = R + 2.1; await Promise.all(P.crates.map(async (id, j) => { const a = 2.35 + rot + j * .17 - .2, d = k + (j % 2) * .55, x = s.x + Math.sin(a) * d, z = s.z - Math.cos(a) * d; if (i && j > 2) return; await one(id, x, z, a * 3.1 + j); drum(x, z, .42, .6); }));
    if (P.air) { const w = new Windsock(bag, site), x = s.x + (i ? -1 : 1) * (R + 6), z = s.z - 5; put(w.group, x, z); if (!i) stock.sock.add(w.group); drum(x, z, .1, 5); if (!i) stock.solid.sock.push(colliders[colliders.length - 1]!); socks.push(w); const n = i ? 6 : 10; (i ? furniture : stock.flags).add(pennants(bag, site, Array.from({ length: n }, (_, j) => { const a = (j + .5) / n * Math.PI * 2 + .3, r = R + (i ? 3.4 : 5.5); return [s.x + Math.cos(a) * r, s.z + Math.sin(a) * r]; }), G, sh.u.wWind as THREE.IUniform<THREE.Vector3>, sh.u.wT as THREE.IUniform<number>)); }
    else for (const q of [-1, 1]) { put(tripodLight(bag), s.x + q * (R + 2.2), s.z - R * .6, -q * 2.1); drum(s.x + q * (R + 2.2), s.z - R * .6, .5, 2.4); }
    if (i) { const sg = rangeSign(bag, site, String(i + 1), s.name); const a = face(s.x, s.z, 0, 40); put(sg, s.x + Math.sin(a) * (R + 2.5), s.z - Math.cos(a) * (R + 2.5), -a + Math.PI); }
  }));
  furniture.add(cable(bag, [[desk[0] - .5, desk[1] - .4], [desk[0] - 2.6, 9], [6.2, 0], [7.4, -12], [6.4, -21], [4.4, -23.5]], G)); furniture.add(cable(bag, [[desk[0] + .4, desk[1] - .4], [desk[0] + 1.6, 9.5], [9.6, 2], site === 'coast' ? [8.6, -9] : [11, -8], [9.4, -18.6], [6.6, -21.2]], G, .012, '#d9531e'));
  await Promise.all([one('power_box_01', 5.4, -21, .4, .25), one('tool_cart', -5.6, 35.4, 1.9)]); drum(-5.6, 35.4, .55, 1);
  for (const d of [25, 50, 100, 200, 300]) { const x = S0.x + Math.sin(P.range) * d, z = S0.z - Math.cos(P.range) * d; if (sea !== null && G(x, z) < sea + .4) continue; put(rangeSign(bag, site, String(d), 'metres'), x, z, face(x, z, S0.x, S0.z) * -1 + Math.PI); }
  const spots = { rocketStand: { position: [stand[0], G(...stand), stand[1]] as Vec3, heading: -.5 }, railRack: { position: [rack[0], G(...rack), rack[1]] as Vec3, heading: .35 }, console: { position: [desk[0], G(...desk), desk[1]] as Vec3, heading: hDesk } }; onProgress(.74);

  // -- things only one site has
  if (site === 'coast' && sea !== null) {
    await jetty(bag, group, decks, G, sea); const [tx, tz] = sideways(5, 3.4); await one('wooden_picnic_table', tx, tz, br + .4); drum(tx, tz, 1.2, .8); const buoy = await bag.model('ocean_buoy'); for (const [x, z] of [[62, -205], [-120, -190], [30, -260]] as const) { const g = new THREE.Group(); for (const p of buoy[0]![0]!) g.add(new THREE.Mesh(p.geometry, p.material)); g.position.set(x, sea - .1, z); g.scale.setScalar(1.35); g.rotation.set(.05, x, .07); g.name = 'buoy'; group.add(g); }
  }
  if (site === 'desert') { const [tx, tz] = sideways(-1.2, .4); await one('wooden_picnic_table', tx, tz, br + 1.5); drum(tx, tz, 1.1, .8); const [cx, cz] = sideways(1.9, -1.2); await one('metal_jerrycan_green', cx, cz, .4, .87); await one('Barrel_02', ...sideways(3.9, -.9), 0); await one('Barrel_02', ...sideways(4.4, -.3), 2); drum(...sideways(4.1, -.6), .55, .9); }
  if (site === 'alpine') { await one('wooden_picnic_table', ...sideways(4.6, 3.6), br - .3); drum(...sideways(4.6, 3.6), 1.2, .8); await one('tree_stump_01', ...sideways(-4.3, 2.8), 1); lakeMesh(sh, bag, group, LAKES.alpine!, maps.macro); }
  if (site === 'mars') { const k = new Kit(bag); for (let i = 0; i < 6; i++) { const [x, z] = [-47 + (i % 2) * 6.5, 12 + (i >> 1) * 5.2]; await solarWing(bag, k, at(x, G(x, z), z, .9), 5, 2.6, .5); box(x, z, 2.5, 1.2, .9, 2); } group.add(k.build('solar')); }
  if (site === 'moon') { const k = new Kit(bag); for (let i = 0; i < 3; i++) { const x = -33 - i * 1.5, z = 7 + i * 5; await solarWing(bag, k, at(x, G(x, z), z, 1.0), 4.6, 2.4, .8); box(x, z, 2.3, 1.1, 1.0, 2); } group.add(k.build('solar')); furniture.add(cable(bag, [[-32, 8], [-27, 5], [-23, 1.5]], G, .014, '#e8e4da')); }

  // -- trees, shrubs, rocks
  const sc = new Scatter(), meta = hf.meta.scatter as Record<string, number[]>, r = rng(77), nrm = new THREE.Vector3(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3(); group.add(sc.group); sc.group.name = 'scatter';
  const clear = (x: number, z: number, m: number) => P.spots.every(s => Math.hypot(x - s.x, z - s.z) > 16 + m) && Math.hypot(x - bx, z - bz) > 8 + m && !(Math.abs(x - 2) < 13 + m && z > -30 && z < 46);
  const items = (key: string, size: (r: () => number, x: number, z: number) => number, o: { sink: number; lean: number; solid?: number; h?: number; squash?: boolean; min?: number }): Item[] => { const ex = EXTRA[site]?.[key] ?? [], ext = ex.flatMap(e => [e[0] * 10, e[1] * 10]), l = [...ext, ...(meta[key] ?? [])], out: Item[] = []; for (let i = 0; i < l.length; i += 2) { const own = ex[i / 2], x = l[i]! / 10, z = l[i + 1]! / 10, s = own ? own[2] : size(r, x, z), v = (r() * 997) | 0, yaw = r() * 6.283, sq = .75 + r() * .5; if (!own && (!clear(x, z, s * (o.solid ?? 0) + (o.min ?? 0)) || (site === 'coast' && key !== 'rock' && view(x, z)))) continue; const y = G(x, z); hf.normalAt(x, z, nrm, Math.max(.5, s * .5)); nrm.lerp(UP, 1 - o.lean).normalize(); q.setFromUnitVectors(UP, nrm).multiply(q2.setFromAxisAngle(UP, yaw)); pos.set(x, y - o.sink * s, z); scl.set(s, o.squash ? s * sq : s, s); out.push({ x, y, z, s, v, m: new THREE.Matrix4().compose(pos, q, scl) }); if (o.solid && Math.hypot(x, z) < 380 && s * o.solid > .1) colliders.push({ type: 'cylinder', x, z, radius: s * o.solid, y0: y - 1, y1: y + s * (o.h ?? 1) }); } return out; };
  const many = async (ids: string[], o: { leaf?: LeafOpt; tint?: THREE.ColorRepresentation; rough?: number; norm?: boolean; gain?: number; grey?: number }): Promise<Model> => (await Promise.all(ids.map(i => bag.model(i, o)))).flat(); const D = (m: Model, d: number[]) => { const n = Math.max(...m.map(l => l.length)); return [...d.slice(0, n - 1), d[d.length - 1]!]; };
  const rocks = async (ids: string[], tint: string, size: (r: () => number, x: number, z: number) => number, sink = .10) => { const m = await many(ids, { norm: true, tint, gain: ROCK[site], grey: site === 'alpine' ? .8 : site === 'coast' ? .55 : site === 'moon' ? 1 : 0 }); sc.add(m, items('rock', size, { sink, lean: .7, solid: .40, h: .7, squash: true }), [16, 420], .75); };
  if (site === 'coast') {
    const [palm, bush] = await Promise.all([palmModel(bag), many(['searsia_lucida', 'shrub_02', 'othonna_cerarioides'], { leaf: { sway: .03, tint: '#d8f0a8' } })]);
    const broad = await broadModel(bag); sc.add(broad, items('tree', r => .75 + r() * .6, { sink: .03, lean: .12, solid: .3, h: 6 }), D(broad, [18, 56, 5000]), 7, { cast: 0 });
    await garden({ sh, bag, group, sc, G, colliders, decks, furniture, busy: (x, z) => Math.hypot(x - bx, z - bz) < 6.4 || Math.hypot(x - desk[0], z - desk[1]) < 2, lake: L => lakeMesh(sh, bag, group, L, maps.macro) });
    sc.add(palm, items('palm', r => .72 + r() * .5, { sink: .02, lean: .15, solid: .2, h: 6, min: 1 }), D(palm, [30, 100, 5000]), 8, { cast: 1 }); sc.add(bush, items('bush', r => .7 + r() * .9, { sink: .04, lean: .3 }), [14, 120], 1.2, { cast: 1 }); await rocks(['coast_rocks_05', 'namaqualand_boulder_03'], '#efe6d8', r => .6 + r() ** 3 * 4.2, .12);
  } else if (site === 'desert') {
    const [shrub, quiver] = await Promise.all([many(['wild_rooibos_bush', 'leipoldtia_schultzei', 'shrub_02'], { leaf: { sway: .02, tint: '#e9dca0', translucent: .25 } }), many(['quiver_tree_01'], { leaf: { sway: .006, tint: '#e6efc6', translucent: .2 } })]);
    sc.add(shrub, items('shrub', r => .6 + r() * .9, { sink: .03, lean: .5 }), [14, 200], 1); sc.add(quiver, items('quiver', r => 1.3 + r() * 1.5, { sink: .03, lean: .1, solid: .2, h: 2.4 }), [18, 420], 1.6); await rocks(['namaqualand_boulder_03', 'namaqualand_boulder_04', 'namaqualand_boulder_05', 'namaqualand_boulder_06'], '#e8b592', r => .4 + r() ** 3 * 4.6);
  } else if (site === 'alpine') {
    const fir = await firModel(bag); sc.add(fir, items('fir', r => .62 + r() * .75, { sink: .02, lean: .08, solid: .3, h: 8, min: 2 }), D(fir, [46, 120, 9000]), 9); await rocks(['rock_moss_set_01', 'namaqualand_boulder_04', 'namaqualand_boulder_03'], '#d5dadd', r => .5 + r() ** 3 * 4.5, .16);
  } else await rocks(site === 'moon' ? ['moon_rock_01', 'moon_rock_02', 'moon_rock_03', 'moon_rock_04', 'moon_rock_05', 'moon_rock_06'] : ['namaqualand_boulder_03', 'namaqualand_boulder_04', 'namaqualand_boulder_05', 'namaqualand_boulder_06'], site === 'moon' ? '#d6d5d2' : '#dcae92', r => .25 + r() ** 4 * (site === 'moon' ? 3.6 : 3.2), .14);
  settle(furniture, bag, P.spots, site === 'coast' ? 170 : 0); onProgress(.86);

  // -- ground cover
  const cover = new Cover(sh, maps, 9); group.add(cover.group); await plants(site, bag, cover); onProgress(.95);
  return { stock, freeSlab: nSlab, props: spots, launchSpots, colliders, decks, lake: LAKES[site] ?? null, scatter: sc, cover, socks, desk: { button: dk.button, cover: dk.cover, lamp: dk.lamp } };
}
/** everything that never moves becomes one mesh per material and launch spot, so the shadow passes stay cheap */
function settle(root: THREE.Group, bag: Bag, spots: SpotDef[], reach = 0): void {
  root.updateMatrixWorld(true); const lots = new Map<string, { m: THREE.Material; cast: boolean; order: number; near: number; g: THREE.BufferGeometry[]; old: THREE.Mesh[] }>(), c = new THREE.Vector3();
  const walk = (o: THREE.Object3D) => {
    if (o.name === 'launchButton' || o.name === 'buttonCover' || o.name === 'hoop' || o.userData.moves) return; const m = o as THREE.Mesh;
    if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh) { m.getWorldPosition(c); if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); c.copy(m.geometry.boundingSphere!.center).applyMatrix4(m.matrixWorld); let near = 0, best = 1e9; spots.forEach((s, i) => { const d = Math.hypot(c.x - s.x, c.z - s.z); if (d < best) { best = d; near = i; } }); const mat = m.material as THREE.Material, key = mat.uuid + near; let e = lots.get(key); if (e) e.cast ||= m.castShadow; else lots.set(key, e = { m: mat, cast: m.castShadow, order: m.renderOrder, near, g: [], old: [] });
      let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position!.count * 2), 2)); g = g.applyMatrix4(m.matrixWorld); e.g.push(g); e.old.push(m); }
    for (const k of o.children) walk(k);
  };
  // the crates and tables of a launch spot over the hill are left out until you come nearer
  const far = new Map<number, THREE.Group>(), away = (i: number) => { let g = far.get(i); if (!g) { const l = new THREE.LOD(), s = spots[i]!; g = new THREE.Group(); l.position.set(s.x, 0, s.z); l.addLevel(g, 0).addLevel(new THREE.Object3D(), reach); far.set(i, g); root.add(l); } return g; };
  walk(root); for (const e of lots.values()) { const g = mergeGeometries(e.g); if (!g) continue; e.old.forEach(m => m.removeFromParent()); e.g.forEach(x => x.dispose()); const x = new THREE.Mesh(bag.own(g), e.m); x.castShadow = e.cast; x.receiveShadow = true; x.renderOrder = e.order; x.name = 'fixed'; if (reach && e.near) { const h = away(e.near), s = spots[e.near]!; x.position.set(-s.x, 0, -s.z); h.add(x); } else root.add(x); }
}
async function plants(site: SiteId, bag: Bag, cover: Cover): Promise<void> {
  const blade = () => new THREE.MeshStandardMaterial({ roughness: .62, side: THREE.DoubleSide }), model = async (id: string, v: number, lod: number, o: Parameters<Bag['model']>[1]): Promise<{ geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial }> => { const m = await bag.model(id), l = m[v % m.length]!, p = l[Math.min(lod, l.length - 1)]![0]!, s = p.material as THREE.MeshStandardMaterial; const c = new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughness: .8, color: o?.tint ?? '#fff', side: o?.leaf ? THREE.DoubleSide : THREE.FrontSide, alphaTest: o?.leaf ? .4 : 0 }); if (site === 'moon') patch(c, 'wgrey', {}, q => { q.fragmentShader = q.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb = vec3(dot(diffuseColor.rgb, vec3(0.45, 0.5, 0.2)));'); }); return { geometry: p.geometry.clone(), material: c }; };
  const green = site === 'alpine' ? (a: number) => a > .3 : site === 'coast' ? (_: number, b: number) => b > .3 : undefined, add = (s: Partial<CoverSpec> & Pick<CoverSpec, 'geometry' | 'material' | 'cell' | 'perCell' | 'outer' | 'density' | 'size'>) => cover.add({ inner: 0, blade: false, grows: green, ...s });
  if (site === 'coast' || site === 'alpine') {
    const w = site === 'coast' ? 'W.y' : 'W.x', al = site === 'alpine', g = `smoothstep(0.30, 0.75, ${w})`, dry = al ? ' * smoothstep(-4.3, -3.6, up)' : '', tall = al ? 'mix(0.55, 1.0, wPadK(p)) * (0.85 + 0.45 * clump)' : 'mix(0.26, 1.0, wPadK(p)) * (0.9 + 0.5 * clump)', sz: [number, number] = al ? [.20, .42] : [.22, .46];
    add({ geometry: bladeClump(1, 14, 2, .54, .040), material: blade(), cell: 5.5, perCell: al ? 900 : 620, outer: 12.5, density: g + dry, size: sz, tall, blade: true });
    add({ geometry: bladeClump(2, al ? 10 : 8, 2, .85, .080), material: blade(), cell: 12, perCell: al ? 144 * 7 : 144 * 5, inner: 9.5, outer: al ? 40 : 33, density: g + dry, size: [sz[0] * 1.05, sz[1] * 1.05], tall, blade: true });
    add({ geometry: bladeClump(3, 8, 1, 1.7, .26), material: blade(), cell: 30, perCell: 900 * 1.4, inner: al ? 35 : 28, outer: al ? 115 : 52, density: g + dry, size: [sz[0] * 1.15, sz[1] * 1.2], tall, blade: true, minQ: 'medium' });
    const fl: [string, number, string, [number, number], number][] = al ? [['dandelion_01', 1.6, '#fff', [1.6, 2.4], 1], ['celandine_01', 1.2, '#fff', [1.0, 1.6], 2], ['flower_empodium', 1.3, '#fff', [1.0, 1.5], 3], ['periwinkle_plant', .9, '#fff', [.9, 1.4], 4], ['flower_heliophila', .7, '#fff', [.8, 1.2], 5]] : [['flower_gazania', .5, '#fff', [1.2, 1.9], 1], ['flower_ursinia', .35, '#fff', [1, 1.5], 2]];
    for (const [id, dens, tint, size, k] of fl) add({ ...(await model(id, k, 0, { leaf: {}, tint })), cell: al ? 7 : 14, perCell: Math.round(49 * dens * (al ? .7 : 1)), outer: 13, size, density: `${g}${dry} * smoothstep(0.1, 0.9, 0.5 + 0.9 * sin(p.x * 0.${k}7 + ${k}.0) * cos(p.y * 0.${k + 1}3 + clump * 3.0)) * ${al ? 'mix(0.7, 1.0, wPadK(p))' : 'wPadK(p)'} * 0.9`, sway: .8 });
    const dots: [string, number, number][] = al ? [['#ffd21a', 1.2, 1], ['#ffffff', 1.0, 3], ['#9a6bff', .55, 4], ['#ff6fa8', .45, 6]] : [['#ffb01a', .22, 1], ['#ff5fa0', .16, 3]];
    for (const [c, dens, k] of dots) add({ geometry: flowerHeads(k, 7, 1.3, .085), material: new THREE.MeshStandardMaterial({ color: c, roughness: .7, side: THREE.DoubleSide }), cell: 20, perCell: Math.round(400 * dens * 2), inner: 4, outer: al ? 80 : 32, size: [.30, .50], density: `${g}${dry} * smoothstep(-0.1, 0.9, 0.5 + 0.9 * sin(p.x * 0.${k}7 + ${k}.0) * cos(p.y * 0.${k + 1}3 + clump * 3.0)) * ${al ? 'mix(0.7, 1.0, wPadK(p))' : 'wPadK(p)'} * 0.85`, sway: .9 });
    if (al) add({ ...(await model('fern_02', 1, 1, { leaf: {} })), cell: 12, perCell: 60, outer: 45, size: [.7, 1.2], density: `${g}${dry} * smoothstep(0.35, 0.8, clump) * wPadK(p) * 0.5` });
    else { add({ geometry: bladeClump(9, 13, 3, .22, .016), material: blade(), cell: 12, perCell: 144 * 2, outer: 60, density: 'smoothstep(0.9, 0.55, W.x) * smoothstep(0.12, 0.45, W.x) * step(-2.6, up) * (0.45 + clump)', grows: a => a > .12 && a < .97, size: [.45, .85], blade: true }); add({ ...(await model('namaqualand_stones_01', 1, 1, { tint: '#fff1dc' })), cell: 8, perCell: 26, outer: 26, size: [.5, 1.6], grows: a => a > .7, density: 'step(0.75, W.x) * (0.25 + 0.6 * clump)', sway: 0, align: 1, sink: .02 }); }
  } else {
    const tint = site === 'moon' ? '#c9c8c5' : site === 'mars' ? '#cf9a7c' : '#dfa278', pan = site === 'desert' ? 'max(1.0 - W.x * 1.3, 0.0)' : '1.0', src = site === 'moon' ? 'moon_rock_05' : 'namaqualand_rocks_01';
    const off = site === 'desert' ? (w: number) => w < .75 : undefined, a = await model(src, 0, 1, { tint }), b = await model(site === 'moon' ? 'moon_rock_02' : 'namaqualand_rocks_01', 2, 1, { tint });
    add({ ...a, grows: off, cell: 6, perCell: site === 'moon' ? 110 : 250, outer: 15, size: [.12, .55], density: `${pan} * (0.45 + clump * 0.8)`, sway: 0, align: 1, sink: .02 });
    add({ ...b, grows: off, cell: 14, perCell: site === 'moon' ? 90 : 150, inner: 0, outer: 58, size: [.3, 1.6], density: `${pan} * (0.18 + clump * 0.75)`, sway: 0, align: 1, sink: .03 });
    if (site === 'desert') { add({ geometry: bladeClump(5, 18, 3, .28, .014), material: blade(), grows: off, cell: 12, perCell: 144, outer: 70, density: 'max(W.z, W.y * 0.5) * (0.25 + clump) * wPadK(p)', size: [.28, .6], blade: true }); add({ ...(await model('cheiridopsis_succulent', 0, 0, { leaf: {} })), grows: off, cell: 10, perCell: 18, outer: 24, size: [.8, 1.5], density: 'W.z * (0.2 + clump)', sway: 0 }); }
  }
}
/** boarded jetty from the beach into the lagoon, with posts, rope and a T-shaped head */
async function jetty(bag: Bag, group: THREE.Group, decks: Deck[], G: (x: number, z: number) => number, sea: number): Promise<void> {
  const [plank, post] = await Promise.all([bag.pbr('weathered_planks', { tint: '#f3dcc0' }), bag.pbr('rough_wood', { tint: '#d8b48c' })]), rope = bag.paint('#e2cf9e', .95), white = bag.paint('#f7f3ea', .5), k = new Kit(bag), r = rng(9), x0 = 40, y = sea + 1.45, W = 2.4; let z0 = -90; while (z0 > -200 && G(x0, z0) > y - .02) z0 -= .5; z0 += .5; const L = 46, z1 = z0 - L;
  const board = (cx: number, cz: number, w: number, d: number, along: 'x' | 'z') => k.add(plank, uvBox(rbox(w, .05, d, .008, 1), 1.5, along), at(cx + (r() - .5) * .05, y - .025 + (r() - .5) * .008, cz, (r() - .5) * .012));
  for (let z = z0; z > z1; z -= .245) board(x0, z, W, .232, 'x'); for (let i = 0; i < 26; i++) board(x0 - 4.4 + i * .352, z1 - 1.6, .335, 3.2, 'z');
  for (const s of [-1, 1]) k.add(post, uvBox(rbox(.14, .20, L, .02, 1), 1.4, 'z'), at(x0 + s * .9, y - .16, (z0 + z1) / 2)); for (const z of [-.4, -2.8]) k.add(post, uvBox(rbox(9, .2, .14, .02, 1), 1.4, 'x'), at(x0, y - .16, z1 + z));
  const posts: [number, number, boolean][] = []; for (let z = z0 - 1.5; z > z1; z -= 3.6) for (const s of [-1, 1]) posts.push([x0 + s * (W / 2 + .06), z, true]); for (const x of [-4.4, 0, 4.4]) for (const z of [-.1, -3.2]) if (x || z < -1) posts.push([x0 + x, z1 + z, false]);
  for (const [x, z, tall] of posts) { const b = Math.min(G(x, z), sea) - .8, t = y + (tall ? .92 : .5), g = uvBox(cyl(.115, .10, t - b, 12), 1.1, 'y'); k.add(post, g, at(x, (t + b) / 2, z, r() * 6, (r() - .5) * .02, (r() - .5) * .02)).add(white, cyl(.108, .104, .09, 14), at(x, t + .01, z)); }
  for (const s of [-1, 1]) { const l = posts.filter(p => p[2] && Math.sign(p[0] - x0) === s); for (let i = 1; i < l.length; i++) { const a = new THREE.Vector3(l[i - 1]![0], y + .74, l[i - 1]![1]), b = new THREE.Vector3(l[i]![0], y + .74, l[i]![1]), m = a.clone().lerp(b, .5); m.y -= .2; k.add(rope, new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, m.setY(m.y - .1), b), 12, .017, 7)); } }
  // a small bright rowing boat tied to the head
  const hull = new THREE.SphereGeometry(1, 36, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), p = hull.attributes.position!; for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i); p.setXYZ(i, X * .72 * (1 - .12 * Z * Z), Math.max(Y * .62, -.44) + .20 * Z * Z, Z * 1.95); } hull.computeVertexNormals(); const inner = hull.clone(); inner.scale(.93, .9, .95); const side = bag.paint('#ff6a2b', .35), ins = bag.paint('#fff3dd', .55, 0, { side: THREE.BackSide }), m = at(x0 + 5.9, sea + .30, z1 - 1.8, .25);
  k.add(side, hull, m).add(ins, inner, m.clone().multiply(at(0, .012, 0))); for (const z of [-.75, .1, .95]) k.add(plank, uvBox(rbox(1.18 - Math.abs(z) * .22, .035, .24, .01), 1.2, 'x'), m.clone().multiply(at(0, -.10, z))); const rim = new THREE.CatmullRomCurve3(Array.from({ length: 40 }, (_, i) => { const a = i / 40 * 6.2832, Z = Math.sin(a), X = Math.cos(a); return new THREE.Vector3(X * .72 * (1 - .12 * Z * Z), .20 * Z * Z, Z * 1.95); }), true); k.add(white, new THREE.TubeGeometry(rim, 80, .034, 8, true), m).add(rope, bar([x0 + 5.7, sea + .5, z1 - .1], [x0 + 4.4, y + .3, z1 - .1], .012));
  const g = k.build('jetty'); group.add(g); decks.push({ x: x0, z: (z0 + z1) / 2, hx: W / 2, hz: L / 2, y }, { x: x0, z: z1 - 1.6, hx: 4.6, hz: 1.6, y });
}
/** still mountain water: dark in the middle, clear at the edge, sky and a dark treeline mirrored in it */
function lakeMesh(sh: Shared, bag: Bag, group: THREE.Group, L: Lake, macro: THREE.Texture): void {
  const g = bag.own(new THREE.CircleGeometry(1, 96).rotateX(-Math.PI / 2).scale(L.rx * 1.12, 1, L.rz * 1.15)), m = bag.own(new THREE.MeshStandardMaterial({ color: '#0e4a55', roughness: .05, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 1.25 }));
  patch(m, 'wlake', { tMacro: { value: macro } }, s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying highp vec3 vLk;').replace('#include <begin_vertex>', 'vec3 transformed = position; vLk = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${'W_LAKE_H'}\nvarying highp vec3 vLk; uniform highp sampler2DArray tMacro;`)
      .replace('#include <map_fragment>', `float dep = vLk.y - wGround(vLk.xz); if (dep < 0.0) discard; diffuseColor.rgb = mix(vec3(0.05, 0.42, 0.40), vec3(0.008, 0.085, 0.13), 1.0 - exp(-dep * 0.55)); diffuseColor.a = 1.0 - exp(-dep * 1.6) * 0.92;`)
      .replace('#include <normal_fragment_maps>', `{ highp vec2 q = vLk.xz; float w = 0.004 + 0.0011 * min(wWind.z, 12.0), fd = 1.0 / (1.0 + length(vViewPosition) * 0.010); vec2 n = vec2(0.0); float f = 1.9, a = 1.0; q += vec2(sin(q.y * 0.21 + wT * 0.2), cos(q.x * 0.17)) * 2.2; vec2 d = normalize(wWind.xy + 1e-4); for (int i = 0; i < 6; i++) { float ph = dot(q, d) * f - wT * sqrt(9.8 * f) * 0.6 + float(i) * 2.1; n += d * cos(ph + 1.3 * sin(dot(q, d.yx) * f * 0.31)) * a; d = mat2(0.74, -0.67, 0.67, 0.74) * d; f *= 1.63; a *= 0.86; } normal = normalize((viewMatrix * vec4(-n.x * w * fd, 1.0, -n.y * w * fd, 0.0)).xyz); }`)
      .replace('#include <opaque_fragment>', `{ float F = 0.03 + 0.97 * pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 5.0); diffuseColor.a = max(diffuseColor.a, F);
        highp vec3 V = normalize(vLk - wCam), R = reflect(V, normalize((vec4(normal, 0.0) * viewMatrix).xyz)); R.y = max(abs(R.y), 0.004); float t = 12.0, hit = 0.0; highp vec3 q = vLk;   // the hills, mirrored
        for (int i = 0; i < 26; i++) { q = vLk + R * t; if (q.y < wNear(q.xz)) { hit = 1.0; break; } t *= 1.27; }
        if (hit > 0.0) { int l = wLevel(q.xz); vec3 c = textureLod(tMacro, vec3(q.xz / (2.0 * wHalf[l]) + 0.5, float(l)), 1.0).rgb; float sh = textureLod(wS, vec3(q.xz / (2.0 * wHalf[l]) + 0.5, float(l)), 0.0).r; outgoingLight = mix(outgoingLight, c * (0.30 + 0.7 * sh * directionalLights[0].color * RECIPROCAL_PI) + vec3(0.02, 0.04, 0.05), F * 0.95); }
      }\n#include <opaque_fragment>`);
  });
  propMaterial(m, sh); const prev = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { prev.call(m, s, r); const v = s.vertexShader; const a = v.indexOf('#ifndef W_HEIGHT'), b = v.indexOf('#endif', a) + 6; s.fragmentShader = s.fragmentShader.replace('W_LAKE_H', v.slice(a, b)); };
  const o = new THREE.Mesh(g, m); o.position.set(L.x, L.y, L.z); o.name = 'lake'; o.receiveShadow = true; o.renderOrder = 2; group.add(o);
}
