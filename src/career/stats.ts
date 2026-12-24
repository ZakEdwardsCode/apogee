/** Lifetime numbers, for the career and the sandbox together. Kept in this browser. */
import { create } from 'zustand';
import { MATERIALS, PROPELLANTS } from '@/core/defaults';
import type { FlightOutcome, FlightRecord, MaterialId, PropellantId, SiteId } from '@/core/types';
import { fuelUse, partCosts } from './parts';

export interface Stats {
  seconds: number; launches: number; outcomes: Partial<Record<FlightOutcome, number>>; climbed: number; walked: number; aloft: number; highest: number; fastest: number; mach: number; longest: number; peakG: number; hardest: number;
  fuel: Partial<Record<PropellantId, number>>; materials: Partial<Record<MaterialId, number>>; parts: number; sites: Partial<Record<SiteId, { n: number; best: number }>>; eggs: { saved: number; broken: number }; hands: number; lowest: number; days: string[]; seeded: boolean;
}
const zero = (): Stats => ({ seconds: 0, launches: 0, outcomes: {}, climbed: 0, walked: 0, aloft: 0, highest: 0, fastest: 0, mach: 0, longest: 0, peakG: 0, hardest: 0, fuel: {}, materials: {}, parts: 0, sites: {}, eggs: { saved: 0, broken: 0 }, hands: 0, lowest: 0, days: [], seeded: false });
const KEY = 'apogee.stats.v1';
const load = (): Stats => { try { return { ...zero(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Stats> }; } catch { return zero(); } };
export const useStats = create<Stats>()(load);
let t = 0; useStats.subscribe((s) => { if (t) return; t = setTimeout(() => { t = 0; void s; try { localStorage.setItem(KEY, JSON.stringify(useStats.getState())); } catch { /* private mode */ } }, 400) as unknown as number; });

const bump = <K extends string>(r: Partial<Record<K, number>>, k: K, v: number): Partial<Record<K, number>> => ({ ...r, [k]: (r[k] ?? 0) + v });
export type Counted = Pick<FlightRecord, 'design' | 'launch' | 'summary'>;
const seen = new Set<string>();
export function countFlight(f: Counted, hands: number | null = null, day = new Date()): void {
  const s = useStats.getState(), m = f.summary, site = f.launch.site, up = Number.isFinite(m.apogee) ? Math.max(0, m.apogee) : 0, home = m.outcome === 'landed' || m.outcome === 'hardLanding';
  let fuel = s.fuel, materials = s.materials, parts = s.parts; if (m.outcome !== 'padFailure') for (const u of fuelUse(f.design)) fuel = bump(fuel, u.propellant, u.kg);
  // a part counts once, when it is new or has been changed
  for (const p of partCosts(f.design)) { const k = f.design.id + p.key + p.hash; if (seen.has(k) && home) continue; if (!seen.has(k)) { parts++; if (p.material) materials = bump(materials, p.material, p.kg); } seen.add(k); if (!home) seen.delete(k); }
  const at = s.sites[site] ?? { n: 0, best: 0 }, d = day.toDateString(), egg = f.design.payload.type === 'egg' && m.outcome !== 'padFailure';
  useStats.setState({
    launches: s.launches + 1, outcomes: bump(s.outcomes, m.outcome, 1), climbed: s.climbed + up, walked: s.walked + (home ? m.drift : 0), aloft: s.aloft + m.flightTime, highest: Math.max(s.highest, up), fastest: Math.max(s.fastest, m.maxSpeed), mach: Math.max(s.mach, m.maxMach), longest: Math.max(s.longest, m.flightTime), peakG: Math.max(s.peakG, m.maxGLoad), hardest: Math.max(s.hardest, m.landingSpeed),
    fuel, materials, parts, sites: { ...s.sites, [site]: { n: at.n + 1, best: Math.max(at.best, up) } }, eggs: egg ? { saved: s.eggs.saved + (home && m.payloadSurvived ? 1 : 0), broken: s.eggs.broken + (home && m.payloadSurvived ? 0 : 1) } : s.eggs, hands: s.hands + (hands !== null && home ? 1 : 0), lowest: hands !== null && m.outcome === 'landed' ? (s.lowest ? Math.min(s.lowest, hands) : hands) : s.lowest, days: s.days.includes(d) ? s.days : [...s.days, d],
  });
}
/** the first time this runs, flights already in the logbook are counted too */
export function seedStats(past: (Counted & { createdAt: number })[]): void { if (useStats.getState().seeded) return; useStats.setState({ seeded: true }); if (useStats.getState().launches === 0) for (const f of past) try { countFlight(f, null, new Date(f.createdAt)); } catch { /* an old record */ } }
/** time only counts while the game is actually being looked at */
export function startClock(): () => void { const i = setInterval(() => { if (!document.hidden) useStats.setState({ seconds: useStats.getState().seconds + 5 }); }, 5000); return () => clearInterval(i); }

export const matName = (m: MaterialId): string => MATERIALS[m].name;
export const fuelName = (p: PropellantId): string => PROPELLANTS[p].name;
export const sum = (r: Partial<Record<string, number>>): number => Object.values(r).reduce<number>((a, b) => a + (b ?? 0), 0);
export const safe = (s: Stats): number => s.outcomes.landed ?? 0;
export function playTime(s: number): string { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h} h ${m} min` : `${m} min`; }
const TALL: [number, string][] = [[96, 'Big Ben'], [330, 'the Eiffel Tower'], [830, 'the Burj Khalifa'], [1345, 'Ben Nevis'], [8849, 'Everest'], [11_000, 'a jumbo jet’s cruising height'], [100_000, 'the edge of space'], [408_000, 'the Space Station']];
/** "3.2 times Everest" */
export function tall(m: number): string { if (m < 40) return 'About as high as a big tree'; const [h, n] = [...TALL].reverse().find(([v]) => m >= v) ?? TALL[0]!, k = m / h; return k < 1 ? `${Math.round(k * 100)}% of ${n}` : k < 1.1 ? `Exactly one of ${n}` : `${k < 10 ? k.toFixed(1) : Math.round(k).toLocaleString('en-GB')} times ${n}`; }
