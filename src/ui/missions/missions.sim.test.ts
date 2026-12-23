/** Flies real simulated rockets to prove the missions can be won, and that the starter rocket does not win them by accident. */
import { describe, expect, it } from 'vitest';
import { createFlight } from '@/sim';
import { STARTER_DESIGNS } from '@/sim/starters';
import { makeDefaultDesign } from '@/core/defaults';
import { makeLaunch } from '@/core/store';
import type { FlightRecord, RocketDesign, SiteId } from '@/core/types';
import { velocityBudget, tellStory } from '../results/story';
import { evaluateMission, missionById } from './missions';

const build = (id: string, f: (d: RocketDesign) => void = () => {}): RocketDesign => { const d = structuredClone(id === 'marmalade' ? makeDefaultDesign() : STARTER_DESIGNS.find((x) => x.id === `starter-${id}`)!); f(d); return d; };
const gimbal = (d: RocketDesign): void => { d.control = { type: 'tvc', kp: 1.2, ki: 0.1, kd: 0.5, maxAngle: 0.12 }; };
function fly(mission: string, design: RocketDesign, tilt = 0, site?: SiteId): FlightRecord {
  const m = missionById(mission)!, launch = makeLaunch(m.site ?? site ?? 'coast');
  if (m.wind) launch.weather.windSpeed = Math.max(m.wind, launch.weather.windSpeed);
  launch.tilt = (tilt * Math.PI) / 180; launch.azimuth = launch.weather.windFrom;
  const f = createFlight(design, launch, () => 0), summary = f.finish();
  return { id: 'x', createdAt: 1, missionId: mission, design, launch, summary, events: f.events, telemetry: f.telemetry } as unknown as FlightRecord;
}
const stars = (...a: Parameters<typeof fly>): number => evaluateMission(a[0], fly(...a))!.stars;
const sleek = (d: RocketDesign): void => {
  d.nose.shape = 'haack'; d.nose.param = 0; d.nose.length = 0.5; const s = d.stages[0]!;
  s.boatTail = { length: 0.1, aftDiameter: s.body.diameter * 0.72 }; s.fins!.section = 'airfoil'; s.fins!.thickness = 0.003; s.fins!.span *= 0.8; s.body.material = 'carbon';
};

describe('missions against the real simulator', () => {
  it('the starter rocket gets a player going', () => { expect(stars('first-light', build('marmalade'))).toBe(3); });
  it('the starter rocket does not walk through later missions', () => {
    for (const id of ['slippery', 'sound-barrier', 'home-by-tea', 'mars-post', 'edge-of-space', 'never-come-back']) expect(stars(id, build('marmalade')), id).toBe(0);
    expect(stars('moon-hop', build('marmalade'))).toBe(1);
  });
  it.each<[string, RocketDesign, number?, SiteId?]>([
    ['half-kilometre', build('marmalade', (d) => { d.stages[0]!.motor.grainLength *= 0.57; })],
    ['push-harder', build('tangerine')],
    ['egg-run', build('eggs', (d) => { d.stages[0]!.motor.throat *= 1.36; })],
    ['straight-and-steady', build('needle')],
    ['slippery', build('marmalade', sleek)],
    ['sound-barrier', build('potato')],
    ['soft-touch', build('marmalade', (d) => { d.recovery.main!.diameter *= 1.6; d.recovery.mainAltitude = 100; d.recovery.drogue!.diameter = 0.25; }), 2],
    ['mountain-wind', build('chonk'), 12],
    ['balancing-act', build('marmalade', (d) => { gimbal(d); d.stages[0]!.fins = null; })],
    ['drop-the-dead-weight', build('stairway')],
    ['moon-hop', build('potato', gimbal)],
    ['mars-post', build('marmalade', (d) => { d.recovery.main!.diameter *= 3; d.recovery.mainAltitude = 900; })],
    ['edge-of-space', build('stairway'), 0, 'alpine'],
    ['never-come-back', build('stairway', (d) => { gimbal(d); d.stages.pop(); d.stages.forEach((s) => { s.fins = null; s.ignitionDelay = 0; s.body.wall *= 0.6; }); d.recovery.main = null; d.recovery.drogue = null; d.payload = { type: 'none', mass: 0, length: 0 }; })],
  ])('%s can be won with three stars', (id, d, tilt, site) => { expect(stars(id, d, tilt, site)).toBe(3); });
  it('home by tea is winnable by leaning into the wind', () => {
    expect(stars('home-by-tea', build('tangerine', (d) => { d.recovery.mainAltitude = 80; d.recovery.drogue!.diameter = 0.2; }), 13)).toBeGreaterThanOrEqual(2);
  });
  it('the budget and the story hold up on real flights', () => {
    const f = fly('first-light', build('marmalade')), b = velocityBudget(f);
    expect(b.speed / f.summary.maxSpeed).toBeGreaterThan(0.95); expect(b.speed / f.summary.maxSpeed).toBeLessThan(1.05);
    expect(tellStory(fly('first-light', build('wobbles'))).sentences.map((s) => s.text).join(' ')).toContain('tumbled');
    expect(tellStory(fly('mars-post', build('marmalade'))).sentences[0]!.text).toContain('so thin');
  });
});
