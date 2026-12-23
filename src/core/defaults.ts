import type { MaterialId, PropellantId, RocketDesign, StageDesign } from './types';

export const uid = (): string => crypto.randomUUID();

export interface MaterialDef { name: string; density: number; yield: number; shear: number; E: number; roughness: number /* surface height, m */; blurb: string }
export const MATERIALS: Record<MaterialId, MaterialDef> = {
  cardboard: { name: 'Cardboard', density: 680, yield: 12e6, shear: 0.6e9, E: 2.2e9, roughness: 20e-6, blurb: 'Cheap and light. Gives up early.' },
  plywood: { name: 'Birch ply', density: 680, yield: 40e6, shear: 0.7e9, E: 9e9, roughness: 30e-6, blurb: 'Classic fin stock.' },
  plastic: { name: '3D print', density: 1240, yield: 45e6, shear: 1.2e9, E: 3.2e9, roughness: 60e-6, blurb: 'Any shape you like, a bit rough.' },
  fibreglass: { name: 'Fibreglass', density: 1850, yield: 240e6, shear: 5e9, E: 22e9, roughness: 8e-6, blurb: 'Tough and smooth. The all-rounder.' },
  carbon: { name: 'Carbon fibre', density: 1580, yield: 600e6, shear: 12e9, E: 70e9, roughness: 5e-6, blurb: 'Stiff, light, expensive.' },
  aluminium: { name: 'Aluminium', density: 2700, yield: 270e6, shear: 26e9, E: 69e9, roughness: 3e-6, blurb: 'Strong and takes the heat.' },
  titanium: { name: 'Titanium', density: 4430, yield: 880e6, shear: 44e9, E: 114e9, roughness: 3e-6, blurb: 'Very strong, fairly heavy.' },
  steel: { name: 'Steel', density: 7850, yield: 460e6, shear: 79e9, E: 200e9, roughness: 5e-6, blurb: 'Nearly unbreakable. Nearly unliftable.' },
};

/** burn rate r = a * P^n with P in MPa, r in m/s */
export interface PropellantDef { name: string; density: number; a: number; n: number; cstar: number /* m/s */; gamma: number; efficiency: number; flame: string; smoke: number /* 0..1 */; blurb: string }
export const PROPELLANTS: Record<PropellantId, PropellantDef> = {
  blackpowder: { name: 'Black powder', density: 1700, a: 0.0092, n: 0.32, cstar: 900, gamma: 1.24, efficiency: 0.9, flame: '#ffb347', smoke: 0.9, blurb: 'Old school. Weak but simple.' },
  sugar: { name: 'Rocket candy', density: 1800, a: 0.0056, n: 0.32, cstar: 912, gamma: 1.13, efficiency: 0.93, flame: '#ffd9a0', smoke: 1, blurb: 'Sugar and oxidiser. Smoky and forgiving.' },
  apcp: { name: 'White Lightning', density: 1720, a: 0.0040, n: 0.35, cstar: 1500, gamma: 1.2, efficiency: 0.95, flame: '#fff0c8', smoke: 0.8, blurb: 'Composite. Serious punch.' },
  apcpHot: { name: 'Blue Thunder', density: 1680, a: 0.0062, n: 0.38, cstar: 1560, gamma: 1.21, efficiency: 0.96, flame: '#9cc8ff', smoke: 0.15, blurb: 'Burns fast, almost no smoke. Watch the pressure.' },
  hybrid: { name: 'Hybrid', density: 1150, a: 0.0030, n: 0.2, cstar: 1580, gamma: 1.24, efficiency: 0.92, flame: '#ffcf70', smoke: 0.3, blurb: 'Long, gentle and efficient.' },
};

export function makeStage(over: Partial<StageDesign> = {}): StageDesign {
  return {
    id: uid(),
    body: {
      diameter: 0.1, length: 1.1, wall: 0.002, material: 'fibreglass',
      finish: { base: '#ffffff', accent: '#ff5a1f', pattern: 'bands', gloss: 0.8, decal: 'APOGEE' },
    },
    fins: {
      planform: 'trapezoid', section: 'airfoil', count: 4, rootChord: 0.2, tipChord: 0.09, span: 0.11,
      sweep: 0.1, thickness: 0.004, cant: 0, offset: 0.01, material: 'fibreglass', colour: '#ff5a1f',
    },
    motor: {
      propellant: 'apcp', grain: 'bates', grainCount: 4, diameter: 0.046, coreDiameter: 0.017, grainLength: 0.075,
      throat: 0.0125, expansion: 6, casing: 'aluminium', casingWall: 0.003,
    },
    cluster: 1, boatTail: null, adapterLength: 0.08, ignitionDelay: 0.8,
    ...over,
  };
}

export function makeDefaultDesign(): RocketDesign {
  const now = Date.now();
  return {
    schema: 1, id: uid(), name: 'Marmalade',
    nose: { shape: 'ogive', length: 0.42, param: 0.5, material: 'fibreglass', wall: 0.002, ballast: 0.05, colour: '#ff5a1f' },
    stages: [makeStage({
      fins: {
        planform: 'trapezoid', section: 'airfoil', count: 4, rootChord: 0.17, tipChord: 0.08, span: 0.09,
        sweep: 0.09, thickness: 0.004, cant: 0, offset: 0.01, material: 'fibreglass', colour: '#ff5a1f',
      },
      motor: {
        propellant: 'apcp', grain: 'bates', grainCount: 3, diameter: 0.046, coreDiameter: 0.016, grainLength: 0.05,
        throat: 0.0094, expansion: 6, casing: 'aluminium', casingWall: 0.003,
      },
    })],
    payload: { type: 'altimeter', mass: 0.15, length: 0.12 },
    recovery: {
      drogue: { diameter: 0.45, shape: 'cruciform', colourA: '#ffd21f', colourB: '#ff5a1f' }, drogueDelay: 0.5,
      main: { diameter: 1.6, shape: 'hemispherical', colourA: '#ff5a1f', colourB: '#ffffff' }, mainAltitude: 150,
    },
    control: { type: 'none', kp: 1.2, ki: 0.1, kd: 0.4, maxAngle: 0.1 },
    createdAt: now, updatedAt: now,
  };
}
