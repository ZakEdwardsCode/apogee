import { describe, expect, it } from 'vitest';
import { FLIGHTS, mockFlight } from '../../../dev/ui-flight-mock';
import { makeDefaultDesign } from '@/core/defaults';
import { diffDesigns } from '../logbook/diff';
import { advanceReplay, openReplayFor, sampleIndex, scrub, togglePlay, useReplay, valueAt } from './replay';
import { tellStory, toCsv, velocityBudget } from './story';

describe('story', () => {
  it('has something plain to say about every flight', () => {
    for (const [k, make] of Object.entries(FLIGHTS)) {
      const f = make(), s = tellStory(f, f.summary.apogee * 1.1);
      console.info(`[${k}] ${s.headline}\n   ${s.sentences.map((x) => x.text).join('\n   ')}`);
      expect(s.sentences.length).toBeGreaterThanOrEqual(2); expect(s.sentences.length).toBeLessThanOrEqual(5);
      expect(s.headline + s.sentences.map((x) => x.text).join(' ')).not.toMatch(/NaN|undefined|Infinity|—|!/);
    }
  });
  it('budget always adds up', () => {
    for (const make of Object.values(FLIGHTS)) { const b = velocityBudget(make()); expect(b.speed + b.gravity + b.drag).toBeCloseTo(b.ideal, 6); expect(b.speed).toBeGreaterThanOrEqual(0); }
    const f = mockFlight(); f.summary.idealDeltaV = 10; f.summary.gravityLoss = 20; f.summary.dragLoss = 5;
    expect(velocityBudget(f)).toEqual({ ideal: 25, gravity: 20, drag: 5, speed: 0 });
  });
  it('csv has a row per sample', () => { const f = mockFlight(), l = toCsv(f).trim().split('\n'); expect(l.length).toBe(f.telemetry.t.length + 1); expect(l[1]!.split(',').length).toBe(18); });
});
describe('replay clock', () => {
  it('scrubs, plays and stops at the end', () => {
    const f = mockFlight(), end = f.telemetry.t.at(-1)!; openReplayFor(f);
    scrub(-5); expect(useReplay.getState().t).toBe(0); togglePlay(); advanceReplay(2); expect(useReplay.getState().t).toBeCloseTo(2);
    advanceReplay(1e6); expect(useReplay.getState()).toMatchObject({ t: end, playing: false });
    togglePlay(); expect(useReplay.getState().t).toBe(0);
    expect(sampleIndex(f.telemetry, 1)).toBeGreaterThan(15); expect(valueAt(f.telemetry, 't', 1.234)).toBeCloseTo(1.234, 3);
  });
});
describe('design comparison', () => {
  it('finds only what changed', () => { const a = makeDefaultDesign(), b = structuredClone(a); b.nose.length = 0.6; expect(diffDesigns([a, b]).filter((r) => r.differs).map((r) => r.label)).toEqual(['Nose']); });
});
