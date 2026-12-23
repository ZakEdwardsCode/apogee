/** One rocket in the air: steps the physics, moves the models, feeds smoke, sound and shake. */
import * as THREE from 'three';
import type { FrameCtx, IFlight, IVfx } from '@/core/contracts';
import type { BodyState, DesignAnalysis, FlightEvent, LaunchConfig, RocketDesign, SimSnapshot } from '@/core/types';
import { RocketModel } from '@/rocket/model';

export class Fleet {
  /** spent stages and other bodies get their own model of the same rocket with the rest hidden */
  private extra = new Map<number, RocketModel>();
  constructor(readonly main: RocketModel, private parent: THREE.Object3D, private design: RocketDesign, private analysis: DesignAnalysis, private dress: (m: RocketModel) => void) {}
  private place(m: RocketModel, b: BodyState): void { m.group.visible = b.alive; m.group.position.set(b.origin[0], b.origin[1], b.origin[2]); m.group.quaternion.set(b.quat[0], b.quat[1], b.quat[2], b.quat[3]); m.setStages(b.stages, b.hasNose && !(b.id === 0 && b.chute)); }
  sync(s: SimSnapshot): void {
    if (this.main.group.parent !== this.parent) this.parent.add(this.main.group);
    for (const b of s.bodies) {
      if (b.id === 0) { this.place(this.main, b); this.main.setHeat(s.throttle); this.main.setGimbal(s.gimbal[0], s.gimbal[1]); continue; }
      if (b.kind === 'fragment' || !b.stages.length) continue; let m = this.extra.get(b.id);
      if (!m) { m = new RocketModel(); m.setDesign(this.design, this.analysis); m.setMarkers(false); this.dress(m); this.parent.add(m.group); this.extra.set(b.id, m); } this.place(m, b);
    }
  }
  clear(): void { this.extra.forEach((m) => m.dispose()); this.extra.clear(); this.main.setStages(this.design.stages.map((_, i) => i), true); this.main.setHeat(0); this.main.setGimbal(0, 0); }
}

export class FlightRun {
  readonly fleet: Fleet; private tmp = new THREE.Vector3();
  constructor(readonly sim: IFlight, readonly design: RocketDesign, readonly launch: LaunchConfig, model: RocketModel, parent: THREE.Object3D, analysis: DesignAnalysis, private vfx: IVfx, groundAt: (x: number, z: number) => number, dress: (m: RocketModel) => void) {
    this.fleet = new Fleet(model, parent, design, analysis, dress); vfx.clear(); vfx.begin(design, analysis, launch, groundAt); this.fleet.sync(sim.snapshot);
  }
  get snap(): SimSnapshot { return this.sim.snapshot; }
  /** steps and moves; the smoke is drawn relative to the camera, so the stage updates it once the camera has settled */
  update(ctx: FrameCtx, warp: number): FlightEvent[] {
    const dt = ctx.dt * warp; let ev: FlightEvent[] = []; if (!this.sim.done && dt > 0) ev = this.sim.step(dt); this.fleet.sync(this.snap); for (const e of ev) this.vfx.onEvent(e, this.snap); return ev;
  }
  /** straight to the end, same physics */
  skip(): FlightEvent[] { const n = this.sim.events.length; this.sim.finish(); this.vfx.clear(); this.fleet.sync(this.snap); return this.sim.events.slice(n); }
  middle(out: THREE.Vector3): THREE.Vector3 { const b = this.snap.bodies[0]; this.tmp.set(0, b.length / 2, 0).applyQuaternion(new THREE.Quaternion(...b.quat)); return out.set(...b.origin).add(this.tmp); }
}
