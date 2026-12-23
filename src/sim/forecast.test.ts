/** The workshop's forecast against the full 6-DOF, everywhere a rocket can be flown. */
import { expect, test, vi } from 'vitest';
import { makeDefaultDesign } from '../core/defaults';
import { SITES } from '../core/sites';
import type { FlightSummary, SiteId } from '../core/types';
import { lossBudget } from './explain';
import { analyseDesign, computeMotor, createFlight } from './index';
import { STARTER_DESIGNS } from './starters';
import { badNumber, makeLaunch } from './testkit';

vi.setConfig({ testTimeout: 60000 });
const ALL = [makeDefaultDesign(), ...STARTER_DESIGNS], ids = Object.keys(SITES) as SiteId[], starter = (id: string) => STARTER_DESIGNS.find((d) => d.id === id)!;
const agree = (d: (typeof ALL)[0], site: SiteId, wind?: number, seed = 1): FlightSummary => {
  const L = makeLaunch(site, { seed }); if (wind !== undefined) L.weather.windSpeed = wind;
  const p = analyseDesign(d, L).predicted, s = createFlight(d, L, () => 0).finish(), where = `${d.name} at ${site}, wind ${L.weather.windSpeed}`;
  expect(Math.abs(p.apogee - s.apogee), `${where}: forecast ${p.apogee}, flew ${s.apogee}`).toBeLessThanOrEqual(Math.max(5, 0.1 * s.apogee));
  expect(p.outcome, where).toBe(s.outcome); return s;
};
test.each(ids)('every starter at %s: forecast within 10%% and the same ending', (site) => { for (const d of ALL) agree(d, site); });
test.each(['coast', 'mars'] as const)('and in the strongest wind at %s', (site) => { for (const d of ALL) agree(d, site, SITES[site].windRange[1], 3); });

test('rockets that tumble in thin air say so, with the stage', () => {
  for (const [id, stage] of [['starter-double', 1], ['starter-potato', 0], ['starter-needle', 0], ['starter-stairway', 1]] as const) {
    const w = analyseDesign(starter(id), makeLaunch('mars')).warnings.find((x) => x.code === 'losesStability');
    expect(w?.level, id).toBe('danger'); expect(w!.part).toEqual({ kind: 'fins', stage }); expect(w!.text).toMatch(/tumbles at \d+ m\/s/);
  }
});
test('strong wind that knocks a slim rocket over is forecast and explained', () => {
  const L = makeLaunch('coast', { seed: 3 }); L.weather.windSpeed = 14; const a = analyseDesign(starter('starter-needle'), L);
  expect(a.predicted.apogee).toBeLessThan(1000); expect(a.warnings.find((w) => w.code === 'losesStability')?.text).toContain('wind');
});
test('the speed budget survives a motor that bursts in the air', () => {
  const d = makeDefaultDesign(); Object.assign(d.stages[0].motor, { grainCount: 1, grainLength: 0.2, coreDiameter: 0.014, throat: 0.011 });         // one long grain: pressure climbs as the core opens up
  const c = computeMotor(d.stages[0].motor, 101325); d.stages[0].motor.casingWall *= (0.99 * c.peakPressure) / c.burstPressure;
  const f = createFlight(d, makeLaunch('coast'), () => 0), s = f.finish();
  expect(s.outcome).toBe('motorBurst'); expect(f.events.some((e) => e.type === 'railExit')).toBe(true);
  expect(badNumber(s)).toBe(''); expect(badNumber(lossBudget(s, f.telemetry))).toBe('');
  expect(s.idealDeltaV).toBeGreaterThan(s.maxSpeed * 0.95); expect(s.dragLoss).toBeGreaterThan(0); expect(s.burnTime).toBeGreaterThan(0);
});
test('one that bursts before moving has a budget of exactly nothing', () => {
  const d = makeDefaultDesign(); d.stages[0].motor.casingWall = 0.0001; const f = createFlight(d, makeLaunch('coast'), () => 0), s = f.finish();
  expect(s.outcome).toBe('motorBurst'); expect([s.idealDeltaV, s.gravityLoss, s.dragLoss]).toEqual([0, 0, 0]); expect(badNumber(lossBudget(s, f.telemetry))).toBe('');
});
test('a tumbling spent stage does not write its angle and drag into the rocket\'s record', () => {
  const f = createFlight(starter('starter-double'), makeLaunch('coast'), () => 0), s = f.finish(), k = f.telemetry.t.findIndex((t) => t > s.timeToApogee - 8);
  expect(Math.max(...f.telemetry.aoa.slice(20, k))).toBeLessThan(0.2);
});
