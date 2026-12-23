/** What fits inside what. Used for hatched slider zones, the "does not fit" helper tips and their Fix buttons. */
import { clusterRadius } from '@/sim/vehicle';
import { analyseDesign } from '@/sim/analyse';
import type { DesignWarning, MotorDesign, RocketDesign, StageDesign } from '@/core/types';
import { get } from '@/core/store';
import { fmt } from '@/ui/kit/format';

/** outer diameter of one motor that still fits, given the tube and the cluster */
export function maxMotorDiameter(s: StageDesign): number {
  const inner = Math.min(s.body.diameter, s.boatTail?.aftDiameter ?? Infinity) - 2 * s.body.wall; const k = 2 * clusterRadius(s.cluster, 1); return Math.max(0.004, inner / k - 2 * s.motor.casingWall - 0.0005);
}
export const minBodyDiameter = (s: StageDesign): number => (s.motor.diameter + 2 * s.motor.casingWall) * 2 * clusterRadius(s.cluster, 1) + 2 * s.body.wall + 0.0005;
export const motorLength = (m: MotorDesign): number => m.grainCount * m.grainLength + 0.8 * m.diameter;
export function maxGrainLength(d: RocketDesign, i: number): number { const s = d.stages[i]; return Math.max(0.01, (s.body.length + (s.boatTail?.length ?? 0) - reserve(d, i) - 0.8 * s.motor.diameter) / s.motor.grainCount); }
/** tube length kept free above the motor for parachutes and payload */
export function reserve(d: RocketDesign, i: number): number { if (i < d.stages.length - 1) return 0.01; const r = d.stages[i].body.diameter / 2; return (d.payload.type === 'none' ? 0 : d.payload.length) + (d.recovery.main || d.recovery.drogue ? r * 2 : 0); }

export interface Tip extends DesignWarning { fix?: { label: string; run: (d: RocketDesign) => void } }
export function fitTips(d: RocketDesign): Tip[] {
  return d.stages.flatMap((s, i): Tip[] => (s.fins && s.fins.offset + s.fins.rootChord > s.body.length + 1e-6 ? [{ level: 'warn', code: 'ui.finsLong', part: { kind: 'fins', stage: i }, text: 'The fins are longer than the tube they are glued to.', fix: { label: 'Shorten the root', run: (x) => { const f = x.stages[i].fins!; f.offset = 0; f.rootChord = x.stages[i].body.length * 0.6; f.tipChord = Math.min(f.tipChord, f.rootChord); } } }] : []));
}

/** repeats a small step until the simulator stops complaining, so one press really does fix it */
const until = (code: string, step: (d: RocketDesign) => void, max = 14) => (d: RocketDesign): void => {
  const x = structuredClone(d); let ok = false;
  for (let k = 0; k < max && !ok; k++) { step(x); ok = !analyseDesign(x, get().launch).warnings.some((w) => w.code === code); }
  if (ok) Object.assign(d, x); else for (let k = 0; k < 4; k++) step(d); // out of reach in one press: a modest push the right way
};
/** one-press helpers for the simulator's own warnings (codes from src/sim/analyse.ts) */
export function fixFor(w: DesignWarning, d: RocketDesign): Tip['fix'] {
  const i = w.part?.stage ?? 0; const s = d.stages[i] ?? d.stages[0]; const M = (x: RocketDesign): MotorDesign => x.stages[i].motor; const go = (label: string, step: (x: RocketDesign) => void, max?: number): Tip['fix'] => ({ label, run: until(w.code, step, max) });
  const bigFins = (x: RocketDesign): void => { const t = x.stages[i]; if (t.fins) { t.fins.span *= 1.1; t.fins.thickness *= 1.06; } else t.fins = finsLike(t); };
  switch (w.code) {
    case 'noPropellant': return { label: 'Shrink the core', run: (x) => { M(x).coreDiameter = M(x).diameter * 0.35; } };
    case 'motorTooWide': { const mx = maxMotorDiameter(s); return { label: `Slim motor to ${fmt(mx, 'small')}`, run: (x) => { const m = M(x), k = mx / m.diameter; m.diameter = mx; m.coreDiameter *= k; m.throat *= k; } }; }
    case 'motorTooLong': case 'crowded': return { label: 'Lengthen the body', run: (x) => { const t = x.stages[i]; t.body.length = Math.max(t.body.length, motorLength(t.motor) + reserve(x, i) - (t.boatTail?.length ?? 0) + 0.02); } };
    case 'overPressure': case 'pressureMargin': return go('Open the throat', (x) => { M(x).throat = Math.min(M(x).diameter * 0.85, M(x).throat * 1.04); }, 30);
    case 'lowPressure': return go('Narrow the throat', (x) => { M(x).throat *= 0.94; }, 24);
    case 'overExpanded': case 'nozzleTooWide': return go('Shrink the bell', (x) => { M(x).expansion = Math.max(1.5, M(x).expansion * 0.85); });
    case 'railSlow': case 'twrBelow1': case 'twrLow': case 'upperTwrLow': return go('More thrust', (x) => { const t = x.stages[i], m = t.motor; const c = analyseDesign(x, get().launch).stages[i].motor; if (c.peakPressure < 0.55 * c.burstPressure) m.throat *= 0.95; else if (m.diameter * 1.08 < maxMotorDiameter(t)) { m.diameter *= 1.08; m.coreDiameter *= 1.08; m.throat *= 1.08; } else { m.grainLength *= 1.1; m.throat *= 1.05; t.body.length = Math.max(t.body.length, motorLength(m) + reserve(x, i)); } }, 18);
    case 'unstable': case 'understable': case 'losesStability': return go(s.fins ? 'Bigger fins' : 'Add fins', bigFins, 18);
    case 'overstable': if (d.nose.ballast > 0.05) return go('Less nose weight', (x) => { x.nose.ballast *= 0.75; }); return go('Trim the fins', (x) => { const f = x.stages[i].fins; if (f) f.span *= 0.93; });
    case 'longDelay': return { label: 'Wait 2 s instead', run: (x) => { x.stages[i].ignitionDelay = 2; } };
    case 'crushed': return go('Thicker body', (x) => { for (const t of x.stages) t.body.wall *= 1.2; });
    case 'flutter': case 'flutterMargin': return go('Thicken the fins', (x) => { const f = x.stages[i].fins; if (f) f.thickness *= 1.1; }, 40);
    case 'noParachute': return { label: 'Add a parachute', run: (x) => { x.recovery.main = { diameter: Math.max(0.4, Math.sqrt((get().analysis?.massDry ?? 1) * 0.45)), shape: 'hemispherical', colourA: '#ff5a1f', colourB: '#ffffff' }; } };
    case 'mainRips': return d.recovery.drogue ? go('Bigger drogue', (x) => { if (x.recovery.drogue) x.recovery.drogue.diameter *= 1.15; }) : { label: 'Add a drogue', run: (x) => { x.recovery.drogue = { diameter: (x.recovery.main?.diameter ?? 1) * 0.28, shape: 'cruciform', colourA: '#ffd21f', colourB: '#ff5a1f' }; x.recovery.mainAltitude = Math.min(x.recovery.mainAltitude, 250); } };
    case 'drogueRips': return go('Smaller drogue', (x) => { if (x.recovery.drogue) { x.recovery.drogue.diameter *= 0.85; x.recovery.drogueDelay *= 0.6; } });
    case 'landingFast': return go('Bigger parachute', (x) => { const c = x.recovery.main ?? x.recovery.drogue; if (c) c.diameter *= 1.12; }, 30);
    case 'chuteTooBig': return go('Smaller parachute', (x) => { const c = x.recovery.main ?? x.recovery.drogue; if (c) c.diameter *= 0.88; });
    case 'needsDrogue': return { label: 'Add a drogue', run: (x) => { x.recovery.drogue = { diameter: (x.recovery.main?.diameter ?? 1) * 0.28, shape: 'cruciform', colourA: '#ffd21f', colourB: '#ff5a1f' }; x.recovery.mainAltitude = 200; } };
    case 'farDrift': return go('Open the main lower', (x) => { x.recovery.mainAltitude = Math.max(80, x.recovery.mainAltitude * 0.7); if (x.recovery.drogue) x.recovery.drogue.diameter *= 0.93; }, 8);
    case 'noseShape': return { label: 'Use a Haack nose', run: (x) => { x.nose.shape = 'haack'; x.nose.param = 0; } };
    case 'chutesUseless': return { label: 'Leave them behind', run: (x) => { x.recovery.main = null; x.recovery.drogue = null; } };
    case 'noControl': return { label: 'Fit a swivel nozzle', run: (x) => { x.control.type = 'tvc'; } };
    case 'eggG': return go('Gentler motor', (x) => { M(x).throat = Math.min(M(x).diameter * 0.85, M(x).throat * 1.04); }, 24);
    case 'heavyBallast': return go('Less nose weight', (x) => { x.nose.ballast *= 0.8; }, 24);
    default: return undefined;
  }
}
export const finsLike = (s: StageDesign): NonNullable<StageDesign['fins']> => ({ planform: 'trapezoid', section: 'airfoil', count: 4, rootChord: s.body.diameter * 2, tipChord: s.body.diameter, span: s.body.diameter * 1.1, sweep: s.body.diameter, thickness: Math.max(0.0015, s.body.diameter * 0.04), cant: 0, offset: 0.01, material: 'fibreglass', colour: s.body.finish.accent });
