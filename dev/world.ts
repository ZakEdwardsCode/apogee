// ?site=coast&q=high&w=960&h=540[&live=1]   window.__shot({pos:[x,y,z], look:[x,y,z], fov, rel:true, t})
import * as THREE from 'three';
import { Engine } from '../src/render';
import { SITES } from '../src/core/sites';
import type { SiteId } from '../src/core/types';
import type { Quality } from '../src/core/contracts';
import { loadWorld, type World } from '../src/world';
const q = new URLSearchParams(location.search), site = (q.get('site') ?? 'coast') as SiteId, W = +(q.get('w') ?? innerWidth), H = +(q.get('h') ?? innerHeight), quality = (q.get('q') ?? 'high') as Quality;
const canvas = document.createElement('canvas'); document.body.append(canvas); const g = globalThis as any;
void (async () => {
  try {
    const hour = +(q.get('hour') ?? SITES[site].sun.defaultHour), wind = +(q.get('wind') ?? SITES[site].defaultWind);
    const engine = new Engine(canvas, { quality } as never); engine.resize(W, H); engine.setQuality(quality); engine.setMode('outdoor');
    await engine.environment.setSite(site, hour, { windSpeed: wind, windFrom: 2.2, gust: .3, temperature: 0 });
    const t0 = performance.now(), world: World = await loadWorld(site, engine.environment, k => { document.getElementById('t')!.textContent = (k * 100 | 0) + '%'; }); g.__loadMs = performance.now() - t0;
    engine.scene.add(world.group); world.setWind(2.2, wind); g.world = world; g.engine = engine; g.THREE = THREE; document.getElementById('t')!.textContent = '';
    const cam = engine.camera, foc = new THREE.Vector3(); let time = 3;
    g.__shot = (o: { pos: number[]; look: number[]; fov?: number; rel?: boolean; frames?: number; player?: number[]; shadow?: number }) => {
      const y = (p: number[]) => (o.rel === false ? 0 : world.heightAt(p[0]!, p[2]!)); cam.position.set(o.pos[0]!, o.pos[1]! + y(o.pos), o.pos[2]!); cam.fov = o.fov ?? 55; cam.lookAt(o.look[0]!, o.look[1]! + (o.rel === false ? 0 : y(o.look)), o.look[2]!); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      if (o.player) foc.fromArray(o.player); else { cam.getWorldDirection(foc).multiplyScalar(9).add(cam.position); foc.y = world.heightAt(foc.x, foc.z); }
      engine.environment.setShadowFocus(foc, o.shadow ?? 12);
      for (let i = 0; i < (o.frames ?? 2); i++) { const ctx = { dt: .016, time: time += .016, camera: cam, quality }; world.update(ctx, foc); engine.render(ctx); }
      const inf = engine.renderer.info.render; return { calls: inf.calls, tris: inf.triangles, tiles: world.drawnTiles };
    };
    if (q.get('live')) { const keys = new Set<string>(); let yaw = 0, pit = -.05; window.addEventListener('keydown', e => keys.add(e.code)); window.addEventListener('keyup', e => keys.delete(e.code)); canvas.onclick = () => canvas.requestPointerLock(); window.addEventListener('mousemove', e => { if (document.pointerLockElement) { yaw -= e.movementX * .002; pit -= e.movementY * .002; } }); const p = new THREE.Vector3(...world.spawn.position); let last = performance.now(); const loop = () => { const n = performance.now(), dt = Math.min(.1, (n - last) / 1000); last = n; const f = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), s = (keys.has('ShiftLeft') ? 60 : 6) * dt; if (keys.has('KeyW')) p.addScaledVector(f, s); if (keys.has('KeyS')) p.addScaledVector(f, -s); if (keys.has('KeyD')) p.add(new THREE.Vector3(-f.z, 0, f.x).multiplyScalar(s)); if (keys.has('KeyA')) p.add(new THREE.Vector3(f.z, 0, -f.x).multiplyScalar(s)); cam.position.set(p.x, world.heightAt(p.x, p.z) + 1.7, p.z); cam.rotation.set(pit, yaw, 0, 'YXZ'); cam.updateMatrixWorld(); engine.environment.setShadowFocus(p, 14); const ctx = { dt, time: time += dt, camera: cam, quality }; world.update(ctx, p); engine.render(ctx); requestAnimationFrame(loop); }; loop(); }
    g.__ready = true;
  } catch (e) { g.__error = String((e as Error).stack ?? e); document.getElementById('t')!.textContent = g.__error; }
})();
