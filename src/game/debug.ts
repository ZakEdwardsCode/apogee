/** Test hooks: window.__apogee. Development builds and ?debug only. */
import { emit, get, makeLaunch, set, type Phase } from '@/core/store';
import type { SiteId } from '@/core/types';
import { enterCareer, useCareer, type Career } from '@/career/state';
import type { Game } from './Game';
import { useShell, wait } from './shell';

export function install(game: Game): void {
  const q = new URLSearchParams(location.search), log: string[] = []; if (q.has('manual')) game.manual = true;
  const quiet = async (): Promise<void> => { await wait(0); await game.settled(); await wait(0); await game.settled(); };
  const api = {
    game, get, set, emit, log, shell: () => useShell.getState(), ready: () => useShell.getState().booted && useShell.getState().cover === 'clear', settled: quiet,
    /** n frames of dt seconds without drawing them */
    step(seconds: number, dt = 1 / 30, draw = false): void { const r = game.engine.render; if (!draw) game.engine.render = () => {}; try { for (let t = 0; t < seconds - 1e-9; t += dt) game.frame(dt); } finally { game.engine.render = r; } },
    /** a still from anywhere, without moving time */
    from(p: [number, number, number], t: [number, number, number], fov = 40): void { const c = game.engine.camera; c.position.set(...p); c.up.set(0, 1, 0); c.lookAt(...t); c.fov = fov; game.engine.nearOverride = 0.05; for (let i = 0; i < 2; i++) game.engine.render({ dt: 1 / 60, time: performance.now() / 1000, camera: c, quality: game.engine.quality }); game.engine.nearOverride = null; },
    /** a career as far along as you like */
    career(o: Partial<Career> = {}): void { useCareer.setState({ company: 'Long Reach', ...o }); enterCareer(); useCareer.setState(o); },
    draw(dt = 1 / 60): void { game.frame(dt); },
    async go(p: Phase): Promise<void> { emit('go', { phase: p }); await quiet(); },
    async field(site: SiteId = 'coast', hour?: number): Promise<void> { const l = makeLaunch(site); if (hour !== undefined) l.timeOfDay = hour; set({ launch: l }); await api.go('field'); },
    /** do the walking in one go, up to a field step */
    async toStep(step: string): Promise<void> { for (let i = 0; i < 8 && get().fieldStep !== step; i++) { game.skipStep(); await quiet(); api.step(0.1); } },
    async walkTo(x: number, z: number, limit = 90): Promise<number> { const p = game.site!.player; p.goal = p.pos.clone().set(x, 0, z); let t = 0; while (p.goal && t < limit) { api.step(0.25); t += 0.25; await quiet(); } return Math.hypot(p.pos.x - x, p.pos.z - z); },
    use(): void { emit('interact'); api.step(0.1); },
    async armed(site: SiteId = 'coast', hour?: number): Promise<void> { await api.field(site, hour); await api.toStep('ready'); game.skipStep(); await quiet(); },
    async flight(site: SiteId = 'coast', seconds = 0, hour?: number): Promise<void> { await api.armed(site, hour); emit('startCountdown'); api.step(10.2, 1 / 20); await quiet(); if (seconds) api.step(seconds); },
    stats: () => { const i = game.engine.renderer.info; return { calls: i.render.calls, tris: i.render.triangles, geos: i.memory.geometries, tex: i.memory.textures, programs: i.programs?.length }; },
  };
  (window as unknown as { __apogee: typeof api }).__apogee = api;
}
