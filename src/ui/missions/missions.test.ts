import { describe, expect, it } from 'vitest';
import { makeDefaultDesign, makeStage } from '@/core/defaults';
import type { FlightRecord } from '@/core/types';
import { EQUATION_IDS } from '@/learn/ids';
import { mockFlight } from '../../../dev/ui-flight-mock';
import { evaluateMission, MISSIONS, physicsKey, propellantMass, worstWobble } from './missions';

const base = mockFlight();
const fly = (s: Partial<FlightRecord['summary']> = {}, o: Partial<FlightRecord> = {}): FlightRecord => ({ ...base, ...o, summary: { ...base.summary, ...s } });
const stars = (id: string, f: FlightRecord, h: FlightRecord[] = []): number => evaluateMission(id, f, h)!.stars;

describe('mission list', () => {
  it('is well formed', () => {
    expect(MISSIONS.length).toBe(18);
    expect(new Set(MISSIONS.map((m) => m.id)).size).toBe(18);
    for (const m of MISSIONS) { expect(m.stars.length).toBe(3); expect(EQUATION_IDS).toContain(m.teaches); expect(m.brief + m.hint).not.toMatch(/[—!]/); }
  });
  it('never throws, whatever the flight', () => { for (const m of MISSIONS) for (const f of [base, fly({ outcome: 'padFailure', apogee: 0, landingSpeed: 0 }, { events: [] })]) expect(evaluateMission(m.id, f)!.goals.length).toBe(3); });
  it('unknown id gives null', () => { expect(evaluateMission('nope', base)).toBeNull(); });
});

describe('scoring', () => {
  it('first light', () => { expect(stars('first-light', fly({ outcome: 'landed' }))).toBe(3); expect(stars('first-light', fly({}, { events: [] }))).toBe(0); });
  it('later stars need the first', () => { expect(stars('half-kilometre', fly({ apogee: 480, outcome: 'landed' }))).toBe(0); expect(stars('half-kilometre', fly({ apogee: 560, outcome: 'landed' }))).toBe(3); });
  it('broken rules give nothing and say why', () => {
    const r = evaluateMission('home-by-tea', fly({ drift: 10, outcome: 'landed', apogee: 900 }))!;
    expect(r.stars).toBe(0); expect(r.broken[0]).toContain('Wind');
    const windy = { ...base.launch, weather: { ...base.launch.weather, windSpeed: 6 } };
    expect(stars('home-by-tea', fly({ drift: 60, outcome: 'landed', apogee: 900 }, { launch: windy }))).toBe(2);
    expect(stars('home-by-tea', fly({ drift: 10, outcome: 'crashed', apogee: 900 }, { launch: windy }))).toBe(0);
  });
  it('egg', () => {
    const design = makeDefaultDesign(); design.payload.type = 'egg';
    expect(stars('egg-run', fly({ outcome: 'landed', payloadSurvived: true, maxGLoad: 14, apogee: 600 }, { design }))).toBe(3);
    expect(stars('egg-run', fly({ outcome: 'landed', payloadSurvived: true, maxGLoad: 18, apogee: 600 }, { design }))).toBe(2);
    expect(stars('egg-run', fly({ outcome: 'landed', payloadSurvived: true }))).toBe(0);
  });
  it('speed windows', () => {
    expect(stars('sound-barrier', fly({ maxMach: 1.2, outcome: 'landed' }))).toBe(2);
    expect(stars('sound-barrier', fly({ maxMach: 1.6, outcome: 'shredded' }))).toBe(2);
    expect(stars('quiet-climb', fly({ apogee: 1600, maxMach: 0.7, outcome: 'landed' }))).toBe(3);
    expect(stars('quiet-climb', fly({ apogee: 1600, maxMach: 1.01, outcome: 'landed' }))).toBe(0);
  });
  it('drag share', () => { expect(stars('slippery', fly({ apogee: 1450, idealDeltaV: 400, dragLoss: 36 }))).toBe(2); });
  it('same rocket, two places', () => {
    const alp = { ...base.launch, site: 'alpine' as const };
    const repainted = structuredClone(base.design); repainted.name = 'x'; repainted.nose.colour = '#000000'; repainted.stages[0]!.body.finish.base = '#111111';
    const f = fly({ apogee: 1200, outcome: 'landed' }, { id: 'b', launch: alp, design: repainted });
    expect(stars('thin-air', f)).toBe(0);
    expect(stars('thin-air', f, [fly({ apogee: 1000 }, { id: 'a' })])).toBe(3);
    expect(stars('thin-air', f, [fly({ apogee: 1150 }, { id: 'a' })])).toBe(2);
    const other = structuredClone(base.design); other.nose.length += 0.01;
    expect(stars('thin-air', { ...f, design: other }, [fly({ apogee: 1000 }, { id: 'a' })])).toBe(0);
    expect(physicsKey(repainted)).toBe(physicsKey(base.design));
  });
  it('staging and escape', () => {
    const design = makeDefaultDesign(); design.stages.push(makeStage());
    const lit = [...base.events, { type: 'stageIgnition' as const, t: 3, altitude: 1, speed: 1, bodyId: 0, text: '' }];
    expect(stars('drop-the-dead-weight', fly({ apogee: 12_000, outcome: 'landed' }, { design, events: lit }))).toBe(2);
    expect(stars('drop-the-dead-weight', fly({ apogee: 12_000 }, { design }))).toBe(0);
    expect(stars('never-come-back', fly({ outcome: 'escaped', maxSpeed: 2700 }, { launch: { ...base.launch, site: 'moon' } }))).toBe(3);
  });
  it('measures', () => {
    const d = makeDefaultDesign(); Object.assign(d.stages[0]!.motor, { propellant: 'apcp', grain: 'bates', grainCount: 4, diameter: 0.046, coreDiameter: 0.017, grainLength: 0.075 }); expect(propellantMass(d)).toBeCloseTo(0.74, 2);
    expect(worstWobble(base)).toBeGreaterThan(1); expect(worstWobble(base)).toBeLessThan(10);
  });
});
