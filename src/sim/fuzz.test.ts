import { expect, test } from 'vitest';
import type { FlightSummary, Telemetry } from '../core/types';
import { lossBudget } from './explain';
import { analyseDesign, createFlight } from './index';
import { badNumber, randomDesign, randomLaunch } from './testkit';
import { Rng } from './vec';

const SUMMARY: (keyof FlightSummary)[] = ['apogee', 'maxSpeed', 'maxMach', 'maxAccel', 'maxGLoad', 'maxQ', 'burnTime', 'timeToApogee', 'flightTime', 'railExitVelocity', 'landingSpeed', 'drift', 'idealDeltaV', 'gravityLoss', 'dragLoss'];
const CHANNELS: (keyof Telemetry)[] = ['t', 'altitude', 'speed', 'verticalSpeed', 'acceleration', 'gLoad', 'mach', 'thrust', 'drag', 'mass', 'dynamicPressure', 'airDensity', 'aoa', 'stability', 'cd', 'x', 'y', 'z', 'qx', 'qy', 'qz', 'qw'];

/** FUZZ=5 npx vitest run src/sim/fuzz.test.ts runs five times as many */
const K = Number((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.FUZZ ?? 1);

test.each([11, 12, 13, 14])('500 random designs analyse to finite numbers, batch %i', (seed) => {
  const R = new Rng(seed); let worst = 0;
  for (let i = 0; i < 500 * K; i++) {
    const d = randomDesign(R), L = randomLaunch(R), t = performance.now(), a = analyseDesign(d, L); worst = Math.max(worst, performance.now() - t);
    const bad = badNumber(a); if (bad) throw new Error(`#${i} ${L.site} ${bad}`);
    if (a.predicted.outcome === 'shredded' && !a.warnings.some((w) => w.level === 'danger')) throw new Error(`#${i} breaks up without a warning`);
    expect(a.massWet).toBeGreaterThan(0); expect(a.predicted.apogee).toBeGreaterThanOrEqual(0);
  }
  expect(worst).toBeLessThan(2000);
}, 900000);

test.each([29, 30, 31])('100 random designs fly to an end with finite numbers, batch %i', (seed) => {
  const R = new Rng(seed), tally: Record<string, number> = {}; let worst = 0, longest = 0;
  for (let i = 0; i < 100 * K; i++) {
    const d = randomDesign(R), L = randomLaunch(R), slope = (R.next() - 0.5) * 0.2, y = L.position[1], x0 = L.position[0];
    const f = createFlight(d, L, (x) => y + Math.max(-60, Math.min(60, slope * (x - x0)))), t = performance.now();
    if (i % 3 === 0) for (let k = 0; k < 90; k++) { f.step(1 / 60); const bad = badNumber(f.snapshot); if (bad) throw new Error(`#${i} snapshot ${bad}`); }
    const s = f.finish(); const ms = performance.now() - t; worst = Math.max(worst, ms); longest = Math.max(longest, s.flightTime);
    const bad = badNumber(s) || badNumber(f.telemetry) || badNumber(f.events) || badNumber(f.snapshot);
    if (bad) throw new Error(`#${i} ${L.site} ${bad}`);
    for (const k of SUMMARY) if (!Number.isFinite(s[k])) throw new Error(`#${i} summary.${k} = ${s[k]}`);
    for (const k of CHANNELS) { const c = f.telemetry[k] as number[], j = c.findIndex((x) => !Number.isFinite(x)); if (j >= 0 || !c.length) throw new Error(`#${i} telemetry.${k}[${j}] = ${c[j]}`); }
    expect(s.idealDeltaV).toBeGreaterThanOrEqual(0); if (s.idealDeltaV === 0) expect([s.dragLoss, s.gravityLoss]).toEqual([0, 0]);
    if (s.railExitVelocity > 0) expect(s.idealDeltaV, `#${i} ${s.outcome}`).toBeGreaterThan(0);          // however the flight ended
    const lb = badNumber(lossBudget(s, f.telemetry)); if (lb) throw new Error(`#${i} lossBudget${lb}`);
    expect(f.done).toBe(true); expect(f.telemetry.t.length).toBeLessThanOrEqual(4001);
    for (const c of Object.values(f.telemetry)) if (Array.isArray(c)) expect(c.length).toBe(f.telemetry.t.length);
    tally[s.outcome] = (tally[s.outcome] ?? 0) + 1;
  }
  expect(Object.keys(tally).length).toBeGreaterThan(3); expect(longest).toBeLessThan(6 * 3600 + 60); expect(worst).toBeLessThan(20000);
}, 600000);
