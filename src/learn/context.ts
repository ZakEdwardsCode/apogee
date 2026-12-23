/** Everything an equation needs to fill itself in, whichever screen the player is on. */
import { useMemo } from 'react';
import { get, useGame } from '@/core/store';
import { SITES, type SiteDef } from '@/core/sites';
import type { DesignAnalysis, FlightRecord, LaunchConfig, MotorCurve, RocketDesign, SimSnapshot, StageAnalysis, StageDesign } from '@/core/types';
import { analyseDesign } from '@/sim/analyse';
import { airAt, gravityAt } from '@/sim/atmosphere';
import type { EquationTarget } from '@/ui/kit/eqbus';


/** one instant: now in flight, the fastest moment afterwards, the predicted fastest moment in the workshop */
export interface Moment { v: number; rho: number; sound: number; cd: number; q: number; drag: number; thrust: number; mass: number; g: number; altitude: number; acceleration: number; temperature: number; viscosity: number; stability: number; pressure: number }
export interface LearnContext {
  mode: 'build' | 'flight' | 'results';
  design: RocketDesign; analysis: DesignAnalysis; launch: LaunchConfig; site: SiteDef;
  snap: SimSnapshot | null; flight: FlightRecord | null;
  stage: number; st: StageDesign; sa: StageAnalysis; motor: MotorCurve;
  /** gravity and air at the pad */
  g: number; air: ReturnType<typeof airAt>;
  /** frontal area used for drag */
  area: number;
  now: Moment; /** e.g. "at its predicted top speed" */ when: string;
}

const cache = new WeakMap<RocketDesign, DesignAnalysis>();
function analysisFor(d: RocketDesign, launch: LaunchConfig): DesignAnalysis | null {
  const s = get(); if (s.analysis && s.design === d) return s.analysis;
  let a = cache.get(d) ?? null;
  if (!a) { try { a = analyseDesign(d, launch); cache.set(d, a); } catch { /* unusable design */ } }
  return a ?? s.analysis;
}
export const interp = (xs: ArrayLike<number>, ys: ArrayLike<number>, x: number): number => {
  const n = xs.length; if (!n) return 0; if (x <= xs[0]) return ys[0]; for (let i = 1; i < n; i++) if (x <= xs[i]) { const k = (x - xs[i - 1]) / (xs[i] - xs[i - 1] || 1); return ys[i - 1] + k * (ys[i] - ys[i - 1]); } return ys[n - 1];
};

export function buildContext(t: Partial<EquationTarget> = {}): LearnContext | null {
  const s = get(); const inAir = s.phase === 'flight' && s.snap; const mode = t.mode ?? (t.flight ? 'results' : inAir ? 'flight' : s.phase === 'results' && s.lastFlight ? 'results' : 'build');
  const flight = mode === 'results' ? t.flight ?? s.lastFlight : null;
  const design = flight?.design ?? s.design, launch = flight?.launch ?? s.launch; const analysis = analysisFor(design, launch); if (!analysis) return null;
  const snap = mode === 'flight' ? s.snap : null; const stage = Math.min(design.stages.length - 1, t.stage ?? snap?.activeStage ?? 0);
  const sa = analysis.stages[stage] ?? analysis.stages[0], st = design.stages[stage]; const y0 = launch.position[1]; const dT = launch.weather.temperature;
  const air = airAt(launch.site, y0, dT), g = gravityAt(launch.site, y0); const area = (Math.PI / 4) * analysis.diameter ** 2;
  let now: Moment, when: string;
  if (snap) {
    now = { v: snap.speed, rho: snap.airDensity, sound: snap.soundSpeed, cd: snap.cd, q: snap.dynamicPressure, drag: snap.drag, thrust: snap.thrust, mass: snap.mass, g: snap.g, altitude: snap.altitude, acceleration: snap.acceleration, temperature: snap.airTemperature, viscosity: airAt(launch.site, y0 + snap.altitude, dT).viscosity, stability: snap.stability, pressure: snap.ambientPressure };
    when = 'right now';
  } else if (flight?.telemetry?.t.length) {
    const T = flight.telemetry; let i = 0; for (let k = 1; k < T.t.length; k++) if (T.speed[k] > T.speed[i]) i = k;
    const a = airAt(launch.site, y0 + T.altitude[i], dT); const gg = gravityAt(launch.site, y0 + T.altitude[i]);
    now = { v: T.speed[i], rho: T.airDensity[i], sound: T.mach[i] > 0 ? T.speed[i] / T.mach[i] : a.sound, cd: T.cd[i], q: T.dynamicPressure[i], drag: T.drag[i], thrust: T.thrust[i], mass: T.mass[i], g: gg, altitude: T.altitude[i], acceleration: T.acceleration[i], temperature: a.temperature, viscosity: a.viscosity, stability: T.stability[i], pressure: a.pressure };
    when = 'at its fastest moment';
  } else {
    const p = analysis.predicted, v = flight?.summary.maxSpeed ?? p.maxSpeed, mach = flight?.summary.maxMach ?? p.maxMach, q = flight?.summary.maxQ ?? p.maxQ; const cd = interp(analysis.cdCurve.mach, analysis.cdCurve.cd, mach);
    // the air up where it peaks, worked back from the simulated peak pressure
    const rho = v > 0 ? Math.min(air.density, (2 * q) / (v * v)) : air.density;
    now = { v, rho, sound: mach > 0 ? v / mach : air.sound, cd, q: 0.5 * rho * v * v, drag: 0.5 * rho * v * v * cd * area, thrust: sa.clusterThrust, mass: sa.massAtBurnout, g, altitude: 0, acceleration: sa.clusterThrust / sa.massAtIgnition - g, temperature: air.temperature, viscosity: air.viscosity, stability: sa.stability, pressure: air.pressure };
    when = 'at its predicted top speed';
  }
  return { mode, design, analysis, launch, site: SITES[launch.site], snap, flight, stage, st, sa, motor: sa.motor, g, air, area, now, when };
}
/** Re-renders with the store so the card counts along while a slider moves or the rocket flies. */
export function useLearnContext(t: Partial<EquationTarget> | null): LearnContext | null {
  const design = useGame((s) => s.design), analysis = useGame((s) => s.analysis), launch = useGame((s) => s.launch), snap = useGame((s) => s.snap), phase = useGame((s) => s.phase), last = useGame((s) => s.lastFlight);
  return useMemo(() => (t ? buildContext(t) : null), [t, design, analysis, launch, snap, phase, last]);
}
