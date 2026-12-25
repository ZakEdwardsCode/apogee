import { describe, expect, it } from 'vitest';
import { Pace, STEPS } from './console';

/** a machine that needs `full` ms at full size, shrinking with the pixels down to `fixed`, shown on a 60 Hz screen */
const run = (seconds: number, full: number, fixed: number, p = new Pace()): { p: Pace; seen: number[]; turns: number } => {
  let t = 0, s = STEPS[p.step]!, turns = 0; const seen: number[] = [];
  while (t < seconds) { const ms = fixed + (full - fixed) * s * s, dt = Math.ceil(ms / 16.67) * 0.01667; const q = p.add(dt); if (q !== s) { turns++; seen.push(q); } s = q; t += dt; }
  return { p, seen, turns };
};
describe('console picture size', () => {
  it('stays full size when it keeps up', () => { const r = run(60, 14, 4); expect(r.turns).toBe(0); });
  it('settles on the largest size that keeps up', () => { const r = run(8, 19, 4); expect(STEPS[r.p.step]).toBe(0.9); });
  it('does not hunt', () => { const r = run(600, 19, 4); expect(r.turns).toBeLessThan(14); });
  it('goes back to sharp when fewer pixels do not help', () => { const r = run(120, 30, 26); expect(r.p.step).toBe(0); expect(r.turns).toBeLessThan(6); });
  it('ignores a lone hitch', () => { const p = new Pace(); for (let i = 0; i < 600; i++) p.add(i % 60 ? 0.0167 : 0.05); expect(p.step).toBe(0); });
  it('never goes under three quarters', () => expect(Math.min(...STEPS)).toBeGreaterThanOrEqual(0.75));
});
