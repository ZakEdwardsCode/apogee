/** The player: rig + our body, blended locomotion, foot placement, head look and carrying. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildBody, type Face, type MatKey, type Mood } from './body';
import { Gait } from './gait';
import { rotateWorld, twoBone } from './ik';

export type Emote = 'wave' | 'dance' | 'thumbsUp' | 'yes' | 'no' | 'jumpJoy' | 'facepalm' | 'sit';
const CLIP: Record<Emote, string> = { wave: 'Wave', dance: 'Dance', thumbsUp: 'ThumbsUp', yes: 'Yes', no: 'No', jumpJoy: 'Jump', facepalm: 'No', sit: 'Sitting' };
export const SCALE = 0.37;
export const EYE = 1.32;

export interface MoveState {
  /** ground speed m/s and turn rate rad/s */
  speed: number; yawRate: number; grounded: boolean; vy: number; jumpSpeed: number; gravity: number;
  groundAt(x: number, z: number): number;
  /** standing on something that flies: legs straight, feet not looking for the ground */ hang?: boolean;
}
export interface Carry { object: THREE.Object3D; /** m along the object's +Y from its origin to the balance point */ balance: number; length: number; radius: number; mass: number }

const { clamp, lerp, damp } = THREE.MathUtils;
const V = THREE.Vector3;
const _a = new V(), _b = new V(), _c = new V(), _d = new V(), _e = new V(), _t = new V();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4();
const UP = new V(0, 1, 0);

interface Leg { foot: THREE.Object3D; upper: THREE.Object3D; lower: THREE.Object3D; end: THREE.Vector3; pos: THREE.Vector3; /** how it points when standing */ flat: THREE.Quaternion; /** height of the ankle over the sole */ rest: number }
interface Arm { upper: THREE.Object3D; lower: THREE.Object3D; end: THREE.Vector3; palms: THREE.Object3D[]; knuckle: THREE.Object3D; index: THREE.Object3D; ring: THREE.Object3D; shoulder: THREE.Object3D }

export class Character {
  readonly group = new THREE.Group();
  /** carried things hang here; +Y of the object points forwards */
  readonly mount = new THREE.Group();
  readonly materials: Record<MatKey, THREE.MeshPhysicalMaterial>;
  onFootstep: ((side: 0 | 1, force: number) => void) | null = null;
  private lean = new THREE.Group();
  private mixer: THREE.AnimationMixer; private act = new Map<string, THREE.AnimationAction>();
  private bones = new Map<string, THREE.Bone>();
  private legs: Leg[]; private arms: Record<'L' | 'R', Arm>;
  private gait = new Gait(); private wLoco = 0; private wAir = 0; private at = new V(); private vel = new V(); private was = new V(); private placed = false; private bodyY = 0.52; private legLen = 0.56;
  private emote: { kind: Emote; t: number; len: number; w: number; loop: boolean } | null = null;
  private lookTarget: THREE.Vector3 | null = null; private look = { yaw: 0, pitch: 0 };
  private wHang = 0; private carry: Carry | null = null; private wCarry = 0; private wOver = 0; private sway = { yaw: 0, vy: 0, pitch: 0, vp: 0 };
  private blink = 2; private mood: Mood = 'calm'; private moodT = 0; private time = 0; private hipDrop = 0; private slope = new THREE.Quaternion();
  /** the pose exactly as the mixer left it: the mixer only rewrites values that change, so our edits must be undone first */
  private clean: { b: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion }[];
  private face: Face; private meshes: THREE.SkinnedMesh[]; /** see the constructor */ readonly shadow: THREE.SkinnedMesh; private land = 0;

  static async load(url = '/assets/game/engineer-rig.glb'): Promise<Character> {
    const [g] = await Promise.all([new GLTFLoader().loadAsync(url), document.fonts?.load('800 92px "Rubik Variable"').catch(() => null)]);
    return new Character(g.scene, g.animations);
  }

  constructor(rig: THREE.Object3D, clips: THREE.AnimationClip[]) {
    rig.updateMatrixWorld(true); rig.traverse((o) => { if (o !== rig) this.bones.set(o.name, o as THREE.Bone); });
    // measure the clips before anything is scaled
    this.mixer = new THREE.AnimationMixer(rig);
    for (const c of clips) this.act.set(c.name, this.mixer.clipAction(c));
    const B = (n: string): THREE.Bone => this.bones.get(n)!;
    const body = buildBody({ bones: this.bones, root: rig }); this.meshes = body.meshes; this.materials = body.materials; this.face = body.face;
    this.legs = (['L', 'R'] as const).map((s) => { const lower = B(`LowerLeg${s}`), foot = B(`Foot${s}`); return { foot, upper: B(`UpperLeg${s}`), lower, end: lower.worldToLocal(new V().setFromMatrixPosition(foot.matrixWorld)), pos: new V(), flat: new THREE.Quaternion(), rest: 0 }; });
    const arm = (s: 'L' | 'R'): Arm => { const lower = B(`LowerArm${s}`), palm = B(`Palm2${s}`); return { upper: B(`UpperArm${s}`), lower, end: lower.worldToLocal(new V().setFromMatrixPosition(palm.matrixWorld)), palms: ['Palm1', 'Palm2', 'Palm3', 'Thumb'].map((p) => B(p + s)), knuckle: B(`Middle1${s}`), index: B(`Index${s}`), ring: B(`Ring1${s}`), shoulder: B(`Shoulder${s}`) }; };
    this.arms = { L: arm('L'), R: arm('R') };
    for (const n of ['Idle', 'Walking', 'Running', 'Jump', 'WalkJump', ...new Set(Object.values(CLIP))]) { const a = this.act.get(n)!; a.play(); a.weight = 0; a.timeScale = 0; }
    this.act.get('Idle')!.weight = 1;
    this.clean = [...this.bones.values()].map((b) => ({ b, p: b.position.clone(), q: b.quaternion.clone() }));
    this.lean.add(rig, ...this.meshes); this.lean.scale.setScalar(SCALE); this.group.add(this.lean, this.mount); this.group.rotation.order = 'YXZ';
    this.group.name = 'engineer';
    // one plain copy of the whole body, only ever drawn into the shadow picture: one thing to draw there instead of fourteen
    { const one = this.shadow = new THREE.SkinnedMesh(mergeGeometries(this.meshes.map((m) => { const g = new THREE.BufferGeometry(); for (const n of ['position', 'skinIndex', 'skinWeight']) g.setAttribute(n, m.geometry.attributes[n]!); if (m.geometry.index) g.setIndex(m.geometry.index); return g; }))!, new THREE.MeshBasicMaterial()); one.bind(this.meshes[0]!.skeleton, this.meshes[0]!.bindMatrix); one.frustumCulled = false; one.castShadow = true; one.visible = false; this.lean.add(one); }
    // how it stands, before anything moves
    this.mixer.update(0); this.group.updateMatrixWorld(true); this.bodyY = _a.setFromMatrixPosition(this.bones.get('Body')!.matrixWorld).y; const l = this.legs[0]; this.legLen = _a.setFromMatrixPosition(l.upper.matrixWorld).distanceTo(_b.setFromMatrixPosition(l.lower.matrixWorld)) + _b.distanceTo(_c.copy(l.end).applyMatrix4(l.lower.matrixWorld)); for (const q of this.legs) { q.foot.getWorldQuaternion(q.flat); q.rest = Math.max(0, _a.setFromMatrixPosition(q.foot.matrixWorld).y); }
    for (const c of this.clean) { c.p.copy(c.b.position); c.q.copy(c.b.quaternion); } this.gait.onStep = (k) => { if (this.placed) this.onFootstep?.(k, clamp(this.speed / 5, 0.25, 1)); };
  }
  private speed = 0; private push = 0; private pushV = 0;

  setMood(m: Mood, seconds = 3): void { this.mood = m; this.moodT = seconds; }
  lookAt(p: THREE.Vector3 | null): void { this.lookTarget = p; }
  play(kind: Emote, loop = false): void {
    const len = this.act.get(CLIP[kind])!.getClip().duration * (kind === 'jumpJoy' ? 3 : kind === 'dance' ? 2 : 1.25);
    this.emote = { kind, t: 0, len, w: 0, loop };
    this.setMood(kind === 'facepalm' || kind === 'no' ? 'oops' : kind === 'dance' || kind === 'jumpJoy' ? 'star' : 'happy', len + 1);
  }
  stopEmote(): void { if (this.emote) { this.emote.loop = false; this.emote.len = Math.min(this.emote.len, this.emote.t + 0.25); } }
  get emoting(): boolean { return this.emote !== null; }
  landed(force: number): void { this.land = Math.min(1, force); }

  /** hands full or empty; the object is re-parented to the mount */
  setCarry(c: Carry | null): void {
    if (this.carry && this.carry.object.parent === this.mount) this.mount.remove(this.carry.object);
    this.carry = c; this.sway = { yaw: 0, vy: 0, pitch: 0, vp: 0 };
    if (c) { c.object.position.set(0, -c.balance, 0); c.object.rotation.set(0, 0, 0); this.mount.add(c.object); this.stopEmote(); }
  }
  get carrying(): Carry | null { return this.carry; }

  update(dt: number, s: MoveState): void {
    this.time += dt; const act = (n: string): THREE.AnimationAction => this.act.get(n)!;
    // speed and direction as really covered on the ground, so the feet cannot disagree with the body
    const P = this.group.position, G = this.gait, far = P.distanceToSquared(this.was) > 2.25; if (!this.placed || far) { this.was.copy(P); this.vel.set(0, 0, 0); G.home(P.x, P.z, this.group.rotation.y, s.groundAt); this.placed = true; }
    if (dt > 1e-5) this.vel.set((P.x - this.was.x) / dt, 0, (P.z - this.was.z) / dt); this.was.copy(P); this.speed = s.hang ? 0 : Math.min(this.vel.length(), s.speed + 0.5); const v = this.speed, wasPush = this.pushV; this.pushV = v; if (dt > 1e-5) this.push = damp(this.push, (v - wasPush) / dt, 10, dt);
    if (s.grounded) G.update(dt, P.x, P.z, this.group.rotation.y, this.vel.x, this.vel.z, s.groundAt); else G.home(P.x, P.z, this.group.rotation.y, s.groundAt);
    this.wLoco = damp(this.wLoco, clamp(v / 0.7, 0, 1), 9, dt); const wRun = THREE.MathUtils.smoothstep(v, 1.6, 4.2), lowG = clamp(1 - s.gravity / 9.8, 0, 1);
    this.wAir = damp(this.wAir, s.grounded || s.hang ? 0 : 1, s.grounded || s.hang ? 12 : 10, dt); this.wHang = damp(this.wHang, s.hang ? 1 : 0, 14, dt);

    let wE = 0; const em = this.emote;
    if (em) {
      em.t += dt; if (v > 0.6 && em.t > 0.2) { em.loop = false; em.len = Math.min(em.len, em.t + 0.15); }
      const out = em.loop ? 1 : clamp((em.len - em.t) / 0.25, 0, 1); em.w = Math.min(clamp(em.t / 0.2, 0, 1), out); wE = em.w;
      if (!em.loop && em.t >= em.len) this.emote = null;
    }
    for (const a of this.act.values()) if (a.isRunning() || a.weight) a.weight = 0;
    const base = (1 - wE) * (1 - this.wAir);
    const idle = act('Idle'), walk = act('Walking'), run = act('Running'), jump = act('Jump');
    idle.weight = base * (1 - this.wLoco); idle.time = this.time % idle.getClip().duration;
    walk.weight = base * this.wLoco * (1 - wRun); walk.time = ((G.phase - G.duty / 2 + 1.21) % 1) * walk.getClip().duration;
    run.weight = base * this.wLoco * wRun; run.time = ((G.phase - G.duty / 2 + 1.31) % 1) * run.getClip().duration;
    jump.weight = (1 - wE) * this.wAir; const k = clamp(0.5 - 0.5 * s.vy / Math.max(0.5, s.jumpSpeed), 0, 1); jump.time = lerp(0.2, 0.55, k) * jump.getClip().duration / 0.7083;
    if (em && wE > 0) { const a = act(CLIP[em.kind]); a.weight += wE; const D = a.getClip().duration; a.time = em.kind === 'sit' ? Math.min(em.t, D - .02) : em.t % D; }
    for (const c of this.clean) { c.b.position.copy(c.p); c.b.quaternion.copy(c.q); }
    this.mixer.update(0);
    for (const c of this.clean) { c.p.copy(c.b.position); c.q.copy(c.b.quaternion); }

    // body language: lean into turns and acceleration, sink on landing
    this.land = damp(this.land, 0, 7, dt); const load = this.carry ? clamp(this.carry.mass / 40, 0, 1) : 0;
    const roll = clamp(-s.yawRate * v * 0.028, -0.22, 0.22), pitch = clamp(v * 0.022, 0, 0.12) + clamp(this.push * 0.011, -0.09, 0.13) + load * 0.05 + lowG * clamp(v / 8, 0, 1) * 0.08;
    this.lean.rotation.z = damp(this.lean.rotation.z, roll, 7, dt); this.lean.rotation.x = damp(this.lean.rotation.x, pitch, 7, dt);
    this.wCarry = damp(this.wCarry, this.carry ? 1 : 0, 9, dt); this.wOver = damp(this.wOver, this.overhead ? 1 : 0, 9, dt);
    this.group.updateMatrixWorld(true);

    this.plantFeet(dt, s, (1 - wE) * (1 - this.wAir) * (1 - this.wHang));
    this.poseCarry(dt, s);
    if (em?.kind === 'facepalm') this.facepalm(em.w);
    this.poseHead(dt);
    this.updateFace(dt);
  }

  /** both hands on something (world points), after update(): a glider bar, a rocket's sides */
  grip(l: THREE.Vector3, r: THREE.Vector3, w = 1): void {
    this.group.updateMatrixWorld(true); for (const [arm, to, sx] of [[this.arms.L, l, 1], [this.arms.R, r, -1]] as const) { _a.copy(arm.end).applyMatrix4(arm.lower.matrixWorld); _t.copy(to).lerp(_a, 1 - w); _e.set(sx, -0.5, -0.3).applyQuaternion(this.group.quaternion); twoBone(arm.upper, arm.lower, arm.end, _t, _e); }
  }
  /** both feet on something (world points), after update(): pegs on a rocket. The knees take up whatever is left */
  feet(l: THREE.Vector3, r: THREE.Vector3, w = 1): void {
    this.group.updateMatrixWorld(true); this.legs.forEach((g, k) => { _a.setFromMatrixPosition(g.foot.matrixWorld); g.pos.copy(k ? r : l); g.pos.addScaledVector(_c.copy(UP).applyQuaternion(this.group.quaternion), g.rest).lerp(_a, 1 - w); _q2.copy(this.group.quaternion).multiply(g.flat); g.foot.getWorldQuaternion(_q).slerp(_q2, w); g.foot.parent!.getWorldQuaternion(_q2).invert(); g.foot.quaternion.copy(_q2.multiply(_q)); _a.copy(g.pos); g.foot.parent!.worldToLocal(_a); g.foot.position.copy(_a); g.foot.updateMatrixWorld(true); _e.set(k ? -.35 : .35, 0, 1).applyQuaternion(this.group.quaternion); twoBone(g.upper, g.lower, g.end, g.pos, _e); });
  }
  /** how far down you have bent, metres: picking something up */ dip = 0;
  /** big tubes go over the head, small ones on the right shoulder */
  get overhead(): boolean { return !!this.carry && this.carry.radius > 0.125; }

  /** `w`: how much the feet belong to the gait rather than to a jump, a wave or a dance */
  private plantFeet(dt: number, s: MoveState, w: number): void {
    const gy = this.group.position.y, G = this.gait; let low = 0; if (s.grounded) for (const f of G.feet) if (f.down) low = Math.min(low, clamp(f.g - gy, -0.35, 0));
    this.hipDrop = damp(this.hipDrop, low - this.land * 0.14 - G.crouch * w - this.dip, 11, dt); const load = this.carry ? clamp(this.carry.mass / 60, 0, 0.03) : 0;
    const body = this.bones.get('Body')!; _b.setFromMatrixPosition(body.matrixWorld); _b.y = lerp(_b.y, gy + this.bodyY + G.bob * this.wLoco, w) + this.hipDrop - load; body.parent!.worldToLocal(_b); body.position.copy(_b); body.updateMatrixWorld(true);
    _c.set(0, 0, 1).applyQuaternion(this.group.quaternion);
    this.legs.forEach((l, k) => {
      const f = G.feet[k as 0 | 1]; _a.setFromMatrixPosition(l.foot.matrixWorld); l.pos.set(f.x, f.y, f.z).lerp(_a, 1 - w);
      // a leg that cannot reach comes up on its toes
      _b.setFromMatrixPosition(l.upper.matrixWorld); const flat = Math.hypot(l.pos.x - _b.x, l.pos.z - _b.z), max = this.legLen * 0.992; if (flat < max) l.pos.y = Math.max(l.pos.y, _b.y - Math.sqrt(max * max - flat * flat));
      const e = 0.12, x = l.pos.x, z = l.pos.z, high = clamp((f.y - f.g) / 0.12, 0, 1); _d.set(s.groundAt(x - e, z) - s.groundAt(x + e, z), 2 * e, s.groundAt(x, z - e) - s.groundAt(x, z + e)).normalize(); _q.setFromUnitVectors(UP, _d); this.slope.identity().slerp(_q, (1 - high * 0.8) * (s.grounded ? 1 : 0));
      // heading, then heel and toe, then how the boot sits
      _q2.setFromAxisAngle(UP, f.yaw).multiply(_q.setFromAxisAngle(_t.set(1, 0, 0), f.pitch)).multiply(l.flat); l.foot.getWorldQuaternion(_q); _q.slerp(_q2, w).premultiply(this.slope); l.foot.parent!.getWorldQuaternion(_q2).invert(); l.foot.quaternion.copy(_q2.multiply(_q));
      _a.copy(l.pos); l.foot.parent!.worldToLocal(_a); l.foot.position.copy(_a); l.foot.updateMatrixWorld(true);
      twoBone(l.upper, l.lower, l.end, l.pos, _e.set(Math.cos(f.yaw) * (k ? -0.12 : 0.12), 0, -Math.sin(f.yaw) * (k ? -0.12 : 0.12)).add(_c));
    });
  }

  /** where the carried thing sits, in the group's frame */
  private poseCarry(dt: number, s: MoveState): void {
    const c = this.carry; if (!c && this.wCarry < 0.01) return;
    if (c) {
      const stiff = clamp(26 / (1 + c.length * 0.9), 5, 22), dampK = stiff * 0.55; // long things swing slowly
      const step = Math.sin(this.gait.phase * Math.PI * 4) * clamp(s.speed / 2, 0, 1) * 0.012 * Math.min(2, c.length) ;
      const yT = clamp(-s.yawRate * 0.05 * c.length, -0.22, 0.22), pT = 0.12 + step + clamp(-s.vy * 0.015, -0.06, 0.06);
      const sw = this.sway, n = Math.max(1, Math.ceil(dt / 0.012)), h = Math.min(dt, 0.1) / n; for (let i = 0; i < n; i++) { sw.vy += ((yT - sw.yaw) * stiff * stiff * 0.25 - sw.vy * dampK) * h; sw.yaw += sw.vy * h; sw.vp += ((pT - sw.pitch) * stiff * stiff * 0.25 - sw.vp * dampK) * h; sw.pitch += sw.vp * h; }
      const chest = this.bones.get('Torso')!; _a.setFromMatrixPosition(chest.matrixWorld); this.group.worldToLocal(_a); const bob = _a.y - 2.08 * SCALE;
      if (this.overhead) this.mount.position.set(0, 1.78 + bob + c.radius, 0.03);
      else this.mount.position.set(-(0.3 + c.radius * 1.15), 0.975 + bob + c.radius, -0.02);
      this.mount.quaternion.setFromEuler(new THREE.Euler(Math.PI / 2 - sw.pitch, 0, -sw.yaw, 'YXZ'));
      this.mount.updateMatrixWorld(true);
    }
    const r = c?.radius ?? 0.05, W = this.wCarry; const hold = (arm: Arm, x: number, y: number, z: number, polex: number, poley: number, polez: number, w: number, fx: number, fy: number, fz: number, nx: number, ny: number, nz: number): void => {
      // mount frame: x right-to-left, y along the tube, z down (after the pitch)
      _t.set(x, y, z).applyMatrix4(this.mount.matrixWorld);
      _a.copy(arm.end).applyMatrix4(arm.lower.matrixWorld); _t.lerp(_a, 1 - w); _e.set(polex, poley, polez).applyQuaternion(this.group.quaternion);
      twoBone(arm.upper, arm.lower, arm.end, _t, _e);
      this.aimHand(arm, _b.set(fx, fy, fz).applyQuaternion(this.group.quaternion), _c.set(nx, ny, nz).applyQuaternion(this.group.quaternion), w);
    };
    if (this.wOver < 0.5) {
      // palm up under the tube, a little ahead of the shoulder, elbow low and out
      hold(this.arms.R, -r * 0.35, 0.3, r + 0.07, -0.75, -1, -0.15, W, 0.45, 0.25, 0.85, 0.1, 1, 0);
    } else for (const [k, sx] of [['L', 1], ['R', -1]] as const) {
      const hx = Math.min(r + 0.03, 0.4), hz = r > hx ? Math.sqrt(r * r - hx * hx) : 0.02;
      hold(this.arms[k], sx * hx, 0.02, hz + 0.05, sx * 1, -0.2, -0.2, W, sx * 0.1, 1, 0.1, -sx, 0.3, 0);
    }
  }

  /** points the fingers along `dir` with the palm facing `normal` */
  private aimHand(arm: Arm, dir: THREE.Vector3, normal: THREE.Vector3, w: number): void {
    const wrist = _d.setFromMatrixPosition(arm.palms[1].matrixWorld).clone();
    const y = _a.setFromMatrixPosition(arm.knuckle.matrixWorld).sub(wrist).normalize().clone();
    const side = arm === this.arms.R ? 1 : -1;
    const x = _a.setFromMatrixPosition(arm.index.matrixWorld).sub(_t.setFromMatrixPosition(arm.ring.matrixWorld)).multiplyScalar(side); x.addScaledVector(y, -x.dot(y)).normalize();
    const n = new V().crossVectors(x, y); const from = _m.makeBasis(x, y, n); _q.setFromRotationMatrix(from);
    const yy = dir.clone().normalize(), nn = normal.clone().addScaledVector(yy, -normal.dot(yy)).normalize(), xx = new V().crossVectors(yy, nn); _q2.setFromRotationMatrix(_m.makeBasis(xx, yy, nn));
    const delta = _q2.multiply(_q.invert()); _q.identity().slerp(delta, w); const dq = _q.clone();
    for (const p of arm.palms) rotateWorld(p, dq);
  }

  private facepalm(w: number): void {
    const head = this.bones.get('Head')!; _t.set(-0.12 / SCALE * 0.01, 0.0045, 0.0125).applyMatrix4(head.matrixWorld);
    const arm = this.arms.R; _a.copy(arm.end).applyMatrix4(arm.lower.matrixWorld); _t.lerp(_a, 1 - w); _e.set(-1, -0.6, 0.4).applyQuaternion(this.group.quaternion);
    twoBone(arm.upper, arm.lower, arm.end, _t, _e); this.aimHand(arm, _b.set(0.45, 0.85, 0.05).applyQuaternion(this.group.quaternion), _c.set(0, 0, -1).applyQuaternion(this.group.quaternion), w);
  }

  private poseHead(dt: number): void {
    const head = this.bones.get('Head')!; let yaw = 0, pitch = 0; const fp = this.emote?.kind === 'facepalm' ? this.emote.w : 0;
    if (this.lookTarget) {
      _a.copy(this.lookTarget).sub(_b.setFromMatrixPosition(head.matrixWorld)); _a.applyQuaternion(_q.copy(this.group.quaternion).invert());
      yaw = Math.atan2(_a.x, _a.z); pitch = Math.atan2(_a.y, Math.hypot(_a.x, _a.z)); if (Math.abs(yaw) > 2.1) { yaw = 0; pitch *= 0.3; } yaw = clamp(yaw, -1.15, 1.15); pitch = clamp(pitch, -0.55, 0.85);
    }
    pitch = lerp(pitch, -0.3, fp); this.look.yaw = damp(this.look.yaw, yaw, 7, dt); this.look.pitch = damp(this.look.pitch, pitch, 7, dt);
    const tilt = this.wCarry * (1 - this.wOver) * 0.13;
    if (Math.abs(this.look.yaw) + Math.abs(this.look.pitch) + tilt < 0.002) return;
    // share the turn between chest, neck and head
    const chest = this.bones.get('Torso')!; const g = this.group.quaternion;
    const spin = (b: THREE.Object3D, y: number, p: number, r: number): void => { _q.setFromEuler(new THREE.Euler(-p, y, r, 'YXZ')); _q2.copy(g).multiply(_q).multiply(_q.copy(g).invert()); rotateWorld(b, _q2); };
    const free = 1 - this.wCarry; spin(chest, this.look.yaw * 0.2 * free, this.look.pitch * 0.18 * free, 0); spin(head, this.look.yaw * (1 - 0.2 * free), this.look.pitch * (1 - 0.18 * free), -tilt);
  }

  private updateFace(dt: number): void {
    this.moodT -= dt; if (this.moodT <= 0) this.mood = this.carry && this.carry.mass > 25 ? 'determined' : 'calm';
    this.blink -= dt; if (this.blink < -0.14) this.blink = 1.6 + Math.random() * 3.4;
    const open = this.blink < 0 ? Math.abs(this.blink + 0.07) / 0.07 : 1; this.face.draw(this.mood, open, clamp(this.look.yaw, -1, 1), clamp(-this.look.pitch, -1, 1));
  }
  /** for stills: finish every blend at once */
  settle(s: MoveState, n = 40): void { for (let i = 0; i < n; i++) this.update(1 / 30, s); }
  dispose(): void { for (const m of this.meshes) m.geometry.dispose(); for (const m of Object.values(this.materials)) { m.map?.dispose(); m.roughnessMap?.dispose(); m.bumpMap?.dispose(); m.dispose(); } this.face.texture.dispose(); }
}
