/** The bench: orbit the rocket, pick its parts, and keep it in the clear space between the panels. */
import * as THREE from 'three';
import type { FrameCtx } from '@/core/contracts';
import { get, set, useGame } from '@/core/store';
import type { PartRef } from '@/core/types';
import type { Engine } from '@/render';
import type { CameraRig, Workshop } from '@/workshop';
import { RocketModel } from '@/rocket/model';
import { aimOff } from '../camera/offset';
import { CameraOperator, Shot } from '../camera/Shot';
import type { Input } from '../input';

const { clamp, damp } = THREE.MathUtils; const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
export const samePart = (a: PartRef | null, b: PartRef | null): boolean => a === b || (!!a && !!b && a.kind === b.kind && a.stage === b.stage);

export class WorkshopStage {
  readonly model = new RocketModel(); private shot = new Shot(); active = false; private unsubs: (() => void)[] = [];
  private az = 0.6; private pol = 1.25; private dist = 3; private gAz = 0.6; private gPol = 1.25; private gDist = 3; private target = new THREE.Vector3(); private gTarget = new THREE.Vector3(); private part: PartRef | null = null; private userZoom = 1; private title = false; private look = { x: 0, y: 0 }; private idle = 0;
  private ray = new THREE.Raycaster(); private ndc = new THREE.Vector2(); private pointer = { x: 0, y: 0, on: false, moved: false }; private box = { x: 0, y: 0, w: 1, h: 1 }; private boxT = 0; private poseKey = ''; private ready = false; private tmp = new THREE.Vector3(); private dirty = true; private hoverT = 0;

  constructor(private set3: Workshop, private engine: Engine, private input: Input, private op: CameraOperator) {
    this.set3.mount.add(this.model.group);
    this.unsubs.push(useGame.subscribe((s) => s.design, () => { this.dirty = true; }), useGame.subscribe((s) => s.analysis, () => { this.dirty = true; }), useGame.subscribe((s) => s.view, () => this.view()), useGame.subscribe((s) => s.hovered, () => this.light()), useGame.subscribe((s) => s.selected, () => this.light()));
    const el = engine.renderer.domElement; const mv = (e: PointerEvent): void => { this.pointer.x = e.clientX; this.pointer.y = e.clientY; this.pointer.on = e.pointerType !== 'touch'; this.pointer.moved = true; }; const out = (): void => { this.pointer.on = false; if (get().hovered && this.active) set({ hovered: null }); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerleave', out); this.unsubs.push(() => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerleave', out); }); this.build(); this.view();
  }
  private light(): void { const s = get(); this.model.setHighlight(this.title ? null : s.hovered, this.title ? null : s.selected); }
  private view(): void { const v = get().view; if (this.title) { this.model.xrayTo(0); this.model.explodeTo(0); this.model.setMarkers(false); } else { this.model.xrayTo(v.xray ? 1 : 0); this.model.explodeTo(v.explode ? 1 : 0); this.model.setMarkers(v.markers); } this.frame(false); }
  private build(): void { const s = get(); this.dirty = false; this.model.setDesign(s.design, s.analysis ?? undefined); this.light(); this.frame(false); }
  /** pose and camera goals for the rocket as it is now */
  private frame(hard: boolean): void {
    const v = get().view, pose = this.title ? 'vertical' : v.pose, len = v.explode && !this.title ? this.model.explodedLength : this.model.length, key = pose + (this.title ? 't' : ''); this.set3.setPose(pose, len, this.model.maxRadius);
    const rig = Object.assign(this.rig, this.set3.cameraRig(34, this.engine.camera.aspect)); if (key !== this.poseKey || hard) { this.poseKey = key; this.gAz = rig.azimuth; this.gPol = this.title ? 1.5 : rig.polar; this.part = null; this.userZoom = 1; }
  }
  private rig: CameraRig = { target: new THREE.Vector3(0, 1, 0), min: 1, max: 6, azimuth: 0.6, polar: 1.3, distance: 3, minPolar: 0.35, maxPolar: 1.54 };
  enter(title: boolean): void { const was = this.active; this.active = true; this.title = title; this.engine.scene.add(this.set3.group); this.engine.nearOverride = null; this.input.wantLock = false; this.input.releaseLock(); this.input.onTap = (x, y) => this.tap(x, y); this.view(); this.light(); this.frame(!was || title); this.measure(); if (!was) { this.ready = false; this.op.cut(); } }
  leave(): void { this.active = false; this.set3.group.removeFromParent(); this.input.onTap = null; if (get().hovered) set({ hovered: null }); }
  framePart(p: PartRef | null): void { this.part = p; this.userZoom = 1; if (p?.kind === 'motor' || p?.kind === 'boatTail') this.gPol = clamp(this.gPol, 1.2, 1.5); }
  private cast(x: number, y: number): PartRef | null { const r = this.engine.renderer.domElement.getBoundingClientRect(); this.ndc.set(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2); this.ray.setFromCamera(this.ndc, this.engine.camera); return this.model.pick(this.ray); }
  private tap(x: number, y: number): void { if (!this.active || this.title) return; const p = this.cast(x, y); if (samePart(p, get().selected)) return; set({ selected: p }); this.framePart(p); }

  /** the clear part of the picture, in -1..1, from the panels that are really there */
  private measure(): void {
    const W = innerWidth, H = innerHeight; let l = 0, r = W, t = 0, b = H; const rect = (sel: string): DOMRect | null => { const e = document.querySelector(sel); const q = e?.getBoundingClientRect(); return q && q.width > 0 ? q : null; };
    if (this.title) { const q = rect('.ti-box'); if (q) { if (W > H) l = q.right; else b = q.top; } t = rect('.ti-corner')?.bottom ?? 0; }
    else { const rail = rect('.ws-rail'), ins = rect('.ws-inspector'), strip = rect('.ws-strip'), bar = rect('.ws-bar'), dock = rect('.ws-dock'); if (dock) { t = bar?.bottom ?? 0; if (W > H) r = dock.left; else b = dock.top; } else { if (rail) l = rail.right; if (ins) r = ins.left; if (strip) b = strip.top; if (bar) t = bar.bottom * 0.6; } }
    if (r - l < 80 || b - t < 80) { l = 0; r = W; t = 0; b = H; } this.box.x = (l + r) / W - 1; this.box.y = 1 - (t + b) / H; this.box.w = (r - l) / W; this.box.h = (b - t) / H;
  }
  update(ctx: FrameCtx): void {
    const dt = ctx.dt, m = this.model, calm = get().settings.reducedMotion, cam = this.engine.camera, asp = cam.aspect; let fov = 34; if (this.dirty) this.build(); if (m.update(dt)) this.dirtyPose = 0.4; if (this.dirtyPose > 0) this.dirtyPose -= dt;
    this.boxT -= dt; if (this.boxT <= 0) { this.boxT = 0.25; this.measure(); }
    this.input.look(this.look); const z = this.input.zoom(); this.idle = this.look.x || this.look.y || z ? 0 : this.idle + dt; this.gAz -= this.look.x * 1.5; this.gPol = clamp(this.gPol - this.look.y * 1.3, this.rig.minPolar, this.rig.maxPolar); this.userZoom = clamp(this.userZoom * Math.exp(z * 0.13), 0.35, 2.2); if (this.title && !calm) this.gAz += dt * 0.12;
    // whole rocket, or one part of it, filling the clear space
    const rig = this.rig, v = get().view, up = this.title || v.pose === 'vertical', len = v.explode && !this.title ? m.explodedLength : m.length, tv = Math.tan(THREE.MathUtils.degToRad(fov) / 2), wide = tv * asp; let D: number; m.group.updateWorldMatrix(true, false);
    const across = up ? m.maxRadius * 2.4 : Math.max(m.maxRadius * 2.4, len * Math.abs(Math.cos(this.gAz - rig.azimuth)) * 1.08), tall = up ? len * 1.12 : m.maxRadius * 3; D = Math.max(across / (2 * wide * this.box.w), tall / (2 * tv * this.box.h)) * (this.title ? 1.05 : 1.12) + (up ? 0 : len * 0.12);
    if (this.part && !this.title) { m.group.localToWorld(this.gTarget.copy(m.partAnchor(this.part))); D = clamp(D * 0.5, 0.55 + m.maxRadius * 3, D); this.gTarget.lerp(m.group.localToWorld(this.tmp.set(0, len / 2, 0)), 0.18); } else m.group.localToWorld(this.gTarget.set(0, len / 2, 0));
    const far = Math.max(rig.max, rig.min); if (D * this.userZoom > far) fov = Math.min(66, THREE.MathUtils.radToDeg(2 * Math.atan(tv * D * this.userZoom / far))); this.fov = this.ready ? damp(this.fov, fov, 5, dt) : fov; /* the walls stop the camera, so the lens widens instead */
    this.gDist = clamp(D * this.userZoom, Math.max(0.4, m.maxRadius * 2.2), far); const k = this.ready ? 5 : 1e6; this.az += wrap(this.gAz - this.az) * (1 - Math.exp(-(this.title ? 60 : 9) * dt * (this.ready ? 1 : 1e6))); this.pol = damp(this.pol, this.gPol, this.ready ? 9 : 1e6, dt || 1); this.dist = damp(this.dist, this.gDist, k, dt || 1); this.target.lerp(this.gTarget, this.ready ? 1 - Math.exp(-5 * dt) : 1); if (!this.ready) { this.az = this.gAz; this.pol = this.gPol; this.dist = this.gDist; } this.ready = true;
    const s = this.shot, sp = Math.sin(this.pol); s.target.copy(this.target); s.pos.set(Math.sin(this.az) * sp, Math.cos(this.pol), Math.cos(this.az) * sp).multiplyScalar(this.dist).add(this.target); if (s.pos.y < 0.12) s.pos.y = 0.12; s.fov = this.fov; s.near = 0.05; aimOff(s, this.box.x, this.box.y, asp); this.op.apply(s, dt);
    this.engine.setFocus(ctx.quality === 'high' || ctx.quality === 'ultra' ? { distance: this.dist, strength: 0.25 } : null);
    this.hoverT -= dt; if (!this.title && this.pointer.on && this.pointer.moved && this.hoverT <= 0 && !this.input.dragging) { this.hoverT = 0.05; this.pointer.moved = false; const p = this.cast(this.pointer.x, this.pointer.y); if (!samePart(p, get().hovered)) set({ hovered: p }); this.engine.renderer.domElement.style.cursor = p ? 'pointer' : 'grab'; }
    this.set3.update(ctx);
  }
  private dirtyPose = 0; private fov = 34;
  dispose(): void { this.leave(); this.unsubs.forEach((f) => f()); this.model.dispose(); this.set3.dispose(); }
}
