/** Internal ballistics: grain burn-back -> chamber pressure -> nozzle thrust. */
import { MATERIALS, PROPELLANTS } from '../core/defaults';
import type { MotorCurve, MotorDesign } from '../core/types';
import { clamp, fin, G0, pos } from './vec';

const { PI, sqrt, acos, cos, sin, min, max, log, exp, pow, hypot } = Math;

/** divergence, friction and heat losses in a small nozzle */
export const NOZZLE_EFFICIENCY = 0.965;
/** below this exit/ambient pressure ratio the flow tears away from the nozzle wall (Summerfield) */
export const SEPARATION_RATIO = 0.4;

export const areaRatio = (M: number, g: number): number => pow((2 / (g + 1)) * (1 + ((g - 1) / 2) * M * M), (g + 1) / (2 * (g - 1))) / M;

/** supersonic exit Mach number for a nozzle area ratio */
export function exitMach(eps: number, g: number): number {
  const e = clamp(fin(eps, 1), 1, 1000);
  if (e <= 1.0001) return 1;
  let lo = 1, hi = 30;
  for (let i = 0; i < 48; i++) { const m = (lo + hi) / 2; if (areaRatio(m, g) < e) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

export interface Nozzle { At: number; Ae: number; eps: number; gamma: number; Me: number; pr: number /* Pe/Pc */; cfMom: number; cstar: number }
const momentumCf = (g: number, pr: number): number =>
  sqrt(((2 * g * g) / (g - 1)) * pow(2 / (g + 1), (g + 1) / (g - 1)) * max(0, 1 - pow(pr, (g - 1) / g)));

export function makeNozzle(m: MotorDesign): Nozzle {
  const p = PROPELLANTS[m.propellant];
  const dt = min(pos(m.throat, 1e-4), pos(m.diameter, 1e-3));
  const eps = clamp(fin(m.expansion, 1), 1, 400);
  const At = (PI / 4) * dt * dt, Me = exitMach(eps, p.gamma);
  const pr = pow(1 + ((p.gamma - 1) / 2) * Me * Me, -p.gamma / (p.gamma - 1));
  return { At, Ae: At * eps, eps, gamma: p.gamma, Me, pr, cfMom: momentumCf(p.gamma, pr), cstar: p.cstar * p.efficiency };
}

/** thrust coefficient at chamber pressure Pc and ambient Pa, with separation when badly over-expanded */
export function thrustCoefficient(n: Nozzle, Pc: number, Pa: number): number {
  if (!(Pc > 0)) return 0;
  const g = n.gamma;
  const critical = pow(2 / (g + 1), g / (g - 1));
  if (Pa > critical * Pc) return 0;                   // not even choked: a warm breeze
  if (n.pr * Pc >= SEPARATION_RATIO * Pa) return max(0, NOZZLE_EFFICIENCY * (n.cfMom + n.pr * n.eps) - (Pa / Pc) * n.eps);
  const pr = min(critical, (SEPARATION_RATIO * Pa) / Pc);
  const M = sqrt((2 / (g - 1)) * (pow(pr, -(g - 1) / g) - 1));
  const e = areaRatio(max(1, M), g);
  return max(0, NOZZLE_EFFICIENCY * (momentumCf(g, pr) + pr * e) - (Pa / Pc) * e);
}
export const thrustAt = (n: Nozzle, Pc: number, Pa: number): number => thrustCoefficient(n, Pc, Pa) * Pc * n.At;

/* ---------- Grain geometry: burning area and port volume against depth burnt ---------- */
export interface Grain { web: number; area(x: number): number; /** open (already burnt or cored) volume */ port(x: number): number; propellantVolume: number; length: number }

/** area shared by two circles */
function lens(r: number, R: number, d: number): number {
  if (d >= r + R) return 0;
  if (d <= Math.abs(R - r)) return PI * min(r, R) ** 2;
  const a = acos(clamp((d * d + r * r - R * R) / (2 * d * r), -1, 1)), b = acos(clamp((d * d + R * R - r * r) / (2 * d * R), -1, 1));
  return r * r * (a - sin(2 * a) / 2) + R * R * (b - sin(2 * b) / 2);
}

export const STAR_POINTS = 5;
export const STAR_INNER = 0.45;       // inner radius / tip radius of the star core
export const MOON_OFFSET = 0.7;       // how far the core is pushed towards the wall, 0..1

export function makeGrain(m: MotorDesign): Grain {
  const D = max(0, fin(m.diameter)), n = max(0, Math.round(fin(m.grainCount, 1))), L = max(0, fin(m.grainLength)), Ltot = n * L;
  const d = clamp(fin(m.coreDiameter), 0, D), R = D / 2, bore = (PI / 4) * D * D;
  const none: Grain = { web: 0, area: () => 0, port: () => bore * Ltot, propellantVolume: 0, length: Ltot };
  if (D <= 1e-6 || Ltot <= 1e-6) return none;
  if (m.grain === 'endburner') return { web: Ltot, area: (x) => (x < Ltot ? bore : 0), port: (x) => bore * min(x, Ltot), propellantVolume: bore * Ltot, length: Ltot };
  if (D - d < 1e-5) return none;

  if (m.grain === 'bates') {
    const web = min((D - d) / 2, L / 2);
    const vol = (x: number): number => (n * (PI / 4) * max(0, D * D - (d + 2 * x) ** 2) * max(0, L - 2 * x));
    return {
      web, length: Ltot, propellantVolume: vol(0), port: (x) => bore * Ltot - vol(x),
      area: (x) => (x >= web ? 0 : n * (PI * (d + 2 * x) * (L - 2 * x) + (PI / 2) * (D * D - (d + 2 * x) ** 2))),
    };
  }
  if (m.grain === 'moonburner') {
    const r0 = max(d / 2, 1e-4), e = MOON_OFFSET * (R - r0), web = R + e - r0;
    const port = (x: number): number => lens(r0 + x, R, e) * Ltot;
    return {
      web, length: Ltot, propellantVolume: bore * Ltot - port(0), port,
      area: (x) => {
        const r = r0 + x;
        if (x >= web) return 0;
        if (r + e <= R) return 2 * PI * r * Ltot;
        return 2 * r * (PI - acos(clamp((R * R - e * e - r * r) / (2 * e * r), -1, 1))) * Ltot;
      },
    };
  }
  // star: work in one half-point wedge. The core's edge there is a straight segment A(inner) -> B(tip);
  // every point within x of it has burnt, so each ray from the axis tells how far the flame has reached.
  const ro = max(d / 2, 1e-4), ri = ro * STAR_INNER, wedge = PI / STAR_POINTS, K = 24;
  const Bx = ro * cos(wedge), By = ro * sin(wedge), Ax = ri;
  const sx = Bx - Ax, sy = By, sl = hypot(sx, sy), nx = sy / sl, ny = -sx / sl;   // outward normal
  const reach = (phi: number, x: number): number => {
    const ux = cos(phi), uy = sin(phi);
    let best = 0;
    for (let k = 0; k < 2; k++) {
      const cx = k ? Bx : Ax, cy = k ? By : 0, b = ux * cx + uy * cy, q = x * x - (cx * cx + cy * cy) + b * b;
      if (q >= 0) best = max(best, b + sqrt(q));
    }
    const den = ux * nx + uy * ny;
    if (den > 1e-9) {
      const t = ((Ax * nx) + x) / den, px = ux * t - Ax - nx * x, py = uy * t - ny * x, s = (px * sx + py * sy) / (sl * sl);
      if (s >= 0 && s <= 1) best = max(best, t);
    }
    return best;
  };
  const portArea = (x: number): number => {
    let a = 0;
    for (let i = 0; i < K; i++) { const r = min(R, reach(((i + 0.5) / K) * wedge, x)); a += r * r; }
    return a * (wedge / K) * STAR_POINTS;                       // 2N wedges x half r^2 dphi
  };
  let web = 0;
  for (let i = 0; i <= K; i++) {                               // farthest wall point from the star's edge
    const phi = (i / K) * wedge, px = R * cos(phi), py = R * sin(phi);
    const s = clamp(((px - Ax) * sx + py * sy) / (sl * sl), 0, 1);
    web = max(web, hypot(px - Ax - s * sx, py - s * sy));
  }
  const h = web / 400;
  return {
    web, length: Ltot, propellantVolume: max(0, bore - portArea(0)) * Ltot, port: (x) => portArea(min(x, web)) * Ltot,
    area: (x) => (x >= web ? 0 : max(0, (portArea(x + h) - portArea(max(0, x - h))) / (x < h ? x + h : 2 * h)) * Ltot),
  };
}

/** quasi-steady chamber pressure (Pa): mass made by burning = mass leaving through the throat */
export function chamberPressure(prop: MotorDesign['propellant'], kn: number): number {
  const p = PROPELLANTS[prop];
  if (!(kn > 0)) return 0;
  return 1e6 * pow((p.density * p.a * p.cstar * p.efficiency * kn) / 1e6, 1 / (1 - p.n));
}
export const burnRate = (prop: MotorDesign['propellant'], P: number): number => { const p = PROPELLANTS[prop]; return p.a * pow(max(P, 2e4) / 1e6, p.n); };

/** hoop stress in a thin tube: sigma = P r / t. This is the pressure that reaches the yield stress. */
export function burstPressure(m: MotorDesign): number {
  return (MATERIALS[m.casing].yield * max(0, fin(m.casingWall))) / pos(m.diameter / 2, 1e-4);
}

export function letterClass(I: number): string {
  if (!(I > 0.01)) return '–';
  if (I <= 0.3125) return 'Micro';
  if (I <= 0.625) return '¼A';
  if (I <= 1.25) return '½A';
  const k = max(0, Math.ceil(log(I / 2.5) / Math.LN2 - 1e-9));
  const A = (i: number): string => String.fromCharCode(65 + i);
  return k < 26 ? A(k) : A(Math.floor(k / 26) - 1) + A(k % 26);
}

export function casingMass(m: MotorDesign): number {
  const D = max(1e-3, fin(m.diameter)), w = max(0, fin(m.casingWall)), rho = MATERIALS[m.casing].density;
  const L = max(0, fin(m.grainLength) * Math.round(fin(m.grainCount, 1)));
  const tube = PI * (D + w) * w * (L + 0.8 * D) * rho;
  const closure = (PI / 4) * D * D * max(2 * w, 0.04 * D) * rho;
  const nz = makeNozzle(m), re = sqrt(nz.Ae / PI), rt = sqrt(nz.At / PI), Lz = max((re - rt) / 0.27, 0.8 * rt);
  const nozzle = (PI / 4) * D * D * 0.35 * D * 0.55 * 1780 + PI * (re + rt) * Lz * max(0.0015, 0.12 * rt) * 1780;   // graphite
  const liner = PI * D * 0.001 * L * 1200;
  return tube + closure + nozzle + liner;
}

export interface MotorRun { curve: MotorCurve; nozzle: Nozzle; hasPropellant: boolean }
const RAMP = 0.02;      // s, igniter bringing the whole surface alight
const POINTS = 150;

export function runMotor(m: MotorDesign, Pa: number): MotorRun {
  const amb = max(0, fin(Pa)), nz = makeNozzle(m), grain = makeGrain(m), prop = PROPELLANTS[m.propellant];
  const mp = grain.propellantVolume * prop.density, burst = burstPressure(m);
  const t: number[] = [0], thrust: number[] = [0], pressure: number[] = [amb], mass: number[] = [mp];
  let knMax = 0, kn0 = 0, peakP = 0, peakF = 0, I = 0, cfSum = 0, cfW = 0;
  const alive = mp > 1e-7 && grain.web > 1e-6;
  if (alive) {
    kn0 = grain.area(0) / nz.At;
    let time = 0, F0 = 0;
    const dx = grain.web / POINTS, port0 = grain.port(0);
    let left = mp;
    for (let i = 0; i < POINTS; i++) {
      const x = (i + 0.5) * dx, A = grain.area(x), kn = A / nz.At;
      knMax = max(knMax, kn);
      let P = chamberPressure(m.propellant, kn);
      // a hybrid's tank loses pressure as it empties, so the oxidiser flow and the thrust sag
      if (m.propellant === 'hybrid') P *= 1 - 0.45 * (1 - left / mp);
      const lit = 1 - exp(-(time + 0.004) / RAMP);
      P = max(P * lit, amb);
      const r = max(burnRate(m.propellant, P), 1e-5), dt = dx / r;
      const F = thrustAt(nz, P, amb);
      const next = max(0, mp - (grain.port(x + dx / 2) - port0) * prop.density);
      time += dt;
      // samples sit at step midpoints; the area under them is the impulse we quote
      t.push(time - dt / 2); thrust.push(F); pressure.push(P); mass.push((left + next) / 2);
      I += ((F0 + F) / 2) * (t[t.length - 1] - t[t.length - 2]);
      cfSum += F * dt; cfW += P * nz.At * dt;
      F0 = F; left = next; peakP = max(peakP, P); peakF = max(peakF, F);
    }
    const tail = max(0.004, min(0.03, time * 0.02));
    t.push(time + tail / 2); thrust.push(0); pressure.push(amb); mass.push(0);
    I += (F0 / 2) * (t[t.length - 1] - t[t.length - 2]);
  } else { t.push(0.01); thrust.push(0); pressure.push(amb); mass.push(max(0, mp)); }
  const burnTime = alive ? t[t.length - 1] : 0;
  const p = prop, g = p.gamma;
  // exhaust speed from c* : c* = sqrt(g R Tc)/Gamma, so everything follows from the propellant's own numbers
  const Gam = g * pow(2 / (g + 1), (g + 1) / (2 * (g - 1)));
  const RTc = (nz.cstar * Gam) ** 2 / g;
  const curve: MotorCurve = {
    t, thrust, pressure, mass, totalImpulse: I, avgThrust: burnTime > 0 ? I / burnTime : 0, peakThrust: peakF, burnTime,
    isp: mp > 0 ? I / (mp * G0) : 0, peakPressure: peakP, burstPressure: burst, propellantMass: mp, casingMass: casingMass(m),
    letterClass: letterClass(I),
    exitVelocity: sqrt(((2 * g) / (g - 1)) * RTc * max(0, 1 - pow(nz.pr, (g - 1) / g))),
    exitPressure: peakP * nz.pr, thrustCoefficient: cfW > 0 ? cfSum / cfW : 0, kn0, knMax,
  };
  return { curve, nozzle: nz, hasPropellant: alive };
}
export function computeMotor(m: MotorDesign, ambientPressure: number): MotorCurve { return runMotor(m, ambientPressure).curve; }

/** linear look-up in a motor curve; `hint` is the last index used, which makes sequential reads O(1) */
export function curveIndex(t: number[], x: number, hint: number): number {
  let i = hint;
  while (i > 0 && t[i] > x) i--;
  while (i < t.length - 2 && t[i + 1] <= x) i++;
  return i;
}
