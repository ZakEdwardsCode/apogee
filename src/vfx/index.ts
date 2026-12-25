/** Everything that burns, smokes, billows or unfurls. Driven only by SimSnapshot and events. */
import * as THREE from 'three';
import type { FrameCtx, IEnvironment, IVfx, Quality } from '../core/contracts';
import { PROPELLANTS } from '../core/defaults';
import { get } from '../core/store';
import { SITES } from '../core/sites';
import type { BodyState, DesignAnalysis, FlightEvent, LaunchConfig, RocketDesign, SimSnapshot, SiteId } from '../core/types';
import { makeShards, makeWreck, type ShardSet } from '../rocket/fragments';
import { computeLayout, type Layout } from '../rocket/layout';
import { RocketModel } from '../rocket/model';
import { ForceArrows } from './arrows';
import { Chute } from './chute';
import { Plume } from './plume';
import { eddyGain, eddyX, eddyZ, Puffs, type Ground, type Lighting } from './puffs';
import { Ribbon } from './ribbon';
import { Sparks } from './sparks';

const BUDGET: Record<Quality, number> = { low: 1800, medium: 4000, high: 8000, ultra: 14000 };
interface Soil { c: [number, number, number]; amount: number; ballistic: boolean; humid: number; grit: [number, number, number] }
const SOIL: Record<SiteId, Soil> = {
  coast: { c: [0.86, 0.79, 0.66], amount: 0.8, ballistic: false, humid: 1, grit: [0.72, 0.62, 0.45] },
  desert: { c: [0.82, 0.66, 0.50], amount: 1.1, ballistic: false, humid: 0.12, grit: [0.6, 0.42, 0.28] },
  alpine: { c: [0.66, 0.62, 0.53], amount: 0.5, ballistic: false, humid: 0.7, grit: [0.24, 0.19, 0.12] },
  moon: { c: [0.66, 0.65, 0.64], amount: 1, ballistic: true, humid: 0, grit: [0.62, 0.61, 0.6] },
  mars: { c: [0.74, 0.43, 0.26], amount: 1, ballistic: true, humid: 0, grit: [0.78, 0.44, 0.27] },
};
const LIGHT: Record<SiteId, [string, number, string, string]> = { // sun colour, intensity, sky, bounce
  coast: ['#fff0dc', 4, '#8fb8ea', '#c9bfa0'], desert: ['#ffdcb0', 3.6, '#8aa9dd', '#c79a72'], alpine: ['#fff3e4', 4, '#86b0ec', '#8fa070'], moon: ['#ffffff', 4.6, '#0a0a0c', '#3a3938'], mars: ['#ffdfc0', 2.4, '#c79a78', '#a05a38'],
};
interface Shard { p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; w: THREE.Vector3; s: number; age: number; hot: number; fin: boolean; rest: boolean }

const rnd = (a = 1) => (Math.random() * 2 - 1) * a, R01 = Math.random;
const X = new THREE.Vector3(), Qt = new THREE.Quaternion(), M4 = new THREE.Matrix4(), S3 = new THREE.Vector3(), UPV = new THREE.Vector3(0, 1, 0);

export class Vfx implements IVfx {
  readonly group = new THREE.Group();
  /** resolves when the smoke atlas has loaded */
  readonly ready: Promise<void>;
  /** drawing-buffer height in CSS px, used for minimum on-screen sizes; defaults to the window */
  viewHeight = 0; viewWidth = 0;
  /** when a chute is out, hang the nose cone from the shock cord. Only turn on if the main model is told setStages(stages, false) while body.chute is set. */
  tetheredNose = false;
  /** also draw spent stages. Off by default because src/game/flight already moves a RocketModel for each of them; fragments are always drawn here. */
  drawStages = false;
  readonly light: Lighting = { sunDir: new THREE.Vector3(0.5, 0.75, 0.35).normalize(), sun: new THREE.Color(1, 1, 1), sky: new THREE.Color(), bounce: new THREE.Color(), firePos: new THREE.Vector3(), fire: new THREE.Color(0, 0, 0), fireR: 1, haze: null };
  readonly puffs: Puffs; readonly sparks: Sparks; readonly grit: Sparks; readonly plume = new Plume();
  private arrows = new ForceArrows(); private path: Ribbon; private far: Ribbon; private farWorld = new Float64Array(700 * 3); private farMeta = new Float64Array(700 * 3); // birth, r0, r1
  private boom = new THREE.PointLight('#ffb060', 0, 0, 2); private boomK = 0; private boomTau = 0.3;
  private flash: THREE.Mesh; private flashK = 0; private ring: THREE.Mesh; private ringT = 9; private ringR = 1; private cone: THREE.Mesh;
  private env: IEnvironment | null = null;
  private design: RocketDesign | null = null; private layout: Layout | null = null; private launch: LaunchConfig | null = null; private ground: Ground = () => 0; private y0 = 0; private soil = SOIL.coast; private origin = new THREE.Vector3();
  private noz: THREE.Vector3[] = []; private dir = new THREE.Vector3(0, -1, 0); private prev = new THREE.Vector3(); private hasPrev = false; private trailAcc = 0; private padAcc = 0; private farAcc = 0; private spacing = 0.3; private prevStage = -1;
  private chutes = new Map<number, { kind: string; c: Chute; nose: RocketModel | null }>(); private bodies = new Map<number, { obj: THREE.Object3D; dispose(): void; model: RocketModel | null }>();
  private shards: Shard[] = []; private shardSet: ShardSet | null = null; private shardMesh: THREE.InstancedMesh | null = null; private finMesh: THREE.InstancedMesh | null = null; private shardAcc = 0;
  private scorches: { m: THREE.Mesh; k: number; goal: number }[] = []; private smoulder: { p: THREE.Vector3; t: number; acc: number; s: number }[] = [];
  private forcesOn = false; private pathOn = false; private pathStep = 0.5; private quality: Quality = 'high'; private time = 0; private burnt = 0; private padSooty = 0; private wasThrust = false;

  constructor() {
    this.group.name = 'vfx';
    const blank = () => { const t = new THREE.DataTexture(new Uint8Array([200, 200, 0, 255]), 1, 1); t.needsUpdate = true; return t; };
    this.puffs = new Puffs(BUDGET.ultra, this.light, blank(), blank()); this.sparks = new Sparks(900, true); this.grit = new Sparks(2600, false);
    const base = import.meta.env.BASE_URL, load = (n: string, u: string) => new THREE.TextureLoader().loadAsync(`${base}assets/vfx/${n}.webp`).then((t) => { t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; this.puffs.uniforms[u].value = t; });
    this.ready = Promise.all([load('puff_a', 'tA'), load('puff_b', 'tB')]).then(() => undefined);
    this.path = new Ribbon(900, { minPx: 3, maxPx: 3, toneMapped: false, soft: false }); this.path.mesh.renderOrder = 70; this.far = new Ribbon(700, { minPx: 3.6, toneMapped: true, soft: true }); this.far.mesh.renderOrder = 18;
    const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...add, uniforms: { uK: { value: 0 }, uS: { value: 1 } }, vertexShader: 'varying vec2 u; uniform float uS; void main(){ u = position.xy; vec4 c = modelViewMatrix * vec4(0.,0.,0.,1.); c.xy += position.xy * uS; c.z += uS * .3; gl_Position = projectionMatrix * c; }', fragmentShader: 'varying vec2 u; uniform float uK; void main(){ float r = length(u); float g = exp(-r*r*14.) * 3. + pow(max(0.,1.-r),3.) * .35; gl_FragColor = vec4(vec3(1.,.78,.46) * g * uK, 0.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); this.flash.renderOrder = 25; this.flash.visible = false; this.flash.frustumCulled = false;
    this.ring = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), new THREE.ShaderMaterial({ ...add, uniforms: { uK: { value: 0 } }, vertexShader: 'varying float f; void main(){ vec4 m = modelViewMatrix * vec4(position,1.); f = 1. - abs(dot(normalize(m.xyz), normalize(normalMatrix * normal))); gl_Position = projectionMatrix * m; }', fragmentShader: 'varying float f; uniform float uK; void main(){ gl_FragColor = vec4(vec3(.85,.93,1.) * smoothstep(.55,.97,f) * smoothstep(1.,.985,f) * uK, 0.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); this.ring.renderOrder = 26; this.ring.visible = false; this.ring.frustumCulled = false;
    this.cone = this.makeVapourCone(); this.arrows.group.visible = false; this.path.mesh.visible = false;
    this.group.add(this.puffs.mesh, this.sparks.mesh, this.grit.mesh, this.plume.group, this.arrows.group, this.path.mesh, this.far.mesh, this.boom, this.flash, this.ring, this.cone);
    this.setSiteLight('coast');
  }
  /** optional but recommended: smoke then uses the real sun, shadows the sky colour and fades into the same haze */
  attachEnvironment(env: IEnvironment): void { this.env = env; if (env.haze?.glsl) { this.light.haze = env.haze; this.puffs.buildMaterial(); } }
  /** override sky fill and ground bounce (linear RGB radiance) */
  setAmbient(sky: THREE.Color, bounce: THREE.Color): void { this.light.sky.copy(sky); this.light.bounce.copy(bounce); }
  private setSiteLight(site: SiteId) { const [c, i, s, b] = LIGHT[site]; this.light.sun.set(c).multiplyScalar(i / Math.PI); this.light.sky.set(s).multiplyScalar(0.62); this.light.bounce.set(b).multiplyScalar(site === 'moon' ? 0.3 : 0.42); }

  begin(design: RocketDesign, analysis: DesignAnalysis, launch: LaunchConfig, groundAt: Ground): void {
    this.clear(); this.design = design; this.layout = computeLayout(design, analysis); this.launch = launch; this.ground = groundAt; this.soil = SOIL[launch.site]; this.setSiteLight(launch.site);
    this.origin.fromArray(launch.position); this.y0 = groundAt(this.origin.x, this.origin.z); this.path.mesh.position.copy(this.origin); this.far.mesh.position.copy(this.origin);
    const st0 = analysis.stages?.[0], peak = st0 ? st0.motor.peakThrust * design.stages[0].cluster : 100; this.arrows.reset(Math.max(peak, (analysis.massWet ?? 1) * SITES[launch.site].g0));
    const burn = (analysis.stages ?? []).reduce((a, s) => a + (s.motor?.burnTime ?? 1), 0), vmax = analysis.predicted?.maxSpeed ?? 200; this.burnPath = Math.max(30, burn * vmax * 0.55);
    this.shardSet = makeShards(design, 0); this.prevStage = -1;
  }
  private burnPath = 300;

  update(snap: SimSnapshot, ctx: FrameCtx, simDt: number): void {
    const cam = ctx.camera, h = this.viewHeight || (typeof innerHeight === 'number' ? innerHeight : 720), w = this.viewWidth || h * cam.aspect; this.time += simDt; cam.updateMatrixWorld(); const calm = (this.plume.calm = get().settings.reducedMotion);
    if (ctx.quality !== this.quality || this.puffs.size !== BUDGET[ctx.quality]) { this.quality = ctx.quality; this.puffs.setBudget(BUDGET[ctx.quality]); }
    const L = this.light; if (this.env) { L.sunDir.copy(this.env.sunDirection); L.sun.copy(this.env.sunLight.color).multiplyScalar(this.env.sunLight.intensity / Math.PI); }
    // particles already in the air move first; the ones born this frame are placed where they would be by its end
    const wind = snap.wind; this.puffs.step(simDt, wind, snap.g || 9.8, this.ground, this.y0); this.sparks.step(simDt, wind, snap.g || 9.8, this.ground); this.grit.step(simDt, wind, snap.g || 9.8, this.ground);
    if (this.design && this.layout) { this.thrust(snap, ctx, simDt, h); this.vapour(snap); this.syncBodies(snap, simDt); this.syncChutes(snap, simDt); this.tracePath(snap); }
    this.stepShards(simDt, snap); this.stepSmoulder(simDt, snap);
    // light of explosions
    this.boomK *= Math.exp(-ctx.dt * 0 - simDt / this.boomTau); this.boom.intensity = this.boomK * (calm ? 0.3 : 1); if (this.boomK > L.fire.r * 40) { L.firePos.copy(this.boom.position); L.fire.copy(this.boom.color).multiplyScalar(Math.min(6, this.boomK * 0.02)); L.fireR = this.ringR * 0.8; }
    this.flashK *= Math.exp(-simDt / 0.055); this.flash.visible = this.flashK > 0.01; (this.flash.material as THREE.ShaderMaterial).uniforms.uK.value = this.flashK * (calm ? 0.25 : 1);
    this.ringT += simDt; const rk = this.ringT / 0.45; this.ring.visible = rk < 1; if (rk < 1) { this.ring.scale.setScalar(this.ringR * (0.5 + 9 * Math.pow(rk, 0.7))); (this.ring.material as THREE.ShaderMaterial).uniforms.uK.value = (1 - rk) * (1 - rk) * 0.55 * Math.min(1, snap.airDensity * 2); }
    for (const s of this.scorches) { s.k += (s.goal - s.k) * Math.min(1, simDt * 3); (s.m.material as THREE.ShaderMaterial).uniforms.k.value = s.k; }
    this.puffs.write(cam, L, h); const sh = THREE.MathUtils.clamp(simDt, 0.004, 0.03); this.sparks.write(cam, L, sh, h, simDt); this.grit.write(cam, L, sh * 0.7, h, simDt);
    this.farTrail(simDt, wind, cam, w, h);
    if (this.pathOn) this.path.commit(w, h); this.path.mesh.visible = this.pathOn && this.path.n > 1;
    if (this.forcesOn) this.arrows.update(snap, snap.bodies[0]?.length ?? 1, cam, ctx.dt, ctx.time); else this.arrows.group.visible = false;
  }

  /* ---------- motor ---------- */

  private thrust(s: SimSnapshot, ctx: FrameCtx, dt: number, h: number) {
    const b = s.bodies[0], d = this.design!, L = this.light; L.fire.setRGB(0, 0, 0);
    if (!b || !b.alive || !b.stages.length) { this.plume.hide(); this.hasPrev = false; return; }
    const si = b.stages[0], st = d.stages[si], sl = this.layout!.stages[si], prop = PROPELLANTS[st.motor.propellant], n = sl.motors.length, re = sl.exitR, eq = re * Math.sqrt(n);
    if (si !== this.prevStage) { this.prevStage = si; this.hasPrev = false; this.plume.configure(prop.flame, prop.smoke, st.motor.propellant === 'apcpHot' ? 1 : 0); }
    Qt.fromArray(b.quat); this.dir.set(-s.gimbal[0], -1, -s.gimbal[1]).normalize().applyQuaternion(Qt);
    while (this.noz.length < n) this.noz.push(new THREE.Vector3());
    sl.motors.forEach(([x, z], i) => { this.noz[i].set(x, -sl.poke, z).applyQuaternion(Qt); this.noz[i].x += b.origin[0]; this.noz[i].y += b.origin[1]; this.noz[i].z += b.origin[2]; });
    const c = X.set(0, -sl.poke, 0).applyQuaternion(Qt); c.x += b.origin[0]; c.y += b.origin[1]; c.z += b.origin[2];
    const thr = s.thrust > 0 ? s.throttle : 0, gy = this.ground(c.x, c.z), air = SITES[this.launch!.site].atmosphere ? s.airDensity / 1.225 : 0;
    const pe = s.chamberPressure * exitRatio(st.motor.expansion, prop.gamma), pr = s.ambientPressure > 1 ? pe / s.ambientPressure : 1e4;
    this.plume.update(this.noz, n, this.dir, re, thr, pr, air, dt, ctx.camera, this.quality, gy, h);
    if (thr > 0.01) { L.firePos.copy(this.plume.light.position); L.fire.copy(this.plume.light.color).multiplyScalar(1.1 * thr * this.plume.flicker); L.fireR = eq * 14; }
    // igniter: spitting sparks before the motor comes up to pressure
    if (s.t >= 0 && s.t < 1.2 && s.phase === 'pad' && thr < 0.12 && dt > 0) { const k = Math.min(20, Math.ceil(dt * 260)); for (let i = 0; i < k; i++) this.spark(c, this.dir, 3.5, 1.4, eq, 0.35); }
    if (dt <= 0) return;
    if (thr > 0.01) { this.trail(s, c, b, thr, prop.smoke, eq, air, dt); this.pad(s, c, thr, prop.smoke, eq, gy, air, dt); } else this.hasPrev = false;
    if (thr > 0.05 && !this.wasThrust && (c.y - gy) < 40 * eq + 1.5) for (let i = 0; i < 90; i++) this.spark(c, this.dir, 14, 7, eq, 0.7);
    if (thr > 0.05 && R01() < dt * 45 * (st.motor.propellant === 'blackpowder' ? 3 : 1) * Math.min(1, air * 2)) this.spark(c, this.dir, 30, 4, eq, 0.4);
    this.wasThrust = thr > 0.05;
    // the last wisps after burnout
    if (thr <= 0.01 && s.t > 0.5 && s.phase !== 'pad') { this.burnt += dt; if (this.burnt < 2.2 && air > 0.02 && R01() < dt * 30) { const t = this.puffs.t; this.reset(); t.x = c.x; t.y = c.y; t.z = c.z; t.vx = b.vel[0] * 0.7; t.vy = b.vel[1] * 0.7; t.vz = b.vel[2] * 0.7; t.s0 = eq * 2; t.s1 = eq * 16; t.life = 3; t.alpha = 0.22 * (1 - this.burnt / 2.2) * prop.smoke; t.drag = 5; this.puffs.emit(); } } else this.burnt = 0;
  }
  private spark(p: THREE.Vector3, d: THREE.Vector3, v: number, spread: number, eq: number, life: number) {
    const k = v * (0.4 + R01() * 0.9); this.sparks.emit(p.x + rnd(eq), p.y, p.z + rnd(eq), d.x * k + rnd(spread), d.y * k + rnd(spread), d.z * k + rnd(spread), life * (0.4 + R01()), Math.max(0.0012, eq * 0.05) * (0.6 + R01()), 14, 7.5, 2.6, 0.8);
  }
  private reset() { const t = this.puffs.t; t.vx = t.vy = t.vz = 0; t.heat = 0; t.cool = 0.3; t.age = 0; t.gap = 0; t.ax = t.az = 0; t.ay = 1; t.drag = 1.5; t.buoy = 0; t.mode = 0; t.grow = 0.1; t.tau = 0.6; t.r = t.g = t.b = 0.9; }

  private trail(s: SimSnapshot, c: THREE.Vector3, b: BodyState, thr: number, smoke: number, eq: number, air: number, dt: number) {
    const f = this.plume.length * 0.55, dn = this.dir, gy = this.ground(c.x, c.z), start = Math.min(f, Math.max(0, c.y - gy) * 0.7);
    const nx = c.x + dn.x * start, ny = c.y + dn.y * start, nz = c.z + dn.z * start;
    if (!this.hasPrev) { this.prev.set(nx, ny, nz); this.hasPrev = true; }
    const dx = nx - this.prev.x, dy = ny - this.prev.y, dz = nz - this.prev.z, dist = Math.hypot(dx, dy, dz);
    const cold = s.airTemperature < 236 && air > 0.03 && this.soil.humid > 0 ? 0.55 : 0, amount = Math.max(smoke, cold) * Math.min(1, Math.pow(air * 6, 0.7));
    if (amount < 0.015) { this.prev.set(nx, ny, nz); return; }
    const thin = Math.min(5, Math.pow(1 / Math.max(air, 0.01), 0.33)), s0 = eq * 3.2 * thin, s1 = (eq * 26 + 0.16) * thin * (0.75 + 0.25 * thr);
    // never more than ~60% of the pool for one climb; puffs stretch along the path to cover wider spacing
    const sp = (this.spacing = Math.max(s1 * 0.17, this.burnPath / (this.puffs.size * 0.6)));
    this.trailAcc += Math.max(dist / sp, dt * 26 * thr); const k = Math.min(500, Math.floor(this.trailAcc)); this.trailAcc -= k;
    const inv = dist > 1e-6 ? 1 / dist : 0, t = this.puffs.t;
    for (let i = 0; i < k; i++) {
      const u = (i + R01()) / k; this.reset();
      t.x = this.prev.x + dx * u + rnd(s0 * 0.25); t.y = this.prev.y + dy * u; t.z = this.prev.z + dz * u + rnd(s0 * 0.25);
      const jet = 9 + 20 * thr; t.vx = b.vel[0] * 0.12 + dn.x * jet + rnd(0.5 + s1); t.vy = b.vel[1] * 0.12 + dn.y * jet + rnd(0.5); t.vz = b.vel[2] * 0.12 + dn.z * jet + rnd(0.5 + s1);
      t.s0 = s0 * (0.8 + R01() * 0.4); t.s1 = s1 * (0.7 + R01() * 0.6); t.tau = 0.55; t.grow = s1 * 0.30; t.drag = 3.2; t.buoy = 0.25;
      t.gap = Math.max(sp * 1.6, s0 * 2.2); t.ax = dx * inv; t.ay = inv ? dy * inv : 1; t.az = dz * inv; if (!inv) t.gap = 0;
      t.life = (this.launch!.site === 'mars' ? 12 : 34 + R01() * 34) * (0.4 + 0.6 * amount); t.alpha = 0.72 * amount; const g = 0.86 + R01() * 0.08; t.r = g; t.g = g * 0.985; t.b = g * 0.965; t.heat = smoke > 0.2 ? 0.34 * thr : 0; t.cool = 0.05;
      const a = (1 - u) * dt, q = (1 - Math.exp(-t.drag * a)) / t.drag, W = s.wind; t.age = a; t.x += (t.vx - W[0]) * q + W[0] * a; t.y += t.vy * q; t.z += (t.vz - W[2]) * q + W[2] * a; const e = Math.exp(-t.drag * a); t.vx = W[0] + (t.vx - W[0]) * e; t.vy *= e; t.vz = W[2] + (t.vz - W[2]) * e;
      const g0 = this.ground(t.x, t.z) + t.s0 * 0.5; if (t.y < g0) t.y = g0; this.puffs.emit();
    }
    // coarse nodes for the kilometre-scale ribbon
    this.farAcc += dist; const step = Math.max(2, this.burnPath / 450); if (this.farAcc > step || !this.far.n) {
      this.farAcc = 0; if (this.far.n >= this.far.cap) this.far.thin([this.farWorld, this.farMeta], [3, 3]); const i = this.far.n++; this.farWorld[i * 3] = nx - this.origin.x; this.farWorld[i * 3 + 1] = ny - this.origin.y; this.farWorld[i * 3 + 2] = nz - this.origin.z; this.farMeta[i * 3] = this.time; this.farMeta[i * 3 + 1] = s1; this.farMeta[i * 3 + 2] = amount; }
    this.prev.set(nx, ny, nz);
  }
  private farTrail(dt: number, wind: readonly number[], cam: THREE.PerspectiveCamera, w: number, h: number) {
    const F = this.far, pk = h / (2 * Math.tan((cam.fov * Math.PI) / 360)), e = cam.matrixWorld.elements, L = this.light, lr = 0.86 * (L.sun.r * 0.95 + L.sky.r * 0.9), lg = 0.86 * (L.sun.g * 0.95 + L.sky.g * 0.9), lb = 0.86 * (L.sun.b * 0.95 + L.sky.b * 0.9);
    for (let i = 0; i < F.n; i++) {
      const a = this.time - this.farMeta[i * 3], y = this.farWorld[i * 3 + 1], sh = Math.min(2.2, Math.pow(Math.max(y, 0.6) / 10, 0.16)), T = eddyGain(a, wind), t = a * 0.12, wx = this.farWorld[i * 3] + this.origin.x, wz = this.farWorld[i * 3 + 2] + this.origin.z, wy = y + this.origin.y;
      this.farWorld[i * 3] += (wind[0] * sh + T * eddyX(wy, wz, t)) * dt; this.farWorld[i * 3 + 2] += (wind[2] * sh + T * eddyZ(wy, wx, t)) * dt;
      const r = this.farMeta[i * 3 + 1] * (1 - 0.8 * Math.exp(-a / 0.55)) + this.farMeta[i * 3 + 1] * 0.3 * Math.sqrt(a), px = this.farWorld[i * 3] + this.origin.x - e[12], py = y + this.origin.y - e[13], pz = this.farWorld[i * 3 + 2] + this.origin.z - e[14], pix = (r * pk) / Math.max(1, Math.hypot(px, py, pz));
      const near = 1 - THREE.MathUtils.smoothstep(pix, 1.2, 4), fade = Math.exp(-a / 95) * this.farMeta[i * 3 + 2];
      for (let k = 0; k < 3; k++) F.pos[i * 3 + k] = this.farWorld[i * 3 + k]; F.wid[i] = r * 1.1; F.col[i * 4] = lr; F.col[i * 4 + 1] = lg; F.col[i * 4 + 2] = lb; F.col[i * 4 + 3] = near * fade * Math.min(1, 0.85 + pix * 0.15);
    }
    F.commit(w, h);
  }

  /** exhaust hitting the ground: rolling dust and smoke, or ballistic sheets where there is no air */
  private pad(s: SimSnapshot, c: THREE.Vector3, thr: number, smoke: number, eq: number, gy: number, air: number, dt: number) {
    const alt = Math.max(0, c.y - gy), reach = this.plume.length * 1.5 + eq * 60, k = Math.max(0, 1 - alt / reach) * thr; if (k < 0.02) return;
    const S = this.soil, t = this.puffs.t, scale = eq * 26 + 0.14; this.padSooty = Math.min(1, this.padSooty + dt * k * 1.6);
    if (!this.scorches.length) this.scorch(c.x, c.z, scale * 1.8, 0); this.scorches[0].goal = this.padSooty * 0.75;
    if (S.ballistic) {
      const n = Math.min(260, Math.ceil(dt * 5200 * k * S.amount)); for (let i = 0; i < n; i++) { const a = R01() * 6.283, v = (6 + R01() * 26) * Math.pow(eq / 0.02, 0.35) * (0.4 + 0.6 * k), el = 0.06 + R01() * R01() * 0.42, r = eq * 3 + R01() * scale * 0.5, g = 0.75 + R01() * 0.4; this.grit.emit(c.x + Math.cos(a) * r, gy + 0.01, c.z + Math.sin(a) * r, Math.cos(a) * v * Math.cos(el), v * Math.sin(el), Math.sin(a) * v * Math.cos(el), 9, 0.003 + R01() * 0.007 + eq * 0.05, S.grit[0] * g, S.grit[1] * g, S.grit[2] * g, 0); }
      this.padAcc += dt * 170 * k; const m = Math.min(60, Math.floor(this.padAcc)); this.padAcc -= m;
      for (let i = 0; i < m; i++) { const a = R01() * 6.283, v = (5 + R01() * 15) * Math.pow(eq / 0.02, 0.3), el = 0.03 + R01() * 0.13; this.reset(); t.mode = 1; t.x = c.x + Math.cos(a) * scale * 0.3; t.y = gy + 0.03; t.z = c.z + Math.sin(a) * scale * 0.3; t.vx = Math.cos(a) * v; t.vz = Math.sin(a) * v; t.vy = v * el; t.ax = Math.cos(a); t.az = Math.sin(a); t.ay = el; t.s0 = scale * 0.25; t.s1 = scale * 1.1; t.tau = 0.8; t.grow = 0; t.gap = scale * 3.2; t.life = 1.6 + R01() * 2; t.alpha = 0.34 * k; [t.r, t.g, t.b] = S.c; this.puffs.emit(); }
      return;
    }
    this.padAcc += dt * 230 * k * Math.min(1, 0.35 + S.amount) * (this.quality === 'low' ? 0.4 : 1); const m = Math.min(110, Math.floor(this.padAcc)); this.padAcc -= m;
    for (let i = 0; i < m; i++) {
      const a = R01() * 6.283, v = (5 + R01() * 11) * Math.pow(scale / 0.6, 0.55) * (0.45 + 0.55 * k), sm = R01() < 0.35 + 0.5 * smoke - 0.25 * S.amount; this.reset();
      t.x = c.x + Math.cos(a) * scale * 0.4; t.y = gy + scale * 0.16; t.z = c.z + Math.sin(a) * scale * 0.4; t.vx = Math.cos(a) * v; t.vz = Math.sin(a) * v; t.vy = 0.4 + R01() * 1.3; t.s0 = scale * 0.35; t.s1 = scale * (0.85 + R01() * 1.1); t.tau = 0.75; t.grow = scale * 0.32; t.drag = 2.1; t.buoy = sm ? 0.75 : 0.2; t.life = sm ? 8 + R01() * 13 : 5 + R01() * 9;
      const q = 0.9 + R01() * 0.15; if (sm) { t.r = 0.87 * q; t.g = 0.855 * q; t.b = 0.835 * q; t.alpha = 0.72 * (0.25 + 0.75 * smoke); } else { t.r = S.c[0] * q; t.g = S.c[1] * q; t.b = S.c[2] * q; t.alpha = 0.6 * S.amount; } this.puffs.emit();
    }
    const n = Math.ceil(dt * 300 * k * S.amount); for (let i = 0; i < n; i++) { const a = R01() * 6.283, v = 3 + R01() * 9, g = 0.7 + R01() * 0.5; this.grit.emit(c.x + Math.cos(a) * eq * 4, gy + 0.02, c.z + Math.sin(a) * eq * 4, Math.cos(a) * v, 1 + R01() * 5, Math.sin(a) * v, 1.6, 0.0015 + R01() * 0.004, S.grit[0] * g, S.grit[1] * g, S.grit[2] * g, 1.4); }
    void s; void air;
  }

  /* ---------- transonic cloud ---------- */

  private makeVapourCone(): THREE.Mesh {
    const pts: THREE.Vector2[] = []; for (let i = 0; i <= 20; i++) { const u = i / 20; pts.push(new THREE.Vector2(1.02 + 3.6 * Math.pow(u, 1.25), -u * 4.6)); }
    const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 56), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uK: { value: 0 }, uT: { value: 0 }, uC: { value: new THREE.Color() }, uSunV: { value: new THREE.Vector3() } },
      vertexShader: 'varying vec3 p; varying vec3 n; varying vec3 v; void main(){ p = position; n = normalMatrix * normal; vec4 m = modelViewMatrix * vec4(position,1.); v = -m.xyz; gl_Position = projectionMatrix * m; }',
      fragmentShader: `varying vec3 p, n, v; uniform float uK, uT; uniform vec3 uC, uSunV; float h(vec2 q){ return fract(sin(dot(q, vec2(12.99,78.23))) * 43758.5); } float ns(vec2 q){ vec2 i = floor(q), f = fract(q); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){ float u = -p.y / 4.6, a = atan(p.z, p.x); vec2 q = vec2(abs(a) * 5., u * 3. - uT * 9.); float k = ns(q) * .55 + ns(q * 2.7) * .3 + ns(q * 6.) * .15; vec3 N = normalize(n); float f = 1. - abs(dot(N, normalize(v)));
          float al = smoothstep(0., .10, u) * pow(max(0., 1. - u), 1.3) * mix(.6, 1., f * f) * smoothstep(.12, .75, k + (1. - u) * .35) * uK; float l = .72 + .28 * abs(dot(N, uSunV)); gl_FragColor = vec4(uC * l, min(.92, al * 1.7));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` })); m.renderOrder = 21; m.visible = false; m.frustumCulled = false; return m;
  }
  private vapour(s: SimSnapshot) {
    const b = s.bodies[0], hum = this.soil.humid * Math.min(1, s.airDensity / 0.5), k = hum * Math.exp(-(((s.mach - 1.0) / 0.055) ** 2)); this.cone.visible = !!b && b.alive && k > 0.02 && s.phase !== 'descent'; if (!this.cone.visible) return;
    const L = this.layout!, top = L.stages[b.stages[b.stages.length - 1] ?? 0], U = (this.cone.material as THREE.ShaderMaterial).uniforms; Qt.fromArray(b.quat); const base = L.stages[b.stages[0] ?? 0].y0;
    this.cone.position.set(0, L.noseY0 - base - top.radius * 0.4 - (1.03 - Math.min(1.08, s.mach)) * -top.radius * 14, 0).applyQuaternion(Qt); this.cone.position.x += b.origin[0]; this.cone.position.y += b.origin[1]; this.cone.position.z += b.origin[2]; this.cone.quaternion.copy(Qt); this.cone.scale.setScalar(top.radius * 1.25);
    U.uK.value = k; U.uT.value = this.time; (U.uC.value as THREE.Color).copy(this.light.sun).multiplyScalar(0.62).add(this.light.sky).multiplyScalar(0.9); (U.uSunV.value as THREE.Vector3).copy(this.light.sunDir);
  }

  /* ---------- other bodies and parachutes ---------- */

  private syncBodies(s: SimSnapshot, dt: number) {
    for (const b of s.bodies) {
      if (b.id === 0 || (b.kind !== 'fragment' && !this.drawStages)) continue; let e = this.bodies.get(b.id);
      if (!e) { if (b.kind === 'fragment' && !b.stages.length && !b.hasNose) { const w = makeWreck(this.design!, Math.max(0.05, b.length), b.id); e = { obj: w.group, dispose: w.dispose, model: null }; } else { const m = new RocketModel(); m.setDesign(this.design!); m.setStages(b.stages, b.hasNose); m.setHeat(0.55); e = { obj: m.group, dispose: () => m.dispose(), model: m }; } this.bodies.set(b.id, e); this.group.add(e.obj); }
      e.obj.visible = b.alive; e.obj.position.fromArray(b.origin); e.obj.quaternion.fromArray(b.quat); if (e.model) e.model.setHeat(Math.max(0, ((e.obj.userData.heat as number | undefined) ?? 0.55) - dt * 0.12)); e.obj.userData.heat = Math.max(0, ((e.obj.userData.heat as number | undefined) ?? 0.55) - dt * 0.12);
    }
    for (const [id, e] of this.bodies) if (!s.bodies.some((b) => b.id === id)) { e.dispose(); this.bodies.delete(id); }
  }
  private syncChutes(s: SimSnapshot, dt: number) {
    for (const b of s.bodies) {
      const cs = b.chute; let e = this.chutes.get(b.id);
      if (e && (!cs || cs.kind !== e.kind || !b.alive)) { e.c.dispose(); e.nose?.dispose(); this.chutes.delete(b.id); e = undefined; }
      if (!cs || !b.alive) continue; const des = cs.kind === 'main' ? this.design!.recovery.main : this.design!.recovery.drogue; const cd = des ?? { diameter: cs.diameter, shape: 'hemispherical' as const, colourA: '#ff5a1f', colourB: '#ffffff' };
      if (!e) { const c = new Chute({ ...cd, diameter: cs.diameter || cd.diameter }); this.group.add(c.group, c.cord); let nose: RocketModel | null = null; if (this.tetheredNose && b.id === 0) { nose = new RocketModel(); nose.setDesign(this.design!); nose.setStages([], true); this.group.add(nose.group); } e = { kind: cs.kind, c, nose }; this.chutes.set(b.id, e); }
      const nl = this.design!.nose.length, y = e.nose ? b.length - nl : b.length; Qt.fromArray(b.quat); X.set(0, y, 0).applyQuaternion(Qt); X.x += b.origin[0]; X.y += b.origin[1]; X.z += b.origin[2];
      const riser = Math.max(0.35, b.length * 0.55, e.nose ? nl * 2.4 : 0); e.c.update(X, cs.dir, cs.inflation, b.landed, riser, dt, this.time, s.wind, this.light, this.ground(X.x, X.z));
      if (e.nose) { const p = e.c.group.position; e.nose.group.position.lerpVectors(X, p, 0.62); e.nose.group.quaternion.setFromUnitVectors(UPV, S3.set(0.25 + 0.1 * Math.sin(this.time * 2), -1, 0.15).normalize()); }
    }
  }

  /* ---------- one-off events ---------- */

  onEvent(e: FlightEvent, s: SimSnapshot): void {
    const b = s.bodies.find((q) => q.id === e.bodyId) ?? s.bodies[0]; if (!b || !this.layout) return;
    const at = (y: number, o = new THREE.Vector3()) => { Qt.fromArray(b.quat); o.set(0, y, 0).applyQuaternion(Qt); o.x += b.origin[0]; o.y += b.origin[1]; o.z += b.origin[2]; return o; };
    const air = SITES[this.launch!.site].atmosphere ? Math.min(1, s.airDensity * 3) : 0;
    switch (e.type) {
      case 'separation': case 'stageIgnition': { const p = at(0); this.puffBurst(p, b.vel, b.radius, 26, 5, 0.75 * Math.max(0.25, air), e.type === 'separation' ? 0.5 : 0.9); this.light1(p, 60 * b.radius * 20, 0.08); this.flashAt(p, b.radius * 9, 0.7); for (let i = 0; i < 40; i++) this.sparks.emit(p.x, p.y, p.z, b.vel[0] + rnd(9), b.vel[1] + rnd(9), b.vel[2] + rnd(9), 0.5 + R01() * 0.5, 0.0025 + b.radius * 0.02, 12, 7, 3, 0.7); break; }
      case 'drogue': case 'main': { const p = at(b.length * 0.96); this.puffBurst(p, b.vel, b.radius, 18, 3.5, 0.5 * Math.max(0.2, air), 0.25); for (let i = 0; i < 14; i++) this.sparks.emit(p.x, p.y, p.z, b.vel[0] + rnd(5), b.vel[1] + rnd(5) + 2, b.vel[2] + rnd(5), 0.4, 0.002, 9, 5, 2, 1); break; }
      case 'motorBurst': case 'breakup': { const fire = e.type === 'motorBurst' ? 1 : s.propellantFraction > 0.02 ? 0.8 : 0.12; this.explode(at(b.length * (e.type === 'motorBurst' ? 0.25 : 0.5)), b, fire, air); break; }
      case 'impact': { const p = at(0); p.y = Math.max(p.y, this.ground(p.x, p.z)); this.impact(p, b, s, s.propellantFraction > 0.03 && s.phase !== 'landed', air); break; }
      case 'touchdown': { const p = at(0), g = this.ground(p.x, p.z), S = this.soil; if (g > p.y - 2) for (let i = 0; i < 16; i++) { const a = R01() * 6.283, t = this.puffs.t; this.reset(); t.x = p.x; t.z = p.z; t.y = g + 0.05; t.vx = Math.cos(a) * 2.2; t.vz = Math.sin(a) * 2.2; t.vy = 0.5; t.s0 = 0.06 + b.radius; t.s1 = 0.3 + b.radius * 5; t.life = 2.5; t.alpha = 0.32 * S.amount; [t.r, t.g, t.b] = S.c; t.mode = S.ballistic ? 1 : 0; this.puffs.emit(); } break; }
      default: break;
    }
  }
  private puffBurst(p: THREE.Vector3, v: readonly number[], r: number, n: number, sp: number, alpha: number, heat: number) {
    const t = this.puffs.t; for (let i = 0; i < n; i++) { this.reset(); X.set(rnd(), rnd(), rnd()).normalize().multiplyScalar(sp * (0.4 + R01())); t.x = p.x; t.y = p.y; t.z = p.z; t.vx = v[0] * 0.85 + X.x; t.vy = v[1] * 0.85 + X.y; t.vz = v[2] * 0.85 + X.z; t.s0 = r * 0.8; t.s1 = r * 7 + 0.12; t.tau = 0.35; t.drag = 3; t.life = 2 + R01() * 3; t.alpha = alpha; t.heat = heat; t.cool = 0.08; this.puffs.emit(); }
  }
  private light1(p: THREE.Vector3, i: number, tau: number) { this.boom.position.copy(p); this.boomK = i; this.boomTau = tau; }
  private flashAt(p: THREE.Vector3, s: number, k: number) { this.flash.position.copy(p); (this.flash.material as THREE.ShaderMaterial).uniforms.uS.value = s; this.flashK = k; }

  private explode(p: THREE.Vector3, b: BodyState, fire: number, air: number) {
    const Rb = Math.max(0.35, b.length * 0.42 + b.radius * 3) * (0.55 + 0.45 * fire), v = b.vel, t = this.puffs.t, n = this.quality === 'low' ? 45 : this.quality === 'medium' ? 80 : 130, k = v[0] * v[0] + v[1] * v[1] + v[2] * v[2] > 0 ? 0.55 : 0;
    this.ringT = 0; this.ringR = Rb; this.ring.position.copy(p); this.flashAt(p, Rb * 5.5, 2.4 * (0.25 + 0.75 * fire)); this.light1(p, Math.min(4e4, 900 * Rb * Rb * fire + 30), 0.32);
    for (let i = 0; i < n; i++) { // fireball lobes that cool into black smoke
      X.set(rnd(), rnd(), rnd()).normalize(); const r = Math.cbrt(R01()), hot = i < n * 0.72 * fire, sp = Rb * (hot ? 6.5 : 10) * (0.35 + 0.65 * r); this.reset();
      t.x = p.x + X.x * Rb * 0.22 * r; t.y = p.y + X.y * Rb * 0.22 * r; t.z = p.z + X.z * Rb * 0.22 * r; t.vx = v[0] * k + X.x * sp; t.vy = v[1] * k + X.y * sp + (hot ? Rb * 0.8 : 0); t.vz = v[2] * k + X.z * sp;
      t.s0 = Rb * 0.14; t.s1 = Rb * (0.42 + R01() * 0.42); t.tau = 0.16; t.grow = Rb * 0.13; t.drag = air > 0.05 ? 5.5 : 0.3; t.buoy = hot ? 1.6 + Rb * 0.5 : 0.5; t.life = (hot ? 5 + R01() * 9 : 3 + R01() * 5) * (air > 0.05 ? 1 : 0.35); t.alpha = hot ? 0.92 : 0.6; const g = hot ? 0.055 + R01() * 0.07 : 0.42 + R01() * 0.2; t.r = g * 1.05; t.g = g; t.b = g * 0.96; t.heat = hot ? 1.15 + R01() * 0.35 : 0.2 * fire; t.cool = 0.42 + R01() * 0.5; this.puffs.emit();
    }
    for (let i = 0; i < 260 * (0.2 + 0.8 * fire); i++) { X.set(rnd(), rnd(), rnd()).normalize().multiplyScalar(Rb * (6 + R01() * 26)); const slow = R01() < 0.3; if (slow) X.multiplyScalar(0.25); this.sparks.emit(p.x, p.y, p.z, v[0] * 0.6 + X.x, v[1] * 0.6 + X.y, v[2] * 0.6 + X.z, slow ? 3 + R01() * 4 : 0.5 + R01() * 1.3, (0.004 + R01() * 0.007) * Math.max(0.6, Rb), 15, 7, 2, slow ? 1.4 : 1.1, slow ? 0.85 : 0); }
    this.scatter(p, v, Rb, this.quality === 'low' ? 10 : 24, fire);
  }
  private scatter(p: THREE.Vector3, v: readonly number[], Rb: number, n: number, fire: number) {
    if (!this.shardSet) return; const S = this.shardSet;
    if (!this.shardMesh) { this.shardMesh = new THREE.InstancedMesh(S.panel, S.skin, 24); this.shardMesh.castShadow = true; this.shardMesh.frustumCulled = false; this.shardMesh.count = 0; this.group.add(this.shardMesh); if (S.fin && S.finSkin) { this.finMesh = new THREE.InstancedMesh(S.fin, S.finSkin, 8); this.finMesh.castShadow = true; this.finMesh.frustumCulled = false; this.finMesh.count = 0; this.group.add(this.finMesh); } }
    const fins = this.finMesh ? Math.min(8, this.design!.stages[0].fins!.count) : 0; this.shards.length = 0;
    for (let i = 0; i < Math.min(n, 24) + fins; i++) { X.set(rnd(), rnd() * 0.8 + 0.25, rnd()).normalize(); const sp = Rb * (4 + R01() * 11); this.shards.push({ p: p.clone().addScaledVector(X, Rb * 0.25), v: new THREE.Vector3(v[0] * 0.8, v[1] * 0.8, v[2] * 0.8).addScaledVector(X, sp), q: new THREE.Quaternion().random(), w: new THREE.Vector3(rnd(16), rnd(16), rnd(16)), s: 0.35 + R01() * 0.75, age: 0, hot: R01() < 0.6 ? fire * (0.5 + R01()) : 0, fin: i >= Math.min(n, 24), rest: false }); }
  }
  private stepShards(dt: number, s: SimSnapshot) {
    if (!this.shards.length || !this.shardMesh) return; const air = s.airDensity, g = s.g || 9.8; let a = 0, f = 0; this.shardAcc += dt; const puff = this.shardAcc > 0.035; if (puff) this.shardAcc = 0;
    for (const h of this.shards) {
      h.age += dt;
      if (!h.rest) { const q = Math.exp(-(0.25 + (h.fin ? 0.2 : 0.55)) * Math.min(1.2, air) * dt * (1 + h.v.length() * 0.02)); h.v.multiplyScalar(q); h.v.y -= g * dt; h.p.addScaledVector(h.v, dt); Qt.set(h.w.x * dt * 0.5, h.w.y * dt * 0.5, h.w.z * dt * 0.5, 1).normalize(); h.q.premultiply(Qt); const y = this.ground(h.p.x, h.p.z) + 0.02; if (h.p.y < y) { h.p.y = y; if (Math.abs(h.v.y) > 2) { h.v.y *= -0.25; h.v.x *= 0.5; h.v.z *= 0.5; h.w.multiplyScalar(0.5); } else h.rest = true; } }
      if (puff && h.hot > 0.05 && h.age < 2.6 && air > 0.01) { const t = this.puffs.t; this.reset(); t.x = h.p.x; t.y = h.p.y; t.z = h.p.z; t.vx = h.v.x * 0.2; t.vy = h.v.y * 0.2; t.vz = h.v.z * 0.2; t.s0 = 0.04 + h.s * 0.05; t.s1 = 0.25 + h.s * 0.35; t.life = 1.6 + R01() * 1.6; t.alpha = 0.5 * (1 - h.age / 2.6); t.r = t.g = t.b = 0.13; t.heat = h.age < 0.8 ? 0.95 * h.hot : 0; t.cool = 0.12; this.puffs.emit(); }
      M4.compose(h.p, h.q, S3.setScalar(h.fin ? 1 : h.s)); if (h.fin) this.finMesh!.setMatrixAt(f++, M4); else this.shardMesh.setMatrixAt(a++, M4);
    }
    this.shardMesh.count = a; this.shardMesh.instanceMatrix.needsUpdate = true; if (this.finMesh) { this.finMesh.count = f; this.finMesh.instanceMatrix.needsUpdate = true; }
  }
  private impact(p: THREE.Vector3, b: BodyState, s: SimSnapshot, fire: boolean, air: number) {
    const gy = this.ground(p.x, p.z), S = this.soil, v = Math.hypot(b.vel[0], b.vel[1], b.vel[2]), E = Math.max(0.35, (b.length * 0.26 + b.radius * 3) * Math.min(1.6, 0.45 + v / 110)), t = this.puffs.t, n = S.ballistic ? 40 : 80;
    for (let i = 0; i < n; i++) { const a = R01() * 6.283, el = 0.5 + R01() * 0.95, sp = E * (3 + R01() * 8) * (S.ballistic ? 0.8 : 1); this.reset(); t.x = p.x + Math.cos(a) * E * 0.12; t.y = gy + E * 0.08; t.z = p.z + Math.sin(a) * E * 0.12; t.vx = Math.cos(a) * Math.cos(el) * sp; t.vz = Math.sin(a) * Math.cos(el) * sp; t.vy = Math.sin(el) * sp * 1.15; t.s0 = E * 0.16; t.s1 = E * (0.55 + R01() * 0.5); t.tau = 0.5; t.grow = S.ballistic ? 0 : E * 0.14; t.drag = 2; t.life = S.ballistic ? 5 : 4 + R01() * 7; t.alpha = S.ballistic ? 0.3 : 0.8; const q = 0.62 + R01() * 0.35; t.r = S.c[0] * q; t.g = S.c[1] * q; t.b = S.c[2] * q; t.mode = S.ballistic ? 1 : 0; this.puffs.emit(); }
    for (let i = 0; i < 420; i++) { const a = R01() * 6.283, el = 0.45 + R01() * 1.05, sp = E * (3 + R01() * 15), g = 0.5 + R01() * 0.6; this.grit.emit(p.x, gy + 0.03, p.z, Math.cos(a) * Math.cos(el) * sp, Math.sin(el) * sp, Math.sin(a) * Math.cos(el) * sp, 4, (0.003 + R01() * R01() * 0.016) * Math.max(1, E), S.grit[0] * g, S.grit[1] * g, S.grit[2] * g, S.ballistic ? 0 : 0.35); }
    if (fire) { p.y = gy + E * 0.3; this.explode(p, { ...b, vel: [0, 2, 0] }, 1, air); this.smoulder.push({ p: new THREE.Vector3(p.x, gy, p.z), t: 24, acc: 0, s: E }); } else this.scatter(new THREE.Vector3(p.x, gy + 0.2, p.z), [0, 3, 0], E * 0.5, 12, 0);
    this.scorch(p.x, p.z, E * 1.7, fire ? 0.95 : 0.55); void s;
  }
  private stepSmoulder(dt: number, s: SimSnapshot) {
    for (const m of this.smoulder) { if (m.t <= 0 || s.airDensity < 0.02) continue; m.t -= dt; m.acc += dt * 9; while (m.acc > 1) { m.acc--; const t = this.puffs.t; this.reset(); t.x = m.p.x + rnd(m.s * 0.3); t.z = m.p.z + rnd(m.s * 0.3); t.y = m.p.y + 0.15; t.vy = 1.2; t.buoy = 1.9; t.drag = 1; t.s0 = 0.1 * m.s; t.s1 = 0.5 * m.s; t.tau = 1.6; t.grow = 0.2 * m.s; t.life = 5 + R01() * 6; t.alpha = 0.42 * Math.min(1, m.t / 10); t.r = t.g = t.b = 0.1; t.heat = m.t > 8 ? 0.8 : 0; t.cool = 0.25; this.puffs.emit(); } }
  }
  /** burnt patch draped over the terrain */
  private scorch(x: number, z: number, r: number, k: number) {
    const N = 14, pos: number[] = [], uv: number[] = [], idx: number[] = [], y0 = this.ground(x, z);
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const u = (i / N) * 2 - 1, v = (j / N) * 2 - 1; pos.push(u * r, this.ground(x + u * r, z + v * r) - y0 + 0.012, v * r); uv.push(u, v); }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; idx.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, uniforms: { k: { value: 0 }, s: { value: R01() * 40 } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'varying vec2 u; uniform float k, s; float h(vec2 p){ return fract(sin(dot(p, vec2(12.99,78.23))) * 43758.5); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); } void main(){ float r = length(u); vec2 d = u / max(r, .001); float ray = n(d * 5. + s) * .55 + n(d * 13. + s) * .3; float g = n(u * 9. + s) * .6 + n(u * 27. + s) * .4; float a = smoothstep(.55 + ray * .45, .05, r) * (.6 + .5 * g); gl_FragColor = vec4(vec3(.028,.024,.021), clamp(a * k, 0., .93));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }' }));
    m.position.set(x, y0, z); m.renderOrder = 2; this.group.add(m); this.scorches.push({ m, k: 0, goal: k });
  }

  /* ---------- flight path ---------- */

  private tracePath(s: SimSnapshot) {
    const b = s.bodies[0]; if (!b || !b.alive || s.phase === 'pad') return; const P = this.path, x = b.cg[0] - this.origin.x, y = b.cg[1] - this.origin.y, z = b.cg[2] - this.origin.z;
    const put = (i: number) => { P.pos[i * 3] = x; P.pos[i * 3 + 1] = y; P.pos[i * 3 + 2] = z; P.wid[i] = 0.004; speedColour(s.speed, P.col, i * 4); };
    if (P.n < 2) { put(P.n++); return; } put(P.n - 1);     // the last node always rides with the rocket
    const j = (P.n - 2) * 3; if (Math.hypot(x - P.pos[j], y - P.pos[j + 1], z - P.pos[j + 2]) > this.pathStep) { if (P.n >= P.cap) { P.thin(); this.pathStep *= 2; } put(P.n++); }
  }
  setForceArrows(on: boolean): void { this.forcesOn = on; }
  setTrail(on: boolean): void { this.pathOn = on; }
  clear(): void {
    this.puffs.clear(); this.sparks.clear(); this.grit.clear(); this.plume.hide(); this.path.n = this.far.n = 0; this.path.mesh.visible = this.far.mesh.visible = false; this.pathStep = 0.5; this.hasPrev = false; this.trailAcc = this.padAcc = this.farAcc = 0; this.time = this.burnt = this.padSooty = 0; this.boomK = this.flashK = 0; this.boom.intensity = 0; this.ringT = 9; this.flash.visible = this.ring.visible = this.cone.visible = false; this.wasThrust = false;
    this.chutes.forEach((c) => { c.c.dispose(); c.nose?.dispose(); }); this.chutes.clear(); this.bodies.forEach((b) => b.dispose()); this.bodies.clear(); this.shards.length = 0;
    for (const m of [this.shardMesh, this.finMesh]) if (m) { m.removeFromParent(); m.dispose(); } this.shardMesh = this.finMesh = null; this.shardSet?.dispose(); this.shardSet = null;
    this.scorches.forEach((s) => { s.m.geometry.dispose(); (s.m.material as THREE.Material).dispose(); s.m.removeFromParent(); }); this.scorches.length = 0; this.smoulder.length = 0; this.arrows.group.visible = false; this.design = null; this.layout = null;
  }
  dispose(): void { this.clear(); this.puffs.dispose(); this.sparks.dispose(); this.grit.dispose(); this.plume.dispose(); this.path.dispose(); this.far.dispose(); this.arrows.dispose(); this.group.removeFromParent(); }
}

const ratioCache = new Map<string, number>();
/** exit / chamber pressure for a given area ratio (supersonic branch) */
function exitRatio(eps: number, g: number): number {
  const k = `${eps.toFixed(2)}|${g}`; let r = ratioCache.get(k); if (r !== undefined) return r;
  let lo = 1.0001, hi = 12; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2, a = Math.pow((2 / (g + 1)) * (1 + ((g - 1) / 2) * m * m), (g + 1) / (2 * (g - 1))) / m; if (a < eps) lo = m; else hi = m; }
  r = Math.pow(1 + ((g - 1) / 2) * lo * lo, -g / (g - 1)); ratioCache.set(k, r); return r;
}
const RAMP = [[0, 0.05, 0.27, 0.9], [60, 0.02, 0.6, 1], [170, 0.05, 0.78, 0.35], [340, 1, 0.72, 0.05], [700, 1, 0.28, 0.02], [1500, 0.85, 0.02, 0.2]];
function speedColour(v: number, out: Float32Array, o: number) { let i = 0; while (i < RAMP.length - 2 && v > RAMP[i + 1][0]) i++; const a = RAMP[i], b = RAMP[i + 1], t = Math.min(1, Math.max(0, (v - a[0]) / (b[0] - a[0]))); for (let k = 0; k < 3; k++) out[o + k] = a[k + 1] + (b[k + 1] - a[k + 1]) * t; out[o + 3] = 0.95; }
