/** Launch-field furniture, modelled here: cradle, rail rack, control desk, pads, windsock, pennants, signs, cable. */
import * as THREE from 'three';
import type { SiteId } from '@/core/types';
import type { Bag } from './assets';
import { propMaterial } from './shared';
import { at, bar, bevelCyl, canvasTex, cyl, Kit, rbox, uvBox } from './kit';
import { rng } from './trees';
export const FONT = '"Rubik Variable", Rubik, system-ui, sans-serif';
const PAL: Record<SiteId, { a: string; b: string; desk: string }> = { coast: { a: '#ff6a2b', b: '#1f8fff', desk: '#f4f1e8' }, desert: { a: '#1fa3b5', b: '#ffc61a', desk: '#f1ead9' }, alpine: { a: '#e8402f', b: '#ffc61a', desk: '#eef1f2' }, moon: { a: '#ff7a1f', b: '#1f8fff', desk: '#f3f3f1' }, mars: { a: '#2aa7ff', b: '#ff9d1f', desk: '#f5f2ee' } };
export const palette = (s: SiteId) => PAL[s];

export async function cradle(bag: Bag, site: SiteId): Promise<THREE.Group> {
  const k = new Kit(bag), P = PAL[site], paint = bag.paint(P.a, .38, .1), steel = bag.paint('#b9c0c6', .32, .9), foam = await bag.pbr('rough_linen', { tint: '#39424f', rough: 1 }), rubber = bag.paint('#22262b', .85), strap = bag.paint(P.b, .7);
  for (const z of [-.62, .62]) {
    for (const s of [-1, 1]) { k.add(paint, bar([s * .36, .03, z - .20], [s * .19, .80, z], .021, 14)).add(paint, bar([s * .36, .03, z + .20], [s * .19, .80, z], .021, 14)).add(steel, bar([s * .335, .16, z - .175], [s * .335, .16, z + .175], .011)); for (const q of [-.2, .2]) k.add(rubber, bevelCyl(.04, .03, .008, 18), at(s * .362, 0, z + q)); }
    k.add(paint, bar([-.27, .44, z], [.27, .44, z], .016, 12)).add(paint, rbox(.50, .05, .10, .015), at(0, .80, z));
    for (const s of [-1, 1]) { k.add(paint, rbox(.036, .34, .11, .012), at(s * .175, .94, z, 0, 0, -s * .62)); k.add(foam, uvBox(rbox(.075, .33, .15, .034, 4), .25), at(s * .130, .925, z, 0, 0, -s * .62)); k.add(steel, bevelCyl(.013, .02, .003, 12), at(s * .2, .85, z + .055, 0, Math.PI / 2)); }
    k.add(foam, uvBox(rbox(.17, .07, .15, .03, 4), .25), at(0, .845, z)); k.add(strap, rbox(.012, .20, .05, .004), at(.285, .92, z, 0, 0, -.62)).add(steel, rbox(.03, .05, .06, .006), at(.305, .86, z));
  }
  k.add(steel, bar([0, .44, -.62], [0, .44, .62], .019, 12)).add(steel, bar([-.24, .44, -.62], [.24, .44, .62], .009)).add(steel, bar([.24, .44, -.62], [-.24, .44, .62], .009));
  return k.build('rocketStand');
}
export async function railRack(bag: Bag, site: SiteId): Promise<THREE.Group> {
  const k = new Kit(bag), P = PAL[site], paint = bag.paint(P.b, .38, .1), steel = bag.paint('#b9c0c6', .32, .9), foam = bag.paint('#2c333d', .95), rubber = bag.paint('#22262b', .85), wood = await bag.pbr('wood_planks', { tint: '#f0dcc0' });
  for (const x of [-.85, .85]) { k.add(paint, rbox(.07, 1.28, .07, .012), at(x, .66, 0)).add(paint, rbox(.08, .06, .74, .014), at(x, .05, .05)); k.add(paint, bar([x, .75, -.02], [x, .09, .37], .016, 12)); for (const z of [-.27, .37]) k.add(rubber, bevelCyl(.045, .025, .006, 18), at(x, 0, z));
    for (const y of [.52, .86, 1.2]) { k.add(steel, rbox(.05, .035, .26, .008), at(x, y, .14, 0, -.12)).add(steel, rbox(.05, .10, .03, .008), at(x, y + .06, .265)).add(foam, rbox(.056, .02, .20, .008), at(x, y + .032, .15, 0, -.12)); } }
  k.add(paint, rbox(1.7, .06, .05, .012), at(0, 1.24, -.01)).add(paint, rbox(1.7, .05, .05, .012), at(0, .30, 0)); k.add(wood, uvBox(rbox(1.58, .026, .34, .006), 1.1, 'x'), at(0, .325, .13)); k.add(steel, bar([-.82, .34, -.03], [.82, 1.2, -.03], .007)).add(steel, bar([.82, .34, -.03], [-.82, 1.2, -.03], .007));
  const t = canvasTex(bag, 512, 96, c => { c.fillStyle = '#fff'; c.fillRect(0, 0, 512, 96); c.fillStyle = '#14213d'; c.font = `700 58px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('LAUNCH RAIL', 256, 51); }); const m = propMaterial(bag.own(new THREE.MeshStandardMaterial({ map: t, roughness: .5 })), bag.sh); k.add(bag.paint('#f4f4f2', .5), rbox(.92, .19, .018, .006), at(0, 1.40, 0)); k.add(m, new THREE.PlaneGeometry(.88, .165), at(0, 1.40, .0095)); k.add(paint, rbox(.04, .16, .03, .008), at(0, 1.31, -.014));
  return k.build('railRack');
}
/** The desk faces +Z: the operator stands at +Z looking -Z over it. `button` moves down when pressed, `cover` is hinged at its back edge. */
export async function controlDesk(bag: Bag, site: SiteId): Promise<{ group: THREE.Group; button: THREE.Object3D; cover: THREE.Object3D; lamp: THREE.MeshStandardMaterial }> {
  const k = new Kit(bag), P = PAL[site], shell = bag.paint(P.desk, .42), trim = bag.paint(P.a, .4), dark = bag.paint('#1d2430', .55), steel = bag.paint('#c2c8cd', .28, .95), rubber = bag.paint('#1b1e23', .9), knob = bag.paint('#2b3340', .4), g = new THREE.Group(); g.name = 'console';
  k.add(shell, rbox(1.72, .74, .52, .03, 3), at(0, .42, -.06)).add(dark, rbox(1.62, .07, .44, .01), at(0, .035, -.06)).add(trim, rbox(1.728, .045, .53, .012), at(0, .70, -.06));
  for (const x of [-.42, .42]) { k.add(dark, rbox(.76, .50, .012, .006), at(x, .40, .203)).add(shell, rbox(.74, .48, .014, .01), at(x, .40, .208)).add(steel, bar([x - .1, .56, .238], [x + .1, .56, .238], .008)); for (const q of [-.1, .1]) k.add(steel, bar([x + q, .56, .21], [x + q, .56, .238], .006)); }
  for (let i = 0; i < 7; i++) for (const x of [-.42, .42]) k.add(dark, rbox(.30, .010, .006, .002), at(x, .22 + i * .022, .216));
  const top = at(0, .815, .0, 0, .30); const T = (m: THREE.Matrix4) => top.clone().multiply(m);
  k.add(shell, rbox(1.80, .06, .66, .024, 3), top).add(dark, rbox(1.66, .012, .54, .008), T(at(0, .031, 0)));
  // switch bank
  for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) { const x = .22 + i * .095, z = -.12 + r * .15; k.add(steel, bevelCyl(.016, .012, .003, 16), T(at(x, .036, z))).add(steel, bar([0, 0, 0], [0, .038, (i + r) % 3 ? -.018 : .018], .0055, 10), T(at(x, .046, z))); k.add([bag.paint('#17a865', .3, 0, { emissive: '#17d878', emissiveIntensity: 1.6 }), bag.paint('#ffc61a', .3, 0, { emissive: '#ffb000', emissiveIntensity: 1.4 })][(i * 3 + r) % 4 ? 0 : 1]!, new THREE.SphereGeometry(.0075, 12, 8), T(at(x, .040, z - .045))); }
  k.add(knob, bevelCyl(.034, .028, .006, 28), T(at(.30, .036, .17))).add(steel, rbox(.005, .004, .03, .001), T(at(.30, .066, .158))).add(knob, bevelCyl(.034, .028, .006, 28), T(at(.42, .036, .17))).add(steel, rbox(.005, .004, .03, .001), T(at(.43, .066, .16)));
  k.add(steel, bevelCyl(.024, .014, .003, 24), T(at(.62, .036, .17))).add(bag.paint('#ffc61a', .4), rbox(.007, .05, .028, .003), T(at(.62, .07, .17)));   // arming key
  // big button: hazard plate, collar, dome
  const hz = canvasTex(bag, 256, 256, c => { c.fillStyle = '#ffc61a'; c.fillRect(0, 0, 256, 256); c.fillStyle = '#14181f'; for (let i = -8; i < 16; i += 2) { c.beginPath(); c.moveTo(i * 32, 0); c.lineTo(i * 32 + 32, 0); c.lineTo(i * 32 + 288, 256); c.lineTo(i * 32 + 256, 256); c.fill(); } }); const hm = propMaterial(bag.own(new THREE.MeshStandardMaterial({ map: hz, roughness: .45 })), bag.sh);
  const bx = -.52, bz = .03; k.add(hm, uvBox(rbox(.40, .018, .40, .012), .4), T(at(bx, .040, bz))).add(dark, rbox(.31, .016, .31, .02), T(at(bx, .050, bz))).add(steel, new THREE.TorusGeometry(.112, .016, 16, 48).rotateX(Math.PI / 2), T(at(bx, .064, bz))).add(dark, cyl(.11, .11, .05, 36), T(at(bx, .05, bz)));
  // screens on a raised back
  const screen = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => { const t = canvasTex(bag, Math.round(w * 1400), Math.round(h * 1400), draw); return propMaterial(bag.own(new THREE.MeshStandardMaterial({ color: '#05070a', emissive: '#ffffff', emissiveMap: t, emissiveIntensity: .9, roughness: .18 })), bag.sh); };
  const sA = screen(.62, .34, c => { const { width: w, height: h } = c.canvas; c.fillStyle = '#0c2340'; c.fillRect(0, 0, w, h); c.strokeStyle = '#2c557f'; c.lineWidth = 2; for (let i = 1; i < 8; i++) { c.beginPath(); c.moveTo(i * w / 8, 0); c.lineTo(i * w / 8, h); c.moveTo(0, i * h / 6); c.lineTo(w, i * h / 6); c.stroke(); } c.strokeStyle = '#ff8a4c'; c.lineWidth = 9; c.lineCap = 'round'; c.beginPath(); c.moveTo(w * .06, h * .9); c.bezierCurveTo(w * .3, h * .1, w * .45, h * .02, w * .92, h * .55); c.stroke(); c.fillStyle = '#fff'; c.font = `600 ${h * .11}px ${FONT}`; c.fillText('ALTITUDE', w * .05, h * .15); c.fillStyle = '#7fd4ff'; c.font = `500 ${h * .085}px ${FONT}`; c.fillText('READY', w * .78, h * .15); });
  const sB = screen(.62, .34, c => { const { width: w, height: h } = c.canvas; c.fillStyle = '#f3f7fc'; c.fillRect(0, 0, w, h); c.fillStyle = '#14213d'; c.font = `700 ${h * .13}px ${FONT}`; c.fillText('Launch checklist', w * .06, h * .19); ['Rail is up', 'Rocket is on', 'People are clear', 'Key is in'].forEach((s, i) => { const y = h * (.36 + i * .165); c.fillStyle = i < 3 ? '#17a865' : '#d5deec'; c.beginPath(); c.roundRect(w * .06, y - h * .085, h * .11, h * .11, 8); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 6; if (i < 3) { c.beginPath(); c.moveTo(w * .06 + h * .028, y - h * .03); c.lineTo(w * .06 + h * .05, y - h * .006); c.lineTo(w * .06 + h * .085, y - h * .06); c.stroke(); } c.fillStyle = '#4a5878'; c.font = `500 ${h * .1}px ${FONT}`; c.fillText(s, w * .06 + h * .17, y); }); });
  const back = at(0, 1.09, -.31, 0, -.16), B = (m: THREE.Matrix4) => back.clone().multiply(m); k.add(shell, rbox(1.62, .50, .085, .026, 3), back).add(trim, rbox(1.628, .03, .092, .01), B(at(0, .225, 0)));
  [[-.39, sA], [.39, sB]].forEach(([x, m]) => { k.add(dark, rbox(.70, .40, .02, .012), B(at(x as number, -.015, .038))).add(m as THREE.Material, new THREE.PlaneGeometry(.62, .34), B(at(x as number, -.015, .0492))); });
  k.add(steel, bar([.74, 1.3, -.34], [.74, 2.15, -.34], .007)).add(rubber, new THREE.SphereGeometry(.014, 12, 8), at(.74, 2.16, -.34)).add(steel, bar([-.70, 1.3, -.34], [-.70, 1.42, -.34], .012)); const lamp = bag.paint('#ff7a1f', .25, 0, { emissive: '#ff5a00', emissiveIntensity: .7 }); k.add(lamp, bevelCyl(.035, .08, .016, 24), at(-.70, 1.42, -.34));
  g.add(k.build('desk'));
  const red = bag.paint('#e3170f', .22, 0, { emissive: '#5a0400', emissiveIntensity: .5 }), kb = new Kit(bag), dome = new THREE.SphereGeometry(.105, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, .55, 1); kb.add(red, dome, at(0, .032, 0)).add(red, cyl(.105, .105, .034, 40, true), at(0, .016, 0)); const button = kb.build('launchButton'); button.applyMatrix4(T(at(bx, .062, bz))); g.add(button);
  const glass = propMaterial(bag.own(new THREE.MeshStandardMaterial({ color: '#ffb2a0', transparent: true, opacity: .22, roughness: .06, depthWrite: false, side: THREE.DoubleSide })), bag.sh), kc = new Kit(bag); kc.add(glass, rbox(.29, .13, .29, .02), at(0, .065, .145)).add(steel, bar([-.145, 0, 0], [.145, 0, 0], .007)); const cover = new THREE.Group(); cover.name = 'buttonCover'; const cb = kc.build('coverMesh'); cb.traverse(o => { o.castShadow = false; }); cover.add(cb); const hinge = new THREE.Group(); hinge.applyMatrix4(T(at(bx, .060, bz - .145))); hinge.add(cover); cover.rotation.x = -1.95; g.add(hinge);
  return { group: g, button, cover, lamp };
}
/** concrete slab with worn painted target */
export async function pad(bag: Bag, site: SiteId, size: number, label: string): Promise<THREE.Group> {
  const k = new Kit(bag), con = await bag.pbr('concrete_floor_worn_001', { tint: site === 'desert' || site === 'mars' ? '#f0d9c0' : '#f2efe8', bump: 1.4 }), P = PAL[site], half = size / 2;
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.add(con, rbox(half - .015, .34, half - .015, .025, 2), at(x * half / 2, -.12, z * half / 2), 3.1);
  const t = canvasTex(bag, 1024, 1024, c => {
    const r = rng(5); c.translate(512, 512); const ring = (R: number, w: number, col: string) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(0, 0, R, 0, 7); c.stroke(); }; ring(400, 44, P.a); ring(300, 14, '#ffffff'); ring(116, 14, '#ffffff'); c.fillStyle = '#ffffff'; for (let i = 0; i < 4; i++) { c.save(); c.rotate(i * Math.PI / 2); c.fillRect(-7, 122, 14, 172); c.beginPath(); c.moveTo(0, 348); c.lineTo(-26, 312); c.lineTo(26, 312); c.fill(); c.restore(); }
    c.fillStyle = '#ffffff'; c.font = `800 62px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; for (let i = 0; i < label.length; i++) { c.save(); c.rotate((i - (label.length - 1) / 2) * .125); c.fillText(label[i]!, 0, -400); c.restore(); }
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) { c.save(); c.translate(x * 460, z * 460); c.fillStyle = P.b; c.beginPath(); c.moveTo(x * 40, z * 40); c.lineTo(-x * 90, z * 40); c.lineTo(x * 40, -z * 90); c.fill(); c.restore(); }
    c.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 5200; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 720; c.globalAlpha = .12 + r() * .5; const s = 1 + r() ** 4 * 11; c.beginPath(); c.ellipse(Math.cos(a) * d, Math.sin(a) * d, s, s * (.4 + r()), r() * 6, 0, 7); c.fill(); }
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; const g = c.createRadialGradient(0, 0, 0, 0, 0, 210); g.addColorStop(0, 'rgba(30,24,20,.62)'); g.addColorStop(.5, 'rgba(40,32,26,.28)'); g.addColorStop(1, 'rgba(40,32,26,0)'); c.fillStyle = g; c.fillRect(-512, -512, 1024, 1024);
  });
  const m = propMaterial(bag.own(new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: .75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false })), bag.sh); k.add(m, new THREE.PlaneGeometry(size - .1, size - .1).rotateX(-Math.PI / 2), at(0, .0525, 0));
  const g = k.build('pad'); g.traverse(o => { if ((o as THREE.Mesh).material === m) { o.castShadow = false; o.renderOrder = 1; } }); return g;
}
/** ring of stakes and rope round a cleared circle, used where there is no slab */
export async function stakedCircle(bag: Bag, site: SiteId, x: number, z: number, R: number, ground: (x: number, z: number) => number): Promise<THREE.Group> {
  const k = new Kit(bag), P = PAL[site], stake = bag.paint('#f3f0e6', .5), tip = bag.paint(P.a, .45), rope = bag.paint(site === 'moon' || site === 'mars' ? '#dfe5ea' : '#d9c49a', .9), n = 14, pts: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + .2, px = x + Math.cos(a) * R, pz = z + Math.sin(a) * R, y = ground(px, pz); pts.push(new THREE.Vector3(px, y + .5, pz)); k.add(stake, cyl(.018, .022, .72, 10), at(px, y + .26, pz)).add(tip, cyl(.023, .023, .1, 10), at(px, y + .56, pz)).add(tip, new THREE.SphereGeometry(.026, 10, 6), at(px, y + .62, pz)); }
  for (let i = 1; i < n; i++) { const a = pts[i - 1]!, b = pts[i]!, c = new THREE.CatmullRomCurve3([a, a.clone().lerp(b, .5).add(new THREE.Vector3(0, -.13, 0)), b]); k.add(rope, new THREE.TubeGeometry(c, 10, .008, 6)); } return k.build('circle');
}
export function cable(bag: Bag, pts: [number, number][], ground: (x: number, z: number) => number, r = .016, color = '#20242b'): THREE.Mesh {
  const c = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'catmullrom', .6), n = Math.ceil(c.getLength() / .25), q = c.getSpacedPoints(n).map((p, i) => { const w = Math.sin(i * .21) * .09 + Math.sin(i * .073 + 2) * .16; p.x += w; p.z += w * .6; p.y = ground(p.x, p.z) + r * .7; return p; }); const m = new THREE.Mesh(bag.own(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q), n * 2, r, 7)), bag.paint(color, .6)); m.castShadow = m.receiveShadow = true; m.name = 'cable'; return m;
}
export class Windsock {
  readonly group = new THREE.Group(); private segs: THREE.Object3D[] = []; private head = new THREE.Group(); private a = 0; private lift = 0;
  constructor(bag: Bag, site: SiteId, h = 5.2) {
    const k = new Kit(bag), white = bag.paint('#f5f4ef', .5), P = PAL[site], steel = bag.paint('#b9c0c6', .35, .85); k.add(white, cyl(.034, .055, h, 16), at(0, h / 2, 0)).add(steel, bevelCyl(.17, .03, .008, 24), at(0, 0, 0)).add(steel, bevelCyl(.045, .08, .01, 16), at(0, h - .02, 0)); for (let i = 0; i < 4; i++) k.add(steel, bevelCyl(.013, .05, .003, 8), at(Math.cos(i * 1.57 + .78) * .13, .02, Math.sin(i * 1.57 + .78) * .13)); this.group.add(k.build('mast')); this.head.position.y = h - .1; this.group.add(this.head);
    const kh = new Kit(bag); kh.add(steel, new THREE.TorusGeometry(.26, .011, 8, 32).rotateY(Math.PI / 2), at(.30, 0, 0)); for (const s of [-1, 1]) kh.add(steel, bar([0, s * .03, 0], [.30, s * .26, 0], .006)); this.head.add(kh.build('hoop')); let parent: THREE.Object3D = this.head; const N = 6, L = .36;
    for (let i = 0; i < N; i++) { const r0 = .26 - i * .024, r1 = r0 - .024, g = bag.own(new THREE.CylinderGeometry(r1, r0, L * 1.04, 28, 3, true)); g.rotateZ(-Math.PI / 2); g.translate(L / 2, 0, 0); const j = new THREE.Group(); j.position.x = i ? L : .30; const key = i % 2 ? '#f7f5ef' : P.a, mat = propMaterial(bag.own(new THREE.MeshStandardMaterial({ color: key, roughness: .8, side: THREE.DoubleSide, emissive: key, emissiveIntensity: .06 })), bag.sh), m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; j.add(m); parent.add(j); parent = j; this.segs.push(j); }
  }
  /** wx, wz = direction it blows towards */
  update(t: number, dt: number, wx: number, wz: number, speed: number): void {
    const want = Math.atan2(-wz, wx) + Math.sin(t * .7) * .10 + Math.sin(t * 1.9) * .05; let d = want - this.a; d = Math.atan2(Math.sin(d), Math.cos(d)); this.a += d * Math.min(1, dt * 1.6 + (dt === 0 ? 1 : 0)); const l = Math.min(1, speed / 7.5) * (1 + .12 * Math.sin(t * 1.3)); this.lift += (l - this.lift) * Math.min(1, dt * 2);
    this.head.rotation.y = this.a; this.segs.forEach((s, i) => { const droop = -(1 - Math.min(1, this.lift)) * [.75, .42, .2, .08, .04, .02][i]! * 1.02; s.rotation.z = droop + Math.sin(t * (4 + speed * .5) - i * .9) * .05 * this.lift; s.rotation.y = Math.sin(t * (3.1 + speed * .4) - i * .8) * .06 * this.lift; });
  }
  snap(wx: number, wz: number, speed: number): void { this.a = Math.atan2(-wz, wx); this.lift = Math.min(1, speed / 7.5); }
}
/** triangular pennants on canes; the cloth ripples in the vertex shader and swings with the wind */
export function pennants(bag: Bag, site: SiteId, spots: [number, number][], ground: (x: number, z: number) => number, wind: THREE.IUniform<THREE.Vector3>, time: THREE.IUniform<number>): THREE.Group {
  const k = new Kit(bag), cane = bag.paint('#f3f0e6', .5), P = PAL[site], g = new THREE.Group(); g.name = 'pennants'; const flag = new THREE.PlaneGeometry(.62, .40, 14, 6).translate(.31, 0, 0); const p = flag.attributes.position!; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (1 - p.getX(i) / .62 * .96));
  const mats = [P.a, P.b].map(c => { const m = bag.own(new THREE.MeshStandardMaterial({ color: c, roughness: .75, side: THREE.DoubleSide })); const prev = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { prev.call(m, s, r); s.uniforms.fW = wind; s.uniforms.fT = time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 fW; uniform float fT;').replace('#include <begin_vertex>', `vec3 transformed = position; { vec3 o = instanceMatrix[3].xyz; float s = clamp(fW.z / 7.0, 0.0, 1.0), x = position.x; float el = -(1.0 - s) * 1.35; float ph = o.x * 3.1 + o.z * 1.7; float w = sin(x * 9.0 - fT * (5.0 + fW.z * 0.7) + ph) * 0.09 * x * 1.6 * (0.25 + s) ; float an = atan(-fW.y, fW.x) + sin(fT * 1.1 + ph) * 0.18; vec3 q = vec3(x * cos(el) - position.y * sin(el) * 0.0, position.y + x * sin(el), w); transformed = vec3(q.x * cos(an) + q.z * sin(an), q.y, -q.x * sin(an) + q.z * cos(an)); }`); }; m.customProgramCacheKey = () => 'wflag'; return propMaterial(m, bag.sh); });
  spots.forEach(([x, z]) => { const y = ground(x, z); k.add(cane, cyl(.010, .014, 1.75, 8), at(x, y + .8, z)).add(cane, new THREE.SphereGeometry(.018, 8, 6), at(x, y + 1.68, z)); }); g.add(k.build('canes'));
  mats.forEach((m, j) => { const l = spots.filter((_, i) => i % 2 === j), im = new THREE.InstancedMesh(bag.own(flag.clone()), m, Math.max(1, l.length)); im.count = l.length; l.forEach(([x, z], i) => im.setMatrixAt(i, at(x, ground(x, z) + 1.46, z))); im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true; g.add(im); }); return g;
}
export function rangeSign(bag: Bag, site: SiteId, text: string, small = ''): THREE.Group {
  const k = new Kit(bag), P = PAL[site], post = bag.paint('#f3f0e6', .5), t = canvasTex(bag, 512, 320, c => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, 512, 320); c.fillStyle = P.a; c.fillRect(0, 0, 512, 46); c.fillStyle = '#14213d'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `800 158px ${FONT}`; c.fillText(text, 256, small ? 158 : 186); if (small) { c.font = `600 50px ${FONT}`; c.fillStyle = '#4a5878'; c.fillText(small, 256, 274); } }), m = propMaterial(bag.own(new THREE.MeshStandardMaterial({ map: t, roughness: .45 })), bag.sh);
  k.add(post, rbox(.05, 1.1, .05, .008), at(-.26, .45, -.03)).add(post, rbox(.05, 1.1, .05, .008), at(.26, .45, -.03)).add(post, rbox(.80, .50, .022, .01), at(0, .86, .006)).add(m, new THREE.PlaneGeometry(.77, .47), at(0, .86, .0175)); return k.build('sign');
}
