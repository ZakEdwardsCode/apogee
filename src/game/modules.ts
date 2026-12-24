/** The heavy modules, each in its own chunk and fetched when a phase first needs it. */
import type { Engine } from '@/render';
import type { Vfx } from '@/vfx';
import type { Workshop } from '@/workshop';

/** a file that never arrives must not hold the door shut */
const soon = <T>(p: Promise<T>, ms: number): Promise<T> => Promise.race([p, new Promise<T>((_, no) => { setTimeout(() => no(new Error('Took too long')), ms); })]);
export async function makeVfx(engine: Engine): Promise<Vfx> { const { Vfx } = await import('@/vfx'); const v = new Vfx(); v.attachEnvironment(engine.environment); v.tetheredNose = true; await soon(v.ready, 25_000).catch(() => { /* smoke falls back to soft discs */ }); return v; }
export async function makeWorkshop(_: Engine, onProgress: (k: number) => void): Promise<Workshop> { const { Workshop } = await import('@/workshop'), w = new Workshop(onProgress); await soon(w.ready, 60_000).catch((e: unknown) => console.error('The room did not load, the bench still works', e)); return w; }
export const loadSite = () => import('./stage/SiteStage');
export const loadWorldModule = () => import('@/world');
export const loadCharacter = () => import('./character/Character');
