/** The rocket you ride. Thrust, weight and drag all come from the game's own flight physics (src/sim); only the hand on the stick is added here. */
import { shedSpecial } from '@/career/parts';
import type { MotorDesign, RocketDesign } from '@/core/types';
import { airInto, gravityAt, makeAir } from '@/sim/atmosphere';
import { runMotor } from '@/sim/motor';
import { Vehicle, type MassState } from '@/sim/vehicle';
import { SITES } from '@/core/sites';
/** a hollow tin robot holding on: kg, and how much air it catches (m2 x Cd) */
export const ROBOT = { mass: 13, area: .075 };
export interface Fit { grains: number; fuel: MotorDesign['propellant']; stages: 1 | 2; fins: number; long?: number; /** your own choices at the bench */ nose?: 'conical' | 'ogive' | 'haack'; width?: number; finSize?: number; paint?: number; /** 0..1, how neatly the motor was packed: up to a tenth more fuel in it */ neat?: number }
export const PAINT = [['#f7f4ee', '#ff5a1f', '#1f8fff'], ['#1f3f6e', '#ffc21f', '#ff5a1f'], ['#e8443a', '#ffffff', '#1c2a44'], ['#2f9e6e', '#fff4d8', '#ffc21f'], ['#23262e', '#ff5aa5', '#4fd8e8'], ['#ffc21f', '#23262e', '#e8443a']] as const;
/** the last one he drew: two long motors, for the very top */
export const LAST: Fit = { grains: 6, fuel: 'apcp', stages: 2, fins: 2, long: 1 };
export const START: Fit = { grains: 2, fuel: 'sugar', stages: 1, fins: 1 };
/** nozzle throats, metres: sugar for two blocks and each one more, then White Lightning */ export const K = [.0195, .0026, .0165, .0028];
/** the giant's motor: width, core, block length, throat */ export const M = [.245, .09, .42, .063];
export function ride(f: Fit): RocketDesign {
  const d = shedSpecial(), s = d.stages[0]!; d.name = 'Apogee'; d.nose = { ...d.nose, length: .56, wall: .003, shape: 'ogive' };
  Object.assign(s.body, { diameter: .21, length: 2.2 + f.grains * .16, wall: .0025, material: 'fibreglass' }); Object.assign(s.fins!, { count: 4, rootChord: .46, tipChord: .24, span: .25, sweep: .22, thickness: .008 }); s.body.finish.decal = 'APOGEE';
  const wide = f.width ?? 1, fin = f.finSize ?? 1; s.body.diameter = [.18, .21, .26][wide]!; d.nose.shape = f.nose ?? 'ogive'; d.nose.length = { conical: .42, ogive: .56, haack: .78 }[f.nose ?? 'ogive']; Object.assign(s.fins!, [{ span: .13, rootChord: .32, tipChord: .16, sweep: .16 }, {}, { span: .36, rootChord: .56, tipChord: .28, sweep: .3 }][fin]!); if (f.paint) { const c = PAINT[f.paint]!; s.body.finish.base = c[0]; s.body.finish.accent = c[1]; d.nose.colour = c[1]; s.fins!.colour = c[2]; }
  s.motor = { propellant: f.fuel, grain: 'bates', grainCount: f.grains, diameter: .098, coreDiameter: .036, grainLength: .15 * (1 + .1 * (f.neat ?? 0)), throat: f.fuel === 'sugar' ? K[0] + K[1] * (f.grains - 2) : K[2] + K[3] * (f.grains - 2), expansion: 5, casing: 'aluminium', casingWall: .004 } as MotorDesign;
  if (f.long) { s.body.diameter = .8; s.body.length = 5.2; Object.assign(s.motor, { diameter: M[0], coreDiameter: M[1], grainCount: 5, grainLength: M[2], throat: M[3], casingWall: .008 }); Object.assign(s.fins!, { rootChord: 1.9, tipChord: 1.1, span: 1.5, sweep: .9, thickness: .03 }); d.nose.length = 1.9; }
  if (f.stages === 2) { const b = structuredClone(s); b.id = 'boost'; b.body.length = f.long ? 5.2 : 1.5; b.motor.grainCount = f.long ? 5 : Math.max(2, f.grains - 1); d.stages = [b, s]; } return d;
}
export interface Forces { thrust: number; drag: number; weight: number; mass: number; mach: number; air: number }
/** how far below the top of the body you hold on */ export const RIDE = 1.85;
export class Motor {
  readonly design: RocketDesign; private veh: Vehicle[]; private curves; stage = 0; t = -1; private ms: MassState = { m: 0, cg: 0, It: 0, Ia: 0 }; private air = makeAir(); /** kg of things you are carrying home */ cargo = 0; readonly out: Forces = { thrust: 0, drag: 0, weight: 0, mass: 0, mach: 0, air: 1.2 };
  constructor(f: Fit) { const d = this.design = ride(f), n = d.stages.length; this.veh = Array.from({ length: n }, (_, k) => new Vehicle(d, d.stages.map((_, i) => i).slice(k), true)); this.curves = d.stages.map(s => runMotor(s.motor, 101325).curve); }
  /** metres from the tail of whatever is still attached up to the rider's knees */ get below(): number { return this.design.stages.slice(this.stage).reduce((a, s) => a + s.body.length, 0) - RIDE; } /** half as wide as the body you hold on to */ get radius(): number { return this.design.stages[this.design.stages.length - 1]!.body.diameter / 2; } get burn(): number { return this.curves[this.stage]!.burnTime; } get lit(): boolean { return this.t >= 0 && this.t < this.burn; } get more(): boolean { return this.stage < this.curves.length - 1; } get peak(): number { return this.curves[this.stage]!.peakThrust; }
  /** how far the balance point sits ahead of where the air pushes, in body widths: over 1 flies straight */
  steady(): number { const v = this.veh[this.stage]!, d = this.design; v.mass(d.stages.map((_, i) => this.curves[i]!.propellantMass), this.ms); v.setMach(.3); return (this.ms.cg - v.cp()) / d.stages[0]!.body.diameter; }
  /** the speed the fuel alone could give (the rocket equation), rider included */
  ideal(): { dv: number; m0: number; m1: number; ve: number } { const v = this.veh[0]!; const p = this.curves.map(c => c.propellantMass); v.mass(p, this.ms); const m0 = this.ms.m + ROBOT.mass, all = p.reduce((a, b) => a + b, 0), I = this.curves.reduce((a, c) => { let s = 0; for (let i = 1; i < c.t.length; i++) s += (c.thrust[i]! + c.thrust[i - 1]!) / 2 * (c.t[i]! - c.t[i - 1]!); return a + s; }, 0), ve = I / all, m1 = m0 - all; return { dv: ve * Math.log(m0 / m1), m0, m1, ve }; }
  fuel(): number { if (this.t < 0) return 1; const c = this.curves[this.stage]!; return this.look(c.mass) / c.propellantMass; }
  light(): void { this.t = 0; } reset(): void { this.stage = 0; this.t = -1; } next(): void { this.stage++; this.t = 0; }
  private look(v: number[]): number { const c = this.curves[this.stage]!, T = c.t; if (this.t <= T[0]!) return v[0]!; for (let i = 1; i < T.length; i++) if (T[i]! >= this.t) { const k = (this.t - T[i - 1]!) / (T[i]! - T[i - 1]!); return v[i - 1]! + (v[i]! - v[i - 1]!) * k; } return v[v.length - 1]!; }
  /** everything pushing and pulling, in newtons, at this height and speed */
  forces(y: number, speed: number, dt: number, riding = true): Forces {
    if (this.t >= 0) this.t += dt; const o = this.out, v = this.veh[this.stage]!, c = this.curves[this.stage]!, a = airInto(SITES.coast, Math.max(0, y), 0, this.air), left = this.t < 0 ? c.propellantMass : this.look(c.mass); const props = this.design.stages.map((_, i) => i < this.stage ? 0 : i === this.stage ? left : this.curves[i]!.propellantMass);
    v.mass(props, this.ms); o.mass = this.ms.m + (riding ? ROBOT.mass + this.cargo : 0); o.thrust = this.lit ? this.look(c.thrust) : 0; o.mach = speed / a.sound; o.air = a.density; v.setMach(o.mach); o.drag = .5 * a.density * speed * speed * (v.cd(o.mach, a.density * speed / a.viscosity, o.thrust > 0) * v.Aref + (riding ? ROBOT.area : 0)); o.weight = o.mass * gravityAt('coast', y); return o;
  }
}
/** straight up from the ground: how high, how fast */
export function straightUp(f: Fit): { top: number; fast: number; burn: number; g: number; mass: number } { const m = new Motor(f); let y = 0, v = 0, fast = 0, g = 0; const mass = m.forces(0, 0, 0).mass; m.light(); for (let i = 0; i < 9000; i++) { const F = m.forces(y, Math.abs(v), .01), a = (F.thrust - Math.sign(v) * F.drag - F.weight) / F.mass; g = Math.max(g, a / 9.81 + 1); v += a * .01; y += v * .01; if (y < 0) { y = 0; v = 0; } fast = Math.max(fast, v); if (!m.lit && m.more) m.next(); if (!m.lit && v < 0) break; } return { top: y, fast, burn: m.burn, g, mass }; }
