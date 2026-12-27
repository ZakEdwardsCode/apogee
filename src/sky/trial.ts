/** The console tests new work by itself, in a copy of the game kept apart in /lab/. Left alone on the title screen, the game everyone plays opens that copy, which starts once for each change listed in /lab/plan.json, walks round the map, times every picture, sends photographs back, and notes any crash. Whoever is playing never gets a change that has not been through this. Saved games are never touched. */
export interface Try { name: string; with: string; spots: number }
export interface Plan { id: string; spots: [string, number, number, number, number][]; tries: Try[] }
export interface State { id: string; /** which one is next, or under way */ i: number; /** goes at it so far */ n: number }
const KEY = 'apogee.trial', q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
/** changes switched on for this visit only */
export const WITH = new Set((q.get('with') ?? '').split(',').filter(Boolean)), TRIAL = q.get('trial');
/** the quicker way for leaves and trees, still being proven */
export const FLAT = WITH.has('trees') ? '' : 'flat ';
/** from the eye back to the world: the full sum, or the short one, which gives the same answer because a camera only ever turns and moves */
export const BACK = WITH.has('quick') ? 'vec4((mvPosition.xyz - viewMatrix[3].xyz) * mat3(viewMatrix), 1.0)' : 'inverse(viewMatrix) * mvPosition';
export const readState = (): State | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') as State | null; } catch { return null; } };
const write = (s: State): void => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } };
/** pure: what to do next. A change that was cut short is tried twice, then passed over. */
export function next(p: Plan, s: State | null, over: boolean): State | null { let t = s?.id === p.id ? { ...s } : { id: p.id, i: 0, n: 0 }; if (over || t.n >= 2) t = { id: p.id, i: t.i + 1, n: 0 }; return t.i >= p.tries.length ? null : { ...t, n: t.n + 1 }; }
export const getPlan = async (): Promise<Plan | null> => { try { const r = await fetch('/lab/plan.json', { cache: 'no-store', signal: AbortSignal.timeout(20_000) }); return r.ok ? await r.json() as Plan : null; } catch { return null; } };
const page = (more: Record<string, string>, where = '/lab/'): string => { const u = new URLSearchParams(location.search); for (const k of ['trial', 'with', 'failed']) u.delete(k); for (const k in more) u.set(k, more[k]!); return `${where}?${u}`; };
/** back to the game as everyone has it */
export const leave = (): void => location.replace(page({}, '/'));
/** somebody wants to play: not a crash, so it does not count */
export const pause = (): void => { const s = readState(); if (s) write({ ...s, n: 0 }); leave(); };
/** opens the next one; false when all are done */
export async function advance(over: boolean): Promise<boolean> { const p = await getPlan(); if (!p) return false; const s = readState(), t = next(p, s, over); if (!t) { write({ id: p.id, i: p.tries.length, n: 0 }); return false; } write(t); const a = p.tries[t.i]!; location.replace(page({ trial: a.name, with: a.with })); return true; }
/** pure: middle, slow one in twenty, slowest, and how many missed a sixtieth of a second */
export function sum(ms: number[]): { fps: number; mid: number; p95: number; worst: number; late: number; n: number } { const s = [...ms].sort((a, b) => a - b), at = (f: number): number => +(s[Math.min(s.length - 1, Math.floor(s.length * f))] ?? 0).toFixed(1); return { fps: s.length ? +(1000 * s.length / s.reduce((a, b) => a + b, 0)).toFixed(1) : 0, mid: at(.5), p95: at(.95), worst: at(1), late: s.filter(v => v > 20).length, n: s.length }; }
export async function photo(canvas: HTMLCanvasElement, spot: string): Promise<string> { const b = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/webp', .93)); if (!b) return 'no picture'; const r = await fetch(`/api/picture?try=${encodeURIComponent(TRIAL ?? '')}&spot=${encodeURIComponent(spot)}`, { method: 'POST', body: b, signal: AbortSignal.timeout(30_000) }); return r.ok ? await r.text() : `picture ${r.status}`; }
