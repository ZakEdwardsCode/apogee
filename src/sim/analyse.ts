/** Everything the workshop shows about a design, plus a quick prediction of the flight. */
import { MATERIALS } from '../core/defaults';
import { SITES } from '../core/sites';
import type { DesignAnalysis, DesignWarning, FlightOutcome, LaunchConfig, MotorCurve, PartRef, RocketDesign, StageAnalysis } from '../core/types';
import { airInto, escapeSpeed, gravityOf, makeAir, Wind } from './atmosphere';
import { type Climb, dragStep, Flight, fmtHeight, launchRng, misalignment, HARD_LANDING, RAIL_STANDOFF, SOFT_LANDING } from './flight';
import { type MotorRun, runMotor, SEPARATION_RATIO, curveIndex, thrustAt } from './motor';
import { clamp, fin, G0, lerp, railDirection } from './vec';
import { chuteCdS, chuteRipQ, clusterCount, clusterRadius, flutterSpeed, type MassState, Vehicle } from './vehicle';

const { min, max, abs, exp, sqrt, hypot, PI } = Math;
const f0 = (x: number): string => x.toFixed(0), f1 = (x: number): string => x.toFixed(1);

interface Flown {
  apogee: number; maxSpeed: number; maxMach: number; maxAccel: number; maxQ: number; maxG: number; timeToApogee: number; flightTime: number; landingSpeed: number; drift: number; outcome: FlightOutcome;
  railExit: number; flutterRatio: number; flutterStage: number; ignitionAlt: number[]; ripped: ('drogue' | 'main')[]; ripSpeed: number; mainSpeed: number; tumbledStage: number /* -1 = kept pointing forwards */; tippy: number /* how near the thrust line came to pushing the nose past what the fins can hold; 1 = lost */; gustAngle: number /* angle the wind meets it at as it leaves the rail, rad */; tumbleSpeed: number; tumbleAlt: number; crushed: boolean;
}

/** Point-mass flight whose nose follows the airflow with a lag set by its own stability. Same air, motor, drag and wind as the 6-DOF. */
function fly(d: RocketDesign, L: LaunchConfig, runs: MotorRun[], vehs: Vehicle[]): Flown {
  const site = SITES[L.site], dT = fin(L.weather.temperature), n = d.stages.length, y0 = fin(L.position[1]);
  const air = makeAir(), ms: MassState = { m: 1, cg: 0, It: 1, Ia: 1 }, wind = new Wind({ ...L, weather: { ...L.weather, gust: 0 } });
  const count = d.stages.map(clusterCount), left = runs.map((r, i) => r.curve.propellantMass * count[i]);
  const rail = railDirection(clamp(fin(L.tilt), 0, 1.4), fin(L.azimuth)), u = [...rail], railLen = max(0.05, fin(L.railLength, 1));
  const o: Flown = { apogee: 0, maxSpeed: 0, maxMach: 0, maxAccel: 0, maxQ: 0, maxG: 0, timeToApogee: 0, flightTime: 0, landingSpeed: 0, drift: 0, outcome: 'crashed', railExit: 0, flutterRatio: 0, flutterStage: 0, ignitionAlt: [0], ripped: [], ripSpeed: 0, mainSpeed: 0, tumbledStage: -1, tippy: 0, gustAngle: 0, tumbleSpeed: 0, tumbleAlt: 0, crushed: false };
  const r = [rail[0] * RAIL_STANDOFF, y0 + rail[1] * RAIL_STANDOFF, rail[2] * RAIL_STANDOFF], v = [0, 0, 0], yStart = r[1];
  const tvc = d.control.type === 'tvc', hold = tvc || !site.atmosphere, wallA = (V: Vehicle) => 2 * PI * V.wallR * V.wall;
  const ks = vehs.map((V) => V.fins.map((f) => flutterSpeed(f.design, { pressure: 1, sound: 1 })));       // scales with a / sqrt(p)
  const mis = hypot(...misalignment(launchRng(L))); let lean = 0, leanRate = 0;
  let stage = 0, t = 0, ign = 0, burning = true, onRail = true, s = 0, sepT = Infinity, hint = 0, growth = 0, dead = false, apT = Infinity, steps = 0, broke: FlightOutcome | null = null, hBoost = 0.01;
  const setBoost = (): void => { hBoost = clamp(runs[stage].curve.burnTime / 120, 0.002, 0.08); };
  setBoost();
  if (runs[0].curve.peakPressure > runs[0].curve.burstPressure) broke = 'motorBurst';
  while (steps++ < 60000) {
    const veh = vehs[stage], M = runs[stage], hag = r[1] - y0;
    airInto(site, r[1], dT, air);
    wind.mean(max(0, hag), wind.v);
    const w = wind.v, rx = v[0] - w[0], ry = v[1], rz = v[2] - w[2], V = onRail ? hypot(v[0], v[1], v[2]) : hypot(rx, ry, rz), q = 0.5 * air.density * V * V;
    const h = burning ? (onRail ? (s <= 0 && t > 0.3 ? max(hBoost, runs[stage].curve.burnTime / 500) : min(hBoost, 0.005)) : hBoost) : sepT < Infinity ? clamp(sepT - t, 0.001, 0.05) : air.density < 1e-9 ? clamp(hag / 3000, 0.05, 2) : q > 100 ? 0.03 : 0.08;
    let T = 0;
    if (dead) { burning = false; sepT = Infinity; }
    if (burning) {
      const tau = t - ign + h / 2, c = M.curve;
      if (tau >= c.burnTime || !M.hasPropellant) { burning = false; left[stage] = 0; if (stage < n - 1 && !onRail) sepT = t + max(0, fin(d.stages[stage + 1].ignitionDelay)); }
      else {
        const i = (hint = curveIndex(c.t, tau, hint)), f = clamp((tau - c.t[i]) / (c.t[i + 1] - c.t[i]), 0, 1);
        T = thrustAt(M.nozzle, lerp(c.pressure[i], c.pressure[i + 1], f), air.pressure) * count[stage] * (i >= c.t.length - 2 ? 1 - f : 1);
        left[stage] = lerp(c.mass[i], c.mass[i + 1], f) * count[stage];
      }
    }
    veh.mass(left, ms);
    const Ma = air.density > 0 ? V / air.sound : 0; veh.setMach(Ma);
    const cd = air.density > 0 && V > 0.01 ? veh.cd(Ma, (air.density * V) / air.viscosity, burning) : 0, k = (0.5 * air.density * veh.Aref * cd * V) / ms.m;
    const g = gravityOf(site, r[1]), at = T / ms.m;
    if (!broke) { o.maxQ = max(o.maxQ, q); o.maxMach = max(o.maxMach, Ma); }
    if (T / wallA(veh) > min(MATERIALS[veh.bodyMaterial].yield, (0.25 * MATERIALS[veh.bodyMaterial].E * veh.wall) / veh.wallR)) { o.crushed = true; broke ??= 'shredded'; }
    if (onRail) {
      const vr = v[0] * u[0] + v[1] * u[1] + v[2] * u[2]; let a = at - k * vr - g * u[1];
      if (s <= 0 && a <= 0) a = 0;
      const vn = max(0, vr + a * h); s = vn === 0 && a < 0 && s < 0.02 ? 0 : max(0, s + (vr + 0.5 * a * h) * h);
      const vv = s <= 0 ? 0 : vr + a * h; for (let i = 0; i < 3; i++) { v[i] = u[i] * vv; r[i] = (i === 1 ? y0 : 0) + u[i] * (RAIL_STANDOFF + s); }
      o.maxAccel = max(o.maxAccel, abs(a)); o.maxSpeed = max(o.maxSpeed, abs(vv)); t += h;
      if (s >= railLen) { onRail = false; o.railExit = vv; if (site.atmosphere) o.gustAngle = Math.atan2(hypot(w[0], w[2]), max(vv, 0.1)); if (!burning && stage < n - 1) sepT = t + fin(d.stages[stage + 1].ignitionDelay); }
      else if (!burning && s <= 0) { o.outcome = broke ?? 'padFailure'; return o; }
      continue;
    }
    const sm = (ms.cg - veh.cp()) / veh.refD; 
    if (sm < 0 && o.tumbledStage < 0 && !(tvc && T > 0) && site.atmosphere) {                       // divergence grows as exp(integral of rate dt)
      growth += sqrt((-q * veh.Aref * veh.cnAlpha() * sm * veh.refD) / ms.It) * h;
      if (growth > 3.5) {
        o.tumbledStage = stage;                                                                     // broadside to the wind: can the tube take it?
        const load = q * 0.5 * veh.plan * 0.35 * veh.length, mat = MATERIALS[veh.bodyMaterial];
        if (load / (PI * veh.wallR ** 2 * veh.wall) > min(mat.yield, (0.25 * mat.E * veh.wall) / veh.wallR)) { broke ??= 'shredded'; dead = true; }
      }
    }
    if (site.atmosphere && !tvc && sm > 0 && o.tippy < 1) {
      // thrust a hair off centre against the fins' grip, as a swing about its balance point
      const cna = veh.cnAlpha() * sm * veh.refD, grip = (q * veh.Aref * cna) / ms.It, wn = sqrt(max(grip, 1e-9)), rest = (T * mis * ms.cg) / ms.It / max(grip, 1e-9);
      const x = lean - rest, c = Math.cos(wn * h), sn = Math.sin(wn * h);
      lean = rest + x * c + (leanRate / wn) * sn; leanRate = (leanRate * c - x * wn * sn) * exp(-0.05 * wn * h);
      // sideways flow over the tube pulls the centre of pressure forward, so the grip fades as the angle grows
      let lose = ((1.15 * veh.plan) / veh.Aref) * (veh.planY - ms.cg); for (const f of veh.fins) lose += ((0.6 * f.g.n * f.g.area) / veh.Aref) * (f.rootLE - f.g.macLE - f.g.mac / 2 - ms.cg);
      if (q > 20) o.tippy = max(o.tippy, abs(lean) / min(0.24, lose > 0 ? cna / lose : 1));
    }
    // nose follows the relative wind
    if (o.tumbledStage >= 0 && !hold) { const a = 5 * t, px = Math.cos(a), pz = Math.sin(a); u[0] = px; u[1] = 0.2; u[2] = pz; }
    else if (hold ? tvc && T > 0 : V > 0.5) {
      const tx = hold ? rail[0] : rx / V, ty = hold ? rail[1] : ry / V, tz = hold ? rail[2] : rz / V;
      const wn = hold ? 8 : sqrt(max(0, (q * veh.Aref * veh.cnAlpha() * sm * veh.refD) / ms.It)), f = 1 - exp(-0.75 * wn * h);
      u[0] += (tx - u[0]) * f; u[1] += (ty - u[1]) * f; u[2] += (tz - u[2]) * f; const l = hypot(u[0], u[1], u[2]) || 1; u[0] /= l; u[1] /= l; u[2] /= l;
    }
    const side = clamp(1 + (0.6 * veh.plan / veh.Aref / max(cd, 0.05)) * max(0, 1 - ((rx * u[0] + ry * u[1] + rz * u[2]) / max(V, 1e-6)) ** 2), 1, 30);   // flying sideways costs drag
    const f = 1 / (1 + k * side * h), vh2 = v[0] * v[0] + v[2] * v[2], R = site.radius + site.elevation + r[1];
    const nx = (rx * f + w[0]) + (at * u[0] - (v[1] * v[0]) / R) * h, ny = ry * f + (at * u[1] - g + vh2 / R) * h, nz = (rz * f + w[2]) + (at * u[2] - (v[1] * v[2]) / R) * h;
    const acc = hypot(nx - v[0], ny - v[1], nz - v[2]) / h;
    r[0] += ((v[0] + nx) / 2) * h; r[1] += ((v[1] + ny) / 2) * h; r[2] += ((v[2] + nz) / 2) * h; v[0] = nx; v[1] = ny; v[2] = nz; t += h;
    const sp = hypot(nx, ny, nz);
    o.maxSpeed = max(o.maxSpeed, sp); if (apT === Infinity) { o.maxAccel = max(o.maxAccel, acc); o.maxG = max(o.maxG, hypot(at - k * V, 0) / G0); }
    if (air.pressure > 0) for (let j = 0; j < ks[stage].length; j++) { const vf = (air.sound * ks[stage][j]) / sqrt(air.pressure); if (V / vf > o.flutterRatio) { o.flutterRatio = V / vf; o.flutterStage = veh.fins[j].stage; } }
    const alt = r[1] - yStart;
    if (alt > o.apogee) { o.apogee = alt; o.timeToApogee = t; }
    if (t >= sepT - 1e-9 && !burning) {
      sepT = Infinity; const drop = vehs[stage].length - vehs[stage + 1].length; stage++; for (let i = 0; i < 3; i++) r[i] += u[i] * drop;
      burning = true; ign = t; hint = 0; o.ignitionAlt[stage] = r[1]; setBoost();
      if (runs[stage].curve.peakPressure > runs[stage].curve.burstPressure) broke ??= 'motorBurst';
    }
    if (v[1] < 0 && apT === Infinity && !burning && sepT === Infinity) apT = t;
    if (!burning && sepT === Infinity && v[1] > 0 && air.density < 1e-9 && alt > 30000 && sp > escapeSpeed(L.site, r[1])) { o.outcome = broke ?? 'escaped'; o.flightTime = t; o.drift = hypot(r[0], r[2]); o.apogee = max(o.apogee, alt); return o; }
    if (apT < Infinity) break;
    if (r[1] <= y0) { o.landingSpeed = sp; o.flightTime = t; o.drift = hypot(r[0], r[2]); o.outcome = broke ?? (sp <= SOFT_LANDING ? 'landed' : sp <= HARD_LANDING ? 'hardLanding' : 'crashed'); return o; }
  }
  descend(d, L, o, r, v, t, ms.m, vehs[stage], steps);
  o.outcome = broke ?? o.outcome;
  return o;
}

/** from just past the motors' last work to the ground: finishes any climb left, then chutes. Fills in the landing half of `o` */
function descend(d: RocketDesign, L: LaunchConfig, o: Flown, r: number[], v: number[], t: number, m: number, veh: Vehicle, steps: number, tumbling = 0, chutes = true): void {
  const site = SITES[L.site], dT = fin(L.weather.temperature), y0 = fin(L.position[1]), air = makeAir(), wind = new Wind({ ...L, weather: { ...L.weather, gust: 0 } });
  const rec = chutes ? d.recovery : { ...d.recovery, main: null, drogue: null }; let apT = v[1] < 0 ? t : Infinity; let cds = 0, infl = 1, D = 0, drogue = false, main = false;
  while (steps++ < 90000) {
    const hag = r[1] - y0; airInto(site, r[1], dT, air); wind.mean(max(0, hag), wind.v); const w = wind.v;
    const rx = v[0] - w[0], rz = v[2] - w[2]; let ry = v[1]; const V = hypot(rx, ry, rz), q = 0.5 * air.density * V * V;
    if (apT === Infinity) { const alt = r[1] - y0; if (alt > o.apogee) { o.apogee = alt; o.timeToApogee = t; } if (v[1] < 0) apT = t; }
    if (t >= apT + max(0, fin(rec.drogueDelay))) {
      if (rec.main && !main && hag <= max(0, fin(rec.mainAltitude))) { main = true; cds = chuteCdS(rec.main); D = max(0.01, fin(rec.main.diameter)); infl = 0; o.mainSpeed = V; }
      else if (rec.drogue && !drogue && !main) { drogue = true; cds = chuteCdS(rec.drogue); D = max(0.01, fin(rec.drogue.diameter)); infl = 0; }
    }
    const vs = max(1, abs(v[1])), h = cds > 0 && infl < 1 ? 0.02 : air.density < 1e-9 ? clamp(hag / vs / 200, 0.02, 2) : clamp(hag / vs / 60, 0.02, 0.25);
    if (cds > 0 && infl < 1 && air.density > 1e-6) infl = min(1, infl + (V / 8 / D) * h);
    if (cds > 0 && infl > 0.25 && q > chuteRipQ(D)) { o.ripped.push(main ? 'main' : 'drogue'); o.ripSpeed = V; cds = 0; }
    const Ma = air.density > 0 ? V / air.sound : 0; veh.setMach(min(Ma, 20));
    const body = cds > 0 ? veh.Aref * 0.5 * (0.8 + 0.2 * veh.plan / veh.Aref) : air.density > 0 ? tumbling || veh.Aref * veh.cd(Ma, (air.density * V) / air.viscosity, false) : 0;
    const g = gravityOf(site, r[1]), vh2 = v[0] * v[0] + v[2] * v[2]; ry -= (g - vh2 / (site.radius + r[1])) * h;
    const f = dragStep((0.5 * air.density * (cds * infl * infl + body)) / m, hypot(rx, ry, rz), h);
    v[0] = rx * f + w[0]; v[1] = ry * f; v[2] = rz * f + w[2];
    for (let i = 0; i < 3; i++) r[i] += v[i] * h;
    t += h; o.maxSpeed = max(o.maxSpeed, hypot(v[0], v[1], v[2])); o.maxMach = max(o.maxMach, Ma); o.maxQ = max(o.maxQ, q);
    if (r[1] <= y0 || t > 6 * 3600) break;
  }
  const slow = cds > 0 && infl > 0.3; o.landingSpeed = slow ? abs(v[1]) : hypot(v[0], v[1], v[2]); o.flightTime = t; o.drift = hypot(r[0], r[2]);
  o.outcome = (o.flutterRatio > 1.02 ? 'shredded' : t > 6 * 3600 ? 'escaped' : o.landingSpeed <= SOFT_LANDING ? 'landed' : o.landingSpeed <= HARD_LANDING ? 'hardLanding' : 'crashed');
}

const MACHS = [0.05, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.15, 1.2, 1.3, 1.4, 1.5, 1.75, 2, 2.5, 3, 3.5, 4, 5];

export function analyseDesign(d: RocketDesign, L: LaunchConfig): DesignAnalysis {
  const site = SITES[L.site], n = d.stages.length, dT = fin(L.weather.temperature), y0 = fin(L.position[1]), air = makeAir();
  airInto(site, y0, dT, air); const pad = { ...air };
  const runs = d.stages.map((s) => runMotor(s.motor, pad.pressure)), count = d.stages.map(clusterCount);
  const vehs = d.stages.map((_, i) => new Vehicle(d, d.stages.map((__, k) => k).slice(i), true));
  const F = fly(d, L, runs, vehs), full = vehs[0], ms: MassState = { m: 0, cg: 0, It: 0, Ia: 0 };

  const mp = runs.map((r, i) => r.curve.propellantMass * count[i]);
  const stages: StageAnalysis[] = d.stages.map((s, i) => {
    // upper stages are quoted at the height where they light: that is the thrust they really give
    airInto(site, F.ignitionAlt[i] ?? y0, dT, air);
    const c: MotorCurve = i === 0 ? runs[0].curve : runMotor(s.motor, air.pressure).curve, V = vehs[i], left = mp.map((m, k) => (k < i ? 0 : m));
    V.mass(left, ms); const m0 = ms.m, cg = ms.cg; left[i] = 0; V.mass(left, ms); const m1 = ms.m, cgB = ms.cg;
    V.setMach(0.3); const cp = V.cp(), thrust = c.avgThrust * count[i], early = initialThrust(c) * count[i];
    return {
      motor: c, clusterThrust: thrust, massAtIgnition: m0, massAtBurnout: m1, massRatio: m0 / m1, deltaV: c.isp * G0 * Math.log(m0 / m1), twr: early / (m0 * gravityOf(site, F.ignitionAlt[i] ?? y0)),
      cg, cgBurnout: cgB, cp, stability: (cg - cp) / V.refD, stabilityBurnout: (cgB - cp) / V.refD, finFlutterSpeed: s.fins ? flutterSpeed(s.fins, air) : 1e5, length: V.length, refDiameter: V.refD,
    };
  });

  const visc = pad.density > 0 ? pad.density / pad.viscosity : 1.225 / 1.79e-5, a0 = pad.density > 0 ? pad.sound : 340;
  const drag = full.dragParts(0.3, visc * 0.3 * a0);
  const cdCurve = { mach: MACHS, cd: MACHS.map((M) => { full.setMach(M); return full.cd(M, visc * M * a0, false); }) };
  full.setMach(0.3); const cnAlpha = full.cnAlpha();

  let P = { apogee: F.apogee, maxSpeed: F.maxSpeed, maxMach: F.maxMach, maxAccel: F.maxAccel, maxQ: F.maxQ, timeToApogee: F.timeToApogee, flightTime: F.flightTime, landingSpeed: F.landingSpeed, drift: F.drift, outcome: F.outcome };
  let railExit = F.railExit;
  // a rocket that swaps ends or breaks, or might, has no tidy path to approximate: fly its climb with the real engine
  const loose = F.outcome !== 'padFailure' && (F.tumbledStage >= 0 || F.crushed || F.flutterRatio > 0.95 || F.gustAngle > SIDEWAYS || (d.control.type !== 'tvc' && (!site.atmosphere || F.tippy > TIPPY)));
  if (loose || F.outcome === 'motorBurst') {
    const c = new Flight(d, L, () => L.position[1], true).climb(WORK), S = c.sum;
    railExit = S.railExitVelocity || railExit; F.tumbledStage = c.tumbledStage; F.tumbleSpeed = c.tumbleSpeed; F.tumbleAlt = c.tumbleAlt;
    Object.assign(F, { apogee: S.apogee, maxSpeed: S.maxSpeed, maxMach: S.maxMach, maxAccel: S.maxAccel, maxQ: S.maxQ, timeToApogee: S.timeToApogee });
    if (c.finished) Object.assign(F, { flightTime: S.flightTime, landingSpeed: S.landingSpeed, drift: S.drift, outcome: S.outcome });
    else finishOnPaper(d, L, F, c);
    P = { apogee: F.apogee, maxSpeed: F.maxSpeed, maxMach: F.maxMach, maxAccel: F.maxAccel, maxQ: F.maxQ, timeToApogee: F.timeToApogee, flightTime: F.flightTime, landingSpeed: F.landingSpeed, drift: F.drift, outcome: F.outcome };
  }
  const items = full.massItems();
  const A: DesignAnalysis = {
    length: full.length, diameter: full.refD, finenessRatio: full.length / full.refD, massWet: stages[0].massAtIgnition, massDry: full.dryMass, masses: items, stages,
    totalDeltaV: stages.reduce((x, s) => x + s.deltaV, 0), cnAlpha, drag, cdCurve, railExitVelocity: railExit, predicted: P, warnings: [],
  };
  A.warnings = warn(d, L, A, F, runs, pad.pressure);
  return A;
}
/** thrust over the first tenth of the burn, once the igniter has done its job */
function initialThrust(c: MotorCurve): number {
  let m = 0; for (let i = 0; i < c.t.length; i++) { if (c.t[i] > max(0.12, c.burnTime * 0.1) && i > 6) break; m = max(m, c.thrust[i]); }
  return m;
}
/** share of the losing angle at which the quick model stops being trusted, and the most attitude steps the real engine may spend on a forecast */
const TIPPY = 0.5, SIDEWAYS = 0.2, WORK = 60000;
/** the real engine has done the climb; the fall is simple enough for the quick model */
function finishOnPaper(d: RocketDesign, L: LaunchConfig, F: Flown, c: Climb): void {
  const o = L.position, r = [c.r[0] - fin(o[0]), c.r[1], c.r[2] - fin(o[2])], broken = c.events.some((e) => e.type === 'motorBurst') ? 'motorBurst' : c.events.some((e) => e.type === 'breakup') ? 'shredded' : null;
  F.ripped = []; F.ripSpeed = 0; F.flutterRatio = min(F.flutterRatio, broken ? Infinity : 1);
  descend(d, L, F, r, [...c.v], c.t, c.m, c.veh, 0, c.dragArea || (c.tumbledStage >= 0 || !c.alive ? 0.6 * c.veh.plan : 0), c.alive);
  if (broken) F.outcome = broken;
}

function warn(d: RocketDesign, L: LaunchConfig, A: DesignAnalysis, F: Flown, runs: MotorRun[], p0: number): DesignWarning[] {
  const out: DesignWarning[] = [], site = SITES[L.site], airy = !!site.atmosphere, tvc = d.control.type === 'tvc', multi = d.stages.length > 1;
  const add = (level: DesignWarning['level'], code: string, text: string, part?: PartRef): void => { out.push(part ? { level, code, text, part } : { level, code, text }); };
  d.stages.forEach((s, i) => {
    const m = s.motor, c = runs[i].curve, S = A.stages[i], N = clusterCount(s), part: PartRef = { kind: 'motor', stage: i }, who = multi ? `Stage ${i + 1}: ` : '';
    const W = (t: string): string => (who ? who + t[0].toLowerCase() + t.slice(1) : t);
    if (!runs[i].hasPropellant) { add('danger', 'noPropellant', W('The core is as wide as the grain, so there is no propellant left. Make the core smaller.'), part); return; }
    const od = m.diameter + 2 * m.casingWall, R = clusterRadius(N, od), room = min(s.body.diameter / 2, s.boatTail ? s.boatTail.aftDiameter / 2 : Infinity) - s.body.wall;
    if (R > room + 1e-6) add('danger', 'motorTooWide', W(`${N > 1 ? `The ${N} motors need` : 'The motor needs'} a ${f0(R * 2000)} mm space but only ${f0(max(0, room) * 2000)} mm is free. Use a ${N > 1 ? 'smaller cluster, a slimmer motor' : 'slimmer motor'} or a fatter ${s.boatTail ? 'tail' : 'body'}.`), part);
    const mL = m.grainLength * m.grainCount + 0.8 * m.diameter, bay = s.body.length + (s.boatTail?.length ?? 0);
    if (mL > bay) add('danger', 'motorTooLong', W(`The motor is ${f0((mL - bay) * 100)} cm longer than the body. Lengthen the body or use fewer grains.`), part);
    else if (i === d.stages.length - 1 && mL + (d.payload.type === 'none' ? 0 : d.payload.length) + s.body.diameter > bay) add('warn', 'crowded', W('There is hardly any room left for the parachutes and payload. A longer body would help.'), { kind: 'body', stage: i });
    if (c.peakPressure > c.burstPressure) add('danger', 'overPressure', W(`The motor reaches ${f1(c.peakPressure / 1e6)} MPa and the casing bursts at ${f1(c.burstPressure / 1e6)}. Widen the throat, thicken the casing or pick a stronger metal.`), part);
    else if (c.peakPressure > 0.67 * c.burstPressure) add('warn', 'pressureMargin', W(`The casing is working hard: ${f0((100 * c.peakPressure) / c.burstPressure)}% of its bursting pressure. A slightly wider throat adds margin.`), part);
    if (c.peakPressure < 0.6e6 + p0) add('warn', 'lowPressure', W('The chamber pressure is very low, so most of the energy is wasted. Narrow the throat.'), part);
    const nz = runs[i].nozzle; if (i === 0 && nz.pr * c.peakPressure < SEPARATION_RATIO * p0 && c.peakPressure > 0.6e6) add('tip', 'overExpanded', W('The nozzle opens out too far for the air here and the flow breaks away from its walls. Lower the expansion ratio.'), part);
    if (2 * sqrt(nz.Ae / PI) * (N > 1 ? 2 : 1) > s.body.diameter * 1.02) add('tip', 'nozzleTooWide', W('The nozzle bell is wider than the body. A smaller expansion ratio or throat keeps it tucked in.'), part);
    if (S.twr < 1) add(i === 0 ? 'danger' : 'warn', i === 0 ? 'twrBelow1' : 'upperTwrLow', W(`Thrust is only ${S.twr.toFixed(2)} times the weight, so it cannot ${i === 0 ? 'lift off' : 'speed up while climbing'}. Narrow the throat, add grains or lose weight.`), part);
    else if (i === 0 && S.twr < 4) add('warn', 'twrLow', W(`Thrust is ${f1(S.twr)} times the weight. Five or more gives a crisp, straight start.`), part);
    if (airy) {
      const fp: PartRef = { kind: 'fins', stage: i };
      if (S.stability < 0) add(tvc ? 'warn' : 'danger', 'unstable', W(`The centre of pressure is ahead of the centre of gravity, so it will want to swap ends.${tvc ? ' The gimbal can only cope while the motor burns.' : ''} Bigger fins or nose weight will fix it.`), fp);
      else if (S.stability < 1 && !tvc) add('warn', 'understable', W(`Stability is ${f1(S.stability)} calibres and at least 1 is safer. Add fin area or nose weight.`), fp);
      else if (S.stability > 4) add(S.stability > 6 ? 'warn' : 'tip', 'overstable', W(`Stability is ${f1(S.stability)} calibres. That much makes it turn hard into the wind. Smaller fins would fly straighter.`), fp);
    }
    if (airy && i > 0 && s.ignitionDelay > 6) add('tip', 'longDelay', W(`It waits ${f1(s.ignitionDelay)} s before lighting and loses speed all the while. Shorter delays waste less.`), part);
  });
  if (F.crushed) add('danger', 'crushed', 'The thrust will crumple the body tube. Use a thicker wall or a stronger material.', { kind: 'body', stage: 0 });
  if (airy && F.flutterRatio > 0.8) {
    const fp: PartRef = { kind: 'fins', stage: F.flutterStage };
    if (F.flutterRatio >= 1) add('danger', 'flutter', `At top speed the fins will flutter and tear off: they are only stiff up to ${f0(A.predicted.maxSpeed / F.flutterRatio)} m/s. Make them thicker, shorter or stiffer.`, fp);
    else add('warn', 'flutterMargin', `The fins get to ${f0(F.flutterRatio * 100)}% of their flutter speed. A little more thickness makes it safe.`, fp);
  }
  if (airy && F.railExit > 0 && F.railExit < 15 && !tvc) add(F.railExit < 10 ? 'danger' : 'warn', 'railSlow', `It leaves the rail at ${f0(F.railExit)} m/s. Fins need about 15 m/s of airflow to steer. Use a longer rail or more thrust.`);
  if (airy && F.tumbledStage >= 0 && A.stages[F.tumbledStage].stability >= 0) add('danger', 'losesStability', `${multi ? `Stage ${F.tumbledStage + 1}` : 'It'} starts out stable but ${F.tumbleSpeed > 0 ? `tumbles at ${f0(F.tumbleSpeed)} m/s, ${fmtHeight(F.tumbleAlt)} up` : 'swaps ends at high speed'}. ${site.body === 'mars' ? 'Air this thin gives the fins very little to push on.' : F.gustAngle > SIDEWAYS ? 'The side wind pushed it past the angle its fins can hold.' : 'The fins cannot hold it straight there.'} Add fin area or nose weight.`, { kind: 'fins', stage: F.tumbledStage });
  if (F.outcome === 'shredded' && !out.some((w) => w.level === 'danger' && /crushed|flutter|losesStability|unstable/.test(w.code)))
    add('danger', 'breaksUp', F.gustAngle > SIDEWAYS ? `The wind catches it side-on as it leaves the rail at ${f0(F.railExit)} m/s, and it breaks up in the air. Wait for a calmer day, use a longer rail or add thrust.` : 'It will break up in the air. Fly it slower, or use thicker walls and stiffer fins.');
  const R = d.recovery, rp: PartRef = { kind: 'recovery' };
  if (airy) {
    if (!R.main && !R.drogue) add('danger', 'noParachute', 'No parachute, so it will come down like a dart. Add a main parachute.', rp);
    else {
      if (F.ripped.includes('main')) add('danger', 'mainRips', `The main opens at ${f0(F.ripSpeed)} m/s and will tear. Add a drogue to slow the fall first.`, rp);
      if (F.ripped.includes('drogue')) add('warn', 'drogueRips', `The drogue opens at ${f0(F.ripSpeed)} m/s and will tear. Use a shorter delay or a smaller drogue.`, rp);
      if (!F.ripped.length && F.outcome !== 'padFailure' && F.landingSpeed > SOFT_LANDING) add(F.landingSpeed > HARD_LANDING ? 'danger' : 'warn', 'landingFast', `It will land at ${f1(F.landingSpeed)} m/s. A ${f1((R.main ?? R.drogue)!.diameter * F.landingSpeed / 5.5)} m main parachute would bring that down to about 5.5.`, rp);
      else if (F.landingSpeed > 0 && F.landingSpeed < 2.5) add('tip', 'chuteTooBig', 'The parachute is so big that the rocket will drift for ages. A smaller one lands closer.', rp);
      if (F.apogee > 1500 && !R.drogue && R.main && R.mainAltitude > 0.8 * F.apogee) add('tip', 'needsDrogue', 'Opening the main this high means a very long walk. Open a small drogue first and the main low down.', rp);
    }
    if (F.drift > 3000 && F.outcome === 'landed') add('tip', 'farDrift', `Expect to walk ${fmtHeight(F.drift)} to fetch it. A lower main opening or a smaller drogue shortens that.`, rp);
    if (F.maxMach > 1.2 && (d.nose.shape === 'elliptical' || d.nose.shape === 'conical')) add('tip', 'noseShape', 'Past the speed of sound a Haack or parabolic nose makes far less drag.', { kind: 'nose' });
  } else {
    if (R.main || R.drogue) add('tip', 'chutesUseless', 'There is no air here, so parachutes do nothing. Leave them at home and save the mass.', rp);
    if (!tvc) add('warn', 'noControl', 'Fins cannot steer without air. Fit a gimballed nozzle or the smallest wobble will tip it over.', { kind: 'control' });
    if (d.stages.some((s) => s.fins)) add('tip', 'finsUseless', 'Fins only work in air. Here they are ballast, though they do make decent legs.', { kind: 'fins', stage: 0 });
  }
  if (d.payload.type === 'egg' && F.maxG > 35) add('warn', 'eggG', `The egg feels ${f0(F.maxG)} g and cracks at about 35. Use a gentler motor or carry more mass.`, { kind: 'payload' });
  if (d.nose.ballast > 0.25 * A.massDry && A.stages[0].stability > 2) add('tip', 'heavyBallast', 'It is stable enough to do without some of that nose weight, and it would fly higher.', { kind: 'nose' });
  const rank = { danger: 0, warn: 1, tip: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}
