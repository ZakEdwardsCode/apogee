/**
 * The formulas the game shows, as plain functions. The engine and the ƒ panel both rest on these, so a number on
 * screen and the equation behind it always agree.
 */
import { MATERIALS, PROPELLANTS } from '../core/defaults';
import { SITES } from '../core/sites';
import type { ChuteDesign, FlightSummary, MotorDesign, SiteId, Telemetry } from '../core/types';
import { gravityAt } from './atmosphere';
import { G0 } from './vec';
import { CHUTE_CD, chuteArea } from './vehicle';

export { escapeSpeed, sutherland } from './atmosphere';
export { areaRatio, burnRate, burstPressure, chamberPressure, letterClass, NOZZLE_EFFICIENCY, SEPARATION_RATIO } from './motor';
export { CHUTE_CD, chuteArea, chuteMass, chuteRipQ, finGeom, flutterSpeed, skinFriction } from './vehicle';

export const tsiolkovsky = (isp: number, m0: number, m1: number): number => isp * G0 * Math.log(m0 / m1);
export const dynamicPressure = (density: number, v: number): number => 0.5 * density * v * v;
export const dragForce = (density: number, v: number, cd: number, area: number): number => dynamicPressure(density, v) * cd * area;
export const reynolds = (density: number, v: number, length: number, viscosity: number): number => (viscosity > 0 ? (density * v * length) / viscosity : 0);
export const thrustToWeight = (thrust: number, mass: number, g: number): number => thrust / (mass * g);
/** steady fall under a drag area Cd x S */
export const terminalVelocity = (mass: number, g: number, density: number, cdA: number): number => (density > 0 && cdA > 0 ? Math.sqrt((2 * mass * g) / (density * cdA)) : Infinity);
export const chuteFallSpeed = (c: ChuteDesign, mass: number, g: number, density: number): number => terminalVelocity(mass, g, density, CHUTE_CD[c.shape] * chuteArea(c.diameter));
export const hoopStress = (pressure: number, innerDiameter: number, wall: number): number => (pressure * innerDiameter) / (2 * wall);
export const railExitSpeed = (accel: number, railLength: number): number => Math.sqrt(2 * accel * railLength);
export const coastHeight = (v: number, g: number): number => (v * v) / (2 * g);
export const kineticEnergy = (m: number, v: number): number => 0.5 * m * v * v;
export const potentialEnergy = (m: number, g: number, h: number): number => m * g * h;
export const speedOfSound = (site: SiteId, T: number): number => { const a = SITES[site].atmosphere; return a ? Math.sqrt(a.gamma * a.R * T) : 0; };
export const stabilityCalibres = (cg: number, cp: number, diameter: number): number => (cg - cp) / diameter;
/** burning area over throat area that would reach the casing's limit */
export function burstKn(m: MotorDesign): number {
  const p = PROPELLANTS[m.propellant], P = (MATERIALS[m.casing].yield * m.casingWall) / (m.diameter / 2);
  return (1e6 * Math.pow(P / 1e6, 1 - p.n)) / (p.density * p.a * p.cstar * p.efficiency);
}

export interface LossItem { id: 'achieved' | 'gravity' | 'drag' | 'steering'; label: string; value: number; text: string }
export interface LossBudget { ideal: number; achieved: number; gravity: number; drag: number; steering: number; efficiency: number; items: LossItem[] }

/**
 * Where the rocket's ideal speed went. ideal = achieved + gravity + drag + steering, with every term integrated along
 * the flight up to the last burnout. Pass telemetry too and `achieved` is read at burnout; otherwise top speed stands in.
 */
export function lossBudget(s: FlightSummary, tel?: Telemetry): LossBudget {
  let achieved = Math.max(0, Math.min(s.maxSpeed, s.idealDeltaV - s.gravityLoss - s.dragLoss));
  if (tel) { let k = -1; for (let i = tel.thrust.length - 1; i > 0; i--) if (tel.thrust[i] > 0) { k = Math.min(i + 1, tel.speed.length - 1); break; } if (k > 0) achieved = Math.max(tel.speed[k], tel.speed[k - 1]); }
  const steering = s.idealDeltaV - s.gravityLoss - s.dragLoss - achieved, r = Math.round;
  return {
    ideal: s.idealDeltaV, achieved, gravity: s.gravityLoss, drag: s.dragLoss, steering, efficiency: s.idealDeltaV > 0 ? achieved / s.idealDeltaV : 0,
    items: [
      { id: 'achieved', label: 'Speed you kept', value: achieved, text: `${r(achieved)} m/s when the last motor went out.` },
      { id: 'gravity', label: 'Lost to gravity', value: s.gravityLoss, text: 'Every second spent burning uphill, gravity takes its cut. Quicker burns lose less.' },
      { id: 'drag', label: 'Lost to drag', value: s.dragLoss, text: 'Spent shoving air aside. Slimmer, smoother and higher all help.' },
      { id: 'steering', label: 'Lost to pointing', value: steering, text: 'Thrust that was not aimed exactly along the path.' },
    ],
  };
}
/** weight on this site's surface as a fraction of Earth's */
export const relativeGravity = (site: SiteId): number => gravityAt(site, 0) / G0;
