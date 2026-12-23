/** Believable flights without the real sim: a point mass with thrust, drag, wind and parachutes. */
import { makeDefaultDesign, makeStage } from '../src/core/defaults';
import { SITES } from '../src/core/sites';
import { makeLaunch } from '../src/core/store';
import type { BodyState, DesignAnalysis, FlightEvent, FlightOutcome, FlightRecord, LaunchConfig, RocketDesign, SimSnapshot, SiteId, Telemetry } from '../src/core/types';

export interface MockOpts {
  id?: string; site?: SiteId; name?: string; stages?: { thrust: number; burn: number; prop: number; dry: number }[];
  area?: number; cd0?: number; drogue?: number; main?: number; tilt?: number; wind?: number; ago?: number; missionId?: string | null;
  fail?: 'shredded' | 'motorBurst' | 'nochute'; colour?: string; accent?: string; notes?: string; design?: RocketDesign; hz?: number;
}
const G0 = 9.80665;
function air(site: SiteId, y: number): { rho: number; a: number } {
  if (site === 'moon') return { rho: 0, a: 300 };
  if (site === 'mars') return { rho: 0.0155 * Math.exp(-y / 11100), a: 235 };
  const h = y + SITES[site].elevation;
  return { rho: 1.19 * Math.exp(-h / (h < 11000 ? 9000 : 7600)), a: h < 11000 ? Math.sqrt(1.4 * 287 * (290 - 0.0065 * h)) : 295 };
}
const cdAt = (m: number, c: number): number => c * (m < 0.8 ? 1 : m < 1.05 ? 1 + (m - 0.8) * 3.6 : 1.9 - Math.min(0.7, (m - 1.05) * 0.35));

export function mockDesign(o: MockOpts = {}): RocketDesign {
  const d = o.design ?? makeDefaultDesign();
  if (o.design) return d;
  if (o.name) d.name = o.name;
  const n = o.stages?.length ?? 1;
  if (n > 1) d.stages = [makeStage({ body: { ...makeStage().body, diameter: 0.15, length: 1.5 } }), ...Array.from({ length: n - 1 }, () => makeStage())];
  if (o.colour) { d.nose.colour = o.colour; d.stages.forEach((s) => { s.fins!.colour = o.colour!; s.body.finish.accent = o.accent ?? o.colour!; }); }
  return d;
}

export function mockFlight(o: MockOpts = {}): FlightRecord {
  const site = o.site ?? 'coast', def = SITES[site], design = mockDesign(o);
  const launch: LaunchConfig = makeLaunch(site);
  launch.weather.windSpeed = o.wind ?? def.defaultWind; launch.tilt = o.tilt ?? 0.05; launch.azimuth = 0.9;
  const stages = o.stages ?? [{ thrust: 640, burn: 2.3, prop: 0.74, dry: 3.1 }];
  const area = o.area ?? Math.PI * 0.05 ** 2, cd0 = o.cd0 ?? 0.46;
  const g = (y: number): number => def.g0 * (def.radius / (def.radius + y)) ** 2;
  const hz = o.hz ?? 20, dt = 1 / 200;
  const tl: Telemetry = { hz, t: [], altitude: [], speed: [], verticalSpeed: [], acceleration: [], gLoad: [], mach: [], thrust: [], drag: [], mass: [], dynamicPressure: [], airDensity: [], aoa: [], stability: [], cd: [], x: [], y: [], z: [], qx: [], qy: [], qz: [], qw: [] };
  const events: FlightEvent[] = [];
  let t = 0, x = 0, y = 0, vx = 0, vy = 0, si = 0, st = 0, gap = 0, props = stages.map((s) => s.prop);
  let outcome: FlightOutcome = 'landed', phase: 'rail' | 'fly' | 'drogue' | 'main' = 'rail', done = false, apoT = 0, sep = false;
  let grav = 0, dragL = 0, ideal = 0, maxS = 0, maxM = 0, maxA = 0, maxG = 0, maxQ = 0, railV = 0, apogee = 0, qPeakT = 0, qPeakY = 0, burnT = 0, k = 0;
  const ev = (type: FlightEvent['type'], text: string, at = t, alt = y): void => { events.push({ type, t: at, altitude: alt, speed: Math.hypot(vx, vy), bodyId: 0, text }); };
  ev('ignition', 'Ignition. The motor is up to pressure.');
  const windAt = (h: number): number => (def.atmosphere ? launch.weather.windSpeed * Math.min(2, (Math.max(h, 2) / 10) ** 0.15) : 0);
  let landV = 0;
  while (!done && t < 1500) {
    const s = stages[si]!;
    const lit = st < s.burn && gap <= 0;
    const f = lit ? s.thrust * (1.12 - 0.3 * (st / s.burn) ** 2) * Math.min(1, st / 0.06 + 0.15) * (st > s.burn - 0.15 ? (s.burn - st) / 0.15 : 1) : 0;
    if (lit) { props[si]! -= (s.prop / s.burn) * dt; if (props[si]! < 0) props[si] = 0; }
    const m = stages.slice(si).reduce((a, q) => a + q.dry, 0) + props.slice(si).reduce((a, q) => a + q, 0);
    const { rho, a } = air(site, y), wx = vx - windAt(y), v = Math.hypot(vx, vy), va = Math.hypot(wx, vy);
    const mach = def.atmosphere ? va / a : 0, q = 0.5 * rho * va * va, cd = cdAt(mach, cd0);
    const chute = phase === 'drogue' ? o.drogue ?? 0.15 : phase === 'main' ? o.main ?? 2.6 : 0;
    const D = q * (cd * area + chute * 1.2);
    const dirx = v > 3 ? vx / v : Math.sin(launch.tilt), diry = v > 3 ? vy / v : Math.cos(launch.tilt);
    let ax = (f * dirx - (va > 0 ? (D * wx) / va : 0)) / m, ay = (f * diry - (va > 0 ? (D * vy) / va : 0)) / m - g(y);
    if (phase === 'rail' && ay < 0) { ax = 0; ay = 0; }
    const felt = Math.hypot(ax, ay + g(y)) / G0;
    vx += ax * dt; vy += ay * dt; x += vx * dt; y += vy * dt; t += dt;
    if (vy > 0 && phase !== 'drogue' && phase !== 'main' && (si < stages.length - 1 || st < s.burn)) { grav += g(y) * (v > 1 ? vy / v : 1) * dt; dragL += (D / m) * dt; ideal += (f / m) * dt; }
    maxS = Math.max(maxS, v); maxM = Math.max(maxM, mach); maxA = Math.max(maxA, Math.hypot(ax, ay));
    if (phase !== 'main') maxG = Math.max(maxG, felt);
    if (q > maxQ && vy > 0) { maxQ = q; qPeakT = t; qPeakY = y; }
    if (phase === 'rail' && y > launch.railLength) { phase = 'fly'; railV = v; ev('liftoff', 'Lift-off.', t - 0.2, 0.5); ev('railExit', `Off the rail at ${v.toFixed(0)} m/s. The fins have it now.`); }
    if (mach > 1 && vy > 0 && !events.some((e) => e.type === 'mach1')) ev('mach1', 'Mach 1. Drag has roughly doubled.');
    if (y > 100_000 && !events.some((e) => e.type === 'karman')) ev('karman', 'You are in space. The sky has gone black.');
    if (o.fail === 'motorBurst' && t > 0.7) { ev('motorBurst', 'The casing let go. Too much pressure for that wall.'); outcome = 'motorBurst'; done = true; }
    if (o.fail === 'shredded' && mach > 1.02) { ev('flutter', 'The fins have started to flutter.', t - 0.15); ev('breakup', 'The fins tore off and the airframe went with them.'); outcome = 'shredded'; done = true; }
    if (lit) { st += dt; if (st >= s.burn) { burnT = t; ev('burnout', si < stages.length - 1 ? 'Burnout. First stage is empty.' : 'Burnout. Coasting on speed alone now.'); if (si < stages.length - 1) { gap = 1; sep = false; } } }
    else if (gap > 0) {
      gap -= dt;
      if (gap < 0.8 && !sep) { sep = true; ev('separation', 'Stage dropped. Everything left just got lighter.'); }
      if (gap <= 0) { si++; st = 0; ev('stageIgnition', 'Second stage lit.'); }
    }
    if (vy <= 0 && phase === 'fly' && t > 1 && !apoT) {
      apoT = t; apogee = y; ev('apogee', `Top of the climb: ${Math.round(y).toLocaleString('en-GB')} m.`);
      if (o.fail !== 'nochute' && def.atmosphere) { phase = 'drogue'; ev('drogue', 'Drogue out. Falling fast but steady.', t + 0.5); }
    }
    if (phase === 'drogue' && y < 200) { phase = 'main'; ev('main', 'Main parachute open.'); }
    if (y <= 0 && t > 1) { landV = v; done = true; outcome = v < 9 ? 'landed' : v < 16 ? 'hardLanding' : 'crashed'; ev(outcome === 'crashed' ? 'impact' : 'touchdown', outcome === 'crashed' ? `Hit the ground at ${v.toFixed(0)} m/s.` : `Down at ${v.toFixed(1)} m/s.`); y = 0; }
    if (t * hz >= k || done) {
      k++;
      const th = chute ? 1.57 : Math.atan2(vx, vy || 1e-6);
      const push = (key: Exclude<keyof Telemetry, 'hz'>, val: number): void => { tl[key].push(val); };
      push('t', t); push('altitude', y); push('speed', v); push('verticalSpeed', vy); push('acceleration', Math.hypot(ax, ay)); push('gLoad', felt); push('mach', mach);
      push('thrust', f); push('drag', D); push('mass', m); push('dynamicPressure', q); push('airDensity', rho);
      push('aoa', phase === 'rail' ? 0 : chute ? 0.4 : 0.09 * Math.exp(-(t - 0.5) * 1.2) * Math.abs(Math.cos(t * 9)) + 0.004);
      push('stability', 1.6 + 0.7 * (1 - props[si]! / s.prop) + (mach > 0.9 ? 0.3 : 0)); push('cd', cd);
      const e = Math.sin(launch.azimuth), n = Math.cos(launch.azimuth);
      push('x', x * e); push('y', y); push('z', -x * n);
      push('qx', -Math.sin(th / 2) * n); push('qy', 0); push('qz', -Math.sin(th / 2) * e); push('qw', Math.cos(th / 2));
    }
  }
  if (maxQ > 0) { events.push({ type: 'maxQ', t: qPeakT, altitude: qPeakY, speed: maxS * 0.95, bodyId: 0, text: 'Peak air pressure. If anything was going to bend, it would be now.' }); }
  events.sort((a, b) => a.t - b.t);
  if (!apoT) { apoT = t; apogee = y; }
  return {
    id: o.id ?? crypto.randomUUID(), createdAt: Date.now() - (o.ago ?? 0) * 3.6e6, design, launch, events, telemetry: tl,
    missionId: o.missionId ?? null, notes: o.notes ?? '',
    summary: {
      outcome, apogee, maxSpeed: maxS, maxMach: maxM, maxAccel: maxA, maxGLoad: maxG, maxQ, burnTime: burnT || t, timeToApogee: apoT, flightTime: t,
      railExitVelocity: railV, landingSpeed: landV, drift: Math.abs(x), idealDeltaV: ideal, gravityLoss: grav, dragLoss: dragL, payloadSurvived: outcome === 'landed',
    },
  };
}

export const FLIGHTS = {
  first: () => mockFlight({ ago: 1, missionId: 'half-kilometre', notes: 'Longer nose next time.' }),
  space: () => mockFlight({ ago: 20, name: 'Long Division', site: 'desert', tilt: 0.02, area: Math.PI * 0.075 ** 2, cd0: 0.3, colour: '#1f8fff', drogue: 0.6, main: 9, stages: [{ thrust: 9500, burn: 9, prop: 38, dry: 9 }, { thrust: 3200, burn: 12, prop: 17, dry: 6 }] }),
  shred: () => mockFlight({ ago: 30, name: 'Paper Tiger', colour: '#e5295f', fail: 'shredded', stages: [{ thrust: 1500, burn: 2.6, prop: 1.7, dry: 2.6 }] }),
  moon: () => mockFlight({ ago: 50, name: 'Gravity Holiday', site: 'moon', colour: '#7a4dff', fail: 'nochute', tilt: 0.02 }),
  crash: () => mockFlight({ ago: 70, name: 'Marmalade', fail: 'nochute', wind: 9 }),
  mars: () => mockFlight({ ago: 95, name: 'Rust Bucket', site: 'mars', colour: '#17a865', drogue: 1, main: 60 }),
  burst: () => mockFlight({ ago: 120, name: 'Kettle', colour: '#ffc61a', accent: '#14213d', fail: 'motorBurst' }),
};

/** the sim snapshot at telemetry sample i */
export function mockSnap(f: FlightRecord, time: number): SimSnapshot {
  const tl = f.telemetry, i = Math.max(0, Math.min(tl.t.length - 1, Math.round(time * tl.hz))), def = SITES[f.launch.site];
  const g = def.g0 * (def.radius / (def.radius + tl.altitude[i]!)) ** 2, m = tl.mass[i]!, burnt = f.events.filter((e) => e.type === 'burnout');
  const apo = f.summary.timeToApogee, T = tl.thrust[i]!, peak = Math.max(...tl.thrust), ph = i === tl.t.length - 1 ? 'landed' : T > 0 ? 'boost' : tl.t[i]! < apo ? 'coast' : 'descent';
  const stage = f.events.filter((e) => e.type === 'separation' && e.t <= tl.t[i]!).length;
  const start = stage ? f.events.find((e) => e.type === 'stageIgnition')?.t ?? 0 : 0, end = burnt[stage]?.t ?? f.summary.burnTime;
  const chute = f.events.some((e) => e.type === 'main' && e.t <= tl.t[i]!) ? 'main' : f.events.some((e) => e.type === 'drogue' && e.t <= tl.t[i]!) ? 'drogue' : null;
  const body: BodyState = {
    id: 0, kind: 'rocket', stages: f.design.stages.map((_, k) => k).slice(stage), hasNose: true, origin: [tl.x[i]!, tl.y[i]!, tl.z[i]!], cg: [tl.x[i]!, tl.y[i]! + 0.8, tl.z[i]!],
    quat: [tl.qx[i]!, tl.qy[i]!, tl.qz[i]!, tl.qw[i]!], vel: [0, tl.verticalSpeed[i]!, 0], omega: [0, 0, 0], alive: true, landed: ph === 'landed',
    chute: chute ? { kind: chute, inflation: 1, diameter: 1.9, dir: [0, 1, 0] } : null, radius: 0.05, length: 1.8,
  };
  return {
    t: tl.t[i]!, phase: ph, bodies: [body], activeStage: stage, altitude: tl.altitude[i]!, heightAboveGround: tl.altitude[i]!, speed: tl.speed[i]!, verticalSpeed: tl.verticalSpeed[i]!,
    mach: tl.mach[i]!, gLoad: tl.gLoad[i]!, acceleration: tl.acceleration[i]!, thrust: T, drag: tl.drag[i]!, lift: 2, weight: m * g, mass: m, throttle: T / peak, gimbal: [0, 0],
    chamberPressure: T ? 3.4e6 : 0, ambientPressure: tl.airDensity[i]! * 8.3e4, dynamicPressure: tl.dynamicPressure[i]!, airDensity: tl.airDensity[i]!, soundSpeed: 340, airTemperature: 288,
    angleOfAttack: tl.aoa[i]!, cg: 0.8, cp: 0.64, stability: tl.stability[i]!, cd: tl.cd[i]!, propellantFraction: Math.max(0, Math.min(1, 1 - (tl.t[i]! - start) / Math.max(0.1, end - start))),
    downrange: Math.hypot(tl.x[i]!, tl.z[i]!), wind: [f.launch.weather.windSpeed, 0, 0], g,
    forces: { thrust: [0, T, 0], drag: [0, -tl.drag[i]!, 0], lift: [0, 0, 0], weight: [0, -m * g, 0] },
  };
}

export function mockAnalysis(f: FlightRecord): DesignAnalysis {
  const s = f.summary, st = f.design.stages.map(() => ({ stability: 1.6, stabilityBurnout: 2.3, twr: 14, deltaV: s.idealDeltaV, clusterThrust: 640, cg: 0.8, cp: 0.64, refDiameter: 0.1, length: 1.7 }));
  return {
    length: 1.8, diameter: 0.1, finenessRatio: 18, massWet: f.telemetry.mass[0]!, massDry: f.telemetry.mass.at(-1)!, masses: [], stages: st, totalDeltaV: s.idealDeltaV * 1.02, cnAlpha: 12,
    drag: { friction: 0.2, nose: 0.02, base: 0.12, fins: 0.08, other: 0.02, total: 0.44 }, cdCurve: { mach: [], cd: [] }, railExitVelocity: s.railExitVelocity * 1.02,
    predicted: { apogee: s.apogee * 1.06, maxSpeed: s.maxSpeed * 1.03, maxMach: s.maxMach * 1.03, maxAccel: s.maxAccel, maxQ: s.maxQ, timeToApogee: s.timeToApogee, flightTime: s.flightTime * 0.95, landingSpeed: 6.4, drift: 140, outcome: 'landed' }, warnings: [],
  } as unknown as DesignAnalysis;
}
