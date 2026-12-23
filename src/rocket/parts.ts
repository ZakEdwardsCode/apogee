/** Geometry for individual rocket parts, in the full-stack rocket frame. */
import * as THREE from 'three';
import type { ChuteDesign, FinDesign, MotorDesign, NoseDesign, PayloadType, RocketDesign } from '../core/types';
import { Geo, ZONE, linear, UP } from './geo';
import type { Layout, StageLayout } from './layout';
import { noseProfile } from './layout';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** a set of meshes that use the shared vertex-coloured materials */
export interface Kit { matte: Geo; metal: Geo }
export const kit = (): Kit => ({ matte: new Geo(), metal: new Geo() });
export const RAIL_ANGLE = -Math.PI / 2;                 // rail buttons are always on local -Z
export const finAngle = (i: number, n: number) => RAIL_ANGLE + ((i + 0.5) / n) * Math.PI * 2;

/* ---------- airframe ---------- */

export function noseGeo(n: NoseDesign, R: number, y0: number, segs: number): Geo {
  const g = new Geo(), pts = noseProfile(n, R, 34);
  const lip = Math.min(0.0006, n.length * 0.01);
  g.lathe([[R - lip * 0.8, 0], [R, lip]], segs, ZONE.skin, { oy: y0 });
  g.lathe(pts.map(([r, y], i) => (i === 0 ? [R, lip] : [r, y]) as [number, number]), segs, ZONE.skin, { oy: y0 });
  // shoulder that slides into the tube
  const ri = R - Math.max(n.wall, R * 0.03), sh = Math.min(R * 1.9, n.length * 0.5);
  g.lathe([[ri, 0], [R - lip * 0.8, 0]], segs, ZONE.edge, { oy: y0 });
  g.lathe([[ri * 0.985, -sh], [ri, -sh + 0.001], [ri, 0]], segs, ZONE.raw, { oy: y0 });
  g.lathe([[0, -sh], [ri * 0.985, -sh]], segs, ZONE.raw, { oy: y0 });
  return g;
}

export function tubeGeo(R: number, wall: number, y0: number, y1: number, segs: number): Geo {
  const g = new Geo(); g.tube(R, R - Math.max(wall, R * 0.022), y0, y1, segs, ZONE.skin, ZONE.raw); return g;
}

export function coneGeo(r0: number, r1: number, y0: number, y1: number, wall: number, segs: number, smoothTop: boolean): Geo {
  const g = new Geo(), pts: [number, number][] = [];
  const N = 12, w = Math.max(wall, r0 * 0.022);
  for (let i = 0; i <= N; i++) {
    const t = i / N; const s = smoothTop ? 1 - (1 - t) * (1 - t) * 0.55 - (1 - t) * 0.45 : t;
    pts.push([r0 + (r1 - r0) * s, y0 + (y1 - y0) * t]);
  }
  g.lathe(pts, segs, ZONE.skin);
  g.lathe([[r1, y1], [r1 - w, y1]], segs, ZONE.edge, { vArc: true });
  g.lathe(pts.slice().reverse().map(([r, y]) => [r - w, y] as [number, number]), segs, ZONE.raw);
  g.lathe([[r0 - w, y0], [r0, y0]], segs, ZONE.edge, { vArc: true });
  return g;
}

/* ---------- fins ---------- */

function section(kind: FinDesign['section'], chord: number, t: number): { c: number; h: number }[][] {
  const r = Math.min(0.3, t / 2 / Math.max(chord, t));
  if (kind === 'square') { const e = Math.min(0.0004, t * 0.12) / chord; return [[{ c: 0, h: 0.82 }, { c: e, h: 1 }], [{ c: e, h: 1 }, { c: 0.5, h: 1 }, { c: 1 - e, h: 1 }], [{ c: 1 - e, h: 1 }, { c: 1, h: 0.82 }]]; }
  if (kind === 'diamond') return [[{ c: 0, h: 0.06 }, { c: 0.5, h: 1 }], [{ c: 0.5, h: 1 }, { c: 1, h: 0.06 }]];
  if (kind === 'rounded') {
    const out: { c: number; h: number }[] = [];
    for (let i = 0; i <= 7; i++) { const a = (i / 7) * Math.PI / 2; out.push({ c: r * (1 - Math.cos(a)), h: Math.sin(a) }); }
    for (let i = 0; i <= 7; i++) { const a = (i / 7) * Math.PI / 2; out.push({ c: 1 - r * (1 - Math.sin(a)), h: Math.cos(a) }); }
    return [out];
  }
  const out: { c: number; h: number }[] = [];
  for (let i = 0; i <= 18; i++) {
    const c = Math.min(1, (i / 18) ** 1.7);
    const y = 10 * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4);
    out.push({ c, h: Math.max(i === 0 ? 0 : 0.05, Math.min(1, y)) });
  }
  return [out];
}

/** One fin, standing on a tube of radius R, span along +X, thickness along Z. y0 = aft end of the root chord. */
export function finGeo(f: FinDesign, R: number, y0: number): Geo {
  const g = new Geo(), t = f.thickness, root = f.rootChord;
  if (f.planform === 'grid') return gridFin(f, R, y0);
  const delta = f.planform === 'delta', ell = f.planform === 'elliptical';
  const tip = delta ? Math.max(root * 0.03, 0.002) : ell ? 0 : Math.max(f.tipChord, 0.002);
  const sweep = delta ? root - tip : f.sweep;
  const xr = Math.sqrt(Math.max(0, R * R - t * t * 0.25)) - R * 0.004;
  const st: { x: number; le: number; ch: number; th: number }[] = [];
  const N = ell ? 20 : 3;
  for (let j = 0; j <= N; j++) {
    const s = ell ? Math.sin((j / N) * Math.PI / 2) : j / N;
    const ch = ell ? Math.max(root * Math.sqrt(Math.max(0, 1 - s * s)), t * 0.6) : root + (tip - root) * s;
    const le = ell ? y0 + root / 2 + ch / 2 : y0 + root - sweep * s;
    st.push({ x: xr + (R - xr) + (f.span) * s, le, ch, th: t * (f.section === 'airfoil' ? 1 - 0.3 * s : 1) * (ell ? Math.min(1, 0.35 + ch / (root * 0.4)) : 1) });
  }
  st[0].x = xr;
  const slope = ell ? 0 : sweep / f.span, slopeT = ell ? 0 : (sweep + tip - root) / f.span;
  for (const side of [1, -1]) {
    const prof = section(f.section, root, t);
    for (const run of prof) {
      const cols = run.length, base = g.count;
      const flat = f.section === 'square' && cols === 2;
      for (const q of st) for (let k = 0; k < cols; k++) {
        const a = run[Math.max(0, k - 1)], b = run[Math.min(cols - 1, k + 1)];
        const ny = (q.th / 2) * (b.h - a.h), nz = Math.max(1e-7, q.ch * (b.c - a.c));
        const nx = ny * (run[k].c < 0.5 ? slope : slopeT), l = Math.hypot(nx, ny, nz);
        g.v(q.x, q.le - run[k].c * q.ch, side * run[k].h * q.th / 2, nx / l, ny / l, side * nz / l, run[k].c * q.ch, q.x - R, flat ? ZONE.edge : ZONE.skin);
      }
      for (let j = 0; j < st.length - 1; j++) for (let k = 0; k < cols - 1; k++) {
        const a = base + j * cols + k, b = a + 1, c = a + cols, d = c + 1;
        if (side > 0) g.i.push(a, b, c, b, d, c); else g.i.push(a, c, b, b, c, d);
      }
    }
    // concave epoxy fillet between fin and tube
    const rf = Math.min(R * 0.16, 0.014, f.span * 0.2), pts = prof.flat(), rows = 7, base = g.count;
    const q = st[0];
    for (const p of pts) for (let k = 0; k <= rows; k++) {
      const a = (k / rows) * Math.PI / 2, endT = Math.min(1, Math.min(p.c, 1 - p.c) * 14 + 0.25);
      const rr = rf * endT, z = p.h * q.th / 2 + rr * (1 - Math.cos(a)), xb = Math.sqrt(Math.max(0, R * R - z * z));
      g.v(xb + rr * (1 - Math.sin(a)), q.le - p.c * q.ch, side * z, Math.sin(a), 0, side * Math.cos(a), p.c * q.ch, 0.0001, ZONE.skin);
    }
    for (let j = 0; j < pts.length - 1; j++) for (let k = 0; k < rows; k++) {
      const a = base + j * (rows + 1) + k, b = a + 1, c = a + rows + 1, d = c + 1;
      if (side > 0) g.i.push(a, c, b, b, c, d); else g.i.push(a, b, c, b, d, c);
    }
  }
  // blunt leading/trailing faces of a square section, and the tip
  const last = st[st.length - 1];
  if (f.section === 'square') for (const [c, ny] of [[0, 1], [1, -1]] as const) {
    const base = g.count;
    for (const q of st) for (const s of [1, -1]) g.v(q.x, q.le - c * q.ch, s * 0.82 * q.th / 2, 0, ny, 0, q.x, s * 0.41 * q.th, ZONE.edge);
    for (let j = 0; j < st.length - 1; j++) { const a = base + j * 2; if (ny > 0) g.quad(a, a + 2, a + 3, a + 1); else g.quad(a, a + 1, a + 3, a + 2); }
  }
  if (!ell) {
    const pr = section(f.section, root, t).flat(), base = g.count;
    for (const p of pr) for (const s of [1, -1]) g.v(last.x, last.le - p.c * last.ch, s * p.h * last.th / 2, 1, 0, 0, p.c * last.ch, s * p.h * last.th / 2, ZONE.edge);
    for (let k = 0; k < pr.length - 1; k++) { const a = base + k * 2; g.quad(a, a + 1, a + 3, a + 2); }
  }
  // through-the-wall tab, seen when exploded or in x-ray
  g.box(R * 0.78, y0 + root * 0.5, 0, R * 0.21, root * 0.34, t * 0.46, ZONE.raw);
  return g;
}

function gridFin(f: FinDesign, R: number, y0: number): Geo {
  const g = new Geo(), depth = Math.max(f.rootChord * 0.26, 0.006), W = f.rootChord * 0.72, S = f.span, w = Math.max(f.thickness * 0.55, 0.0008);
  const yc = y0 + f.rootChord * 0.62, x0 = R + S * 0.17, x1 = R + S;
  const bar = (ax: number, az: number, bx: number, bz: number, th: number, d = depth) => {
    const b = new Geo(), l = Math.hypot(bx - ax, bz - az);
    b.box(0, 0, 0, l / 2, d / 2, th / 2, ZONE.skin);
    g.add(b, new THREE.Matrix4().makeRotationY(-Math.atan2(bz - az, bx - ax)).setPosition((ax + bx) / 2, yc, (az + bz) / 2));
  };
  const h = W / 2, ch = h * 0.28;
  const ring: [number, number][] = [[x0, -h], [x1 - ch, -h], [x1, -h + ch], [x1, h - ch], [x1 - ch, h], [x0, h]];
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; bar(p[0], p[1], q[0], q[1], w * 2.2, depth * 1.12); });
  const cell = Math.max(W / 5, 0.006), L = x1 - x0;
  for (let k = -Math.ceil(W / cell); k < Math.ceil((L + W) / cell); k++) for (const s of [1, -1]) {
    // line x = x0 + k*cell + (z*s + h) clipped to the frame
    let za = -h, zb = h; const xa = (z: number) => x0 + k * cell + (s * z + h);
    const solve = (x: number) => (x - x0 - k * cell - h) * s;
    const lo = Math.min(solve(x0), solve(x1)), hi = Math.max(solve(x0), solve(x1));
    za = Math.max(za, lo); zb = Math.min(zb, hi);
    const lim = x1 + h - ch - w, ok = (z: number) => xa(z) + Math.abs(z) <= lim;
    for (let q = 0; q < 40 && za < zb && !ok(za); q++) za += W / 160; for (let q = 0; q < 160 && za < zb && !ok(za); q++) za += W / 160;
    for (let q = 0; q < 200 && zb > za && !ok(zb); q++) zb -= W / 160;
    if (zb - za > cell * 0.25) bar(xa(za), za, xa(zb), zb, w);
  }
  // hinge block, shaft and actuator strut
  const m = new Geo(); m.cyl(depth * 0.36, 0, x0 - R * 0.9, 20, ZONE.edge);
  g.add(m, new THREE.Matrix4().makeRotationZ(-Math.PI / 2).setPosition(R * 0.9, yc, 0));
  g.box(R + S * 0.035, yc, 0, S * 0.045, depth * 0.62, W * 0.2, ZONE.skin);
  for (const s of [1, -1]) g.box(R + S * 0.1, yc, s * W * 0.17, S * 0.07, depth * 0.3, w * 1.4, ZONE.edge);
  return g;
}

/* ---------- small outside hardware ---------- */

const STEEL: [number, number, number] = [0.62, 0.62, 0.64], DARK: [number, number, number] = [0.018, 0.019, 0.022];

function onTube(R: number, a: number, y: number): [THREE.Vector3, THREE.Vector3] {
  const n = V(Math.cos(a), 0, Math.sin(a)); return [n.clone().multiplyScalar(R).setY(y), n];
}
export function screwsAt(k: Kit, R: number, y: number, count: number, size: number, phase = 0.5) {
  k.metal.col = STEEL;
  for (let i = 0; i < count; i++) { const [c, n] = onTube(R, RAIL_ANGLE + ((i + phase) / count) * Math.PI * 2, y); k.metal.screw(c, n, size); }
}
export function vents(k: Kit, R: number, y: number, count: number, r: number) {
  for (let i = 0; i < count; i++) {
    const [c, n] = onTube(R, RAIL_ANGLE + ((i + 0.17) / count) * Math.PI * 2, y), m = new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromUnitVectors(UP, n), V(1, 1, 1));
    const g = new Geo(); g.col = STEEL; g.lathe([[r * 1.7, -r * 0.4], [r * 1.65, r * 0.12], [r * 1.15, r * 0.16], [r, -r * 0.1]], 20, 1); k.metal.add(g, m);
    const h = new Geo(); h.col = [0.004, 0.004, 0.005]; h.lathe([[r, 0], [0, 0]], 20, 1); k.matte.add(h, m);
  }
}
export function railButton(k: Kit, R: number, y: number, s: number, reach: number) {
  const [c, n] = onTube(R, RAIL_ANGLE, y), m = new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromUnitVectors(UP, n), V(1, 1, 1));
  const g = new Geo(); g.col = [0.03, 0.031, 0.034];
  const r = s * 0.5, L = reach;
  g.turned([[r * 1.5, -r * 0.3], [r * 1.5, L - s * 0.95], [r * 1.35, L - s * 0.85], [r * 0.95, L - s * 0.8], [r * 0.55, L - s * 0.7], [r * 0.55, L - s * 0.3], [r * 0.95, L - s * 0.28], [r, L - s * 0.22], [r, L - s * 0.06], [r * 0.92, L], [0, L]], 24, 1);
  k.matte.add(g, m);
  const w = new Geo(); w.col = STEEL; w.screw(V(0, L, 0), UP, r * 0.5); k.metal.add(w, m);
}
export const railReach = (l: Layout) => 0.011 + (l.maxBodyR - l.stages[0].radius);

export function payloadOutside(k: Kit, type: PayloadType, R: number, y0: number, y1: number) {
  const y = (y0 + y1) / 2, s = Math.min(R * 0.34, (y1 - y0) * 0.3);
  const put = (a: number, yy: number) => { const [c, n] = onTube(R, a, yy); return new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromUnitVectors(UP, n), V(1, 1, 1)); };
  if (type === 'camera') for (const a of [0.55, 0.55 + Math.PI]) {
    const m = put(a, y), g = new Geo(); g.col = [0.08, 0.082, 0.09];
    g.lathe([[s * 1.3, -s * 0.6], [s * 1.22, s * 0.12], [s * 1.0, s * 0.3], [s * 0.86, s * 0.3]], 32, 1); g.lathe([[s * 0.86, s * 0.3], [s * 0.78, s * 0.1]], 32, 1); k.metal.add(g, m);
    const l = new Geo(); l.col = [0.012, 0.016, 0.035]; l.lathe([[s * 0.78, s * 0.1], [s * 0.6, s * 0.22], [s * 0.3, s * 0.3], [0, s * 0.32]], 28, 1); k.metal.add(l, m);
    const q = new Geo(); q.col = [0.75, 0.05, 0.03]; q.lathe([[s * 0.86, s * 0.305], [s * 0.82, s * 0.305]], 32, 1); k.matte.add(q, m);
  }
  else if (type === 'altimeter') {
    const m = put(0.55, y), g = new Geo(); g.col = [0.55, 0.56, 0.58]; g.lathe([[s * 0.8, -s * 0.3], [s * 0.78, s * 0.08], [s * 0.6, s * 0.12], [s * 0.56, 0]], 28, 1); k.metal.add(g, m);
    const l = new Geo(); l.col = [0.02, 0.35, 0.12]; l.lathe([[s * 0.56, 0], [0, s * 0.04]], 24, 1); k.metal.add(l, m);
    screwsAt(k, R, y0 + (y1 - y0) * 0.12, 3, Math.min(0.0024, R * 0.05), 0.9);
  } else if (type === 'weather') for (let i = 0; i < 5; i++) {
    const [c, n] = onTube(R, 0.55, y + (i - 2) * s * 0.5), g = new Geo(); g.col = [0.7, 0.71, 0.73];
    g.box(0, 0, 0, s * 0.8, s * 0.06, s * 0.14, 1); k.metal.add(g, new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), n), V(1, 1, 1)));
  }
  else if (type === 'cubesat') screwsAt(k, R, y1 - (y1 - y0) * 0.14, 8, Math.min(0.0026, R * 0.05));
  else if (type === 'egg') vents(k, R, y, 3, Math.min(0.003, R * 0.06));
}

/* ---------- motor ---------- */

export const PROP_COLOUR: Record<MotorDesign['propellant'], string> = { blackpowder: '#3a3a40', sugar: '#f3e3b8', apcp: '#b9bcc4', apcpHot: '#3f74d8', hybrid: '#f6efe0' };

export function motorCases(s: StageLayout, segs: number): Geo {
  const g = new Geo(), y0 = s.y0, y1 = s.y0 + s.motorLength, r = s.motorRadius;
  for (const [x, z] of s.motors) {
    const o = { ox: x, oz: z };
    g.lathe([[r, y0], [r, y1 - r * 0.5]], segs, ZONE.skin, o);
    g.lathe([[r, y1 - r * 0.5], [r * 0.92, y1 - r * 0.22], [r * 0.66, y1 - r * 0.05], [0, y1]], segs, ZONE.skin, o);
  }
  return g;
}
/** centring ring / thrust plate with a hole for every motor */
function holedDisc(g: Geo, R: number, holes: [number, number][], r: number, y: number, th: number) {
  const ring = (rr: number, n: number, cx = 0, cz = 0) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return new THREE.Vector2(cx + Math.cos(a) * rr, cz + Math.sin(a) * rr); });
  const fits = r < R * 0.985 && holes.every(([x, z]) => Math.hypot(x, z) + r < R * 0.999), out = ring(R, 48);
  const hs = fits ? holes.map(([x, z]) => ring(r, 28, x, z)) : [], pts = [...out, ...hs.flat()], tri = THREE.ShapeUtils.triangulateShape(out, hs);
  for (const [yy, n] of [[y, -1], [y + th, 1]] as const) { const b = g.count; for (const p of pts) g.v(p.x, yy, p.y, 0, n, 0, p.x, p.y, 1); for (const [a, c, d] of tri) if (n < 0) g.i.push(b + a, b + c, b + d); else g.i.push(b + a, b + d, b + c); }
}
export function motorHardware(s: StageLayout, plate: [number, number, number]): Kit {
  const k = kit(), r = s.motorRadius, y0 = s.y0, inner = s.aftRadius - Math.max(s.wall, s.aftRadius * 0.022);
  k.matte.col = plate; holedDisc(k.matte, inner, s.motors, r * 0.99, y0 + r * 0.1, Math.max(0.003, s.aftRadius * 0.06));
  const top = y0 + s.motorLength * 0.93;
  holedDisc(k.matte, s.radius - Math.max(s.wall, s.radius * 0.022), s.motors, r * 0.99, top - r * 0.4, Math.max(0.003, s.radius * 0.06));
  for (const [x, z] of s.motors) {
    const o = { ox: x, oz: z }, R = r * 1.13;
    // threaded retainer ring with grip flats
    k.metal.col = [0.72, 0.07, 0.035];
    k.metal.turned([[r * 0.93, y0 - r * 0.2], [R * 0.965, y0 - r * 0.2], [R, y0 - r * 0.16], [R, y0 + r * 0.1], [r * 1.02, y0 + r * 0.12]], 48, 1, o);
    k.metal.turned([[s.exitR < r * 0.86 ? s.exitR * 0.8 : r * 0.5, y0 - r * 0.1], [r * 0.9, y0 - r * 0.1], [r * 0.93, y0 - r * 0.2]], 48, 1, o);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.2832; k.metal.box(x + Math.cos(a) * R, y0 - r * 0.03, z - Math.sin(a) * R, r * 0.035, r * 0.085, r * 0.07, 1, a); }
    k.metal.col = STEEL; k.metal.cyl(r * 0.16, y0 + s.motorLength - 0.0005, y0 + s.motorLength + r * 0.3, 14, 1, o);
  }
  return k;
}
/** Bell nozzle, origin at the throat (gimbal pivot), pointing down. aZone = how much each point glows. */
export function nozzleGeo(s: StageLayout, casingR: number): Geo {
  const g = new Geo(), rt = s.throatR, re = s.exitR, L = s.bell, w = Math.max(re * 0.05, 0.0008);
  const bell = (t: number) => rt + (re - rt) * (1 - (1 - t) ** 1.75) ** 0.92;
  const inn: [number, number][] = [], out: [number, number][] = [], N = 16;
  for (let i = 0; i <= N; i++) { const t = i / N; inn.push([bell(1 - t), -L * (1 - t)]); }
  for (let i = 0; i <= N; i++) { const t = i / N; out.push([bell(1 - t) + w * (1 + 1.4 * t * t), -L * (1 - t)]); }
  const setGlow = (from: number, f: (y: number) => number) => { for (let i = from; i < g.count; i++) g.z[i] = f(g.p[i * 3 + 1]); };
  let b = g.count;
  g.col = [0.055, 0.056, 0.062];
  g.lathe(inn.slice().reverse().map(([r, y]) => [r, y]), 44, 0);         // travels down: faces inward
  setGlow(b, (y) => 0.12 + 0.88 * Math.exp(y / (L * 0.36)));
  b = g.count; const cr = Math.min(casingR * 0.86, rt * 3.2);
  g.col = [0.03, 0.03, 0.033];
  g.lathe([[cr, cr * 0.95], [rt * 1.5, rt * 0.7], [rt * 1.08, rt * 0.22], [rt, 0]], 36, 0); g.lathe([[0, cr * 0.95], [cr, cr * 0.95]].map(([r, y]) => [r, y] as [number, number]), 28, 0);
  setGlow(b, () => 1);
  b = g.count;
  g.col = [0.2, 0.196, 0.2]; g.lathe(out, 48, 0); setGlow(b, (y) => 0.05 * Math.exp(y / (L * 0.5)));
  b = g.count; g.col = [0.42, 0.41, 0.41]; g.lathe([[re, -L], [re + w, -L]], 48, 0); setGlow(b, () => 0.06);
  // stiffening rings
  b = g.count; g.col = [0.5, 0.49, 0.48];
  for (const t of [0.985, 0.62]) { const y = -L * t, r = bell(t) + w; g.turned([[r, y - w * 0.8], [r + w * 0.9, y - w * 0.7], [r + w * 0.9, y + w * 0.7], [r, y + w * 0.8]], 48, 0); }
  setGlow(b, () => 0.03);
  return g;
}
export const throatY = (s: StageLayout) => s.y0 - s.poke + s.bell;

/** Propellant grains with a quarter cut away so the core shape shows. */
export function grainGeo(s: StageLayout, m: MotorDesign): Kit {
  const k = kit(), g = k.matte, ro = m.diameter / 2, rc = Math.min(m.coreDiameter / 2, ro * 0.9), pc = linear(PROP_COLOUR[m.propellant]);
  const hot: [number, number, number] = [Math.min(1, pc[0] * 0.55 + 0.32), pc[1] * 0.5 + 0.09, pc[2] * 0.35 + 0.01];
  const N = 60, a0 = 2.53, A = Math.PI * 1.39;
  const core = (a: number): number => {
    if (m.grain === 'endburner') return 0.0001;
    if (m.grain === 'star') { const p = 6, q = Math.abs(((a * p) / (2 * Math.PI)) % 1 - 0.5) * 2; return rc * (0.62 + 0.95 * q ** 1.6); }
    if (m.grain === 'moonburner') { const e = Math.min(ro - rc, ro * 0.45) * 0.92, c = Math.cos(a - 2.6); return Math.max(1e-4, e * c + Math.sqrt(Math.max(0, rc * rc - e * e * (1 - c * c)))); }
    return rc;
  };
  const free = (s.motorLength - s.motorRadius * 1.2) / m.grainCount, y00 = s.y0 + s.motorRadius * 0.62;
  for (const [x, z] of s.motors) for (let i = 0; i < m.grainCount; i++) {
    const y0 = y00 + free * i + free * 0.025, y1 = y00 + free * (i + 1) - free * 0.025, r1 = ro * 0.965;
    const rin = (a: number) => Math.min(core(a), r1 * 0.94);
    g.col = [0.78, 0.7, 0.55]; g.lathe([[ro * 0.99, y0], [ro * 0.99, y1]], 48, 1, { ox: x, oz: z, a0, a1: a0 + A });
    const wall = (fn: (a: number) => number, inward: boolean) => {
      const b = g.count;
      for (let j = 0; j <= N; j++) {
        const a = a0 + (A * j) / N, r = fn(a), d = (fn(a + 0.01) - fn(a - 0.01)) / 0.02, c = Math.cos(a), q = Math.sin(a);
        let nx = r * c + d * q, nz = r * q - d * c; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; const f = inward ? -1 : 1;
        g.v(x + r * c, y0, z + r * q, nx * f, 0, nz * f, 0, 0, 1); g.v(x + r * c, y1, z + r * q, nx * f, 0, nz * f, 0, 0, 1);
      }
      for (let j = 0; j < N; j++) { const a = b + j * 2; if (inward) g.quad(a, a + 2, a + 3, a + 1); else g.quad(a, a + 1, a + 3, a + 2); }
    };
    if (m.grain !== 'endburner') { g.col = hot; wall(rin, true); }
    for (const [y, ny] of [[y0, -1], [y1, 1]] as const) {
      const b = g.count; g.col = m.grain === 'endburner' && ny < 0 ? hot : pc;
      for (let j = 0; j <= N; j++) { const a = a0 + (A * j) / N, c = Math.cos(a), q = Math.sin(a), r = rin(a); g.v(x + r * c, y, z + r * q, 0, ny, 0, 0, 0, 1); g.v(x + ro * 0.99 * c, y, z + ro * 0.99 * q, 0, ny, 0, 0, 0, 1); }
      for (let j = 0; j < N; j++) { const a = b + j * 2; if (ny < 0) g.quad(a, a + 1, a + 3, a + 2); else g.quad(a, a + 2, a + 3, a + 1); }
    }
    g.col = pc;
    for (const [a, f] of [[a0, 1], [a0 + A, -1]] as const) {
      const c = Math.cos(a), q = Math.sin(a), r = rin(a), b = g.count, nx = q * f, nz = -c * f;
      for (const [rr, y] of [[r, y0], [ro * 0.99, y0], [ro * 0.99, y1], [r, y1]]) g.v(x + rr * c, y, z + rr * q, nx, 0, nz, 0, 0, 1);
      if (f > 0) g.quad(b, b + 3, b + 2, b + 1); else g.quad(b, b + 1, b + 2, b + 3);
    }
  }
  return k;
}

/* ---------- things inside ---------- */

function goreBundle(g: Geo, c: ChuteDesign, r: number, y0: number, y1: number) {
  const A = linear(c.colourA), B = linear(c.colourB), n = 16, h = y1 - y0;
  const prof: [number, number][] = []; for (let i = 0; i <= 10; i++) { const t = i / 10; prof.push([r * (0.55 + 0.45 * Math.sin(Math.PI * t) ** 0.35) * (1 + 0.025 * Math.sin(t * 21)), y0 + h * t]); }
  prof.unshift([0, y0]); prof.push([0, y1]);
  for (let i = 0; i < n; i++) {
    g.col = i % 2 ? A : B; const b = g.count;
    g.lathe(prof, 4, 1, { a0: (i / n) * 6.28319, a1: ((i + 1) / n) * 6.28319 });
    // pleats: push the middle of each gore in and out
    for (let q = b; q < g.count; q++) { const col = (q - b) % 5, k = 1 + 0.05 * Math.sin((col / 4) * Math.PI); g.p[q * 3] *= k; g.p[q * 3 + 2] *= k; g.n[q * 3] += Math.cos((col / 4) * Math.PI) * -Math.sin(((i + col / 4) / n) * 6.28319) * -0.5; g.n[q * 3 + 2] += Math.cos((col / 4) * Math.PI) * Math.cos(((i + col / 4) / n) * 6.28319) * -0.5; }
  }
  g.col = [0.9, 0.88, 0.82];
  for (const t of [0.3, 0.7]) { const p: THREE.Vector3[] = []; for (let j = 0; j < 28; j++) { const a = (j / 28) * 6.28319; p.push(V(Math.cos(a) * r * 1.03, y0 + h * t, Math.sin(a) * r * 1.03)); } g.pipe(p, r * 0.035, 6, 1, true); }
}
export function recoveryGeo(l: Layout, d: RocketDesign): Kit {
  const k = kit(), top = l.stages[l.stages.length - 1], r = (top.radius - top.wall) * 0.86, { y0, y1 } = l.recovery, h = y1 - y0;
  const { main, drogue } = d.recovery;
  const split = main && drogue ? y0 + h * 0.68 : drogue ? y0 : y1;
  if (main) goreBundle(k.matte, main, r, y0 + h * 0.04, split - h * 0.03);
  if (drogue) goreBundle(k.matte, drogue, r * 0.82, split + h * 0.02, y1 - h * 0.08);
  // shock cord zig-zagging up to the nose bulkhead, and down to the airframe
  const cord = (a: number, b: number) => { const p: THREE.Vector3[] = []; const n = 36; for (let i = 0; i <= n; i++) { const t = i / n; p.push(V(Math.sin(t * 17) * r * 0.62 * Math.sin(t * Math.PI) ** 0.5, a + (b - a) * t, Math.cos(t * 11) * r * 0.3)); } k.matte.col = [0.95, 0.62, 0.05]; k.matte.pipe(p, Math.max(r * 0.045, 0.001), 6, 1); };
  cord(y0 - r * 0.9, y0 + h * 0.05); cord(y1 - h * 0.1, y1 + r * 0.05);
  k.matte.col = [0.70, 0.50, 0.30]; k.matte.cyl(top.radius - top.wall * 1.2, y0 - r * 1.05, y0 - r * 0.95, 44, 1);
  k.metal.col = STEEL; const eye: THREE.Vector3[] = []; for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.28319; eye.push(V(Math.cos(a) * r * 0.13, y0 - r * 0.8 + Math.sin(a) * r * 0.13, 0)); } k.metal.pipe(eye, r * 0.03, 8, 1, true);
  return k;
}
export function payloadGeo(type: PayloadType, R: number, y0: number, y1: number): { kit: Kit; board: Geo } {
  const k = kit(), b = new Geo(), h = y1 - y0, y = (y0 + y1) / 2, r = R * 0.86, g = k.matte;
  const plate = (yy: number) => { g.col = [0.72, 0.53, 0.33]; g.cyl(r * 1.04, yy, yy + Math.max(R * 0.05, 0.002), 40, 1); };
  if (type !== 'none') { plate(y0); plate(y1 - Math.max(R * 0.05, 0.002)); k.metal.col = STEEL; for (const s of [1, -1]) k.metal.cyl(R * 0.03, y0, y1, 8, 1, { ox: s * r * 0.72, oz: 0 }); }
  if (type === 'egg') {
    const e = Math.min(r * 0.62, h * 0.32), p: [number, number][] = [];
    for (let i = 0; i <= 20; i++) { const t = (i / 20) * Math.PI, c = -Math.cos(t); p.push([e * Math.sin(t) * (1 - 0.12 * c), c * e * 1.28]); }
    g.col = [0.86, 0.60, 0.42]; g.lathe(p, 32, 1, { oy: y });
    g.col = [0.10, 0.36, 0.75]; g.turned([[e * 0.55, y0 + h * 0.07], [r, y0 + h * 0.07], [r, y - e * 0.12], [e * 1.07, y - e * 0.12], [e * 0.95, y - e * 0.55], [e * 0.4, y - e * 1.22]], 40, 1);
    g.turned([[e * 0.4, y + e * 1.24], [e * 0.86, y + e * 0.8], [r * 0.98, y + e * 0.8], [r * 0.98, y1 - h * 0.07], [0, y1 - h * 0.07]], 40, 1);
  } else if (type === 'camera') {
    g.col = [0.05, 0.052, 0.06]; g.box(0, y, 0, r * 0.5, h * 0.27, r * 0.42, 1); g.col = [0.9, 0.35, 0.05]; g.box(0, y + h * 0.29, 0, r * 0.5, h * 0.02, r * 0.42, 1);
    for (const s of [0, Math.PI]) { const m = new THREE.Matrix4().makeRotationZ(-Math.PI / 2).premultiply(new THREE.Matrix4().makeRotationY(-0.55 - s)); const q = new Geo(); q.col = [0.12, 0.12, 0.13]; const lr = Math.min(R * 0.26, h * 0.22); q.cyl(lr, r * 0.3, r * 0.92, 28, 1); k.metal.add(q, m); }
  } else if (type === 'cubesat') {
    const s = Math.min(r * 0.66, h * 0.42); k.metal.col = [0.75, 0.76, 0.78];
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.metal.box(x * s, y, z * s, s * 0.07, s * 1.04, s * 0.07, 1);
    g.col = [0.02, 0.035, 0.13]; g.box(0, y, 0, s * 0.96, s * 0.97, s * 0.96, 1);
    k.metal.col = [0.85, 0.65, 0.2]; for (let i = -1; i <= 1; i++) { k.metal.box(0, y + i * s * 0.6, 0, s * 0.975, s * 0.012, s * 0.975, 1); }
    k.metal.col = STEEL; k.metal.cyl(s * 0.03, y + s, y + s + h * 0.16, 8, 1, { ox: s * 0.8, oz: s * 0.8 });
  } else if (type === 'weather') {
    const s = Math.min(r * 0.58, h * 0.3); g.col = [0.94, 0.94, 0.92]; g.box(0, y - h * 0.06, 0, s, s * 1.15, s * 0.8, 1); g.col = [0.05, 0.45, 0.85]; g.box(0, y - h * 0.06, 0, s * 1.01, s * 0.16, s * 0.81, 1);
    k.metal.col = STEEL; k.metal.cyl(s * 0.06, y + s * 0.9, y1 - h * 0.12, 10, 1, { ox: s * 0.4, oz: 0 }); g.col = [0.95, 0.95, 0.97]; g.cyl(s * 0.18, y1 - h * 0.2, y1 - h * 0.1, 16, 1, { ox: s * 0.4, oz: 0 });
  }
  if (type === 'altimeter' || type === 'weather') { const m = type === 'altimeter' ? 0 : -r * 0.72; board(b, k, r * 0.66, h * 0.4, y, m, R); }
  return { kit: k, board: b };
}
function board(b: Geo, k: Kit, hw: number, hh: number, y: number, z: number, R: number) {
  k.matte.col = [0.72, 0.53, 0.33]; k.matte.box(0, y, z - R * 0.06, hw * 1.1, hh, R * 0.03, 1);
  for (const [s, zz] of [[1, z + R * 0.02]] as const) { const q = b.count; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) b.v((u * 2 - 1) * hw * s, y + (v * 2 - 1) * hh * 0.9, zz, 0, 0, 1, u, v, 1); b.quad(q, q + 1, q + 2, q + 3); }
  k.matte.col = [0.03, 0.03, 0.035]; k.matte.box(-hw * 0.3, y + hh * 0.3, z + R * 0.06, hw * 0.34, hh * 0.16, R * 0.035, 1); k.matte.box(hw * 0.45, y - hh * 0.1, z + R * 0.05, hw * 0.2, hh * 0.12, R * 0.03, 1);
  k.metal.col = [0.8, 0.8, 0.82]; k.metal.box(hw * 0.5, y + hh * 0.5, z + R * 0.07, hw * 0.2, hh * 0.1, R * 0.05, 1);
  k.matte.col = [0.85, 0.12, 0.05]; k.matte.box(0, y - hh * 0.55, z + R * 0.12, hw * 0.55, hh * 0.24, R * 0.1, 1);
}
export function avionicsGeo(l: Layout, control: RocketDesign['control']): { kit: Kit; board: Geo } {
  const k = kit(), b = new Geo(), top = l.stages[l.stages.length - 1], R = top.radius - top.wall, { y0, y1 } = l.avionics, h = y1 - y0;
  k.matte.col = [0.72, 0.53, 0.33]; for (const y of [y0, y1 - R * 0.05]) k.matte.cyl(R * 0.94, y, y + R * 0.05, 40, 1);
  k.metal.col = STEEL; for (const s of [1, -1]) k.metal.cyl(R * 0.03, y0, y1, 8, 1, { ox: s * R * 0.7, oz: 0 });
  board(b, k, R * 0.55, h * 0.4, (y0 + y1) / 2, 0, R);
  if (control.type === 'tvc') { k.metal.col = [0.85, 0.63, 0.18]; k.metal.cyl(R * 0.2, y0 + h * 0.35, y0 + h * 0.65, 24, 1, { ox: 0, oz: -R * 0.42 }); }
  return { kit: k, board: b };
}
export function tvcGeo(s: StageLayout): Kit {
  const k = kit(), r = s.motorRadius, y = throatY(s);
  for (const [x, z] of s.motors) {
    k.metal.col = [0.75, 0.76, 0.78];
    k.metal.turned([[r * 0.98, y - r * 0.12], [r * 1.12, y - r * 0.12], [r * 1.12, y + r * 0.1], [r * 0.98, y + r * 0.1]], 40, 1, { ox: x, oz: z });
    for (const a of [0.4, 0.4 + Math.PI / 2]) {
      const c = Math.cos(a), q = Math.sin(a), foot = V(x + c * r * 1.05, y - s.bell * 0.45, z + q * r * 1.05), head = V(x + c * r * 1.5, y + r * 0.9, z + q * r * 1.5), mid = foot.clone().lerp(head, 0.45);
      k.metal.col = STEEL; k.metal.pipe([foot, mid], r * 0.06, 10, 1); k.metal.col = [0.1, 0.1, 0.115]; k.metal.pipe([mid, head], r * 0.13, 14, 1);
      k.metal.col = STEEL; k.metal.screw(foot, V(c, 0, q), r * 0.11);
    }
  }
  return k;
}
export function ballastGeo(n: NoseDesign, R: number, y0: number): Kit {
  const k = kit(); if (n.ballast <= 0.0005) return k;
  // lead slug low in the tip, sized by its real volume (11.3 g/cc) but always visible
  const vol = n.ballast / 11300, prof = noseProfile(n, R * 0.82, 34);
  let y = n.length * 0.86, v = 0; const pts: [number, number][] = [];
  for (let i = prof.length - 1; i > 0 && (v < vol || pts.length < 4); i--) { const [r, yy] = prof[i], [r2, y2] = prof[i - 1]; const py = yy * 0.9; pts.unshift([r, py]); v += Math.PI * ((r + r2) / 2) ** 2 * (yy - y2) * 0.9; y = py; }
  pts.unshift([0, y]); k.metal.col = [0.36, 0.37, 0.41]; k.metal.lathe(pts.slice(1), 32, 1, { oy: y0 }); k.metal.lathe([[0, y], pts[1]], 32, 1, { oy: y0 });
  return k;
}
