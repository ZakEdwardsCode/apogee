/** The heavy modules, each in its own chunk and fetched when a phase first needs it. */
import type { Engine } from '@/render';
import type { Vfx } from '@/vfx';
import type { Workshop } from '@/workshop';

export async function makeVfx(engine: Engine): Promise<Vfx> { const { Vfx } = await import('@/vfx'); const v = new Vfx(); v.attachEnvironment(engine.environment); v.tetheredNose = true; await v.ready.catch(() => { /* smoke falls back to soft discs */ }); return v; }
export async function makeWorkshop(_: Engine, onProgress: (k: number) => void): Promise<Workshop> { const { Workshop } = await import('@/workshop'), w = new Workshop(onProgress); await w.ready.catch((e: unknown) => console.error('The room did not load, the bench still works', e)); return w; }
export const loadSite = () => import('./stage/SiteStage');
export const loadWorldModule = () => import('@/world');
export const loadCharacter = () => import('./character/Character');
