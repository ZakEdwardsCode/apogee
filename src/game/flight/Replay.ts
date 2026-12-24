/** Turns stored telemetry back into something the cameras, the plume and the model can follow. */
import * as THREE from 'three';
import type { BodyState, DesignAnalysis, FlightEvent, FlightRecord, SimSnapshot, Telemetry } from '@/core/types';
import { SITES } from '@/core/sites';

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion(), up = new THREE.Vector3(), side = new THREE.Vector3(), yAxis = new THREE.Vector3(0, 1, 0);
export class ReplayTape {
  readonly snapshot: SimSnapshot; private i = 0; private peak = 1; private last = 0; private stagesAt: { t: number; stage: number }[] = []; private chutes: FlightEvent[]; private wind: [number, number, number]; private lengths: number[];
  constructor(readonly flight: FlightRecord, readonly analysis: DesignAnalysis | null) {
    const tl = flight.telemetry, d = flight.design; for (const v of tl.thrust) this.peak = Math.max(this.peak, v);
    this.chutes = flight.events.filter((e) => e.bodyId === 0 && (e.type === 'drogue' || e.type === 'main')); let n = 0; for (const e of flight.events) if (e.type === 'separation') this.stagesAt.push({ t: e.t, stage: ++n });
    const w = flight.launch.weather; this.wind = [-Math.sin(w.windFrom) * w.windSpeed, 0, Math.cos(w.windFrom) * w.windSpeed]; if (!SITES[flight.launch.site].atmosphere) this.wind = [0, 0, 0];
    const all = d.stages.map((_, i) => i); this.lengths = all.map((i) => analysis?.stages[i]?.length ?? d.stages.slice(i).reduce((s, q) => s + q.body.length, 0) + d.nose.length);
    const z = (): [number, number, number] => [0, 0, 0]; const body: BodyState = { id: 0, kind: 'rocket', stages: all, hasNose: true, origin: z(), cg: z(), quat: [0, 0, 0, 1], vel: z(), omega: z(), alive: true, landed: false, chute: null, radius: Math.max(...d.stages.map((s) => s.body.diameter)) / 2, length: this.lengths[0] };
    this.snapshot = { t: 0, phase: 'pad', bodies: [body], activeStage: 0, altitude: 0, heightAboveGround: 0, speed: 0, verticalSpeed: 0, mach: 0, gLoad: 0, acceleration: 0, thrust: 0, drag: 0, lift: 0, weight: 0, mass: 0, throttle: 0, gimbal: [0, 0], chamberPressure: 5e6, ambientPressure: 1e5, dynamicPressure: 0, airDensity: 0, soundSpeed: 340, airTemperature: 288, angleOfAttack: 0, cg: 0, cp: 0, stability: 0, cd: 0, propellantFraction: 0, downrange: 0, wind: this.wind, g: SITES[flight.launch.site].g0, forces: { thrust: z(), drag: z(), lift: z(), weight: z() } };
    this.seek(0);
  }
  private index(tl: Telemetry, t: number): number { let i = this.i; const T = tl.t; if (i >= T.length - 1 || T[i] > t) i = 0; if (t - T[i] > 30 / tl.hz) { let a = i, b = T.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (T[m] <= t) a = m; else b = m; } i = a; } while (i < T.length - 2 && T[i + 1] <= t) i++; return (this.i = i); }
  /** the record stops soon after contact: let it finish falling over, and ride the swell if it came down in the sea */
  water: ((x: number, z: number) => boolean) | null = null;
  private recline(b: BodyState, since: number, groundAt: (x: number, z: number) => number): void {
    const wet = this.water?.(b.origin[0], b.origin[2]) ?? false; if (!b.chute && !wet) return; const k = THREE.MathUtils.smoothstep(since, 0.2, 2);
    up.set(0, 1, 0).applyQuaternion(qa); const flat = side.set(up.x, 0, up.z); if (flat.lengthSq() < 1e-4) flat.set(1, 0, 0); flat.normalize(); if (wet) flat.y = Math.sin(this.swell * 1.25) * 0.05;
    qb.setFromUnitVectors(up, flat.normalize()); qa.premultiply(qc.identity().slerp(qb, k)).normalize(); if (wet) qa.multiply(qb.setFromAxisAngle(yAxis, Math.sin(this.swell * 0.8) * 0.12 * k)); qa.toArray(b.quat);
    const rest = groundAt(b.origin[0], b.origin[2]) + b.radius * (wet ? 0.35 : 1) + (wet ? Math.sin(this.swell * 1.6) * 0.035 : 0); b.origin[1] += (rest - b.origin[1]) * k; up.set(0, 1, 0).applyQuaternion(qa); for (let a = 0; a < 3; a++) b.cg[a] = b.origin[a] + up.getComponent(a) * b.length * 0.45;
  }
  /** seconds, for the bobbing */
  swell = 0;
  /** returns the events passed since the last call when time moved forwards */
  seek(t: number, groundAt?: (x: number, z: number) => number): FlightEvent[] {
    const tl = this.flight.telemetry, s = this.snapshot, b = s.bodies[0], i = this.index(tl, t), j = Math.min(i + 1, tl.t.length - 1), span = tl.t[j] - tl.t[i], k = span > 0 ? THREE.MathUtils.clamp((t - tl.t[i]) / span, 0, 1) : 0; const v = (a: number[]): number => a[i] + (a[j] - a[i]) * k, P = this.flight.launch.position;
    s.t = t; b.origin[0] = P[0] + v(tl.x); b.origin[1] = P[1] + v(tl.y); b.origin[2] = P[2] + v(tl.z); qa.set(tl.qx[i], tl.qy[i], tl.qz[i], tl.qw[i]).slerp(qb.set(tl.qx[j], tl.qy[j], tl.qz[j], tl.qw[j]), k); qa.normalize().toArray(b.quat);
    let stage = 0; for (const q of this.stagesAt) if (t >= q.t) stage = q.stage; s.activeStage = stage; b.stages = this.flight.design.stages.map((_, q) => q).slice(stage); b.length = this.lengths[Math.min(stage, this.lengths.length - 1)];
    const cg = this.analysis?.stages[stage]?.cg ?? b.length * 0.45; up.set(0, 1, 0).applyQuaternion(qa); for (let a = 0; a < 3; a++) b.cg[a] = b.origin[a] + up.getComponent(a) * cg; if (span > 0) { b.vel[0] = (tl.x[j] - tl.x[i]) / span; b.vel[1] = (tl.y[j] - tl.y[i]) / span; b.vel[2] = (tl.z[j] - tl.z[i]) / span; }
    s.altitude = v(tl.altitude); s.heightAboveGround = groundAt ? Math.max(0, b.origin[1] - groundAt(b.origin[0], b.origin[2])) : s.altitude; s.speed = v(tl.speed); s.verticalSpeed = v(tl.verticalSpeed); s.mach = v(tl.mach); s.gLoad = v(tl.gLoad); s.acceleration = v(tl.acceleration); s.thrust = v(tl.thrust); s.drag = v(tl.drag); s.mass = v(tl.mass); s.weight = s.mass * s.g; s.throttle = s.thrust / this.peak; s.dynamicPressure = v(tl.dynamicPressure); s.airDensity = v(tl.airDensity); s.ambientPressure = s.airDensity * 287 * 285; s.angleOfAttack = v(tl.aoa); s.stability = v(tl.stability); s.cd = v(tl.cd); s.cg = cg;
    s.downrange = Math.hypot(b.origin[0] - P[0], b.origin[2] - P[2]); const f = s.forces; for (let a = 0; a < 3; a++) { f.thrust[a] = up.getComponent(a) * s.thrust; f.drag[a] = s.speed > 0.1 ? -b.vel[a] / s.speed * s.drag : 0; } f.weight[1] = -s.weight;
    const top = this.flight.summary.timeToApogee, end = tl.t[tl.t.length - 1], down = this.flight.events.find((e) => e.bodyId === 0 && (e.type === 'touchdown' || e.type === 'impact'))?.t ?? end; const dead = this.flight.events.find((e) => e.bodyId === 0 && (e.type === 'breakup' || e.type === 'motorBurst'))?.t ?? Infinity;
    b.landed = t >= down - 0.01; b.alive = t < dead; s.phase = !b.alive ? 'destroyed' : b.landed ? 'landed' : s.thrust > 1 ? (s.speed < 0.2 ? 'pad' : 'boost') : t >= top ? 'descent' : t < 0.3 ? 'pad' : 'coast';
    let ch: FlightEvent | null = null; for (const e of this.chutes) if (t >= e.t) ch = e; const des = this.flight.design.recovery;
    if (ch) { const c = ch.type === 'main' ? des.main : des.drogue; const inf = THREE.MathUtils.smoothstep(t - ch.t, 0, 1.1) * (b.landed ? Math.max(0.15, 1 - (t - down)) : 1); const o = b.chute ?? (b.chute = { kind: 'main', inflation: 0, diameter: 1, dir: [0, 1, 0] }); o.kind = ch.type as 'main' | 'drogue'; o.diameter = c?.diameter ?? 1; o.inflation = inf; const w = up.set(this.wind[0] - b.vel[0], -b.vel[1], this.wind[2] - b.vel[2]); if (w.lengthSq() < 1 || w.y < 0.1) w.set(this.wind[0] * 0.2, 1, this.wind[2] * 0.2); w.normalize().toArray(o.dir); } else b.chute = null;
    if (b.landed && groundAt && b.alive) this.recline(b, t - down, groundAt);
    const out: FlightEvent[] = []; if (t > this.last && t - this.last < 3) for (const e of this.flight.events) if (e.t > this.last && e.t <= t) out.push(e); this.last = t; return out;
  }
}
