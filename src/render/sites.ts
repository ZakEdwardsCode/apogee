/** Look-dev numbers for each site: air, ground imagery, clouds, exposure. */
import type { SiteId } from '@/core/types';
import { SITES } from '@/core/sites';

export type V3 = [number, number, number];
export interface AirLook {
  /** scattering per km at the body's reference level, scale heights in km */
  betaR: V3; HR: number; betaMs: V3; betaMe: V3; HM: number; g: V3; ozone: V3; top: number;
}
export interface CloudLook {
  base: number; top: number; cover: number; density: number;
  /** 0 = separate cumulus heaps, 1 = unbroken sea of cloud */
  sheet: number; cirrus: number; cirrusAlt: number; tile: number;
}
export interface SiteLook {
  radius: number; elevation: number; air: AirLook | null; clouds: CloudLook | null;
  /** average ground colour, used for bounce light */
  ground: V3;
  map: { gain: V3; saturation: number; deep: V3 };
  /** tilt of the sun's path away from overhead, radians */
  sunTilt: number;
  ambient: V3; ev: number; night: V3;
  /** the sky is shown a little brighter and richer than nature, as a film stock would */
  skyGain: number; skySat: number;
  ocean: boolean; seaLevel: number;
  /** final grade */
  saturation: number; warmth: number;
  /** how far the iris opens at sunset and at night, EV */
  duskEv: number; nightEv: number;
}

const earthAir = (haze: number): AirLook => ({
  betaR: [5.802e-3, 13.558e-3, 33.1e-3], HR: 8,
  betaMs: [3.996e-3 * haze, 3.996e-3 * haze, 3.996e-3 * haze], betaMe: [4.44e-3 * haze, 4.44e-3 * haze, 4.44e-3 * haze],
  HM: 1.2, g: [0.8, 0.8, 0.8], ozone: [0.65e-3, 1.881e-3, 0.085e-3], top: 100,
});

export const LOOKS: Record<SiteId, SiteLook> = {
  coast: {
    radius: SITES.coast.radius, elevation: 0, air: earthAir(0.9), ground: [0.3, 0.42, 0.4],
    clouds: { base: 1250, top: 2450, cover: 0.62, density: 0.045, sheet: 0, cirrus: 0.45, cirrusAlt: 9500, tile: 13000 },
    map: { gain: [1.35, 1.45, 1.4], saturation: 1.08, deep: [0.004, 0.03, 0.075] },
    sunTilt: 0.38, ambient: [0.55, 0.95, 1.6], ev: 0, night: [0.003, 0.0065, 0.016], skyGain: 1.65, skySat: 1.16, ocean: true, seaLevel: 0,
    saturation: 1.12, warmth: 0.0, duskEv: 1.4, nightEv: 0.75,
  },
  desert: {
    radius: SITES.desert.radius, elevation: 1250, air: earthAir(1.3), ground: [0.5, 0.29, 0.17],
    clouds: { base: 2100, top: 3200, cover: 0.36, density: 0.045, sheet: 0, cirrus: 0.42, cirrusAlt: 9000, tile: 14500 },
    map: { gain: [1.34, 1.22, 0.86], saturation: 1.12, deep: [0.01, 0.04, 0.07] },
    sunTilt: 0.35, ambient: [0.6, 0.8, 1.15], ev: 0.4, night: [0.003, 0.006, 0.014], skyGain: 1.6, skySat: 1.14, ocean: false, seaLevel: 0,
    saturation: 1.12, warmth: 0.05, duskEv: 1.4, nightEv: 0.75,
  },
  alpine: {
    radius: SITES.alpine.radius, elevation: 2900, air: earthAir(0.75), ground: [0.2, 0.25, 0.14],
    clouds: { base: 60, top: 640, cover: 0.76, density: 0.04, sheet: 1, cirrus: 0.28, cirrusAlt: 7000, tile: 6400 },
    map: { gain: [2.0, 2.0, 1.75], saturation: 1.0, deep: [0.008, 0.04, 0.08] },
    sunTilt: 0.62, ambient: [0.45, 0.8, 1.5], ev: 0, night: [0.003, 0.0065, 0.016], skyGain: 1.7, skySat: 1.14, ocean: false, seaLevel: 0,
    saturation: 1.1, warmth: 0.01, duskEv: 1.4, nightEv: 0.75,
  },
  moon: {
    radius: SITES.moon.radius, elevation: 0, air: null, clouds: null, ground: [0.13, 0.125, 0.12],
    map: { gain: [6.2, 5.95, 5.6], saturation: 1, deep: [0, 0, 0] },
    sunTilt: 0.42, ambient: [0.05, 0.055, 0.065], ev: 1.0, night: [0, 0, 0], skyGain: 1, skySat: 1, ocean: false, seaLevel: 0,
    saturation: 1.0, warmth: 0.02, duskEv: 1.4, nightEv: 0.75,
  },
  mars: {
    radius: SITES.mars.radius, elevation: 0, ground: [0.42, 0.19, 0.09],
    air: {
      betaR: [0.0199e-3, 0.01357e-3, 0.00575e-3], HR: 11, betaMs: [44e-3, 28e-3, 19e-3], betaMe: [46e-3, 42e-3, 38e-3],
      HM: 11, g: [0.62, 0.66, 0.90], ozone: [0, 0, 0], top: 90,
    },
    clouds: null, map: { gain: [2.6, 1.75, 1.15], saturation: 1.15, deep: [0, 0, 0] },
    sunTilt: 0.42, ambient: [1.05, 0.62, 0.34], ev: 0.55, night: [0.004, 0.004, 0.006], skyGain: 1.35, skySat: 1.12, ocean: false, seaLevel: 0,
    saturation: 1.06, warmth: 0.0, duskEv: 0.6, nightEv: 0.75,
  },
};
/** sunlight arriving at the top of the air, in three.js light units */
export const SUN_E = 5.0;
export const SUN_TINT: V3 = [1.0, 0.985, 0.965];
export const MAP_NEAR = 200e3;
export const mapFar = (s: SiteId): number => (s === 'moon' ? 1200e3 : 1800e3);
