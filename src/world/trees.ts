/** Firs and palms assembled from scanned twigs / drawn fronds on bent cards, plus their distant stand-ins. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { leafMaterial, type Bag, type Model, type Part } from './assets';
import { propMaterial } from './shared';
export function rng(s: number): () => number { return () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
class Build { p: number[] = []; n: number[] = []; u: number[] = []; c: number[] = []; i: number[] = [];
  vert(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, c: number): number { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.u.push(u, v); this.c.push(c, c, c); return this.p.length / 3 - 1; }
  quad(a: number, b: number, c: number, d: number): void { this.i.push(a, b, c, b, d, c); }
  done(): THREE.BufferGeometry { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); return g; } }
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** tapered tube through points; v runs in metres */
export function tube(pts: THREE.Vector3[], rad: (t: number) => number, sides: number, uvm = 1, ao = 1): THREE.BufferGeometry {
  const b = new Build(); let len = 0; const cu = pts.map((p, i) => { if (i) len += p.distanceTo(pts[i - 1]!); return len; }), up = V(0, 0, 1);
  pts.forEach((p, i) => { const t = pts[Math.min(i + 1, pts.length - 1)]!.clone().sub(pts[Math.max(0, i - 1)]!).normalize(); let a = V().crossVectors(up, t); if (a.lengthSq() < .01) a = V().crossVectors(V(1, 0, 0), t); a.normalize(); const c = V().crossVectors(t, a), r = rad(i / (pts.length - 1)); for (let k = 0; k <= sides; k++) { const an = k / sides * Math.PI * 2, n = a.clone().multiplyScalar(Math.cos(an)).addScaledVector(c, Math.sin(an)); b.vert(p.clone().addScaledVector(n, r), n, k / sides * Math.max(1, Math.round(rad(0) * 6.28 / uvm)), cu[i]! / uvm, ao); } });
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < sides; k++) { const a = i * (sides + 1) + k; b.quad(a, a + sides + 1, a + 1, a + sides + 2); } return b.done();
}
const sub = (b: Build, path: THREE.Vector3[], side: THREE.Vector3[], half: number[], fold: number, nrm: (p: THREE.Vector3) => THREE.Vector3, ao: (t: number) => number, u0 = 0, u1 = 1) => {   // folded card along a path
  let prev: number[] | null = null; path.forEach((p, i) => { const t = i / (path.length - 1), s = side[i]!, h = half[i]!, u = u0 + (u1 - u0) * t, row = [-1, 0, 1].map(k => { const q = p.clone().addScaledVector(s, k * h); q.y -= Math.abs(k) * h * fold; return b.vert(q, nrm(q), u, .5 + k * .5, ao(t) * (k ? 1 : .9)); }); if (prev) { b.quad(prev[0]!, row[0]!, prev[1]!, row[1]!); b.quad(prev[1]!, row[1]!, prev[2]!, row[2]!); } prev = row; });
};
function fir(seed: number, H: number, R: number, whorls: number, per: number, seg: number, ragged: number): THREE.BufferGeometry {
  const r = rng(seed), b = new Build(), base = H * (.05 + ragged * .07);
  for (let w = 0; w < whorls; w++) {
    const t = Math.pow(w / (whorls - 1), .93), y = base + (H * .97 - base) * t, L0 = R * Math.pow(1 - t, .78) * (.35 + .65 * Math.min(1, t * 7 + .45)) + .22, n = Math.max(3, Math.round(per * (1 - t * .35))), off = r() * 6.28;
    for (let k = 0; k < n; k++) {
      if (r() < ragged * .3) continue; const a = off + (k + (r() - .5) * .55) / n * 6.28, L = L0 * (.78 + r() * .4) * (1 - ragged * .25 * r()), el = -.42 + t * 1.15 + (r() - .5) * .22, d = V(Math.cos(a), 0, Math.sin(a)), sd = V(-d.z, 0, d.x), roll = (r() - .5) * .8, path: THREE.Vector3[] = [], side: THREE.Vector3[] = [], hf: number[] = [];
      for (let i = 0; i <= seg; i++) { const u = i / seg, o = L * u; path.push(V(d.x * o, y + (r() - .5) * .02 + Math.sin(el) * o + .16 * L * u * u - .05 * L * Math.sin(u * 3.1), d.z * o)); side.push(sd.clone().multiplyScalar(Math.cos(roll)).add(V(0, Math.sin(roll), 0))); hf.push(L * .40); }
      sub(b, path, side, hf, .34, q => V(q.x, 0, q.z).multiplyScalar(1 / (L0 + .3)).add(V(0, .75, 0)).normalize(), u => .30 + .78 * u, .01, .99);
    }
  }
  // leader
  for (let k = 0; k < 2; k++) { const s = V(Math.cos(k * 1.57), 0, Math.sin(k * 1.57)), h = Math.min(1.1, H * .11); sub(b, [V(0, H * .9, 0), V(0, H * .9 + h * 1.25, 0)], [s, s], [h * .34, h * .34], 0, () => V(0, 1, 0), () => 1); }
  return b.done();
}
/** crossed upright planes + a few level ones, textured from the picture baked of the full tree */
function crossed(H: number, W: number, levels: number[], uv: [number, number, number, number], planes = 3): THREE.BufferGeometry {
  const b = new Build(); for (let k = 0; k < planes; k++) { const a = k / planes * Math.PI, d = V(Math.cos(a), 0, Math.sin(a)), v = [-1, 1].flatMap(s => [0, 1].map(t => b.vert(d.clone().multiplyScalar(s * W / 2).add(V(0, t * H, 0)), V(d.x * s * .6, .7, d.z * s * .6).normalize(), uv[0] + (uv[1] - uv[0]) * (s * .5 + .5), uv[2] + (uv[3] - uv[2]) * t, .75 + .35 * t))); b.quad(v[0]!, v[2]!, v[1]!, v[3]!); }
  void levels; return b.done();
}
export async function firModel(bag: Bag): Promise<Model> {
  const [branch, bark, imp] = await Promise.all([bag.texture('sprites/fir_branch.webp', true), bag.pbr('pine_bark', { tint: '#b9a596' }), bag.texture('sprites/fir_far.webp', true).catch(() => null)]);
  const mk = (map: THREE.Texture, tint: string, sway: number) => bag.own(leafMaterial(new THREE.MeshStandardMaterial({ map, vertexColors: true, color: new THREE.Color(tint).multiplyScalar(map === branch ? 2.6 : 3), roughness: .82 }), bag.sh, { sway, up: .3, translucent: .6, fill: .1 }));
  const leaf = mk(branch, '#c8e0a8', .012), far = imp ? mk(imp, '#ffffff', .012) : leaf, out: Model = [];
  ([[11, 13.5, 3.1, 0], [23, 17.5, 3.5, .15], [37, 9.2, 2.5, .05], [51, 15, 2.9, .75]] as const).forEach(([s, H, R, rg], i) => {
    const trunk = (sd: number) => bag.own(tube([V(0, -.6, 0), V(0, .25, 0), V(.04, H * .4, .03), V(0, H * .97, 0)], t => H * .0165 * (t < .05 ? 1.5 : 1.08 - t), sd, .9, .8));
    const l0: Part[] = [{ geometry: bag.own(fir(s, H, R, 25, 7, 3, rg)), material: leaf }, { geometry: trunk(8), material: bark }], l1: Part[] = [{ geometry: bag.own(fir(s, H, R * 1.08, 13, 5, 1, rg)), material: leaf }, { geometry: trunk(4), material: bark }];
    out.push(imp ? [l0, l1, [{ geometry: bag.own(crossed(H * 1.02, R * 2.25, [], [i / 4, (i + 1) / 4, 0, 1])), material: far }]] : [l0, l1]);
  }); return out;
}
function palm(seed: number, H: number, lean: number, fr: number, seg: number, o: { dead: boolean; r: number }): { leaves: THREE.BufferGeometry; dead: THREE.BufferGeometry | null; trunkPts: THREE.Vector3[]; top: THREE.Vector3 } {
  const r = rng(seed), pts: THREE.Vector3[] = []; for (let i = 0; i <= 9; i++) { const t = i / 9; pts.push(V(lean * (t * t * .75 + t * .25), H * t - (i ? 0 : .5), lean * .18 * Math.sin(t * 3))); } const top = pts[9]!, lv = new Build(), dd = new Build();
  const frond = (b: Build, a: number, el: number, L: number, sag: number, w: number) => { const path: THREE.Vector3[] = [], side: THREE.Vector3[] = [], hf: number[] = []; let p = top.clone(), e = el; const tw = (r() - .5) * .7; for (let i = 0; i <= seg; i++) { const u = i / seg, d = V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)); path.push(p.clone()); side.push(V(-Math.sin(a), tw * u * .8, Math.cos(a)).normalize()); hf.push(w); p = p.clone().addScaledVector(d, L / seg); e -= sag / seg * (.55 + u * .9); }
    sub(b, path, side, hf, .38, q => q.clone().sub(top).multiplyScalar(.55 / L).add(V(0, .75, 0)).normalize(), u => .62 + .45 * u); };
  for (let i = 0; i < fr; i++) { const t = i / fr; frond(lv, i * 2.399 + r() * .3, 1.32 - t * 1.75 + (r() - .5) * .2, o.r * (.82 + .3 * Math.sin(t * 3)) * (.9 + r() * .2), 1.15 + r() * .55 + t * .35, o.r * .235); }
  if (o.dead) for (let i = 0; i < 5; i++) frond(dd, r() * 6.28, -.75 - r() * .4, o.r * .72, .55, o.r * .18);
  return { leaves: lv.done(), dead: o.dead ? dd.done() : null, trunkPts: pts, top };
}
export async function palmModel(bag: Bag): Promise<Model> {
  const [map, dmap, bark, imp] = await Promise.all([bag.texture('sprites/palm_frond.webp', true), bag.texture('sprites/palm_dead.webp', true), bag.pbr('tree_bark_03', { tint: '#e2d2bb' }), bag.texture('sprites/palm_far.webp', true).catch(() => null)]);
  const mk = (m: THREE.Texture, tint: string, tr = .75, rough = .5, round = false) => bag.own(leafMaterial(new THREE.MeshStandardMaterial({ map: m, vertexColors: true, color: new THREE.Color(tint).multiplyScalar(1.45), roughness: rough }), bag.sh, { sway: .035, up: .25, translucent: tr, round }));
  const leaf = mk(map, '#c4cfa8'), dead = mk(dmap, '#cfc3b0', .3), nut = propMaterial(bag.own(new THREE.MeshStandardMaterial({ color: '#7d8a35', roughness: .55 })), bag.sh, { sway: .035 }), far = imp ? mk(imp, '#ffffff', .3, .7, true) : leaf;
  // the trunk has to lean with the crown
  const wood = bag.own(new THREE.MeshStandardMaterial({ map: bark.map, normalMap: bark.normalMap, roughness: .95, color: new THREE.Color('#d9c7ad').multiplyScalar(1.6) })); propMaterial(wood, bag.sh, { sway: .035 }); const out: Model = [];
  ([[3, 8.4, 1.9, 3.7], [7, 10.6, 3.0, 3.9], [13, 6.2, .7, 3.4], [29, 9.4, -2.4, 3.8]] as const).forEach(([s, H, lean, R], i) => {
    const a = palm(s, H, lean, 24, 8, { dead: true, r: R }), c = palm(s, H, lean, 15, 3, { dead: false, r: R * 1.05 }), rad = (t: number) => .115 + .13 * Math.exp(-t * 9) + .035 * (1 - t);
    const nuts = mergeGeometries(Array.from({ length: 7 }, (_, k) => new THREE.IcosahedronGeometry(.13, 2).scale(1, 1.2, 1).translate(a.top.x + Math.cos(k * 1.1) * .24, a.top.y - .16 - (k % 3) * .11, a.top.z + Math.sin(k * 1.1) * .24)))!;
    const rings = tube(a.trunkPts.flatMap((p, k, A) => k < A.length - 1 ? [0, .25, .5, .75].map(t => p.clone().lerp(A[k + 1]!, t)) : [p]), t => rad(t) * (1 + .05 * Math.sin(t * H * 22)), 10, .8, 1);
    const l0: Part[] = [{ geometry: bag.own(a.leaves), material: leaf }, { geometry: bag.own(a.dead!), material: dead }, { geometry: bag.own(rings), material: wood }, { geometry: bag.own(nuts), material: nut }], l1: Part[] = [{ geometry: bag.own(c.leaves), material: leaf }, { geometry: bag.own(tube(c.trunkPts.filter((_, k) => k % 3 === 0), rad, 5, .8)), material: wood }];
    const g2 = crossed(H + R * .75, R * 2.5, [], [i / 4, (i + 1) / 4, 0, 1], 3); if (imp) g2.translate(lean * .5, 0, 0);
    out.push(imp ? [l0, l1, [{ geometry: bag.own(g2), material: far }]] : [l0, l1]);
  }); return out;
}
/** a leafy card, bulged towards `n`; `tile` picks one of the two clumps in the picture */
function leafCard(b: Build, c: THREE.Vector3, n: THREE.Vector3, spin: number, size: number, tile: number, mid: THREE.Vector3, ao: number, bulge: boolean): void {
  const a = V().crossVectors(Math.abs(n.y) > .9 ? V(1, 0, 0) : V(0, 1, 0), n).normalize(), d = V().crossVectors(n, a), x = a.clone().multiplyScalar(Math.cos(spin)).addScaledVector(d, Math.sin(spin)), y = V().crossVectors(n, x), h = size / 2;
  const pt = (u: number, v: number, k: number) => { const p = c.clone().addScaledVector(x, u * h).addScaledVector(y, v * h).addScaledVector(n, k * size); return b.vert(p, p.clone().sub(mid).normalize().add(V(0, .35, 0)).normalize(), (tile + .012 + .976 * (u * .5 + .5)) / 2, v * .5 + .5, ao * (.9 + .12 * v)); };
  if (!bulge) { b.quad(pt(-1, -1, 0), pt(1, -1, 0), pt(-1, 1, 0), pt(1, 1, 0)); return; }
  const o = pt(0, 0, .16), r = [pt(-1, -1, 0), pt(1, -1, 0), pt(1, 1, 0), pt(-1, 1, 0)]; for (let i = 0; i < 4; i++) b.i.push(o, r[i]!, r[(i + 1) % 4]!);
}
/** the broad-leaved trees of the hills: [seed, height, crown radius, crown squash, clump] */
const BROAD = [[5, 9.4, 4.3, .62, 0], [12, 13, 5.0, .55, 1], [21, 7.2, 3.8, .72, 0], [33, 11, 4.4, .80, 1]] as const;
function crown(seed: number, H: number, R: number, sq: number, tile: number, n: number, size: number, bulge: boolean): THREE.BufferGeometry {
  const r = rng(seed), b = new Build(), h = R * sq, mid = V(0, H - h * 1.05, 0);
  for (let i = 0; i < n; i++) { const t = (i + .5) / n, y = 1 - t * 1.45, q = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + r() * .5, k = .74 + r() * .2, d = V(Math.cos(a) * q, y, Math.sin(a) * q), c = V(d.x * R * k, d.y * h * k, d.z * R * k).add(mid), nn = d.clone().add(V((r() - .5) * .9, (r() - .3) * .9, (r() - .5) * .9)).normalize(); leafCard(b, c, nn, r() * 6.28, size * (.8 + r() * .45), tile, mid.clone().add(V(0, -h * .4, 0)), .58 + .50 * Math.max(0, y * .6 + .4), bulge); }
  return b.done();
}
/** a flat piece of crown, so a far tree is still round when seen from the air */
function crownTop(y: number, W: number, i: number): THREE.BufferGeometry { const b = new Build(), up = V(0, 1, 0), v = Array.from({ length: 8 }, (_, k) => { const a = -k / 8 * 6.2832 + i, r = (k & 1 ? .88 : 1.08) * W / 2, x = Math.cos(a), z = Math.sin(a); return b.vert(V(x * r, y - .05 * W * (k % 3), z * r), up, (i + .5 + x * .40) / 4, .74 + z * .2, 1.05); }); for (let k = 1; k < 7; k++) b.i.push(v[0]!, v[k]!, v[k + 1]!); return b.done(); }
export async function broadModel(bag: Bag): Promise<Model> {
  const [map, bark, imp] = await Promise.all([bag.leafTexture('sprites/leaf_clump.webp'), bag.pbr('tree_bark_03', { tint: '#e2d2bb' }), bag.leafTexture('sprites/broad_far.webp').catch(() => null)]), mk = (m: THREE.Texture, tint: string, k: number) => bag.own(leafMaterial(new THREE.MeshStandardMaterial({ map: m, vertexColors: true, color: new THREE.Color(tint).multiplyScalar(k), roughness: .72 }), bag.sh, { sway: .012, up: .2, translucent: .6, fill: 0, round: true }));
  const leaf = mk(map, '#dfeab8', 1.5), far = imp ? mk(imp, '#ffffff', 1.12) : leaf, wood = bag.own(new THREE.MeshStandardMaterial({ map: bark.map, normalMap: bark.normalMap, roughness: .95, color: '#cdbba0' })); propMaterial(wood, bag.sh, { sway: .012 });
  return BROAD.map(([s, H, R, sq, tile], i) => {
    const top = H - R * sq * 1.1, r = rng(s + 90), limbs = (sides: number, seg: number, n: number) => mergeGeometries([tube(Array.from({ length: seg + 1 }, (_, k) => V(Math.sin(k * 1.3 + s) * .14 * k / seg * 2, -.6 + (top + .8) * k / seg, Math.cos(k * 1.7 + s) * .12 * k / seg * 2)), t => H * .026 * (1 - t * .5 + .9 * Math.exp(-t * 11)), sides, .9, .85), ...Array.from({ length: n }, (_, k) => { const a = k / n * 6.28 + r(), e = V(Math.cos(a) * R * .62, H - R * sq * .7, Math.sin(a) * R * .62), o = V(0, top * (.72 + r() * .2), 0); return tube([o, o.clone().lerp(e, .5).add(V(0, .25, 0)), e], t => H * .011 * (1.15 - t), Math.max(3, sides - 4), .9, .7); })])!;
    const l0: Part[] = [{ geometry: bag.own(crown(s, H, R, sq, tile, 46, R * .86, true)), material: leaf }, { geometry: bag.own(limbs(8, 5, 5)), material: wood }], l1: Part[] = [{ geometry: bag.own(crown(s, H, R, sq, tile, 24, R * 1.12, false)), material: leaf }, { geometry: bag.own(limbs(4, 2, 0)), material: wood }];
    return imp ? [l0, l1, [{ geometry: bag.own(mergeGeometries([crossed(H * 1.04, R * 2.5, [], [i / 4, (i + 1) / 4, 0, 1]), crownTop(H - R * sq * .75, R * 2.1, i)])!), material: far }]] : [l0, l1];
  });
}
/** bananas: a few soft stems and long torn leaves */
export async function bananaModel(bag: Bag): Promise<Model> {
  const map = await bag.leafTexture('sprites/banana_leaf.webp'), leaf = bag.own(leafMaterial(new THREE.MeshStandardMaterial({ map, vertexColors: true, color: new THREE.Color('#d2dfa6').multiplyScalar(1.35), roughness: .42 }), bag.sh, { sway: .05, up: .2, translucent: .9, fill: 0 })), stem = propMaterial(bag.own(new THREE.MeshStandardMaterial({ color: '#8d9a4a', roughness: .6, vertexColors: true })), bag.sh, { sway: .02 });
  const make = (seed: number, stems: [number, number, number][], seg: number, leaves: number, sides: number): Part[] => { const r = rng(seed), b = new Build(), tubes: THREE.BufferGeometry[] = [];
    for (const [x, z, h] of stems) { tubes.push(tube([V(x, -.3, z), V(x + .03, h * .5, z), V(x * 1.15, h, z * 1.15)], t => .088 * (1.2 - t * .62) * Math.sqrt(h / 2), sides, .5, .9));
      for (let i = 0; i < leaves; i++) { const a = i * 2.399 + r() * .4, t = i / leaves, L = h * (.82 + r() * .22), path: THREE.Vector3[] = [], side: THREE.Vector3[] = [], hf: number[] = []; let p = V(x * 1.15, h * (.97 - t * .1), z * 1.15), e = 1.38 - t * .75 + (r() - .5) * .15; const sag = 1.15 + t * .75 + r() * .3, tw = (r() - .5) * .9; for (let k = 0; k <= seg; k++) { const u = k / seg; path.push(p.clone()); side.push(V(-Math.sin(a), tw * u * .5, Math.cos(a)).normalize()); hf.push(L * .155); p = p.clone().addScaledVector(V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), L / seg); e -= sag / seg * (.5 + u); }
        sub(b, path, side, hf, .30, q => q.clone().sub(V(x, h * .6, z)).normalize().add(V(0, .8, 0)).normalize(), u => .62 + .46 * u); } }
    return [{ geometry: bag.own(b.done()), material: leaf }, { geometry: bag.own(mergeGeometries(tubes)!), material: stem }]; };
  return ([[3, [[0, 0, 2.7], [.55, .3, 1.7]]], [8, [[0, 0, 2.2], [-.5, .35, 2.7], [.3, -.55, 1.3]]], [15, [[0, 0, 1.6]]]] as [number, [number, number, number][]][]).map(([s, st]) => [make(s, st, 6, 8, 7), make(s, st, 3, 6, 4)]);
}
/** two metres of hibiscus hedge, in flower */
export async function hedgeModel(bag: Bag): Promise<Model> {
  const map = await bag.leafTexture('sprites/leaf_clump.webp'), leaf = bag.own(leafMaterial(new THREE.MeshStandardMaterial({ map, vertexColors: true, color: new THREE.Color('#d8e8b0').multiplyScalar(1.5), roughness: .6 }), bag.sh, { sway: .02, up: .2, translucent: .5, fill: 0, round: true })), bloom = propMaterial(bag.own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, side: THREE.DoubleSide })), bag.sh, { sway: .02 }), HX = .92, HY = .62, HZ = .40;
  return ['#ff2f4d', '#ff7fb4', '#ffb01f'].map((col, v) => {
    const leaves = (n: number, size: number, bulge: boolean) => { const r = rng(v * 7 + 2), b = new Build(), mid = V(0, HY * .5, 0); for (let i = 0; i < n; i++) { const y = 1 - (i + .5) / n * 1.6, q = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996, d = V(Math.cos(a) * q, y, Math.sin(a) * q), c = V(Math.sign(d.x) * Math.abs(d.x) ** .6 * HX, HY + d.y * HY * .8, Math.sign(d.z) * Math.abs(d.z) ** .7 * HZ); leafCard(b, c, d.clone().add(V((r() - .5) * .7, r() * .5, (r() - .5) * .7)).normalize(), r() * 6.28, size * (.85 + r() * .4), 0, mid, .55 + .5 * (y * .5 + .5), bulge); } return bag.own(b.done()); };
    const flowers = () => { const r = rng(v * 13 + 5), b = new Build(), C = new THREE.Color(col), put = (p: THREE.Vector3, n: THREE.Vector3, k: number) => { const i = b.vert(p, n, 0, 0, 1); b.c.splice(i * 3, 3, C.r * k, C.g * k, C.b * k); return i; };
      for (let i = 0; i < 9; i++) { const a = r() * 6.28, y = r(), d = V(Math.cos(a), .4 + y, Math.sin(a) * 1.2).normalize(), c = V(Math.cos(a) * HX * 1.05, HY * (.9 + y * 1.0), Math.sin(a) * HZ * 1.45), x = V().crossVectors(d, V(0, 1, .2)).normalize(), z = V().crossVectors(d, x), s = .085 + r() * .035, o = put(c, d, .45); for (let k = 0; k < 5; k++) { const e = (g: number, R: number, l: number) => c.clone().addScaledVector(x, Math.cos(g) * R * s).addScaledVector(z, Math.sin(g) * R * s).addScaledVector(d, l * s), g = k * 1.2566, p = put(e(g - .55, .85, .35), d, .95), q = put(e(g, 1.15, .22), d, 1.05), w = put(e(g + .55, .85, .35), d, .95); b.i.push(o, p, q, o, q, w); } } return bag.own(b.done()); };
    return [[{ geometry: leaves(26, .92, true), material: leaf }, { geometry: flowers(), material: bloom }], [{ geometry: leaves(12, 1.25, false), material: leaf }, { geometry: flowers(), material: bloom }]];
  });
}
/** a mound of bougainvillea, more flower than leaf: hangs over a wall, a fence or a beam */
export async function bougainvillea(bag: Bag): Promise<Model> {
  const map = await bag.leafTexture('sprites/leaf_clump.webp'), mat = (tint: string, k: number) => bag.own(leafMaterial(new THREE.MeshStandardMaterial({ map, vertexColors: true, color: new THREE.Color(tint).multiplyScalar(k), roughness: .7 }), bag.sh, { sway: .02, up: .2, translucent: .4, fill: 0, round: true })), green = mat('#d8e8b0', 1.5);
  return ['#ff3a9e', '#ff5a4a'].map((c, v) => { const bloom = mat(c, 7), part = (n: number, size: number, k: number, seed: number, bulge: boolean) => { const r = rng(seed + v * 9), b = new Build(), mid = V(0, .3, 0); for (let i = 0; i < n; i++) { const y = 1 - (i + .5) / n * 1.75, q = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + seed, d = V(Math.cos(a) * q, y, Math.sin(a) * q); leafCard(b, V(d.x * .95 * k, .55 + d.y * .62 * k, d.z * .42 * k), d.clone().add(V((r() - .5) * .8, r() * .4, (r() - .5) * .8)).normalize(), r() * 6.28, size * (.8 + r() * .4), 1, mid, .6 + .5 * (y * .5 + .5), bulge); } return bag.own(b.done()); };
    return [[{ geometry: part(20, .95, 1.0, 3, true), material: green }, { geometry: part(13, .5, 1.0, 8, false), material: bloom }], [{ geometry: part(12, 1.25, 1.0, 3, false), material: green }, { geometry: part(6, .62, .95, 8, false), material: bloom }]]; });
}
/** tree ferns: a dark shaggy trunk under a wide parasol of fronds */
export async function treeFernModel(bag: Bag): Promise<Model> {
  const map = await bag.leafTexture('sprites/palm_frond.webp'), leaf = bag.own(leafMaterial(new THREE.MeshStandardMaterial({ map, vertexColors: true, color: new THREE.Color('#8fc46a').multiplyScalar(1.7), roughness: .7 }), bag.sh, { sway: .04, up: .3, translucent: .8, fill: .1 })), trunk = propMaterial(bag.own(new THREE.MeshStandardMaterial({ color: '#4a3626', roughness: 1, vertexColors: true })), bag.sh, { sway: .02 });
  const make = (seed: number, h: number, n: number, seg: number, sides: number): Part[] => { const r = rng(seed), b = new Build(); for (let i = 0; i < n; i++) { const a = i * 2.39996 + r() * .3, t = i / n, L = 1.9 + r() * .4, path: THREE.Vector3[] = [], side: THREE.Vector3[] = [], hf: number[] = []; let p = V(0, h, 0), e = .95 - t * .6; for (let k = 0; k <= seg; k++) { const u = k / seg; path.push(p.clone()); side.push(V(-Math.sin(a), 0, Math.cos(a))); hf.push(L * .19 * (1 - u * .25)); p = p.clone().addScaledVector(V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), L / seg); e -= (1.2 + t * .3) / seg; } sub(b, path, side, hf, .22, q => q.clone().sub(V(0, h - 1, 0)).normalize(), u => .6 + .45 * u); }
    return [{ geometry: bag.own(b.done()), material: leaf }, { geometry: bag.own(tube([V(0, -.3, 0), V(.05, h * .5, .03), V(0, h, 0)], t => .15 * (1.25 - t * .4), sides, .5, .8)), material: trunk }]; };
  return ([[4, 2.5], [9, 1.7]] as const).map(([s, h]) => [make(s, h, 14, 5, 7), make(s, h, 10, 2, 4)]);
}
/** sizes the impostor baker needs: [height, width, x-centre] per variant */
export const FAR_FRAME = { fir: [[13.5, 3.1, 0], [17.5, 3.5, 0], [9.2, 2.5, 0], [15, 2.9, 0]].map(([H, R]) => [H! * 1.02, R! * 2.25, 0]), palm: [[8.4, 1.9, 3.7], [10.6, 3.0, 3.9], [6.2, .7, 3.4], [9.4, -2.4, 3.8]].map(([H, l, R]) => [H! + R! * .75, R! * 2.5, l! * .5]), broad: BROAD.map(([, H, R]) => [H * 1.04, R * 2.5, 0]) };
