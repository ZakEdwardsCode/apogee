/** Everything that happens outdoors: on foot, at the launch box, in the air, and looking back at it afterwards. */
import * as THREE from 'three';
import type { FrameCtx, IVfx } from '@/core/contracts';
import { SITES } from '@/core/sites';
import { get, set, useGame, type CameraMode } from '@/core/store';
import type { DesignAnalysis, FlightEvent, FlightRecord, LaunchConfig, RocketDesign, SimSnapshot, SiteId } from '@/core/types';
import { audio, siren } from '@/audio';
import type { Engine } from '@/render';
import { RocketModel } from '@/rocket/model';
import { analyseDesign, createFlight } from '@/sim';
import { setFieldInfo } from '@/ui/field/state';
import { useReplay, flightEnd } from '@/ui/results/replay';
import type { World } from '@/world';
import { TV } from '@/xbox/tv';
import { aimOff } from '../camera/offset';
import { FollowCamera } from '../camera/FollowCamera';
import { CameraOperator, Shot } from '../camera/Shot';
import { Character } from '../character/Character';
import { Solids } from '../field/colliders';
import { FieldFlow } from '../field/FieldFlow';
import { Player } from '../field/Player';
import { spotOf } from '../field/props';
import { Rail } from '../field/Rail';
import { Director, type Stagecraft } from '../flight/Director';
import { Fleet, FlightRun } from '../flight/FlightRun';
import { buildRecord } from '../flight/record';
import { ReplayTape } from '../flight/Replay';
import type { Input } from '../input';
import { pause } from './pause';

const { clamp, damp, smoothstep } = THREE.MathUtils; const V = THREE.Vector3;
type Mode = 'field' | 'armed' | 'flight' | 'results';
export interface StageDeps {
  engine: Engine; input: Input; op: CameraOperator; world: World; vfx: IVfx; character: Character;
  blink(fn: () => void): void;
  /** from the field to the launch box */
  arm(): void;
  /** countdown reached zero */
  liftOff(): void;
  finished(record: FlightRecord, thumbnail: string | undefined): void;
}

export class SiteStage {
  readonly site: SiteId; readonly group = new THREE.Group(); readonly solids: Solids; readonly player: Player; readonly rail = new Rail(); readonly model = new RocketModel(); readonly follow: FollowCamera; readonly flow: FieldFlow;
  mode: Mode = 'field'; run: FlightRun | null = null; private director: Director | null = null; private tape: ReplayTape | null = null; private tapeFleet: Fleet | null = null; private tapeT = -1;
  private smoke: SimSnapshot | null = null; private smokeDt = 0;
  /** came down in the sea */
  afloat = false; private settle = 0; private canopy = 0;
  private boxT = 0; private boxX = -0.2; private boxY = 0;
  private shot = new Shot(); private craft: Stagecraft; private look = { x: 0, y: 0 }; private tmp = new V(); private tmp2 = new V(); private mid = new V(); private focus = new V(); private q = new THREE.Quaternion();
  private cd = 0; private counting = false; private cdLast = -1; private armT = 0; private armCut = -1;
  private autoCam: CameraMode = 'pad'; private snapT = 0; private ended = 0; private closing = false; private thumb: string | undefined; private orbit = 0; private orbitEl = 0; private orbitZoom = 1; private cheered = false; private unsubs: (() => void)[] = [];
  private lastDesign: RocketDesign | null = null; private hour = NaN; private soundOn = false; private shadowR = 14; private wasReplaying = false;

  constructor(private d: StageDeps) {
    const { world, character, engine } = d; this.site = world.site; this.group.name = 'site'; this.group.add(world.group, d.vfx.group, character.group); this.solids = new Solids(world); this.player = new Player(world, this.solids, character); this.follow = new FollowCamera(this.solids);
    const env = engine.environment; for (const m of [...Object.values(character.materials), ...this.rail.materialsList()]) env.applyHaze(m);
    character.onFootstep = (_, f) => { if (f > 0.05) audio.footstep(this.surface()); }; this.player.onLand = () => audio.footstep(this.surface());
    this.useDesign(get().design, get().analysis ?? undefined);
    const spots = spotOf(world, this.group, (m) => env.applyHaze(m));
    this.flow = new FieldFlow({ world, solids: this.solids, player: this.player, rail: this.rail, model: this.model, op: d.op, follow: this.follow, input: d.input, root: this.group, ...spots, blink: d.blink, arm: d.arm });
    this.craft = { groundAt: (x, z) => world.heightAt(x, z), isWater: (x, z) => world.isWater(x, z), sun: env.sunDirection, player: this.player.pos, pad: this.flow.railFoot, clear: (o, dir, max) => this.solids.cast(o, dir, max, 0.3), length: 1, radius: 0.05, chuteReach: 3, aspect: 1.7, reduced: false };
    engine.scene.add(this.group); const hear = (k: string, f: () => void): void => { addEventListener(k, f); this.unsubs.push(() => removeEventListener(k, f)); }; // from the Xbox screens
    hear('apogee:undo', () => { if (this.mode === 'field') this.flow.undo(); }); hear('apogee:view', () => this.follow.step()); hear('apogee:behind', () => this.follow.behind()); hear('apogee:autocam', () => this.director?.choose(null)); this.unsubs.push(useGame.subscribe((s) => s.cameraMode, (m) => { if (this.director && m !== this.autoCam && (this.mode === 'flight')) { this.director.choose(m); this.autoCam = m; } }));
  }
  private surface(): 'grass' | 'sand' | 'rock' | 'metal' | 'dust' { const w = this.d.world as World & { surfaceAt?(x: number, z: number): 'grass' | 'sand' | 'rock' | 'metal' | 'dust' }; return w.surfaceAt?.(this.player.pos.x, this.player.pos.z) ?? ({ coast: 'grass', desert: 'sand', alpine: 'grass', moon: 'dust', mars: 'dust' } as const)[this.site]; }
  private dress = (m: RocketModel): void => { const env = this.d.engine.environment; m.group.traverse((o) => { const mat = (o as THREE.Mesh).material; if (mat) for (const x of Array.isArray(mat) ? mat : [mat]) env.applyHaze(x); }); };
  useDesign(design: RocketDesign, a?: DesignAnalysis): void { if (this.lastDesign !== design) { this.lastDesign = design; this.model.setDesign(design, a); } this.model.setMarkers(false); this.model.setStages(design.stages.map((_, i) => i), true); this.model.setXray(0); this.model.setExplode(0); this.model.setHeat(0); this.model.group.visible = true; this.dress(this.model); }

  /* ---------- phases ---------- */
  private reset(): void { this.run?.fleet.clear(); this.run = null; this.tapeFleet?.clear(); this.tapeFleet = null; this.tape = null; this.tapeT = -1; this.director = null; this.d.vfx.clear(); this.d.world.setBlast(null, 0); audio.engine(null); this.soundOn = false; this.thumb = undefined; this.ended = 0; this.closing = false; this.counting = false; this.cheered = false; this.d.engine.nearOverride = null; this.d.engine.setFocus(null); siren(false); this.player.ch.stopEmote(); this.player.ch.lookAt(null); this.player.frozen = false; this.d.op.cut(); this.d.engine.environment.cut(); this.d.input.flush(); }
  /** the player's own buildings, as they stand today */
  async setBase(look: Parameters<World['setBase']>[0]): Promise<boolean> { if (!await this.d.world.setBase(look)) return false; this.solids.refresh(); this.d.engine.environment.cut(); return true; }
  enterField(fresh: boolean, stroll = false): void { this.reset(); this.mode = 'field'; this.useDesign(get().design, get().analysis ?? undefined); this.d.input.wantLock = true; if (fresh || !this.flow.planted) this.flow.begin(stroll); else this.flow.relaunch(); }
  /** the same rocket, or whatever is on the bench now, back on the same rail */
  rearm(): void { this.reset(); this.useDesign(get().design, get().analysis ?? undefined); this.flow.relaunch(); this.enterArmed(); this.d.op.cut(); }
  enterArmed(): void { this.mode = 'armed'; this.flow.hush(); this.counting = false; this.armT = 0; this.armCut = -1; this.d.input.wantLock = false; this.d.input.releaseLock(); this.player.goal = null; this.player.frozen = true; this.player.face(this.flow.railFoot); set({ prompt: null, countdown: null }); this.d.op.blend(1.4); setFieldInfo({ distance: Math.hypot(this.player.pos.x - this.flow.railFoot.x, this.player.pos.z - this.flow.railFoot.z) }); }
  /** back out of the launch box to walk about */
  leaveArmed(): void { this.counting = false; set({ countdown: null }); this.mode = 'field'; this.player.frozen = false; this.d.input.wantLock = true; this.follow.reset(this.player, this.player.heading, 0.08); this.d.op.blend(1.1); }
  startCountdown(from: number): void { if (this.mode !== 'armed' || this.counting) return; this.counting = true; this.cd = from; this.cdLast = -1; this.armCut = 0; this.player.ch.setMood('determined', from); }
  abort(): void { if (!this.counting) return; this.counting = false; set({ countdown: null }); this.armCut = -1; this.d.op.blend(1); audio.ui('close'); siren(false); }
  enterFlight(): void {
    const s = get(), a = s.analysis!, w = this.d.world; this.counting = false; this.mode = 'flight'; this.ended = 0; this.closing = false; this.cheered = false; this.thumb = undefined; const launch: LaunchConfig = structuredClone(s.launch);
    this.run = new FlightRun(createFlight(s.design, launch, (x, z) => w.heightAt(x, z)), s.design, launch, this.model, this.group, a, this.d.vfx, (x, z) => w.heightAt(x, z), this.dress);
    this.setCraft(s.design); this.director = new Director(this.craft); this.autoCam = 'pad'; set({ cameraMode: 'pad', timeScale: 1, events: [], snap: structuredClone(this.run.snap), countdown: null }); this.snapT = 0;
  }
  private setCraft(d: RocketDesign): void { this.craft.length = this.model.length; this.craft.radius = Math.max(...d.stages.map((q) => q.body.diameter)) / 2; this.craft.chuteReach = Math.max(d.recovery.main?.diameter ?? 0, d.recovery.drogue?.diameter ?? 0) * 1.5; this.craft.reduced = get().settings.reducedMotion; }
  skip(): void { const r = this.run; if (!r || this.closing) return; const ev = r.skip(); this.splash(ev); set({ events: [...get().events, ...ev], snap: structuredClone(r.snap), timeScale: 1 }); this.close(); }
  private close(): void {
    const r = this.run!; if (this.closing) return; this.closing = true; const rec = buildRecord(r.design, r.launch, r.sim, get().missionId); this.d.finished(rec, this.thumb);
  }

  /** the report: orbit the rocket where it came to rest, or follow the replay clock */
  enterResults(rec: FlightRecord, a: DesignAnalysis | null, fromElsewhere: boolean): void { this.flow.hush();
    const an = a ?? analyseDesign(rec.design, rec.launch); this.reset(); this.mode = 'results'; this.d.input.wantLock = false; this.d.input.releaseLock(); this.useDesign(rec.design, an); this.setCraft(rec.design);
    if (fromElsewhere) { this.flow.showPlanted(rec.launch); } this.player.ch.setCarry(null);
    this.tape = new ReplayTape(rec, an); this.tape.water = (x, z) => this.d.world.isWater(x, z); this.tapeFleet = new Fleet(this.model, this.group, rec.design, an, this.dress); this.director = new Director(this.craft); this.wasReplaying = false; this.orbit = Math.atan2(this.craft.sun.x, this.craft.sun.z) + 0.7; this.orbitEl = 0.16; this.orbitZoom = 1; this.rest(rec, an);
  }
  private lost = false; private standBy = new V();
  /** put everything where it ended up */
  private rest(rec: FlightRecord, a: DesignAnalysis): void {
    const w = this.d.world, t = this.tape!, h = (x: number, z: number): number => w.heightAt(x, z); this.d.vfx.clear(); this.d.vfx.begin(rec.design, a, rec.launch, h); t.seek(0, h); t.seek(flightEnd(rec) + 3, h); this.tapeFleet!.sync(t.snapshot); this.settle = 14; this.afloat = t.snapshot.bodies[0].alive && w.isWater(t.snapshot.bodies[0].origin[0], t.snapshot.bodies[0].origin[2]); this.tapeT = flightEnd(rec); const o = rec.summary.outcome, b = t.snapshot.bodies[0];
    this.lost = o === 'escaped' || o === 'shredded' || o === 'motorBurst' || b.origin[1] - h(b.origin[0], b.origin[2]) > 40; const p = this.player;
    if (this.lost) this.focus.copy(this.flow.railFoot); else { this.focus.set(...b.origin); this.focus.y = Math.max(this.focus.y, h(b.origin[0], b.origin[2])); } this.canopy = b.chute?.diameter ?? 0;
    // walk over and stand beside it
    const sunA = this.orbit; let ok = false; for (let i = 0; i < 16 && !ok; i++) { const an = sunA + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.4 + 0.9, r = (this.lost ? 2.2 : 1 + this.craft.length * 0.55), x = this.focus.x + Math.sin(an) * r, z = this.focus.z + Math.cos(an) * r; if (!w.isWater(x, z) && this.solids.clear(x, z, 0.5) && Math.abs(h(x, z) - this.focus.y) < 1.4) { p.place(x, z, 0); this.standBy.set(this.focus.x, 0, this.focus.z); p.face(this.standBy); ok = true; } }
    p.ch.setMood(o === 'landed' || o === 'escaped' ? 'star' : 'oops', 60); p.ch.play(o === 'landed' || o === 'escaped' ? 'jumpJoy' : o === 'hardLanding' ? 'yes' : 'facepalm'); this.d.engine.environment.cut();
  }

  /* ---------- frame ---------- */
  update(ctx: FrameCtx): void {
    const { engine, input, op, world } = this.d, s = get(), dt = ctx.dt, env = engine.environment, W = s.launch.weather; const launch = this.mode === 'flight' && this.run ? this.run.launch : this.mode === 'results' && this.tape ? this.tape.flight.launch : s.launch;
    void W; if (launch.timeOfDay !== this.hour) { this.hour = launch.timeOfDay; env.setHour(this.hour); } world.setWind?.(launch.weather.windFrom, launch.weather.windSpeed);
    this.d.vfx.setForceArrows(s.showForces && (this.mode === 'flight' || this.wasReplaying)); this.d.vfx.setTrail(this.mode === 'results' && this.wasReplaying); this.craft.aspect = engine.camera.aspect; this.craft.reduced = s.settings.reducedMotion; let shot: Shot; let focus = this.player.pos, radius = 13;
    switch (this.mode) {
      case 'field': shot = this.flow.update(dt, ctx.time, engine.camera.aspect, s.settings.reducedMotion); engine.nearOverride = null; if (s.fieldStep === 'aimRail') { focus = this.flow.railFoot; radius = 7; } if (s.fieldStep === 'aimRail') { if ((this.boxT -= dt) <= 0) { this.boxT = 0.3; const q = document.querySelector('.af-aim, .tv-aim')?.getBoundingClientRect(); if (q && q.width) { const side = q.top < innerHeight * 0.3 || q.left > innerWidth * 0.5; this.boxX = side ? (q.left + (innerWidth < 1300 && innerHeight > 500 && !TV ? 280 : 0)) / innerWidth - 1 : 0; this.boxY = side ? 0 : 1 - q.top / innerHeight; } } aimOff(shot, this.boxX, this.boxY, engine.camera.aspect); } this.model.update(dt); break;
      case 'armed': shot = this.armed(dt); focus = this.armCut > 0 ? this.flow.railFoot : this.player.pos; radius = this.armCut > 0 ? 9 : 40; break;
      case 'flight': shot = this.fly(ctx); this.focusMid(this.run!.snap); focus = this.mid; radius = Math.max(8, this.craft.length * 3 + 4); break;
      default: shot = this.review(ctx); focus = this.wasReplaying ? this.mid : this.focus; radius = Math.max(8, this.craft.length * 3 + 4);
    }
    if (this.mode !== 'field') this.rail.update(dt); this.shadowR = damp(this.shadowR, radius, 6, dt); env.setShadowFocus(focus, this.shadowR);
    op.apply(shot, dt); engine.camera.updateMatrixWorld(); if (this.smoke) { for (; this.settle > 0; this.settle--) this.d.vfx.update(this.smoke, ctx, 0.2); this.d.vfx.update(this.smoke, ctx, this.smokeDt); this.smoke = null; } world.update(ctx, this.player.pos);
  }
  private focusMid(s: SimSnapshot): void { const b = s.bodies[0]; this.mid.set(0, b.length / 2, 0).applyQuaternion(this.q.set(b.quat[0], b.quat[1], b.quat[2], b.quat[3])); this.mid.x += b.origin[0]; this.mid.y += b.origin[1]; this.mid.z += b.origin[2]; }

  private boom = new THREE.Vector3();
  private armed(dt: number): Shot {
    const s = this.shot, F = this.flow.railFoot, P = this.player.pos, L = this.craft.length = this.model.length; this.armT += dt; const { input } = this.d; input.look(this.look); input.zoom(); this.rail.boom.updateWorldMatrix(true, false); const top = this.tmp2.set(0, 0.25 + L * 0.5, 0).applyMatrix4(this.rail.boom.matrixWorld);
    this.player.update(dt, null, 0); this.player.ch.lookAt(this.mid.copy(top));
    if (this.counting && !pause.on) {
      this.cd -= dt; const n = Math.max(0, Math.ceil(this.cd)); if (n !== this.cdLast) { this.cdLast = n; set({ countdown: n }); audio.countdown(n); } if (this.cd <= 0) { this.d.liftOff(); return s; }
      const c = this.cd > 6.05 ? 0 : this.cd > 3.05 ? 1 : 2; if (c !== this.armCut) { this.armCut = c; if (c > 0) { this.d.op.cut(); this.d.engine.environment.cut(); this.armT = 0; } }
    }
    this.d.engine.nearOverride = null; const slow = get().settings.reducedMotion ? 0 : 1, wide = this.craft.aspect < 1 ? 1.5 : 1; const g = (p: THREE.Vector3, h: number): void => { const y = this.d.world.heightAt(p.x, p.z) + h; if (p.y < y) p.y = y; };
    if (this.armCut <= 0) { // over the engineer's shoulder, long lens
      const d = this.tmp.subVectors(F, P).setY(0).normalize(), back = 5.6 - Math.min(0.6, this.armT * 0.04) * slow, side = TV && !this.counting ? 1.35 : 1.9; s.pos.copy(P).addScaledVector(d, -back); s.pos.x += -d.z * side; s.pos.z += d.x * side; s.pos.y = P.y + 1.75; g(s.pos, 0.8); s.target.copy(top); s.target.y = Math.min(top.y, s.pos.y + 6); s.fov = 27 * wide;
      if (TV) { // a wall or a bed close behind: come forward of it and widen the lens to match, so nobody launches from inside a bush
        const chest = this.mid.copy(P); chest.y += 1.2; const k = this.boom.subVectors(s.pos, chest), full = k.length(), hit = this.solids.cast(chest, k.divideScalar(full), full + 0.8, 0.2);
        if (hit < full + 0.8) { const now = Math.max(1.5, hit - 0.8); s.pos.copy(chest).addScaledVector(k, now); s.fov = Math.min(58, 2 * Math.atan(Math.tan(s.fov * Math.PI / 360) * full / now) * 180 / Math.PI); }
      } s.up.set(0, 1, 0); aimOff(s, TV && !this.counting ? 0.62 : this.craft.aspect > 1 ? 0.42 : 0.3, this.counting ? -0.05 : 0.42, this.craft.aspect); s.near = 0.1; return s;
    }
    const sun = Math.atan2(this.craft.sun.x, this.craft.sun.z), a = sun + (this.armCut === 1 ? 0.8 : -0.75) + this.armT * 0.03 * slow, r = this.armCut === 1 ? (1.9 + L * 1.5) * wide - this.armT * 0.12 * slow : (1 + L * 0.62) * wide;
    s.pos.set(F.x + Math.sin(a) * r, 0, F.z + Math.cos(a) * r); s.pos.y = this.d.world.heightAt(s.pos.x, s.pos.z) + (this.armCut === 1 ? 0.35 : 0.3 + L * 0.15); const k = this.tmp.subVectors(s.pos, top), free = k.length(), hit = this.solids.cast(top, k.divideScalar(free), free, 0.15); if (hit < free - 0.5) s.pos.copy(top).addScaledVector(k, Math.max(0.8, hit)); s.target.copy(top); if (this.armCut === 2) s.target.y -= L * 0.2; s.fov = 46; s.up.set(0, 1, 0); aimOff(s, this.craft.aspect > 1 ? (this.armCut === 1 ? -0.42 : 0.42) : 0, this.craft.aspect > 1 ? -0.05 : -0.4, this.craft.aspect); s.near = 0.08; return s;
  }

  private fly(ctx: FrameCtx): Shot {
    const r = this.run!, dir = this.director!, { engine, world, input, op } = this.d, s = get(), warp = pause.on ? 0 : s.timeScale, dt = ctx.dt; const ev = this.closing ? [] : r.update(ctx, warp); this.smoke = r.snap; this.smokeDt = this.closing || r.sim.done ? dt : dt * warp; const snap = r.snap, b = snap.bodies[0]; this.focusMid(snap);
    this.splash(ev); for (const e of ev) this.happen(e, warp, dir); if (ev.length) set({ events: [...get().events, ...ev] });
    const shot = dir.update(dt, snap, warp, input); if (dir.cut) { op.cut(); engine.environment.cut(); } engine.nearOverride = dir.near; const cam = dir.current === 'landing' ? 'tracking' : dir.current === 'wide' ? 'chase' : dir.current; if (!dir.isManual && cam !== this.autoCam) { this.autoCam = cam; set({ cameraMode: cam }); }
    this.effects(ctx, snap, shot, dir.current === 'onboard');
    if (!this.thumb && dir.cut && snap.phase === 'boost' && snap.altitude > this.craft.length * 2) this.portrait(); else if (!this.thumb && snap.phase === 'boost' && snap.altitude > Math.max(26, this.craft.length * 12)) this.portrait();
    this.snapT -= dt; if (this.snapT <= 0) { this.snapT = 1 / 15; set({ snap: structuredClone(snap) }); }
    // the engineer watches
    const ch = this.player.ch; ch.lookAt(this.mid); this.player.frozen = true; this.player.face(this.mid); this.player.update(dt, null, 0); world.setBlast(this.flow.railFoot, snap.phase === 'pad' || snap.altitude < 30 ? snap.throttle * (1 - snap.altitude / 30) : 0);
    // over?
    const still = b.landed || !b.alive && snap.heightAboveGround < 3 || r.sim.done; if ((still || !b.alive) && !pause.on) this.ended += dt; if (still && warp && warp !== 1 && this.ended < dt * 1.5) set({ timeScale: 1 }); if (this.ended > (b.alive ? 4 : 5.5) && !this.closing) this.close(); return shot;
  }
  /** the physics only knows a surface; say so when that surface is water */
  private splash(ev: FlightEvent[]): void { for (const e of ev) if (e.type === 'touchdown' && e.bodyId === 0) { const o = this.run!.snap.bodies[0].origin; if (this.d.world.isWater(o[0], o[2])) e.text = `Splashdown. ${e.text.replace(/^Touchdown at/, 'It met the water at')} It floats, so nothing is lost.`; } }
  private happen(e: FlightEvent, warp: number, dir: Director): void {
    const d = this.d.engine.camera.position.distanceTo(this.mid); audio.event(e, d); dir.onEvent(e.type, e.bodyId, warp); if (e.bodyId !== 0) return; const ch = this.player.ch;
    switch (e.type) {
      case 'liftoff': this.rail.kick(0.02); ch.setMood('wow', 6); break; case 'apogee': ch.setMood('star', 5); if (!this.cheered) { this.cheered = true; ch.play('jumpJoy'); } break; case 'main': ch.setMood('happy', 8); ch.play('wave'); break;
      case 'breakup': case 'motorBurst': this.d.engine.shake(clamp(30 / (d + 10), 0.1, 0.9)); ch.setMood('oops', 9); ch.play('facepalm'); break; case 'chuteFail': ch.setMood('worried', 9); break;
      case 'touchdown': ch.setMood('star', 9); ch.play('jumpJoy'); break; case 'impact': this.d.engine.shake(clamp(14 / (d + 8), 0, 0.7)); ch.setMood('oops', 9); ch.play('facepalm'); break; case 'separation': ch.play('thumbsUp'); break; default: break;
    }
  }
  /** sound and shake for whichever camera is looking */
  private effects(ctx: FrameCtx, snap: SimSnapshot, shot: Shot, onboard: boolean): void {
    const d = Math.max(0.5, shot.pos.distanceTo(this.mid)), live = !pause.on && (snap.thrust > 1 || snap.speed > 3); if (live) { audio.engine({ throttle: snap.throttle, thrust: snap.thrust, distance: d, airDensity: snap.airDensity, speed: snap.speed, mach: snap.mach }); this.soundOn = true; } else if (this.soundOn) { audio.engine(null); this.soundOn = false; }
    const air = SITES[this.site].atmosphere ? smoothstep(snap.airDensity, 0, 0.3) : 0, roar = pause.on ? 0 : snap.throttle * Math.min(1, Math.sqrt(snap.thrust) / 70); const k = onboard ? roar * 0.34 : roar * Math.max(air, d < 12 ? 0.35 : 0) * clamp(16 / (d + 6), 0, 0.75); if (k > 0.03 && ctx.dt > 0) this.d.engine.shake(k);
  }
  /** one good picture for the logbook: rocket on its flame, three-quarter view */
  private portrait(): void {
    const { engine } = this.d, c = engine.camera, keepP = c.position.clone(), keepQ = c.quaternion.clone(), f = c.fov, near = engine.nearOverride, L = this.craft.length, a = Math.atan2(this.craft.sun.x, this.craft.sun.z) + 0.7, D = 1.2 + L * 2.5; c.position.set(this.mid.x + Math.sin(a) * D, this.mid.y - L * 0.35, this.mid.z + Math.cos(a) * D); const g = this.d.world.heightAt(c.position.x, c.position.z) + 0.5; if (c.position.y < g) c.position.y = g; c.fov = 40; c.up.set(0, 1, 0); this.tmp.copy(this.mid); this.tmp.y -= L * 0.35; c.lookAt(this.tmp); engine.nearOverride = 0.1; engine.environment.cut();
    try { this.thumb = engine.capture(640, 360); } catch (e) { console.warn('No portrait', e); this.thumb = ''; } c.position.copy(keepP); c.quaternion.copy(keepQ); c.fov = f; c.updateProjectionMatrix(); engine.nearOverride = near; engine.environment.cut();
  }
  /** for flights that were skipped before the picture was taken */
  lateThumbnail(): string | undefined { try { return this.d.engine.capture(640, 360); } catch { return undefined; } }

  private review(ctx: FrameCtx): Shot {
    const { engine, input, op, world } = this.d, R = useReplay.getState(), t = this.tape!, dt = ctx.dt, h = (x: number, z: number): number => world.heightAt(x, z), asp = this.craft.aspect; const replaying = R.flight?.id === t.flight.id && (R.touched || R.playing || R.fullscreen);
    this.player.update(dt, null, 0);
    if (replaying) {
      const want = R.t, jump = want < this.tapeT - 1e-4 || want > this.tapeT + 2 * Math.max(1, R.rate); if (!this.wasReplaying || jump) { this.d.vfx.clear(); this.d.vfx.begin(t.flight.design, analysisOf(t), t.flight.launch, h); this.director = new Director(this.craft); this.director.choose(want < 0.6 ? 'pad' : 'chase'); this.director.choose(null); op.cut(); if (!this.wasReplaying) this.flow.toSafety(); }
      const sim = jump ? 0 : Math.max(0, want - this.tapeT), ev = t.seek(want, h); this.tapeT = want; this.wasReplaying = true; this.tapeFleet!.sync(t.snapshot); this.focusMid(t.snapshot); if (!jump) for (const e of ev) { this.d.vfx.onEvent(e, t.snapshot); this.director!.onEvent(e.type, e.bodyId, R.rate); audio.event(e, engine.camera.position.distanceTo(this.mid)); }
      this.smoke = t.snapshot; this.smokeDt = sim; const s = this.director!.update(dt, t.snapshot, R.playing ? R.rate : 0, input); if (this.director!.cut) { op.cut(); engine.environment.cut(); } engine.nearOverride = this.director!.near; this.player.ch.lookAt(this.mid); if (R.playing) this.effects(ctx, t.snapshot, s, this.director!.current === 'onboard'); else audio.engine(null);
      this.shot.copy(s); if (!R.fullscreen && asp > 1) aimOff(this.shot, -0.62, 0, asp); return this.shot;
    }
    if (this.wasReplaying) { this.wasReplaying = false; audio.engine(null); this.rest(t.flight, analysisOf(t)); op.cut(); }
    engine.nearOverride = null; if (this.afloat && !this.lost) { t.swell += dt; t.seek(flightEnd(t.flight) + 3, h); this.tapeFleet!.sync(t.snapshot); } this.smoke = t.snapshot; this.smokeDt = dt; this.player.ch.lookAt(this.lost ? null : this.focus);
    input.look(this.look); this.orbitZoom = clamp(this.orbitZoom * Math.exp(input.zoom() * 0.12), 0.5, 3); this.orbit += (get().settings.reducedMotion ? 0 : dt * 0.055) - this.look.x; this.orbitEl = clamp(this.orbitEl + this.look.y, 0.02, 1.2);
    const s = this.shot, L = this.craft.length, r = (2.6 + (this.lost ? 3.5 : L * 1.5 + this.canopy * 0.9)) * this.orbitZoom, ce = Math.cos(this.orbitEl); s.target.copy(this.focus); s.target.y += this.lost ? 1.2 : 0.55; s.pos.set(Math.sin(this.orbit) * ce, Math.sin(this.orbitEl), Math.cos(this.orbit) * ce).multiplyScalar(r).add(s.target); const g = h(s.pos.x, s.pos.z) + 0.45; if (s.pos.y < g) s.pos.y = g; s.fov = 44; s.near = 0.08; s.up.set(0, 1, 0); aimOff(s, asp > 1 ? -0.62 : 0, asp > 1 ? 0.02 : 0.6, asp); return s;
  }
  /** off stage but kept warm for the way back */
  quiet(): void { this.reset(); this.mode = 'field'; set({ prompt: null }); }
  /** let go of the world but keep the shared engineer */
  dispose(): void { this.reset(); this.unsubs.forEach((f) => f()); this.flow.dispose(); this.rail.dispose(); this.model.dispose(); this.d.vfx.group.removeFromParent(); this.player.ch.group.removeFromParent(); this.d.world.dispose(); this.group.removeFromParent(); const v = this.d.vfx as IVfx & { dispose?(): void }; v.dispose?.(); }
}
const cache = new WeakMap<ReplayTape, DesignAnalysis>();
function analysisOf(t: ReplayTape): DesignAnalysis { let a = cache.get(t); if (!a) { a = t.analysis ?? analyseDesign(t.flight.design, t.flight.launch); cache.set(t, a); } return a; }
export { smoothstep };
