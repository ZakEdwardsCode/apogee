/** The heavy modules, each in its own chunk and fetched when a phase first needs it. */
import type { IWorkshop } from '@/core/contracts';
import type { Engine } from '@/render';
import type { Vfx } from '@/vfx';

const shopM = import.meta.glob('/src/workshop/index.ts'), stub = import.meta.glob('/dev/game-stubs.ts');
const pick = async (m: Record<string, () => Promise<unknown>>): Promise<Record<string, unknown>> => (await (Object.values(m)[0] ?? Object.values(stub)[0])!()) as Record<string, unknown>;
export async function makeVfx(engine: Engine): Promise<Vfx> { const { Vfx } = await import('@/vfx'); const v = new Vfx(); v.attachEnvironment(engine.environment); v.tetheredNose = true; await v.ready.catch(() => { /* smoke falls back to soft discs */ }); return v; }
export async function makeWorkshop(engine: Engine, onProgress: (k: number) => void): Promise<IWorkshop> { const M = (await pick(shopM)).Workshop as (new (e: Engine) => IWorkshop) & { load?(e: Engine, p: (k: number) => void): Promise<IWorkshop> }; const w = M.load ? await M.load(engine, onProgress) : new M(engine); onProgress(1); return w; }
export const loadSite = () => import('./stage/SiteStage');
export const loadWorldModule = () => import('@/world');
export const loadCharacter = () => import('./character/Character');
