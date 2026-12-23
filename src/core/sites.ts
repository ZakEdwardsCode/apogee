import type { SiteId } from './types';

export interface SiteDef {
  id: SiteId;
  name: string;
  tagline: string;
  /** what this place teaches */
  lesson: string;
  body: 'earth' | 'moon' | 'mars';
  elevation: number;            // m above the body's reference level
  g0: number;                   // at reference level
  radius: number;               // of the body, m
  mu: number;                   // gravitational parameter
  atmosphere: null | {
    p0: number; T0: number;     // at reference level (Earth: ISA; ground temperature offset added by site)
    tempOffset: number;
    R: number; gamma: number;   // specific gas constant, heat capacity ratio
    model: 'isa' | 'mars';
  };
  windRange: [number, number];
  defaultWind: number;
  sun: { defaultHour: number };
}

export const SITES: Record<SiteId, SiteDef> = {
  coast: {
    id: 'coast', name: 'Pelican Key', tagline: 'Turquoise water, sea-level air',
    lesson: 'The thickest air on the map. Drag is boss here, so shape matters most.',
    body: 'earth', elevation: 4, g0: 9.80665, radius: 6.371e6, mu: 3.986004e14,
    atmosphere: { p0: 101325, T0: 288.15, tempOffset: 10, R: 287.053, gamma: 1.4, model: 'isa' },
    windRange: [0, 14], defaultWind: 4, sun: { defaultHour: 9.5 },
  },
  desert: {
    id: 'desert', name: 'Copper Flats', tagline: 'A salt pan ringed by red mesas',
    lesson: 'Hot, high ground means thinner air. Same rocket, higher flight.',
    body: 'earth', elevation: 1250, g0: 9.80665, radius: 6.371e6, mu: 3.986004e14,
    atmosphere: { p0: 101325, T0: 288.15, tempOffset: 18, R: 287.053, gamma: 1.4, model: 'isa' },
    windRange: [0, 16], defaultWind: 3, sun: { defaultHour: 17.2 },
  },
  alpine: {
    id: 'alpine', name: 'Edelhorn', tagline: 'A flower meadow among glaciers',
    lesson: 'Gusty and thin. Stability and wind are the puzzle.',
    body: 'earth', elevation: 2900, g0: 9.80665, radius: 6.371e6, mu: 3.986004e14,
    atmosphere: { p0: 101325, T0: 288.15, tempOffset: 4, R: 287.053, gamma: 1.4, model: 'isa' },
    windRange: [0, 20], defaultWind: 6, sun: { defaultHour: 10.5 },
  },
  moon: {
    id: 'moon', name: 'Tranquil Base', tagline: 'One-sixth gravity, no air at all',
    lesson: 'No drag, no wind, and fins and parachutes do nothing. Pure Newton.',
    body: 'moon', elevation: 0, g0: 1.62, radius: 1.7374e6, mu: 4.9048695e12,
    atmosphere: null,
    windRange: [0, 0], defaultWind: 0, sun: { defaultHour: 8 },
  },
  mars: {
    id: 'mars', name: 'Ares Vallis', tagline: 'Butterscotch sky, whisper-thin air',
    lesson: 'Air at 1% of Earth’s. Parachutes need to be enormous.',
    body: 'mars', elevation: 0, g0: 3.721, radius: 3.3895e6, mu: 4.282837e13,
    atmosphere: { p0: 636, T0: 214, tempOffset: 0, R: 188.92, gamma: 1.29, model: 'mars' },
    windRange: [0, 25], defaultWind: 6, sun: { defaultHour: 15.5 },
  },
};
export const SITE_LIST = Object.values(SITES);
