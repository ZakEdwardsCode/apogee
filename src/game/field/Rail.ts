/**
 * The launch rail: slotted aluminium rail on a braced boom, turntable with a protractor, four levelling legs
 * and a blast plate. Origin = rail foot (LaunchConfig.position), +Y of `boom` = launch direction, slot faces +Z.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { capsule, lathe, merge, tube } from '../character/shapes';
import { smooth } from '../camera/Shot';

const V = THREE.Vector3; const v = (x: number, y: number, z: number): THREE.Vector3 => new V(x, y, z);
/** height of the rail foot above the ground it stands on */
export const FOOT_LIFT = 0.18;
/** the sim starts the rocket this far up the rail (see RAIL_STANDOFF in src/sim/flight.ts) */
export const STANDOFF = 0.25;
type Mat = 'alu' | 'paint' | 'dark' | 'steel' | 'hazard' | 'dial' | 'plate' | 'lamp' | 'yellow';

function tex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true): THREE.CanvasTexture {
  const e = document.createElement('canvas'); e.width = w; e.height = h; draw(e.getContext('2d')!); const t = new THREE.CanvasTexture(e); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
let R = 11; const rnd = (): number => (R = (R * 16807) % 2147483647) / 2147483647;
function materials(): Record<Mat, THREE.MeshPhysicalMaterial> {
  const brushed = tex(64, 512, (c) => { c.fillStyle = '#888'; c.fillRect(0, 0, 64, 512); for (let i = 0; i < 500; i++) { const l = rnd() * 255 | 0; c.fillStyle = `rgba(${l},${l},${l},.16)`; c.fillRect(rnd() * 64, rnd() * 512, 1, 30 + rnd() * 160); } }, false);
  const worn = tex(256, 256, (c) => { c.fillStyle = '#6d6d6d'; c.fillRect(0, 0, 256, 256); for (let i = 0; i < 200; i++) { const x = rnd() * 256, y = rnd() * 256, r = 6 + rnd() * 30, g = c.createRadialGradient(x, y, 0, x, y, r), l = rnd() > 0.45 ? 210 : 40; g.addColorStop(0, `rgba(${l},${l},${l},.2)`); g.addColorStop(1, `rgba(${l},${l},${l},0)`); c.fillStyle = g; c.fillRect(0, 0, 256, 256); } }, false);
  const hz = tex(128, 128, (c) => { c.fillStyle = '#ffc200'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#171a20'; for (let i = -1; i < 3; i++) { c.beginPath(); const x = i * 64; c.moveTo(x, 128); c.lineTo(x + 32, 128); c.lineTo(x + 160, 0); c.lineTo(x + 128, 0); c.fill(); } });
  const dial = tex(1024, 1024, (c) => {
    c.fillStyle = '#f7f4ec'; c.fillRect(0, 0, 1024, 1024); c.translate(512, 512); c.strokeStyle = c.fillStyle = '#14213d'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = 0; i < 72; i++) { c.save(); c.rotate(i * Math.PI / 36); c.lineWidth = i % 6 ? 4 : 9; c.beginPath(); c.moveTo(0, -500); c.lineTo(0, i % 2 ? -470 : i % 6 ? -452 : -432); c.stroke(); if (i % 6 === 0) { c.fillStyle = i ? '#14213d' : '#ff5a1f'; c.font = `${i % 18 ? 600 : 800} ${i % 18 ? 50 : 84}px "Rubik Variable", sans-serif`; c.fillText(i % 18 ? String(i * 5) : 'NESW'[i / 18], 0, -380); } c.restore(); }
  });
  const plate = tex(512, 512, (c) => {
    c.fillStyle = '#7d8086'; c.fillRect(0, 0, 512, 512); const g = c.createRadialGradient(256, 230, 10, 256, 230, 250); g.addColorStop(0, '#2b2a2c'); g.addColorStop(0.28, '#4a4346'); g.addColorStop(0.42, '#6d4d63'); g.addColorStop(0.55, '#3f5f93'); g.addColorStop(0.68, '#8d7a4a'); g.addColorStop(1, '#7d8086'); c.fillStyle = g; c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 300; i++) { const a = rnd() * 6.28, r0 = rnd() * 120, r1 = r0 + 30 + rnd() * 110; c.strokeStyle = `rgba(18,16,16,${rnd() * 0.16})`; c.lineWidth = 1 + rnd() * 5; c.beginPath(); c.moveTo(256 + Math.cos(a) * r0, 230 + Math.sin(a) * r0); c.lineTo(256 + Math.cos(a) * r1, 230 + Math.sin(a) * r1); c.stroke(); }
  });
  const m = (o: THREE.MeshPhysicalMaterialParameters): THREE.MeshPhysicalMaterial => new THREE.MeshPhysicalMaterial(o);
  return {
    alu: m({ color: '#d3d8df', metalness: 1, roughness: 0.62, roughnessMap: brushed }), steel: m({ color: '#a4a9b2', metalness: 1, roughness: 0.75, roughnessMap: worn }),
    paint: m({ color: '#ff4d10', roughness: 0.8, roughnessMap: worn, clearcoat: 1, clearcoatRoughness: 0.14 }), yellow: m({ color: '#ffb300', roughness: 0.8, roughnessMap: worn, clearcoat: 0.8, clearcoatRoughness: 0.2 }),
    dark: m({ color: '#22262e', roughness: 0.7 }), hazard: m({ map: hz, roughness: 0.55, clearcoat: 0.5, clearcoatRoughness: 0.3 }), dial: m({ map: dial, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.15 }),
    plate: m({ map: plate, metalness: 0.85, roughness: 0.7, roughnessMap: worn }), lamp: m({ color: '#ff4a3a', emissive: '#ff2a12', emissiveIntensity: 2.2, roughness: 0.3 }),
  };
}

/** four-slot aluminium extrusion, origin at one end, slot faces +-X and +-Z */
function extrusion(w: number, len: number): THREE.BufferGeometry {
  const h = w / 2, g = w * 0.105, lip = w * 0.09, cav = w * 0.25, core = w * 0.17; const q: [number, number][] = [[h, -h * 0.94], [h, -g], [h - lip, -g], [h - lip, -cav], [core + 0.02 * w, -core * 0.9], [core, -core * 0.55], [core, core * 0.55], [core + 0.02 * w, core * 0.9], [h - lip, cav], [h - lip, g], [h, g], [h, h * 0.94], [h * 0.94, h]];
  const s = new THREE.Shape(); let first = true; for (let k = 0; k < 4; k++) { const c = Math.round(Math.cos(k * Math.PI / 2)), n = Math.round(Math.sin(k * Math.PI / 2)); for (const [x, y] of q) { const X = x * c - y * n, Y = x * n + y * c; if (first) { s.moveTo(X, Y); first = false; } else s.lineTo(X, Y); } }
  const e = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false }); e.rotateX(-Math.PI / 2); const uv = e.attributes.uv as THREE.BufferAttribute, p = e.attributes.position as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + p.getZ(i)) * 6, p.getY(i) * 0.6); return e;
}
const box = (w: number, h: number, d: number, r: number, x: number, y: number, z: number): THREE.BufferGeometry => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)).translate(x, y, z);

export interface RailSpec { length: number; /** distance from the rocket's axis to the face of the rail */ offset: number; radius: number; mass: number }

export class Rail {
  readonly group = new THREE.Group(); readonly folded = new THREE.Group();
  /** +Y is the launch direction; the rocket is parented here while it sits on the rail */
  readonly boom = new THREE.Group(); private yaw = new THREE.Group(); private base = new THREE.Group(); private plate = new THREE.Group();
  readonly mats = materials(); private meshes: THREE.Mesh[] = []; private legs: { pivot: THREE.Group; shin: THREE.Object3D; foot: THREE.Object3D }[] = [];
  private ghostMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.34, color: '#27d07d', depthWrite: true, toneMapped: true }); private ghost = false; private key = '';
  spec: RailSpec = { length: 4, offset: 0.06, radius: 0.05, mass: 5 }; private w = 0.04; private spread = 0.6;
  private tilt = 0; private azimuth = 0; private lower = 0; private lowerAz = 0; private deployK = 1; private wobble = 0; private wt = 0;
  foldedLength = 1.8; private cable: THREE.Mesh | null = null; private tq = new THREE.Quaternion(); private ax = new V();

  constructor() { this.group.add(this.base, this.yaw, this.boom, this.plate); this.group.name = 'rail'; this.group.visible = false; }

  setSpec(s: RailSpec): void {
    const k = [s.length, s.offset.toFixed(3), s.radius.toFixed(3), s.mass.toFixed(0)].join(); if (k === this.key) return; this.key = k; this.spec = { ...s };
    for (const m of this.meshes) { m.geometry.dispose(); m.removeFromParent(); } this.meshes = []; this.legs = [];
    for (const g of [this.base, this.yaw, this.plate, this.folded]) g.clear(); this.boom.children.filter((c) => c.userData.rail).forEach((c) => c.removeFromParent());
    this.build(); this.buildFolded(); if (this.ghost) this.setGhost(this.ghostOk);
  }
  private put(parent: THREE.Object3D, mat: Mat, ...gs: THREE.BufferGeometry[]): THREE.Mesh {
    const m = new THREE.Mesh(gs.length > 1 ? merge(gs) : gs[0], this.mats[mat]); m.castShadow = true; m.receiveShadow = true; m.userData.rail = true; m.userData.mat = mat; parent.add(m); this.meshes.push(m); return m;
  }

  private build(): void {
    const { length: L, offset, radius, mass } = this.spec; const w = this.w = THREE.MathUtils.clamp(0.036 + radius * 0.14 + mass * 0.0002, 0.04, 0.12), k = w / 0.04; this.spread = THREE.MathUtils.clamp(0.5 + L * 0.055 + radius * 1.2, 0.6, 2.2);
    const z = -(offset - 0.006) - w / 2;                                   // centre line of the rail behind the rocket
    const B = this.boom, tr = 0.011 * k, off = 0.13 * k;                       // braced strongback
    this.put(B, 'alu', extrusion(w, L).translate(0, 0, z));
    const spars: THREE.BufferGeometry[] = [], y0 = 0.12, y1 = Math.max(0.6, L - 0.25), n = Math.max(3, Math.round((y1 - y0) / (0.3 * k)));
    for (const s of [-1, 1]) spars.push(capsule(v(s * off * 0.55, y0, z - off), v(s * off * 0.55, y1, z - off), tr, tr, 10));
    for (let i = 0; i <= n; i++) {
      const a = y0 + ((y1 - y0) * i) / n, b = y0 + ((y1 - y0) * (i + 1)) / n; const l = v(-off * 0.55, a, z - off), r = v(off * 0.55, a, z - off), c = v(0, a, z - w * 0.4);
      spars.push(capsule(l, r, tr * 0.6, tr * 0.6, 6), capsule(l, c, tr * 0.6, tr * 0.6, 6), capsule(r, c, tr * 0.6, tr * 0.6, 6));
      if (i < n) spars.push(capsule(i % 2 ? r : l, v((i % 2 ? -1 : 1) * off * 0.55, b, z - off), tr * 0.6, tr * 0.6, 6), capsule(l, v(0, b, z - w * 0.4), tr * 0.6, tr * 0.6, 6), capsule(r, v(0, b, z - w * 0.4), tr * 0.6, tr * 0.6, 6));
    }
    this.put(B, 'paint', ...spars);
    const cl: THREE.BufferGeometry[] = [box(w * 1.35, 0.05 * k, w * 1.35, 0.006, 0, L - 0.01, z)]; for (let y = 1; y < L - 0.3; y += 1) cl.push(box(w * 1.3, 0.028 * k, w * 0.9, 0.005, 0, y, z - w * 0.25)); this.put(B, 'dark', ...cl);
    this.put(B, 'paint', box(w * 1.2, 0.03 * k, w * 1.2, 0.006, 0, L + 0.022 * k, z));
    // the stop the rocket rests on
    const lip = Math.max(0.02, offset - radius * 0.35); this.put(B, 'steel', box(w * 1.5, 0.05 * k, w * 1.5, 0.006, 0, STANDOFF - 0.03 * k, z), box(w * 0.8, 0.012 * k, lip, 0.004, 0, STANDOFF - 0.007 * k, z + w / 2 + lip / 2 - 0.004));
    this.put(B, 'dark', box(w * 2.6, 0.2 * k, w * 1.8, 0.01, 0, 0.06, z - w * 0.4));

    // turntable, yoke and protractor
    const r0 = 0.15 * k + offset * 0.4; const top = -0.045;
    this.put(this.base, 'dark', lathe([[0.001, -0.115], [r0 * 0.9, -0.115], [r0 * 1.02, -0.105], [r0 * 1.02, -0.082], [r0 * 0.9, -0.075], [0.001, -0.075]], 48, false));
    const ring = new THREE.CircleGeometry(r0 * 1.28, 64); ring.rotateX(-Math.PI / 2); ring.rotateY(0); this.put(this.base, 'dial', ring.translate(0, -0.066, 0)); this.put(this.base, 'alu', lathe([[r0 * 1.2, -0.095], [r0 * 1.3, -0.09], [r0 * 1.32, -0.075], [r0 * 1.3, -0.064], [r0 * 1.27, -0.063]], 64, false));
    this.put(this.yaw, 'paint', lathe([[0.001, -0.064], [r0 * 0.72, -0.064], [r0 * 0.76, -0.055], [r0 * 0.72, top], [r0 * 0.3, top + 0.004], [0.001, top + 0.004]], 40, false), box(0.012 * k, 0.02, r0 * 0.6, 0.004, 0, -0.056, -r0 * 0.95));
    const yk: THREE.BufferGeometry[] = []; for (const s of [-1, 1]) { yk.push(box(0.014 * k, 0.19 * k, 0.13 * k, 0.006, s * w * 1.5, top + 0.08 * k, z - w * 0.4)); } this.put(this.yaw, 'paint', ...yk);
    const bolt = lathe([[0.001, -w * 1.75], [w * 0.36, -w * 1.75], [w * 0.36, w * 1.75], [0.001, w * 1.75]], 6, false); bolt.rotateZ(Math.PI / 2); this.put(this.yaw, 'steel', bolt.translate(0, 0.03, z - w * 0.4));

    // legs: pivot at the hub, sleeve, inner tube, swivel foot
    for (let i = 0; i < 4; i++) {
      const pivot = new THREE.Group(); pivot.rotation.order = 'YXZ'; pivot.position.set(0, -0.09, 0); const shin = new THREE.Group(), foot = new THREE.Group(); pivot.add(shin); this.base.add(pivot, foot); const sp = this.spread;
      this.put(pivot, 'alu', box(0.05 * k, 0.034 * k, sp * 0.72, 0.008, 0, 0, r0 * 0.7 + sp * 0.36)); this.put(pivot, 'hazard', uvScale(box(0.056 * k, 0.04 * k, sp * 0.24, 0.008, 0, 0, r0 * 0.7 + sp * 0.5), sp * 1.6));
      this.put(pivot, 'dark', box(0.066 * k, 0.05 * k, 0.05 * k, 0.01, 0, 0, r0 * 0.7 + sp * 0.72), box(0.075 * k, 0.05 * k, 0.09 * k, 0.012, 0, -0.012, r0 * 0.86));
      this.put(shin, 'steel', lathe([[0.013 * k, -0.5], [0.013 * k, 0]], 14, false)); this.put(shin, 'steel', lathe([[0.013 * k, 0], [0.013 * k, 0.05 * k]], 14, false)); this.put(shin, 'paint', lathe([[0.001, 0.04 * k], [0.034 * k, 0.04 * k], [0.04 * k, 0.052 * k], [0.034 * k, 0.072 * k], [0.001, 0.074 * k]], 8, false)); shin.position.z = r0 * 0.7 + sp * 0.72;
      this.put(foot, 'dark', lathe([[0.001, 0], [0.07 * k, 0], [0.078 * k, 0.008], [0.07 * k, 0.02], [0.03 * k, 0.034], [0.018 * k, 0.05], [0.001, 0.05]], 28, false)); this.legs.push({ pivot, shin, foot });
    }
    // blast plate: a dished sheet leaning away from the rail
    const ps = THREE.MathUtils.clamp(0.3 + radius * 2.6, 0.36, 1.7), pg = new THREE.PlaneGeometry(ps, ps, 18, 18); const pp = pg.attributes.position as THREE.BufferAttribute; for (let i = 0; i < pp.count; i++) { const u = pp.getX(i) / ps, q = pp.getY(i) / ps; pp.setZ(i, (u * u * 0.12 + Math.max(0, Math.abs(q) - 0.25) * 0.05) * ps); } pg.computeVertexNormals(); pg.rotateX(-Math.PI / 2);
    this.mats.plate.side = THREE.DoubleSide; this.put(this.plate, 'plate', pg.translate(0, 0.012, 0));
    // firing box and lead
    this.put(this.plate, 'yellow', box(0.2, 0.13, 0.15, 0.02, -this.spread * 1.15, 0.065, 0.42)); this.put(this.plate, 'dark', box(0.21, 0.025, 0.16, 0.01, -this.spread * 1.15, 0.13, 0.42), box(0.06, 0.02, 0.02, 0.008, -this.spread * 1.15, 0.16, 0.42), capsule(v(-this.spread * 1.15 + 0.07, 0.13, 0.37), v(-this.spread * 1.15 + 0.07, 0.36, 0.37), 0.005, 0.004, 6)); this.put(this.plate, 'lamp', new THREE.SphereGeometry(0.014, 12, 10).translate(-this.spread * 1.15 - 0.05, 0.145, 0.37));
    this.cable = this.put(this.plate, 'dark', tube([[-this.spread * 1.15, 0.03, 0.34], [-this.spread * 0.95, 0.012, 0.2], [-this.spread * 0.6, 0.012, 0.3], [-this.spread * 0.4, 0.02, 0.1], [-0.12, 0.06, 0.05], [0, 0.2, 0]], 0.006, false, 50));
  }

  private buildFolded(): void {
    const { length: L } = this.spec, n = Math.max(1, Math.ceil(L / 1.95)), fl = this.foldedLength = L / n, w = Math.min(this.w, 0.05), F = this.folded; const gs: THREE.BufferGeometry[] = [];
    const cols = Math.min(n, 3); for (let i = 0; i < n; i++) gs.push(extrusion(w, fl).translate(((i % cols) - (cols - 1) / 2) * (w + 0.008), 0, Math.floor(i / cols) * (w + 0.008) - 0.02));
    this.put(F, 'alu', ...gs); const legs: THREE.BufferGeometry[] = []; for (let i = 0; i < 4; i++) legs.push(box(0.034, 0.7, 0.03, 0.008, (i - 1.5) * 0.04, 0.46, 0.055 + (i % 2) * 0.004)); this.put(F, 'paint', ...legs);
    const drum = lathe([[0.001, 0], [0.085, 0], [0.095, 0.01], [0.095, 0.045], [0.085, 0.055], [0.001, 0.055]], 40, false); this.put(F, 'dark', drum.translate(0, 0.02, 0.015)); this.put(F, 'paint', lathe([[0.06, 0], [0.064, 0.03], [0.001, 0.032]], 28, false).translate(0, -0.012, 0.015));
    const st: THREE.BufferGeometry[] = []; for (const y of [0.22, 0.68, fl - 0.18]) st.push(box(cols * (w + 0.008) + 0.026, 0.045, 0.13, 0.014, 0, y, 0.018)); this.put(F, 'hazard', ...st.map((g) => uvScale(g, 1.4))); this.put(F, 'paint', box(cols * (w + 0.01) + 0.008, 0.03, w + 0.02, 0.008, 0, fl, -0.02));
  }

  /** put the foot at the launch position and stand every leg on the ground under it */
  place(pos: THREE.Vector3, groundAt: (x: number, z: number) => number): void {
    this.group.position.copy(pos); this.groundAt = groundAt; this.settleLegs();
  }
  private groundAt: (x: number, z: number) => number = () => 0;
  private settleLegs(): void {
    const P = this.group.position, k = this.w / 0.04, r = 0.15 * k + this.spec.offset * 0.4, d = r * 0.7 + this.spread * 0.72, e = smooth(this.deployK);
    this.legs.forEach((l, i) => {
      const a = Math.PI / 4 + i * Math.PI / 2, sx = Math.sin(a), sz = Math.cos(a), gx = P.x + sx * d, gz = P.z + sz * d, h = this.groundAt(gx, gz) - P.y;
      l.pivot.rotation.set(-(1 - e) * 1.35, a, 0); const len = Math.max(0.03, -0.09 - h); l.shin.children[0].scale.y = Math.max(0.1, len / 0.5); l.foot.position.set(sx * d * e, Math.min(h, -0.05) * e + (1 - e) * -0.02, sz * d * e); l.foot.visible = e > 0.6; l.shin.visible = e > 0.3;
    });
    this.plate.position.set(0, this.groundAt(P.x, P.z) - P.y, 0); this.plate.scale.setScalar(Math.max(0.001, smooth(this.deployK * 2 - 1)));
  }
  setAim(tilt: number, azimuth: number): void { this.tilt = tilt; this.azimuth = azimuth; this.pose(); }
  /** swing the whole boom down for loading: 0 upright .. angle in radians, towards an azimuth */
  setLowered(angle: number, azimuth: number): void { this.lower = angle; this.lowerAz = azimuth; this.pose(); }
  kick(amount: number): void { this.wobble = amount; this.wt = 0; }
  /** 0 = just dropped, 1 = standing */
  setDeploy(k: number): void { this.deployK = k; this.settleLegs(); this.pose(); }
  private pose(): void {
    const d = railQuat(this.tilt, this.azimuth, this.boom.quaternion); const e = this.deployK >= 1 ? 1 : 1 + 2.2 * (this.deployK - 1) ** 3 + 1.2 * (this.deployK - 1) ** 2;
    const low = this.lower + (1 - e) * 1.35 + this.wobble * Math.sin(this.wt * 22) * Math.exp(-this.wt * 5), az = this.lower ? this.lowerAz : this.azimuth + Math.PI * 0; this.ax.set(Math.cos(az), 0, Math.sin(az)); if (low) d.premultiply(this.tq.setFromAxisAngle(this.ax, -low));
    this.yaw.rotation.y = 0; this.plate.rotation.y = 0;
  }
  update(dt: number): void { if (this.wobble) { this.wt += dt; if (this.wt > 1.4) this.wobble = 0; this.pose(); } this.mats.lamp.emissiveIntensity = 1 + 1.6 * (Math.sin(performance.now() * 0.005) > 0.3 ? 1 : 0); }
  private ghostOk = true;
  setGhost(ok: boolean | null): void {
    this.ghost = ok !== null; if (ok !== null) this.ghostOk = ok; this.ghostMat.color.set(ok ? '#1fd97c' : '#ff3b4e');
    for (const m of this.meshes) if (!this.folded.children.includes(m)) { m.material = ok === null ? this.mats[m.userData.mat as Mat] : this.ghostMat; m.castShadow = ok === null; }
    if (this.cable) this.cable.visible = ok === null; this.boom.visible = true;
  }
  materialsList(): THREE.Material[] { return Object.values(this.mats); }
  dispose(): void { for (const m of this.meshes) m.geometry.dispose(); for (const m of Object.values(this.mats)) { m.map?.dispose(); m.roughnessMap?.dispose(); m.dispose(); } this.ghostMat.dispose(); this.group.removeFromParent(); this.folded.removeFromParent(); }
}
function uvScale(g: THREE.BufferGeometry, k: number): THREE.BufferGeometry { const p = g.attributes.position as THREE.BufferAttribute, uv = g.attributes.uv as THREE.BufferAttribute; g.computeBoundingBox(); const s = g.boundingBox!.getSize(new V()), long = s.z > s.y ? 'z' : 'y'; for (let i = 0; i < uv.count; i++) { const l = long === 'z' ? p.getZ(i) : p.getY(i); uv.setXY(i, (l / Math.max(s.x, 0.05)) * 0.35 * k, ((p.getX(i) + (long === 'z' ? p.getY(i) : p.getZ(i))) / Math.max(s.x, 0.05)) * 0.35); } return g; }

const UP = v(0, 1, 0), dir = new V();
/** launch direction, same convention as the sim: azimuth clockwise from north (-Z) */
export const railDir = (tilt: number, az: number, out = new V()): THREE.Vector3 => out.set(Math.sin(tilt) * Math.sin(az), Math.cos(tilt), -Math.sin(tilt) * Math.cos(az));
export const railQuat = (tilt: number, az: number, out = new THREE.Quaternion()): THREE.Quaternion => out.setFromUnitVectors(UP, railDir(tilt, az, dir));
