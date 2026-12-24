/** Proves the career can be finished: every job is flown and won on the real physics, with parts you could own by then, and the money adds up. */
import { describe, expect, it, beforeAll } from 'vitest';
import { makeLaunch } from '@/core/store';
import type { FlightRecord, RocketDesign } from '@/core/types';
import { createFlight } from '@/sim';
import { evaluate } from '@/ui/missions/missions';
import { big, CHAPTERS, dailyId, jobById, JOBS, offers, type Job } from './jobs';
import { lockOn, missing, needs, ownKit, partCosts, quote, shedSpecial, UPGRADES } from './parts';
import { affordable, chapterOf, fresh, jobOpen, reckon, starsAll, starsIn, wear, type Career } from './state';
import winners from './winners.fixture.json';

const W = winners as unknown as Record<string, { tilt: number; d: RocketDesign }>;
function fly(j: Job | null, d: RocketDesign, tilt = 0.03, site = j?.site ?? 'coast' as const): FlightRecord {
  const l = makeLaunch(site); if (j?.wind) l.weather.windSpeed = j.wind; l.tilt = tilt; l.azimuth = l.weather.windFrom; const s = createFlight(d, l, () => 0), summary = s.finish();
  return { id: `${j?.id}${Math.random()}`, createdAt: 1, missionId: j?.id ?? null, design: d, launch: l, summary, events: s.events, telemetry: s.telemetry } as unknown as FlightRecord;
}
const flown = new Map<string, FlightRecord>();
beforeAll(() => { for (const j of JOBS) flown.set(j.id, fly(j, W[j.id]!.d, W[j.id]!.tilt)); }, 120_000);

describe('jobs', () => {
  it.each(JOBS.map((j) => [j.id, j] as const))('%s can be won with three stars', (id, j) => { const r = evaluate(j, flown.get(id)!); expect(r.broken).toEqual([]); expect(r.stars).toBe(3); });
  it.each(JOBS.map((j) => [j.id, j] as const))('%s needs nothing from a later chapter', (id, j) => { expect(missing(W[id]!.d, UPGRADES.filter((u) => u.chapter <= j.no).map((u) => u.id))).toEqual([]); });
  it('starts with a rocket that is free, legal and wins the first job', () => { const d = shedSpecial(); expect(missing(d, [])).toEqual([]); expect(quote(d, ownKit(d)).total).toBeLessThanOrEqual(3); expect(evaluate(JOBS[0]!, fly(JOBS[0]!, d)).stars).toBe(3); });
  it('always has an odd job the free rocket can do', () => { for (let n = 0; n < 24; n++) { const j = jobById(offers(1, 5000, n)[0])!; expect(evaluate(j, fly(j, shedSpecial())).stars).toBeGreaterThanOrEqual(1); } });
  it('odd and daily ids survive a round trip', () => { for (const c of CHAPTERS) for (const id of offers(c.no, 900, 5)) expect(jobById(id)?.id).toBe(id); expect(jobById(dailyId())?.kind).toBe('daily'); expect(jobById('c:odd:9:9:9:9')).toBeNull(); });
});
describe('money', () => {
  it('charges once for a part, then only for damage and changes', () => {
    const d = shedSpecial(), k = quote(d, {}).kit; expect(quote(d, {}).total).toBeGreaterThan(8); expect(quote(d, k).lines.map((l) => l.what)).toEqual(['fuel']);
    const p = structuredClone(d); p.nose.colour = '#000000'; p.stages[0]!.body.finish.base = '#123456'; expect(quote(p, k).total).toBe(quote(d, k).total);
    const w = structuredClone(d); w.stages[0]!.fins!.span *= 1.3; expect(quote(w, k).lines.map((l) => l.what)).toEqual(['fuel', 'swap']);
    const hard = wear(k, { summary: { outcome: 'hardLanding' } } as FlightRecord); expect(quote(d, hard.kit).total).toBeGreaterThan(quote(d, k).total); expect(Object.keys(wear(k, { summary: { outcome: 'crashed' } } as FlightRecord).kit)).toEqual([]);
  });
  it('every part has a sensible price', () => { for (const { d } of Object.values(W)) for (const p of partCosts(d)) { expect(Number.isFinite(p.price)).toBe(true); expect(p.price).toBeGreaterThan(0); } });
  it('everything on sale opens something real', () => { for (const u of UPGRADES) if (u.id !== 'crew') { expect(u.opens.length).toBeGreaterThan(0); for (const o of u.opens) { expect(lockOn(o, [])?.id).toBe(u.id); expect(lockOn(o, [u.id])).toBeNull(); } } expect(needs(shedSpecial()).every((n) => !lockOn(n, []))).toBe(true); expect(lockOn('bay:2', ['bay3'])).toBeNull(); });
  it('can be played from the shed to Mars without ever going broke', () => {
    let s: Career = { ...fresh(), kit: ownKit(shedSpecial()) }, flights = 0, odd = 0; const shed = shedSpecial(); const log: string[] = [];
    const go = (f: FlightRecord): void => { const b = quote(f.design, s.kit); expect(affordable(s, b.total)).toBe(true); s = reckon({ ...s, cash: Math.max(0, s.cash - b.total), kit: b.kit, launches: s.launches + 1 }, f, null).next; expect(s.cash).toBeGreaterThanOrEqual(0); flights++; };
    for (const ch of CHAPTERS) for (const j of JOBS.filter((x) => x.no === ch.no)) {
      const { d } = W[j.id]!, need = (): number => missing(d, s.owned).reduce((a, u) => a + u.price, 0);
      for (let i = 0; i < 40 && s.cash < need() + quote(d, s.kit).total; i++) { // short of money: small jobs, nearest chapter first
        const done = JOBS.filter((x) => x.no <= ch.no && (s.jobs[x.id]?.stars ?? 0) > 0 && !x.big && quote(W[x.id]!.d, s.kit).total <= s.cash).sort((a, b) => b.pay * 0.2 - quote(W[b.id]!.d, s.kit).total - (a.pay * 0.2 - quote(W[a.id]!.d, s.kit).total))[0]; odd++;
        const oj = jobById(offers(1, 100, s.oddN)[0])!; const g = done ? done.pay * 0.2 - quote(W[done.id]!.d, s.kit).total : 0; if (done && g > 20) go(flown.get(done.id)!); else { if (s.cash < quote(shed, s.kit).total) s = { ...s, kit: ownKit(shed) }; go(fly(oj, shed)); }
      }
      for (const u of missing(d, s.owned)) { expect(s.cash).toBeGreaterThanOrEqual(u.price); s = { ...s, cash: s.cash - u.price, owned: [...s.owned, u.id] }; } expect(jobOpen(s, j)).toBe(true); go(flown.get(j.id)!); log.push(`${j.id} £${Math.round(s.cash)}`);
    }
    process.env.SHOW && process.stderr.write(`${flights} flights, ${odd} fillers\n${log.join('\n')}\n`);
    expect(chapterOf(s)).toBe(5); expect(s.jobs[big(5).id]!.stars).toBe(3); expect(starsAll(s)).toBe(JOBS.length * 3); expect(starsIn(s, 1)).toBe(18); expect(odd).toBeLessThan(30); expect(s.rex.length).toBeGreaterThanOrEqual(3);
  });
  it('pays only the difference for a better second go', () => { const j = JOBS[1]!, f = flown.get(j.id)!, a = { ...fresh(), jobs: { [j.id]: { stars: 1, tries: 1 } } }, r = reckon(a, f, null); expect(r.slip.lines[0]!.cash).toBe(Math.round(j.pay * 0.4)); });
  it('pays for nerve and for streaks', () => { const j = JOBS[1]!, f = flown.get(j.id)!, base = reckon(fresh(), f, null).slip.total; expect(reckon(fresh(), f, 60).slip.total).toBeGreaterThan(base); expect(reckon({ ...fresh(), streak: 4 }, f, null).slip.total).toBeGreaterThan(base); });
});
describe('parachute by hand', () => {
  it('waits for the pull, drifts less, and skipping hands it back', () => {
    const d = shedSpecial(), l = makeLaunch('coast'), run = (mode: 'auto' | 'hand' | 'skip'): ReturnType<typeof createFlight> => { const s = createFlight(d, structuredClone(l), () => 0); if (mode === 'auto') { s.finish(); return s; } let took = false; while (!s.done && s.snapshot.t < 300) { s.step(0.05); const p = s.snapshot; if (!took && p.t > 1) took = s.takeOver!(); if (mode === 'skip' && p.phase === 'descent') { s.finish(); return s; } if (p.phase === 'descent' && p.heightAboveGround < 80) s.pull!(); } return s; };
    const a = run('auto').finish(), h = run('hand').finish(), k = run('skip').finish(); expect(a.outcome).toBe('landed'); expect(h.outcome).toBe('landed'); expect(k.outcome).toBe('landed'); expect(h.drift).toBeLessThan(a.drift * 0.8); expect(h.flightTime).toBeLessThan(a.flightTime);
  });
});
