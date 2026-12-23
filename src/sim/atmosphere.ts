/** Air, gravity and wind. Heights `y` are world heights, i.e. above the site datum. */
import { SITES, type SiteDef } from '../core/sites';
import type { LaunchConfig, SiteId, Vec3, Weather } from '../core/types';
import { clamp, fin, lerp, Rng } from './vec';

export interface Air { density: number; pressure: number; temperature: number; sound: number; viscosity: number }
export const makeAir = (): Air => ({ density: 0, pressure: 0, temperature: 0, sound: 0, viscosity: 0 });

const RE_GEO = 6356766;           // m, used by the standard atmosphere for geopotential height
const G = 9.80665, RA = 287.053;
// International Standard Atmosphere: geopotential base height, temperature, lapse rate
const HB = [0, 11000, 20000, 32000, 47000, 51000, 71000, 84852];
const LB = [-0.0065, 0, 0.001, 0.0028, 0, -0.0028, -0.002];
const TB: number[] = [288.15], PB: number[] = [101325];
for (let i = 0; i < 7; i++) {
  const T = TB[i] + LB[i] * (HB[i + 1] - HB[i]);
  TB.push(T);
  PB.push(LB[i] === 0 ? PB[i] * Math.exp((-G * (HB[i + 1] - HB[i])) / (RA * TB[i])) : PB[i] * Math.pow(TB[i] / T, G / (RA * LB[i])));
}
// Thermosphere, US Standard Atmosphere 1976 (geometric km): interpolated in log space, exponential beyond the end
const ZT = [86, 91, 100, 110, 120, 150, 200, 300, 500];
const TT = [186.87, 186.87, 195.08, 240, 360, 634.39, 854.56, 976.01, 999.24];
const LP = [0.37338, 0.15381, 0.032011, 0.0071042, 0.0025382, 4.5422e-4, 8.4736e-5, 8.7704e-6, 3.0236e-7].map(Math.log);
const LR = [6.958e-6, 2.86e-6, 5.604e-7, 9.708e-8, 2.222e-8, 2.076e-9, 2.541e-10, 1.916e-11, 5.215e-13].map(Math.log);

/** Sutherland's law; the constants differ between air and carbon dioxide */
export const sutherland = (T: number, mars = false): number =>
  mars ? (1.572e-6 * Math.pow(T, 1.5)) / (T + 240) : (1.458e-6 * Math.pow(T, 1.5)) / (T + 110.4);

export function airInto(s: SiteDef, y: number, tempOffset: number, o: Air): Air {
  const a = s.atmosphere;
  if (!a) { o.density = o.pressure = o.viscosity = 0; o.temperature = 250; o.sound = 300; return o; }
  const z = Math.max(-2000, fin(y) + s.elevation);
  if (a.model === 'mars') {
    // NASA Glenn two-layer model, anchored at this site's surface pressure and temperature
    const T = Math.max(130, (z < 7000 ? a.T0 - 0.000998 * z : a.T0 + 8.55 - 0.00222 * z) + a.tempOffset + tempOffset);
    o.pressure = a.p0 * Math.exp(-0.00009 * z);
    o.temperature = T;
    o.density = o.pressure / (a.R * T);
    o.sound = Math.sqrt(a.gamma * a.R * T);
    o.viscosity = sutherland(T, true);
    return o;
  }
  // warm-day offset is a low-level effect: fade it out through the stratosphere
  const dT = (a.tempOffset + tempOffset) * clamp(1 - (z - 11000) / 20000, 0, 1);
  if (z < 86000) {
    const h = (RE_GEO * z) / (RE_GEO + z);
    let i = 0;
    while (i < 6 && h >= HB[i + 1]) i++;
    const Ti = TB[i] + LB[i] * (h - HB[i]);
    o.pressure = LB[i] === 0 ? PB[i] * Math.exp((-G * (h - HB[i])) / (RA * TB[i])) : PB[i] * Math.pow(TB[i] / Ti, G / (RA * LB[i]));
    o.temperature = Math.max(150, Ti + dT);
    o.density = o.pressure / (a.R * o.temperature);
  } else {
    const k = z / 1000;
    let i = 0;
    while (i < ZT.length - 2 && k >= ZT[i + 1]) i++;
    const f = (k - ZT[i]) / (ZT[i + 1] - ZT[i]);
    o.temperature = lerp(TT[i], TT[i + 1], Math.min(1, f));
    o.pressure = Math.exp(lerp(LP[i], LP[i + 1], f));
    o.density = Math.exp(lerp(LR[i], LR[i + 1], f));
  }
  o.sound = Math.sqrt(a.gamma * a.R * o.temperature);
  o.viscosity = sutherland(o.temperature);
  return o;
}

export function airAt(site: SiteId, y: number, tempOffset = 0): Air { return airInto(SITES[site], y, tempOffset, makeAir()); }

/** inverse-square gravity */
export function gravityOf(s: SiteDef, y: number): number {
  const k = s.radius / (s.radius + s.elevation + Math.max(-2000, fin(y)));
  return s.g0 * k * k;
}
export function gravityAt(site: SiteId, y: number): number { return gravityOf(SITES[site], y); }

/** speed needed to never come back, from height y */
export function escapeSpeed(site: SiteId, y: number): number {
  const s = SITES[site];
  return Math.sqrt(2 * gravityOf(s, y) * (s.radius + s.elevation + y));
}

/** Mean wind speed against height above the pad: power law near the ground, jet stream near 11 km, calm above. */
export function meanWindSpeed(s: SiteDef, w: Weather, height: number): number {
  const W = Math.max(0, fin(w.windSpeed));
  if (!s.atmosphere || W === 0) return 0;
  const h = Math.max(0.5, height);
  const low = W * Math.pow(Math.min(h, 1000) / 10, 0.143);
  if (s.atmosphere.model === 'mars') return low * (h > 1000 ? 1 + 0.6 * clamp((h - 1000) / 30000, 0, 1) : 1);
  if (h <= 1000) return low;
  const asl = h + s.elevation;
  const jet = Math.min(6 * W, 55) * Math.exp(-(((asl - 11000) / 4200) ** 2)) * clamp((h - 1000) / 2000, 0, 1);
  const thin = asl > 16000 ? Math.max(0.15, Math.exp(-(asl - 16000) / 25000)) : 1;
  return low * thin + jet;
}

/** Wind along a flight path: mean profile plus Dryden-shaped filtered noise. Deterministic for a given seed. */
export class Wind {
  readonly v: Vec3 = [0, 0, 0];
  private n: [number, number, number] = [0, 0, 0];
  private rng: Rng;
  private site: SiteDef;
  constructor(private L: LaunchConfig, salt = 0) {
    this.rng = new Rng(L.seed * 7919 + salt * 104729 + 17);
    this.site = SITES[L.site];
    for (let i = 0; i < 3; i++) this.n[i] = this.rng.gauss();
  }
  /** direction the wind blows towards at this height; it veers with height, as real wind does */
  mean(height: number, o: Vec3): void {
    const U = meanWindSpeed(this.site, this.L.weather, height);
    const az = fin(this.L.weather.windFrom) + 0.45 * (1 - Math.exp(-Math.max(0, height) / 1500));
    o[0] = -Math.sin(az) * U; o[1] = 0; o[2] = Math.cos(az) * U;
  }
  /** advances the gusts by dt for a vehicle moving at `airspeed`, then fills v */
  update(height: number, airspeed: number, dt: number): void {
    this.mean(height, this.v);
    const gust = clamp(fin(this.L.weather.gust), 0, 1);
    const U = Math.hypot(this.v[0], this.v[2]);
    if (gust === 0 || U === 0) return;
    const h = clamp(height, 3, 300) * 3.281;            // MIL-F-8785C low-altitude scales, in feet
    const Lw = h / 3.281, Lu = h / Math.pow(0.177 + 0.000823 * h, 1.2) / 3.281;
    const high = Math.exp(-Math.max(0, height - 2000) / 6000);
    const sigma = Math.min(0.45 * gust * Math.min(U, 25), 9) * high;
    const V = Math.max(airspeed, U, 1);
    for (let i = 0; i < 3; i++) {
      const k = Math.exp((-V * dt) / (i === 1 ? Lw : Lu));
      this.n[i] = this.n[i] * k + Math.sqrt(1 - k * k) * this.rng.gauss();
    }
    this.v[0] += this.n[0] * sigma; this.v[1] += this.n[1] * sigma * 0.5; this.v[2] += this.n[2] * sigma;
  }
}
