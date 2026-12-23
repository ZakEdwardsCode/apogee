/** The rocket itself. Every part is a slot that is only re-meshed when something it depends on has changed. */
import * as THREE from 'three';
import type { IRocketModel } from '../core/contracts';
import type { DesignAnalysis, PartRef, RocketDesign } from '../core/types';
import { Geo } from './geo';
import { computeLayout, type Layout, type StageLayout } from './layout';
import { markerMaterial, nozzleMaterial, outlineMaterial, shared } from './materials';
import {
  avionicsGeo, ballastGeo, coneGeo, finAngle, finGeo, grainGeo, kit, motorCases, motorHardware, noseGeo, nozzleGeo,
  payloadGeo, payloadOutside, railButton, railReach, recoveryGeo, screwsAt, throatY, tubeGeo, tvcGeo, vents, type Kit,
} from './parts';
import { createSkin, setSkin, type SkinMaterial, type SkinParams } from './skin';
import { drawDecal, markerTexture, type Decal } from './textures';

type Holder = THREE.Group & { userData: { ref: PartRef } };
interface Slot {
  id: string; ref: PartRef; stage: number; group: Holder; key: string;
  /** outer surfaces: fade in x-ray, get outlines */
  skins: THREE.Mesh[]; hard: THREE.Mesh[]; inner: THREE.Mesh[]; outlines: THREE.Mesh[];
  material: SkinMaterial | null; y0: number; y1: number; alive: boolean;
  shift: number;             // current explode offset along the axis
  innerKey: string; hidden: boolean;
}
const same = (a: PartRef | null, b: PartRef) => !!a && a.kind === b.kind && (a.stage ?? -1) === (b.stage ?? -1);
const contrast = (base: string, accent: string): string => {
  const L = (h: string) => { const c = new THREE.Color(h); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };
  const b = L(base), a = L(accent), r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  return r > 2.1 ? accent : b > 0.3 ? '#14213d' : '#ffffff';
};
const SEGS = 72;

export class RocketModel implements IRocketModel {
  readonly group = new THREE.Group();
  length = 1; maxRadius = 0.1;
  /** visible length including the current explode offset, and where its middle is */
  explodedLength = 1;
  layout!: Layout;
  private stack = new THREE.Group();
  private slots = new Map<string, Slot>();
  private design: RocketDesign | null = null; private analysis: DesignAnalysis | undefined;
  private stages: number[] | null = null; private hasNose = true;
  private explode = 0; private xray = 0; private explodeGoal = 0; private xrayGoal = 0;
  private hover: PartRef | null = null; private selected: PartRef | null = null;
  private hoverMat = outlineMaterial('#1f8fff'); private selMat = outlineMaterial('#ff5a1f');
  private nozzleMat = nozzleMaterial(); private pivots: { stage: number; obj: THREE.Object3D }[] = [];
  private decals = new Map<number, Decal & { text: string }>();
  private lines = new THREE.Group(); private lineGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1);
  private cg: THREE.Group; private cp: THREE.Group; private showMarkers = false; private hoverK = 0; private selK = 0;
  private baseY = 0; private offY = 0;

  constructor() {
    this.group.name = 'rocket'; this.stack.name = 'stack';
    this.group.add(this.stack); this.stack.add(this.lines);
    const plane = new THREE.PlaneGeometry(2, 2), ringG = new THREE.TorusGeometry(1, 0.012, 8, 72).rotateX(Math.PI / 2);
    const mk = (kind: 'cg' | 'cp', col: string) => {
      const g = new THREE.Group(), m = new THREE.Mesh(plane, markerMaterial(markerTexture(kind)));
      m.renderOrder = 60; m.frustumCulled = false; g.add(m);
      const r = new THREE.Mesh(ringG, new THREE.MeshBasicMaterial({ color: col, toneMapped: false })); r.name = 'ring'; g.add(r);
      g.visible = false; this.stack.add(g); return g;
    };
    this.cg = mk('cg', '#14213d'); this.cp = mk('cp', '#e5162f');
  }

  /* ---------- building ---------- */

  setDesign(d: RocketDesign, a?: DesignAnalysis): void {
    if (this.stages && this.design && this.design.stages.length !== d.stages.length) { this.stages = null; this.hasNose = true; }   // a different stack: show all of it
    this.design = d; this.analysis = a;
    const L = (this.layout = computeLayout(d, a)), n = d.stages.length, topI = n - 1;
    this.slots.forEach((s) => { s.alive = false; });
    this.pivots.length = 0;

    L.stages.forEach((sl, i) => {
      const s = d.stages[i], f = s.body.finish, R = sl.radius, isTop = i === topI;
      const bodyTop = isTop ? Math.min(L.payload.y0, sl.tube1) : sl.tube1, circ = 2 * Math.PI * R, D = 2 * R;
      const paint1 = isTop ? L.noseY0 : sl.tube1, H = paint1 - sl.tube0;
      const decal = this.decalFor(i, f.decal, s.body.length, D, f.base, f.accent, sl, bodyTop, s.fins ? s.fins.offset + s.fins.rootChord : 0);
      const seams = [paint1 - Math.min(D * 1.32, H * 0.3)];
      if (isTop && L.recovery.y0 > sl.tube0 + H * 0.2) seams.push(L.recovery.y0 - R * 0.2);
      if (!isTop) seams.push(sl.tube0 + H * 0.5);
      const skin: SkinParams = {
        kind: 'tube', material: s.body.material, base: f.base, accent: f.accent, pattern: f.pattern, gloss: f.gloss, circ, y0: sl.tube0, y1: paint1, seams, decal,
        marks: H > D * 5 ? [sl.tube0 + H * 0.62, sl.tube0 + Math.max((s.fins ? s.fins.offset + s.fins.rootChord : 0) + D * 0.35, H * 0.1), paint1 - D * 1.75, sl.tube0 + H * 0.2] : [-99, -99, -99, -99],
      };
      const reach = railReach(L), finTop = s.fins ? s.fins.offset + s.fins.rootChord : 0;
      const body = this.slot(`body${i}`, { kind: 'body', stage: i }, i, JSON.stringify([sl.tube0, bodyTop, R, s.body.wall, i, reach, L.payload.y0, L.recovery, isTop, D]), sl.tube0, bodyTop, () => {
        const k = kit(), sz = Math.min(0.0028, R * 0.05);
        if (isTop) { vents(k, R, L.recovery.y1 - (L.recovery.y1 - L.recovery.y0) * 0.1, 3, Math.min(0.0022, R * 0.05)); }
        screwsAt(k, R, seams[0] + sz * 4, 4, sz); if (R > 0.02) screwsAt(k, R, sl.tube0 + R * 0.24, Math.max(4, Math.min(12, Math.round(R * 60))), sz, 0.27);
        if (i === 0) { const b = Math.min(0.0115, 0.006 + R * 0.06); railButton(k, R, sl.tube0 + Math.max(sl.tube1 - sl.tube0, 0.01) * 0.09, b, reach); railButton(k, R, sl.tube0 + (sl.tube1 - sl.tube0) * 0.52, b, reach); }
        return { skin: tubeGeo(R, s.body.wall, sl.tube0, bodyTop, SEGS), hard: k };
      });
      setSkin(body.material!, skin);
      void finTop;

      if (isTop && L.payload.y1 - L.payload.y0 > 1e-4) {
        const bay = this.slot('payloadBay', { kind: 'payload' }, i, JSON.stringify([L.payload, R, s.body.wall, d.payload.type]), L.payload.y0, L.payload.y1, () => {
          const k = kit(); payloadOutside(k, d.payload.type, R, L.payload.y0, L.payload.y1);
          return { skin: tubeGeo(R, s.body.wall, L.payload.y0, L.payload.y1, SEGS), hard: k };
        });
        setSkin(bay.material!, { ...skin, seams: [L.payload.y0 + 0.0002] });
        this.inner(this.slot('payload', { kind: 'payload' }, i, '', L.payload.y0, L.payload.y1), JSON.stringify([L.payload, R, d.payload.type]), () => { const p = payloadGeo(d.payload.type, R - s.body.wall, L.payload.y0, L.payload.y1); return [p.kit, p.board]; });
      }

      if (s.fins && s.fins.count > 0 && s.fins.span > 1e-4) {
        const F = s.fins, foot = sl.tube0 + F.offset;
        const sKey = JSON.stringify([F.planform, F.section, F.count, F.rootChord, F.tipChord, F.span, F.sweep, F.thickness, F.cant, R, foot]);
        const fs = this.slot(`fins${i}`, { kind: 'fins', stage: i }, i, sKey, foot, foot + F.rootChord, () => ({ skin: finGeo(F, R, foot), copies: F.count, place: (m, j) => {
          const an = finAngle(j, F.count), mid = foot + F.rootChord / 2;
          m.matrixAutoUpdate = false; m.userData.angle = an;
          m.matrix.makeRotationY(-an).multiply(new THREE.Matrix4().makeTranslation(0, mid, 0)).multiply(new THREE.Matrix4().makeRotationX(F.cant)).multiply(new THREE.Matrix4().makeTranslation(0, -mid, 0));
          m.userData.base = m.matrix.clone();
        } }));
        setSkin(fs.material!, { kind: 'fin', material: F.material, base: F.colour, accent: f.base === F.colour ? f.accent : f.base, gloss: Math.max(f.gloss, 0.25), circ: 1, y0: 0, y1: 1, detail: false, fin: [F.rootChord, F.span, 0, 0] });
      }

      if (s.boatTail && s.boatTail.length > 1e-4) {
        const bt = this.slot(`tail${i}`, { kind: 'boatTail', stage: i }, i, JSON.stringify([sl.y0, sl.tube0, sl.aftRadius, R, s.body.wall]), sl.y0, sl.tube0, () => ({ skin: coneGeo(sl.aftRadius, R, sl.y0, sl.tube0, s.body.wall, SEGS, true) }));
        setSkin(bt.material!, { kind: 'cone', material: s.body.material, base: f.accent, accent: f.base, gloss: f.gloss, circ, y0: sl.y0, y1: sl.tube0, detail: false });
      }
      if (sl.adapter && sl.adapter.y1 - sl.adapter.y0 > 1e-4) {
        const A = sl.adapter;
        const ad = this.slot(`adapter${i}`, { kind: 'adapter', stage: i }, i, JSON.stringify([A, s.body.wall]), A.y0, A.y1, () => {
          const k = kit(); screwsAt(k, A.r0 * 1.0, A.y0 + 0.0001, 0, 0.002);
          return { skin: coneGeo(A.r0, A.r1, A.y0, A.y1, s.body.wall, SEGS, false), hard: k };
        });
        setSkin(ad.material!, { kind: 'cone', material: s.body.material, base: f.accent, accent: f.base, gloss: f.gloss, circ: Math.PI * (A.r0 + A.r1), y0: A.y0, y1: A.y1, detail: false, seams: [A.y0 + (A.y1 - A.y0) * 0.08, A.y1 - (A.y1 - A.y0) * 0.08] });
      }

      const M = s.motor;
      const mo = this.slot(`motor${i}`, { kind: 'motor', stage: i }, i, JSON.stringify([{ ...sl, tube1: 0, adapter: 0, index: 0 }, M.casing]), sl.y0 - sl.poke, sl.y0 + sl.motorLength, () => ({
        skin: motorCases(sl, 44), hard: motorHardware(sl, [0.70, 0.50, 0.30]),
        extra: (g) => {
          const ng = nozzleGeo(sl, sl.motorRadius).build(true);
          sl.motors.forEach(([x, z]) => { const p = new THREE.Group(); p.name = 'pivot'; p.position.set(x, throatY(sl), z); const m = new THREE.Mesh(ng, this.nozzleMat); m.castShadow = true; m.name = 'nozzle'; p.add(m); g.add(p); });
        },
      }));
      setSkin(mo.material!, { kind: 'tube', material: M.casing, base: M.casing === 'aluminium' ? '#c81f14' : M.casing === 'steel' ? '#d6d6d6' : M.casing === 'titanium' ? '#c9b9a6' : M.casing === 'cardboard' ? '#8d5f33' : '#22242a', accent: '#ffffff', gloss: 0.45, circ: 2 * Math.PI * sl.motorRadius, y0: sl.y0, y1: sl.y0 + sl.motorLength, detail: false });
      mo.group.children.forEach((c) => { if (c.name === 'pivot') this.pivots.push({ stage: i, obj: c }); });
      this.inner(mo, JSON.stringify([M, sl.y0, sl.motorLength, sl.motors, d.control.type]), () => [grainGeo(sl, M)]);
      if (d.control.type === 'tvc') this.slot(`tvc${i}`, { kind: 'control' }, i, JSON.stringify([sl.motors, sl.motorRadius, throatY(sl), sl.bell]), throatY(sl) - 0.02, throatY(sl) + 0.02, () => ({ hard: tvcGeo(sl) }));
    });

    const top = L.stages[topI];
    if (d.recovery.main || d.recovery.drogue) this.inner(this.slot('recovery', { kind: 'recovery' }, topI, '', L.recovery.y0, L.recovery.y1), JSON.stringify([d.recovery.main, d.recovery.drogue, L.recovery, top.radius, top.wall]), () => [recoveryGeo(L, d)]);
    this.inner(this.slot('avionics', { kind: 'control' }, topI, '', L.avionics.y0, L.avionics.y1), JSON.stringify([L.avionics, top.radius, d.control.type]), () => { const v = avionicsGeo(L, d.control); return [v.kit, v.board]; });

    const N = d.nose, R = L.noseR, tip = N.length > R * 3 && N.shape !== 'elliptical' ? Math.min(N.length * 0.13, R * 1.5) : 0;
    const nose = this.slot('nose', { kind: 'nose' }, -1, JSON.stringify([N.shape, N.length, N.param, N.wall, R, L.noseY0]), L.noseY0, L.noseY0 + N.length, () => ({ skin: noseGeo(N, R, L.noseY0, 80) }));
    setSkin(nose.material!, { kind: 'nose', material: N.material, base: N.colour, accent: d.stages[topI].body.finish.accent === N.colour ? d.stages[topI].body.finish.base : d.stages[topI].body.finish.accent, gloss: Math.max(0.15, d.stages[topI].body.finish.gloss), circ: 2 * Math.PI * R, y0: L.noseY0, y1: L.noseY0 + N.length, detail: false, fin: [tip, 0, 0, 0] });
    this.inner(nose, JSON.stringify([N.ballast, N.shape, N.length, N.param, R, L.noseY0]), () => [ballastGeo(N, R, L.noseY0)]);

    for (const s of [...this.slots.values()]) if (!s.alive) this.drop(s);
    this.refresh();
  }

  private decalFor(i: number, text: string, len: number, D: number, base: string, accent: string, sl: StageLayout, top: number, finTop: number): SkinParams['decal'] {
    if (!text.trim()) return null;
    let e = this.decals.get(i);
    if (!e || e.text !== text) {
      e = Object.assign(drawDecal(text, e), { text }); this.decals.set(i, e);
      const own = e;
      if (document.fonts) void document.fonts.load(`italic 900 40px 'Rubik Variable'`).then(() => { if (this.decals.get(i) === own && own.text === text) { drawDecal(text, own); if (this.design) this.setDesign(this.design, this.analysis); } }).catch(() => undefined);
    }
    const H0 = 256, W0 = 2048, a = sl.tube0 + Math.min(finTop + D * 0.55, len * 0.4), b = top - Math.min(D * 1.7, len * 0.2);
    let h = D * 0.72, w = ((h * W0) / H0) * e.aspect;
    const room = Math.max(b - a, len * 0.25) * 0.94;
    if (w > room) { h *= room / w; w = room; }
    const y = a + (Math.max(b - a, w) - w) * 0.45;
    return { texture: e.texture, rect: [y, w, h, e.aspect], colour: contrast(base, accent) };
  }

  /** find or create a slot; re-mesh it when `key` changed */
  private slot(id: string, ref: PartRef, stage: number, key: string, y0: number, y1: number,
    make?: () => { skin?: Geo; hard?: Kit; copies?: number; place?: (m: THREE.Mesh, i: number) => void; extra?: (g: THREE.Group) => void }): Slot {
    let s = this.slots.get(id);
    if (!s) {
      const group = new THREE.Group() as Holder; group.name = id;
      s = { id, ref, stage, group, key: '', skins: [], hard: [], inner: [], outlines: [], material: null, y0, y1, alive: true, shift: 0, innerKey: '', hidden: false };
      this.slots.set(id, s); this.stack.add(group);
    }
    s.alive = true; s.y0 = y0; s.y1 = y1; s.ref = ref; s.stage = stage; s.group.userData.ref = ref;
    if (make && s.key !== key) {
      s.key = key; this.clear(s, false);
      const r = make();
      if (r.skin) {
        s.material ??= createSkin();
        const g = r.skin.build();
        for (let i = 0; i < (r.copies ?? 1); i++) {
          const m = new THREE.Mesh(g, s.material); m.castShadow = m.receiveShadow = true; r.place?.(m, i);
          s.group.add(m); s.skins.push(m);
          const o = new THREE.Mesh(g, this.hoverMat); o.visible = false; o.renderOrder = 4; o.raycast = () => undefined; o.matrixAutoUpdate = m.matrixAutoUpdate; o.matrix.copy(m.matrix); s.group.add(o); s.outlines.push(o);
        }
      }
      if (r.hard) this.addKit(s, r.hard, s.hard);
      r.extra?.(s.group);
    }
    return s;
  }
  private addKit(s: Slot, k: Kit, into: THREE.Mesh[]) {
    const m = shared();
    for (const [g, mat] of [[k.matte, m.matte], [k.metal, m.metal]] as const) if (g.i.length) {
      const q = new THREE.Mesh(g.build(true), mat); q.castShadow = q.receiveShadow = true; s.group.add(q); into.push(q);
    }
  }
  private innerMakers = new Map<string, () => (Kit | Geo)[]>();
  private inner(s: Slot, key: string, make: () => (Kit | Geo)[]) {
    this.innerMakers.set(s.id, make);
    if (s.innerKey !== key) { s.inner.forEach((m) => { m.removeFromParent(); m.geometry.dispose(); }); s.inner.length = 0; s.innerKey = key; }
  }
  private buildInner(s: Slot) {
    if (s.inner.length || !this.innerMakers.has(s.id)) return;
    for (const g of this.innerMakers.get(s.id)!()) {
      if (g instanceof Geo) { if (g.i.length) { const m = new THREE.Mesh(g.build(), shared().board); s.group.add(m); s.inner.push(m); } } else this.addKit(s, g, s.inner);
    }
  }
  private clear(s: Slot, all: boolean) {
    const kill = (o: THREE.Object3D) => { o.traverse((c) => { if ((c as THREE.Mesh).isMesh) (c as THREE.Mesh).geometry.dispose(); }); o.removeFromParent(); };
    for (const c of s.group.children.slice()) if (all || !s.inner.includes(c as THREE.Mesh)) kill(c);
    s.skins.length = s.hard.length = s.outlines.length = 0; if (all) s.inner.length = 0;
  }
  private drop(s: Slot) { this.clear(s, true); s.material?.dispose(); s.group.removeFromParent(); this.slots.delete(s.id); this.innerMakers.delete(s.id); }

  /* ---------- state ---------- */

  private present(s: Slot): boolean {
    if (s.stage < 0) return this.hasNose;
    return !this.stages || this.stages.includes(s.stage);
  }
  private refresh() {
    const L = this.layout; if (!L) return;
    const live = this.stages ?? L.stages.map((s) => s.index), low = live.length ? Math.min(...live) : -1, high = live.length ? Math.max(...live) : -1;
    this.baseY = low >= 0 ? L.stages[low].y0 : L.noseY0;
    const end = this.hasNose ? L.length : high >= 0 ? (high === L.stages.length - 1 ? L.noseY0 : (L.stages[high].adapter?.y1 ?? L.stages[high].tube1)) : L.noseY0;
    this.length = end - this.baseY;
    this.maxRadius = Math.max(0.001, this.hasNose ? L.noseR : 0, ...live.map((i) => L.stages[i].radius + (this.design!.stages[i].fins?.span ?? 0)), ...live.map((i) => L.stages[i].aftRadius));
    this.stack.position.y = -this.baseY;

    // order from the tail up, each separated by a gap
    const ex = this.explode * this.explode * (3 - 2 * this.explode), order: Slot[] = [];
    const get = (id: string) => { const s = this.slots.get(id); if (s && this.present(s)) order.push(s); };
    L.stages.forEach((_, i) => { get(`motor${i}`); get(`tail${i}`); get(`body${i}`); get(`adapter${i}`); });
    get('avionics'); get('recovery'); get('payload'); get('payloadBay'); get('nose');
    const gap = Math.max(L.maxBodyR * 1.5, this.length * 0.032);
    let y = 0; const at: number[] = [];
    order.forEach((s, i) => { const lo = s.id === 'nose' ? s.y0 - Math.min(L.noseR * 1.9, (s.y1 - s.y0) * 0.5) : s.id === 'recovery' ? s.y0 - L.noseR : s.y0; if (i) y += gap; at.push(y - lo); y += s.y1 - lo; });
    this.explodedLength = this.length + (y - this.length) * ex;
    const mid = this.baseY + this.length / 2 - y / 2;
    order.forEach((s, i) => { s.shift = (at[i] + mid) * ex; });
    L.stages.forEach((_, i) => { const b = this.slots.get(`body${i}`), m = this.slots.get(`motor${i}`), f = this.slots.get(`fins${i}`), t = this.slots.get(`tvc${i}`); if (f && b) f.shift = b.shift; if (t && m) t.shift = m.shift; });

    const inside = this.xray > 0.002 || ex > 0.002;
    const gone = this.xray > 0.002;
    for (const s of this.slots.values()) {
      const vis = this.present(s); s.group.visible = vis; if (!vis) continue;
      s.group.position.y = s.shift;
      if (inside) this.buildInner(s);
      const hideInner = !inside || (s.id.startsWith('motor') && !gone) || (s.id === 'nose' && !gone);
      s.inner.forEach((m) => { m.visible = !hideInner; });
      if (s.material) {
        const casing = s.id.startsWith('motor'), k = casing ? this.xray * 0.96 : this.xray;
        s.material.u.uXray.value = k;
        const tr = k > 0.002;
        if (s.material.transparent !== tr) { s.material.transparent = tr; s.material.depthWrite = !tr; s.material.needsUpdate = true; }
        s.skins.forEach((m) => { m.renderOrder = tr ? (casing ? 2 : 3) : 0; m.castShadow = true; });
      }
      if (s.id.startsWith('fins')) {
        const R = L.stages[s.stage].radius, out = ex * R * 1.5;
        s.skins.forEach((m, i) => { m.matrix.makeTranslation(Math.cos(m.userData.angle as number) * out, 0, Math.sin(m.userData.angle as number) * out).multiply(m.userData.base as THREE.Matrix4); m.matrixWorldNeedsUpdate = true; s.outlines[i].matrix.copy(m.matrix); s.outlines[i].matrixWorldNeedsUpdate = true; });
      }
    }
    this.drawLines(order, ex); this.placeMarkers(); this.applyHighlight();
  }

  private drawLines(order: Slot[], ex: number) {
    this.lines.visible = ex > 0.03; if (!this.lines.visible) return;
    const r = Math.max(this.length * 0.00045, this.layout.maxBodyR * 0.05), need: [THREE.Vector3, THREE.Vector3][] = [];
    for (let i = 0; i < order.length - 1; i++) {
      const a = order[i].y1 + order[i].shift, b = order[i + 1].y0 + order[i + 1].shift;
      const n = Math.max(1, Math.round((b - a) / (this.layout.maxBodyR * 0.22)));
      for (let k = 0; k < n; k++) if (b > a) need.push([new THREE.Vector3(0, a + ((b - a) * (k + 0.2)) / n, 0), new THREE.Vector3(0, a + ((b - a) * (k + 0.8)) / n, 0)]);
    }
    while (this.lines.children.length < need.length) this.lines.add(new THREE.Mesh(this.lineGeo, shared().line));
    this.lines.children.forEach((c, i) => {
      c.visible = i < need.length; if (!c.visible) return;
      const [a, b] = need[i]; c.position.addVectors(a, b).multiplyScalar(0.5); c.scale.set(r, a.distanceTo(b), r);
    });
  }
  private placeMarkers() {
    const a = this.analysis, L = this.layout, live = this.stages ?? L.stages.map((s) => s.index), low = live.length ? Math.min(...live) : 0;
    const st = a?.stages[low], show = this.showMarkers && !!st && live.length > 0 && this.explode < 0.02;
    this.cg.visible = this.cp.visible = show; if (!show || !st) return;
    const R = L.stages[low].radius;
    for (const [m, y] of [[this.cg, st.cg], [this.cp, st.cp]] as const) {
      m.position.y = this.baseY + y; const ring = m.getObjectByName('ring')!; let r = R;
      for (const s of L.stages) if (this.baseY + y >= s.tube0) r = s.radius;
      if (this.baseY + y > L.noseY0) r = L.noseR * Math.sqrt(Math.max(0.05, 1 - (this.baseY + y - L.noseY0) / (L.length - L.noseY0)));
      ring.scale.set(r * 1.03, R, r * 1.03);
      ((m.children[0] as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.uR.value = Math.max(0.012, r * 0.62);
    }
  }
  private applyHighlight() {
    for (const s of this.slots.values()) {
      const f = (p: PartRef | null) => same(p, s.ref) || (!!p && p.kind === 'finish' && s.ref.kind === 'body' && (p.stage ?? 0) === (s.ref.stage ?? 0)) || (!!p && p.kind === 'control' && s.ref.kind === 'control');
      const sel = f(this.selected), hov = !sel && f(this.hover);
      if (s.material) { s.material.u.uSelect.value = sel ? this.selK * 0.5 : 0; s.material.u.uHover.value = hov ? this.hoverK : 0; }
      s.outlines.forEach((o) => { o.visible = (sel && this.selK > 0.02) || (hov && this.hoverK > 0.02); o.material = sel ? this.selMat : this.hoverMat; });
    }
    this.selMat.uniforms.uK.value = this.selK; this.hoverMat.uniforms.uK.value = this.hoverK * 0.85;
  }

  setHighlight(hover: PartRef | null, selected: PartRef | null): void {
    if (!hover || !this.hover || hover.kind !== this.hover.kind || hover.stage !== this.hover.stage) this.hoverK = this.animated ? 0 : 1;
    if (!selected || !this.selected || selected.kind !== this.selected.kind || selected.stage !== this.selected.stage) this.selK = this.animated ? 0 : 1;
    this.hover = hover; this.selected = selected; this.applyHighlight();
  }
  /** Immediate, as the contract says. For a smooth move call explodeTo / xrayTo and tick update(dt). */
  setExplode(k: number): void { this.explode = this.explodeGoal = THREE.MathUtils.clamp(k, 0, 1); this.refresh(); }
  setXray(k: number): void { this.xray = this.xrayGoal = THREE.MathUtils.clamp(k, 0, 1); this.refresh(); }
  explodeTo(k: number): void { this.explodeGoal = k; this.animated = true; }
  xrayTo(k: number): void { this.xrayGoal = k; this.animated = true; }
  private animated = false;
  /** eases explode, x-ray and highlights. Returns true while something is still moving. */
  update(dt: number): boolean {
    this.animated = true;
    const step = (v: number, g: number, rate: number) => { const d = g - v, m = dt * rate; return Math.abs(d) <= m ? g : v + Math.sign(d) * m; };
    const e = step(this.explode, this.explodeGoal, 1.6), x = step(this.xray, this.xrayGoal, 2.4), h = step(this.hoverK, 1, 7), s = step(this.selK, 1, 5);
    const move = e !== this.explode || x !== this.xray, hi = h !== this.hoverK || s !== this.selK;
    this.explode = e; this.xray = x; this.hoverK = h; this.selK = s;
    if (move) this.refresh(); else if (hi) this.applyHighlight();
    return move || hi;
  }
  setMarkers(show: boolean): void { this.showMarkers = show; if (this.layout) this.placeMarkers(); }
  setStages(stages: number[], hasNose: boolean): void {
    if (this.stages && this.hasNose === hasNose && this.stages.length === stages.length && this.stages.every((v, i) => v === stages[i])) return;
    this.stages = stages.slice(); this.hasNose = hasNose; this.refresh();
  }
  /** same convention as SimSnapshot.gimbal: thrust leans towards +X by x and +Z by y (radians) */
  setGimbal(x: number, y: number): void {
    const live = this.stages, low = live && live.length ? Math.min(...live) : 0;
    for (const p of this.pivots) p.obj.rotation.set(p.stage === low ? y : 0, 0, p.stage === low ? -x : 0);
  }
  setHeat(k: number): void { this.nozzleMat.heat.value = k; }

  /* ---------- queries ---------- */

  private explodeOf(id: string) { return this.slots.get(id)?.shift ?? 0; }
  partAnchor(p: PartRef): THREE.Vector3 {
    const L = this.layout, i = Math.min(p.stage ?? L.stages.length - 1, L.stages.length - 1), s = L.stages[i], out = new THREE.Vector3(), d = this.design!;
    const mid = (a: number, b: number, id: string) => out.set(0, (a + b) / 2 + this.explodeOf(id) - this.baseY, 0);
    switch (p.kind) {
      case 'nose': return mid(L.noseY0, L.length, 'nose');
      case 'payload': return mid(L.payload.y0, L.payload.y1, 'payload');
      case 'recovery': return mid(L.recovery.y0, L.recovery.y1, 'recovery');
      case 'motor': return mid(s.y0 - s.poke, s.y0 + s.motorLength, `motor${i}`);
      case 'boatTail': return mid(s.y0, s.tube0, `tail${i}`);
      case 'adapter': return s.adapter ? mid(s.adapter.y0, s.adapter.y1, `adapter${i}`) : mid(s.tube1, s.tube1, `body${i}`);
      case 'control': return d.control.type === 'tvc' ? mid(throatY(L.stages[p.stage ?? 0]), throatY(L.stages[p.stage ?? 0]), `motor${p.stage ?? 0}`) : mid(L.avionics.y0, L.avionics.y1, 'avionics');
      case 'fins': {
        const f = d.stages[i].fins; if (!f) return mid(s.tube0, s.tube0, `body${i}`);
        // the fin that faces +X most, where the workshop camera looks from
        let a = 0, best = -2; for (let j = 0; j < f.count; j++) { const an = finAngle(j, f.count), k = Math.cos(an - 0.6); if (k > best) { best = k; a = an; } }
        mid(s.tube0 + f.offset, s.tube0 + f.offset + f.rootChord, `fins${i}`); const r = s.radius * (1 + 1.5 * this.explode) + f.span * 0.5; out.x = Math.cos(a) * r; out.z = Math.sin(a) * r; return out;
      }
      default: return mid(s.tube0, s.tube1, `body${i}`);
    }
  }
  private hits: THREE.Intersection[] = [];
  pick(raycaster: THREE.Raycaster): PartRef | null {
    this.hits.length = 0; let best: { d: number; ref: PartRef; inner: boolean } | null = null;
    const see = this.xray > 0.5;
    for (const s of this.slots.values()) {
      if (!s.group.visible) continue;
      const test = (m: THREE.Object3D, inner: boolean) => {
        if (!m.visible) return; this.hits.length = 0; raycaster.intersectObject(m, false, this.hits); if (!this.hits.length) return;
        const d = this.hits[0].distance;
        // in x-ray, what you can see inside wins over the glass in front of it
        if (!best || (inner && !best.inner) || (inner === best.inner && d < best.d)) best = { d, ref: s.ref, inner };
      };
      const casing = see && s.id.startsWith('motor');
      s.skins.forEach((m) => test(m, casing)); s.hard.forEach((m) => test(m, casing)); s.inner.forEach((m) => test(m, see));
      s.group.children.forEach((c) => { if (c.name === 'pivot') test(c.children[0], casing); });
    }
    return best ? { ...(best as { ref: PartRef }).ref } : null;
  }
  nozzles(): { positions: THREE.Vector3[]; exitRadius: number } {
    const L = this.layout, live = this.stages ?? L.stages.map((s) => s.index); if (!live.length) return { positions: [], exitRadius: 0 };
    const s = L.stages[Math.min(...live)];
    return { positions: s.motors.map(([x, z]) => new THREE.Vector3(x, -s.poke, z)), exitRadius: s.exitR };
  }
  /** distance from the rocket axis to the face of the launch rail */
  get railOffset(): number { return this.layout.stages[0].radius + railReach(this.layout); }

  dispose(): void {
    for (const s of [...this.slots.values()]) this.drop(s);
    this.decals.forEach((d) => d.texture.dispose()); this.nozzleMat.dispose(); this.hoverMat.dispose(); this.selMat.dispose(); this.lineGeo.dispose();
    this.group.removeFromParent();
  }
}
