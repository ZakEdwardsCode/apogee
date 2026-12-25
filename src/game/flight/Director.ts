/** Flight cameras and the automatic cutting between them. */
import * as THREE from 'three';
import type { FlightEventType, SimSnapshot } from '@/core/types';
import type { CameraMode } from '@/core/store';
import type { Input } from '../input';
import { Shot } from '../camera/Shot';
import { aimOff } from '../camera/offset';

const { clamp, damp, smoothstep, lerp } = THREE.MathUtils; const V = THREE.Vector3;

export interface Stagecraft {
  groundAt(x: number, z: number): number;
  isWater(x: number, z: number): boolean;
  sun: THREE.Vector3; player: THREE.Vector3; pad: THREE.Vector3;
  /** clear distance along a ray, for keeping ground cameras out of trees */
  clear(o: THREE.Vector3, d: THREE.Vector3, max: number): number;
  length: number; radius: number; chuteReach: number; aspect: number; reduced: boolean;
}
type Auto = CameraMode | 'landing' | 'wide';

export class Director {
  readonly shot = new Shot(); near: number | null = null; exposure = 0;
  /** what the picture is using now; 'landing' and 'wide' are director-only */
  current: Auto = 'pad'; private manual: CameraMode | null = null; private held = 0; private queue: { cam: Auto; hold: number; pri: number } | null = null; private hold = 0; private pri = 0;
  /** true on the frame of a hard cut */
  cut = true;
  private P = new V(); private D = new V(); private vel = new V(); private prevVel = new V(); private lag = new V(); private lagV = new V(); private side = new V(1, 0, 0); private look = { x: 0, y: 0 };
  private az = 0; private el = 0; private zoom = 1; private aim = new V(); private aimV = new V(); private fov = 40; private t = 0; private dir0 = new V(); private dirV = new V(); private spot = new V(); private spotOk = false; private focusK = 0; private dist = 0; private tmp = new V(); private tmp2 = new V(); private prevAcc = new V(); private apogeeSeen = false;

  constructor(private s: Stagecraft) { this.pickSide(); }
  private pickSide(): void {
    const h = this.tmp.copy(this.s.sun).setY(0); if (h.lengthSq() < 1e-3) h.set(1, 0, 0); h.normalize(); // three-quarter front light
    this.az = Math.atan2(h.x, h.z) + 0.75; this.side.set(Math.sin(this.az), 0, Math.cos(this.az));
  }
  /** the player chose; null hands it back to the director */
  choose(m: CameraMode | null): void { this.manual = m; if (m) this.go(m); }
  get isManual(): boolean { return this.manual !== null; }
  private go(c: Auto): void { if (c === this.current && this.held > 0) return; this.current = c; this.held = 0; this.cut = true; this.lag.set(0, 0, 0); this.lagV.set(0, 0, 0); if (c === 'landing') this.pickSpot(); }
  private cue(cam: Auto, hold: number, pri: number): void { if (!this.queue || pri >= this.queue.pri) this.queue = { cam, hold, pri }; }

  onEvent(type: FlightEventType, bodyId: number, warp: number): void {
    if (bodyId !== 0 && type !== 'separation') return; if (type === 'apogee') this.apogeeSeen = true;
    if (this.manual) return; const quick = warp > 2.5;
    switch (type) {
      case 'ignition': this.cue('pad', 1.6, 4); break;
      case 'mach1': if (!quick) this.cue('chase', 2.6, 2); break;
      case 'maxQ': if (!quick) this.cue('onboard', 3.4, 2); break;
      case 'burnout': if (!quick) this.cue('chase', 3.5, 1); break;
      case 'separation': this.cue('wide', 4.2, 4); break;
      case 'stageIgnition': this.cue('chase', 3, 3); break;
      case 'apogee': this.cue('chase', 4, 4); break;
      case 'drogue': case 'main': this.cue('chase', 4.5, 4); break;
      case 'chuteFail': case 'breakup': case 'motorBurst': case 'flutter': this.cue(this.current === 'pad' ? 'pad' : 'wide', 4, 6); break;
      case 'touchdown': case 'impact': this.cue('landing', 6, 7); break;
      default: break;
    }
  }
  private auto(dt: number, s: SimSnapshot, warp: number): void {
    this.hold -= dt; const L = this.s.length;
    if (this.current === 'pad' && s.altitude > Math.max(10, L * 6) && (this.hold < 0 || s.speed > 16)) this.cue('tracking', 1.7, 5);
    if (this.current === 'onboard' && this.hold < 0) this.cue('chase', 4, 1);
    if (this.current === 'wide' && this.hold < 0) this.cue('chase', 3, 1);
    if (this.current === 'tracking' && this.hold < 0 && (s.phase === 'coast' || s.phase === 'boost')) this.cue('chase', 5, 1);
    const down = s.phase === 'descent' && s.verticalSpeed < -1 && s.heightAboveGround / Math.max(1, -s.verticalSpeed) < 7 * Math.max(1, Math.min(warp, 3));
    if (down && this.current !== 'landing') this.cue('landing', 8, 6);
    const q = this.queue; if (q && (this.hold <= 0 || q.pri > this.pri) && (this.held > 1.3 || q.pri >= 5 && this.held > 0.4)) { this.queue = null; this.hold = q.hold; this.pri = q.pri; this.go(q.cam); } else if (this.hold < -1) this.pri = 0;
  }
  /** a ground camera near where it will come down */
  private pickSpot(): void {
    const s = this.s, v = this.vel, h = Math.max(0, this.P.y - s.groundAt(this.P.x, this.P.z)), t = clamp(h / Math.max(2, -v.y), 0, 12); const cx = this.P.x + v.x * t, cz = this.P.z + v.z * t, r = 9 + s.length * 4 + s.chuteReach * 1.6; let best = -1e9;
    for (let i = 0; i < 12; i++) {
      const a = this.az + i * Math.PI / 6, x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r, y = s.groundAt(x, z); this.tmp.set(cx - x, 0, cz - z).normalize(); this.tmp2.set(x, y + 1.5, z); const free = s.clear(this.tmp2, this.tmp, r);
      const score = Math.min(free, r) / r * 3 - Math.abs(y - s.groundAt(cx, cz)) * 0.12 - (s.isWater(x, z) ? 0.6 : 0) + Math.sin(a) * s.sun.x * 0.6 + Math.cos(a) * s.sun.z * 0.6; if (score > best) { best = score; this.spot.set(x, y + 1.5, z); }
    }
    this.spotOk = true;
  }

  update(dt: number, s: SimSnapshot, warp: number, input: Input | null): Shot {
    const b = s.bodies[0], S = this.s, sh = this.shot; this.cut = false; this.t += dt; this.held += dt;
    this.D.set(b.cg[0] - b.origin[0], b.cg[1] - b.origin[1], b.cg[2] - b.origin[2]); if (this.D.lengthSq() < 1e-8) this.D.set(0, 1, 0); this.D.normalize();
    const L = Math.max(0.3, b.length || S.length); this.P.set(b.origin[0], b.origin[1], b.origin[2]).addScaledVector(this.D, L * 0.5); this.prevVel.copy(this.vel); this.vel.set(b.vel[0], b.vel[1], b.vel[2]);
    if (!this.manual) this.auto(dt, s, warp);
    let zoomed = 0; if (input) { input.look(this.look); zoomed = input.zoom(); this.zoom = clamp(this.zoom * Math.exp(zoomed * 0.12), 0.35, 5); if (this.current !== 'onboard') { this.az -= this.look.x; this.el = clamp(this.el + this.look.y, -1.2, 1.35); } }
    const cam = this.current, first = this.held <= dt + 1e-6 || this.cut; if (first) this.cut = true; const chute = b.chute && b.chute.inflation > 0.05 ? b.chute : null;
    this.focusK = damp(first ? (chute ? 1 : 0) : this.focusK, chute ? 1 : 0, 2.2, dt); this.near = null; sh.up.set(0, 1, 0); this.exposure = 0;
    // subject = rocket, or rocket plus canopy
    const reach = chute ? chute.diameter * 1.5 + L : 0, size = L * 1.15 + this.focusK * Math.max(reach, 0); const mid = this.tmp2.copy(this.P); if (chute) mid.addScaledVector(this.tmp.set(chute.dir[0], chute.dir[1], chute.dir[2]), reach * 0.42 * this.focusK);

    if (cam === 'chase' || cam === 'free' || cam === 'wide') {
      const free = cam === 'free'; if (!free && !S.reduced) this.az += dt * (this.apogeeSeen ? 0.09 : 0.035);
      const hAbove = Math.max(0, this.P.y - S.groundAt(this.P.x, this.P.z)); const D = (1.7 + size * (cam === 'wide' ? 4.2 : 2.15)) * this.zoom * (S.aspect < 1 ? 1.45 : 1);
      // low and looking up near the ground, above and looking down once there is a view to see
      const base = free ? 0.18 : lerp(-0.1, 0.3, smoothstep(hAbove, 15, 260)) - this.focusK * 0.18; const el = clamp(base + this.el, -1.3, 1.45), ce = Math.cos(el);
      const ax = dt > 1e-4 ? this.tmp.subVectors(this.vel, this.prevVel).divideScalar(dt * Math.max(warp, 0.1)) : this.tmp.set(0, 0, 0); if (first) ax.set(0, 0, 0); this.prevAcc.lerp(ax, 1 - Math.exp(-8 * dt)); const gain = free || S.reduced ? 0 : 0.2;
      for (let i = 0, k = Math.max(1, Math.ceil(dt / 0.008)), h = dt / k; i < k; i++) { this.lagV.addScaledVector(this.lag, -9 * h).multiplyScalar(Math.exp(-6 * h)).addScaledVector(this.prevAcc, -gain * h); if (this.lagV.length() > 30) this.lagV.setLength(30); this.lag.addScaledVector(this.lagV, h); } if (this.lag.length() > D * 0.5) this.lag.setLength(D * 0.5);
      this.dist = first ? D : damp(this.dist, D, 2.5, dt); sh.target.copy(mid); sh.pos.set(Math.sin(this.az) * ce, Math.sin(el), Math.cos(this.az) * ce).multiplyScalar(this.dist).add(mid).add(this.lag);
      const lead = clamp(s.speed / 260, 0, 1) * L * 0.5 * (1 - this.focusK); sh.target.addScaledVector(this.tmp.copy(this.vel).normalize(), lead); this.fov = damp(first ? 44 : this.fov, 44 + (S.reduced ? 0 : clamp(s.speed / 400, 0, 1) * 16), 2, dt); sh.fov = this.fov;
      const g = S.groundAt(sh.pos.x, sh.pos.z) + 0.45; if (sh.pos.y < g) sh.pos.y = g;
      this.near = this.dist > 14 ? 0.3 : null;
    } else if (cam === 'pad') {
      const r = (2.6 + L * 2.1) * this.zoom * (S.aspect < 1 ? 1.4 : 1), a = this.az - 0.35; sh.pos.set(S.pad.x + Math.sin(a) * r, 0, S.pad.z + Math.cos(a) * r); sh.pos.y = S.groundAt(sh.pos.x, sh.pos.z) + 0.32 + Math.max(0, this.el) * r;
      const up = smoothstep(s.altitude, 0, L * 4); sh.target.copy(this.P).addScaledVector(this.D, L * 0.12 * (1 - up)); if (first) this.aim.copy(sh.target); else this.aim.lerp(sh.target, 1 - Math.exp(-14 * dt) * Math.pow(1 - clamp(s.speed / 40, 0, 0.8), dt * 60)); sh.target.copy(this.aim);
      const far = sh.pos.distanceTo(this.P); sh.fov = clamp(THREE.MathUtils.radToDeg(2 * Math.atan(size * 1.5 / Math.max(far, 0.1))), this.manual ? 6 : 38, 64); if (far > 60) this.near = clamp(far * 0.02, 0.08, 200); if (S.aspect > 1 && !this.manual) aimOff(sh, 0, 0.42 * smoothstep(s.altitude, 0, L * 1.5), S.aspect);
    } else if (cam === 'tracking' || cam === 'landing') {
      if (cam === 'landing') { if (!this.spotOk) this.pickSpot(); sh.pos.copy(this.spot); }
      else { // a camera operator standing just behind the player
        const o = this.tmp.subVectors(S.player, S.pad).setY(0); if (o.lengthSq() < 0.01) o.set(1, 0, 0); o.normalize(); sh.pos.copy(S.player).addScaledVector(o, 2.6); sh.pos.x += o.z * 1.5; sh.pos.z -= o.x * 1.5; sh.pos.y = Math.max(S.player.y, S.groundAt(sh.pos.x, sh.pos.z)) + 1.75;
      }
      const d = this.tmp.subVectors(mid, sh.pos), far = Math.max(1, d.length()); d.divideScalar(far); if (first || this.aim.lengthSq() < 0.5 || this.aim.length() > 1.5) { this.aim.copy(d); this.aimV.set(0, 0, 0); }
      // a spring with the target's own angular speed fed forward, so a fast climb stays in the picture and only surprises lag
      const n = Math.max(1, Math.ceil(dt / 0.02)), h = dt / n; if (first || dt < 1e-5) this.dirV.set(0, 0, 0); else this.dirV.subVectors(d, this.dir0).divideScalar(dt); if (this.dirV.lengthSq() > 9) this.dirV.setLength(3);
      for (let i = 0; i < n; i++) { this.prevAcc.copy(first ? d : this.dir0).lerp(d, (i + 1) / n).sub(this.aim).multiplyScalar(60 * h); this.aimV.add(this.prevAcc).addScaledVector(this.prevAcc.subVectors(this.dirV, this.aimV), Math.min(1, 14 * h)); this.aim.addScaledVector(this.aimV, h); } this.dir0.copy(d); this.aim.normalize();
      const off = Math.acos(clamp(this.aim.dot(d), -1, 1)), lim = 0.09 * THREE.MathUtils.degToRad(this.fov); if (off > lim) this.aim.lerp(d, 1 - lim / off).normalize();
      const want = clamp(THREE.MathUtils.radToDeg(2 * Math.atan(size * (cam === 'landing' ? 1.5 : 2) / far)) * this.zoom, 0.45, cam === 'landing' ? 46 : 50); this.fov = first ? want : damp(this.fov, want, 4.5, dt);
      const w = S.reduced ? 0 : THREE.MathUtils.degToRad(this.fov) * 0.012; sh.target.copy(this.aim); sh.target.x += Math.sin(this.t * 1.7) * w; sh.target.y += Math.sin(this.t * 2.3 + 1) * w; sh.target.multiplyScalar(far).add(sh.pos); sh.fov = this.fov; this.near = clamp(far * 0.025, 0.08, 400);
      if (cam === 'landing' && far < 60) this.near = 0.08;
    } else { // on-board: bolted to the airframe, looking aft past the fins to the horizon
      const q = this.q.set(b.quat[0], b.quat[1], b.quat[2], b.quat[3]); if (S.reduced) q.setFromUnitVectors(this.tmp.set(0, 1, 0), this.D); const R = Math.max(0.02, S.radius); const out = this.tmp.set(Math.sin(this.camRoll), 0, Math.cos(this.camRoll)).applyQuaternion(q);
      sh.pos.set(b.origin[0], b.origin[1], b.origin[2]).addScaledVector(this.D, L * 0.74).addScaledVector(out, R + 0.1 + R * 1.1); sh.target.copy(sh.pos).addScaledVector(this.D, -1).addScaledVector(out, 0.34); sh.up.copy(out); sh.fov = 82; this.near = 0.02;
    }
    return sh;
  }
  /** round the body from the rail side, clear of the fins */
  camRoll = 0.4; private q = new THREE.Quaternion();
}
