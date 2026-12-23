/** Turning SI numbers into friendly text. Everything on screen goes through here. */
import { useGame } from '@/core/store';

export type Quantity =
  | 'length' | 'small' | 'altitude' | 'speed' | 'mass' | 'force' | 'pressure' | 'time' | 'angle' | 'impulse'
  | 'accel' | 'gload' | 'temperature' | 'tempDelta' | 'density' | 'area' | 'energy' | 'ratio' | 'percent'
  | 'mach' | 'calibre' | 'count' | 'number' | 'massflow' | 'burnrate' | 'isp' | 'torque' | 'inertia' | 'angaccel' | 'hour';

/** [use while |value| < limit (SI), multiply SI by, unit] */
type Scale = [limit: number, mul: number, unit: string];
interface Def { m: Scale[]; i?: Scale[]; dp?: number; colour?: string; ink?: string }

const INF = Infinity;
const C = {
  thrust: ['var(--q-thrust)', '#b83504'], drag: ['var(--q-drag)', '#c0164a'], weight: ['var(--q-weight)', '#5c2fe0'],
  lift: ['var(--q-lift)', '#0b7a46'], velocity: ['var(--q-velocity)', '#0f6ed0'], altitude: ['var(--q-altitude)', '#0a4a94'],
  mass: ['var(--q-mass)', '#875700'], pressure: ['#b3208f', '#9a1579'], time: ['#64708d', '#4a5878'],
  size: ['#0e8a92', '#08707a'], plain: ['#14213d', '#14213d'],
} as const;
/** What a quantity is painted with. `fill` for marks, `ink` for text on white (all at least 4.5:1). */
export type ColourKey = keyof typeof C;
export const quantityColour = (k: ColourKey): { fill: string; ink: string } => ({ fill: C[k][0], ink: C[k][1] });

const DEFS: Record<Quantity, Def & { c: ColourKey }> = {
  length: { c: 'size', m: [[1, 1000, 'mm'], [1000, 1, 'm'], [INF, 1e-3, 'km']], i: [[0.6096, 39.3701, 'in'], [1609, 3.28084, 'ft'], [INF, 6.21371e-4, 'mi']] },
  small: { c: 'size', m: [[INF, 1000, 'mm']], i: [[INF, 39.3701, 'in']] },
  altitude: { c: 'altitude', m: [[10000, 1, 'm'], [INF, 1e-3, 'km']], i: [[30480, 3.28084, 'ft'], [INF, 6.21371e-4, 'mi']] },
  speed: { c: 'velocity', m: [[10000, 1, 'm/s'], [INF, 1e-3, 'km/s']], i: [[INF, 2.23694, 'mph']] },
  mass: { c: 'mass', m: [[1, 1000, 'g'], [10000, 1, 'kg'], [INF, 1e-3, 't']], i: [[0.4536, 35.274, 'oz'], [INF, 2.20462, 'lb']] },
  force: { c: 'thrust', m: [[10000, 1, 'N'], [1e7, 1e-3, 'kN'], [INF, 1e-6, 'MN']], i: [[INF, 0.224809, 'lbf']] },
  pressure: { c: 'pressure', m: [[1000, 1, 'Pa'], [1e6, 1e-3, 'kPa'], [1e9, 1e-6, 'MPa'], [INF, 1e-9, 'GPa']], i: [[INF, 1.45038e-4, 'psi']] },
  time: { c: 'time', m: [[600, 1, 's'], [INF, 1 / 60, 'min']] },
  hour: { c: 'time', m: [[INF, 1, 'h']] },
  angle: { c: 'plain', m: [[INF, 180 / Math.PI, '°']] },
  impulse: { c: 'thrust', m: [[1e5, 1, 'N·s'], [INF, 1e-3, 'kN·s']], i: [[INF, 0.224809, 'lbf·s']] },
  accel: { c: 'velocity', m: [[INF, 1, 'm/s²']], i: [[INF, 3.28084, 'ft/s²']] },
  gload: { c: 'velocity', m: [[INF, 1, 'g']] },
  temperature: { c: 'plain', m: [[INF, 1, '°C']], i: [[INF, 1, '°F']] },
  tempDelta: { c: 'plain', m: [[INF, 1, '°C']], i: [[INF, 1.8, '°F']] },
  density: { c: 'size', m: [[INF, 1, 'kg/m³']], i: [[INF, 0.062428, 'lb/ft³']] },
  area: { c: 'size', m: [[0.1, 1e4, 'cm²'], [INF, 1, 'm²']], i: [[0.0929, 1550, 'in²'], [INF, 10.7639, 'ft²']] },
  energy: { c: 'velocity', m: [[1e4, 1, 'J'], [1e7, 1e-3, 'kJ'], [INF, 1e-6, 'MJ']], i: [[INF, 0.737562, 'ft·lbf']] },
  ratio: { c: 'plain', m: [[INF, 1, '']] }, number: { c: 'plain', m: [[INF, 1, '']] }, count: { c: 'plain', m: [[INF, 1, '']], dp: 0 },
  percent: { c: 'plain', m: [[INF, 100, '%']] }, mach: { c: 'velocity', m: [[INF, 1, 'Mach']] }, calibre: { c: 'plain', m: [[INF, 1, 'cal']] },
  massflow: { c: 'mass', m: [[1, 1000, 'g/s'], [INF, 1, 'kg/s']], i: [[INF, 2.20462, 'lb/s']] },
  burnrate: { c: 'velocity', m: [[INF, 1000, 'mm/s']], i: [[INF, 39.3701, 'in/s']] },
  isp: { c: 'thrust', m: [[INF, 1, 's']] }, torque: { c: 'lift', m: [[INF, 1, 'N·m']], i: [[INF, 0.737562, 'lbf·ft']] },
  inertia: { c: 'mass', m: [[INF, 1, 'kg·m²']] }, angaccel: { c: 'velocity', m: [[INF, 180 / Math.PI, '°/s²']] },
};

export const colourOf = (q: Quantity): { fill: string; ink: string } => quantityColour(DEFS[q].c);

const nf = new Map<number, Intl.NumberFormat>();
function group(v: number, dp: number): string {
  let f = nf.get(dp); if (!f) nf.set(dp, (f = new Intl.NumberFormat('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp })));
  const s = f.format(v); return /^-0(\.0*)?$/.test(s) ? s.slice(1) : s.replace('-', '−');
}
/** ~3 significant figures, never exponent notation, thousands grouped */
export function num(v: number, dp?: number): string {
  if (!Number.isFinite(v)) return '–';
  const a = Math.abs(v);
  return group(v, dp ?? (a >= 100 ? 0 : a >= 10 ? 1 : a >= 0.1 || a === 0 ? 2 : a >= 0.01 ? 3 : a >= 0.001 ? 4 : 6));
}

export interface Formatted { value: string; unit: string; text: string }
export interface FormatOpts { imperial?: boolean; dp?: number; /** pick the prefix from this number, so a column or axis shares one unit */ ref?: number; signed?: boolean }

export interface UnitScale { mul: number; add: number; unit: string }
export function unitFor(q: Quantity, ref: number, imperial = false): UnitScale {
  if (q === 'temperature') return imperial ? { mul: 1.8, add: -459.67, unit: '°F' } : { mul: 1, add: -273.15, unit: '°C' };
  const d = DEFS[q]; const list = (imperial && d.i) || d.m;
  // the small slack keeps a slider that ends exactly at 1 m reading in mm
  const s = list.find((x) => Math.abs(ref) < x[0] * (1 + 1e-9)) ?? list[list.length - 1];
  return { mul: s[1], add: 0, unit: s[2] };
}
export function format(v: number | null | undefined, q: Quantity, o: FormatOpts = {}): Formatted {
  if (v == null || !Number.isFinite(v)) return { value: '–', unit: '', text: '–' };
  const u = unitFor(q, o.ref ?? v, o.imperial); const x = v * u.mul + u.add;
  const value = (o.signed && x > 0 ? '+' : '') + num(x, o.dp ?? DEFS[q].dp ?? (u.unit === 'mm' && Math.abs(x) >= 10 && Math.abs(x) < 100 ? 1 : undefined));
  return { value, unit: u.unit, text: u.unit === '' ? value : u.unit === '°' || u.unit === '%' ? value + u.unit : u.unit === 'Mach' ? `Mach ${value}` : `${value} ${u.unit}` };
}
/** Same, following the player's metric/imperial setting. */
export function useFormat(): (v: number | null | undefined, q: Quantity, o?: FormatOpts) => Formatted {
  const imperial = useGame((s) => s.settings.imperial);
  return (v, q, o) => format(v, q, { imperial, ...o });
}
export const fmt = (v: number | null | undefined, q: Quantity, o?: FormatOpts): string =>
  format(v, q, { imperial: useGame.getState().settings.imperial, ...o }).text;

/** 75.3 -> "1:15" */
export const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** 9.5 -> "09:30" */
export const hourText = (h: number): string => { const m = Math.round(h * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const compass = (rad: number): string => COMPASS[((Math.round(rad / (Math.PI / 4)) % 8) + 8) % 8];
