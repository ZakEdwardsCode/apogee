import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { dissolve, type Section } from './materials';
import type { Rest } from './rest';

type Mat = 'white' | 'coral' | 'teal' | 'rubber' | 'steel' | 'wood' | 'navy' | 'yellow';

/** A trolley with two padded V-stands for a rocket lying down, and a turning pedestal for one standing up. Both are cut to the rocket's size. */
export class Cradle {
  readonly group = new THREE.Group();
  readonly trolley = new THREE.Group(); readonly pedestal = new THREE.Group(); readonly turntable = new THREE.Group();
  readonly showTrolley: Section = { fade: { value: 1 }, target: 1, meshes: [] }; readonly showPedestal: Section = { fade: { value: 0 }, target: 0, meshes: [] };
  /** height of the rocket's axis when lying down, and of its aft plane when standing */
  axis = 1.1; base = .5; floorHalf = new THREE.Vector2(.5, .3); baseRadius = .4;
  private readonly mats: Record<'t' | 'p', Record<Mat, THREE.MeshStandardMaterial>>;
  private L = -1; private r = -1; private R = -1; private rest!: Rest;

  constructor(wood: { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture }) {
    const make = (s: Section): Record<Mat, THREE.MeshStandardMaterial> => {
      const p = (c: string, rough: number, metal = 0): THREE.MeshPhysicalMaterial => new THREE.MeshPhysicalMaterial({ color: c, roughness: rough, metalness: metal, clearcoat: metal ? 0 : rough < .5 ? .6 : 0, clearcoatRoughness: .18 });
      const m = { white: p('#f1f0ea', .38), coral: p('#ff5a35', .36), teal: p('#12939a', .36), rubber: p('#23252b', .82), steel: p('#c3c8cf', .24, 1), navy: p('#1b2c52', .42), yellow: p('#ffc021', .36), wood: new THREE.MeshStandardMaterial({ ...wood, roughness: 1 }) };
      for (const x of Object.values(m)) dissolve(x, s); return m;
    };
    this.mats = { t: make(this.showTrolley), p: make(this.showPedestal) };
    this.pedestal.add(this.turntable); this.group.add(this.trolley, this.pedestal);
  }

  /** R = radius including fins */
  fit(L: number, R: number, rest: Rest): void {
    L = THREE.MathUtils.clamp(L, .25, 12); const r = THREE.MathUtils.clamp(rest.bodyR, .008, .6); R = Math.max(r, R); const o = this.rest as Rest | undefined, near = (a: number, b: number): boolean => Math.abs(a - b) < Math.max(.0006, this.r * .02);
    if (o && Math.abs(L - this.L) < this.L * .004 && Math.abs(r - this.r) < this.r * .01 && Math.abs(R - this.R) < this.R * .02 && near(o.aft, rest.aft) && near(o.fore, rest.fore) && near(o.aftR, rest.aftR) && near(o.foreR, rest.foreR) && near(o.ringR, rest.ringR) && near(o.poke, rest.poke)) return;
    this.L = L; this.r = r; this.R = R; this.rest = { ...rest }; this.buildTrolley(); this.buildPedestal();
  }

  private flush(parent: THREE.Object3D, set: 't' | 'p', parts: Map<Mat, THREE.BufferGeometry[]>): void {
    for (const c of [...parent.children]) if (c instanceof THREE.Mesh) { c.geometry.dispose(); parent.remove(c); }
    for (const [k, g] of parts) { const mesh = new THREE.Mesh(mergeGeometries(g.map((x) => (x.index ? x.toNonIndexed() : x))), this.mats[set][k]); mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh); for (const x of g) x.dispose(); }
  }
  private static add(p: Map<Mat, THREE.BufferGeometry[]>, m: Mat, g: THREE.BufferGeometry, M?: THREE.Matrix4): void { if (M) g.applyMatrix4(M); (p.get(m) ?? p.set(m, []).get(m)!).push(g); }

  private buildTrolley(): void {
    const { L, r, R } = this, P = new Map<Mat, THREE.BufferGeometry[]>(), add = Cradle.add, tr = (x: number, y: number, z: number): THREE.Matrix4 => new THREE.Matrix4().makeTranslation(x, y, z);
    // the bed stops short of the tail so fins hang clear
    const xa = this.rest.aft - L / 2, xf = this.rest.fore - L / 2, x0 = xa - Math.max(.09, r * 1.7), x1 = xf + Math.max(.13, r * 1.9), len = Math.max(.52, x1 - x0), cx = (x0 + x1) / 2, w = THREE.MathUtils.clamp(r * 3.4, .34, .95), top = .78, t = .036;
    const box = (m: Mat, sx: number, sy: number, sz: number, x: number, y: number, z: number, rad = .006): void => add(P, m, new RoundedBoxGeometry(sx, sy, sz, 2, Math.min(rad, sx * .45, sy * .45, sz * .45)), tr(x, y, z));
    // oak-coloured slats, with real gaps
    const n = Math.max(3, Math.round(w / .11)), sw = w / n;
    for (let i = 0; i < n; i++) { const g = new RoundedBoxGeometry(len, .028, sw - .006, 2, .004); this.woodUv(g, i); add(P, 'wood', g, tr(cx, top - .014, -w / 2 + sw * (i + .5))); }
    const legs = Math.max(2, Math.round(len / 1.7) + 1), lx = (i: number): number => cx - len / 2 + .06 + (len - .12) * i / (legs - 1);
    for (const s of [-1, 1]) { box('white', len - .03, .055, t, cx, top - .058, s * (w / 2 - .03)); box('white', len - .12, t, t, cx, .24, s * (w / 2 - .03)); }
    for (let i = 0; i < legs; i++) {
      const x = lx(i); box('white', t, .04, w - .09, x, .24, 0); box('white', t, .045, w - .09, x, top - .06, 0);
      for (const s of [-1, 1]) {
        const z = s * (w / 2 - .03); box('white', t, top - .19, t, x, (top + .12) / 2, z);
        // castor: stem, fork, tyre and hub
        add(P, 'steel', new THREE.CylinderGeometry(.012, .012, .05, 12), tr(x, .115, z)); box('steel', .05, .008, .044, x, .098, z, .003);
        for (const q of [-1, 1]) box('steel', .03, .06, .004, x - .012, .068, z + q * .02, .0015);
        const tyre = new THREE.TorusGeometry(.034, .014, 12, 28); add(P, 'rubber', tyre, tr(x - .018, .048, z)); add(P, 'coral', new THREE.CylinderGeometry(.028, .028, .02, 24).rotateX(Math.PI / 2), tr(x - .018, .048, z));
      }
    }
    // lower shelf in navy, push handle at the nose end
    box('teal', len - .16, .018, w - .11, cx, .262, 0, .004);
    const hx = cx + len / 2, hz = w / 2 - .06, path = new THREE.CatmullRomCurve3([new THREE.Vector3(hx - .01, top - .06, -hz), new THREE.Vector3(hx + .06, top - .02, -hz), new THREE.Vector3(hx + .085, top + .07, -hz), new THREE.Vector3(hx + .09, top + .1, -hz + .04), new THREE.Vector3(hx + .09, top + .1, hz - .04), new THREE.Vector3(hx + .085, top + .07, hz), new THREE.Vector3(hx + .06, top - .02, hz), new THREE.Vector3(hx - .01, top - .06, hz)], false, 'catmullrom', .35);
    add(P, 'steel', new THREE.TubeGeometry(path, 60, .0105, 12)); add(P, 'rubber', new THREE.CylinderGeometry(.0155, .0155, Math.max(.08, 2 * hz - .16), 18).rotateX(Math.PI / 2), tr(hx + .09, top + .1, 0));
    // V-stands: a saddle tangent to the tube on both sides, on a screw column with a hand wheel
    const pad = Math.max(.007, r * .13), th = Math.max(.012, r * .2), dep = Math.max(.035, r * .55), lift = Math.max(.1, r * .5, (R - r) * .35), reach = (q: number): number => (q + pad + th / 2) * Math.SQRT2;
    this.axis = top + lift + reach(Math.max(this.rest.aftR, this.rest.foreR));
    for (const [x, rr] of [[xa, this.rest.aftR], [xf, this.rest.foreR]] as const) {
      const apex = reach(rr), ay = this.axis - apex, arm = Math.max(.05, rr * 1.35);
      for (const q of [-1, 1]) {
        const d = arm / 2 + th * .2;
        add(P, 'yellow', new RoundedBoxGeometry(dep, arm + th * .8, th, 3, Math.min(th * .4, .008)), new THREE.Matrix4().makeTranslation(x, ay + d * Math.SQRT1_2, q * d * Math.SQRT1_2).multiply(new THREE.Matrix4().makeRotationX(q * Math.PI / 4)));
        const pd = arm * .56, off = th / 2 + pad / 2, c = (rr + pad + th / 2);   // padding, centred where the tube touches
        add(P, 'rubber', new RoundedBoxGeometry(dep * 1.12, pd, pad, 3, pad * .45), new THREE.Matrix4().makeTranslation(x, ay + (c + off) * Math.SQRT1_2, q * (c - off) * Math.SQRT1_2).multiply(new THREE.Matrix4().makeRotationX(q * Math.PI / 4)));
      }
      const col = Math.max(.011, r * .16), h = ay - top;
      add(P, 'steel', new THREE.CylinderGeometry(col, col, h, 20), tr(x, top + h / 2, 0)); add(P, 'white', new THREE.CylinderGeometry(col * 1.9, col * 2.3, h * .5, 24), tr(x, top + h * .25, 0)); box('navy', Math.max(.07, dep * 1.7), .012, Math.max(.11, r * 1.5), x, top + .006, 0, .004);
      add(P, 'yellow', new THREE.SphereGeometry(th * .95, 20, 14).scale(Math.min(1.6, dep / th * .5), 1, 1), tr(x, ay, 0));
      add(P, 'coral', new THREE.TorusGeometry(col * 2.9, col * .42, 10, 28).rotateX(Math.PI / 2), tr(x, top + h * .56, 0)); for (let k = 0; k < 3; k++) add(P, 'coral', new THREE.CylinderGeometry(col * .24, col * .24, col * 5.6, 8).rotateZ(Math.PI / 2).rotateY(k * Math.PI / 3), tr(x, top + h * .56, 0));
    }
    this.flush(this.trolley, 't', P); this.floorHalf.set(len / 2 + .1, w / 2 + .1);
  }

  private buildPedestal(): void {
    const { L, r, R } = this, Q = new Map<Mat, THREE.BufferGeometry[]>(), T = new Map<Mat, THREE.BufferGeometry[]>(), add = Cradle.add;
    const rt = THREE.MathUtils.clamp(R * 1.35 + .05, .13, 1.15), h = THREE.MathUtils.clamp(.98 - L * .42, .16, .84), rb = Math.max(rt * .9, .2), v = (x: number, y: number): THREE.Vector2 => new THREE.Vector2(x, y);
    const spin = (pts: THREE.Vector2[], seg = 72): THREE.BufferGeometry => { const g = new THREE.LatheGeometry(pts, seg); return g; };
    if (h > .3) {   // small rockets get a proper column
      const c = Math.min(.07, rt * .42); add(Q, 'white', spin([v(0, 0), v(rb, 0), v(rb, .018), v(rb - .012, .032), v(rb * .72, .05), v(c * 1.5, .09), v(c, .16), v(c, h - .11), v(c * 1.4, h - .07), v(rt * .8, h - .045), v(rt * .8, h - .04)])); add(Q, 'coral', spin([v(c * 1.001, h * .55), v(c * 1.22, h * .55 + .004), v(c * 1.22, h * .55 + .03), v(c * 1.001, h * .55 + .034)]));
    } else add(Q, 'white', spin([v(0, 0), v(rb * 1.12, 0), v(rb * 1.12, .02), v(rb * 1.1, .03), v(rb * 1.02, h - .075), v(rb, h - .05), v(rt * .9, h - .044)]));
    // turning top with degree marks round the rim
    add(T, 'navy', spin([v(rt * .86, h - .044), v(rt * .86, h - .03)])); add(T, 'white', spin([v(rt * .86, h - .031), v(rt - .006, h - .031), v(rt, h - .025), v(rt, h - .006), v(rt - .006, h), v(rt * .93, h)])); add(T, 'teal', spin([v(rt * .93, h), v(rt * .93, h - .003), v(0, h - .003)]));
    for (let i = 0; i < 36; i++) { const big = i % 9 === 0, l = rt * (big ? .16 : .07), g = new THREE.BoxGeometry(rt * (big ? .018 : .009), .0016, l); add(T, big ? 'yellow' : 'white', g, new THREE.Matrix4().makeRotationY(i * Math.PI / 18).multiply(new THREE.Matrix4().makeTranslation(0, h - .0022, rt * .9 - l / 2))); }
    // support ring on posts, open in the middle so the nozzle hangs free
    const g = this.rest.ringR, lift = Math.max(.035, r * .95, this.rest.poke * 1.12 + .012 + r * .2), ri = g * .78, ro = g * 1.02; this.base = h + lift;
    add(T, 'rubber', spin([v(ri, h + lift - .001), v(ro, h + lift - .001), v(ro, h + lift - r * .07 - .003), v(ri, h + lift - r * .07 - .003), v(ri, h + lift - .001)], 48)); add(T, 'steel', spin([v(ri * .98, h + lift - r * .07 - .003), v(ro * 1.05, h + lift - r * .07 - .003), v(ro * 1.05, h + lift - r * .2 - .008), v(ri * .98, h + lift - r * .2 - .008), v(ri * .98, h + lift - r * .07 - .003)], 48));
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, ph = lift - r * .2 - .006, pr = Math.max(.0045, r * .09); add(T, 'yellow', new THREE.CylinderGeometry(pr, pr * 1.3, ph, 14), new THREE.Matrix4().makeTranslation(Math.cos(a) * g * .9, h + ph / 2 - .002, Math.sin(a) * g * .9)); }
    this.flush(this.pedestal, 'p', Q); this.flush(this.turntable, 'p', T); this.baseRadius = rb;
  }

  private woodUv(g: THREE.BufferGeometry, k: number): void {
    const p = g.attributes.position!, n = g.attributes.normal!, u = g.attributes.uv!;
    // one board of the picture is 1/12 of its height: keep each slat inside a single board
    for (let i = 0; i < p.count; i++) { const side = Math.abs(n.getY(i)) > .5 ? p.getZ(i) : p.getY(i); u.setXY(i, p.getX(i) / 1.6 + k * .37, (k * 5 % 12 + .5) / 13 + side * .5); }
  }
  dispose(): void { this.group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); for (const s of Object.values(this.mats)) for (const m of Object.values(s)) m.dispose(); }
}
