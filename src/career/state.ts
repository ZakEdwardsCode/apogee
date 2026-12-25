/** The company: money, parts, jobs and what happens after each flight. */
import { create } from 'zustand';
import { emit, get, makeLaunch, set, setEditGuard, useGame } from '@/core/store';
import { SITES } from '@/core/sites';
import type { FlightRecord, RocketDesign, SiteId } from '@/core/types';
import { evaluate } from '@/ui/missions/missions';
import { big, CHAPTERS, dailyId, jobById, JOBS, offers, today, type Job } from './jobs';
import { missing, ownKit, quote, shedSpecial, upgradeById, type Bill, type Kit, type Upgrade } from './parts';
import { countFlight, useStats } from './stats';
import { EVENTS, EXTRAS, LETTERS, QUIPS, TROPHIES } from './story';

export interface Slip { flightId: string; jobId: string | null; stars: number; before: number; lines: { text: string; cash: number }[]; total: number; damage: string | null; quip: string; streak: number; chapterUp: number | null; rex: number | null; trophies: string[]; event: string | null; hands: number | null }
export interface Career {
  on: boolean; company: string; cash: number; earned: number; spent: number; day: number; launches: number; lost: number;
  jobs: Record<string, { stars: number; tries: number }>; owned: string[]; extras: string[]; kit: Kit; job: string | null; oddN: number; oddDone: number;
  best: Partial<Record<SiteId, number>>; rex: number[]; streak: number; bestStreak: number; read: string[]; trophies: string[]; design: RocketDesign | null; sandbox: RocketDesign | null; slip: Slip | null; /** paid for and in the air */ airborne: boolean;
}
const KEY = 'apogee.career.v1';
export const fresh = (): Career => ({ on: false, company: '', cash: 100, earned: 0, spent: 0, day: 1, launches: 0, lost: 0, jobs: {}, owned: [], extras: [], kit: {}, job: null, oddN: 0, oddDone: 0, best: {}, rex: [], streak: 0, bestStreak: 0, read: [], trophies: [], design: null, sandbox: null, slip: null, airborne: false });
function load(): Career { try { const c = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Career> | null; return { ...fresh(), ...c, on: false, airborne: false }; } catch { return fresh(); } }
export const useCareer = create<Career>()(load);
const c = useCareer.getState, put = useCareer.setState;
useCareer.subscribe((s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } });

/* ---------- where you are ---------- */
export const starsIn = (s: Career, no: number): number => JOBS.filter((j) => j.no === no && !j.big).reduce((a, j) => a + (s.jobs[j.id]?.stars ?? 0), 0);
export const starsAll = (s: Career): number => JOBS.reduce((a, j) => a + (s.jobs[j.id]?.stars ?? 0), 0);
export const chapterOf = (s: Career): number => { let n = 1; while (n < CHAPTERS.length && (s.jobs[big(n).id]?.stars ?? 0) > 0) n++; return n; };
export const bigOpen = (s: Career, no: number): boolean => starsIn(s, no) >= CHAPTERS[no - 1]!.gate;
export const jobOpen = (s: Career, j: Job): boolean => j.kind === 'daily' || (j.no <= chapterOf(s) && (!j.big || bigOpen(s, j.no)));
export const oddJobs = (s: Career, no: number): string[] => offers(no, no === 1 ? Math.min(s.best.coast ?? 0, 1200) : s.best[CHAPTERS[no - 1]!.site] ?? 0, s.oddN);
export const letters = (s: Career): typeof LETTERS => LETTERS.filter((l) => l.when(s, useStats.getState()));
export const unread = (s: Career): typeof LETTERS => letters(s).filter((l) => !s.read.includes(l.id));
export const bill = (s: Career = c(), d: RocketDesign = get().design): Bill => quote(d, s.kit);
/** a launch you can pay for; the last few pounds are always forgiven, so nobody is ever stuck */
export const affordable = (s: Career, total: number): boolean => s.cash >= total || total <= 3;

/** what stands at a launch site by now: null in the sandbox */
export function baseLook(site: SiteId, s: Career = c()): { company: string; chapter: number; level: number; extras: string[] } | null {
  if (!s.on || !s.company) return null; const no = CHAPTERS.find((x) => x.site === site)?.no ?? 1, stars = starsIn(s, no);
  return { company: s.company, chapter: chapterOf(s), level: (s.jobs[big(no).id]?.stars ?? 0) > 0 ? 3 : bigOpen(s, no) ? 2 : stars >= 3 ? 1 : 0, extras: s.extras };
}
/** a walk round the home base; the job on the go is picked up again afterwards */
let visiting = false; export const strolling = (): boolean => visiting;
/** where the company lives now: the place its current chapter is set in */
export const homeSite = (s: Career = c()): SiteId => CHAPTERS[(s.company ? chapterOf(s) : 1) - 1]!.site;
let kept: Pick<ReturnType<typeof get>, 'launch' | 'missionId'> | null = null;
/** on foot at any site (Xbox): the launch being planned is put back afterwards, in the career and the sandbox alike */
export function strollAt(site: SiteId): void { if (!visiting) kept = { launch: get().launch, missionId: get().missionId }; visiting = true; const s = get(); set({ missionId: null }); if (s.launch.site !== site) set({ launch: makeLaunch(site) }); }
export function visitBase(): void { visiting = true; set({ missionId: null }); weather('coast'); emit('go', { phase: 'field' }); }

/* ---------- in and out of the career ---------- */
export function enterCareer(company?: string): void {
  const s = c(); if (s.on) return; const design = s.design ?? shedSpecial();
  put({ on: true, sandbox: get().design, design, company: company ?? s.company, kit: s.design ? s.kit : ownKit(design) }); set({ design, selected: null }); takeJob(s.job, true);
}
export function leaveCareer(): void { const s = c(); if (!s.on) return; put({ on: false, design: get().design }); set({ missionId: null, selected: null, launch: makeLaunch('coast'), ...(s.sandbox && { design: s.sandbox }) }); }
export function resetCareer(): void { const s = c(); put({ ...fresh(), sandbox: s.on ? s.sandbox : null }); if (s.on && s.sandbox) set({ design: s.sandbox, missionId: null }); }

const frac = (x: number): number => { const v = Math.sin(x * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
/** the weather turns with the day */
export function forecast(site: SiteId, day: number, fixed?: number): { windSpeed: number; windFrom: number } { const S = SITES[site], i = Object.keys(SITES).indexOf(site); return { windSpeed: S.atmosphere ? fixed ?? Math.round(S.defaultWind * (0.5 + 0.9 * frac(day * 7 + i)) * 10) / 10 : 0, windFrom: Math.round(frac(day * 13 + i) * 72) * 5 * Math.PI / 180 }; }
function weather(site: SiteId, wind?: number): void { const f = forecast(site, c().day, wind), was = get().launch, l = was.site === site ? structuredClone(was) : makeLaunch(site); Object.assign(l.weather, f, { gust: 0.25, temperature: 0 }); set({ launch: l }); }
export function takeJob(id: string | null, quiet = false): void { const j = jobById(id); if (!quiet || j) put({ job: j?.id ?? null }); set({ missionId: j?.id ?? null }); weather(j?.site ?? CHAPTERS[0]!.site, j?.wind); }
/** a test flight: no pay, nobody watching */
export function testFlight(site: SiteId): void { put({ job: null }); set({ missionId: null }); weather(site); }
export function waitADay(): void { put({ day: c().day + 1 }); const j = jobById(c().job); weather(j?.site ?? get().launch.site, j?.wind); }

/* ---------- spending ---------- */
export function buy(u: Upgrade): boolean { const s = c(); if (s.owned.includes(u.id) || s.cash < u.price) return false; put({ owned: [...s.owned, u.id], cash: s.cash - u.price, spent: s.spent + u.price }); return true; }
export function build(id: string): boolean { const s = c(), e = EXTRAS.find((x) => x.id === id); if (!e || s.extras.includes(id) || s.cash < e.price) return false; put({ extras: [...s.extras, id], cash: s.cash - e.price, spent: s.spent + e.price }); trophies(); return true; }
/** Nan's rocket: always there, always free */
export function borrow(): void { const d = shedSpecial(); put({ kit: ownKit(d) }); set({ design: d, selected: null }); }
export const lacking = (d: RocketDesign = get().design): Upgrade[] => missing(d, c().owned);

/* ---------- each flight ---------- */
let hands: number | null = null, taken = false, flying = false;
export const inHand = (): boolean => taken;
export function pulled(height: number): void { if (taken && hands === null) hands = height; }
export function took(): void { taken = true; }

export function liftoff(): void { hands = null; taken = false; flying = true; const s = c(); if (!s.on) return; const b = bill(s), pay = Math.min(s.cash, b.total); put({ cash: s.cash - pay, spent: s.spent + pay, kit: b.kit, airborne: true, launches: s.launches + 1, slip: null }); }

const SHARE = [0, 0.6, 0.8, 1];
/** what the parts look like afterwards */
export function wear(kit: Kit, f: FlightRecord): { kit: Kit; damage: string | null } {
  const o = f.summary.outcome; if (o === 'landed' || o === 'padFailure') return { kit, damage: null };
  if (o === 'hardLanding') return { kit: Object.fromEntries(Object.entries(kit).map(([k, p]) => [k, /^(fins|body|nose)/.test(k) ? { ...p, cond: Math.max(0.2, p.cond - 0.35) } : p])), damage: 'Dents to the nose, body and fins. Repairs are added to the next bill.' };
  return { kit: {}, damage: o === 'escaped' ? 'It left for good, so the next one needs all new parts.' : 'It could not be repaired, so the next one needs all new parts.' };
}
/** Pure: the new company and the payslip for one flight. */
export function reckon(s: Career, f: FlightRecord, hand: number | null): { next: Career; slip: Slip } {
  const job = jobById(f.missionId), r = job ? evaluate(job, f) : null, stars = r?.stars ?? 0, was = job ? s.jobs[job.id]?.stars ?? 0 : 0, m = f.summary, safe = m.outcome === 'landed', air = !!SITES[f.launch.site].atmosphere, up = Number.isFinite(m.apogee) ? m.apogee : 0;
  const lines: Slip['lines'] = []; const add = (text: string, cash: number): void => { cash = Math.round(cash); if (cash) lines.push({ text, cash }); }; let due = 0;
  if (job && stars) {
    if (job.kind === 'odd') { due = job.pay * SHARE[stars]!; add('Odd job done', due); } else if (stars > was) { due = job.pay * (SHARE[stars]! - SHARE[was]!); add(was ? `Better than last time: ${stars} stars` : stars === 3 ? 'Paid in full' : `Job done, ${stars === 1 ? 'one star' : 'two stars'}`, due); } else if (job.kind === 'story' && !job.big) { due = job.pay * 0.2; add('Repeat booking', due); }
  }
  const streak = safe ? s.streak + 1 : air ? 0 : s.streak; if (due && safe && streak > 1) add(`${streak} safe landings in a row`, due * Math.min(0.5, 0.05 * (streak - 1)));
  if (due && safe && hand !== null) add(`Opened by hand at ${Math.round(hand)} m`, due * Math.max(0.1, 0.4 * (1 - hand / 250)));
  const ch = CHAPTERS.find((x) => x.site === f.launch.site), beat = ch && !s.rex.includes(ch.no) && ch.no <= chapterOf(s) && up > ch.rex.height && m.outcome !== 'padFailure' ? ch : null; if (beat) add('Beat Rex Sterling’s record', beat.rex.prize);
  const jobs = job ? { ...s.jobs, [job.id]: { stars: Math.max(was, stars), tries: (s.jobs[job.id]?.tries ?? 0) + 1 } } : s.jobs, chapterUp = job?.big && stars && !was ? job.no : null; if (chapterUp) add('Big launch bonus', CHAPTERS[chapterUp - 1]!.bonus);
  const day = s.day + 1, ev = s.launches > 2 && frac(day * 3.7 + s.launches) < 0.3 ? EVENTS[Math.floor(frac(day * 9.1) * EVENTS.length)]! : null; if (ev?.cash) lines.push({ text: ev.text, cash: Math.max(-s.cash, ev.cash) });
  const total = lines.reduce((a, l) => a + l.cash, 0), w = wear(s.kit, f), q = QUIPS[m.outcome] ?? QUIPS.landed!; const odd = job?.kind === 'odd' && stars > 0;
  const next: Career = { ...s, cash: Math.max(0, s.cash + total), earned: s.earned + Math.max(0, total), day, jobs, job: odd ? null : s.job, oddN: s.oddN + (odd ? 1 : 0), oddDone: s.oddDone + (odd ? 1 : 0), kit: w.kit, lost: s.lost + (Object.keys(w.kit).length ? 0 : 1), streak, bestStreak: Math.max(s.bestStreak, streak), best: { ...s.best, [f.launch.site]: Math.max(s.best[f.launch.site] ?? 0, up) }, rex: beat ? [...s.rex, beat.no] : s.rex, airborne: false };
  return { next, slip: { flightId: f.id, jobId: job?.id ?? null, stars, before: s.cash, lines, total, damage: w.damage, quip: q[Math.floor(frac(day * 5.3) * q.length)]!, streak, chapterUp, rex: beat?.no ?? null, trophies: [], event: ev && !ev.cash ? ev.text : null, hands: hand } };
}
/** hands out any trophies just earned and says which */
export function trophies(): string[] { const s = c(), st = useStats.getState(), won = TROPHIES.filter((t) => !s.trophies.includes(t.id) && t.test(st, s)).map((t) => t.id); if (won.length) put({ trophies: [...s.trophies, ...won] }); return won; }

export function touchdown(f: FlightRecord): void {
  if (!flying) return; flying = false; countFlight(f, hands); const s = c(); if (!s.on || !s.airborne) { trophies(); return; }
  const { next, slip } = reckon(s, f, hands); put(next); slip.trophies = trophies(); put({ slip }); if (next.job === null && s.job) set({ missionId: null });
}

/** wires the career to the game. Call once. */
export function startCareer(): () => void {
  const off = [
    useGame.subscribe((s) => s.phase, (p, was) => { if (visiting && (p === 'site' || p === 'workshop' || p === 'title')) { visiting = false; if (kept) { set(kept); kept = null; } else takeJob(c().job, true); } if (p === 'flight' && was !== 'flight') liftoff(); else if (p !== 'results' && was === 'flight') { flying = false; if (c().airborne) put({ airborne: false }); } }),
    useGame.subscribe((s) => s.lastFlight, (f) => { if (f) touchdown(f); }),
    useGame.subscribe((s) => s.design, (d) => { if (c().on) put({ design: d }); }),
  ];
  setEditGuard((d, was) => { if (!c().on) return true; const had = new Set(lacking(was).map((u) => u.id)), u = lacking(d).find((x) => !had.has(x.id)); if (!u) return true; locked(u); return false; });
  return () => { off.forEach((f) => f()); setEditGuard(null); };
}
let locked: (u: Upgrade) => void = () => { /* the UI says it out loud */ };
export const onLocked = (f: (u: Upgrade) => void): void => { locked = f; };
export { upgradeById, today, dailyId, emit };
