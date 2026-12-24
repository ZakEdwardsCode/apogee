/** One game on several devices, by a save code. No names, no e-mail: whoever has the code has the game. */
import { create } from 'zustand';
import { emit, get, set, useGame } from '@/core/store';
import { fresh, leaveCareer, useCareer, type Career } from '@/career/state';
import { useStats, type Stats } from '@/career/stats';
import { db } from './index';
import type { Shelf } from './db';

export interface Note { company: string; day: number; cash: number; launches: number }
interface Game { v: 1; career: Partial<Career>; stats: Partial<Stats>; imperial: boolean; shelf: Shelf }
interface Kept { code: string | null; rev: number; /** what the game looked like when it was last sent or fetched */ mark: string }
interface Cloud extends Kept { status: 'off' | 'saved' | 'saving' | 'waiting' | 'lost'; clash: { note: Note; rev: number } | null }
const KEY = 'apogee.cloud', URL_ = '/api/save', LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const load = (): Cloud => { let k: Partial<Kept> = {}; try { k = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Kept>; } catch { /* start clean */ } return { code: k.code ?? null, rev: k.rev ?? 0, mark: k.mark ?? '', status: k.code ? 'saved' : 'off', clash: null }; };
export const useCloud = create<Cloud>()(load);
const c = useCloud.getState, put = (p: Partial<Cloud>): void => { useCloud.setState(p); const { code, rev, mark } = c(); try { if (code) localStorage.setItem(KEY, JSON.stringify({ code, rev, mark })); else localStorage.removeItem(KEY); } catch { /* private mode */ } };

export const tidyCode = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
export const showCode = (s: string): string => s.length > 4 ? `${s.slice(0, 4)}-${s.slice(4)}` : s;
export const goodCode = (s: string): boolean => s.length === 8 && [...s].every((x) => LETTERS.includes(x));
export class CloudError extends Error {}

/* ---------- packing ---------- */
const b64 = (b: Uint8Array): string => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
async function through(b: Uint8Array, s: GenericTransformStream): Promise<Uint8Array> { return new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(s as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer()); }
export async function pack(o: unknown): Promise<string> { const raw = new TextEncoder().encode(JSON.stringify(o)); return typeof CompressionStream === 'undefined' ? 'r' + b64(raw) : 'z' + b64(await through(raw, new CompressionStream('gzip'))); }
export async function unpack<T>(s: string): Promise<T> { const raw = Uint8Array.from(atob(s.slice(1)), (x) => x.charCodeAt(0)); return JSON.parse(new TextDecoder().decode(s[0] === 'z' ? await through(raw, new DecompressionStream('gzip')) : raw)) as T; }
const hash = (s: string): string => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const x = s.charCodeAt(i); a = Math.imul(a, 33) ^ x; b = Math.imul(b, 31) ^ x; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };

const company = (): Partial<Career> => { const { on: _o, airborne: _a, ...s } = useCareer.getState(); return s; };
const note = (): Note => { const s = useCareer.getState(); return { company: s.company, day: s.day, cash: Math.round(s.cash), launches: useStats.getState().launches }; };
/** changes when there is something worth sending; playing time alone is not */
async function fingerprint(): Promise<string> { const s = await db.shelf(0); return hash(JSON.stringify([company(), useStats.getState().launches, s.designs.map((d) => [d.id, d.updatedAt]), s.flights.map((f) => [f.meta.id, f.meta.notes]), s.progress])); }
async function gather(): Promise<string> { const g: Game = { v: 1, career: company(), stats: useStats.getState(), imperial: get().settings.imperial, shelf: await db.shelf(1_500_000) }; return pack(g); }

/** the other device's game, here */
async function adopt(data: string, rev: number): Promise<void> {
  const g = await unpack<Game>(data); if (g.v !== 1) throw new CloudError('That game was saved by a newer version. Reload the page and try again.');
  leaveCareer(); await db.fill(g.shelf); useStats.setState({ ...g.stats, seeded: true }); useCareer.setState({ ...fresh(), ...g.career, on: false, airborne: false }, true); set((s) => ({ settings: { ...s.settings, imperial: g.imperial } }));
  if (g.career.sandbox) set({ design: g.career.sandbox, selected: null }); if (get().phase !== 'title') emit('go', { phase: 'title' });
  put({ rev, status: 'saved', clash: null, mark: await fingerprint() });
}

interface Answer { status: number; rev?: number; code?: string; data?: string; note?: Note; error?: string }
async function ask(body: object, ms = 25_000): Promise<Answer> {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), ms);
  try { const r = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: stop.signal }); const j = await r.json() as Omit<Answer, 'status'>; if (r.status >= 500) throw new Error('server'); return { ...j, status: r.status }; } finally { clearTimeout(t); }
}
const OFFLINE = 'That did not get through. Check the connection and try again.';

/* ---------- what the panel does ---------- */
export async function startCode(): Promise<void> { let r: Answer; const mark = await fingerprint(); try { r = await ask({ op: 'new', data: await gather(), note: note() }); } catch { throw new CloudError(OFFLINE); } if (!r.code) throw new CloudError('That did not work just now. Try again in a minute.'); put({ code: r.code, rev: r.rev ?? 1, mark, status: 'saved', clash: null }); }
export const hasGame = (): boolean => !!useCareer.getState().company || useStats.getState().launches > 0;
export async function lookUp(code: string): Promise<{ note: Note; use: () => Promise<void> }> {
  let r: Answer; try { r = await ask({ op: 'get', code }); } catch { throw new CloudError(OFFLINE); } if (!r.data || !r.note) throw new CloudError('No game has that code. Check the letters and try again.');
  const { data, rev = 1, note: n } = r; return { note: n, use: async () => { await adopt(data, rev); put({ code }); } };
}
export function forgetCode(): void { put({ code: null, rev: 0, mark: '', status: 'off', clash: null }); }
export async function keepMine(): Promise<void> { const x = c().clash; if (!x) return; put({ clash: null, rev: x.rev }); await send(true); }
export async function takeTheirs(): Promise<void> { const { code } = c(); try { const r = await ask({ op: 'get', code }); if (r.data) await adopt(r.data, r.rev ?? 1); } catch { throw new CloudError(OFFLINE); } }

/* ---------- on its own ---------- */
let going: Promise<void> | null = null, last = 0, late: ReturnType<typeof setTimeout> | null = null;
/** sends the game if it has changed */
export function send(force = false): Promise<void> {
  if (going) return going.then(() => send(force)); if (!c().code || c().clash) return Promise.resolve();
  going = (async () => {
    try {
      const mark = await fingerprint(); if (mark === c().mark && !force) { if (c().status === 'waiting') put({ status: 'saved' }); return; } put({ status: 'saving' }); last = Date.now();
      const r = await ask({ op: 'put', code: c().code, rev: c().rev, force, data: await gather(), note: note() });
      if (r.status === 409 && r.note) put({ status: 'waiting', clash: { note: r.note, rev: r.rev ?? 1 } }); else if (r.status === 404) put({ status: 'lost' }); else if (r.status === 200) put({ rev: r.rev ?? c().rev + 1, mark, status: 'saved' }); else put({ status: 'waiting' });
    } catch { put({ status: 'waiting' }); }
  })().finally(() => { going = null; });
  return going;
}
/** has the other device been busy? */
export async function check(ms?: number): Promise<void> {
  const { code, rev, clash } = c(); if (!code || clash || going) return;
  try {
    const r = await ask({ op: 'get', code, rev }, ms); if (r.status === 404) { put({ status: 'lost' }); return; } if (!r.data || !r.note) { void send(); return; }
    if (await fingerprint() === c().mark) await adopt(r.data, r.rev ?? rev + 1); else put({ clash: { note: r.note, rev: r.rev ?? rev + 1 } });
  } catch { put({ status: 'waiting' }); }
}
const quiet = (): boolean => ['title', 'site', 'logbook'].includes(get().phase);
/** Looks for a newer game before the title comes up, then keeps this one sent. Call once, before the game boots. */
export async function startCloud(): Promise<void> {
  const soon = (): void => { if (!c().code) return; if (late) clearTimeout(late); late = setTimeout(() => { late = null; void send(); }, Math.max(1500, 45_000 - (Date.now() - last))); };
  useGame.subscribe((s) => s.phase, (p) => { if (p === 'title' || p === 'site' || p === 'results') soon(); }); useCareer.subscribe((s, p) => { if (s.cash !== p.cash || s.jobs !== p.jobs) soon(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) void send(); else if (quiet()) void check(); }); addEventListener('online', () => void send());
  await db.ready().catch(() => { /* memory only */ }); await check(5000);
}
