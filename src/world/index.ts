import * as THREE from 'three';
import type { Collider, FrameCtx, IEnvironment, IWorld } from '@/core/contracts';
import type { SiteId, Vec3 } from '@/core/types';
import { HeightField } from './heightfield';
import { Shared } from './shared';
import { Terrain } from './terrain';
import { SITE_WORLD } from './looks';

export interface Spot { position: Vec3; heading: number }
export interface World extends IWorld {
  readonly props: { rocketStand: Spot; railRack: Spot; console: Spot };
  readonly seaLevel: number | null;
  /** from = compass bearing the wind blows FROM, radians clockwise from north (Weather.windFrom); speed in m/s */
  setWind(from: number, speed: number): void;
  readonly drawnTiles: number;
}
type SeaEnv = IEnvironment & { setHeightmap?: (s: (x: number, z: number) => number, b: { minX: number; maxX: number; minZ: number; maxZ: number }, r?: number) => void; setSeaLevel?: (y: number) => void };

export async function loadWorld(site: SiteId, env: IEnvironment, onProgress: (k: number, what?: string) => void = () => {}): Promise<World> {
  const def = SITE_WORLD[site], hf = new HeightField(site); hf.pads = def.pads; onProgress(.02);
  await hf.load(); onProgress(.3);
  const sh = new Shared(hf, site, env), group = new THREE.Group(); group.name = 'world:' + site;
  const terrain = await Terrain.create(sh, def.look, env); group.add(terrain.mesh); onProgress(.6);
  const sea = env as SeaEnv; if (def.seaLevel !== null) { sea.setSeaLevel?.(def.seaLevel); sea.setHeightmap?.((x, z) => hf.base(x, z), { minX: -2000, maxX: 2000, minZ: -2000, maxZ: 2000 }, 1024); }
  const colliders: Collider[] = [];
  await sh.sun(env.sunDirection); onProgress(1);
  let blast = 0; const sun = new THREE.Vector3();
  return {
    site, group, colliders, seaLevel: def.seaLevel, spawn: { position: [0, hf.heightAt(0, 40), 40], heading: 0 }, launchSpots: [], props: {} as never,
    heightAt: (x, z) => hf.heightAt(x, z), normalAt: (x, z, o) => hf.normalAt(x, z, o), isWater: () => false,
    get drawnTiles() { return terrain.drawn; },
    setWind(from, speed) { sh.u.wWind!.value.set(-Math.sin(from), Math.cos(from), speed); },
    setBlast() { blast = 0; void blast; },
    update(ctx: FrameCtx, player: THREE.Vector3) { sh.u.wT!.value = ctx.time; sh.u.wCam!.value.copy(ctx.camera.position); sh.u.wPlayer!.value.copy(player); if (env.sunDirection.distanceToSquared(sun) > 1e-4) { sun.copy(env.sunDirection); void sh.sun(sun); } terrain.update(ctx); },
    dispose() { terrain.dispose(); sh.dispose(); hf.dispose(); group.removeFromParent(); },
  };
}
export type { SeaEnv };
