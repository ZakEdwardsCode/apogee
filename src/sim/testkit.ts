/** Launch set-ups for tests and benches (core/store pulls in browser state, so it is not used here). */
import { makeDefaultDesign, makeStage, MATERIALS } from '../core/defaults';
import { SITES } from '../core/sites';
import type { ChuteDesign, LaunchConfig, RocketDesign, SiteId } from '../core/types';
import { clamp, type Rng } from './vec';
export function makeLaunch(site: SiteId, over: Partial<LaunchConfig> = {}): LaunchConfig {
  const s = SITES[site];
  return { site, weather: { windSpeed: s.defaultWind, windFrom: 4.4, gust: 0.25, temperature: 0 }, railLength: 4, tilt: 0.03, azimuth: 0, position: [0, 0, 0], timeOfDay: s.sun.defaultHour, seed: 1, ...over };
}
export const calm = { windSpeed: 0, windFrom: 0, gust: 0, temperature: 0 };

/** the shared default, but with the replacement numbers recommended to src/core */
export function tunedDefault(): RocketDesign {
  const d = makeDefaultDesign(), s = d.stages[0];
  d.nose.ballast = 0.05;
  Object.assign(s.motor, { grainCount: 3, grainLength: 0.05, throat: 0.0094, coreDiameter: 0.016 });
  Object.assign(s.fins!, { rootChord: 0.17, tipChord: 0.08, span: 0.09, sweep: 0.09 });
  d.recovery.main!.diameter = 1.6; d.recovery.mainAltitude = 150;
  return d;
}

/** any rocket the workshop's sliders can produce, sensible or not */
export function randomDesign(R: Rng): RocketDesign {
  const u = (a: number, b: number): number => a + (b - a) * R.next(), lg = (a: number, b: number): number => a * Math.pow(b / a, R.next());
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(R.next() * a.length)];
  const mats = Object.keys(MATERIALS) as (keyof typeof MATERIALS)[], d = makeDefaultDesign(), n = 1 + Math.floor(R.next() * 3), D0 = lg(0.018, 0.8);
  const wild = R.next() < 0.3;                                                   // some have parts that do not fit each other at all
  d.stages = Array.from({ length: n }, () => {
    const D = wild ? lg(0.018, 0.8) : D0 * u(0.6, 1), L = wild ? lg(0.1, 8) : clamp(D * u(5, 25), 0.1, 8), md = wild ? lg(0.01, 0.6) : D * u(0.3, 0.9), gc = 1 + Math.floor(R.next() * 8);
    return makeStage({
      body: { diameter: D, length: L, wall: wild ? u(0.0005, Math.max(0.008, D * 0.06)) : D * u(0.01, 0.04), material: pick(mats), finish: { base: '#fff', accent: '#000', pattern: 'solid', gloss: R.next(), decal: '' } },
      fins: R.next() < 0.1 ? null : {
        planform: pick(['trapezoid', 'delta', 'swept', 'elliptical', 'grid'] as const), section: pick(['square', 'rounded', 'airfoil', 'diamond'] as const), count: 3 + Math.floor(R.next() * 6),
        rootChord: D * u(0.2, wild ? 8 : 3), tipChord: D * u(0.05, wild ? 6 : 1.5), span: D * u(0.15, wild ? 4 : 1.8), sweep: D * u(-1, wild ? 6 : 2), thickness: u(0.0008, Math.max(0.012, D * 0.12)), cant: u(-0.087, 0.087), offset: u(0, L * 0.8), material: pick(mats), colour: '#fff',
      },
      motor: {
        propellant: pick(['blackpowder', 'sugar', 'apcp', 'apcpHot', 'hybrid'] as const), grain: pick(['bates', 'star', 'endburner', 'moonburner'] as const), grainCount: gc, diameter: md, coreDiameter: md * u(0.02, 0.95),
        grainLength: wild ? lg(0.01, 2) : (L * u(0.2, 0.8)) / gc, throat: wild ? lg(0.002, 0.3) : md * u(0.1, 0.5), expansion: lg(1.2, 60), casing: pick(mats), casingWall: u(0.0005, Math.max(0.012, md * 0.12)),
      },
      cluster: pick([1, 1, 1, 2, 3, 4, 5, 7]), boatTail: R.next() < 0.3 ? { length: D * u(0.2, 3), aftDiameter: D * u(0.35, 1) } : null, adapterLength: u(0, 0.6), ignitionDelay: u(0, 10),
    });
  });
  const Dt = d.stages[n - 1].body.diameter;
  d.nose = { shape: pick(['conical', 'ogive', 'elliptical', 'parabolic', 'haack', 'power'] as const), length: Dt * u(0.8, 8), param: R.next(), material: pick(mats), wall: u(0.0005, 0.008), ballast: R.next() < 0.5 ? 0 : u(0, Math.max(0.5, Dt * 8)), colour: '#fff' };
  d.payload = { type: pick(['none', 'altimeter', 'camera', 'egg', 'weather', 'cubesat'] as const), mass: lg(0.01, 50), length: u(0.03, 0.5) };
  const chute = (a: number, b: number): ChuteDesign => ({ diameter: lg(a, b), shape: pick(['hemispherical', 'cruciform', 'toroidal'] as const), colourA: '#fff', colourB: '#000' });
  d.recovery = { drogue: R.next() < 0.3 ? null : chute(0.1, 4), drogueDelay: u(0, 10), main: R.next() < 0.2 ? null : chute(0.2, 12), mainAltitude: lg(50, 3000) };
  d.control = { type: R.next() < 0.3 ? 'tvc' : 'none', kp: u(0, 5), ki: u(0, 2), kd: u(0, 3), maxAngle: u(0.0175, 0.262) };
  return d;
}
export function randomLaunch(R: Rng): LaunchConfig {
  const u = (a: number, b: number): number => a + (b - a) * R.next(), site = (Object.keys(SITES) as SiteId[])[Math.floor(R.next() * 5)];
  return makeLaunch(site, { weather: { windSpeed: u(0, SITES[site].windRange[1]), windFrom: u(0, 6.28), gust: R.next(), temperature: u(-25, 25) }, railLength: u(1, 12), tilt: u(0, 0.35), azimuth: u(0, 6.28), position: [u(-500, 500), u(-5, 80), u(-500, 500)], seed: Math.floor(u(1, 1e6)) });
}
/** path of the first number in an object that is not finite, or '' */
export function badNumber(o: unknown, path = ''): string {
  if (typeof o === 'number') return Number.isFinite(o) ? '' : `${path}=${o}`;
  if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { const b = badNumber(v, `${path}.${k}`); if (b) return b; }
  return '';
}
