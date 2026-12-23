import * as THREE from 'three';
import { GroundedSkybox } from 'three/addons/objects/GroundedSkybox.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import '@fontsource-variable/rubik/wght-italic.css';
import '@fontsource-variable/rubik';
import { RocketModel } from '../src/rocket';
import { Vfx } from '../src/vfx';
import { designs } from './rocket.designs';
import { makeLaunch } from '../src/core/store';
import { analyseDesign, createFlight } from '../src/sim';
import type { FlightEvent, RocketDesign, SimSnapshot, SiteId } from '../src/core/types';

const W = 1120, H = 700, renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H); renderer.shadowMap.enabled = true; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.8; document.body.append(renderer.domElement);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, W / H, 0.05, 2e5);
const sun = new THREE.DirectionalLight('#fff1de', 4.2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.02; Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 0.1, far: 60 }); scene.add(sun, sun.target);
const sunDir = new THREE.Vector3(0.4955, 0.79, 0.3605).normalize();
const env = await new HDRLoader().loadAsync('/.asset-cache/hdri/field.hdr'); env.mapping = THREE.EquirectangularReflectionMapping; scene.environment = env; scene.environmentIntensity = 0.7;
const near = new GroundedSkybox(env, 1.6, 60, 96); near.position.y = 1.6; scene.add(near); const sh = new THREE.Mesh(new THREE.CircleGeometry(40, 48).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.5 })); sh.receiveShadow = true; sh.position.y = 0.003; scene.add(sh);
const c = document.createElement('canvas'); c.width = 4; c.height = 256; const g2 = c.getContext('2d')!; const gr = g2.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#1c5fb8'); gr.addColorStop(0.42, '#78b2ec'); gr.addColorStop(0.499, '#d5e6f4'); gr.addColorStop(0.5, '#8d9a78'); gr.addColorStop(1, '#6d6a4a'); g2.fillStyle = gr; g2.fillRect(0, 0, 4, 256); const farSky = new THREE.CanvasTexture(c); farSky.colorSpace = THREE.SRGBColorSpace; farSky.mapping = THREE.EquirectangularReflectionMapping;
const plain = new THREE.Mesh(new THREE.CircleGeometry(9e4, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#7d8a5a', roughness: 1 })); plain.receiveShadow = true; scene.add(plain);
const vfx = new Vfx(); scene.add(vfx.group); await vfx.ready; await document.fonts.load(`700 40px 'Rubik Variable'`); const model = new RocketModel(); scene.add(model.group); vfx.viewHeight = H; vfx.viewWidth = W;

function stage(kind: 'near' | 'far' | 'moon' | 'mars') { near.visible = sh.visible = kind === 'near'; plain.visible = kind !== 'near'; scene.background = kind === 'moon' ? new THREE.Color('#000') : kind === 'mars' ? new THREE.Color('#c89468') : kind === 'near' ? env : farSky; (plain.material as THREE.MeshStandardMaterial).color.set(kind === 'moon' ? '#6e6c69' : kind === 'mars' ? '#b0623a' : '#7d8a5a'); }
type CamF = (s: SimSnapshot) => void;
interface Shot { design?: string; site?: SiteId; bg: 'near' | 'far' | 'moon' | 'mars'; until: (s: SimSnapshot, t: number) => boolean; after?: number; cam: CamF; hack?: (s: SimSnapshot, e: FlightEvent[], t: number) => void; mod?: (d: RocketDesign) => void; forces?: boolean; path?: boolean; dt?: number; quality?: 'low' | 'medium' | 'high' | 'ultra'; exposure?: number; tweak?: (s: SimSnapshot) => void; sunFrom?: number[] }
const look = (p: number[], t: number[], fov = 40) => { cam.fov = fov; cam.position.fromArray(p); cam.up.set(0, 1, 0); cam.lookAt(t[0], t[1], t[2]); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); };
const follow = (dx: number, dy: number, dz: number, fov = 40, ty = 0.5): CamF => (s) => { const b = s.bodies[0], o = b.origin; look([o[0] + dx, o[1] + dy, o[2] + dz], [o[0], o[1] + b.length * ty, o[2]], fov); };
const force = (type: 'motorBurst' | 'breakup') => (s: SimSnapshot, _e: FlightEvent[], t: number) => { if (!boomed && t >= 1.6) { boomed = true; s.bodies[0].vel = [2, 6, 0]; vfx.onEvent({ type, t, altitude: 0, speed: 0, bodyId: 0, text: '' }, s); dead = { o: [...s.bodies[0].origin], t }; } if (boomed) { s.bodies[0].alive = false; s.thrust = 0; s.throttle = 0; } };
let boomed = false, dead: { o: number[]; t: number } | null = null; const boomCam = (d: number): CamF => (s) => { const o = (dead as unknown as { o: number[] } | null)?.o ?? s.bodies[0].origin; look([o[0] + d * 0.7, Math.max(1, o[1] - d * 0.25), o[2] + d * 0.75], [o[0], o[1] + d * 0.05, o[2]], 40); };
const boom = (a: number): Shot => ({ design: 'carbon', bg: 'far', until: (_s, t) => !!dead && t >= dead.t + a - 1e-6, dt: a < 0.2 ? 1 / 120 : 1 / 60, hack: force('motorBurst'), cam: boomCam(16) });
const shots: Record<string, Shot> = {
  ignition: { bg: 'near', until: (s) => s.t >= 0.2, cam: () => look([2.2, 0.9, 2.6], [0, 0.75, 0], 40) },
  ignitionClose: { bg: 'near', until: (s) => s.t >= 0.12, cam: () => look([0.9, 0.35, 1.1], [0, 0.35, 0], 40) },
  liftoff: { bg: 'near', until: (s) => s.t >= 0.62, cam: (s) => look([4.2, 1.2, 5.2], [0, Math.max(1.6, s.bodies[0].origin[1] * 0.5), 0], 50) },
  flame: { bg: 'far', until: (s) => s.t >= 0.75, cam: follow(1.4, 0.2, 1.5, 40, -0.1), path: false },
  flameBlue: { design: 'flames', bg: 'far', until: (s) => s.t >= 0.6, cam: follow(1.6, 0.0, 1.8, 40, -0.12) },
  climb: { bg: 'near', until: (s) => s.altitude >= 300, cam: (s) => { const o = s.bodies[0].origin; look([22, 1.7, 34], [o[0] * 0.5, o[1] * 0.47, o[2] * 0.5], 82); } },
  climbTele: { bg: 'far', until: (s) => s.altitude >= 300, cam: (s) => { const o = s.bodies[0].origin; look([60, 1.7, 90], [o[0], o[1] - 12, o[2]], 14); } },
  km5: { design: 'carbon', bg: 'far', until: (s) => s.altitude >= 1500, after: 3, cam: () => look([3500, 60, 3500], [0, 750, 0], 24) },
  forces: { design: 'marmalade', bg: 'far', until: (s) => s.t > 1.6, cam: follow(3.2, 0.3, 3.6, 40, 0.4), forces: true, path: true },
  path: { design: 'carbon', bg: 'far', until: (s) => s.phase === 'coast' && s.verticalSpeed < 60, cam: () => look([900, 30, 1300], [0, 700, 0], 60), path: true, forces: true },
  vacuum: { design: 'marmalade', bg: 'moon', site: 'moon', until: (s) => s.t > 1.2, cam: follow(2.2, 0.4, 2.6, 45, -0.2) },
  moonPad: { design: 'carbon', bg: 'moon', site: 'moon', until: (s) => s.t > 0.45, cam: () => look([5, 1.6, 6], [0, 1.2, 0], 50) },
  marsPad: { design: 'carbon', bg: 'mars', site: 'mars', until: (s) => s.t > 0.5, cam: () => look([5, 1.6, 6], [0, 1.4, 0], 50) },
  mach: { design: 'carbon', site: 'coast', bg: 'far', until: (s) => s.t > 1.8, tweak: (s) => { s.mach = 1.0; }, cam: follow(3, 0.2, 3.2, 40, 0.5) },
  boom01: boom(0.1), boom05: boom(0.5), boom2: boom(2),
  impact: { design: 'marmalade', bg: 'near', until: (_s, t) => t >= 2.4, hack: (s, _e, t) => { const b = s.bodies[0]; b.origin = [0, 0, 0]; s.thrust = s.throttle = 0; s.phase = 'destroyed'; if (!boomed && t > 2) { boomed = true; b.vel = [5, -90, 0]; s.propellantFraction = 0; vfx.onEvent({ type: 'impact', t, altitude: 0, speed: 90, bodyId: 0, text: '' }, s); } b.alive = false; }, cam: () => look([4, 1.6, 6], [0, 1, 0], 50) },
  chuteSide: { bg: 'far', until: (s) => s.bodies[0].chute?.kind === 'main', after: 4, cam: follow(3.5, 1.4, 5, 45, 2.0) },
  chuteBelow: { bg: 'far', until: (s) => s.bodies[0].chute?.kind === 'main', after: 4, cam: (s) => { const o = s.bodies[0].origin; look([o[0] + 1.8, o[1] - 2.5, o[2] + 2.2], [o[0], o[1] + 2.9, o[2]], 50); } },
  sep: { design: 'flames', bg: 'far', until: (s) => s.bodies.length > 1, after: 0.12, cam: follow(4, -0.5, 4.5, 45, 0) },
  sepLate: { design: 'flames', bg: 'far', until: (s) => s.bodies.length > 1, after: 0.6, cam: (s) => { const o = s.bodies[1]?.origin ?? s.bodies[0].origin; look([o[0] + 5, o[1] + 1, o[2] + 7], [o[0], o[1] + 2, o[2]], 50); } },
  low: { bg: 'far', until: (s) => s.altitude >= 60, quality: 'low', cam: () => look([14, 1.7, 20], [0, 14, 0], 60) },
  warp: { bg: 'far', until: (s) => s.altitude >= 60, dt: 16 / 60, cam: () => look([14, 1.7, 20], [0, 14, 0], 60) },
  slow: { bg: 'far', until: (s) => s.altitude >= 12, dt: 0.1 / 60, cam: () => look([5, 1.7, 7], [0, 5, 0], 60) },
  drogue: { bg: 'far', until: (s) => s.bodies[0].chute?.kind === 'drogue', after: 3, cam: follow(1.6, 1.2, 2.2, 45, 1.2) },
  landed: { bg: 'near', until: (s) => s.phase === 'landed', after: 5, cam: (s) => { const o = s.bodies[0].origin; near.position.set(o[0], 1.6, o[2]); sh.position.set(o[0], 0.003, o[2]); look([o[0] + 3, 1.6, o[2] + 4.2], [o[0] + 0.6, 0.2, o[2]], 45); } },
};
const w = window as unknown as Record<string, unknown>; const ground = () => 0;
w.__shot = (name: string) => {
  const S = shots[name], d = structuredClone(designs[S.design ?? 'marmalade']); S.mod?.(d); boomed = false; dead = null; stage(S.bg); near.position.set(0, 1.6, 0); sh.position.set(0, 0.003, 0);
  const l = makeLaunch(S.site ?? 'desert'); l.railLength = 2.4; if (S.site) l.site = S.site; const an = analyseDesign(d, l), fl = createFlight(d, l, ground); model.setDesign(d, an); model.setStages(d.stages.map((_, i) => i), true);
  vfx.clear(); vfx.begin(d, an, l, ground); vfx.setForceArrows(!!S.forces); vfx.setTrail(!!S.path); vfx.drawStages = true; vfx.light.sunDir.copy(sunDir); if (S.site === 'moon') scene.environmentIntensity = 0.12; else scene.environmentIntensity = 0.7;
  let t = 0, hit = -1; const dt = S.dt ?? 1 / 60; const ctx = { dt, time: 0, camera: cam, quality: S.quality ?? ('high' as const) }; S.cam === undefined || look([5, 1.6, 6], [0, 1, 0]); let snap = fl.snapshot, n = 0;
  while (n++ < 40000) { const e = fl.step(dt); snap = fl.snapshot; if (S.tweak) S.tweak(snap); S.hack?.(snap, e, t); t += dt; ctx.time = t; const b = snap.bodies[0]; model.setHeat(snap.throttle); for (const q of e) if (!S.hack) vfx.onEvent(q, snap); S.cam(snap); vfx.update(snap, ctx, dt); if (hit < 0 && S.until(snap, t)) hit = t; if (hit >= 0 && t >= hit + (S.after ?? 0)) break; void b; }
  const b = snap.bodies[0]; model.group.visible = b.alive; model.group.position.fromArray(b.origin); model.group.quaternion.fromArray(b.quat); model.setStages(b.stages, b.hasNose);
  S.cam(snap); sun.position.fromArray(b.origin).addScaledVector(sunDir, 25); const q = dead as unknown as { o: number[] } | null; if (q) sun.position.set(q.o[0], q.o[1], q.o[2]).addScaledVector(sunDir, 25); sun.target.position.copy(sun.position).addScaledVector(sunDir, -25); sun.target.updateMatrixWorld();
  vfx.update(snap, ctx, 0); if (S.bg === 'near') scene.background = env; renderer.render(scene, cam);
  return { t, alt: snap.altitude, phase: snap.phase, thr: snap.throttle, puffs: vfx.puffs.count, speed: snap.speed, mach: snap.mach, pc: snap.chamberPressure, pa: snap.ambientPressure, ev: fl.events.map((q) => `${q.type}@${q.t.toFixed(1)}`) };
};
w.__cpu = (q: 'low' | 'medium' | 'high' | 'ultra') => {   // busiest realistic frame: big booster, full pool
  const d = designs.carbon, l = makeLaunch('coast'), an = analyseDesign(d, l), fl = createFlight(d, l, ground); vfx.clear(); vfx.begin(d, an, l, ground); look([300, 2, 300], [0, 400, 0], 60); const ctx = { dt: 1 / 60, time: 0, camera: cam, quality: q }, ms: number[] = [];
  for (let i = 0; i < 420; i++) { const e = fl.step(1 / 60); ctx.time += 1 / 60; for (const x of e) vfx.onEvent(x, fl.snapshot); const t = performance.now(); vfx.update(fl.snapshot, ctx, 1 / 60); ms.push(performance.now() - t); }
  const s = ms.slice(300).sort((a, b) => a - b); return { q, puffs: vfx.puffs.count, median: s[60], p95: s[114] };
};
w.__ready = true;
