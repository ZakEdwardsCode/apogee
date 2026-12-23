import { expect, test } from 'vitest';
import { analyseDesign, createFlight } from './index';
import { badNumber, randomDesign, randomLaunch } from './testkit';
import { Rng } from './vec';

/** FUZZ=5 npx vitest run src/sim/fuzz.test.ts runs five times as many */
const K = Number((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.FUZZ ?? 1);

test('2000 random designs analyse to finite numbers', () => {
  const R = new Rng(11); let worst = 0;
  for (let i = 0; i < 2000 * K; i++) {
    const d = randomDesign(R), L = randomLaunch(R), t = performance.now(), a = analyseDesign(d, L); worst = Math.max(worst, performance.now() - t);
    const bad = badNumber(a); if (bad) throw new Error(`#${i} ${L.site} ${bad}`);
    expect(a.massWet).toBeGreaterThan(0); expect(a.predicted.apogee).toBeGreaterThanOrEqual(0);
  }
  expect(worst).toBeLessThan(2000);
}, 900000);

test('300 random designs fly to an end with finite numbers', () => {
  const R = new Rng(29), tally: Record<string, number> = {}; let worst = 0, longest = 0;
  for (let i = 0; i < 300 * K; i++) {
    const d = randomDesign(R), L = randomLaunch(R), slope = (R.next() - 0.5) * 0.2, y = L.position[1], x0 = L.position[0];
    const f = createFlight(d, L, (x) => y + Math.max(-60, Math.min(60, slope * (x - x0)))), t = performance.now();
    if (i % 3 === 0) for (let k = 0; k < 90; k++) { f.step(1 / 60); const bad = badNumber(f.snapshot); if (bad) throw new Error(`#${i} snapshot ${bad}`); }
    const s = f.finish(); const ms = performance.now() - t; worst = Math.max(worst, ms); longest = Math.max(longest, s.flightTime);
    const bad = badNumber(s) || badNumber(f.telemetry) || badNumber(f.events) || badNumber(f.snapshot);
    if (bad) throw new Error(`#${i} ${L.site} ${bad}`);
    expect(f.done).toBe(true); expect(f.telemetry.t.length).toBeLessThanOrEqual(4001);
    for (const c of Object.values(f.telemetry)) if (Array.isArray(c)) expect(c.length).toBe(f.telemetry.t.length);
    tally[s.outcome] = (tally[s.outcome] ?? 0) + 1;
  }
  expect(Object.keys(tally).length).toBeGreaterThan(4); expect(longest).toBeLessThan(6 * 3600 + 60); expect(worst).toBeLessThan(20000);
}, 600000);
