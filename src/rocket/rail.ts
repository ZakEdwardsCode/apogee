/** The launch rail: 1515-style T-slot extrusion on a tilting head, azimuth ring and tripod. */
import * as THREE from 'three';
import { Geo, UP } from './geo';
import { shared } from './materials';
import { createSkin, setSkin, type SkinMaterial } from './skin';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const RAIL_W = 0.0381;
/** height of the tilt pivot above the ground; the rocket's aft plane rests REST above it, along the rail */
export const PIVOT_HEIGHT = 0.42;
export const REST = 0.17;

export interface RailModel {
  readonly group: THREE.Group;
  setLength(length: number): void;
  /** tilt from vertical and the compass azimuth it leans towards, radians */
  setAim(tilt: number, azimuth: number): void;
  /** world pose of the rocket's origin; t = 0 resting on the stop, 1 = aft plane level with the rail tip */
  slideAnchor(t: number, out?: { position: THREE.Vector3; quaternion: THREE.Quaternion }): { position: THREE.Vector3; quaternion: THREE.Quaternion };
  /** match the rail to a rocket: pass RocketModel.railOffset and its body radius */
  fit(offset: number, bodyRadius: number): void;
  /** soot on the deflector, 0..1 */
  setScorch(k: number): void;
  readonly length: number;
  dispose(): void;
}

let mats: { alu: SkinMaterial; paint: SkinMaterial; plate: SkinMaterial; dial: THREE.MeshPhysicalMaterial } | null = null;
function materials() {
  if (mats) return mats;
  const alu = createSkin(), paint = createSkin(), plate = createSkin();
  setSkin(alu, { kind: 'fin', material: 'aluminium', base: '#f3f4f6', accent: '#f3f4f6', gloss: 0.5, circ: 1, y0: 0, y1: 1, detail: false, fin: [1, 1e5, 0, 0] });
  setSkin(paint, { kind: 'fin', material: 'fibreglass', base: '#ff5a1f', accent: '#ff5a1f', gloss: 0.62, circ: 1, y0: 0, y1: 1, detail: false, fin: [1, 1e5, 0, 0] });
  setSkin(plate, { kind: 'fin', material: 'steel', base: '#c9c9cc', accent: '#c9c9cc', gloss: 0.3, circ: 1, y0: 0, y1: 1, detail: false, fin: [1, 1e5, 0, 0] });
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d')!;
  g.fillStyle = '#14213d'; g.fillRect(0, 0, 1024, 1024); g.translate(512, 512); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let a = 0; a < 360; a += 2) { g.save(); g.rotate((a * Math.PI) / 180); const h = a % 30 === 0 ? 58 : a % 10 === 0 ? 40 : 22; g.fillStyle = a === 0 ? '#ffc61a' : '#fff'; g.fillRect(-2.5, -500, a % 10 ? 4 : 6, h); if (a % 30 === 0) { g.font = `800 ${a % 90 ? 42 : 62}px 'Rubik Variable', Arial, sans-serif`; g.fillText(a % 90 ? String(a) : 'NESW'[a / 90], 0, -400); } g.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
  return (mats = { alu, paint, plate, dial: new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.1 }) });
}

/** cross-section of the extrusion, one quarter then rotated */
function profile(w: number): [number, number][] {
  const h = w / 2, o = w * 0.105, i = w * 0.2, l = w * 0.09, d = w * 0.27, r = w * 0.05;
  const q: [number, number][] = [[h - r, -h], [h, -h + r], [h, -o - 0.0004], [h - 0.0006, -o], [h - l, -o], [h - l, -i], [h - d + w * 0.07, -i], [h - d, -o * 0.8], [h - d, o * 0.8], [h - d + w * 0.07, i], [h - l, i], [h - l, o], [h - 0.0006, o], [h, o + 0.0004], [h, h - r]];
  const out: [number, number][] = [];
  for (let k = 0; k < 4; k++) { const c = [1, 0, -1, 0][k], s = [0, 1, 0, -1][k]; for (const [x, z] of q) out.push([x * c - z * s, x * s + z * c]); }
  return out;
}
function extrusion(g: Geo, w: number, y0: number, y1: number, cz: number) {
  const p = profile(w); let u = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l, k = g.count;
    for (const [q, uu] of [[a, u], [b, u + l]] as const) { g.v(q[0], y0, q[1] + cz, nx, 0, nz, uu, y0, 0); g.v(q[0], y1, q[1] + cz, nx, 0, nz, uu, y1, 0); }
    g.quad(k, k + 1, k + 3, k + 2); u += l;
  }
  const sh = new THREE.Shape(p.map(([x, z]) => new THREE.Vector2(x, z))), tri = THREE.ShapeUtils.triangulateShape(sh.getPoints(), []);
  for (const [y, n] of [[y0, -1], [y1, 1]] as const) { const k = g.count; for (const [x, z] of p) g.v(x, y, z + cz, 0, n, 0, x, z, 0); for (const [a, b, c] of tri) if (n < 0) g.i.push(k + a, k + b, k + c); else g.i.push(k + a, k + c, k + b); }
}
/** square tube between two points */
function strut(g: Geo, a: THREE.Vector3, b: THREE.Vector3, w: number, t = w) {
  const d = b.clone().sub(a), l = d.length(), q = new Geo(); q.col = g.col; q.box(0, 0, 0, w / 2, l / 2, t / 2, 0);
  const y = d.normalize(), x = new THREE.Vector3().crossVectors(y, Math.abs(y.y) > 0.95 ? V(1, 0, 0) : UP).normalize(), z = new THREE.Vector3().crossVectors(x, y);
  g.add(q, new THREE.Matrix4().makeBasis(x, y, z).setPosition(a.clone().add(b).multiplyScalar(0.5)));
}
const mesh = (g: Geo, m: THREE.Material, col = false) => { const q = new THREE.Mesh(g.build(col), m); q.castShadow = q.receiveShadow = true; return q; };

export function makeRailModel(length: number): RailModel {
  const group = new THREE.Group(), turn = new THREE.Group(), tilt = new THREE.Group(), M = materials(), S = shared();
  group.name = 'rail'; group.add(turn, tilt); tilt.position.y = PIVOT_HEIGHT;
  let L = length, off = 0.075, K = 1, tiltA = 0, az = 0;
  const own: THREE.Mesh[] = [], railOwn: THREE.Mesh[] = [];
  const plateMat = createSkin(); setSkin(plateMat, { kind: 'fin', material: 'steel', base: '#c9c9cc', accent: '#c9c9cc', gloss: 0.3, circ: 1, y0: 0, y1: 1, detail: false, fin: [1, 1e5, 0, 0] });
  const soot = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, uniforms: { k: { value: 0 } },
    vertexShader: 'varying vec2 u; void main(){ u = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 u; uniform float k; void main(){ float r = length(u); float a = atan(u.y, u.x); float e = .72 + .12 * sin(a * 7.) + .08 * sin(a * 17. + 2.); gl_FragColor = vec4(vec3(.012), k * .9 * smoothstep(e, e * .15, r)); }',
  }));

  const clear = (list: THREE.Mesh[]) => { for (const m of list) { m.geometry.dispose(); m.removeFromParent(); } list.length = 0; };
  const keep = (list: THREE.Mesh[], parent: THREE.Group, m: THREE.Mesh) => { list.push(m); parent.add(m); };

  function buildBase() {
    clear(own);
    const paint = new Geo(), metal = new Geo(), matte = new Geo(), plate = new Geo(), s = Math.max(1, K * 0.8), reach = 0.72 * s, hub = 0.27;
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i / 3) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), at = (r: number, y: number) => V(c * r, y, q * r);
      strut(paint, at(0.07 * s, hub), at(reach, 0.085), 0.038 * s); strut(paint, at(0.06 * s, 0.13), at(reach * 0.62, 0.142), 0.024 * s);
      // gusset, adjuster screw, knob, rubber foot
      metal.col = [0.6, 0.6, 0.62]; metal.cyl(0.008 * s, 0.012, 0.2, 14, 1, { ox: c * reach, oz: q * reach }); metal.cyl(0.017 * s, 0.108, 0.122, 6, 1, { ox: c * reach, oz: q * reach }); metal.cyl(0.017 * s, 0.05, 0.062, 6, 1, { ox: c * reach, oz: q * reach });
      matte.col = [0.02, 0.02, 0.023]; matte.turned([[0, 0.0], [0.052 * s, 0.0], [0.052 * s, 0.01], [0.03 * s, 0.022], [0, 0.024]], 28, 1, { ox: c * reach, oz: q * reach });
      matte.cyl(0.026 * s, 0.196, 0.222, 18, 1, { ox: c * reach, oz: q * reach });
      for (const r of [0.12, reach * 0.9]) { const p = at(r * s, hub - (hub - 0.085) * ((r * s - 0.07) / (reach - 0.07)) + 0.02 * s); metal.screw(p, UP, 0.007 * s); }
    }
    paint.turned([[0, hub - 0.13], [0.066 * s, hub - 0.13], [0.074 * s, hub - 0.12], [0.074 * s, hub + 0.03], [0.09 * s, hub + 0.045], [0, hub + 0.045]], 44, 0);
    metal.col = [0.68, 0.69, 0.71]; metal.turned([[0, hub + 0.045], [0.150 * s, hub + 0.045], [0.153 * s, hub + 0.048], [0.153 * s, hub + 0.056], [0.150 * s, hub + 0.059], [0.135 * s, hub + 0.059]], 72, 1);
    keep(own, group, mesh(paint, M.paint)); keep(own, group, mesh(metal, S.metal, true)); keep(own, group, mesh(matte, S.matte, true));
    const dial = new Geo(), b = dial.count; for (let i = 0; i <= 72; i++) { const a = (i / 72) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a); for (const r of [0.055, 0.15]) dial.v(c * r * s, hub + 0.0595, q * r * s, 0, 1, 0, 0.5 + (c * r) / 0.3, 0.5 - (q * r) / 0.3, 0); }
    for (let i = 0; i < 72; i++) { const a = b + i * 2; dial.quad(a, a + 2, a + 3, a + 1); }
    keep(own, group, mesh(dial, M.dial));
    // turntable yoke (rotates with azimuth)
    const yoke = new Geo(), ym = new Geo(), h = PIVOT_HEIGHT;
    yoke.cyl(0.05 * s, hub + 0.06, hub + 0.078, 36, 0); for (const x of [-1, 1]) { yoke.box(x * 0.062 * s, (hub + 0.07 + h + 0.03) / 2, 0, 0.0045 * s, (h + 0.03 - hub - 0.07) / 2, 0.042 * s, 0); }
    ym.col = [0.62, 0.62, 0.64]; const pin = new Geo(); pin.col = ym.col; pin.cyl(0.011 * s, -0.09 * s, 0.09 * s, 18, 1); ym.add(pin, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(0, h, 0));
    const lever = new Geo(); lever.col = [0.03, 0.03, 0.035]; lever.cyl(0.02 * s, 0.09 * s, 0.118 * s, 8, 1); const lv = new Geo(); lv.add(lever, new THREE.Matrix4().makeRotationZ(-Math.PI / 2).setPosition(0, h, 0));
    ym.col = [1, 0.65, 0.02]; ym.box(0, hub + 0.0625, -0.142 * s, 0.004, 0.0015, 0.016, 1);
    keep(own, turn, mesh(yoke, M.alu)); keep(own, turn, mesh(ym, S.metal, true)); keep(own, turn, mesh(lv, S.matte, true));
    void plate;
  }
  function buildRail() {
    clear(railOwn);
    const w = RAIL_W * K, cz = -(off + w / 2), rail = new Geo(), hw = new Geo(), pl = new Geo(), mt = new Geo();
    extrusion(rail, w, -0.05, L, cz);
    // splice plates every 1.5 m, end cap, stop collar
    hw.col = [0.6, 0.6, 0.62];
    for (let y = 1.5; y < L - 0.3; y += 1.5) for (const x of [-1, 1]) { rail.box(x * (w / 2 + 0.003 * K), y, cz, 0.003 * K, 0.075 * K, w * 0.4, 0); for (const k of [-0.05, -0.02, 0.02, 0.05]) hw.screw(V(x * (w / 2 + 0.006 * K), y + k * K, cz), V(x, 0, 0), 0.005 * K); }
    mt.col = [0.9, 0.09, 0.03]; mt.box(0, L + 0.004, cz, w * 0.53, 0.007, w * 0.53, 1);
    mt.col = [0.03, 0.03, 0.035]; for (let y = 0.5; y < L; y += 0.5) mt.box(0, y, cz - w / 2 - 0.0002, w * 0.36, y % 1 ? 0.0025 : 0.006, 0.0006, 1);
    pl.box(0, REST - 0.012, cz + w * 0.5 + off * 0.28, w * 0.62, 0.008, off * 0.32, 0); hw.screw(V(0, REST - 0.012, cz - w * 0.52), V(0, 0, -1), 0.006 * K);
    // tilt block tying the rail to the pivot
    pl.box(0, 0, cz + w * 0.5 + (off) * 0.5, 0.05 * Math.max(1, K * 0.8), 0.026, off * 0.5, 0); pl.box(0, 0.02, cz - w * 0.62, w * 0.75, 0.06, 0.004, 0);
    for (const x of [-1, 1]) for (const y of [-0.025, 0.06]) hw.screw(V(x * w * 0.6, y, cz - w * 0.62 - 0.004), V(0, 0, -1), 0.005 * K);
    // blast deflector: 45 degree plate under the nozzle, throwing the flame away from the rail
    const dw = 0.17 * Math.max(1, K * 0.9), dc = new THREE.Matrix4().makeRotationX(0.62).setPosition(0, 0.05, dw * 0.83 - off + 0.012);
    const dg = new Geo(); dg.box(0, 0, 0, dw, 0.004, dw, 0); dg.box(dw, 0.018, 0, 0.004, 0.022, dw, 0); dg.box(-dw, 0.018, 0, 0.004, 0.022, dw, 0); pl.add(dg, dc);
    for (const x of [-1, 1]) for (const z of [-1, 1]) hw.screw(V(x * dw * 0.86, 0.004, z * dw * 0.86).applyMatrix4(dc), V(0, 1, 0).transformDirection(dc), 0.008);
    soot.scale.setScalar(dw * 0.95); soot.quaternion.setFromRotationMatrix(dc).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0))); soot.position.copy(V(0, 0.0055, 0).applyMatrix4(dc)); tilt.add(soot);
    // igniter lead taped down the rail, off to one side
    const lead: THREE.Vector3[] = []; for (let i = 0; i <= 30; i++) { const t = i / 30; lead.push(V(w * 0.62 + Math.sin(t * 9) * 0.01 + t * t * 0.25, REST - 0.02 - t * (REST - 0.02 + PIVOT_HEIGHT - 0.008), cz + w * 0.3 + t * 0.35)); }
    mt.col = [0.75, 0.05, 0.03]; mt.pipe(lead, 0.0022, 6, 1); mt.col = [0.02, 0.02, 0.022]; mt.pipe(lead.map((p) => V(p.x + 0.004, p.y, p.z + 0.003)), 0.0022, 6, 1);
    keep(railOwn, tilt, mesh(rail, M.alu)); keep(railOwn, tilt, mesh(hw, S.metal, true)); keep(railOwn, tilt, mesh(pl, plateMat)); keep(railOwn, tilt, mesh(mt, S.matte, true));
  }
  const q = new THREE.Quaternion(), axis = new THREE.Vector3();
  const aim = () => { axis.set(Math.sin(az) * Math.sin(tiltA), Math.cos(tiltA), -Math.cos(az) * Math.sin(tiltA)); q.setFromUnitVectors(UP, axis); tilt.quaternion.copy(q); turn.rotation.y = -az; };
  buildBase(); buildRail(); aim();
  return {
    group,
    get length() { return L; },
    setLength(l) { if (Math.abs(l - L) > 1e-4) { L = l; buildRail(); } },
    setAim(t, a) { tiltA = t; az = a; aim(); },
    slideAnchor(t, out = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() }) {
      group.updateWorldMatrix(true, false); tilt.updateWorldMatrix(false, false);
      out.position.set(0, REST + (L - REST) * t, 0).applyMatrix4(tilt.matrixWorld); tilt.getWorldQuaternion(out.quaternion); return out;
    },
    fit(offset, bodyR) {
      const k = THREE.MathUtils.clamp(bodyR / 0.09, 1, 3.2);
      if (Math.abs(offset - off) < 1e-4 && Math.abs(k - K) < 0.02) return; const base = Math.abs(k - K) > 0.02; off = offset; K = k; if (base) buildBase(); buildRail();
    },
    setScorch(k) { (soot.material as THREE.ShaderMaterial).uniforms.k.value = k; },
    dispose() { clear(own); clear(railOwn); soot.geometry.dispose(); (soot.material as THREE.Material).dispose(); plateMat.dispose(); group.removeFromParent(); },
  };
}

/** The rail packed for carrying: sections and legs strapped into one bundle, about 1.25 m, lying along +Y. Origin at the handle. */
export function foldedRail(): THREE.Group {
  const g = new THREE.Group(), M = materials(), S = shared(), alu = new Geo(), paint = new Geo(), metal = new Geo(), matte = new Geo(), H = 0.62;
  g.name = 'foldedRail';
  for (const [x, z] of [[-0.021, -0.021], [0.021, -0.021], [-0.021, 0.021]]) { const e = new Geo(); extrusion(e, RAIL_W, -H, H, 0); alu.add(e, new THREE.Matrix4().makeTranslation(x, 0, z)); }
  strut(paint, V(0.022, -H * 0.86, 0.022), V(0.022, H * 0.7, 0.022), 0.036); strut(paint, V(-0.02, -H * 0.86, 0.062), V(-0.02, H * 0.7, 0.062), 0.036); strut(paint, V(0.022, -H * 0.86, 0.062), V(0.022, H * 0.7, 0.062), 0.036);
  for (const [x, z] of [[0.022, 0.022], [-0.02, 0.062], [0.022, 0.062]]) { metal.col = [0.6, 0.6, 0.62]; metal.cyl(0.007, -H * 1.0, -H * 0.84, 12, 1, { ox: x, oz: z }); matte.col = [0.02, 0.02, 0.023]; matte.cyl(0.024, -H * 1.02, -H * 0.985, 24, 1, { ox: x, oz: z }); }
  matte.col = [0.045, 0.07, 0.15];
  for (const y of [-0.38, 0.0, 0.36]) { const w = 0.052; const p = [V(-w, y, -0.046), V(w - 0.004, y, -0.046), V(w, y, -0.03), V(w, y, 0.074), V(w - 0.01, y, 0.086), V(-w + 0.01, y, 0.086), V(-w, y, 0.074)]; for (let i = 0; i < p.length; i++) strut(matte, p[i], p[(i + 1) % p.length], 0.004, 0.034); }
  const hd: THREE.Vector3[] = []; for (let i = 0; i <= 16; i++) { const t = i / 16; hd.push(V(0, -0.09 + t * 0.18, 0.088 + Math.sin(t * Math.PI) ** 0.5 * 0.045)); } matte.col = [0.02, 0.02, 0.022]; matte.pipe(hd, 0.0105, 12, 1);
  g.add(mesh(alu, M.alu), mesh(paint, M.paint), mesh(metal, S.metal, true), mesh(matte, S.matte, true));
  return g;
}
