/**
 * 6-DOF flight. Each body is an axisymmetric rigid body: position, velocity, pointing axis `u`, lateral rate `w`
 * (always perpendicular to u) and roll rate `p`. Keeping roll out of the main integration means a fast-spinning
 * rocket needs no smaller steps. RK4 with fixed 1/400 s steps under power, longer ones while coasting.
 */
import type { IFlight } from '../core/contracts';
import { MATERIALS } from '../core/defaults';
import { SITES, type SiteDef } from '../core/sites';
import type {
  BodyState, FlightEvent, FlightEventType, FlightOutcome, FlightSummary, LaunchConfig, MotorCurve, Quat, RocketDesign, SimSnapshot, Telemetry, Vec3,
} from '../core/types';
import { airInto, escapeSpeed, gravityOf, makeAir, Wind } from './atmosphere';
import { curveIndex, type Nozzle, runMotor, thrustAt } from './motor';
import { clamp, fin, G0, lerp, qFromTo, qMulInto, qNorm, qRot, railDirection, Rng } from './vec';
import { chuteCdS, chuteRipQ, clusterCount, type MassState, Vehicle } from './vehicle';

const { PI, sqrt, max, min, abs, sin, cos, exp, hypot } = Math;

/** gap between the rail foot and the rocket's aft plane, so nozzles do not start underground */
export const RAIL_STANDOFF = 0.25;
/** vertical touchdown speeds, m/s */
export const SOFT_LANDING = 7.5, HARD_LANDING = 15;
const MAX_TIME = 6 * 3600, MAX_SAMPLES = 4000, BASE_HZ = 20;

type Mode = 'rail' | 'fly' | 'hang' | 'topple' | 'rest' | 'debris';

class Rb {
  mode: Mode = 'fly';
  r: Vec3 = [0, 0, 0]; v: Vec3 = [0, 0, 0]; u: Vec3 = [0, 1, 0]; w: Vec3 = [0, 0, 0]; p = 0;
  q: Quat = [0, 0, 0, 1];
  ms: MassState = { m: 1, cg: 0, It: 1, Ia: 1 };
  alive = true; landed = false;
  // chute
  cdsDrogue = 0; cdsMain = 0; inflDrogue = 0; inflMain = 0; dDrogue = 0; dMain = 0; dir: Vec3 = [0, 1, 0];
  // toppling
  theta = 0; rate = 0; fall: Vec3 = [1, 0, 0]; pivot: Vec3 = [0, 0, 0]; nose = false;
  bounces = 0; age = 0;
  // previous state, for interpolation between steps
  pr: Vec3 = [0, 0, 0]; pq: Quat = [0, 0, 0, 1]; pcg = 0; pv: Vec3 = [0, 0, 0];
  out: BodyState;
  constructor(id: number, kind: BodyState['kind'], public veh: Vehicle | null, public length: number, public radius: number, stages: number[], hasNose: boolean) {
    this.out = { id, kind, stages, hasNose, origin: [0, 0, 0], cg: [0, 0, 0], quat: [0, 0, 0, 1], vel: [0, 0, 0], omega: [0, 0, 0], alive: true, landed: false, chute: null, radius, length };
  }
  save(): void { for (let i = 0; i < 3; i++) { this.pr[i] = this.r[i]; this.pv[i] = this.v[i]; } for (let i = 0; i < 4; i++) this.pq[i] = this.q[i]; this.pcg = this.ms.cg; }
}

/* numeric record of everything about body 0 at one instant; two of these are blended for snapshots and telemetry */
const F = { alt: 0, hag: 1, speed: 2, vs: 3, mach: 4, gl: 5, acc: 6, thrust: 7, drag: 8, lift: 9, weight: 10, mass: 11, thr: 12, gx: 13, gz: 14, pc: 15, pa: 16, q: 17, rho: 18, a: 19, T: 20, aoa: 21, cg: 22, cp: 23, stab: 24, cd: 25, prop: 26, down: 27, wx: 28, wy: 29, wz: 30, g: 31, fT: 32, fD: 35, fL: 38, fW: 41, ox: 44, oy: 45, oz: 46 } as const;
const NF = 47;

export interface Climb { r: Vec3; v: Vec3; m: number; veh: Vehicle; t: number; sum: FlightSummary; events: FlightEvent[]; alive: boolean; tumbledStage: number; tumbleSpeed: number; tumbleAlt: number; dragArea: number /* mean Cd x S since it lost its way, m^2 */; finished: boolean }

/** thrust line error in radians, two axes: careful but not perfect building. First draws of the launch's own dice */
export const launchRng = (L: LaunchConfig): Rng => new Rng(fin(L.seed, 1) * 31 + 5);
export const misalignment = (rng: Rng): [number, number] => [rng.gauss() * 0.0006, rng.gauss() * 0.0006];

export class Flight implements IFlight {
  readonly snapshot: SimSnapshot;
  readonly telemetry: Telemetry;
  readonly events: FlightEvent[] = [];
  private fresh: FlightEvent[] = [];
  private site: SiteDef; private t = 0; private tp = 0; private target = 0;
  private b0: Rb; private bodies: Rb[] = []; private nextId = 1;
  private n: number; private motors: { curve: MotorCurve; nozzle: Nozzle; count: number; ok: boolean; bursts: boolean }[] = [];
  private left: number[] = []; private hint = 0; private work = 0;
  private stage = 0; private ignT = 0; private burning = false; private sepT = Infinity; private lastBurnout = 0; private burnTotal = 0;
  private rail: Vec3; private s = 0; private vsRail = 0; private base: Vec3; private moved = false;
  private wind: Wind; private wind2: Wind; private rng: Rng; private air = makeAir(); private air2 = makeAir();
  private mis: [number, number]; private gimbal: Vec3 = [0, 0, 0]; private integ: Vec3 = [0, 0, 0];
  private rec = new Float64Array(NF); private recP = new Float64Array(NF);
  private thrust = 0; private pc = 0; private mdot = 0; private fT: Vec3 = [0, 0, 0]; private fA: Vec3 = [0, 0, 0]; private cd = 0; private alpha = 0; private acc = 0;
  private flutterTime = 0; private flutterC: number[] = [];
  private outcome: FlightOutcome | null = null; private _done = false; private endT = Infinity;
  private apogeeT = Infinity; private drogueTried = false; private mainTried = false; private touched = false;
  private seen = new Set<FlightEventType>();
  private ground = 0; private groundT = -1;
  private nextSample = 0; private stride = 1 / BASE_HZ;
  private sum: FlightSummary;
  private ideal = 0; private lossG = 0; private lossD = 0; private maxAlt = 0;
  private s0 = new Float64Array(12); private s1 = new Float64Array(12); private kk = [0, 1, 2, 3].map(() => new Float64Array(12));
  // coefficients frozen over one step
  private c = { m: 1, It: 1, Ia: 1, cg: 0, g: 9.8, rad: 6e6, wx: 0, wy: 0, wz: 0, ha: 0, cd: 0, cnB: 0, lB: 0, nf: 0, cf: new Float64Array(3), lf: new Float64Array(3), kf: new Float64Array(3), kc: 0, lc: 0, damp: 0, lin: 0, T: 0, tx: 0, ty: 0, tz: 0, jet: 0, p: 0, store: false };

  constructor(readonly design: RocketDesign, readonly launch: LaunchConfig, private groundAt: (x: number, z: number) => number, private quick = false) {
    const d = design; this.site = SITES[launch.site]; this.n = d.stages.length;
    const py = fin(launch.position[1]), px = fin(launch.position[0]), pz = fin(launch.position[2]);
    airInto(this.site, py, fin(launch.weather.temperature), this.air);
    for (const s of d.stages) {
      const m = runMotor(s.motor, this.air.pressure), count = clusterCount(s);
      this.motors.push({ curve: m.curve, nozzle: m.nozzle, count, ok: m.hasPropellant, bursts: m.curve.peakPressure > m.curve.burstPressure });
      this.left.push(m.curve.propellantMass * count);
    }
    this.rng = launchRng(launch);
    this.wind = new Wind(launch); this.wind2 = new Wind({ ...launch, weather: { ...launch.weather, gust: 0 } });
    this.mis = misalignment(this.rng);
    this.rail = railDirection(clamp(fin(launch.tilt), 0, 1.4), fin(launch.azimuth));
    const veh = new Vehicle(d, d.stages.map((_, i) => i), true);
    const b = (this.b0 = new Rb(0, 'rocket', veh, veh.length, veh.refD / 2, veh.stages, true));
    this.setFlutter(veh);
    veh.mass(this.left, b.ms); b.mode = 'rail'; b.u = [...this.rail] as Vec3;
    qFromTo(b.q, 0, 1, 0, b.u[0], b.u[1], b.u[2]);
    this.base = [px + b.u[0] * RAIL_STANDOFF, py + b.u[1] * RAIL_STANDOFF, pz + b.u[2] * RAIL_STANDOFF];
    this.placeOnRail(); this.bodies.push(b); b.save(); this.ground = py;
    this.sum = { outcome: 'crashed', apogee: 0, maxSpeed: 0, maxMach: 0, maxAccel: 0, maxGLoad: 0, maxQ: 0, burnTime: 0, timeToApogee: 0, flightTime: 0, railExitVelocity: 0, landingSpeed: 0, drift: 0, idealDeltaV: 0, gravityLoss: 0, dragLoss: 0, payloadSurvived: true };
    const z3 = (): Vec3 => [0, 0, 0];
    this.snapshot = {
      t: 0, phase: 'pad', bodies: [b.out], activeStage: 0, altitude: 0, heightAboveGround: 0, speed: 0, verticalSpeed: 0, mach: 0, gLoad: 0, acceleration: 0, thrust: 0, drag: 0, lift: 0,
      weight: 0, mass: 0, throttle: 0, gimbal: [0, 0], chamberPressure: 0, ambientPressure: 0, dynamicPressure: 0, airDensity: 0, soundSpeed: 0, airTemperature: 0, angleOfAttack: 0, cg: 0, cp: 0,
      stability: 0, cd: 0, propellantFraction: 1, downrange: 0, wind: z3(), g: 0, forces: { thrust: z3(), drag: z3(), lift: z3(), weight: z3() },
    };
    this.telemetry = { hz: BASE_HZ, t: [], altitude: [], speed: [], verticalSpeed: [], acceleration: [], gLoad: [], mach: [], thrust: [], drag: [], mass: [], dynamicPressure: [], airDensity: [], aoa: [], stability: [], cd: [], x: [], y: [], z: [], qx: [], qy: [], qz: [], qw: [] };
    this.aeroCoefs(b); this.record(); this.recP.set(this.rec); this.sample(0); this.publish(0);
  }

  get done(): boolean { return this._done; }

  step(dt: number): FlightEvent[] {
    if (this._done) return [];
    this.target += clamp(fin(dt), 0, 600);
    let guard = 0;
    while (this.t < this.target && !this._done && guard++ < 400000) this.advance();
    this.publish(this._done ? this.t : this.target);
    const e = this.fresh; this.fresh = []; return e;
  }

  /** the pilot has taken the main parachute off its altimeter: nothing opens until pull() */
  private hands = false; private pulled = false;
  takeOver(): boolean { if (this._done || this.mainTried || this.touched || !this.design.recovery.main) return false; this.hands = true; return true; }
  pull(): void { if (this.hands) this.pulled = true; }

  finish(): FlightSummary {
    let guard = 0; if (!this.pulled) this.hands = false; // skipping ahead hands the job back to the altimeter
    while (!this._done && guard++ < 3e6) this.advance();
    if (!this._done) this.end(this.outcome ?? 'crashed');
    this.target = this.t; this.publish(this.t); this.fresh = [];
    return this.sum;
  }

  /**
   * For the workshop forecast: flies the climb exactly as a launch would, minus spent stages and telemetry. Stops at
   * apogee, on the ground, or after `budget` attitude steps, and says where it got to and whether it swapped ends.
   */
  climb(budget: number): Climb {
    const b = this.b0, o: Climb = { r: b.r, v: b.v, m: 0, veh: b.veh!, t: 0, sum: this.sum, events: this.events, alive: true, tumbledStage: -1, tumbleSpeed: 0, tumbleAlt: 0, dragArea: 0, finished: false };
    let push = 0, press = 0;
    while (!this._done && this.work < (this.burning || this.sepT < Infinity ? 4 : 1) * budget) {
      this.advance(); this.work++;
      const q = this.rec[F.q], V = this.rec[F.speed];
      if (o.tumbledStage < 0 && b.alive && b.mode === 'fly' && this.alpha > 1 && q > 20 && b.v[1] > 0 && V > 0.3 * this.sum.maxSpeed) { o.tumbledStage = this.stage; o.tumbleSpeed = V; o.tumbleAlt = this.rec[F.alt]; }
      if ((o.tumbledStage >= 0 || !b.alive) && b.mode === 'fly' && !this.burning && this.sepT === Infinity) { const h = this.t - this.tp; push += this.rec[F.drag] * h; press += q * h; }
      if (this.site.atmosphere && !this.burning && this.sepT === Infinity && b.v[1] < 0 && b.mode !== 'rail' && !this.touched) break;
    }
    if (this.burning) this.cutMotor();
    o.r = b.r; o.v = b.v; o.m = b.ms.m; o.veh = b.veh!; o.t = this.t; o.alive = b.alive; o.finished = this._done || this.touched; if (press > 0) o.dragArea = push / press;
    if (this.touched && !this._done) this.end(this.outcome ?? 'crashed');
    return o;
  }

  /* ---------- sequencing ---------- */

  private fire(type: FlightEventType, text: string, b: Rb = this.b0): void {
    const e: FlightEvent = { type, t: this.t, altitude: abs(this.altitude()) < 0.05 ? 0 : this.altitude(), speed: hypot(b.v[0], b.v[1], b.v[2]), bodyId: b.out.id, text };
    this.events.push(e); this.fresh.push(e); this.seen.add(type);
  }
  private once(type: FlightEventType, text: string): void { if (!this.seen.has(type)) this.fire(type, text); }
  private altitude(): number { const b = this.b0; return b.r[1] - b.u[1] * b.ms.cg - this.base[1]; }
  private setFlutter(v: Vehicle): void {
    this.flutterC = v.fins.map((f) => {
      if (f.g.grid) return Infinity;
      const g = f.g, tc = g.t / g.cr;
      return (MATERIALS[f.design.material].shear * 2 * (g.AR + 2) * tc ** 3) / (1.337 * g.AR ** 3 * (g.taper + 1));
    });
  }

  private advance(): void {
    const b = this.b0;
    this.tp = this.t; this.recP.set(this.rec);
    for (const o of this.bodies) o.save();
    if (this.t === 0) { this.ignT = 0; this.burning = true; this.fire('ignition', this.motors[0].ok ? 'Ignition. The motor is alight.' : 'Click. There is no propellant to burn.'); }

    const h = this.chooseStep(); this.updateMotor(h);
    airInto(this.site, b.r[1], fin(this.launch.weather.temperature), this.air);
    if (b.mode === 'rail') this.stepRail(h);
    else if (b.mode === 'fly' || b.mode === 'debris') { this.wind.update(this.altitude(), this.speedOf(b), h); this.stepFly(b, h, this.wind.v, true); }
    else if (b.mode === 'hang') { this.wind.update(this.altitude(), this.speedOf(b), h); this.stepHang(b, h); }
    else if (b.mode === 'topple') this.stepTopple(b, h);
    this.t += h;
    if (b.mode === 'fly' && b.alive) this.structure(h);                        // reads the coefficients stepFly just used
    if (!this.quick) for (let i = 1, n = this.bodies.length; i < n; i++) this.stepOther(this.bodies[i], h);
    this.sequence();
    this.contact(b);
    this.record(); this.track();
    if (!this.quick) while (this.nextSample <= this.t) this.sample(this.nextSample);
    this.checkEnd();
  }

  private speedOf(b: Rb): number { return hypot(b.v[0], b.v[1], b.v[2]); }

  private chooseStep(): number {
    const b = this.b0;
    // very long burns (end-burners) get longer steps; attitude is sub-stepped anyway. Sat on the pad, only the motor changes.
    if (this.burning) { const tb = this.motors[this.stage].curve.burnTime; const base = 1 / 400; return b.mode === 'rail' && !this.moved && this.t > 0.5 ? clamp(tb / 1000, base, 0.1) : clamp(tb / 6000, base, 0.01); }
    if (b.mode === 'rest') return 0.05;
    if (b.mode === 'topple' || b.mode === 'rail') return 0.01;
    const hag = max(0, this.rec[F.hag]), v = this.speedOf(b), q = this.rec[F.q];
    let h: number;
    if (b.mode === 'hang') h = (b.dMain && b.inflMain < 1) || (b.dDrogue && b.inflDrogue < 1) ? 0.01 : 0.04;
    else h = q > 200 ? 0.01 : q > 2 ? 0.02 : 0.1;
    if (this.air.density < 1e-9) h = clamp(hag / 4000, 0.02, 1);
    if (this.sepT < Infinity) h = min(h, max(1 / 400, this.sepT - this.t));
    return clamp(min(h, hag / (3 * v + 1)), 0.0025, 1);
  }

  private updateMotor(h: number): void {
    this.thrust = this.pc = this.mdot = 0;
    if (!this.burning) return;
    const M = this.motors[this.stage], tau = this.t - this.ignT + h / 2, c = M.curve;
    if (tau >= c.burnTime || !M.ok) { this.left[this.stage] = 0; this.burnout(); return; }
    const i = (this.hint = curveIndex(c.t, tau, this.hint)), f = clamp((tau - c.t[i]) / max(1e-9, c.t[i + 1] - c.t[i]), 0, 1);
    this.pc = lerp(c.pressure[i], c.pressure[i + 1], f);
    if (this.pc >= c.burstPressure) {
      const P = (c.burstPressure / 1e6).toFixed(1);
      this.fire('motorBurst', `Motor burst. The casing gave way at ${P} MPa. A thicker wall or a wider throat would have held.`);
      this.thrust = this.pc = 0; this.breakUp('motorBurst'); return;
    }
    const pa = this.air.pressure;
    // the curve bottoms out at pad pressure once the grain is gone, so fade the thrust with the last sample
    this.thrust = thrustAt(M.nozzle, this.pc, pa) * M.count * (i >= c.t.length - 2 ? 1 - f : 1);
    this.left[this.stage] = max(0, lerp(c.mass[i], c.mass[i + 1], f)) * M.count;
    this.mdot = (max(0, c.mass[i] - c.mass[i + 1]) / max(1e-9, c.t[i + 1] - c.t[i])) * M.count;
  }

  /** the motor stops, by burnout or by accident: bank the speed budget so far */
  private cutMotor(): void {
    if (this.burning) { this.burnTotal += this.t - this.ignT; this.lastBurnout = this.t; }
    this.burning = false;
    const S = this.sum; S.idealDeltaV = this.ideal; S.gravityLoss = this.lossG; S.dragLoss = this.lossD; S.burnTime = this.burnTotal;
  }
  private burnout(): void {
    this.cutMotor();
    if (this.b0.mode !== 'rail' && this.b0.alive) this.fire('burnout', this.stage < this.n - 1 ? `Stage ${this.stage + 1} is spent.` : `Burnout at ${Math.round(this.speedOf(this.b0))} m/s. From here it coasts.`);
    if (this.stage < this.n - 1 && this.b0.mode === 'fly' && this.b0.alive) this.sepT = this.t + max(0, fin(this.design.stages[this.stage + 1].ignitionDelay));
    else if (this.b0.mode === 'rail' && this.s <= 1e-6) this.padFailure();
  }
  private padFailure(): void {
    if (this.outcome) return;
    this.outcome = 'padFailure';
    this.fire('impact', this.motors[0].ok ? 'It never left the pad: the thrust was less than the weight.' : 'Nothing happened. Fill the motor with propellant first.');
    this.endT = this.t + 2; this.b0.mode = 'rest'; this.b0.landed = true;
  }

  private separate(): void {
    const b = this.b0, i = this.stage, old = b.veh!;
    this.sepT = Infinity;
    const spent = new Vehicle(this.design, [i], false, old.finless), rest = new Vehicle(this.design, old.stages.slice(1), true, old.finless);
    const s = new Rb(this.nextId++, 'spentStage', spent, spent.length, spent.refD / 2, [i], false);
    // where the pieces sit in the old body
    const org: Vec3 = [b.r[0] - b.u[0] * b.ms.cg, b.r[1] - b.u[1] * b.ms.cg, b.r[2] - b.u[2] * b.ms.cg];
    const oldCg = b.ms.cg; spent.mass(this.left, s.ms); rest.mass(this.left, b.ms);
    const place = (o: Rb, y0: number, kick: number): void => {
      const y = y0 + o.ms.cg, l = y - oldCg, u = b.u, w = b.w;
      for (let k = 0; k < 3; k++) o.r[k] = org[k] + u[k] * y;
      const vx = b.v[0], vy = b.v[1], vz = b.v[2];
      o.v = [vx + (w[1] * u[2] - w[2] * u[1]) * l + u[0] * kick, vy + (w[2] * u[0] - w[0] * u[2]) * l + u[1] * kick, vz + (w[0] * u[1] - w[1] * u[0]) * l + u[2] * kick];
    };
    const mt = s.ms.m + b.ms.m;
    place(s, 0, (-1.5 * b.ms.m) / mt);                                         // spring pushes them apart, momentum conserved
    s.u = [...b.u]; s.q = [...b.q]; s.p = b.p;
    const a = this.rng.next() * 2 * PI;                                       // and it never pushes perfectly straight
    s.w = [b.w[0] + cos(a) * 0.35 * b.u[1], b.w[1], b.w[2] + sin(a) * 0.35 * b.u[1]]; this.perp(s);
    place(b, old.length - rest.length, (1.5 * s.ms.m) / mt);
    b.veh = rest; b.length = rest.length; b.radius = rest.refD / 2; b.out.stages = rest.stages; b.out.length = rest.length; b.out.radius = b.radius;
    this.setFlutter(rest); s.save(); b.save(); s.mode = 'fly';
    this.bodies.push(s); this.stage++; this.integ = [0, 0, 0];
    this.fire('separation', `Stage ${i + 1} falls away.`, s);
    this.burning = true; this.ignT = this.t; this.hint = 0;
    if (this.motors[this.stage].ok) this.fire('stageIgnition', `Stage ${this.stage + 1} lights.`);
  }
  private perp(b: Rb): void { const k = b.w[0] * b.u[0] + b.w[1] * b.u[1] + b.w[2] * b.u[2]; for (let i = 0; i < 3; i++) b.w[i] -= k * b.u[i]; }

  private sequence(): void {
    const b = this.b0;
    if (!b.alive || this.touched || b.mode === 'rail') return;
    if (this.t >= this.sepT - 1e-9) this.separate();
    const vs = b.v[1], alt = this.altitude(), hag = this.rec[F.hag];
    if (this.seen.has('railExit')) {
      const M = this.air.sound > 0 && this.air.density > 0 ? this.relSpeed(b) / this.air.sound : 0;
      if (M >= 1 && vs > 0) this.once('mach1', 'Mach 1. Shock waves form and drag jumps.');
      const q = this.rec[F.q];
      if (vs > 0 && this.sum.maxQ > 400 && q < 0.93 * this.sum.maxQ) this.once('maxQ', `Max Q: ${(this.sum.maxQ / 1000).toFixed(this.sum.maxQ < 10000 ? 1 : 0)} kPa of air pressure at its worst. The hard part is over.`);
      if (this.site.body === 'earth' && alt + this.site.elevation >= 100000) this.once('karman', 'Past 100 km. This is space.');
    }
    if (vs < 0 && !this.burning && this.apogeeT === Infinity) { this.apogeeT = this.t; this.fire('apogee', `Apogee: ${fmtHeight(max(0, alt))}. For a moment it is weightless.`); }
    // recovery is armed once nothing is left to light
    if (this.apogeeT < Infinity && !this.burning && this.sepT === Infinity && vs < 0) {
      const R = this.design.recovery, ready = this.t >= this.apogeeT + max(0, fin(R.drogueDelay)), low = hag <= max(0, fin(R.mainAltitude));
      const vacuum = !this.site.atmosphere;
      if (R.main && !this.mainTried && (this.hands ? this.pulled : ready && low)) {
        this.mainTried = true; b.dMain = max(0.01, fin(R.main.diameter)); b.cdsMain = chuteCdS(R.main); b.inflMain = 0; b.mode = 'hang';
        this.fire('main', vacuum ? 'The main parachute is out, but there is no air to fill it.' : 'Main parachute out.');
      } else if (ready && R.drogue && !this.drogueTried && !this.mainTried) {
        this.drogueTried = true; b.dDrogue = max(0.01, fin(R.drogue.diameter)); b.cdsDrogue = chuteCdS(R.drogue); b.inflDrogue = 0; b.mode = 'hang';
        this.fire('drogue', vacuum ? 'The drogue is out, but with no air it just trails along.' : 'Drogue out. It keeps the fall steady and quick.');
      }
    }
  }

  private relSpeed(b: Rb): number { const w = this.wind.v; return hypot(b.v[0] - w[0], b.v[1] - w[1], b.v[2] - w[2]); }

  /* ---------- on the rail ---------- */
  private placeOnRail(): void { const b = this.b0; for (let i = 0; i < 3; i++) { b.r[i] = this.base[i] + b.u[i] * (this.s + b.ms.cg); b.v[i] = b.u[i] * this.vsRail; } }
  private stepRail(h: number): void {
    const b = this.b0, veh = b.veh!; veh.mass(this.left, b.ms);
    const V = abs(this.vsRail), a = this.air, M = a.density > 0 ? V / a.sound : 0;
    veh.setMach(M); this.cd = a.density > 0 && V > 0 ? veh.cd(M, (a.density * V) / a.viscosity, this.burning) : veh.cdPressure;
    const D = 0.5 * a.density * V * this.vsRail * veh.Aref * this.cd, g = gravityOf(this.site, b.r[1]);
    let acc = (this.thrust - D) / b.ms.m - g * b.u[1];
    if (this.s <= 0 && acc <= 0) { acc = 0; this.vsRail = 0; this.s = 0; }
    else {
      this.s += this.vsRail * h + 0.5 * acc * h * h; this.vsRail += acc * h;
      if (this.s <= 0) { this.s = 0; this.vsRail = 0; }
    }
    if (this.s > 0.002 && !this.moved) { this.moved = true; this.fire('liftoff', 'Lift-off.'); }
    this.acc = abs(acc);
    for (let i = 0; i < 3; i++) { this.fT[i] = b.u[i] * this.thrust; this.fA[i] = -b.u[i] * D; }
    this.wind.update(0, V, h); this.alpha = 0;
    if (this.moved) this.losses(h, g);
    this.placeOnRail();
    if (this.s >= max(0.05, fin(this.launch.railLength, 1))) {
      b.mode = 'fly'; this.sum.railExitVelocity = this.vsRail;
      this.fire('railExit', `Off the rail at ${this.vsRail.toFixed(0)} m/s.${this.vsRail < 13 && this.site.atmosphere ? ' That is slow: the wind can push it about.' : ''}`);
      if (!this.burning && this.stage < this.n - 1) this.sepT = this.lastBurnout + max(0, fin(this.design.stages[this.stage + 1].ignitionDelay));
    } else if (!this.burning && this.s <= 0) this.padFailure();
  }
  private losses(h: number, g: number): void {
    const v = this.b0.v, V = hypot(v[0], v[1], v[2]), m = this.b0.ms.m;
    if (!(V > 1e-3)) return;
    this.ideal += (this.thrust / m) * h; this.lossG += ((g * v[1]) / V) * h;
    this.lossD -= ((this.fA[0] * v[0] + this.fA[1] * v[1] + this.fA[2] * v[2]) / (V * m)) * h;
  }

  /* ---------- free flight ---------- */
  private deriv(s: Float64Array, o: Float64Array): void {
    const c = this.c, ux = s[6], uy = s[7], uz = s[8], wx = s[9], wy = s[10], wz = s[11], vx = s[3], vy = s[4], vz = s[5];
    const rx = vx - c.wx, ry = vy - c.wy, rz = vz - c.wz;
    const va = rx * ux + ry * uy + rz * uz, V2 = rx * rx + ry * ry + rz * rz;
    let fx = 0, fy = 0, fz = 0, mx = 0, my = 0, mz = 0;
    if (c.ha > 0 && V2 > 1e-8) {
      const V = sqrt(V2), ava = abs(va);
      const D = c.ha * c.cd * va * ava * (va < 0 ? 1.3 : 1);
      fx = -D * ux; fy = -D * uy; fz = -D * uz;
      const ex = wy * uz - wz * uy, ey = wz * ux - wx * uz, ez = wx * uy - wy * ux;          // w x u
      const lx0 = rx - va * ux, ly0 = ry - va * uy, lz0 = rz - va * uz;
      for (let k = -2; k < c.nf; k++) {                                                    // -2 nose+cones, -1 body cross-flow, then fins
        const l = k === -2 ? c.lB : k === -1 ? c.lc : c.lf[k];
        const lx = lx0 + ex * l, ly = ly0 + ey * l, lz = lz0 + ez * l, vn = sqrt(lx * lx + ly * ly + lz * lz);
        let K: number;
        if (k === -2) K = c.cnB * va;
        else if (k === -1) K = c.kc * vn;
        else {
          const sn = vn / sqrt(vn * vn + va * va + 1e-12);                                   // fins stall past ~14 degrees
          const st = sn < 0.24 ? 1 : sn > 0.6 ? 0.25 : 1 - ((sn - 0.24) / 0.36) * 0.75;
          K = c.cf[k] * ava * st + c.kf[k] * vn;
        }
        K *= -c.ha; const nx = K * lx, ny = K * ly, nz = K * lz;
        fx += nx; fy += ny; fz += nz;
        mx += l * (uy * nz - uz * ny); my += l * (uz * nx - ux * nz); mz += l * (ux * ny - uy * nx);
      }
      const W = sqrt(wx * wx + wy * wy + wz * wz), dm = c.ha * (c.damp * W + c.lin * V);
      mx -= dm * wx; my -= dm * wy; mz -= dm * wz;
    }
    if (c.store) { this.fA[0] = fx; this.fA[1] = fy; this.fA[2] = fz; this.alpha = V2 > 0.25 && c.ha > 0 ? Math.acos(clamp(va / sqrt(V2), -1, 1)) : 0; }
    if (c.T > 0) {
      fx += c.T * (ux + c.tx); fy += c.T * (uy + c.ty); fz += c.T * (uz + c.tz);
      const l = -c.cg * c.T;                                                              // nozzle sits cg metres behind the CG
      mx += l * (uy * c.tz - uz * c.ty); my += l * (uz * c.tx - ux * c.tz); mz += l * (ux * c.ty - uy * c.tx);
      mx -= c.jet * wx; my -= c.jet * wy; mz -= c.jet * wz;
    }
    const vh2 = vx * vx + vz * vz, R = c.rad + s[1];
    o[0] = vx; o[1] = vy; o[2] = vz;
    o[3] = fx / c.m - (vy * vx) / R; o[4] = fy / c.m - c.g + vh2 / R; o[5] = fz / c.m - (vy * vz) / R;   // round-planet terms
    o[6] = wy * uz - wz * uy; o[7] = wz * ux - wx * uz; o[8] = wx * uy - wy * ux;
    // It dw/dt = M - Ia p (w x u), and w x u is du/dt
    const J = c.Ia * c.p, mu = mx * ux + my * uy + mz * uz;
    o[9] = (mx - mu * ux - J * o[6]) / c.It; o[10] = (my - mu * uy - J * o[7]) / c.It; o[11] = (mz - mu * uz - J * o[8]) / c.It;
  }

  private aeroCoefs(b: Rb): void {
    const veh = b.veh, c = this.c, a = b === this.b0 ? this.air : this.air2;
    if (!veh) return;
    veh.mass(b === this.b0 ? this.left : ZERO, b.ms);
    const w = b === this.b0 ? this.wind.v : this.wind2.v;
    const V = hypot(b.v[0] - w[0], b.v[1] - w[1], b.v[2] - w[2]), M = a.density > 0 ? V / a.sound : 0;
    veh.setMach(M);
    const cg = b.ms.cg;
    c.m = b.ms.m; c.It = b.ms.It; c.Ia = b.ms.Ia; c.cg = cg; c.g = gravityOf(this.site, b.r[1]); c.rad = this.site.radius + this.site.elevation;
    c.wx = w[0]; c.wy = w[1]; c.wz = w[2]; c.ha = 0.5 * a.density * veh.Aref;
    c.cd = a.density > 0 && V > 0.01 ? veh.cd(M, (a.density * V) / a.viscosity, b === this.b0 && this.burning) : veh.cdPressure + veh.cdBase;
    c.cnB = veh.cnBody; c.lB = veh.yBody - cg; c.kc = (1.15 * veh.plan) / veh.Aref; c.lc = veh.planY - cg;
    c.nf = veh.fins.length;
    for (let j = 0; j < c.nf; j++) { const f = veh.fins[j], g = f.g; c.cf[j] = veh.cnFin[j]; c.lf[j] = veh.yFin[j] - cg; c.kf[j] = (0.6 * g.n * (g.grid ? 0.5 : 1) * g.area) / veh.Aref; }
    c.damp = (veh.refD * veh.length ** 4 * 0.035) / veh.Aref; c.lin = 0.1 * veh.length ** 2;
    if (b === this.b0) this.cd = c.cd;
  }

  private stepFly(b: Rb, h: number, w: Vec3, main: boolean): void {
    const c = this.c; this.aeroCoefs(b); c.p = b.p;
    c.T = main ? this.thrust : 0; c.jet = main ? this.mdot * b.ms.cg * b.ms.cg : 0;
    // fastest rate the attitude can change at sets the number of sub-steps
    const V = hypot(b.v[0] - w[0], b.v[1] - w[1], b.v[2] - w[2]);
    let k = abs(c.cnB * c.lB), dmp = abs(c.cnB) * c.lB * c.lB + c.lin;
    for (let j = 0; j < c.nf; j++) { k += c.cf[j] * abs(c.lf[j]); dmp += (c.cf[j] + c.kf[j]) * c.lf[j] ** 2; }
    const W = hypot(b.w[0], b.w[1], b.w[2]);
    let rate = sqrt((c.ha * V * V * k) / c.It) + (c.ha * (V * dmp + 2 * W * c.damp)) / c.It + W + (c.Ia * abs(b.p)) / c.It + (c.ha * V * (c.cd + c.kc)) / c.m;
    const tvc = main && c.T > 0 && b.alive && this.design.control.type === 'tvc', C = this.design.control, auth = c.T > 0 ? (c.T * c.cg) / c.It : 0;
    const kp = tvc ? max(0, fin(C.kp)) : 0, kd = tvc ? max(0, fin(C.kd)) : 0, ki = tvc ? max(0, fin(C.ki)) : 0;
    if (tvc) rate += min(1500, auth * kd) + sqrt(auth * kp);
    const n = clamp(Math.ceil((rate * h) / 0.45), 1, 24), dt = h / n; if (main) this.work += n;
    const kGain = tvc ? min(1, 1 / max(1e-9, auth * (kd * dt + kp * dt * dt))) : 0;           // a digital controller cannot out-run its own clock
    if (rate * dt > 2.2) { const f = 2.2 / (rate * dt); c.ha *= f; }                          // absurdly light, huge-finned shapes: stay finite
    const q0 = b.q; if (c.T > 0) qRot(TMP, q0, this.mis[0], 0, this.mis[1]);
    const s0 = this.s0, s1 = this.s1, [k1, k2, k3, k4] = this.kk;
    const ox = b.u[0], oy = b.u[1], oz = b.u[2];
    for (let i = 0; i < 3; i++) { s0[i] = b.r[i]; s0[3 + i] = b.v[i]; s0[6 + i] = b.u[i]; s0[9 + i] = b.w[i]; }
    for (let it = 0; it < n; it++) {
      if (c.T > 0) {
        c.tx = TMP[0]; c.ty = TMP[1]; c.tz = TMP[2];
        if (tvc) {
          const T = this.rail, ux = s0[6], uy = s0[7], uz = s0[8], G = this.gimbal, I = this.integ;
          const ex = uy * T[2] - uz * T[1], ey = uz * T[0] - ux * T[2], ez = ux * T[1] - uy * T[0];
          I[0] = clamp(I[0] + ex * dt, -0.3, 0.3); I[1] = clamp(I[1] + ey * dt, -0.3, 0.3); I[2] = clamp(I[2] + ez * dt, -0.3, 0.3);
          const cx = (kp * ex + ki * I[0] - kd * s0[9]) * kGain, cy = (kp * ey + ki * I[1] - kd * s0[10]) * kGain, cz = (kp * ez + ki * I[2] - kd * s0[11]) * kGain;
          let gx = uy * cz - uz * cy, gy = uz * cx - ux * cz, gz = ux * cy - uy * cx;
          const L = hypot(gx, gy, gz), mx = clamp(fin(C.maxAngle), 0, 0.5);
          if (L > mx) { gx *= mx / L; gy *= mx / L; gz *= mx / L; }
          G[0] = gx; G[1] = gy; G[2] = gz; c.tx += gx; c.ty += gy; c.tz += gz;
        }
      }
      c.store = main && it === 0; this.deriv(s0, k1); c.store = false;
      if (it === 0 && main) {
        this.acc = hypot(k1[3], k1[4], k1[5]);
        for (let i = 0; i < 3; i++) this.fT[i] = c.T * (s0[6 + i] + (i === 0 ? c.tx : i === 1 ? c.ty : c.tz));
      }
      for (let i = 0; i < 12; i++) s1[i] = s0[i] + 0.5 * dt * k1[i]; this.deriv(s1, k2);
      for (let i = 0; i < 12; i++) s1[i] = s0[i] + 0.5 * dt * k2[i]; this.deriv(s1, k3);
      for (let i = 0; i < 12; i++) s1[i] = s0[i] + dt * k3[i]; this.deriv(s1, k4);
      for (let i = 0; i < 12; i++) s0[i] += (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
      const l = hypot(s0[6], s0[7], s0[8]) || 1; s0[6] /= l; s0[7] /= l; s0[8] /= l;
      const d = s0[6] * s0[9] + s0[7] * s0[10] + s0[8] * s0[11]; s0[9] -= d * s0[6]; s0[10] -= d * s0[7]; s0[11] -= d * s0[8];
      const ww = hypot(s0[9], s0[10], s0[11]); if (ww > 120) { const f = 120 / ww; s0[9] *= f; s0[10] *= f; s0[11] *= f; }
    }
    if (main) { if (this.moved && (this.burning || this.sepT < Infinity)) this.losses(h, c.g); if (!tvc) this.gimbal[0] = this.gimbal[1] = this.gimbal[2] = 0; }
    // roll: canted fins drive it, roll damping limits it; both linear, so solve exactly
    const veh = b.veh!; let A = 0, B = 0;
    for (let j = 0; j < veh.fins.length; j++) {
      const f = veh.fins[j], rc = f.r + f.g.spanCentroid, cn = (veh.cnFin[j] / f.count) * f.g.n;
      A += cn * rc * clamp(f.cant, -0.35, 0.35); B += cn * rc * rc;
    }
    if (c.ha > 0 && B > 0) { const va = abs((b.v[0] - w[0]) * ox + (b.v[1] - w[1]) * oy + (b.v[2] - w[2]) * oz), pe = (A * va) / B; b.p = pe + (b.p - pe) * exp((-c.ha * va * B * h) / b.ms.Ia); }
    for (let i = 0; i < 3; i++) { b.r[i] = s0[i]; b.v[i] = s0[3 + i]; b.u[i] = s0[6 + i]; b.w[i] = s0[9 + i]; }
    this.turn(b, ox, oy, oz, b.p * h);
  }
  /** swings the quaternion from the old axis to b.u, then rolls it */
  private turn(b: Rb, ox: number, oy: number, oz: number, roll: number): void {
    qFromTo(Q1, ox, oy, oz, b.u[0], b.u[1], b.u[2]); qMulInto(Q2, Q1, b.q);
    if (roll !== 0) { const a = (roll % (2 * PI)) / 2, s = sin(a); Q1[0] = b.u[0] * s; Q1[1] = b.u[1] * s; Q1[2] = b.u[2] * s; Q1[3] = cos(a); qMulInto(b.q, Q1, Q2); }
    else for (let i = 0; i < 4; i++) b.q[i] = Q2[i];
    qNorm(b.q);
    qRot(TM2, b.q, 0, 1, 0);                                                  // stop round-off creeping in between axis and quaternion
    if (abs(TM2[0] - b.u[0]) + abs(TM2[1] - b.u[1]) + abs(TM2[2] - b.u[2]) > 1e-6) { qFromTo(Q1, TM2[0], TM2[1], TM2[2], b.u[0], b.u[1], b.u[2]); qMulInto(Q2, Q1, b.q); for (let i = 0; i < 4; i++) b.q[i] = Q2[i]; qNorm(b.q); }
  }

  /* ---------- under a parachute ---------- */
  private stepHang(b: Rb, h: number): void {
    const veh = b.veh!, a = this.air, w = this.wind.v; veh.mass(this.left, b.ms);
    const m = b.ms.m, g = gravityOf(this.site, b.r[1]);
    let rx = b.v[0] - w[0], ry = b.v[1] - w[1], rz = b.v[2] - w[2];
    const V = max(1e-6, hypot(rx, ry, rz)), q = 0.5 * a.density * V * V;
    const fill = a.density > 1e-6 ? V / 8 : 0;                                 // a canopy fills in about eight diameters of travel
    if (b.dDrogue) b.inflDrogue = min(1, b.inflDrogue + (fill / b.dDrogue) * h);
    if (b.dMain) b.inflMain = min(1, b.inflMain + (fill / b.dMain) * h);
    if (b.dMain && b.inflMain > 0.25 && q > chuteRipQ(b.dMain)) this.rip(b, 'main', V);
    else if (b.dDrogue && b.inflDrogue > 0.25 && q > chuteRipQ(b.dDrogue)) this.rip(b, 'drogue', V);
    const cds = b.cdsDrogue * b.inflDrogue ** 2 * (1 - b.inflMain) + b.cdsMain * b.inflMain ** 2;
    const M = a.density > 0 ? V / a.sound : 0; veh.setMach(min(M, 3));
    const ca = 0.5 * veh.Aref * (0.8 + 0.6 * veh.plan / veh.Aref * (1 - abs((rx * b.u[0] + ry * b.u[1] + rz * b.u[2]) / V)));
    const k = (a.density * (0.5 * cds + ca)) / m;
    const vh2 = b.v[0] ** 2 + b.v[2] ** 2, gn = g - vh2 / (this.site.radius + b.r[1]); ry -= gn * h;
    const V1 = hypot(rx, ry, rz), f = dragStep(k, V1, h), dv = 1 - f;          // implicit drag: steady at any size of canopy
    const ax = (-rx * dv) / h, ay = (-ry * dv) / h, az = (-rz * dv) / h, T = m * hypot(ax, ay, az);
    rx *= f; ry *= f; rz *= f;
    b.v[0] = rx + w[0]; b.v[1] = ry + w[1]; b.v[2] = rz + w[2];
    for (let i = 0; i < 3; i++) b.r[i] += b.v[i] * h;
    const kd = 1 - exp(-4 * h);
    if (a.density > 1e-6) { const n = -1 / max(1e-9, V1 * f); b.dir[0] += (rx * n - b.dir[0]) * kd; b.dir[1] += (ry * n - b.dir[1]) * kd; b.dir[2] += (rz * n - b.dir[2]) * kd; const l = hypot(...b.dir) || 1; for (let i = 0; i < 3; i++) b.dir[i] /= l; }
    // hangs from its forward end like a pendulum
    const arm = max(0.05, b.length - b.ms.cg), wn2 = min(120, (T * arm) / b.ms.It), D = b.dir, u = b.u, ox = u[0], oy = u[1], oz = u[2];
    const tx = u[1] * D[2] - u[2] * D[1], ty = u[2] * D[0] - u[0] * D[2], tz = u[0] * D[1] - u[1] * D[0], z = 1 / (1 + 0.36 * sqrt(wn2) * h);
    b.w[0] = (b.w[0] + tx * wn2 * h) * z; b.w[1] = (b.w[1] + ty * wn2 * h) * z; b.w[2] = (b.w[2] + tz * wn2 * h) * z; this.perp(b);
    const W = hypot(b.w[0], b.w[1], b.w[2]); if (W * h > 0.4) { const s = 0.4 / (W * h); b.w[0] *= s; b.w[1] *= s; b.w[2] *= s; }
    u[0] = ox + (b.w[1] * oz - b.w[2] * oy) * h; u[1] = oy + (b.w[2] * ox - b.w[0] * oz) * h; u[2] = oz + (b.w[0] * oy - b.w[1] * ox) * h;
    const l = hypot(u[0], u[1], u[2]) || 1; u[0] /= l; u[1] /= l; u[2] /= l; b.p *= exp(-0.5 * h); this.perp(b);
    this.turn(b, ox, oy, oz, b.p * h);
    this.fA[0] = m * ax; this.fA[1] = m * ay; this.fA[2] = m * az; this.fT[0] = this.fT[1] = this.fT[2] = 0;
    this.acc = hypot(ax, ay - g, az); this.cd = (cds + 2 * ca) / veh.Aref; this.alpha = 0;
  }
  private rip(b: Rb, which: 'main' | 'drogue', V: number): void {
    this.fire('chuteFail', `The ${which === 'main' ? 'main parachute' : 'drogue'} tore open at ${Math.round(V)} m/s. ${which === 'main' ? 'A drogue slows things down first.' : 'Let it out nearer the top, when the rocket is slow.'}`);
    if (which === 'main') { b.dMain = b.cdsMain = b.inflMain = 0; } else { b.dDrogue = b.cdsDrogue = b.inflDrogue = 0; }
    if (!b.dMain && !b.dDrogue) b.mode = 'fly';
  }

  /* ---------- breaking things ---------- */
  private structure(h: number): void {
    const b = this.b0, veh = b.veh!, a = this.air, c = this.c, V = this.relSpeed(b), q = 0.5 * a.density * V * V, wallA = 2 * PI * veh.wallR * veh.wall;
    const mat = MATERIALS[veh.bodyMaterial], buckle = min(mat.yield, (0.25 * mat.E * veh.wall) / veh.wallR);
    if (this.thrust / wallA > buckle && this.burning) { this.fire('breakup', 'The airframe crumpled under its own thrust. It needs a thicker or stronger wall.'); this.breakUp('shredded'); return; }
    if (q < 50) return;
    let vf = Infinity; for (const C of this.flutterC) vf = min(vf, a.sound * sqrt(C / a.pressure));
    const sa = sin(this.alpha), stall = sa < 0.24 ? 1 : 0.6;
    if (V > vf) {
      if (this.flutterTime === 0) this.once('flutter', `The fins are fluttering at ${Math.round(V)} m/s. Thicker or shorter fins would stay stiff.`);
      this.flutterTime += h * (V / vf) ** 2;
      if (this.flutterTime > 0.25) { this.shred('The fins shook themselves off.'); return; }
    }
    for (let j = 0; j < veh.fins.length; j++) {
      const f = veh.fins[j], g = f.g; if (g.grid) continue;
      const load = (q * veh.Aref * c.cf[j] * sa * stall) / (f.count * 1.2), stress = (6 * load * g.spanCentroid) / (g.cr * g.t * g.t);
      if (stress > MATERIALS[f.design.material].yield) { this.shred('The air tore the fins off as it swung sideways.'); return; }
    }
    // bending: the nose is pushed one way, the inertia of the body resists
    const nose = q * veh.Aref * (c.cnB * sa * abs(cos(this.alpha)) + 0.45 * c.kc * sa * sa) * 0.35 * veh.length;
    if (nose / (PI * veh.wallR * veh.wallR * veh.wall) + this.thrust / wallA > buckle) { this.fire('breakup', 'The airframe folded in half: too much air pressure while flying sideways.'); this.breakUp('shredded'); }
  }
  private shred(text: string): void {
    const b = this.b0, old = b.veh!; this.outcome = 'shredded'; this.fire('breakup', text);
    for (const f of old.fins) for (let k = 0; k < min(4, f.g.n); k++) this.fragment(f.rootLE - f.g.cr / 2, max(0.02, f.g.mac), 0.5 * f.g.s, f.r + f.g.s / 2, (k / f.g.n) * 2 * PI, 12);
    b.veh = new Vehicle(this.design, old.stages, true, true); this.setFlutter(b.veh);
  }
  /** a loose piece starting at height y up the body, thrown outwards */
  private fragment(y: number, L: number, R: number, out: number, ang: number, kick: number): void {
    const b = this.b0, f = new Rb(this.nextId++, 'fragment', null, L, max(0.005, R), [], false), l = y - b.ms.cg;
    qRot(TMP, b.q, cos(ang), 0, sin(ang));
    const k = kick * (0.4 + this.rng.next());
    for (let i = 0; i < 3; i++) { f.r[i] = b.r[i] + b.u[i] * l + TMP[i] * out; f.v[i] = b.v[i] + TMP[i] * k + this.rng.gauss() * kick * 0.25; f.w[i] = this.rng.gauss() * 9; f.u[i] = b.u[i]; }
    this.perp(f); f.q = [...b.q]; f.ms.cg = L / 2; f.ms.m = 1; f.mode = 'debris'; f.p = this.rng.gauss() * 6;
    f.age = 0.003 + this.rng.next() * 0.02;                                    // drag per unit mass
    f.save(); this.bodies.push(f);
  }
  private breakUp(o: FlightOutcome): void {
    const b = this.b0;
    if (!b.alive) return;
    this.outcome = this.outcome ?? o; if (o === 'motorBurst') this.outcome = o;
    const L = b.length, n = 7;
    for (let i = 0; i < n; i++) this.fragment(((i + 0.5) / n) * L, max(0.04, (L / n) * (0.6 + this.rng.next() * 0.5)), b.radius * 0.8, b.radius * 0.5, this.rng.next() * 2 * PI, o === 'motorBurst' ? 14 : 7);
    b.alive = false; b.dMain = b.dDrogue = b.cdsMain = b.cdsDrogue = 0; if (this.burning) this.cutMotor(); this.thrust = 0; this.sepT = Infinity;
    if (b.mode === 'rail') { b.mode = 'rest'; b.landed = true; this.endT = this.t + 5; }
    else if (b.mode !== 'topple' && b.mode !== 'rest') { b.mode = 'fly'; if (b.veh && !b.veh.finless) { b.veh = new Vehicle(this.design, b.veh.stages, true, true); this.setFlutter(b.veh); } }
    this.sum.payloadSurvived = false;
  }

  /* ---------- the ground ---------- */
  private gy(x: number, z: number): number { return fin(this.groundAt(x, z), this.launch.position[1]); }
  private clearance(b: Rb): number {
    const l0 = b.ms.cg, up = b.u[1] >= 0, l = up ? -l0 : b.length - l0, side = b.radius * sqrt(max(0, 1 - b.u[1] * b.u[1]));
    const x = b.r[0] + b.u[0] * l, y = b.r[1] + b.u[1] * l - side, z = b.r[2] + b.u[2] * l;
    if (b === this.b0) {                                                       // terrain look-ups are not free: skip most of them when high
      if (this.t >= this.groundT || y - this.ground < 400) { this.ground = this.gy(x, z); this.groundT = this.t + 0.25; }
      return y - this.ground;
    }
    return y - (y > this.ground + 3000 ? this.ground : this.gy(x, z));
  }
  private contact(b: Rb): void {
    const c = this.clearance(b); this.rec[F.hag] = c;
    if ((b.mode !== 'fly' && b.mode !== 'hang') || c > 0) return;
    const V = this.speedOf(b), hung = b.mode === 'hang' && (b.inflMain > 0.3 || b.inflDrogue > 0.3), vI = hung ? abs(b.v[1]) : V, S = this.sum;
    this.touched = true; S.flightTime = this.t; S.landingSpeed = vI; S.drift = hypot(b.r[0] - this.base[0], b.r[2] - this.base[2]);
    if (this.burning) this.cutMotor(); this.thrust = 0; this.sepT = Infinity;
    if (!b.alive) { this.settle(b); this.endT = this.t + 4; return; }
    if (vI > HARD_LANDING) {
      this.outcome = this.outcome ?? 'crashed';
      this.fire('impact', this.site.id === 'moon' ? `It hit the Moon at ${Math.round(vI)} m/s. With no air, only an engine can slow you down.` : `It hit the ground at ${Math.round(vI)} m/s.`);
      this.breakUp('crashed'); this.settle(b); this.endT = this.t + 5;
    } else {
      const soft = vI <= SOFT_LANDING; this.outcome = this.outcome ?? (soft ? 'landed' : 'hardLanding');
      this.fire('touchdown', soft ? `Touchdown at ${vI.toFixed(1)} m/s, ${fmtHeight(S.drift)} from the pad.` : `A hard landing at ${vI.toFixed(1)} m/s. A bigger parachute would be kinder.`);
      this.startTopple(b);
    }
  }
  /** flat on the ground, at once (wreckage) */
  private settle(b: Rb): void { this.startTopple(b); b.theta = max(b.theta, 1.2); }
  private startTopple(b: Rb): void {
    b.nose = b.u[1] < 0; const s = b.nose ? -1 : 1, ex = b.u[0] * s, ez = b.u[2] * s, l = b.nose ? b.length - b.ms.cg : b.ms.cg;
    b.theta = Math.acos(clamp(b.u[1] * s, 0, 1)); const hh = hypot(ex, ez), vh = hypot(b.v[0], b.v[2]);
    if (hh > 0.02 || vh < 0.05) b.fall = hh > 1e-6 ? [ex / hh, 0, ez / hh] : [1, 0, 0]; else b.fall = [b.v[0] / vh, 0, b.v[2] / vh];
    b.pivot = [b.r[0] - ex * l, 0, b.r[2] - ez * l]; b.pivot[1] = this.gy(b.pivot[0], b.pivot[2]);
    const slide = b.v[0] * b.fall[0] + b.v[2] * b.fall[2];
    b.rate = clamp((slide * l) / (l * l + b.ms.It / b.ms.m), -3, 3); b.mode = 'topple'; b.age = 0;
    // upright, slow and with a wide enough stance: it stays standing
    // energy needed to tip over the edge of its feet, against the swing it lands with (feet skid, so not all of it counts)
    const feet = (b.veh ? b.veh.maxR : b.radius) * 0.7, k2 = l * l + b.ms.It / b.ms.m, lift = hypot(l, feet) - l;
    if (!b.nose && b.alive && !b.dMain && !b.dDrogue && b.theta < 0.7 * (feet / l) && 0.5 * k2 * (0.6 * b.rate) ** 2 < gravityOf(this.site, 0) * lift) b.age = -1;
    b.v = [0, 0, 0]; b.w = [0, 0, 0]; b.p = 0;
  }
  private stepTopple(b: Rb, h: number): void {
    const l = max(0.01, b.nose ? b.length - b.ms.cg : b.ms.cg), g = gravityOf(this.site, 0), I = b.ms.It / b.ms.m + l * l;
    if (b.age < 0) { b.theta *= exp(-6 * h); b.age -= h; if (b.age < -1.5) { b.theta = 0; this.rest(b); } }
    else { b.rate += (((g * l * sin(b.theta) + 0.02) / I) - 0.4 * b.rate) * h; b.theta += b.rate * h; b.age += h; }
    if (b.theta < 0) { b.theta = -b.theta; b.rate = -b.rate; b.fall = [-b.fall[0], 0, -b.fall[2]]; }
    // each end rests on whatever is widest there; stop when the far end arrives
    const fat = b.veh && !b.nose ? lerp(b.radius, b.veh.maxR, 0.7) : b.radius, thin = b.veh && b.nose ? lerp(b.radius, b.veh.maxR, 0.7) : b.radius;
    const L = b.length, base = b.pivot[1] + fat * sin(min(b.theta, PI / 2));
    const fx = b.pivot[0] + b.fall[0] * L * sin(b.theta), fz = b.pivot[2] + b.fall[2] * L * sin(b.theta);
    let e = PI / 2 - b.theta;
    if (b.age >= 0 && b.theta > 0.6) {
      const stop = Math.asin(clamp((this.gy(fx, fz) + thin - base) / L, -0.9, 0.9));
      if (e <= stop || b.age > 12) { e = stop; this.rest(b); }
    }
    const s = b.nose ? -1 : 1, ce = cos(e), ox = b.u[0], oy = b.u[1], oz = b.u[2];
    b.u[0] = s * b.fall[0] * ce; b.u[1] = s * sin(e); b.u[2] = s * b.fall[2] * ce;
    this.turn(b, ox, oy, oz, 0);
    b.r[0] = b.pivot[0] + b.fall[0] * ce * l; b.r[1] = base + sin(e) * l; b.r[2] = b.pivot[2] + b.fall[2] * ce * l;
    if (b === this.b0) { this.acc = 0; this.alpha = 0; this.fA[0] = this.fA[1] = this.fA[2] = this.fT[0] = this.fT[1] = this.fT[2] = 0; }
  }
  private rest(b: Rb): void { b.p = 0; b.mode = 'rest'; b.landed = true; b.v[0] = b.v[1] = b.v[2] = b.w[0] = b.w[1] = b.w[2] = 0; if (b === this.b0 && this.endT === Infinity) this.endT = this.t + 1.5; }

  private stepOther(b: Rb, h: number): void {
    if (b.mode === 'rest') return;
    if (b.mode === 'topple') { this.stepTopple(b, h); return; }
    airInto(this.site, b.r[1], fin(this.launch.weather.temperature), this.air2);
    this.wind2.update(b.r[1] - this.base[1], 1, h);
    if (b.mode === 'fly') {
      const n = clamp(Math.ceil(h / 0.02), 1, 6);
      for (let i = 0; i < n; i++) this.stepFly(b, h / n, this.wind2.v, false);
      if (this.clearance(b) <= 0) this.startTopple(b);
      return;
    }
    // loose fragments: drag, gravity, a spin and a couple of bounces
    const w = this.wind2.v, n = clamp(Math.ceil(h / 0.02), 1, 10), dt = h / n;
    for (let it = 0; it < n; it++) {
      const rx = b.v[0] - w[0], ry = b.v[1] - w[1], rz = b.v[2] - w[2], f = 1 / (1 + b.age * this.air2.density * hypot(rx, ry, rz) * dt);
      b.v[0] = rx * f + w[0]; b.v[1] = ry * f + w[1] - gravityOf(this.site, b.r[1]) * dt; b.v[2] = rz * f + w[2];
      const ox = b.u[0], oy = b.u[1], oz = b.u[2], W = hypot(b.w[0], b.w[1], b.w[2]), k = W * dt > 0.5 ? 0.5 / (W * dt) : 1;
      for (let i = 0; i < 3; i++) b.r[i] += b.v[i] * dt;
      b.u[0] += (b.w[1] * oz - b.w[2] * oy) * dt * k; b.u[1] += (b.w[2] * ox - b.w[0] * oz) * dt * k; b.u[2] += (b.w[0] * oy - b.w[1] * ox) * dt * k;
      const l = hypot(b.u[0], b.u[1], b.u[2]) || 1; b.u[0] /= l; b.u[1] /= l; b.u[2] /= l; this.perp(b); this.turn(b, ox, oy, oz, b.p * dt);
      const G = b.r[1] > this.ground + 3000 ? -1e9 : this.gy(b.r[0], b.r[2]) + b.radius;
      if (b.r[1] < G) {
        b.r[1] = G; b.bounces++;
        if (b.bounces > 3 || abs(b.v[1]) < 1.5) {                              // comes to rest lying down
          const hx = b.u[0], hz = b.u[2], hl = hypot(hx, hz), qx = b.u[0], qy = b.u[1], qz = b.u[2];
          b.u = hl > 1e-3 ? [hx / hl, 0, hz / hl] : [1, 0, 0]; this.turn(b, qx, qy, qz, 0); b.landed = true; this.rest(b); return;
        }
        b.v[1] = -b.v[1] * 0.3; b.v[0] *= 0.5; b.v[2] *= 0.5; b.p *= 0.5; for (let i = 0; i < 3; i++) b.w[i] *= 0.6;
      }
    }
  }

  /* ---------- bookkeeping ---------- */
  private track(): void {
    const S = this.sum, r = this.rec, b = this.b0;
    if (!this.touched && b.alive) {
      S.maxSpeed = max(S.maxSpeed, r[F.speed]); S.maxMach = max(S.maxMach, r[F.mach]); S.maxQ = max(S.maxQ, r[F.q]);
      if (this.moved) { S.maxGLoad = max(S.maxGLoad, r[F.gl]); if (this.apogeeT === Infinity) S.maxAccel = max(S.maxAccel, this.acc); }
    }
    if (!this.touched && r[F.alt] > this.maxAlt) { this.maxAlt = r[F.alt]; S.apogee = this.maxAlt; S.timeToApogee = this.t; }
  }
  private checkEnd(): void {
    const b = this.b0;
    if (!this.touched && b.mode === 'fly' && !this.burning && this.sepT === Infinity) {
      const alt = this.altitude();
      if (alt > 30000 && this.air.density < 1e-9 && b.v[1] > 0 && this.speedOf(b) > escapeSpeed(this.site.id, b.r[1])) { this.outcome = 'escaped'; if (this.endT === Infinity) this.endT = this.t + 30; }
    }
    if (this.t > MAX_TIME) { this.end(this.outcome ?? 'escaped'); return; }          // still circling after six hours: call it an orbit
    if (this.t < this.endT) return;
    if (this.t < this.endT + 6 && b.alive && this.bodies.some((o) => o !== b && o.mode !== 'rest') && this.outcome !== 'escaped') return;
    this.end(this.outcome ?? 'crashed');
  }
  private end(o: FlightOutcome): void {
    const S = this.sum; S.outcome = o; this._done = true;
    if (!S.flightTime) S.flightTime = this.t;
    if (!S.drift) S.drift = hypot(this.b0.r[0] - this.base[0], this.b0.r[2] - this.base[2]);
    const limit = this.design.payload.type === 'egg' ? 35 : this.design.payload.type === 'cubesat' ? 90 : 150;
    S.payloadSurvived = S.payloadSurvived && this.b0.alive && S.maxGLoad < limit && S.landingSpeed < (this.design.payload.type === 'egg' ? SOFT_LANDING : HARD_LANDING);
    for (const k of Object.keys(S) as (keyof FlightSummary)[]) if (typeof S[k] === 'number') (S as unknown as Record<string, number>)[k] = fin(S[k] as number);
    const T = this.telemetry; if (T.t[T.t.length - 1] < this.t - 1e-6) this.push(1);
  }

  private record(): void {
    const b = this.b0, r = this.rec, a = this.air, veh = b.veh!, w = this.wind.v, c = b.ms, v = b.v, u = b.u, hag = r[F.hag];
    const V = this.speedOf(b), rel = b.mode === 'rail' || b.mode === 'topple' || b.mode === 'rest' ? V : this.relSpeed(b), g = gravityOf(this.site, b.r[1]), M = a.density > 0 ? rel / a.sound : 0;
    const still = b.mode === 'rest' || b.mode === 'topple' || (b.mode === 'rail' && this.s <= 0);
    r[F.alt] = this.altitude(); r[F.hag] = max(0, hag); r[F.speed] = V; r[F.vs] = v[1]; r[F.mach] = M; r[F.acc] = still ? 0 : this.acc;
    r[F.gl] = still ? g / G0 : hypot(this.fA[0] + this.fT[0], this.fA[1] + this.fT[1], this.fA[2] + this.fT[2]) / (c.m * G0);
    if (b.mode === 'rail' && !still) r[F.gl] = hypot(r[F.gl], (g / G0) * sqrt(max(0, 1 - u[1] * u[1])));
    // split the air's force into drag (along the relative wind) and lift (across it)
    const rx = v[0] - w[0], ry = v[1] - w[1], rz = v[2] - w[2], R = hypot(rx, ry, rz), f = this.fA, rail = b.mode === 'rail';
    const dx = rail || R < 1e-6 ? u[0] : rx / R, dy = rail || R < 1e-6 ? u[1] : ry / R, dz = rail || R < 1e-6 ? u[2] : rz / R, along = still ? 0 : f[0] * dx + f[1] * dy + f[2] * dz;
    r[F.fD] = along * dx; r[F.fD + 1] = along * dy; r[F.fD + 2] = along * dz;
    for (let i = 0; i < 3; i++) { r[F.fT + i] = this.thrust > 0 ? this.fT[i] : 0; r[F.fL + i] = still ? 0 : f[i] - r[F.fD + i]; }
    r[F.fW] = 0; r[F.fW + 1] = -c.m * g; r[F.fW + 2] = 0;
    r[F.thrust] = this.thrust; r[F.drag] = max(0, -along); r[F.lift] = hypot(r[F.fL], r[F.fL + 1], r[F.fL + 2]); r[F.weight] = c.m * g; r[F.mass] = c.m;
    const mo = this.motors[this.stage], peak = mo.curve.peakThrust * mo.count; r[F.thr] = peak > 0 ? clamp(this.thrust / peak, 0, 1) : 0;
    if (this.gimbal[0] !== 0 || this.gimbal[2] !== 0) { Q1[0] = -b.q[0]; Q1[1] = -b.q[1]; Q1[2] = -b.q[2]; Q1[3] = b.q[3]; qRot(TM2, Q1, this.gimbal[0], this.gimbal[1], this.gimbal[2]); r[F.gx] = TM2[0]; r[F.gz] = TM2[2]; } else { r[F.gx] = r[F.gz] = 0; }
    r[F.pc] = this.pc || a.pressure; r[F.pa] = a.pressure; r[F.q] = 0.5 * a.density * rel * rel; r[F.rho] = a.density; r[F.a] = a.density > 0 ? a.sound : 0; r[F.T] = a.temperature;
    r[F.aoa] = b.mode === 'fly' ? this.alpha : 0; r[F.cg] = c.cg; const cp = veh.cp(); r[F.cp] = cp; r[F.stab] = (c.cg - cp) / veh.refD; r[F.cd] = this.cd;
    const m0 = mo.curve.propellantMass * mo.count; r[F.prop] = m0 > 0 ? clamp(this.left[this.stage] / m0, 0, 1) : 0;
    r[F.down] = hypot(b.r[0] - this.base[0], b.r[2] - this.base[2]); r[F.wx] = w[0]; r[F.wy] = w[1]; r[F.wz] = w[2]; r[F.g] = g;
    r[F.ox] = b.r[0] - u[0] * c.cg; r[F.oy] = b.r[1] - u[1] * c.cg; r[F.oz] = b.r[2] - u[2] * c.cg;
  }
  private f(i: number, k: number): number { return this.recP[i] + (this.rec[i] - this.recP[i]) * k; }

  private sample(ts: number): void { this.push(this.t > this.tp ? clamp((ts - this.tp) / (this.t - this.tp), 0, 1) : 1); this.nextSample = ts + this.stride; }
  private push(k: number): void {
    const T = this.telemetry, b = this.b0, p = this.launch.position;
    T.t.push(lerp(this.tp, this.t, k)); T.altitude.push(this.f(F.alt, k)); T.speed.push(this.f(F.speed, k)); T.verticalSpeed.push(this.f(F.vs, k)); T.acceleration.push(this.f(F.acc, k));
    T.gLoad.push(this.f(F.gl, k)); T.mach.push(this.f(F.mach, k)); T.thrust.push(this.f(F.thrust, k)); T.drag.push(this.f(F.drag, k)); T.mass.push(this.f(F.mass, k));
    T.dynamicPressure.push(this.f(F.q, k)); T.airDensity.push(this.f(F.rho, k)); T.aoa.push(this.f(F.aoa, k)); T.stability.push(this.f(F.stab, k)); T.cd.push(this.f(F.cd, k));
    T.x.push(this.f(F.ox, k) - fin(p[0])); T.y.push(this.f(F.oy, k) - fin(p[1])); T.z.push(this.f(F.oz, k) - fin(p[2]));
    blendQ(b, k, Q1); T.qx.push(Q1[0]); T.qy.push(Q1[1]); T.qz.push(Q1[2]); T.qw.push(Q1[3]);
    if (T.t.length > MAX_SAMPLES) {                                             // keep every other sample and carry on at half the rate
      for (const key of Object.keys(T) as (keyof Telemetry)[]) { const a = T[key]; if (Array.isArray(a)) { let j = 0; for (let i = 0; i < a.length; i += 2) a[j++] = a[i]; a.length = j; } }
      T.hz /= 2; this.stride *= 2;
    }
  }

  /** writes the blended state at time tt (between the last two internal steps) into the public snapshot */
  private publish(tt: number): void {
    const s = this.snapshot, k = this.t > this.tp ? clamp((tt - this.tp) / (this.t - this.tp), 0, 1) : 1, b = this.b0;
    s.t = tt; s.activeStage = this.stage;
    s.phase = !b.alive ? 'destroyed' : b.mode === 'rail' ? (this.moved ? 'rail' : 'pad') : b.landed || b.mode === 'topple' ? 'landed' : this.burning ? 'boost' : this.apogeeT < Infinity ? 'descent' : 'coast';
    s.altitude = this.f(F.alt, k); s.heightAboveGround = this.f(F.hag, k); s.speed = this.f(F.speed, k); s.verticalSpeed = this.f(F.vs, k); s.mach = this.f(F.mach, k);
    s.gLoad = this.f(F.gl, k); s.acceleration = this.f(F.acc, k); s.thrust = this.f(F.thrust, k); s.drag = this.f(F.drag, k); s.lift = this.f(F.lift, k); s.weight = this.f(F.weight, k); s.mass = this.f(F.mass, k);
    s.throttle = this.f(F.thr, k); s.gimbal[0] = this.f(F.gx, k); s.gimbal[1] = this.f(F.gz, k); s.chamberPressure = this.f(F.pc, k); s.ambientPressure = this.f(F.pa, k);
    s.dynamicPressure = this.f(F.q, k); s.airDensity = this.f(F.rho, k); s.soundSpeed = this.f(F.a, k); s.airTemperature = this.f(F.T, k); s.angleOfAttack = this.f(F.aoa, k);
    s.cg = this.f(F.cg, k); s.cp = this.f(F.cp, k); s.stability = this.f(F.stab, k); s.cd = this.f(F.cd, k); s.propellantFraction = this.f(F.prop, k); s.downrange = this.f(F.down, k); s.g = this.f(F.g, k);
    for (let i = 0; i < 3; i++) { s.wind[i] = this.f(F.wx + i, k); s.forces.thrust[i] = this.f(F.fT + i, k); s.forces.drag[i] = this.f(F.fD + i, k); s.forces.lift[i] = this.f(F.fL + i, k); s.forces.weight[i] = this.f(F.fW + i, k); }
    s.bodies.length = 0;
    for (const o of this.bodies) {
      const x = o.out, cg = lerp(o.pcg, o.ms.cg, k); blendQ(o, k, x.quat); qRot(TM2, x.quat, 0, 1, 0);
      for (let i = 0; i < 3; i++) { x.cg[i] = lerp(o.pr[i], o.r[i], k); x.origin[i] = x.cg[i] - TM2[i] * cg; x.vel[i] = lerp(o.pv[i], o.v[i], k); x.omega[i] = o.w[i] + o.u[i] * o.p; }
      x.alive = o.alive; x.landed = o.landed;
      if (o.dMain || o.dDrogue) {
        const main = o.dMain > 0, ch = x.chute ?? (x.chute = { kind: 'drogue', inflation: 0, diameter: 0, dir: [0, 1, 0] });
        ch.kind = main ? 'main' : 'drogue'; ch.inflation = (main ? o.inflMain : o.inflDrogue) * (o.landed ? 0.15 : 1); ch.diameter = main ? o.dMain : o.dDrogue;
        ch.dir[0] = o.dir[0]; ch.dir[1] = o.dir[1]; ch.dir[2] = o.dir[2];
      } else x.chute = null;
      s.bodies.push(x);
    }
  }
}
/** factor by which square-law drag (dv/dt = -k v^2) shrinks speed v over h, solved implicitly so it can never overshoot */
export function dragStep(k: number, v: number, h: number): number { const x = 4 * k * h * v; return x < 1e-9 ? 1 : (2 * (sqrt(1 + x) - 1)) / x; }
const ZERO = [0, 0, 0, 0, 0, 0], TMP: Vec3 = [0, 0, 0], TM2: Vec3 = [0, 0, 0], Q1: Quat = [0, 0, 0, 1], Q2: Quat = [0, 0, 0, 1];
function blendQ(b: Rb, k: number, o: Quat): void {
  const p = b.pq, q = b.q, s = p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3] < 0 ? -1 : 1;
  for (let i = 0; i < 4; i++) o[i] = p[i] + (s * q[i] - p[i]) * k;
  qNorm(o);
}
export const fmtHeight = (m: number): string => (m < 1000 ? `${Math.round(m)} m` : m < 10000 ? `${(m / 1000).toFixed(2)} km` : `${(m / 1000).toFixed(1)} km`);

export function createFlight(d: RocketDesign, launch: LaunchConfig, groundAt: (x: number, z: number) => number): Flight { return new Flight(d, launch, groundAt); }
