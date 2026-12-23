import { describe, expect, test, vi } from 'vitest';
import type { FlightOutcome } from '../core/types';
import { analyseDesign, createFlight } from './index';
import { STARTER_DESIGNS, STARTER_INFO } from './starters';
import { makeLaunch, tunedDefault } from './testkit';

vi.setConfig({ testTimeout: 60000 });
const WANT: Record<string, [FlightOutcome, number, number, ((s: { maxMach: number }) => boolean)?]> = {
  'starter-pip': ['landed', 120, 220], 'starter-tangerine': ['landed', 800, 1100], 'starter-eggs': ['landed', 700, 1100], 'starter-chonk': ['landed', 1200, 1800],
  'starter-needle': ['landed', 7500, 9500], 'starter-potato': ['landed', 5000, 6500, (s) => s.maxMach > 2], 'starter-double': ['landed', 10000, 12000], 'starter-stairway': ['landed', 105000, 180000],
  'starter-bean': ['landed', 60, 100], 'starter-wobbles': ['landed', 30, 250],
};
describe('starters do what the card says, whatever the weather seed', () => {
  test.each(STARTER_DESIGNS)('$name', (d) => {
    const [o, lo, hi, also] = WANT[d.id], site = STARTER_INFO[d.id].site;
    for (let seed = 1; seed <= 5; seed++) {
      const f = createFlight(d, makeLaunch(site, { seed }), () => 0), s = f.finish();
      if (d.id === 'starter-wobbles') { expect(s.apogee).toBeLessThan(hi); expect(Math.max(...f.telemetry.aoa)).toBeGreaterThan(1.5); continue; }
      expect(s.outcome).toBe(o); expect(s.apogee).toBeGreaterThan(lo); expect(s.apogee).toBeLessThan(hi); expect(s.payloadSurvived).toBe(true); expect(s.landingSpeed).toBeLessThan(7.5);
      if (also) expect(also(s)).toBe(true);
    }
  });
  test('no starter but Wobbles raises an alarm', () => {
    for (const d of STARTER_DESIGNS) { const a = analyseDesign(d, makeLaunch(STARTER_INFO[d.id].site)), bad = a.warnings.filter((w) => w.level !== 'tip').map((w) => w.code); if (d.id === 'starter-wobbles') expect(bad).toContain('unstable'); else expect(bad, d.name).toEqual([]); }
  });
  test('the recommended default flies well', () => {
    const d = tunedDefault(), a = analyseDesign(d, makeLaunch('coast')), s = createFlight(d, makeLaunch('coast'), () => 0).finish();
    expect(a.warnings.filter((w) => w.level !== 'tip')).toEqual([]); expect(a.stages[0].stability).toBeGreaterThan(1.5); expect(a.stages[0].stability).toBeLessThan(2.05);
    expect(s.apogee).toBeGreaterThan(900); expect(s.apogee).toBeLessThan(1500); expect(s.railExitVelocity).toBeGreaterThan(15); expect(s.landingSpeed).toBeLessThan(6);
  });
});
describe('analysis', () => {
  const tame = [tunedDefault(), ...STARTER_DESIGNS.filter((d) => d.id !== 'starter-wobbles')];
  test('quick prediction agrees with the full flight', () => {
    for (const d of tame) for (const seed of [1, 2]) {
      const L = makeLaunch(STARTER_INFO[d.id]?.site ?? 'coast', { seed }), p = analyseDesign(d, L).predicted, s = createFlight(d, L, () => 0).finish();
      expect(Math.abs(p.apogee / s.apogee - 1), `${d.name} ${p.apogee} ${s.apogee}`).toBeLessThan(0.08); expect(Math.abs(p.maxSpeed / s.maxSpeed - 1)).toBeLessThan(0.05); expect(p.outcome).toBe(s.outcome);
    }
  });
  test('fast enough for a slider', () => {
    const L = makeLaunch('coast'), run = (d: typeof tame[0], n = 12): number => { const t: number[] = []; for (let i = 0; i < n; i++) { const a = performance.now(); analyseDesign(d, L); t.push(performance.now() - a); } return Math.min(...t); };   // best of n: the build machine is shared, so medians measure the neighbours
    // Needle is slim enough that the forecast flies its climb with the real engine, which takes longer
    for (const d of tame.filter((x) => x.stages.length === 1)) expect(run(d), d.name).toBeLessThan(d.id === 'starter-needle' ? 100 : 15);
  });
  test('masses add up and every warning is a full sentence', () => {
    for (const d of STARTER_DESIGNS) { const a = analyseDesign(d, makeLaunch('moon')); expect(Math.abs(a.masses.reduce((x, m) => x + m.mass, 0) - a.massWet)).toBeLessThan(1e-6 * a.massWet); for (const w of a.warnings) expect(w.text).toMatch(/^[A-Z].*\.$/); }
  });
});
