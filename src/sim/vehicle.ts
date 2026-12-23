/** Turns a design (or whatever is still attached of it) into mass properties and aerodynamic tables. */
import { MATERIALS } from '../core/defaults';
import type { ChuteDesign, FinDesign, MassItem, NoseDesign, PartRef, RocketDesign, StageDesign } from '../core/types';
import type { Air } from './atmosphere';
import { makeGrain, makeNozzle, casingMass } from './motor';
import { PROPELLANTS } from '../core/defaults';
import { clamp, fin, lerp, pos, smooth } from './vec';

const { PI, sqrt, max, min, sin, cos, atan, acos, pow, log, exp, hypot } = Math;

/* ---------- shapes ---------- */

export function noseRadius(n: Pick<NoseDesign, 'shape' | 'length' | 'param'>, R: number, x: number): number {
  const L = pos(n.length, 1e-4), t = clamp(x / L, 0, 1);
  switch (n.shape) {
    case 'conical': return R * t;
    case 'elliptical': return R * sqrt(max(0, 1 - (1 - t) * (1 - t)));
    case 'parabolic': return R * (2 * t - t * t);
    case 'power': return R * pow(t, clamp(fin(n.param, 0.5), 0.2, 1));
    case 'haack': {
      const th = acos(1 - 2 * t), C = clamp(fin(n.param), 0, 1);
      return R * sqrt(max(0, (th - sin(2 * th) / 2 + C * sin(th) ** 3) / PI));
    }
    default: {
      if (L <= R) return R * sqrt(max(0, 1 - (1 - t) * (1 - t)));
      const rho = (R * R + L * L) / (2 * R);
      return max(0, sqrt(max(0, rho * rho - (L - x) * (L - x))) + R - rho);
    }
  }
}

interface NoseGeom { L: number; R: number; volume: number; wet: number; plan: number; cpFromTip: number; cgFromTip: number; planCentroid: number }
function noseGeom(n: NoseDesign, R: number): NoseGeom {
  const L = pos(n.length, 1e-3), N = 48;
  let V = 0, S = 0, P = 0, Sx = 0, Px = 0, r0 = noseRadius(n, R, 0), x0 = 0;
  for (let i = 1; i <= N; i++) {
    const t = i / N, x1 = L * t * t, r1 = noseRadius(n, R, x1), dx = x1 - x0, xm = (x0 + x1) / 2;   // fine near the tip
    V += (PI / 3) * dx * (r0 * r0 + r0 * r1 + r1 * r1);
    const ds = PI * (r0 + r1) * hypot(dx, r1 - r0); S += ds; Sx += ds * xm;
    P += (r0 + r1) * dx; Px += (r0 + r1) * dx * xm;
    x0 = x1; r0 = r1;
  }
  return { L, R, volume: V, wet: S, plan: P, cpFromTip: clamp(L - V / (PI * R * R), 0, L), cgFromTip: Sx / S, planCentroid: Px / P };
}

export interface FinGeom {
  n: number; cr: number; ct: number; s: number; sweep: number; t: number;
  area: number;               // one fin, one side
  mac: number;                // mean aerodynamic chord
  macLE: number;              // its leading edge, behind the root leading edge
  spanCentroid: number;       // outwards from the body skin
  cosMid: number; cosLE: number;
  AR: number;                 // exposed: s^2 / area (what the flutter formula wants)
  taper: number;
  grid: boolean;
}
/** `delta` always ends in a point on the trailing edge; `swept` keeps its tip behind the root's leading edge. */
export function finGeom(f: FinDesign): FinGeom {
  const n = clamp(Math.round(fin(f.count, 3)), 1, 12), cr = pos(f.rootChord, 1e-3), s = pos(f.span, 1e-3), t = pos(f.thickness, 2e-4);
  let ct = max(0, fin(f.tipChord)), sw = fin(f.sweep);
  const grid = f.planform === 'grid';
  if (f.planform === 'delta') { ct = 0; sw = cr; }
  if (f.planform === 'elliptical') {
    const area = (PI / 4) * cr * s, mac = (8 / (3 * PI)) * cr;
    return { n, cr, ct: 0, s, sweep: cr / 2, t, area, mac, macLE: (cr - mac) / 2, spanCentroid: (4 / (3 * PI)) * s, cosMid: 1, cosLE: cos(atan((0.35 * cr) / s)), AR: (s * s) / area, taper: 0.4, grid };
  }
  if (grid) {                                                                // a lattice panel: 0.72 root wide, 0.26 root deep, same as the 3-D model
    const W = 0.72 * cr, area = W * s;
    return { n, cr, ct: cr, s, sweep: 0, t, area, mac: 0.26 * cr, macLE: 0.25 * cr, spanCentroid: 0.58 * s, cosMid: 1, cosLE: 1, AR: (s * s) / area, taper: 1, grid };
  }
  const area = max(1e-7, ((cr + ct) / 2) * s), k = (cr + 2 * ct) / (3 * (cr + ct));
  const mac = (2 / 3) * (cr + ct - (cr * ct) / (cr + ct));
  return {
    n, cr, ct, s, sweep: sw, t, area, mac, macLE: sw * k, spanCentroid: s * k,
    cosMid: s / hypot(s, sw + (ct - cr) / 2), cosLE: s / hypot(s, sw), AR: (s * s) / area, taper: ct / cr, grid,
  };
}

/** NACA TN 4197 (as rearranged for rocket fins): airspeed at which fins start to flap */
export function flutterSpeed(f: FinDesign, air: Pick<Air, 'pressure' | 'sound'>): number {
  if (!(air.pressure > 0)) return 1e5;
  const g = finGeom(f);
  if (g.grid) return 1e5;
  const G = MATERIALS[f.material].shear, tc = g.t / g.cr;
  const v = air.sound * sqrt((G * 2 * (g.AR + 2) * tc ** 3) / (1.337 * g.AR ** 3 * air.pressure * (g.taper + 1)));
  return min(1e5, v);
}

/* ---------- parachutes ---------- */
export const CHUTE_CD: Record<ChuteDesign['shape'], number> = { hemispherical: 1.5, cruciform: 0.8, toroidal: 2.2 };
export const chuteArea = (D: number): number => (PI / 4) * D * D;
export const chuteCdS = (c: ChuteDesign): number => CHUTE_CD[c.shape] * chuteArea(max(0, fin(c.diameter)));
/** ripstop canopy, lines and swivel */
export function chuteMass(c: ChuteDesign): number {
  const D = max(0, fin(c.diameter));
  const cloth = c.shape === 'hemispherical' ? 2 : c.shape === 'toroidal' ? 2.2 : 1;
  return 0.042 * cloth * chuteArea(D) + 0.012 * D * D + 0.02 * D + 0.004;
}
/** dynamic pressure that tears the canopy: skin tension ~ q D x 0.375 against seams good for 4.5 kN/m */
export const chuteRipQ = (D: number): number => 4500 / (0.375 * max(0.05, D));

/* ---------- stack layout (same convention as the 3-D model) ---------- */

/** outer radius of n tubes of outer diameter d packed together */
export function clusterRadius(n: number, d: number): number {
  const ring = n === 5 ? 4 : n === 7 ? 6 : n;
  if (n <= 1) return d / 2;
  if (n === 5) return d * 1.5;
  return d / 2 + d / 2 / sin(PI / ring);
}
export const clusterCount = (s: StageDesign): number => clamp(Math.round(fin(s.cluster, 1)), 1, 19);

interface Item { part: PartRef; label: string; m: number; y: number; It: number; Ia: number; stage: number /* -1 = nose end */ }
const shell = (m: number, r: number, L: number) => ({ It: m * (r * r / 2 + L * L / 12), Ia: m * r * r });
const solid = (m: number, r: number, L: number) => ({ It: m * (r * r / 4 + L * L / 12), Ia: (m * r * r) / 2 });

export interface MassState { m: number; cg: number; It: number; Ia: number }
export interface FinSet { g: FinGeom; stage: number; r: number; rootLE: number; interference: number; count: number; section: FinDesign['section']; rough: number; cant: number; design: FinDesign }

/* Mach grid: fine through the transonic, coarse beyond */
export const NM = 61;
export const machAt = (i: number): number => (i <= 40 ? i * 0.05 : 2 + (i - 40) * 0.5);
const machIdx = (M: number): number => (M < 2 ? M / 0.05 : min(NM - 1.001, 40 + (M - 2) / 0.5));

export class Vehicle {
  readonly stages: number[];
  readonly length: number; readonly refD: number; readonly Aref: number; readonly maxR: number;
  readonly items: Item[] = [];
  /** per attached stage: propellant slug position and size */
  readonly prop: { stage: number; m0: number; y: number; r: number; L: number }[] = [];
  readonly fins: FinSet[] = [];
  readonly wallR: number; readonly wall: number; readonly bodyMaterial: StageDesign['body']['material'];
  private m0 = 0; private S1 = 0; private S2 = 0; private A0 = 0;
  // aero
  readonly wetBody: number; readonly plan: number; readonly planY: number; readonly fineness: number;
  private bodyRough: number;
  readonly cnBody: number; readonly yBody: number;
  readonly aBase: number; readonly aNozzle: number;
  /** tables on the Mach grid */
  readonly tCnFin: Float64Array[] = []; readonly tYFin: Float64Array[] = [];
  readonly tNose = new Float64Array(NM); readonly tBase = new Float64Array(NM); readonly tFin = new Float64Array(NM); readonly tTail = new Float64Array(NM);
  // look-up results for the last setMach()
  cnFin = new Float64Array(3); yFin = new Float64Array(3);
  cdPressure = 0; cdBase = 0;

  constructor(readonly d: RocketDesign, stages: number[], readonly hasNose: boolean, readonly finless = false) {
    this.stages = stages;
    const S = stages.map((i) => d.stages[i]), top = S[S.length - 1];
    let refD = 0.004;
    for (const s of S) refD = max(refD, fin(s.body.diameter), s.boatTail ? fin(s.boatTail.aftDiameter) : 0);
    this.refD = refD; const Aref = (this.Aref = (PI / 4) * refD * refD);
    let y = 0, wet = 0, plan = 0, planM = 0, cn = 0, cnM = 0, rough = 0, maxR = refD / 2;
    const cones: { r0: number; r1: number; L: number; kind: 'tail' | 'step' }[] = [];
    const add = (part: PartRef, label: string, m: number, yc: number, I: { It: number; Ia: number }, stage: number) => {
      if (m > 0) this.items.push({ part, label, m, y: yc, ...I, stage });
    };
    /** conical section from radius a (aft) to b (fore), Barrowman transition */
    const cone = (y0: number, L: number, a: number, b: number, kind: 'tail' | 'step') => {
      wet += PI * (a + b) * hypot(L, a - b);
      const p = (a + b) * L; plan += p; planM += p * (y0 + L / 2);
      if (Math.abs(a - b) > 1e-6) {
        const c = (2 * PI * (a * a - b * b)) / Aref, k = b / a;                // fore b, aft a
        const xFromFore = (L / 3) * (1 + 1 / (1 + k));               // (1-k)/(1-k^2) = 1/(1+k)
        cn += c; cnM += c * (y0 + L - clamp(xFromFore, 0, L));
        cones.push({ r0: a, r1: b, L: max(L, 1e-3), kind });
      }
    };
    S.forEach((s, k) => {
      const i = stages[k], R = pos(s.body.diameter, 0.004) / 2, w = clamp(fin(s.body.wall), 1e-4, R), rho = MATERIALS[s.body.material].density;
      const gloss = clamp(fin(s.body.finish?.gloss, 0.8), 0, 1);
      rough = max(rough, MATERIALS[s.body.material].roughness * (1.8 - gloss));
      const y0 = y;
      if (s.boatTail) {
        const L = pos(s.boatTail.length, 1e-3), a = pos(s.boatTail.aftDiameter, 0.002) / 2;
        cone(y, L, a, R, 'tail');
        const m = PI * (a + R) * hypot(L, a - R) * w * rho; add({ kind: 'boatTail', stage: i }, 'Boat tail', m, y + L / 2, shell(m, (a + R) / 2, L), i);
        y += L;
      }
      const L = pos(s.body.length, 1e-2), tube0 = y;
      wet += 2 * PI * R * L; plan += 2 * R * L; planM += 2 * R * L * (y + L / 2);
      const mb = PI * (2 * R - w) * w * L * rho * 1.1;                        // 10 % for couplers, bulkheads and glue
      add({ kind: 'body', stage: i }, S.length > 1 ? `Body tube ${i + 1}` : 'Body tube', mb, y + L / 2, shell(mb, R - w / 2, L), i);
      y += L;
      const nMot = clusterCount(s), mD = max(0, fin(s.motor.diameter)), gr = makeGrain(s.motor), gl = gr.length;
      const mc = casingMass(s.motor) * nMot, mLen = gl + 0.8 * mD, yMot = y0 + mLen / 2;
      const ringR = nMot > 1 ? clusterRadius(nMot, mD + 2 * fin(s.motor.casingWall)) * 0.6 : mD / 2;
      add({ kind: 'motor', stage: i }, nMot > 1 ? `${nMot} motor casings` : 'Motor casing', mc, yMot, shell(mc, ringR, mLen), i);
      const mp = gr.propellantVolume * PROPELLANTS[s.motor.propellant].density * nMot;
      this.prop.push({ stage: i, m0: mp, y: y0 + 0.45 * mD + gl / 2, r: ringR, L: gl });
      if (s.fins && !finless) {
        const f = s.fins, g = finGeom(f), rootLE = tube0 + max(0, fin(f.offset)) + g.cr;
        const fill = g.grid ? min(0.7, 0.1 + (7.6 * g.t) / g.cr) : f.section === 'airfoil' ? 0.7 : f.section === 'diamond' ? 0.55 : 0.95;
        const depth = g.area * (g.grid ? g.mac : g.t);
        const mf = g.n * depth * fill * MATERIALS[f.material].density * 1.12, rc = R + g.spanCentroid;
        const Ia = mf * (rc * rc + g.s * g.s / 14);
        add({ kind: 'fins', stage: i }, `${g.n} fins`, mf, rootLE - g.macLE - g.mac / 2, { Ia, It: Ia / 2 + (mf * g.mac * g.mac) / 12 }, i);
        this.fins.push({
          g, stage: i, r: R, rootLE, interference: 1 + R / (g.s + R), section: f.section, cant: fin(f.cant), design: f,
          rough: MATERIALS[f.material].roughness * (1.8 - gloss),
          count: g.n <= 4 ? g.n / 2 : (g.n / 2) * (g.n === 5 ? 0.948 : g.n === 6 ? 0.913 : g.n === 7 ? 0.854 : 0.81),
        });
        maxR = max(maxR, R + g.s);
      }
      // adapter to the stage above: goes with the lower stage when they part
      if (i < d.stages.length - 1) {
        const up = d.stages[i + 1], a = max(0, fin(s.adapterLength)), r1 = pos(up.boatTail ? up.boatTail.aftDiameter : up.body.diameter, 0.002) / 2;
        const m = PI * (R + r1) * hypot(a, R - r1) * w * rho * 1.15;
        if (a > 0 || R !== r1) { cone(y, max(a, 1e-4), R, r1, 'step'); add({ kind: 'adapter', stage: i }, 'Stage adapter', m, y + a / 2, shell(m, (R + r1) / 2, a), i); y += a; }
      }
    });
    const Rt = pos(top.body.diameter, 0.004) / 2, wt = clamp(fin(top.body.wall), 1e-4, Rt);
    this.wallR = Rt; this.wall = wt; this.bodyMaterial = top.body.material;
    let noseL = 0, noseWaveK = 0, noseF = 1;
    if (hasNose) {
      const bayR = Rt * 0.8;
      const pL = d.payload.type === 'none' ? 0 : max(0, fin(d.payload.length)), pm = d.payload.type === 'none' ? 0 : max(0, fin(d.payload.mass));
      const free = max(0.3 * top.body.length, 0.02);
      add({ kind: 'payload' }, 'Payload', pm, y - min(pL, free) / 2, solid(pm, bayR, pL), -1);
      const rec = (d.recovery.main ? chuteMass(d.recovery.main) : 0) + (d.recovery.drogue ? chuteMass(d.recovery.drogue) : 0);
      const recY = max(y - pL - min(0.25 * top.body.length, 3 * Rt), y - 0.8 * top.body.length);
      if (rec > 0) { const m = rec + 0.03 + 0.4 * Rt; add({ kind: 'recovery' }, 'Parachutes and cord', m, recY, solid(m, bayR, 4 * Rt), -1); }
      if (d.control.type === 'tvc') { const m = 0.12 + 0.06 * casingMass(top.motor); add({ kind: 'control' }, 'Gimbal and computer', m, y - top.body.length * 0.7, solid(m, bayR, 2 * Rt), -1); }
      const g = noseGeom(d.nose, Rt); noseL = g.L;
      const m = min(g.wet * pos(d.nose.wall, 1e-4), g.volume) * MATERIALS[d.nose.material].density * 1.1;
      add({ kind: 'nose' }, 'Nose cone', m, y + g.L - g.cgFromTip, shell(m, 0.65 * Rt, g.L * 0.8), -1);
      const b = max(0, fin(d.nose.ballast)); add({ kind: 'nose' }, 'Nose ballast', b, y + 0.72 * g.L, solid(b, 0.2 * Rt, 0.15 * g.L), -1);
      wet += g.wet; plan += g.plan; planM += g.plan * (y + g.L - g.planCentroid);
      const c = (2 * PI * Rt * Rt) / Aref; cn += c; cnM += c * (y + g.L - g.cpFromTip);
      noseF = g.L / (2 * Rt); noseWaveK = (PI * Rt * Rt) / Aref;
    } else {                                                                 // blunt open end after separation
      const c = (0.6 * PI * Rt * Rt) / Aref; cn += c; cnM += c * y;
    }
    this.length = y + noseL; this.maxR = maxR;
    for (const it of this.items) { this.m0 += it.m; this.S1 += it.m * it.y; this.S2 += it.It + it.m * it.y * it.y; this.A0 += it.Ia; }
    this.wetBody = wet; this.plan = plan; this.planY = plan > 0 ? planM / plan : 0; this.fineness = max(1, this.length / refD);
    this.bodyRough = rough; this.cnBody = cn; this.yBody = Math.abs(cn) > 1e-6 ? clamp(cnM / cn, -this.length, 2 * this.length) : this.length;
    const s0 = S[0], rb = pos(s0.boatTail ? s0.boatTail.aftDiameter : s0.body.diameter, 0.002) / 2;
    this.aBase = PI * rb * rb; const nz = makeNozzle(s0.motor);
    this.aNozzle = min(this.aBase, max(nz.Ae, 0.6 * (PI / 4) * s0.motor.diameter ** 2) * clusterCount(s0));

    /* ----- Mach tables ----- */
    this.fins.forEach(() => { this.tCnFin.push(new Float64Array(NM)); this.tYFin.push(new Float64Array(NM)); });
    for (let k = 0; k < NM; k++) {
      const M = machAt(k), base = baseDrag(M);
      let nose = hasNose ? noseDrag(d.nose, noseF, M) * noseWaveK : 0.8 * stagnation(M) * (Rt * Rt * PI) / Aref, tail = 0, f = 0;
      for (const c of cones) {
        const dA = (PI * (c.r0 * c.r0 - c.r1 * c.r1)) / Aref;
        if (dA > 0) nose += coneDrag(atan((c.r0 - c.r1) / c.L), M) * dA;       // widening towards the tail: a shoulder
        else tail += base * -dA * clamp(1.5 - c.L / (4 * (c.r1 - c.r0)), 0, 1); // narrowing: suction unless it is gentle
      }
      this.fins.forEach((F, j) => {
        const g = F.g, one = g.grid ? gridCn(g, M) / Aref : finCn(g, M) / Aref;
        this.tCnFin[j][k] = one * F.count * F.interference;
        const frac = g.grid ? 0.5 : lerp(0.25, 0.47, smooth(0.7, 2, M));
        this.tYFin[j][k] = F.rootLE - g.macLE - frac * g.mac;
        f += finPressureDrag(F, M) / Aref;
      });
      this.tNose[k] = nose; this.tBase[k] = (base * this.aBase) / Aref; this.tFin[k] = f; this.tTail[k] = tail;
    }
  }

  mass(propLeft: ArrayLike<number>, o: MassState): MassState {
    let m = this.m0, a = this.S1, b = this.S2, A = this.A0;
    for (let k = 0; k < this.prop.length; k++) {
      const p = this.prop[k], q = propLeft[p.stage];
      if (q <= 0) continue;
      m += q; a += q * p.y; b += q * (p.r * p.r / 2 + p.L * p.L / 12 + p.y * p.y); A += q * p.r * p.r * 0.7;
    }
    m = max(m, 1e-4); o.m = m; o.cg = a / m;
    o.It = max(b - (a * a) / m, m * 1e-6); o.Ia = max(A, m * 1e-7);
    return o;
  }

  /** loads the coefficients for this Mach number */
  setMach(M: number): void {
    const x = machIdx(max(0, M)), i = Math.floor(x), f = x - i;
    for (let j = 0; j < this.fins.length; j++) {
      const a = this.tCnFin[j], b = this.tYFin[j];
      this.cnFin[j] = a[i] + (a[i + 1] - a[i]) * f; this.yFin[j] = b[i] + (b[i + 1] - b[i]) * f;
    }
    const g = (t: Float64Array): number => t[i] + (t[i + 1] - t[i]) * f;
    this.cdPressure = g(this.tNose) + g(this.tFin) + g(this.tTail) + PARASITIC;
    this.cdBase = g(this.tBase);
  }
  cnAlpha(): number { let c = this.cnBody; for (let j = 0; j < this.fins.length; j++) c += this.cnFin[j]; return c; }
  /** centre of pressure above the aft plane, for the Mach number last set */
  cp(): number {
    let c = this.cnBody, m = this.cnBody * this.yBody;
    for (let j = 0; j < this.fins.length; j++) { c += this.cnFin[j]; m += this.cnFin[j] * this.yFin[j]; }
    // a finless or tail-heavy shape can have CN near zero: keep the answer on the picture
    return c > 0.05 ? clamp(m / c, -this.length, 1.5 * this.length) : this.yBody;
  }
  frictionBody(M: number, rhoVoverMu: number): number {
    return (skinFriction(rhoVoverMu * this.length, M, this.bodyRough / this.length) * (1 + 1 / (2 * this.fineness)) * this.wetBody) / this.Aref;
  }
  frictionFins(M: number, rhoVoverMu: number): number {
    let c = 0;
    for (const F of this.fins) {
      const g = F.g, wet = (g.grid ? 7.2 : 2) * g.area;
      c += (skinFriction(rhoVoverMu * g.mac, M, F.rough / g.mac) * (1 + 2 * (g.grid ? 0 : g.t / g.mac)) * wet * g.n) / this.Aref;
    }
    return c;
  }
  /** zero-lift drag coefficient; call setMach first */
  cd(M: number, rhoVoverMu: number, thrusting: boolean): number {
    const base = this.cdBase * (thrusting ? 1 - this.aNozzle / this.aBase : 1);
    return this.cdPressure + base + this.frictionBody(M, rhoVoverMu) + this.frictionFins(M, rhoVoverMu);
  }
  dragParts(M: number, rhoVoverMu: number): { friction: number; nose: number; base: number; fins: number; other: number; total: number } {
    this.setMach(M);
    const x = machIdx(M), i = Math.floor(x), f = x - i, g = (t: Float64Array) => t[i] + (t[i + 1] - t[i]) * f;
    const p = { friction: this.frictionBody(M, rhoVoverMu) + this.frictionFins(M, rhoVoverMu), nose: g(this.tNose), base: g(this.tBase) + g(this.tTail), fins: g(this.tFin), other: PARASITIC, total: 0 };
    p.total = p.friction + p.nose + p.base + p.fins + p.other;
    return p;
  }
  massItems(): MassItem[] {
    const out: MassItem[] = this.items.map((i) => ({ part: i.part, label: i.label, mass: i.m, cg: i.y }));
    for (const p of this.prop) if (p.m0 > 0) out.push({ part: { kind: 'motor', stage: p.stage }, label: 'Propellant', mass: p.m0, cg: p.y });
    return out.sort((a, b) => b.cg - a.cg);
  }
  get dryMass(): number { return this.m0; }
}

/* ---------- drag pieces ---------- */
export const PARASITIC = 0.018;       // rail buttons, screw heads, joints

/** flat-plate friction: laminar at tiny Reynolds numbers, turbulent above, never below the roughness limit */
export function skinFriction(Re: number, M: number, relRough: number): number {
  if (!(Re > 1)) return Re > 0 ? 1 : 0;
  const lam = min(1, 1.328 / sqrt(Re));
  let c = lam, l = 0;
  if (Re > 2e4) { l = 1.5 * log(Re) - 5.6; c = max(lam, 1 / (l * l) - 1700 / Re); }
  const M2 = M * M, rough = 0.032 * pow(max(1e-9, relRough), 0.2);
  const smoothK = M < 1 ? 1 - 0.1 * M2 : max(0.2, pow(1 + 0.15 * M2, -0.58)), roughK = M < 1 ? 1 - 0.1 * M2 : 1 / (1 + 0.18 * M2);
  c *= M < 1 ? smoothK : lerp(0.9, smoothK, smooth(1, 1.2, M));
  return Re > 1e5 ? max(c, rough * (M < 1 ? roughK : lerp(0.9, roughK, smooth(1, 1.2, M)))) : c;
}
export const baseDrag = (M: number): number => (M < 1 ? 0.12 + 0.13 * M * M : 0.25 / M);
/** pressure on a flat face, as a drag coefficient */
export const stagnation = (M: number): number => (M < 1 ? 1 + M * M / 4 + (M ** 4) / 40 : 1.84 - 0.76 / (M * M) + 0.166 / M ** 4 + 0.035 / M ** 6);

function coneDrag(angle: number, M: number): number {
  const s = sin(clamp(angle, 0, PI / 2)), sub = 0.8 * s * s;
  if (M <= 0.8) return sub;
  const sup = min(stagnation(M), 2.1 * s * s + (0.5 * s) / sqrt(max(M * M - 1, 0.44)));
  return lerp(sub, max(sub, sup), smooth(0.8, 1.15, M));
}
/** nose pressure and wave drag. Supersonic: cone result times how good the shape is at the same fineness */
export function noseDrag(n: NoseDesign, fineness: number, M: number): number {
  const f = max(0.05, fineness), eps = atan(1 / (2 * f)), blunt = 0.8 * exp(-6 * f), p = clamp(fin(n.param, 0.5), 0, 1);
  let sub = blunt, k = 1;
  switch (n.shape) {
    case 'conical': sub += 0.8 * sin(eps) ** 2; break;
    case 'ogive': k = 0.95; break;
    case 'elliptical': k = 1.65; sub += 0.004; break;
    case 'parabolic': k = 0.86; break;
    case 'haack': k = 0.72 + 0.25 * p; break;
    case 'power': {
      const q = max(0.2, p); sub += 0.8 * sin(atan(q / (2 * f))) ** 2 + (q < 0.5 ? 0.35 * pow(1 - 2 * q, 1.5) : 0);
      k = 0.73 + (q > 0.6 ? 1.7 * (q - 0.6) ** 2 : 6 * (q - 0.6) ** 2); break;
    }
  }
  if (M <= 0.75) return min(1, sub * (1 + M * M / 4));
  const s = sin(eps), sup = min(stagnation(M), k * (2.1 * s * s + (0.5 * s) / sqrt(max(M * M - 1, 0.44))));
  return lerp(min(1, sub * 1.14), max(sub, sup), smooth(0.8, 1.12, M));
}
/** drag area of a fin set from its thickness (m^2) */
function finPressureDrag(F: FinSet, M: number): number {
  const g = F.g;
  if (g.grid) return g.n * g.area * 0.16 * (1 + 0.9 * smooth(0.75, 1, M) - 0.5 * smooth(1.2, 2.2, M));
  const frontal = g.n * g.t * g.s, sweep = g.cosLE * g.cosLE, base = baseDrag(M), st = 0.85 * stagnation(M);
  const round = M < 0.9 ? pow(1 - M * M, -0.417) - 1 : M < 1 ? 1 - 1.785 * (M - 0.9) : 1.214 - 0.502 / (M * M) + 0.1095 / M ** 4;
  const wave = smooth(0.85, 1.15, M) / sqrt(max(M * M - 1, 0.35)), tc = g.t / g.mac, plan = g.n * g.area * tc * tc * wave;
  switch (F.section) {
    case 'square': return frontal * (st * sweep + base);
    case 'rounded': return frontal * (round * sweep + base / 2) + 2 * plan;
    case 'diamond': return frontal * (0.06 + 0.1 * smooth(0.8, 1, M)) + 4 * plan;
    default: return frontal * round * sweep * 0.45 + 5.3 * plan;               // airfoil: small nose radius, sharp tail
  }
}
/** normal-force slope of ONE fin times its reference area (m^2 per radian) */
export function finCn(g: FinGeom, M: number): number {
  const sub = (m: number): number => { const b2 = 1 - m * m, q = (g.s * g.s) / (g.area * g.cosMid); return (2 * PI * g.s * g.s) / (1 + sqrt(1 + b2 * q * q)); };
  const sup = (m: number): number => { const b = sqrt(m * m - 1), bAR = b * 2 * g.AR; return (4 / b) * g.area * (bAR > 1 ? 1 - 1 / (2 * bAR) : bAR / 2); };
  if (M <= 0.9) return sub(M);
  if (M >= 1.4) return min(sup(M), 1.15 * sub(0.9));
  return lerp(sub(0.9), min(sup(1.4), 1.15 * sub(0.9)), smooth(0.9, 1.4, M));
}
function gridCn(g: FinGeom, M: number): number { return 4.5 * g.area * (1 - 0.35 * smooth(0.75, 0.95, M) * (1 - smooth(1.2, 1.9, M))); }
