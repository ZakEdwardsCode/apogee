import * as THREE from 'three';
import { GroundedSkybox } from 'three/addons/objects/GroundedSkybox.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import '@fontsource-variable/rubik/wght-italic.css';
import '@fontsource-variable/rubik';
import { RocketModel, foldedRail, makeRailModel } from '../src/rocket';
import { designs } from './rocket.designs';
import type { DesignAnalysis } from '../src/core/types';

const W = 1200, H = 750;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.8; document.body.append(renderer.domElement);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, W / H, 0.01, 500);
const sun = new THREE.DirectionalLight('#fff1de', 4.2); sun.position.set(4.95, 7.9, 3.6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.012; sun.shadow.radius = 5;
Object.assign(sun.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 0.1, far: 20 }); scene.add(sun, sun.target);
const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 64).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.55 })); ground.receiveShadow = true; scene.add(ground);
const env = await new HDRLoader().loadAsync('/.asset-cache/hdri/field.hdr'); env.mapping = THREE.EquirectangularReflectionMapping; scene.environment = env; scene.background = env; const sky = new GroundedSkybox(env, 1.6, 60, 96); sky.position.y = 1.6; scene.add(sky); ground.position.y = 0.004;
const r0 = Number(new URLSearchParams(location.search).get('rot') ?? 0); sky.rotation.y = r0; scene.environmentRotation.y = r0;
await document.fonts.load(`italic 900 40px 'Rubik Variable'`); await document.fonts.load(`900 40px 'Rubik Variable'`);
const holder = new THREE.Group(); scene.add(holder);
const fakeA = (m: RocketModel): DesignAnalysis => ({ length: m.length, stages: [{ cg: m.length * 0.45, cp: m.length * 0.3 }, { cg: m.length * 0.25, cp: m.length * 0.15 }] } as unknown as DesignAnalysis);
let models: RocketModel[] = [];
const add = (k: string) => { const m = new RocketModel(); m.setDesign(designs[k]); models.push(m); holder.add(m.group); return m; };
const look = (p: number[], t: number[], fov = 32) => { cam.fov = fov; cam.updateProjectionMatrix(); cam.position.fromArray(p); cam.lookAt(t[0], t[1], t[2]); };
const shots: Record<string, () => void> = {
  lineup() { ['ply', 'marmalade', 'carbon', 'flames', 'anodised'].forEach((k, i) => { const m = add(k); m.group.position.set((i - 2) * 0.62, 0.12, 0); m.group.rotation.y = -0.5; }); look([0.4, 0.75, 5.6], [0, 1.08, 0], 30); },
  nose() { const m = add('carbon'); m.group.position.y = 0.12; look([0.55, 1.95, 0.75], [0, 1.95, 0]); },
  fins() { const m = add('carbon'); m.group.position.y = 0.12; look([0.62, 0.32, 0.72], [0, 0.32, 0]); },
  finsM() { const m = add('marmalade'); m.group.position.y = 0.12; look([0.42, 0.42, 0.5], [0, 0.25, 0]); },
  decal() { const m = add('marmalade'); m.group.position.y = 0.12; look([0.55, 0.85, 0.25], [0, 0.8, 0]); },
  nozzle() { const m = add('marmalade'); m.group.rotation.z = 1.1; m.group.position.y = 0.7; m.setHeat(0.0); look([0.42, 0.42, 0.42], [0.0, 0.68, 0]); },
  cluster() { const m = add('anodised'); m.group.rotation.z = 1.1; m.group.position.y = 0.7; m.setHeat(0.8); look([0.75, 0.5, 0.7], [0.0, 0.7, 0]); },
  ply() { const m = add('ply'); m.group.position.y = 0.1; look([0.4, 0.42, 0.62], [0, 0.3, 0], 34); },
  grid() { const m = add('anodised'); m.group.position.y = 0.12; look([0.8, 0.7, 1.0], [0, 0.35, 0]); },
  xray() { const m = add('marmalade'); m.setXray(1); m.group.rotation.set(0, 0, -Math.PI / 2 + 0.0); m.group.position.set(-0.8, 0.6, 0); m.setDesign(designs.marmalade, fakeA(m)); m.setMarkers(true); look([0, 0.85, 1.75], [0, 0.6, 0], 36); },
  xrayClose() { const m = add('carbon'); m.setXray(1); m.group.rotation.set(0, 0, -Math.PI / 2); m.group.position.set(-0.45, 0.6, 0); look([0.05, 0.85, 0.85], [0, 0.6, 0], 40); },
  xrayTop() { const m = add('marmalade'); m.setXray(1); m.group.position.y = 0.12; look([0.35, 1.1, 0.75], [0, 1.0, 0], 34); },
  explode() { const m = add('marmalade'); m.setExplode(1); m.group.rotation.set(0, 0, -Math.PI / 2); m.group.position.set(-m.length / 2, 0.6, 0); look([0.3, 1.2, 3.6], [0, 0.6, 0], 36); },
  explode2() { const m = add('flames'); m.setExplode(1); m.setXray(0.0); m.group.rotation.set(0, 0, -Math.PI / 2); m.group.position.set(-m.length / 2, 0.9, 0); look([0.4, 1.7, 6], [0, 0.9, 0], 38); },
  hi() { const m = add('flames'); m.group.position.y = 0.12; m.setHighlight({ kind: 'body', stage: 1 }, { kind: 'fins', stage: 0 }); look([1.2, 0.9, 1.9], [0, 0.75, 0], 36); },
  rail() { const m = add('marmalade'), r = makeRailModel(2.4); holder.add(r.group); r.fit(m.railOffset, 0.05); r.setAim(0.08, 1.2); r.setScorch(0.6); const a = r.slideAnchor(0); m.group.position.copy(a.position); m.group.quaternion.copy(a.quaternion); look([1.8, 1.1, 2.0], [0, 0.95, 0], 40); },
  railClose() { const m = add('marmalade'), r = makeRailModel(2.4); holder.add(r.group); r.fit(m.railOffset, 0.05); r.setAim(0.08, 1.2); const a = r.slideAnchor(0); m.group.position.copy(a.position); m.group.quaternion.copy(a.quaternion); look([0.8, 0.75, -0.6], [0, 0.42, 0], 40); },
  folded() { const f = foldedRail(); f.rotation.z = Math.PI / 2; f.position.y = 0.4; holder.add(f); look([0.5, 0.75, 0.9], [0, 0.4, 0], 40); },
};
const w = window as unknown as Record<string, unknown>;
w.__shot = (n: string) => { models.forEach((m) => m.dispose()); models = []; holder.clear(); shots[n](); renderer.render(scene, cam); renderer.render(scene, cam); return renderer.info.render.triangles; };
w.__bench = () => { const m = new RocketModel(), out: Record<string, number> = {}; for (const k of Object.keys(designs)) { const d = structuredClone(designs[k]); let t = performance.now(); m.setDesign(d); out[k + ' full'] = performance.now() - t; for (let i = 0; i < 30; i++) { d.stages[0].body.diameter += 0.0005; m.setDesign(d); } t = performance.now(); for (let i = 0; i < 30; i++) { d.stages[0].body.diameter += 0.0005; m.setDesign(d); } out[k + ' tick'] = (performance.now() - t) / 30; m.setXray(1); t = performance.now(); for (let i = 0; i < 10; i++) { d.stages[0].body.diameter += 0.0005; m.setDesign(d); } out[k + ' xray tick'] = (performance.now() - t) / 10; m.setXray(0); } return out; };
w.__pick = () => { const m = new RocketModel(); m.setDesign(designs.flames); m.group.updateMatrixWorld(true); const r = new THREE.Raycaster(), o: unknown[] = []; for (const y of [-0.01, 0.1, 0.6, 1.0, 1.4, 1.75, 1.9, 2.1]) { r.set(new THREE.Vector3(3, y, 0), new THREE.Vector3(-1, 0, 0)); o.push([y, m.pick(r)]); } return o; };
w.__ready = true;
