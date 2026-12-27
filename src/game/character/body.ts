/**
 * The engineer's body. The skeleton and the clips come from RobotExpressive (CC0, Tomás Laulhé);
 * every surface here is our own, modelled in rig units (the rig is about 4.4 units tall) and rigidly skinned.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { capsule, fixWinding, lathe, merge, onProfile, patch, profile, slab, superEllipsoid, tube } from './shapes';

export type MatKey = 'paint' | 'shell' | 'accent' | 'metal' | 'dark' | 'vest' | 'tape' | 'trim' | 'leather' | 'visor' | 'hat' | 'lamp' | 'print' | 'face';
const V = THREE.Vector3;
const v = (x: number, y: number, z: number): THREE.Vector3 => new V(x, y, z);

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true): THREE.CanvasTexture {
  const el = document.createElement('canvas'); el.width = w; el.height = h; draw(el.getContext('2d')!);
  const t = new THREE.CanvasTexture(el); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; return t;
}
function noiseMaps(): { rough: THREE.Texture; weave: THREE.Texture } {
  let s = 7; const rnd = (): number => (s = (s * 16807) % 2147483647) / 2147483647;
  const rough = canvas(256, 256, (c) => {
    c.fillStyle = '#7a7a7a'; c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 260; i++) { const r = 10 + rnd() * 34, x = rnd() * 256, y = rnd() * 256, g = c.createRadialGradient(x, y, 0, x, y, r); const l = rnd() > 0.5 ? 255 : 0; g.addColorStop(0, `rgba(${l},${l},${l},.10)`); g.addColorStop(1, `rgba(${l},${l},${l},0)`); c.fillStyle = g; c.fillRect(0, 0, 256, 256); }
    c.lineWidth = 0.7; for (let i = 0; i < 90; i++) { c.strokeStyle = `rgba(235,235,235,${0.1 + rnd() * 0.3})`; const x = rnd() * 256, y = rnd() * 256, a = rnd() * 6.3, l = 4 + rnd() * 18; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); }
  }, false);
  const weave = canvas(128, 128, (c) => {
    const im = c.createImageData(128, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
      const over = ((x >> 3) + (y >> 3)) & 1, k = over ? Math.sin(((x & 7) + 0.5) / 8 * Math.PI) : Math.sin(((y & 7) + 0.5) / 8 * Math.PI);
      const g = 90 + 130 * k + (rnd() - 0.5) * 26, i = (y * 128 + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = g; im.data[i + 3] = 255;
    }
    c.putImageData(im, 0, 0);
  }, false);
  for (const t of [rough, weave]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  weave.repeat.set(9, 7); return { rough, weave };
}

export function makeMaterials(): Record<MatKey, THREE.MeshPhysicalMaterial> {
  const { rough, weave } = noiseMaps();
  const m = (o: THREE.MeshPhysicalMaterialParameters): THREE.MeshPhysicalMaterial => new THREE.MeshPhysicalMaterial(o);
  const print = canvas(512, 256, (c) => {
    c.clearRect(0, 0, 512, 256); c.fillStyle = '#fff8ec'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '800 92px "Rubik Variable", Rubik, sans-serif'; c.fillText('LAUNCH', 256, 78); c.fillText('CREW', 256, 178);
  });
  return {
    paint: m({ color: '#0a6fe8', roughness: 0.62, roughnessMap: rough, clearcoat: 1, clearcoatRoughness: 0.09, metalness: 0 }),
    shell: m({ color: '#efe9dc', roughness: 0.66, roughnessMap: rough, clearcoat: 1, clearcoatRoughness: 0.08 }),
    accent: m({ color: '#ff4d10', roughness: 0.6, roughnessMap: rough, clearcoat: 1, clearcoatRoughness: 0.1 }),
    hat: m({ color: '#ffa800', roughness: 0.62, roughnessMap: rough, clearcoat: 1, clearcoatRoughness: 0.12 }),
    metal: m({ color: '#c9ced6', roughness: 0.56, roughnessMap: rough, metalness: 1 }),
    dark: m({ color: '#1d2129', roughness: 0.74 }),
    vest: m({ color: '#ff4a08', roughness: 0.88, bumpMap: weave, bumpScale: 0.6, sheen: 0.7, sheenColor: new THREE.Color('#ffb27a'), sheenRoughness: 0.5, side: THREE.DoubleSide }),
    tape: m({ color: '#e9eef2', roughness: 0.34, metalness: 0.45, bumpMap: weave, bumpScale: 0.25, emissive: '#dfe8ef', emissiveIntensity: 0.06 }),
    trim: m({ color: '#d8f51c', roughness: 0.7, emissive: '#b9e000', emissiveIntensity: 0.12 }),
    leather: m({ color: '#7a4320', roughness: 0.62, bumpMap: rough, bumpScale: 0.8, clearcoat: 0.2, clearcoatRoughness: 0.5 }),
    visor: m({ color: '#05070c', roughness: 0.09, clearcoat: 1, clearcoatRoughness: 0.03, reflectivity: 0.8 }),
    lamp: m({ color: '#fff6d8', emissive: '#ffe7a3', emissiveIntensity: 1.6, roughness: 0.3 }),
    print: m({ map: print, transparent: true, roughness: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    face: m({ color: '#000000', emissive: '#ffffff', emissiveIntensity: 1.5, roughness: 0.12, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  };
}

/** Eyes on the visor. Redrawn only when something changes. */
export type Mood = 'calm' | 'happy' | 'wow' | 'worried' | 'determined' | 'oops' | 'star';
export class Face {
  readonly texture: THREE.CanvasTexture; private c: CanvasRenderingContext2D; private key = '';
  constructor() {
    const el = document.createElement('canvas'); el.width = 512; el.height = 224; this.c = el.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(el); this.texture.colorSpace = THREE.SRGBColorSpace; this.draw('calm', 1, 0, 0);
  }
  draw(mood: Mood, open: number, gx: number, gy: number): void {
    const o = Math.round(open * 8) / 8, px = Math.round(gx * 12), py = Math.round(gy * 8), k = `${mood}${o}${px},${py}`;
    if (k === this.key) return; this.key = k;
    const c = this.c; c.clearRect(0, 0, 512, 224); c.lineCap = 'round'; c.lineJoin = 'round';
    const col = mood === 'oops' ? '#ffb43c' : mood === 'worried' ? '#8fd0ff' : '#5ff0ff';
    c.fillStyle = c.strokeStyle = col; c.shadowColor = col; c.shadowBlur = 16;
    for (const s of [-1, 1]) {
      const x = 256 + s * 96 + px, y = 100 + py; c.save(); c.translate(x, y);
      if (mood === 'happy') { c.lineWidth = 24; c.beginPath(); c.arc(0, 26, 40, Math.PI * 1.14, Math.PI * 1.86); c.stroke(); }
      else if (mood === 'oops') { c.lineWidth = 20; const q = 26; c.beginPath(); c.moveTo(-s * q, -q); c.lineTo(s * q, 0); c.lineTo(-s * q, q); c.stroke(); }
      else if (mood === 'star') { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 22 : 50; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.fill(); }
      else {
        const w = mood === 'wow' ? 64 : 54, h = (mood === 'wow' ? 92 : 78) * Math.max(0.09, o); c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) / 2); c.fill();
        if (o > 0.5) { c.shadowBlur = 0; c.fillStyle = '#ffffff'; c.beginPath(); c.arc(-w * 0.13 + gx * 6, -h * 0.2, 8, 0, 7); c.fill(); }
        if (mood === 'determined' || mood === 'worried') { c.globalCompositeOperation = 'destination-out'; c.shadowBlur = 0; c.beginPath(); const d = mood === 'determined' ? s : -s; c.moveTo(-60, -80); c.lineTo(60, -80); c.lineTo(60, -34 - d * 16); c.lineTo(-60, -34 + d * 16); c.fill(); }
      }
      c.restore();
    }
    c.shadowBlur = 12; c.lineWidth = 9; c.beginPath();
    if (mood === 'happy' || mood === 'star') { c.arc(256, 142, 34, 0.12 * Math.PI, 0.88 * Math.PI); c.stroke(); }
    else if (mood === 'wow') { c.beginPath(); c.ellipse(256, 178, 14, 18, 0, 0, 7); c.fill(); }
    else if (mood === 'worried' || mood === 'oops') { c.arc(256, 204, 30, 1.2 * Math.PI, 1.8 * Math.PI); c.stroke(); }
    else { c.arc(256, 138, 34, 0.24 * Math.PI, 0.76 * Math.PI); c.stroke(); }
    this.texture.needsUpdate = true;
  }
}

/** Torso shape, shared by the shell, waistcoat and tape. */
const TORSO = profile([[0.56, 1.5], [0.72, 1.62], [0.8, 1.85], [0.82, 2.1], [0.77, 2.36], [0.6, 2.56], [0.34, 2.68]], 0.84);

export interface Rig { bones: Map<string, THREE.Bone>; root: THREE.Object3D }

export function buildBody(rig: Rig): { meshes: THREE.SkinnedMesh[]; materials: Record<MatKey, THREE.MeshPhysicalMaterial>; face: Face; height: number } {
  rig.root.updateMatrixWorld(true);
  const list = [...rig.bones.values()], skeletonIndex = new Map(list.map((b, i) => [b.name, i]));
  const buckets = new Map<MatKey, THREE.BufferGeometry[]>();
  const bone = (n: string): THREE.Bone => { const b = rig.bones.get(n); if (!b) throw new Error(`engineer: no bone ${n}`); return b; };
  const at = (n: string): THREE.Vector3 => new V().setFromMatrixPosition(bone(n).matrixWorld);
  /** geometry given in world rest space */
  const add = (n: string, mat: MatKey, ...gs: THREE.BufferGeometry[]): void => {
    for (let g of gs) {
      g = merge([g]); const c = g.attributes.position.count, id = skeletonIndex.get(n)!;
      const si = new Uint16Array(c * 4), sw = new Float32Array(c * 4); for (let i = 0; i < c; i++) { si[i * 4] = id; sw[i * 4] = 1; }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
      (buckets.get(mat) ?? buckets.set(mat, []).get(mat)!).push(g);
    }
  };
  /** geometry modelled along +Y, mapped onto the segment a -> b */
  const along = (g: THREE.BufferGeometry, a: THREE.Vector3, b: THREE.Vector3): THREE.BufferGeometry => {
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), b.clone().sub(a).normalize())); return g.translate(a.x, a.y, a.z);
  };
  const box = (w: number, h: number, d: number, r: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0): THREE.BufferGeometry => {
    const g = new RoundedBoxGeometry(w, h, d, 4, r); g.rotateZ(rz); g.rotateX(rx); g.rotateY(ry); return g.translate(x, y, z);
  };
  const ball = (r: number, p: THREE.Vector3): THREE.BufferGeometry => new THREE.SphereGeometry(r, 24, 18).translate(p.x, p.y, p.z);
  const bellows = (len: number, r: number, rings: number): THREE.BufferGeometry => {
    const pts: [number, number][] = []; const n = rings * 8;
    for (let i = 0; i <= n; i++) { const t = i / n; pts.push([r * (0.86 + 0.14 * Math.cos(t * rings * Math.PI * 2 + Math.PI)), t * len]); }
    return lathe(pts, 20, false);
  };

  /* ---- hips and belt ---- */
  const squash = (g: THREE.BufferGeometry, z = 0.84): THREE.BufferGeometry => { g.scale(1, 1, z); g.computeVertexNormals(); return g; };
  add('Hips', 'dark', squash(lathe([[0.001, 1.08], [0.3, 1.1], [0.48, 1.2], [0.56, 1.36], [0.58, 1.5]], 40), 0.86));
  add('Hips', 'leather', squash(lathe([[0.6, 1.36], [0.665, 1.365], [0.68, 1.4], [0.68, 1.53], [0.665, 1.565], [0.6, 1.57]], 48, false), 0.86));
  add('Hips', 'metal', box(0.26, 0.23, 0.07, 0.05, 0, 1.465, 0.6), box(0.07, 0.17, 0.05, 0.02, -0.04, 1.465, 0.635));
  const BELT = profile([[0.68, 1.2], [0.68, 1.6]], 0.86);
  const pouch = (phi: number, w: number, h: number, d: number): void => {
    const p = onProfile(BELT, phi, 1.32, d * 0.5), ry = Math.atan2(Math.sin(phi), Math.cos(phi) / 0.86);
    add('Hips', 'leather', box(w, h, d, 0.05, p.x, p.y, p.z, ry));
    const f = onProfile(BELT, phi, 1.32 + h * 0.28, d * 0.56); add('Hips', 'leather', box(w * 1.07, h * 0.45, d * 1.04, 0.045, f.x, f.y, f.z, ry));
    const s = onProfile(BELT, phi, 1.32 + h * 0.13, d * 1.1); add('Hips', 'metal', ball(0.026, s));
  };
  pouch(-1.95, 0.36, 0.36, 0.2); pouch(2.35, 0.4, 0.32, 0.22); pouch(0.62, 0.26, 0.26, 0.15);
  { // a spanner in a loop on the left hip and a tape measure on the right
    const p = onProfile(BELT, 1.72, 1.34, 0.12);
    add('Hips', 'leather', box(0.18, 0.1, 0.14, 0.03, p.x, 1.45, p.z, 1.72));
    const sh = new THREE.Shape(); const R = 0.12; sh.absarc(0, 0, R, Math.PI * 0.5 + 0.55, Math.PI * 2.5 - 0.55); sh.lineTo(0.045, 0.02); sh.lineTo(-0.045, 0.02);
    const head = new THREE.ExtrudeGeometry(sh, { depth: 0.045, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3, curveSegments: 24 });
    const sp = merge([head.translate(0, 0.28, -0.022), new RoundedBoxGeometry(0.075, 0.62, 0.05, 3, 0.02).translate(0, -0.1, 0), new THREE.TorusGeometry(0.075, 0.032, 10, 24).translate(0, -0.46, 0)]);
    sp.rotateX(-0.08); sp.rotateY(1.72); add('Hips', 'metal', sp.translate(p.x, 1.42, p.z));
    const q = onProfile(BELT, -1.2, 1.37, 0.09); const tm = lathe([[0.001, -0.07], [0.12, -0.07], [0.145, -0.05], [0.145, 0.05], [0.12, 0.07], [0.001, 0.07]], 28, false); tm.rotateX(Math.PI / 2); tm.rotateY(-1.2);
    add('Hips', 'hat', tm.translate(q.x, q.y, q.z)); const l = onProfile(BELT, -1.2, 1.37, 0.17); add('Hips', 'dark', ball(0.05, l).scale(1, 1, 1));
  }

  /* ---- torso, waistcoat ---- */
  const tors = lathe(Array.from({ length: 26 }, (_, i) => { const y = 1.48 + (i / 25) * 1.22; return [TORSO.r(y), y] as [number, number]; }), 56, false);
  add('Torso', 'shell', squash(tors));
  add('Torso', 'dark', lathe([[0.36, 2.64], [0.4, 2.69], [0.36, 2.74], [0.24, 2.75]], 32));
  const openFront = (y: number): number => 0.17 + Math.max(0, y - 2.05) * 0.75;             // the V at the neck
  const yT = 2.6, yB = 1.56; const side = (s: 1 | -1): THREE.BufferGeometry => s > 0
    ? patch(TORSO, openFront, () => Math.PI + 0.001, yB, yT, 0.012, 0.045, 36, 18, 0.004)
    : patch(TORSO, () => -Math.PI - 0.001, (y) => -openFront(y), yB, yT, 0.012, 0.045, 36, 18, 0.004);
  add('Torso', 'vest', side(1), side(-1));
  const band = (y0: number, y1: number, k: MatKey, o: number): void => {
    add('Torso', k, patch(TORSO, openFront, Math.PI + 0.001, y0, y1, o, 0.012, 36, 3), patch(TORSO, -Math.PI - 0.001, (y) => -openFront(y), y0, y1, o, 0.012, 36, 3));
  };
  band(1.63, 1.83, 'trim', 0.066); band(1.665, 1.795, 'tape', 0.076);
  for (const s of [1, -1]) for (const [c, w, wT] of [[0.66, 0.13, 0.085], [Math.PI - 0.6, 0.13, 0.085]]) { // braces over the shoulders, front and back
    const lo = 1.83, hi = 2.58, lean = (y: number): number => Math.cos(c) > 0 ? 0 : (y - lo) * 0.12;
    const mk = (hw: number, o: number): THREE.BufferGeometry => s > 0 ? patch(TORSO, (y) => c - hw - lean(y), (y) => c + hw - lean(y), lo, hi, o, 0.012, 4, 14) : patch(TORSO, (y) => -c - hw + lean(y), (y) => -c + hw + lean(y), lo, hi, o, 0.012, 4, 14);
    add('Torso', 'trim', mk(w, 0.066)); add('Torso', 'tape', mk(wT, 0.076));
  }
  for (const s of [1, -1]) { // piping down the front opening
    const pts: [number, number, number][] = []; for (let i = 0; i <= 12; i++) { const y = yB + (yT - yB) * (i / 12); const p = onProfile(TORSO, s * openFront(y), y, 0.05); pts.push([p.x, p.y, p.z]); }
    add('Torso', 'trim', tube(pts, 0.024));
  }
  { const pr = patch(TORSO, Math.PI - 0.4, Math.PI + 0.4, 1.92, 2.26, 0.07, 0.002, 20, 8); add('Torso', 'print', outerOnly(pr, 20, 8)); }
  { // badge and status light on the chest, radio on the brace
    const p = onProfile(TORSO, 0, 2.12, 0.01); add('Torso', 'accent', box(0.2, 0.2, 0.05, 0.05, p.x, p.y, p.z, 0, -0.12)); add('Torso', 'lamp', ball(0.045, v(0, 2.12, p.z + 0.03)));
    const q = onProfile(TORSO, 0.98, 2.2, 0.1); add('Torso', 'dark', box(0.17, 0.26, 0.09, 0.03, q.x, q.y, q.z, 1.05, -0.12));
    add('Torso', 'dark', capsule(v(q.x + 0.05, q.y + 0.1, q.z), v(q.x + 0.09, q.y + 0.38, q.z - 0.06), 0.018)); const l = onProfile(TORSO, 0.98, 2.26, 0.16); add('Torso', 'lamp', ball(0.018, l));
  }
  add('Neck', 'dark', along(bellows(0.42, 0.24, 4), at('Neck').add(v(0, -0.06, 0)), at('Head').add(v(0, 0.05, 0))));

  /* ---- head: rounded shell, glass visor, hard hat ---- */
  const hc = at('Head').add(v(0.017, 0.62, 0.02)); const H = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.translate(hc.x, hc.y, hc.z);
  add('Head', 'shell', H(superEllipsoid(0.98, 0.66, 0.84, 0.62, 0.66, 44)));
  const vis = superEllipsoid(0.8, 0.41, 0.3, 0.42, 0.52, 36); add('Head', 'visor', H(vis.translate(0, -0.05, 0.62)));
  add('Head', 'dark', H(superEllipsoid(0.86, 0.47, 0.24, 0.42, 0.52, 36).translate(0, -0.05, 0.58)));
  { // the glowing face floats just inside the glass: a curved sheet matched to the visor front
    const nx = 32, ny = 14, g = new THREE.PlaneGeometry(1.4, 0.62, nx, ny), p = g.attributes.position as THREE.BufferAttribute;
    const e = 0.42, eh = 0.52; for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / 0.8, y = p.getY(i) / 0.41; const cv = (1 - Math.abs(y) ** (2 / e)) ** (e / 2); const z = 0.3 * cv * Math.max(0, 1 - Math.min(1, Math.abs(x) / Math.max(1e-3, cv)) ** (2 / eh)) ** (eh / 2); p.setXYZ(i, p.getX(i), p.getY(i), z + 0.012);
    }
    g.computeVertexNormals(); add('Head', 'face', H(g.translate(0, -0.05, 0.62)));
  }
  for (const s of [1, -1]) { // ear cups
    const cup = lathe([[0.001, 0.16], [0.15, 0.155], [0.23, 0.11], [0.26, 0.02], [0.26, -0.08]], 36); cup.rotateZ(-s * Math.PI / 2); add('Head', 'accent', H(cup.translate(s * 0.99, -0.08, 0)));
    const ring = new THREE.TorusGeometry(0.155, 0.026, 10, 36); ring.rotateY(Math.PI / 2); add('Head', 'metal', H(ring.translate(s * 1.13, -0.08, 0)));
  }
  add('Head', 'metal', H(capsule(v(1.1, 0.02, -0.06), v(1.16, 0.62, -0.16), 0.024, 0.016))); add('Head', 'accent', H(ball(0.075, v(1.165, 0.68, -0.17))));
  { // hard hat: dome, ridge, brim with a peak, lamp
    const dome = superEllipsoid(1.0, 0.66, 0.92, 0.86, 0.9, 48); keepAbove(dome, -0.02); add('Head', 'hat', H(dome.translate(0, 0.36, -0.03)));
    const brim: THREE.Vector2[] = []; for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2, f = Math.max(0, Math.sin(a)); brim.push(new THREE.Vector2(Math.cos(a) * (1.07 + f * 0.0), Math.sin(a) * 0.99 + f ** 1.6 * 0.27 - 0.03)); }
    const br = slab(brim, 0.075, 0.034); const p = br.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const z = p.getZ(i); if (z > 0.55) p.setY(i, p.getY(i) - (z - 0.55) ** 2 * 0.32); } br.computeVertexNormals();
    add('Head', 'hat', H(br.translate(0, 0.32, 0)));
    for (const x of [-0.24, 0, 0.24]) { // moulded ridges front to back
      const pts: [number, number, number][] = []; for (let i = 0; i <= 18; i++) { const t = -1.22 + (i / 18) * 2.44, k = Math.sqrt(1 - x * x); pts.push([x, 0.36 + Math.cos(t) * 0.66 * k ** 1.2 + 0.004, -0.03 + Math.sin(t) * 0.92 * k]); }
      add('Head', 'hat', H(tube(pts, x === 0 ? 0.062 : 0.042)));
    }
    const lamp = lathe([[0.001, 0], [0.13, 0.0], [0.165, 0.03], [0.175, 0.15], [0.16, 0.17], [0.135, 0.165]], 28, false); lamp.rotateX(Math.PI / 2 - 0.2); add('Head', 'dark', H(lamp.translate(0, 0.62, 0.78)));
    const lens = lathe([[0.15, 0], [0.12, 0.035], [0.001, 0.055]], 28); lens.rotateX(Math.PI / 2 - 0.2); add('Head', 'lamp', H(lens.translate(0, 0.59, 0.935)));
    const strap: [number, number, number][] = []; const yS = 0.16; for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 2, ring = Math.sqrt(1 - (yS / 0.66) ** (2 / 0.86)) ** 0.86; const cx = Math.cos(a), cz = Math.sin(a); strap.push([Math.sign(cx) * Math.abs(cx) ** 0.9 * 1.012 * ring, 0.36 + yS + Math.max(0, cz) * 0.05, -0.03 + Math.sign(cz) * Math.abs(cz) ** 0.9 * 0.935 * ring]); }
    strap.pop(); add('Head', 'dark', H(tube(strap, 0.022, true, 80)));
  }
  for (let i = 0; i < 4; i++) { const y = 0.02 - i * 0.085, z = -0.838 * (1 - Math.abs(y / 0.66) ** (2 / 0.62)) ** (0.31); add('Head', 'dark', H(capsule(v(-0.25 + i * 0.02, y, z), v(0.25 - i * 0.02, y, z), 0.022))); } // cooling slots
  for (const s of [1, -1]) add('Head', 'accent', H(superEllipsoid(0.12, 0.05, 0.03, 0.5, 0.5, 20).translate(s * 0.46, -0.1, -0.815)));

  /* ---- arms ---- */
  for (const S of ['L', 'R'] as const) {
    const s = S === 'L' ? 1 : -1, sh = at(`UpperArm${S}`), el = at(`LowerArm${S}`), wr = at(`Palm2${S}`), dir = wr.clone().sub(el).normalize();
    add(`Shoulder${S}`, 'dark', ball(0.2, v(s * 0.66, 2.36, -0.017)));
    const pad = superEllipsoid(0.27, 0.23, 0.27, 0.8, 0.85, 32); pad.rotateZ(-s * 0.25); add(`Shoulder${S}`, 'paint', pad.translate(s * 0.75, 2.4, -0.017));
    const trim = new THREE.TorusGeometry(0.255, 0.028, 10, 40); trim.rotateX(Math.PI / 2); trim.rotateZ(-s * 0.25); add(`Shoulder${S}`, 'accent', trim.translate(s * 0.77, 2.34, -0.017));
    add(`UpperArm${S}`, 'dark', along(bellows(0.72, 0.145, 6), sh, el));
    add(`LowerArm${S}`, 'metal', ball(0.165, el));
    add(`LowerArm${S}`, 'paint', along(lathe([[0.15, 0.08], [0.2, 0.12], [0.245, 0.3], [0.275, 0.6], [0.29, 0.9], [0.285, 1.1], [0.25, 1.16], [0.2, 1.17]], 36), el, wr));
    add(`LowerArm${S}`, 'accent', along(lathe([[0.262, 0.4], [0.292, 0.42], [0.305, 0.5], [0.302, 0.56], [0.27, 0.58]], 36, false), el, wr));
    add(`LowerArm${S}`, 'shell', along(lathe([[0.28, 0.94], [0.312, 0.96], [0.316, 1.06], [0.28, 1.09]], 36, false), el, wr));
    add(`LowerArm${S}`, 'dark', along(bellows(0.26, 0.2, 3), el.clone().addScaledVector(dir, 1.14), wr.clone().addScaledVector(dir, 0.05)));
    // rubber work gloves on the animated fingers
    for (const [palm, f1, f2] of [['Palm1', 'Index', 'Index2'], ['Palm2', 'Middle1', 'Middle2'], ['Palm3', 'Ring1', 'Ring2']]) {
      const k = at(f1 + S), m = at(f2 + S), e = new V().setFromMatrixPosition(bone(f2 + S).children[0].matrixWorld);
      add(palm + S, 'dark', capsule(wr.clone().addScaledVector(dir, 0.04), k, 0.185, 0.165)); add(palm + S, 'accent', ball(0.105, k.clone().addScaledVector(dir, 0.0).add(v(s * 0.085, 0.02, 0.0))));
      add(f1 + S, 'dark', capsule(k, m, 0.122, 0.112)); add(f2 + S, 'dark', capsule(m, e.lerp(m, -0.35), 0.112, 0.1));
    }
    const t1 = at(`Thumb${S}`), t2 = at(`Thumb2${S}`), te = new V().setFromMatrixPosition(bone(`Thumb2${S}`).children[0].matrixWorld);
    add(`Thumb${S}`, 'dark', capsule(t1.clone().lerp(t2, -0.4), t2, 0.13, 0.118)); add(`Thumb2${S}`, 'dark', capsule(t2, te.lerp(t2, -0.3), 0.118, 0.1));
  }

  /* ---- legs and boots ---- */
  for (const S of ['L', 'R'] as const) {
    const s = S === 'L' ? 1 : -1, hip = at(`UpperLeg${S}`), kn = at(`LowerLeg${S}`), an = v(kn.x * 0.98, 0.2, -0.03), foot = at(`Foot${S}`);
    add('Hips', 'metal', ball(0.21, hip).translate(-s * 0.05, 0, 0.02)); add('Hips', 'dark', capsule(v(0, 1.36, 0), hip, 0.24, 0.17));
    add(`UpperLeg${S}`, 'dark', along(bellows(0.6, 0.175, 5), hip, kn)); add(`LowerLeg${S}`, 'metal', ball(0.18, kn));
    add(`LowerLeg${S}`, 'paint', along(lathe([[0.16, 0.05], [0.2, 0.08], [0.24, 0.26], [0.29, 0.46], [0.3, 0.55], [0.27, 0.6]], 36), kn, an));
    add(`LowerLeg${S}`, 'accent', superEllipsoid(0.15, 0.17, 0.08, 0.7, 0.7, 24).translate(kn.x, kn.y + 0.0, kn.z + 0.16));
    const fx = foot.x, sole: THREE.Vector2[] = [];
    for (let i = 0; i < 56; i++) { const a = (i / 56) * Math.PI * 2, z = Math.sin(a), x = Math.cos(a); const w = 0.255 + 0.045 * z - 0.03 * Math.exp(-((z + 0.2) ** 2) * 12); sole.push(new THREE.Vector2(fx + Math.sign(x) * Math.abs(x) ** 0.8 * w, 0.17 + Math.sign(z) * Math.abs(z) ** 0.85 * 0.5)); }
    add(`Foot${S}`, 'dark', slab(sole, 0.13, 0.03));
    add(`Foot${S}`, 'hat', superEllipsoid(0.27, 0.2, 0.3, 0.72, 0.8, 36).translate(fx, 0.2, 0.34));       // steel toe cap, painted
    add(`Foot${S}`, 'leather', superEllipsoid(0.25, 0.27, 0.4, 0.7, 0.75, 36).translate(fx, 0.24, 0.08));
    add(`Foot${S}`, 'leather', lathe([[0.22, 0.2], [0.25, 0.32], [0.255, 0.46], [0.24, 0.52], [0.2, 0.53]], 32).translate(an.x, 0, -0.06));
    const cuff = new THREE.TorusGeometry(0.235, 0.05, 12, 36); cuff.rotateX(Math.PI / 2); add(`Foot${S}`, 'dark', cuff.translate(an.x, 0.52, -0.06));
    for (let i = 0; i < 3; i++) { const y = 0.5 - i * 0.075, z = 0.16 + i * 0.105; add(`Foot${S}`, 'shell', capsule(v(fx - 0.11, y - 0.012, z), v(fx + 0.11, y + 0.012, z), 0.02)); }
  }

  const materials = makeMaterials(), face = new Face(); materials.face.emissiveMap = face.texture; materials.face.map = null; materials.face.alphaMap = null;
  materials.face.blending = THREE.AdditiveBlending;
  const inverses = list.map((b) => b.matrixWorld.clone().invert()), skeleton = new THREE.Skeleton(list, inverses), meshes: THREE.SkinnedMesh[] = [];
  // eight of the stuffs differ only in colour and shine, so they are drawn as one: each corner carries its own colour and shine instead of asking for a new material
  const ONE: MatKey[] = ['paint', 'shell', 'accent', 'hat', 'metal', 'dark', 'trim', 'lamp']; { const all: THREE.BufferGeometry[] = []; for (const k of ONE) { const gs = buckets.get(k); if (!gs) continue; buckets.delete(k); const g = merge(gs), m = materials[k], n = g.attributes.position!.count, A = new Float32Array(n * 4), B = new Float32Array(n * 4), E = new Float32Array(n * 3); for (let i = 0; i < n; i++) { A.set([m.color.r, m.color.g, m.color.b, m.roughness], i * 4); B.set([m.metalness, m.clearcoat, m.clearcoatRoughness, m.roughnessMap ? 1 : 0], i * 4); E.set([m.emissive.r * m.emissiveIntensity, m.emissive.g * m.emissiveIntensity, m.emissive.b * m.emissiveIntensity], i * 3); } g.setAttribute('aA', new THREE.BufferAttribute(A, 4)); g.setAttribute('aB', new THREE.BufferAttribute(B, 4)); g.setAttribute('aE3', new THREE.BufferAttribute(E, 3)); all.push(g); }
    const mat = new THREE.MeshPhysicalMaterial({ roughnessMap: materials.paint.roughnessMap, clearcoat: 1 }); mat.onBeforeCompile = (q) => { q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aA, aB; attribute vec3 aE3; varying vec4 vA, vB; varying vec3 vE3;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vA = aA; vB = aB; vE3 = aE3;'); q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vA, vB; varying vec3 vE3;').replace('#include <map_fragment>', 'diffuseColor.rgb = vA.rgb;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vA.a * mix(1.0, texture2D(roughnessMap, vRoughnessMapUv).g, vB.w);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vB.x;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vE3;').replace('#include <lights_physical_fragment>', THREE.ShaderChunk.lights_physical_fragment.replace('material.clearcoat = clearcoat;', 'material.clearcoat = vB.y;').replace('material.clearcoatRoughness = clearcoatRoughness;', 'material.clearcoatRoughness = vB.z;')); }; mat.customProgramCacheKey = () => 'engineer-one';
    const mesh = new THREE.SkinnedMesh(mergeGeometries(all)!, mat); mesh.name = 'engineer-one'; mesh.bind(skeleton, new THREE.Matrix4()); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; meshes.push(mesh); }
  for (const [k, gs] of buckets) {
    const mesh = new THREE.SkinnedMesh(merge(gs), materials[k]); mesh.name = `engineer-${k}`; mesh.bind(skeleton, new THREE.Matrix4());
    mesh.frustumCulled = false; mesh.castShadow = k !== 'print' && k !== 'face'; mesh.receiveShadow = true; meshes.push(mesh);
  }
  return { meshes, materials, face, height: hc.y + 1.05 };
}

/** keeps only the outer face of a patch, so print does not appear twice */
function outerOnly(g: THREE.BufferGeometry, nu: number, nv: number): THREE.BufferGeometry { const ix = g.index!, out: number[] = []; for (let c = 0; c < nu * nv; c++) for (let k = 0; k < 6; k++) out.push(ix.getX(c * 12 + k)); g.setIndex(out); return g; }
function keepAbove(g: THREE.BufferGeometry, y: number): THREE.BufferGeometry {
  const p = g.attributes.position as THREE.BufferAttribute, ix = g.index!, out: number[] = [];
  for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i), b = ix.getX(i + 1), c = ix.getX(i + 2); if (Math.max(p.getY(a), p.getY(b), p.getY(c)) >= y) out.push(a, b, c); }
  g.setIndex(out); return fixWinding(g);
}
