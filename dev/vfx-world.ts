// the effects inside the real engine, world and sim. ?site=desert   __shot('ignition' | 'climb' | 'boom' | 'sep' | 'chute')
import * as THREE from 'three';
import { Engine } from '../src/render';
import { SITES } from '../src/core/sites';
import { loadWorld } from '../src/world';
import { RocketModel } from '../src/rocket';
import { Vfx } from '../src/vfx';
import { makeLaunch } from '../src/core/store';
import { analyseDesign, createFlight } from '../src/sim';
import { designs } from './rocket.designs';
import type { SimSnapshot, SiteId } from '../src/core/types';
import '@fontsource-variable/rubik';
const q = new URLSearchParams(location.search), site = (q.get('site') ?? 'desert') as SiteId, W = 960, H = 540, quality = 'high' as const, canvas = document.createElement('canvas'); document.body.append(canvas);
const engine = new Engine(canvas, { quality } as never); engine.resize(W, H); engine.setQuality(quality); engine.setMode('outdoor');
await engine.environment.setSite(site, SITES[site].sun.defaultHour, { windSpeed: SITES[site].defaultWind, windFrom: 2.2, gust: 0.3, temperature: 0 });
const world = await loadWorld(site, engine.environment, () => undefined); engine.scene.add(world.group); world.setWind(2.2, SITES[site].defaultWind);
const vfx = new Vfx(); vfx.attachEnvironment(engine.environment); await vfx.ready; vfx.viewHeight = H; vfx.viewWidth = W; const model = new RocketModel(); engine.scene.add(vfx.group, model.group);
const cam = engine.camera, ground = (x: number, z: number) => world.heightAt(x, z), foc = new THREE.Vector3();
const look = (p: number[], t: number[], fov: number) => { cam.position.fromArray(p); cam.up.set(0, 1, 0); cam.lookAt(t[0], t[1], t[2]); cam.fov = fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); };
interface S { d: string; until: (s: SimSnapshot) => boolean; after?: number; boom?: number; cam: (s: SimSnapshot, p: number[]) => void }
const near = (p: number[], r: number, fov: number, up: number) => { const x = p[0] + r * 0.6, z = p[2] + r * 0.8; look([x, ground(x, z) + 1.6, z], [p[0], p[1] + up, p[2]], fov); };
const shots: Record<string, S> = {
  ignition: { d: 'carbon', until: (s) => s.t > 0.75, cam: (_s, p) => near(p, 9, 45, 2.2) },
  climb: { d: 'carbon', until: (s) => s.altitude > 300, cam: (_s, p) => near(p, 60, 80, 45) },
  boom: { d: 'carbon', until: (s) => s.t > 2.6, boom: 0.7, cam: (_s, p) => near(p, 40, 50, 20) },
  settle: { d: 'carbon', until: (s) => s.t > 14, cam: (_s, p) => near(p, 120, 75, 60) },
};
const w = window as unknown as Record<string, unknown>; w.engine = engine;
w.__shot = (n: string) => {
  const S = shots[n], d = structuredClone(designs[S.d]), l = makeLaunch(site); const sp = world.spawn.position; const px = sp[0] + 25, pz = sp[2] + 25; l.site = site; l.position = [px, ground(px, pz) + 0.2, pz]; l.railLength = 2.4;
  const an = analyseDesign(d, l), fl = createFlight(d, l, ground); model.setDesign(d, an); vfx.begin(d, an, l, ground); let t = 0, hit = -1, boomed = false; const ctx = { dt: 1 / 60, time: 0, camera: cam, quality }; let s = fl.snapshot;
  for (let i = 0; i < 6000; i++) { const ev = boomed ? [] : fl.step(1 / 60); s = fl.snapshot; t += 1 / 60; ctx.time = t; if (hit < 0 && S.until(s)) { hit = t; if (S.boom) { boomed = true; vfx.onEvent({ type: 'motorBurst', t, altitude: 0, speed: 0, bodyId: 0, text: '' }, s); s.bodies[0].alive = false; s.thrust = 0; } } S.cam(s, l.position as unknown as number[]); for (const e of ev) vfx.onEvent(e, s); vfx.update(s, ctx, 1 / 60); if (hit >= 0 && t >= hit + (S.boom ?? S.after ?? 0)) break; }
  const b = s.bodies[0]; model.group.visible = b.alive; model.group.position.fromArray(b.origin); model.group.quaternion.fromArray(b.quat); foc.fromArray(l.position as unknown as number[]); engine.environment.setShadowFocus(foc, 12);
  for (let i = 0; i < 3; i++) { ctx.time += 0.016; world.update(ctx, foc); vfx.update(s, { ...ctx, dt: 0 }, 0); engine.render(ctx); } return { t, alt: s.altitude, puffs: vfx.puffs.count, d: canvas.toDataURL('image/jpeg', 0.92) };
};
w.__ready = true;
