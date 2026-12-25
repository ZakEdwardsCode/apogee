/** On foot: rail off the rack, plant, aim, fetch the rocket, load it, walk clear, open the launch box. */
import * as THREE from 'three';
import type { IWorld } from '@/core/contracts';
import { get, set, useGame, type FieldStep } from '@/core/store';
import type { LaunchConfig } from '@/core/types';
import { audio, handling } from '@/audio';
import type { RocketModel } from '@/rocket/model';
import { safeDistance, setFieldInfo } from '@/ui/field/state';
import { Shot, smooth, type CameraOperator } from '../camera/Shot';
import { TV } from '@/xbox/tv';
import type { FollowCamera } from '../camera/FollowCamera';
import type { Input } from '../input';
import { facing, useErrand } from './errand';
import type { Solids } from './colliders';
import { Beacon, Pin, SafeRing } from './Markers';
import type { Player } from './Player';
import { FOOT_LIFT, Rail, STANDOFF, railQuat } from './Rail';
import type { Spot } from './props';

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils; const V = THREE.Vector3;
const LOAD = 4.4;

export interface FieldDeps {
  world: IWorld; solids: Solids; player: Player; rail: Rail; model: RocketModel; op: CameraOperator; follow: FollowCamera; input: Input; root: THREE.Group;
  rack: Spot; stand: Spot; console: Spot | null;
  /** fade out, do it, fade in */
  blink(fn: () => void): void;
  /** the launch box: hand over to the countdown */
  arm(): void;
}

export class FieldFlow {
  readonly pin = new Pin(); readonly ring = new SafeRing(); private beacons: Beacon[] = []; readonly shot = new Shot();
  private t = 0; private stepT = 0; private holding: 'rail' | 'rocket' | null = null; planted = false; loaded = false; private ghostK = { ok: false, why: '' };
  private ghostPos = new V(); private anim: { kind: 'deploy' | 'load'; t: number; from: THREE.Matrix4; done: boolean } | null = null; private p = new V(); private q = new V(); private foot = new V(); private infoT = 0;
  private aimYaw = 0; private aimPitch = 0.18; private aimZoom = 1; private look = { x: 0, y: 0 }; private unsub: () => void; private wasMode = ''; safe = 30; private m = new THREE.Matrix4(); private m2 = new THREE.Matrix4(); private quat = new THREE.Quaternion(); private scl = new V();
  constructor(private d: FieldDeps) {
    for (const s of d.world.launchSpots) { const b = new Beacon('#ffd15a'); this.p.set(...s.position); this.p.y = d.world.heightAt(this.p.x, this.p.z); b.set(this.p, d.world.normalAt(this.p.x, this.p.z)); this.beacons.push(b); d.root.add(b.group); }
    d.root.add(this.pin.mesh, this.ring.mesh, d.rail.group);
    this.unsub = useGame.subscribe((s) => s.launch, (l) => this.onLaunch(l));
  }
  private get step(): FieldStep { return get().fieldStep; }
  private go(s: FieldStep): void { if (get().fieldStep !== s) set({ fieldStep: s }); this.stepT = 0; }
  private prompt(text: string | null, key = 'E'): void { const p = get().prompt; if (text === null) { if (p) set({ prompt: null }); } else if (p?.text !== text || p.key !== key) set({ prompt: { key, text } }); }

  spec(): void {
    const s = get(), m = this.d.model, a = s.analysis; const r = Math.max(...s.design.stages.map((q) => q.body.diameter)) / 2;
    this.d.rail.setSpec({ length: s.launch.railLength, offset: m.railOffset, radius: r, mass: a?.massWet ?? 5 }); this.safe = safeDistance(a, s.design.stages.map((q) => q.cluster));
  }
  private onLaunch(l: LaunchConfig): void { this.spec(); if (this.planted) { this.d.rail.setAim(l.tilt, l.azimuth); } }

  /** everything back on its rack */
  begin(stroll = false): void {
    const { rail, player, world } = this.d; this.anim = null; this.planted = this.loaded = false; this.holding = null; player.ch.setCarry(null); player.frozen = false; player.goal = null; this.spec();
    rail.group.visible = false; rail.setGhost(null); rail.setLowered(0, 0); rail.setDeploy(1); this.layOnRack(); this.standRocket();
    const sp = world.spawn; player.place(sp.position[0], sp.position[2], headingOf(sp.heading)); this.d.follow.reset(player); this.d.solids.extra.length = 0; this.ring.show(false); this.go(stroll ? 'stroll' : 'carryRail'); this.prompt(null);
  }
  /** rail stays where it was, a fresh rocket is already on it, and the player is at a safe distance */
  relaunch(): void {
    const l = get().launch; this.anim = null; this.holding = null; this.d.player.ch.setCarry(null); this.spec(); this.d.rail.folded.removeFromParent(); this.foot.set(...l.position); this.d.solids.extra.length = 0; /* something may have been built there since */ if (!this.d.solids.clear(this.foot.x, this.foot.z, 1.15)) this.foot.copy(this.bestSpot()); this.plantAt(this.foot, false); this.mountRocket(); this.toSafety(); this.go('ready');
  }
  /** the rail as it stood for a past flight, nothing on it */
  showPlanted(l: LaunchConfig): void { this.anim = null; this.holding = null; this.loaded = false; this.d.player.ch.setCarry(null); this.d.rail.folded.removeFromParent(); this.spec(); this.foot.set(...l.position); const w = this.d.world; this.d.rail.setGhost(null); this.d.rail.group.visible = true; this.d.rail.place(this.foot, (x, z) => w.heightAt(x, z)); this.d.rail.setAim(l.tilt, l.azimuth); this.d.rail.setDeploy(1); this.d.rail.setLowered(0, 0); this.planted = false; this.ring.show(false); }
  private layOnRack(): void { const { rail, rack, root } = this.d; const f = rail.folded; root.add(f); f.position.copy(rack.position); f.position.y += rack.top; f.quaternion.setFromEuler(new THREE.Euler(Math.PI / 2, 0, rack.heading, 'YXZ')); f.rotation.set(0, 0, 0); f.quaternion.setFromAxisAngle(new V(0, 1, 0), rack.heading).multiply(new THREE.Quaternion().setFromAxisAngle(new V(1, 0, 0), Math.PI / 2)); f.position.add(this.p.set(0, -rail.foldedLength / 2, 0).applyQuaternion(f.quaternion)); f.visible = true; }
  private standRocket(): void {
    const { model, stand, root } = this.d; const g = model.group; root.add(g); g.visible = true; const r = Math.max(...get().design.stages.map((q) => q.body.diameter)) / 2;
    g.quaternion.setFromAxisAngle(new V(0, 1, 0), stand.heading).multiply(new THREE.Quaternion().setFromAxisAngle(new V(1, 0, 0), Math.PI / 2)); g.position.copy(stand.position); g.position.y += Math.max(stand.top + r, model.maxRadius + 0.05); g.position.add(this.p.set(0, -(get().analysis?.stages[0]?.cg ?? model.length * 0.45), 0).applyQuaternion(g.quaternion)); const L = model.length, y = g.position.y; this.d.solids.soft.length = 0; this.d.solids.soft.push({ type: 'box', x: g.position.x + Math.sin(stand.heading) * L / 2, z: g.position.z + Math.cos(stand.heading) * L / 2, hx: model.maxRadius, hz: L / 2, rotation: stand.heading, y0: y - model.maxRadius, y1: y + model.maxRadius });
  }
  private mountRocket(): void { this.d.solids.soft.length = 0; const g = this.d.model.group; this.d.rail.boom.add(g); g.position.set(0, STANDOFF, 0); g.quaternion.identity(); g.visible = true; this.loaded = true; }
  private plantAt(p: THREE.Vector3, animate: boolean): void {
    const { rail, world, solids } = this.d; const l = get().launch; this.foot.copy(p); this.foot.y = world.heightAt(p.x, p.z) + FOOT_LIFT; set({ launch: { ...l, position: [this.foot.x, this.foot.y, this.foot.z] } });
    rail.setGhost(null); rail.group.visible = true; rail.place(this.foot, (x, z) => world.heightAt(x, z)); rail.setAim(l.tilt, l.azimuth); rail.setDeploy(animate ? 0 : 1); this.planted = true; this.holding = null; solids.extra.length = 0; solids.extra.push({ type: 'cylinder', x: this.foot.x, z: this.foot.z, radius: 0.32, y0: this.foot.y - 1, y1: this.foot.y + 6 });
    this.ring.set(this.foot, this.safe, (x, z) => world.heightAt(x, z)); if (animate) this.anim = { kind: 'deploy', t: 0, from: new THREE.Matrix4(), done: false };
  }
  /** can the rail stand here? */
  private judge(x: number, z: number): { ok: boolean; why: string } {
    const { world, solids } = this.d; const h = world.heightAt(x, z); let lo = h, hi = h;
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, px = x + Math.sin(a) * 0.95, pz = z + Math.cos(a) * 0.95; if (world.isWater(px, pz)) return { ok: false, why: 'Too wet here' }; const q = world.heightAt(px, pz); lo = Math.min(lo, q); hi = Math.max(hi, q); }
    if (hi - lo > 0.42) return { ok: false, why: 'Too steep here' }; if (!solids.clear(x, z, 1.15)) return { ok: false, why: 'Something is in the way' }; return { ok: true, why: '' };
  }
  bestSpot(): THREE.Vector3 {
    const { world, player } = this.d; let best: THREE.Vector3 | null = null, bd = 1e9; for (const s of world.launchSpots) { const d = Math.hypot(s.position[0] - player.pos.x, s.position[2] - player.pos.z); if (d < bd && this.judge(s.position[0], s.position[2]).ok) { bd = d; best = new V(...s.position); } }
    if (best) return best; for (let r = 6; r < 120; r += 4) for (let i = 0; i < 16; i++) { const x = player.pos.x + Math.sin(i * 0.39 + r) * r, z = player.pos.z + Math.cos(i * 0.39 + r) * r; if (this.judge(x, z).ok) return new V(x, world.heightAt(x, z), z); } return player.pos.clone();
  }
  /** puts the player outside the ring with a clear view of the pad */
  toSafety(): void {
    const { world, solids, player, console: box } = this.d; let bs = -1e9, bx = this.foot.x + this.safe, bz = this.foot.z; const base = world.heightAt(this.foot.x, this.foot.z), dir = new V(), eye = new V();
    const cz = box ? Math.atan2(box.position.x - this.foot.x, box.position.z - this.foot.z) : 0; if (box) { const d = Math.hypot(box.position.x - this.foot.x, box.position.z - this.foot.z); if (d >= this.safe && d < this.safe * 2.5) { bx = box.position.x; bz = box.position.z; bs = 2.2; const e = 1.5 / d; bx += (bx - this.foot.x) * e; bz += (bz - this.foot.z) * e; if (!solids.clear(bx, bz, 0.5)) bs = -1e9; } }
    for (let i = 0; i < 24; i++) for (const k of [1.06, 1.25]) { const a = cz + i * Math.PI / 12, r = this.safe * k, x = this.foot.x + Math.sin(a) * r, z = this.foot.z + Math.cos(a) * r; if (world.isWater(x, z) || !solids.clear(x, z, 0.8)) continue; const h = world.heightAt(x, z); eye.set(x, h + 1.6, z); dir.set(this.foot.x - x, base + 1.5 - h - 1.6, this.foot.z - z); const L = dir.length(); dir.divideScalar(L); const sc = solids.cast(eye, dir, L - 1.5, 0.05) / L * 3 - Math.abs(h - base) * 0.08 - k * 0.2 - Math.abs(Math.atan2(Math.sin(a - cz), Math.cos(a - cz))) * 0.1; if (sc > bs) { bs = sc; bx = x; bz = z; } }
    player.goal = null; player.frozen = false; player.place(bx, bz, 0); player.face(this.foot); this.d.follow.reset(player, player.heading + 0.2, 0.06);
  }

  /** the player beside something, looking at it */
  private beside(p: THREE.Vector3, r: number): void { const { player } = this.d; let bx = p.x, bz = p.z + r; for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r; if (this.d.solids.clear(x, z, 0.4) && !this.d.world.isWater(x, z)) { bx = x; bz = z; break; } } player.place(bx, bz, 0); player.face(p); this.d.follow.reset(player, player.heading + 0.42, 0.12); }
  /** "put it back": one step the other way, for when it was not meant */
  undo(): void {
    if (this.anim) return; const { player, rail, input, op } = this.d;
    const again = (): void => this.d.blink(() => { this.holding = null; this.beside(this.foot, 2.4); this.startAim(); });
    switch (this.step) {
      case 'carryRail': if (this.holding !== 'rail') return; player.ch.setCarry(null); this.holding = null; rail.setGhost(null); rail.group.visible = false; this.layOnRack(); this.prompt(null); handling('railClank'); return;
      case 'aimRail': if (this.loaded) return; // it stays planted with a rocket on it
        this.planted = false; this.d.solids.extra.length = 0; this.ring.show(false); player.frozen = false; input.wantLock = true; this.takeRail(); this.go('carryRail'); this.d.follow.reset(player, player.heading); op.blend(0.8); return;
      case 'loadRocket': player.ch.setCarry(null); this.holding = null; this.standRocket(); this.go('fetchRocket'); handling('pickup'); return;
      case 'fetchRocket': case 'walkBack': case 'ready': again(); return;
      default: return;
    }
  }
  /** "take me there": the current errand, done */
  skip(): void {
    if (this.step === 'stroll') return;
    if (this.anim) { this.anim.t = Math.max(this.anim.t, this.anim.kind === 'load' ? LOAD - 0.05 : 1.15); return; } const { player, rail } = this.d;
    this.d.blink(() => {
      switch (this.step) {
        case 'carryRail': { const s = this.bestSpot(); player.ch.setCarry(null); rail.folded.removeFromParent(); this.plantAt(s, false); this.beside(this.foot, 2.4); this.startAim(); break; }
        case 'aimRail': this.lockAim(); break;
        case 'fetchRocket': this.takeRocket(); this.beside(this.foot, 2.6); break;
        case 'loadRocket': player.ch.setCarry(null); this.mountRocket(); this.beside(this.foot, 3); this.holding = null; this.go('walkBack'); break;
        case 'walkBack': this.toSafety(); this.go('ready'); break;
        case 'ready': this.d.arm(); break;
      }
    });
  }
  private startAim(): void { this.d.player.frozen = true; this.go('aimRail'); this.d.input.wantLock = false; this.d.input.releaseLock(); const p = this.d.player.pos; this.aimYaw = Math.atan2(p.x - this.foot.x, p.z - this.foot.z) + 1.15; this.aimPitch = 0.1; this.aimZoom = 1; }
  private lockAim(): void { this.d.player.frozen = false; this.d.input.wantLock = true; handling('latch'); this.d.rail.kick(0.012); const pl = this.d.player; this.go(this.loaded ? 'walkBack' : 'fetchRocket'); pl.ch.play('thumbsUp'); if (!this.loaded) pl.face(this.d.stand.position); this.d.follow.reset(pl, pl.heading - 0.12); this.d.op.blend(0.9); }
  private takeRail(): void { const { rail, player } = this.d; this.holding = 'rail'; this.stepT = 0; rail.folded.visible = true; player.ch.setCarry({ object: rail.folded, balance: rail.foldedLength * 0.42, length: rail.foldedLength, radius: 0.085, mass: 6 + get().launch.railLength }); handling('pickup'); }
  private takeRocket(): void {
    const { model, player } = this.d; const s = get(), r = Math.max(...s.design.stages.map((q) => q.body.diameter)) / 2; player.ch.setCarry({ object: model.group, balance: s.analysis?.stages[0]?.cg ?? model.length * 0.45, length: model.length, radius: r, mass: s.analysis?.massWet ?? 5 }); this.d.solids.soft.length = 0; this.holding = 'rocket'; this.go('loadRocket');
  }
  private startLoad(): void {
    const { model, player, root } = this.d; model.group.updateWorldMatrix(true, false); const from = model.group.matrixWorld.clone(); this.anim = { kind: 'load', t: 0, from, done: false }; this.holding = null; player.frozen = true; void root;
    player.ch.setCarry(null); this.d.root.attach(model.group); this.d.op.blend(0.7); handling('swing'); this.d.input.releaseLock();
    const L = get().launch.railLength, reach = Math.sin(1.22) * L; this.loadSide = player.pos.x >= this.foot.x ? 1 : -1; this.loadEnd.set(this.foot.x + this.loadSide * (0.72 + get().design.stages[0].body.diameter), 0, this.foot.z - Math.min(reach, 5) * 0.62); player.goal = null;
  }
  private lean = { x: 0, y: 0 }; private leanV = { x: 0, y: 0 };
  private loadSide = 1; private loadEnd = new V();

  update(dt: number, time: number, aspect: number, reduced: boolean): Shot {
    const d = this.d, { player, rail, input, world, follow } = d; this.t = time; this.stepT += dt; const step = this.step; const use = input.takeInteract(), idle = use && !get().prompt && step !== 'aimRail'; let shot: Shot | null = null; const cam = d.op.camera;
    rail.update(dt); if (this.anim) shot = this.animate(dt);
    let near = 0; const dist = (p: THREE.Vector3): number => Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
    if (!this.anim) switch (step) {
      case 'carryRail':
        if (this.holding !== 'rail') { near = dist(d.rack.position); if (near < 2.3) { this.prompt('Pick up the launch rail'); if (use) this.takeRail(); } else this.prompt(null); }
        else {
          const h = player.heading, reach = 2.1; this.p.set(player.pos.x + Math.sin(h) * reach, 0, player.pos.z + Math.cos(h) * reach); this.ghostPos.x = this.stepT < 0.05 || this.ghostPos.distanceToSquared(this.p) > 400 ? this.p.x : damp(this.ghostPos.x, this.p.x, 14, dt); this.ghostPos.z = damp(Math.abs(this.ghostPos.z - this.p.z) > 20 ? this.p.z : this.ghostPos.z, this.p.z, 14, dt); this.ghostPos.y = world.heightAt(this.ghostPos.x, this.ghostPos.z) + FOOT_LIFT;
          this.ghostK = this.judge(this.ghostPos.x, this.ghostPos.z); rail.setGhost(this.ghostK.ok); rail.group.visible = true; const l = get().launch; rail.place(this.ghostPos, (x, z) => world.heightAt(x, z)); rail.setAim(l.tilt, l.azimuth); rail.setDeploy(1);
          this.prompt(this.ghostK.ok ? 'Plant it here' : this.ghostK.why, this.ghostK.ok ? 'E' : '×'); if (use) { if (this.ghostK.ok) { rail.folded.removeFromParent(); player.ch.setCarry(null); this.plantAt(this.ghostPos, true); this.prompt(null); handling('railPlant'); } else { audio.ui('error'); player.ch.play('no'); } }
        } break;
      case 'aimRail': {
        this.prompt(null); if (use) { this.lockAim(); break; } const l = get().launch, s = Math.PI / 180; let dt1 = 0, da = 0; if (input.down('KeyW')) dt1 += 5 * s * dt; if (input.down('KeyS')) dt1 -= 5 * s * dt; if (input.down('KeyD')) da += 50 * s * dt; if (input.down('KeyA')) da -= 50 * s * dt; if (TV) { input.move(this.lean); const e = 1 - Math.exp(-14 * dt); this.leanV.x += (this.lean.x * Math.abs(this.lean.x) - this.leanV.x) * e; this.leanV.y += (this.lean.y * Math.abs(this.lean.y) - this.leanV.y) * e; dt1 = Math.abs(this.leanV.y) > 1e-3 ? this.leanV.y * 7 * s * dt : 0; da = Math.abs(this.leanV.x) > 1e-3 ? this.leanV.x * 80 * s * dt : 0; }
        if (dt1 || da) set({ launch: { ...l, tilt: clamp(l.tilt + dt1, 0, 15 * s), azimuth: (l.azimuth + da + Math.PI * 2) % (Math.PI * 2) } }); break; }
      case 'fetchRocket': near = dist(d.stand.position); if (near < 2.6) { this.prompt('Lift the rocket'); if (use) { this.takeRocket(); handling('pickup'); } } else if (!TV && dist(this.foot) < 2) { this.prompt('Adjust the aim'); if (use) this.startAim(); } else this.prompt(null); break;
      case 'loadRocket': near = dist(this.foot); if (near < 2.9 + get().launch.railLength * 0.06) { this.prompt('Slide it on the rail'); if (use) { this.prompt(null); this.startLoad(); } } else this.prompt(null); break;
      case 'walkBack': case 'ready': {
        near = dist(this.foot); const box = d.console ? dist(d.console.position) : 1e9, ok = near >= this.safe; if (step === 'walkBack' && ok) { this.go('ready'); audio.ui('success'); } else if (step === 'ready' && near < this.safe * 0.95) this.go('walkBack');
        if (ok) { this.prompt(box < 3 ? 'Open the launch box' : 'Get ready to launch'); if (use) { this.prompt(null); d.arm(); } } else if (!TV && near < 2.2) { this.prompt('Adjust the aim'); if (use) this.startAim(); } else this.prompt(null); break; }
    }
    if (idle && TV && !this.anim) player.hop(); // A with nothing to do is a jump
    // walking, camera
    const goal = step === 'carryRail' ? (this.holding === 'rail' ? null : d.rack) : step === 'fetchRocket' ? d.stand : null; const load = step === 'loadRocket' && !this.anim;
    if (goal) this.pin.point(goal.position, goal.top + 0.65); else if (load) this.pin.point(this.foot, Math.min(2.2, get().launch.railLength * 0.6)); else if (step === 'carryRail' && world.launchSpots.length) { const s = this.nearestSpot(); this.pin.point(s, 1.1); } else this.pin.point(null);
    this.pin.update(time, dt, cam); this.ring.show((step === 'walkBack' || step === 'ready') && !this.anim, step === 'ready'); this.ring.update(dt); const sb = step === 'carryRail' ? 1 : 0; for (const b of this.beacons) b.update(time, cam, sb);
    player.update(dt, this.anim || step === 'aimRail' ? null : input, follow.yaw); player.ch.lookAt(step === 'aimRail' || this.anim ? this.q.copy(this.foot).setY(this.foot.y + 1.4) : null);
    const mode = shot ? 'anim' : step === 'aimRail' ? 'aim' : 'walk'; if (mode !== this.wasMode) { if (this.wasMode) d.op.blend(mode === 'walk' ? 0.9 : 0.8); this.wasMode = mode; }
    if (!shot) shot = mode === 'aim' ? this.aimShot(dt, aspect) : follow.update(dt, player, input, aspect, reduced); else { input.look(this.look); input.zoom(); }
    const to = this.planted && step !== 'fetchRocket' ? this.foot : step === 'fetchRocket' ? d.stand.position : this.holding === 'rail' ? this.nearestSpot() : d.rack.position; this.p.set(0, 0, -1).applyQuaternion(cam.quaternion);
    facing.heading = Math.atan2(this.p.x, -this.p.z); facing.goal = step === 'stroll' ? null : Math.atan2(to.x - player.pos.x, -(to.z - player.pos.z));
    this.infoT -= dt; if (this.infoT <= 0) { this.infoT = 0.1; setFieldInfo({ heading: facing.heading, distance: this.planted ? dist(this.foot) : null, bearing: facing.goal }); if (TV) useErrand.setState({ held: this.holding, away: step === 'stroll' ? null : Math.round(dist(to)), short: this.planted ? Math.max(0, Math.ceil(this.safe - dist(this.foot))) : 0, busy: this.anim !== null, loaded: this.loaded }); }
    return shot;
  }
  private near = new V(); private nearestSpot(): THREE.Vector3 { let bd = 1e18; for (const s of this.d.world.launchSpots) { const e = (s.position[0] - this.d.player.pos.x) ** 2 + (s.position[2] - this.d.player.pos.z) ** 2; if (e < bd) { bd = e; this.near.set(s.position[0], this.d.world.heightAt(s.position[0], s.position[2]), s.position[2]); } } return this.near; }

  /** the whole rail in frame, left of the dial panel; drag to walk round it */
  private aimShot(dt: number, aspect: number): Shot {
    const s = this.shot, L = get().launch.railLength, input = this.d.input; input.look(this.look); this.aimYaw -= this.look.x; this.aimPitch = clamp(this.aimPitch + this.look.y, -0.1, 1.1); this.aimZoom = clamp(this.aimZoom * Math.exp(input.zoom() * 0.12), 0.55, 1.8); void dt;
    const len = Math.min(L, 5), r = (2.1 + len * 1.15) * this.aimZoom * (aspect < 1 ? 1.3 : 1), c = Math.cos(this.aimPitch); s.target.copy(this.foot); s.target.y += len * 0.44; s.pos.set(Math.sin(this.aimYaw) * c, Math.sin(this.aimPitch), Math.cos(this.aimYaw) * c).multiplyScalar(r).add(s.target); const g = this.d.world.heightAt(s.pos.x, s.pos.z) + 0.4; if (s.pos.y < g) s.pos.y = g; s.fov = 46; s.near = 0.08; s.up.set(0, 1, 0);
    this.p.subVectors(s.pos, s.target); const free = this.p.length(), k = this.d.solids.cast(s.target, this.p.normalize(), free, 0.2); if (k < free) s.pos.copy(s.target).addScaledVector(this.p, Math.max(1.2, k)); return s;
  }

  private animate(dt: number): Shot | null {
    const a = this.anim!, { rail, model, player, op } = this.d; a.t += dt; const L = get().launch.railLength;
    if (a.kind === 'deploy') { rail.setDeploy(clamp(a.t / 1.05, 0, 1)); if (a.t >= 1.15) { this.anim = null; rail.setDeploy(1); rail.kick(0.01); handling('railClank'); this.startAim(); } return null; }
    // load: rail tips over, rocket goes on at the tip, slides home, rail swings back up
    const low = 1.22, down = smooth(a.t / 0.9), up = smooth((a.t - 2.75) / 1.35); rail.setLowered(low * (down - up), 0);
    if (a.t < 0.9) { player.goal = null; player.pos.x = damp(player.pos.x, this.loadEnd.x, 6, dt); player.pos.z = damp(player.pos.z, this.loadEnd.z, 6, dt); player.pos.y = this.d.world.heightAt(player.pos.x, player.pos.z); player.turnTo(this.foot, dt); }
    const slide = Math.max(0.3, L - 0.35), k = clamp((a.t - 1.35) / 0.95, 0, 1), y = STANDOFF + slide * (1 - k * k * (1.6 - 0.6 * k)), on = smooth((a.t - 0.55) / 0.8);
    if (model.group.parent !== rail.boom) { rail.boom.updateWorldMatrix(true, false); this.m.copy(rail.boom.matrixWorld).multiply(this.m2.makeTranslation(0, y, 0)); if (on < 1) { this.m.decompose(this.p, this.quat, this.scl); const fp = this.q, fq = new THREE.Quaternion(); a.from.decompose(fp, fq, this.scl); fp.lerp(this.p, on); fp.y += Math.sin(on * Math.PI) * 0.25; fq.slerp(this.quat, on); model.group.position.copy(fp); model.group.quaternion.copy(fq); } else { this.m.decompose(model.group.position, model.group.quaternion, this.scl); } }
    if (k >= 1 && !a.done) { a.done = true; handling('latch'); rail.kick(0.02); } if (a.done && model.group.parent !== rail.boom) this.mountRocket();
    if (a.t - dt < 1.35 && a.t >= 1.35) handling('slideOn'); if (a.t - dt < 2.75 && a.t >= 2.75) handling('swing');
    const s = this.shot, yaw = -this.loadSide * 1.15; const mid = Math.min(L, 4) * 0.5; s.target.set(this.foot.x, this.foot.y + lerp(0.9, mid + 0.2, up), this.foot.z - mid * (1 - up) * 0.9); const R = 3.4 + Math.min(L, 6) * 0.95; s.pos.set(this.foot.x + Math.sin(yaw) * R, this.foot.y + lerp(1.5, 0.9, up), this.foot.z + Math.cos(yaw) * R * 0.75); const g = this.d.world.heightAt(s.pos.x, s.pos.z) + 0.5; if (s.pos.y < g) s.pos.y = g; s.fov = 44; void smoothstep;
    if (a.t >= LOAD) { this.anim = null; rail.setLowered(0, 0); rail.kick(0.014); audio.ui('success'); player.frozen = false; player.ch.play('thumbsUp'); this.d.input.wantLock = true; this.d.follow.reset(player, Math.atan2(this.foot.x - player.pos.x, this.foot.z - player.pos.z) + 0.4, 0.1); this.go('walkBack'); op.blend(1); } return s;
  }
  /** beacons, arrows and rings out of the picture */
  hush(): void { for (const b of this.beacons) b.update(0, this.d.op.camera, 0); this.pin.point(null); this.pin.mesh.visible = false; this.ring.show(false); this.ring.mesh.visible = false; if (get().prompt) set({ prompt: null }); }
  get busy(): boolean { return this.anim !== null; }
  /** where the rocket sits when the countdown starts */
  padPose(out: THREE.Vector3, q: THREE.Quaternion): void { const l = get().launch; railQuat(l.tilt, l.azimuth, q); out.set(0, STANDOFF, 0).applyQuaternion(q).add(this.foot); }
  get railFoot(): THREE.Vector3 { return this.foot; }
  dispose(): void { this.unsub(); this.pin.dispose(); this.ring.dispose(); this.beacons.forEach((b) => b.dispose()); }
}
/** world headings are clockwise from north; ours are the angle whose forward is (sin, cos) */
export const headingOf = (azimuth: number): number => Math.PI - azimuth;
