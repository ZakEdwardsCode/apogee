import * as THREE from 'three';
import type { FrameCtx, IEnvironment, IWorld } from '@/core/contracts';
import { CONSOLE } from '@/render/console';
import type { SiteId } from '@/core/types';
import { Bag } from './assets';
import { dress, type Spot } from './dress';
import { Contact } from './contact';
import { HeightField } from './heightfield';
import { FAR, Shared } from './shared';
import { Terrain } from './terrain';
import { SITE_WORLD } from './looks';
import { Base, type BaseLook } from './base';

export type { Spot, BaseLook };
export interface World extends IWorld {
  /** `position` = floor level at the prop's centre; heading in radians clockwise from north. For the console it is the way the operator faces (towards the first pad). */
  readonly props: { rocketStand: Spot; railRack: Spot; console: Spot };
  readonly seaLevel: number | null;
  /** from = compass bearing the wind blows FROM, radians clockwise from north (Weather.windFrom); speed in m/s */
  setWind(from: number, speed: number): void;
  /** 0 = cover shut .. 1 = open; press 0..1 pushes the red button down and lights the lamp */
  setConsole(cover: number, press: number): void;
  /** calmer plants, flags and water */
  setReducedMotion(on: boolean): void;
  /** the player's own buildings; null puts the place back as it was. True when something changed. */
  setBase(look: BaseLook | null): Promise<boolean>;
  /** forget scorch marks */
  clearMarks(): void;
  readonly drawnTiles: number;
}
type SeaEnv = IEnvironment & { setHeightmap?: (s: (x: number, z: number) => number, b: { minX: number; maxX: number; minZ: number; maxZ: number }, r?: number) => void; setSeaLevel?: (y: number) => void };

export async function loadWorld(site: SiteId, env: IEnvironment, onProgress: (k: number, what?: string) => void = () => {}): Promise<World> {
  const def = SITE_WORLD[site], hf = new HeightField(site); hf.pads = def.pads; onProgress(.02, 'Reading the map');
  await hf.load(); onProgress(.3, 'Shaping the ground');
  const sh = new Shared(hf, site, env), group = new THREE.Group(); group.name = 'world:' + site; const bag = new Bag(sh);
  const terrain = await Terrain.create(sh, def.look, env); group.add(terrain.mesh); onProgress(.6, 'Planting and building');
  const env2 = env as SeaEnv, sea = def.seaLevel; if (sea !== null) { env2.setSeaLevel?.(sea); env2.setHeightmap?.((x, z) => hf.base(x, z), { minX: -2000, maxX: 2000, minZ: -2000, maxZ: 2000 }, 1024); }
  const d = await dress(sh, terrain.maps, bag, group, sea, k => onProgress(k, 'Planting and building')); await sh.sun(env.sunDirection); onProgress(1);
  // leaves and wires get edges from the chip's four samples instead of all or nothing
  if (CONSOLE) group.traverse(o => { const m = (o as THREE.Mesh).material; for (const x of Array.isArray(m) ? m : m ? [m] : []) if (x.alphaTest > 0 && !x.transparent) x.alphaToCoverage = true; });
  const lk = d.lake, water = (x: number, z: number) => (sea !== null ? sea : lk && ((x - lk.x) / (lk.rx * 1.12)) ** 2 + ((z - lk.z) / (lk.rz * 1.15)) ** 2 < 1 ? lk.y : -1e9);
  const deck = (x: number, z: number) => { for (const k of d.decks) if (Math.abs(x - k.x) <= k.hx && Math.abs(z - k.z) <= k.hz) return k.y; return -1e9; };
  const heightAt = (x: number, z: number) => Math.max(hf.heightAt(x, z), water(x, z), deck(x, z));
  const sun = new THREE.Vector3(9, 9, 9), scorch = sh.u.wScorch!.value as THREE.Vector4[], wind = sh.u.wWind!.value as THREE.Vector3; let calm = 1, clock = 0, dead = false, slot = 0, first = true, speed = 3; const base = new Base(sh, bag, group, d, site);
  const gl = (env as unknown as { renderer?: THREE.WebGLRenderer }).renderer, contact = CONSOLE && gl ? new Contact(gl, sh) : null, touch = () => { if (!contact || dead) return; const s = d.scatter.standing(FAR); contact.bake(group, s); s.forEach(m => m.dispose()); }; touch();
  const applyWind = () => { wind.z = speed * calm; };
  return {
    site, group, colliders: d.colliders, seaLevel: sea, spawn: { position: [0, heightAt(0, 40), 40], heading: 0 }, launchSpots: d.launchSpots, props: d.props, heightAt,
    normalAt(x, z, out = new THREE.Vector3()) { const y = hf.heightAt(x, z); return Math.max(water(x, z), deck(x, z)) > y ? out.set(0, 1, 0) : hf.normalAt(x, z, out); },
    isWater(x, z) { const w = water(x, z); return w > hf.heightAt(x, z) && deck(x, z) < w; },
    get drawnTiles() { return terrain.drawn; },
    setWind(from, s) { speed = s; wind.set(-Math.sin(from), Math.cos(from), 0); applyWind(); if (first) for (const w of d.socks) w.snap(wind.x, wind.y, s); first = false; },
    setConsole(cover, press) { d.desk.cover.rotation.x = -1.95 * cover; d.desk.button.children[0]!.position.set(0, -.026 * press, 0); d.desk.lamp.emissiveIntensity = .7 + 3.5 * Math.max(press, cover * .4); },
    setReducedMotion(on) { calm = on ? .25 : 1; applyWind(); },
    setBlast(p, strength) {
      const b = sh.u.wBlast!.value as THREE.Vector4; if (!p || strength <= 0) { b.w = 0; return; } const y = hf.heightAt(p.x, p.z), h = Math.max(0, p.y - y), k = strength * Math.exp(-h / 14); b.set(p.x, y, p.z, k); if (k < .15) return;
      let s = scorch.findIndex(q => q.w > 0 && Math.hypot(q.x - p.x, q.y - p.z) < 5); if (s < 0) { s = slot++ % 4; scorch[s]!.set(p.x, p.z, 2, 0); } const q = scorch[s]!; q.z = Math.min(5.5, Math.max(q.z, 1.6 + 3.2 * strength)); q.w = Math.min(.9, q.w + k * .012);
    },
    setBase: look => dead ? Promise.resolve(false) : base.set(look).then(moved => { if (moved) touch(); return moved; }),
    clearMarks() { for (const q of scorch) q.w = 0; },
    update(ctx: FrameCtx, player: THREE.Vector3) {
      if (dead) return; clock += ctx.dt * (calm < 1 ? .5 : 1); sh.u.wT!.value = clock; ctx.camera.updateMatrixWorld(); (sh.u.wCam!.value as THREE.Vector3).copy(ctx.camera.position); (sh.u.wPlayer!.value as THREE.Vector3).copy(player);
      if (env.sunDirection.distanceToSquared(sun) > 1e-4) { sun.copy(env.sunDirection); void sh.sun(sun); }
      base.update(clock, ctx.dt, player); terrain.update(ctx); d.scatter.update(ctx.camera, ctx.quality); d.cover.update(ctx.camera, ctx.quality); for (const w of d.socks) w.update(clock, ctx.dt, wind.x, wind.y, wind.z / calm);
    },
    dispose() { if (dead) return; dead = true; group.removeFromParent(); base.dispose(); d.scatter.dispose(); d.cover.dispose(); terrain.dispose(); contact?.dispose(); bag.dispose(); sh.dispose(); hf.dispose(); },
  };
}
