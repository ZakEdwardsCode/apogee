/** The engine against textbooks, published tables and its own conservation laws. */
import { describe, expect, test, vi } from 'vitest';
import { makeStage } from '../core/defaults';
import type { FinDesign, RocketDesign } from '../core/types';
import { airAt, escapeSpeed, gravityAt, meanWindSpeed, Wind } from './atmosphere';
import { SITES } from '../core/sites';
import { chuteFallSpeed, lossBudget, tsiolkovsky } from './explain';
import { createFlight } from './flight';
import { areaRatio, chamberPressure, computeMotor, exitMach, letterClass, makeGrain, makeNozzle, thrustCoefficient } from './motor';
import { calm, makeLaunch, tunedDefault } from './testkit';
import { finCn, finGeom, flutterSpeed, noseDrag, Vehicle } from './vehicle';

vi.setConfig({ testTimeout: 30000 });
const near = (a: number, b: number, rel: number): void => { expect(Math.abs(a / b - 1), `${a} vs ${b}`).toBeLessThan(rel); };
const isa = (h: number) => airAt('coast', h - SITES.coast.elevation, -SITES.coast.atmosphere!.tempOffset);
const dart = (): RocketDesign => { const d = tunedDefault(); d.recovery.main = d.recovery.drogue = null; return d; };

describe('air and gravity', () => {
  test('standard atmosphere tables', () => {
    // geometric height, T, p, density (US Standard Atmosphere 1976)
    for (const [h, T, p, r] of [[0, 288.15, 101325, 1.225], [1000, 281.65, 89876, 1.1117], [5000, 255.68, 54048, 0.73643], [11000, 216.77, 22700, 0.36480], [20000, 216.65, 5529.3, 0.08891], [32000, 228.49, 889.06, 0.013555], [50000, 270.65, 79.779, 1.0269e-3], [80000, 198.64, 1.0525, 1.8458e-5], [100000, 195.08, 0.032011, 5.604e-7], [150000, 634.39, 4.5422e-4, 2.076e-9], [200000, 854.56, 8.4736e-5, 2.541e-10]]) {
      const a = isa(h); near(a.temperature, T, 0.002); near(a.pressure, p, 0.004); near(a.density, r, 0.005);
    }
    near(isa(0).sound, 340.29, 0.001); near(isa(0).viscosity, 1.789e-5, 0.002);
  });
  test('other worlds', () => {
    expect(airAt('moon', 10).density).toBe(0); near(airAt('mars', 0).density, 636 / (188.92 * 214), 1e-6);
    near(airAt('mars', 20000).pressure / airAt('mars', 0).pressure, Math.exp(-1.8), 1e-6);
    near(gravityAt('coast', 0), 9.80665, 1e-4); near(gravityAt('coast', 6.371e6), 9.80665 / 4, 1e-3); near(escapeSpeed('moon', 0), 2373, 0.002);
    expect(airAt('desert', 0).density).toBeLessThan(airAt('coast', 0).density * 0.9);
  });
  test('wind grows with height, peaks in the jet stream, and repeats for a seed', () => {
    const w = { windSpeed: 5, windFrom: 1, gust: 0.5, temperature: 0 }, U = (h: number) => meanWindSpeed(SITES.coast, w, h);
    near(U(10), 5, 1e-9); expect(U(100)).toBeGreaterThan(U(10)); expect(U(11000)).toBeGreaterThan(U(3000)); expect(U(30000)).toBeLessThan(U(11000));
    const run = (s: number) => { const W = new Wind(makeLaunch('coast', { weather: w, seed: s })); let v = 0, m = 0; for (let i = 0; i < 40000; i++) { W.update(100, 50, 0.01); m += W.v[0]; v += W.v[0] ** 2; } return [m / 4e4, Math.sqrt(v / 4e4 - (m / 4e4) ** 2)]; };
    expect(run(3)).toEqual(run(3)); expect(run(3)).not.toEqual(run(4)); near(run(3)[1], 0.45 * 0.5 * U(100), 0.2);
  });
});

describe('motor', () => {
  const m = tunedDefault().stages[0].motor;
  test('nozzle relations match gas tables', () => {
    near(areaRatio(2, 1.4), 1.6875, 1e-3); near(exitMach(1.6875, 1.4), 2, 1e-3); near(exitMach(4.2346, 1.4), 3, 1e-3);
    const n = makeNozzle({ ...m, propellant: 'apcp', expansion: 10 });                      // Sutton: k = 1.2, area ratio 10, vacuum -> about 1.75
    near(thrustCoefficient(n, 7e6, 0) / 0.965, 1.75, 0.02); expect(thrustCoefficient(n, 7e6, 101325)).toBeLessThan(thrustCoefficient(n, 7e6, 0));
  });
  test('burning area is the rate the propellant volume disappears, for every grain', () => {
    for (const grain of ['bates', 'star', 'moonburner', 'endburner'] as const) {
      const g = makeGrain({ ...m, grain }); let V = 0; const N = 4000, h = g.web / N;
      for (let i = 0; i < N; i++) V += g.area((i + 0.5) * h) * h;
      near(V, g.propellantVolume, 0.01);
    }
  });
  test('pressure balances mass in and out; impulse is the area under the curve', () => {
    const P = chamberPressure('apcp', 220); near((0.004 * (P / 1e6) ** 0.35) * 1720 * 220, P / (1500 * 0.95), 1e-6);
    const c = computeMotor(m, 101325); let I = 0; for (let i = 1; i < c.t.length; i++) I += ((c.thrust[i] + c.thrust[i - 1]) / 2) * (c.t[i] - c.t[i - 1]);
    near(I, c.totalImpulse, 1e-9); expect(c.peakPressure).toBeGreaterThan(2e6); expect(c.peakPressure).toBeLessThan(7e6); expect(c.isp).toBeGreaterThan(180); expect(c.isp).toBeLessThan(240);
    near(c.burstPressure, (270e6 * 0.003) / 0.023, 1e-9); expect(computeMotor(m, 0).totalImpulse).toBeGreaterThan(c.totalImpulse);
  });
  test('letters double', () => { expect([2.4, 2.6, 9, 11, 79, 81, 640, 1281, 5121].map(letterClass)).toEqual(['A', 'B', 'C', 'D', 'F', 'G', 'I', 'K', 'M']); });
  test('silly geometry gives an empty motor, not an exception', () => {
    for (const o of [{ coreDiameter: 0.046 }, { coreDiameter: 0.2 }, { coreDiameter: -1 }, { grainLength: 0 }, { diameter: 0 }, { throat: 0 }, { grainCount: 0 }, { casingWall: 0 }, { expansion: 0 }, { throat: 1 }]) {
      const c = computeMotor({ ...m, ...o }, 101325); for (const x of [c.totalImpulse, c.peakPressure, c.burnTime, c.isp, c.casingMass, c.exitVelocity]) expect(Number.isFinite(x)).toBe(true);
    }
    expect(computeMotor({ ...m, coreDiameter: 0.046 }, 101325).totalImpulse).toBe(0);
  });
});

describe('aerodynamics', () => {
  const fin = (o: Partial<FinDesign>): FinDesign => ({ ...makeStage().fins!, ...o });
  // Reference values computed with OpenRocket, published in RocketPy's test-suite (Calisto rocket, 127 mm body)
  const calisto = (sweep: number) => { const d = tunedDefault(); d.nose = { ...d.nose, shape: 'haack', param: 0, length: 0.55829 }; d.stages[0].body.diameter = 0.127; d.stages[0].body.length = 2; d.stages[0].fins = fin({ count: 3, rootChord: 0.1, tipChord: 0.05, span: 0.09, sweep, thickness: 0.003 }); return new Vehicle(d, [0], true); };
  test('Barrowman fins against published OpenRocket numbers', () => {
    for (const [sweep, cn, cp] of [[0.075, 3.16, 2.28], [-0.0159, 3.21, 2.24], [0.05, 3.28, 2.27]]) {
      const v = calisto(sweep); v.setMach(0); near(v.cnFin[0], cn, 0.005);
      const behindRootLE = v.fins[0].rootLE - v.yFin[0]; expect(Math.abs(behindRootLE - (cp - (1.16 + 1.064)))).toBeLessThan(0.006);
    }
  });
  test('nose: slope 2 and the classic centres of pressure', () => {
    const cp = (shape: 'conical' | 'ogive' | 'haack' | 'parabolic' | 'elliptical', param = 0) => { const d = tunedDefault(); d.stages[0].fins = null; d.nose = { ...d.nose, shape, param, length: 0.55829 }; d.stages[0].body.diameter = 0.127; const v = new Vehicle(d, [0], true); near(v.cnBody, 2, 1e-9); return (v.length - v.yBody) / 0.55829; };
    near(cp('conical'), 2 / 3, 0.003); near(cp('ogive'), 0.4647, 0.005); near(cp('haack', 1 / 3), 0.4375, 0.005); near(cp('haack'), 0.5, 0.005); near(cp('elliptical'), 1 / 3, 0.01); near(cp('parabolic'), 1 / 2.143, 0.02);
  });
  test('whole-rocket centre of pressure equals the moment sum done by hand', () => {
    const v = calisto(0.05), d = 0.127, s = 0.09, cr = 0.1, ct = 0.05, lf = Math.hypot(s, 0.05 + ct / 2 - cr / 2), K = 1 + 0.0635 / (s + 0.0635);
    const cnF = (K * 4 * 3 * (s / d) ** 2) / (1 + Math.sqrt(1 + ((2 * lf) / (cr + ct)) ** 2)), L = v.length, xB = L - v.fins[0].rootLE;
    const xF = xB + (0.05 / 3) * ((cr + 2 * ct) / (cr + ct)) + (1 / 6) * (cr + ct - (cr * ct) / (cr + ct)), X = (2 * 0.5 * 0.55829 + cnF * xF) / (2 + cnF);
    v.setMach(0); near(L - v.cp(), X, 0.003);
  });
  test('drag: sensible below Mach 0.8, a transonic hump, then a slow fall', () => {
    const v = new Vehicle(tunedDefault(), [0], true), cd = (M: number) => { v.setMach(M); return v.cd(M, 340 * M * 6.8e4, false); };
    expect(cd(0.3)).toBeGreaterThan(0.33); expect(cd(0.3)).toBeLessThan(0.6); expect(cd(1.1)).toBeGreaterThan(1.35 * cd(0.6)); expect(cd(1.1)).toBeLessThan(2.6 * cd(0.6)); expect(cd(3)).toBeLessThan(cd(1.2));
    v.setMach(0.5); const on = v.cd(0.5, 1e7, true); expect(on).toBeLessThan(v.cd(0.5, 1e7, false));
    const n = tunedDefault().nose; expect(noseDrag({ ...n, shape: 'haack', param: 0 }, 5, 1.5)).toBeLessThan(noseDrag({ ...n, shape: 'elliptical' }, 5, 1.5));
  });
  test('fin lift rises to Mach 1, falls beyond, with no jumps', () => {
    const g = finGeom(fin({})); let p = finCn(g, 0), top = 0;
    for (let M = 0.01; M < 5; M += 0.01) { const c = finCn(g, M); expect(Math.abs(c - p)).toBeLessThan(0.02 * p); p = c; top = Math.max(top, c); }
    expect(top).toBeGreaterThan(1.05 * finCn(g, 0)); expect(finCn(g, 4)).toBeLessThan(0.7 * top);
  });
  test('flutter: thicker is stiffer by the 3/2 power', () => { near(flutterSpeed(fin({ thickness: 0.008 }), isa(0)) / flutterSpeed(fin({ thickness: 0.004 }), isa(0)), 2 ** 1.5, 1e-6); });
});

describe('flight', () => {
  test('a coast with no air follows the parabola', () => {
    const f = createFlight(dart(), makeLaunch('moon', { tilt: 0.3 }), () => -1e9); while (!f.events.some((e) => e.type === 'burnout')) f.step(0.05);
    const a = f.snapshot.bodies[0], c0 = [...a.cg], v0 = [...a.vel], t0 = f.snapshot.t; f.step(20); const t = f.snapshot.t - t0, h = (c0[1] + a.cg[1]) / 2, g = gravityAt('moon', h);
    for (const i of [0, 2]) expect(Math.abs(a.cg[i] - c0[i] - v0[i] * t)).toBeLessThan(0.002 * f.snapshot.speed * t);   // the Moon is round, so not exactly zero
    near(a.cg[1] - c0[1], v0[1] * t - 0.5 * g * t * t, 0.002);
  });
  test('Tsiolkovsky: Moon burn equals ve ln(m0/m1) minus gravity loss', () => {
    const d = dart(); d.control = { type: 'tvc', kp: 1.2, ki: 0.1, kd: 0.4, maxAngle: 0.1 };
    const f = createFlight(d, makeLaunch('moon', { tilt: 0 }), () => 0); f.step(1e-4); const m0 = f.snapshot.mass; while (!f.events.some((e) => e.type === 'burnout')) f.step(0.01);
    const m1 = f.snapshot.mass, ideal = tsiolkovsky(computeMotor(d.stages[0].motor, 0).isp, m0, m1), tb = f.snapshot.t;
    near(f.snapshot.speed, ideal - 1.62 * tb, 0.006); const s = f.finish(); near(s.idealDeltaV, ideal, 0.006); near(s.gravityLoss, 1.62 * tb, 0.03); expect(s.dragLoss).toBe(0);
  });
  test('energy: a passive coast in vacuum keeps every joule', () => {
    const f = createFlight(dart(), makeLaunch('moon', { tilt: 0.1 }), () => 0); while (!f.events.some((e) => e.type === 'burnout')) f.step(0.05);
    const E = () => { const b = f.snapshot.bodies[0], h = b.cg[1], R = SITES.moon.radius; return 0.5 * (b.vel[0] ** 2 + b.vel[1] ** 2 + b.vel[2] ** 2) + (1.62 * R * h) / (R + h); };
    const e0 = E(); for (let i = 0; i < 20; i++) { f.step(3); near(E(), e0, 1e-4); }
  });
  test('energy: air only ever takes it away', () => {
    const f = createFlight(tunedDefault(), makeLaunch('coast', { weather: calm }), () => 0); while (!f.events.some((e) => e.type === 'burnout')) f.step(0.05);
    let e0 = Infinity; while (!f.events.some((e) => e.type === 'apogee')) { const b = f.snapshot.bodies[0], e = 0.5 * f.snapshot.speed ** 2 + 9.8 * b.cg[1]; expect(e).toBeLessThan(e0 + 0.01); e0 = e; f.step(0.1); }
  });
  test('parachute descent settles at sqrt(2mg / rho Cd S)', () => {
    const d = tunedDefault(), f = createFlight(d, makeLaunch('coast', { weather: calm }), () => 0), s = f.finish(), T = f.telemetry, m = T.mass.at(-1)!;
    expect(s.outcome).toBe('landed'); near(s.landingSpeed, chuteFallSpeed(d.recovery.main!, m, 9.80665, airAt('coast', 0).density), 0.03);
  });
  test('same seed, same flight, however the frames fall; new seed, new flight', () => {
    const run = (dt: number, seed = 5) => { const f = createFlight(tunedDefault(), makeLaunch('alpine', { seed }), () => 0); if (dt) for (let i = 0; i < 300; i++) f.step(dt * (1 + (i % 3))); return f.finish(); };
    expect(run(1 / 60)).toEqual(run(0)); expect(run(0.013)).toEqual(run(0)); expect(run(0, 6).drift).not.toBe(run(0).drift);
  });
  test('snapshots move smoothly at 60 Hz', () => {
    const f = createFlight(tunedDefault(), makeLaunch('coast'), () => 0); let py = 0, pv = 0; f.step(1); py = f.snapshot.bodies[0].cg[1]; pv = f.snapshot.verticalSpeed;
    for (let i = 0; i < 200; i++) { f.step(1 / 60); const y = f.snapshot.bodies[0].cg[1], v = f.snapshot.verticalSpeed; expect(Math.abs((y - py) * 60 - (v + pv) / 2)).toBeLessThan(0.6); py = y; pv = v; }
  });
  test('without fins it swaps ends; with them it does not', () => {
    const maxAoa = (fins: boolean) => { const d = tunedDefault(); if (!fins) d.stages[0].fins = null; const f = createFlight(d, makeLaunch('coast'), () => 0); let a = 0; for (let i = 0; i < 60; i++) { f.step(0.05); if (f.snapshot.speed > 20) a = Math.max(a, f.snapshot.angleOfAttack); } return a; };
    expect(maxAoa(false)).toBeGreaterThan(1.5); expect(maxAoa(true)).toBeLessThan(0.35);
  });
  test('weathercocks into the wind, then drifts back with it', () => {
    const d = tunedDefault(), f = createFlight(d, makeLaunch('coast', { tilt: 0, weather: { windSpeed: 8, windFrom: Math.PI / 2, gust: 0, temperature: 0 } }), () => 0);
    while (!f.events.some((e) => e.type === 'apogee')) f.step(0.1); expect(f.snapshot.bodies[0].cg[0]).toBeGreaterThan(20); const x = f.snapshot.bodies[0].cg[0]; f.finish(); expect(f.snapshot.bodies[0].cg[0]).toBeLessThan(x);
  });
  test('canted fins spin it up to the helix rate', () => {
    const d = tunedDefault(); d.stages[0].fins!.cant = 0.03; const f = createFlight(d, makeLaunch('coast', { weather: calm }), () => 0); f.step(2);
    const w = f.snapshot.bodies[0].omega, g = finGeom(d.stages[0].fins!); near(Math.hypot(...w), (0.03 * f.snapshot.speed) / (0.05 + g.spanCentroid), 0.05);
  });
  test('loss budget adds up', () => {
    const f = createFlight(tunedDefault(), makeLaunch('coast'), () => 0), s = f.finish(), b = lossBudget(s, f.telemetry);
    near(b.achieved + b.gravity + b.drag + b.steering, b.ideal, 1e-9); expect(Math.abs(b.steering)).toBeLessThan(0.02 * b.ideal);
  });
});

describe('things that go wrong', () => {
  const outcome = (d: RocketDesign, L = makeLaunch('coast')) => { const f = createFlight(d, L, () => 0); return { s: f.finish(), e: f.events.map((x) => x.type), f }; };
  test('burst casing', () => { const d = tunedDefault(); d.stages[0].motor.throat = 0.0042; const r = outcome(d); expect(r.s.outcome).toBe('motorBurst'); expect(r.e).toContain('motorBurst'); expect(r.f.snapshot.bodies.length).toBeGreaterThan(3); });
  test('too heavy to leave', () => { const d = tunedDefault(); d.payload.mass = 50; const r = outcome(d); expect(r.s.outcome).toBe('padFailure'); expect(r.s.apogee).toBeLessThan(0.1); });
  test('no propellant', () => { const d = tunedDefault(); d.stages[0].motor.coreDiameter = 0.046; expect(outcome(d).s.outcome).toBe('padFailure'); });
  test('no parachute', () => { const r = outcome(dart()); expect(r.s.outcome).toBe('crashed'); expect(r.e).toContain('impact'); expect(r.s.payloadSurvived).toBe(false); });
  test('paper-thin fins flutter off', () => { const d = tunedDefault(); Object.assign(d.stages[0].fins!, { thickness: 0.0012, span: 0.14, material: 'cardboard' }); const r = outcome(d); expect(r.s.outcome).toBe('shredded'); expect(r.e).toContain('breakup'); });
  test('main alone at high speed rips', () => { const d = tunedDefault(); d.recovery.drogue = null; d.nose.ballast = 3; d.stages[0].motor.grainCount = 5; d.stages[0].motor.throat = 0.0122; const r = outcome(d); expect(r.e).toContain('chuteFail'); expect(r.s.outcome).toBe('crashed'); });
  test('parachutes are useless on the Moon', () => { const r = outcome(tunedDefault(), makeLaunch('moon')); expect(r.s.landingSpeed).toBeGreaterThan(20); });
  test('a big enough burn escapes the Moon', () => {
    const d = tunedDefault(); d.control.type = 'tvc'; Object.assign(d.stages[0], { fins: null }); d.nose.ballast = 0; d.recovery.main = d.recovery.drogue = null; d.payload = { type: 'none', mass: 0, length: 0 };
    Object.assign(d.stages[0].body, { diameter: 0.21, length: 3, wall: 0.001, material: 'carbon' }); Object.assign(d.stages[0].motor, { diameter: 0.2, coreDiameter: 0.05, grainCount: 8, grainLength: 0.34, throat: 0.058, expansion: 20, casing: 'carbon', casingWall: 0.003 });
    const r = outcome(d, makeLaunch('moon')); expect(r.s.outcome).toBe('escaped');
  });
});
