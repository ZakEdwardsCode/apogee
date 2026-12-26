import { describe, expect, it } from 'vitest';
import { Pace, STEPS } from './console';

/** a machine that needs `full` ms at full size, shrinking with the pixels down to `fixed`, shown on a 60 Hz screen */
const run = (seconds: number, full: number, fixed: number, p = new Pace()): { p: Pace; seen: number[]; turns: number } => {
  let t = 0, s = STEPS[p.step]!, turns = 0; const seen: number[] = [];
  while (t < seconds) { const ms = fixed + (full - fixed) * s * s, dt = Math.ceil(ms / 16.67) * 0.01667; const q = p.add(dt); if (q !== s) { turns++; seen.push(q); } s = q; t += dt; }
  return { p, seen, turns };
};
describe('console picture size', () => {
  it('starts at 1080p and climbs to 1440p when there is room', () => { const p = new Pace(); expect(2560 * STEPS[p.step]!).toBe(1920); expect(STEPS[run(60, 14, 4, p).p.step]).toBe(1); });
  it('never goes under 1080p, however slow', () => { const r = run(120, 60, 30); expect(r.p.step).toBe(0); expect(Math.min(...STEPS)).toBe(0.75); });
  it('holds the largest size that keeps up, without hunting', () => { const r = run(600, 19, 4); expect(r.turns).toBeLessThan(14); expect(STEPS[r.p.step]!).toBeLessThan(1); });
  it('ignores a lone hitch', () => { const p = new Pace(); run(60, 14, 4, p); const at = p.step; for (let i = 0; i < 600; i++) p.add(i % 60 ? 0.0167 : 0.05); expect(p.step).toBe(at); });
});
