/** Workshop on its own, in the real Engine. ?q=high&pose=vertical&L=1.64. Drag to orbit, wheel to zoom, keys H/V pose, 1-4 rocket size. */
import * as THREE from 'three';
import { Engine } from '../src/render/engine';
import { Workshop } from '../src/workshop';
import { RocketModel } from '../src/rocket/model';
import { useGame } from '../src/core/store';
import { makeDefaultDesign } from '../src/core/defaults';
import type { Quality } from '../src/core/contracts';
import type { RocketDesign } from '../src/core/types';

const q = new URLSearchParams(location.search), quality = (q.get('q') ?? 'high') as Quality;
const engine = new Engine(document.getElementById('v')!, { quality }); engine.dynamicResolution = false; engine.setMode('indoor'); engine.camera.fov = 40;
let pct = 0; const ws = await Workshop.create((k) => { pct = k; document.title = `workshop ${Math.round(k * 100)}%`; }); void pct;
engine.scene.add(ws.group);
const model = new RocketModel(); ws.mount.add(model.group);

function sized(kind: string): RocketDesign {
  const d = makeDefaultDesign(), s = d.stages[0]!;
  const scale = (k: number, kr: number): void => { s.body.length *= k; s.body.diameter *= kr; d.nose.length *= k; const f = s.fins!; f.rootChord *= k; f.tipChord *= k; f.sweep *= k; f.span *= kr; f.thickness *= Math.sqrt(kr); s.motor.diameter *= kr; s.motor.coreDiameter *= kr; s.motor.grainLength *= k; s.motor.throat *= kr; d.payload.length *= k; };
  if (kind === 'two') { const t = structuredClone(s); t.id = 's2'; t.body.diameter = .068; t.body.length = .6; t.motor.diameter *= .6; t.motor.coreDiameter *= .6; t.motor.throat *= .6; if (t.fins) { t.fins.rootChord *= .6; t.fins.tipChord *= .6; t.fins.span *= .6; t.fins.sweep *= .6; } d.stages.push(t); s.adapterLength = .1; d.nose.length *= .7; }
  if (kind === 'tiny') scale(.24, .25); if (kind === 'huge') scale(3.6, 4); return d;
}
let pose: 'horizontal' | 'vertical' = (q.get('pose') as 'vertical') ?? 'horizontal';
function setup(kind: string, p = pose): void { pose = p; const d = sized(kind); useGame.setState({ design: d }); model.setDesign(d); ws.setPose(p, model.length, model.maxRadius); ws.snap(); frame(); }
const sph = new THREE.Spherical(3, 1.4, -.4), tgt = new THREE.Vector3();
function frame(): void { const r = ws.cameraRig(40, innerWidth / innerHeight); sph.set(r.distance, r.polar, r.azimuth); tgt.copy(r.target); aim(); }
function aim(): void { engine.camera.position.setFromSpherical(sph).add(tgt); engine.camera.lookAt(tgt); }
let t = 0;
function draw(dt = 0): void { t += dt; const ctx = { dt, time: t, camera: engine.camera, quality }; ws.update(ctx); engine.render(ctx); }
setup(q.get('size') ?? 'default');

declare global { interface Window { __ready: boolean; __shot(o: Record<string, unknown>): string; __info(): unknown; __ws: Workshop; __run(n: number, dt: number): void } }
window.__ws = ws;
window.__shot = (o) => {
  if (o.size || o.pose) setup((o.size as string) ?? 'default', (o.pose as 'vertical') ?? 'horizontal');
  if (o.cam) { const c = o.cam as number[], g = o.tgt as number[]; engine.camera.position.fromArray(c); engine.camera.lookAt(g[0]!, g[1]!, g[2]!); } else { if (o.az !== undefined) sph.theta = o.az as number; if (o.pol !== undefined) sph.phi = o.pol as number; if (o.dist !== undefined) sph.radius = o.dist as number; aim(); }
  engine.camera.fov = (o.fov as number) ?? 40; engine.setFocus(o.focus === false ? null : { distance: engine.camera.position.distanceTo(tgt), strength: (o.dof as number) ?? .18 }); engine.setExposure((o.ev as number) ?? 0); document.body.classList.toggle('ui', !!o.ui);
  ws.update({ dt: 0, time: t, camera: engine.camera, quality }); return engine.capture((o.w as number) ?? 960, (o.h as number) ?? 540);
};
window.__run = (n, dt) => { for (let i = 0; i < n; i++) ws.update({ dt, time: t += dt, camera: engine.camera, quality }); };
(window as unknown as { __mir(k: number): unknown }).__mir = (k) => { const w = ws as unknown as { floorU: { uMirrorOn: { value: number } }; mirror: { enabled: boolean; rt: { width: number } } }; w.mirror.enabled = k > 0; return [w.floorU.uMirrorOn.value, w.mirror.rt.width]; };
window.__info = () => { draw(0); return { ...engine.renderer.info.render, programs: engine.renderer.info.programs?.length, tex: engine.renderer.info.memory }; };
window.__ready = true;
if (!q.has('still')) {
  window.addEventListener('resize', () => engine.resize(innerWidth, innerHeight)); let down = false;
  window.addEventListener('pointerdown', () => { down = true; }); window.addEventListener('pointerup', () => { down = false; });
  window.addEventListener('pointermove', (e) => { if (down) { sph.theta -= e.movementX * .005; sph.phi = THREE.MathUtils.clamp(sph.phi - e.movementY * .005, .3, 1.55); } });
  window.addEventListener('wheel', (e) => { const r = ws.cameraRig(); sph.radius = THREE.MathUtils.clamp(sph.radius * Math.exp(e.deltaY * .001), r.min, r.max); });
  window.addEventListener('keydown', (e) => { if (e.key === 'v' || e.key === 'h') { pose = e.key === 'v' ? 'vertical' : 'horizontal'; ws.setPose(pose, model.length, model.maxRadius); } const s = ({ 1: 'tiny', 2: 'default', 3: 'huge' } as Record<string, string>)[e.key]; if (s) setup(s); });
  let last = performance.now(); engine.renderer.setAnimationLoop((n: number) => { const dt = Math.min(.1, Math.max(0, (n - last) / 1000)); last = n; tgt.lerp(ws.cameraRig().target, 1 - Math.exp(-dt * 4)); aim(); draw(dt); });
}
