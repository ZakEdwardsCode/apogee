/** Ready-made rockets. Each one is tuned against the real engine: see starters.test.ts for what they must do. */
import type { FinDesign, Finish, MotorDesign, NoseDesign, RocketDesign, SiteId, StageDesign } from '../core/types';

const fins = (f: Partial<FinDesign> & Pick<FinDesign, 'rootChord' | 'tipChord' | 'span' | 'sweep' | 'thickness' | 'colour'>): FinDesign =>
  ({ planform: 'trapezoid', section: 'airfoil', count: 3, cant: 0, offset: 0.005, material: 'fibreglass', ...f });
const motor = (m: Partial<MotorDesign> & Pick<MotorDesign, 'grainCount' | 'diameter' | 'coreDiameter' | 'grainLength' | 'throat'>): MotorDesign =>
  ({ propellant: 'apcp', grain: 'bates', expansion: 6, casing: 'aluminium', casingWall: 0.002, ...m });
const finish = (base: string, accent: string, pattern: Finish['pattern'], decal: string, gloss = 0.85): Finish => ({ base, accent, pattern, gloss, decal });
const stage = (id: string, body: StageDesign['body'], f: FinDesign | null, m: MotorDesign, over: Partial<StageDesign> = {}): StageDesign =>
  ({ id, body, fins: f, motor: m, cluster: 1, boatTail: null, adapterLength: 0.06, ignitionDelay: 0.5, ...over });
const nose = (n: Partial<NoseDesign> & Pick<NoseDesign, 'length' | 'colour'>): NoseDesign => ({ shape: 'ogive', param: 0.5, material: 'plastic', wall: 0.002, ballast: 0, ...n });
const NO_CONTROL: RocketDesign['control'] = { type: 'none', kp: 1.2, ki: 0.1, kd: 0.4, maxAngle: 0.1 };
const base = { schema: 1 as const, control: NO_CONTROL, createdAt: 0, updatedAt: 0 };

const pip: RocketDesign = {
  ...base, id: 'starter-pip', name: 'Pip',
  nose: nose({ shape: 'elliptical', length: 0.07, colour: '#ff3d6e', wall: 0.0012 }),
  stages: [stage('pip-1', { diameter: 0.034, length: 0.34, wall: 0.0008, material: 'cardboard', finish: finish('#ffe14a', '#ff3d6e', 'bands', 'PIP') },
    fins({ rootChord: 0.05, tipChord: 0.028, span: 0.034, sweep: 0.026, thickness: 0.002, material: 'plywood', section: 'rounded', colour: '#22b8cf' }),
    motor({ propellant: 'blackpowder', grainCount: 1, diameter: 0.0155, coreDiameter: 0.006, grainLength: 0.034, throat: 0.0046, expansion: 3, casing: 'cardboard', casingWall: 0.0025 }))],
  payload: { type: 'none', mass: 0, length: 0 },
  recovery: { drogue: null, drogueDelay: 0.6, main: { diameter: 0.38, shape: 'hemispherical', colourA: '#ff3d6e', colourB: '#ffe14a' }, mainAltitude: 1000 },
};

const tangerine: RocketDesign = {
  ...base, id: 'starter-tangerine', name: 'Tangerine Dream',
  nose: nose({ length: 0.27, colour: '#ff7a1a' }),
  stages: [stage('tan-1', { diameter: 0.066, length: 0.82, wall: 0.0014, material: 'cardboard', finish: finish('#ffffff', '#ff7a1a', 'spiral', 'TANGERINE') },
    fins({ rootChord: 0.12, tipChord: 0.055, span: 0.064, sweep: 0.065, thickness: 0.0032, material: 'plywood', count: 3, colour: '#ff7a1a' }),
    motor({ grainCount: 2, diameter: 0.031, coreDiameter: 0.011, grainLength: 0.052, throat: 0.0078 }))],
  payload: { type: 'altimeter', mass: 0.05, length: 0.06 },
  recovery: { drogue: { diameter: 0.3, shape: 'cruciform', colourA: '#ffffff', colourB: '#ff7a1a' }, drogueDelay: 0.4, main: { diameter: 0.8, shape: 'hemispherical', colourA: '#ff7a1a', colourB: '#ffffff' }, mainAltitude: 250 },
};

const eggs: RocketDesign = {
  ...base, id: 'starter-eggs', name: 'Eggs Benedict',
  nose: nose({ shape: 'elliptical', length: 0.17, colour: '#ffd21f' }),
  stages: [stage('egg-1', { diameter: 0.08, length: 0.72, wall: 0.0015, material: 'cardboard', finish: finish('#fff6da', '#ffb300', 'checker', 'FRAGILE') },
    fins({ planform: 'elliptical', rootChord: 0.16, tipChord: 0, span: 0.09, sweep: 0.08, thickness: 0.0048, material: 'plywood', count: 4, colour: '#37b24d' }),
    motor({ propellant: 'sugar', grainCount: 3, diameter: 0.036, coreDiameter: 0.014, grainLength: 0.056, throat: 0.0088, expansion: 5 }))],
  payload: { type: 'egg', mass: 0.06, length: 0.08 },
  recovery: { drogue: { diameter: 0.4, shape: 'cruciform', colourA: '#ffffff', colourB: '#ffd21f' }, drogueDelay: 0.3, main: { diameter: 1.05, shape: 'hemispherical', colourA: '#ffd21f', colourB: '#ffffff' }, mainAltitude: 150 },
};

const needle: RocketDesign = {
  ...base, id: 'starter-needle', name: 'Needle in the Hay',
  nose: nose({ shape: 'haack', param: 0, length: 0.3, material: 'fibreglass', wall: 0.0018, colour: '#7048e8' }),
  stages: [stage('ndl-1', { diameter: 0.058, length: 1.15, wall: 0.0014, material: 'carbon', finish: finish('#1b1f3b', '#b197fc', 'stripes', 'NEEDLE', 1) },
    fins({ rootChord: 0.15, tipChord: 0.05, span: 0.055, sweep: 0.085, thickness: 0.0032, material: 'carbon', colour: '#b197fc' }),
    motor({ grain: 'moonburner', grainCount: 6, diameter: 0.048, coreDiameter: 0.018, grainLength: 0.085, throat: 0.0125, expansion: 8, casingWall: 0.0025 }))],
  payload: { type: 'camera', mass: 0.12, length: 0.1 },
  recovery: { drogue: { diameter: 0.35, shape: 'cruciform', colourA: '#b197fc', colourB: '#1b1f3b' }, drogueDelay: 0.5, main: { diameter: 1.25, shape: 'toroidal', colourA: '#7048e8', colourB: '#ffffff' }, mainAltitude: 250 },
};

const potato: RocketDesign = {
  ...base, id: 'starter-potato', name: 'Hot Potato',
  nose: nose({ shape: 'haack', param: 0, length: 0.42, material: 'aluminium', wall: 0.0018, colour: '#e03131' }),
  stages: [stage('pot-1', { diameter: 0.08, length: 1.35, wall: 0.002, material: 'fibreglass', finish: finish('#ffc078', '#e03131', 'flames', 'HOT POTATO', 0.9) },
    fins({ planform: 'swept', section: 'diamond', rootChord: 0.22, tipChord: 0.07, span: 0.075, sweep: 0.16, thickness: 0.005, material: 'aluminium', count: 4, colour: '#e03131' }),
    motor({ propellant: 'apcpHot', grainCount: 4, diameter: 0.062, coreDiameter: 0.025, grainLength: 0.1, throat: 0.0215, expansion: 8, casingWall: 0.0035 }))],
  payload: { type: 'altimeter', mass: 0.15, length: 0.1 },
  recovery: { drogue: { diameter: 0.45, shape: 'cruciform', colourA: '#ffd43b', colourB: '#e03131' }, drogueDelay: 0.5, main: { diameter: 1.9, shape: 'toroidal', colourA: '#e03131', colourB: '#ffd43b' }, mainAltitude: 300 },
};

const chonk: RocketDesign = {
  ...base, id: 'starter-chonk', name: 'Captain Chonk',
  nose: nose({ shape: 'parabolic', length: 0.55, wall: 0.003, ballast: 3.5, colour: '#0ca678' }),
  stages: [stage('chk-1', { diameter: 0.28, length: 2.05, wall: 0.004, material: 'cardboard', finish: finish('#96f2d7', '#ff6b6b', 'checker', 'CHONK') },
    fins({ section: 'rounded', rootChord: 0.45, tipChord: 0.28, span: 0.36, sweep: 0.3, thickness: 0.018, material: 'plywood', count: 4, colour: '#ff6b6b' }),
    motor({ propellant: 'sugar', grainCount: 3, diameter: 0.06, coreDiameter: 0.022, grainLength: 0.09, throat: 0.0145, expansion: 6, casingWall: 0.003 }), { cluster: 5 })],
  payload: { type: 'camera', mass: 0.4, length: 0.2 },
  recovery: { drogue: { diameter: 0.9, shape: 'cruciform', colourA: '#ff6b6b', colourB: '#ffffff' }, drogueDelay: 0.6, main: { diameter: 3.4, shape: 'hemispherical', colourA: '#0ca678', colourB: '#ffe066' }, mainAltitude: 150 },
};

const double: RocketDesign = {
  ...base, id: 'starter-double', name: 'Double Trouble',
  nose: nose({ shape: 'haack', param: 0, length: 0.4, material: 'fibreglass', colour: '#f06595' }),
  stages: [
    stage('dbl-1', { diameter: 0.105, length: 1.15, wall: 0.002, material: 'fibreglass', finish: finish('#ffffff', '#4263eb', 'split', 'DOUBLE') },
      fins({ rootChord: 0.26, tipChord: 0.12, span: 0.14, sweep: 0.13, thickness: 0.0065, material: 'carbon', count: 4, colour: '#4263eb' }),
      motor({ grainCount: 4, diameter: 0.075, coreDiameter: 0.03, grainLength: 0.12, throat: 0.0225, expansion: 7, casingWall: 0.004 }), { adapterLength: 0.12 }),
    stage('dbl-2', { diameter: 0.08, length: 1.25, wall: 0.0018, material: 'fibreglass', finish: finish('#ffffff', '#f06595', 'split', 'TROUBLE') },
      fins({ rootChord: 0.18, tipChord: 0.07, span: 0.085, sweep: 0.1, thickness: 0.005, material: 'carbon', count: 4, colour: '#f06595' }),
      motor({ grainCount: 5, diameter: 0.056, coreDiameter: 0.02, grainLength: 0.09, throat: 0.0155, expansion: 10, casingWall: 0.003 }), { ignitionDelay: 1.5 }),
  ],
  payload: { type: 'weather', mass: 0.3, length: 0.12 },
  recovery: { drogue: { diameter: 0.5, shape: 'cruciform', colourA: '#f06595', colourB: '#ffffff' }, drogueDelay: 1, main: { diameter: 1.9, shape: 'toroidal', colourA: '#4263eb', colourB: '#f06595' }, mainAltitude: 300 },
};

const stairway: RocketDesign = {
  ...base, id: 'starter-stairway', name: 'Stairway to Space',
  nose: nose({ shape: 'haack', param: 0, length: 0.5, material: 'titanium', wall: 0.0014, colour: '#fcc419' }),
  stages: [
    stage('str-1', { diameter: 0.2, length: 1.6, wall: 0.0026, material: 'carbon', finish: finish('#ffffff', '#1c7ed6', 'bands', 'STAIRWAY') },
      fins({ rootChord: 0.46, tipChord: 0.26, span: 0.37, sweep: 0.26, thickness: 0.015, material: 'carbon', count: 4, cant: 0.004, colour: '#1c7ed6' }),
      motor({ grainCount: 5, diameter: 0.17, coreDiameter: 0.065, grainLength: 0.24, throat: 0.055, expansion: 8, casingWall: 0.006 }), { adapterLength: 0.18 }),
    stage('str-2', { diameter: 0.14, length: 1.25, wall: 0.002, material: 'carbon', finish: finish('#ffffff', '#f76707', 'bands', 'TO') },
      fins({ rootChord: 0.32, tipChord: 0.17, span: 0.2, sweep: 0.17, thickness: 0.01, material: 'carbon', count: 4, cant: 0.004, colour: '#f76707' }),
      motor({ grainCount: 4, diameter: 0.115, coreDiameter: 0.04, grainLength: 0.18, throat: 0.0325, expansion: 11, casingWall: 0.005 }), { adapterLength: 0.13, ignitionDelay: 2 }),
    stage('str-3', { diameter: 0.1, length: 1.15, wall: 0.0018, material: 'carbon', finish: finish('#ffffff', '#fcc419', 'bands', 'SPACE') },
      fins({ rootChord: 0.26, tipChord: 0.12, span: 0.13, sweep: 0.14, thickness: 0.008, material: 'carbon', count: 4, cant: 0.004, colour: '#fcc419' }),
      motor({ grainCount: 4, diameter: 0.078, coreDiameter: 0.027, grainLength: 0.12, throat: 0.021, expansion: 12, casingWall: 0.0035 }), { ignitionDelay: 3 }),
  ],
  payload: { type: 'cubesat', mass: 0.8, length: 0.15 },
  recovery: { drogue: { diameter: 0.8, shape: 'cruciform', colourA: '#fcc419', colourB: '#1c7ed6' }, drogueDelay: 2, main: { diameter: 2.8, shape: 'toroidal', colourA: '#fcc419', colourB: '#ffffff' }, mainAltitude: 500 },
};

const bean: RocketDesign = {
  ...base, id: 'starter-bean', name: 'Moon Bean',
  nose: nose({ shape: 'elliptical', length: 0.16, colour: '#ffd43b' }),
  stages: [
    stage('bean-1', { diameter: 0.2, length: 0.28, wall: 0.0015, material: 'aluminium', finish: finish('#dee2e6', '#ffd43b', 'checker', 'HOP') },
      null, motor({ propellant: 'sugar', grainCount: 1, diameter: 0.04, coreDiameter: 0.02, grainLength: 0.024, throat: 0.0053, expansion: 16 }), { adapterLength: 0.05 }),
    stage('bean-2', { diameter: 0.2, length: 0.4, wall: 0.0015, material: 'aluminium', finish: finish('#ffffff', '#ff922b', 'checker', 'BEAN') },
      fins({ rootChord: 0.12, tipChord: 0.05, span: 0.18, sweep: 0.1, thickness: 0.005, material: 'aluminium', count: 4, offset: 0, colour: '#ff922b' }),
      motor({ propellant: 'sugar', grainCount: 1, diameter: 0.028, coreDiameter: 0.012, grainLength: 0.0325, throat: 0.0043, expansion: 16 }), { ignitionDelay: 17.6 }),
  ],
  payload: { type: 'camera', mass: 0.3, length: 0.08 },
  recovery: { drogue: null, drogueDelay: 1, main: null, mainAltitude: 0 },
  control: { type: 'tvc', kp: 1.2, ki: 0.1, kd: 0.5, maxAngle: 0.12 },
};

const wobbles: RocketDesign = {
  ...base, id: 'starter-wobbles', name: 'Wobbles',
  nose: nose({ shape: 'conical', length: 0.16, colour: '#f06595' }),
  stages: [stage('wob-1', { diameter: 0.07, length: 0.7, wall: 0.0014, material: 'cardboard', finish: finish('#d0bfff', '#20c997', 'spiral', 'WOBBLES') },
    fins({ section: 'square', rootChord: 0.06, tipChord: 0.04, span: 0.03, sweep: 0.02, thickness: 0.004, material: 'plywood', count: 3, colour: '#20c997' }),
    motor({ propellant: 'sugar', grainCount: 2, diameter: 0.036, coreDiameter: 0.013, grainLength: 0.055, throat: 0.0075, expansion: 5 }))],
  payload: { type: 'none', mass: 0, length: 0 },
  recovery: { drogue: null, drogueDelay: 0.3, main: { diameter: 0.9, shape: 'hemispherical', colourA: '#20c997', colourB: '#d0bfff' }, mainAltitude: 300 },
};

export const STARTER_DESIGNS: RocketDesign[] = [pip, tangerine, eggs, chonk, needle, potato, double, stairway, bean, wobbles];

/** where each starter is happiest, and a line for its card */
export const STARTER_INFO: Record<string, { site: SiteId; blurb: string; lesson: string }> = {
  'starter-pip': { site: 'coast', blurb: 'Small, cheerful, home in a minute.', lesson: 'The basics: push, coast, float down.' },
  'starter-tangerine': { site: 'coast', blurb: 'A tidy sport rocket that does as it is told.', lesson: 'What two calibres of stability feels like.' },
  'starter-eggs': { site: 'coast', blurb: 'One egg up, one egg down, no omelette.', lesson: 'Gentle thrust and a slow landing.' },
  'starter-chonk': { site: 'desert', blurb: 'Five motors, a lot of cardboard, no hurry.', lesson: 'Wide rockets pay for it in drag.' },
  'starter-needle': { site: 'desert', blurb: 'Barely fatter than its own motor.', lesson: 'Less frontal area, more height.' },
  'starter-potato': { site: 'desert', blurb: 'Mach 2 and over in a blink.', lesson: 'What happens to drag at the speed of sound.' },
  'starter-double': { site: 'desert', blurb: 'Drops its bottom half and keeps going.', lesson: 'Why staging beats one big motor.' },
  'starter-stairway': { site: 'desert', blurb: 'Three stages and 100 kilometres.', lesson: 'Tsiolkovsky, one step at a time.' },
  'starter-bean': { site: 'moon', blurb: 'Hops, waits, then lands on its own flame.', lesson: 'No air: only an engine can steer or stop you.' },
  'starter-wobbles': { site: 'coast', blurb: 'Stand well back. Then fix its fins.', lesson: 'Centre of pressure ahead of centre of gravity.' },
};
