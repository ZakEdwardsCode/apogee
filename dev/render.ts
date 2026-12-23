import * as THREE from 'three';
import { Engine } from '../src/render/engine';
import { makeTestScene, testHeight } from './render-scene';
import type { SiteId } from '../src/core/types';
import type { Quality } from '../src/core/contracts';
import { SITES } from '../src/core/sites';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const params = new URLSearchParams(location.search);
const e = new Engine(canvas, { quality: (params.get('q') ?? 'high') as Quality });
e.dynamicResolution = false;
let scene: THREE.Group | null = null, site: SiteId | null = null, time = 10;
const errs: string[] = [];
interface Shot { site: SiteId; hour?: number; pos: [number, number, number]; look: [number, number, number]; fov?: number; frames?: number; wind?: number; gust?: number; rocket?: [number, number, number]; near?: number; focus?: { distance: number; strength: number } }
// the real terrain module, when it exists: node shoot.cjs with ?world
let world: { group: THREE.Group; update(c: unknown, p: THREE.Vector3): void; heightAt(x: number, z: number): number } | null = null;
async function realWorld(id: SiteId): Promise<THREE.Group> {
  const m = await import('../src/world/index');
  await e.environment.setSite(id, SITES[id].sun.defaultHour, { windSpeed: 5, windFrom: 1, gust: 0.3, temperature: 0 });
  world = await m.loadWorld(id, e.environment, () => {}) as typeof world; (window as unknown as Record<string, unknown>).__world = world; const g = world!.group; const r = new THREE.Group(); r.name = 'rocket'; g.add(r); return g;
}
const w = window as unknown as Record<string, unknown>;
w.__engine = e; w.__errs = errs;
w.__shot = async (s: Shot): Promise<string> => {
  const hour = s.hour ?? SITES[s.site].sun.defaultHour;
  if (site !== s.site) { scene && e.scene.remove(scene); scene = params.has('world') ? await realWorld(s.site) : makeTestScene(e.environment, s.site); e.scene.add(scene); site = s.site; }
  await e.environment.setSite(s.site, hour, { windSpeed: s.wind ?? 5, windFrom: 1, gust: s.gust ?? 0.3, temperature: 0 });
  if (s.site === 'coast' && !world) e.environment.setHeightmap((x, z) => testHeight('coast', x, z), { minX: -1200, minZ: -1200, maxX: 1200, maxZ: 1200 }, 384);
  e.camera.fov = s.fov ?? 50; e.camera.position.set(...s.pos); const gy = s.pos[1] < 200 ? Math.max(testHeight(s.site, s.pos[0], s.pos[2]), 0) : 0; e.camera.position.y += gy;
  const rk = scene!.getObjectByName('rocket')!; if (s.rocket) rk.position.set(...s.rocket); else rk.position.set(0, testHeight(s.site, 0, 0), 0);
  e.camera.lookAt(s.look[0], s.look[1] + gy, s.look[2]); e.nearOverride = s.near ?? null; e.setFocus(s.focus ?? null);
  e.environment.setShadowFocus(rk.position, 10);
  if (world) { const gy2 = s.pos[1] < 200 ? world.heightAt(s.pos[0], s.pos[2]) : 0; e.camera.position.y = s.pos[1] + gy2; e.camera.lookAt(s.look[0], s.look[1] + gy2, s.look[2]); e.camera.updateMatrixWorld(); for (let i = 0; i < 6; i++) { world.update({ dt: 0.1, time, camera: e.camera, quality: e.quality }, e.camera.position); await new Promise(r => setTimeout(r, 400)); } }
  const url = e.capture(innerWidth, innerHeight);
  const gl = e.renderer.getContext(); const er = gl.getError(); if (er) errs.push('GL ' + er);
  time += 1; return url;
};
if (params.has('live')) {
  let last = performance.now();
  await (w.__shot as (s: Shot) => Promise<string>)({ site: (params.get('site') ?? 'coast') as SiteId, pos: [6, 1.7, 8], look: [0, 1.6, 0] });
  const tick = (now: number): void => { const dt = Math.min(0.1, (now - last) / 1000); last = now; time += dt; e.resize(innerWidth, innerHeight); e.render({ dt, time, camera: e.camera, quality: e.quality }); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
w.__ready = true;
