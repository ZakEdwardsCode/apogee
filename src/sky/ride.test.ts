import { expect, it } from 'vitest';
import { START, straightUp , LAST } from './rocket';
it('the first rocket lifts the robot a few hundred metres, and better parts go higher', () => {
  const a = straightUp(START), b = straightUp({ ...START, grains: 3 }), c = straightUp({ ...START, grains: 3, fuel: 'apcp' }), d = straightUp({ ...START, grains: 4, fuel: 'apcp', stages: 2 }); console.log([a, b, c, d].map(q => JSON.stringify(q)).join('\n'));
  expect(a.top).toBeGreaterThan(260); expect(b.top).toBeGreaterThan(a.top * 1.2); expect(c.top).toBeGreaterThan(b.top * 1.2); expect(d.top).toBeGreaterThan(c.top * 1.5);
});
it('the last rocket reaches where the sky goes dark', () => { const r = straightUp(LAST); expect(r.top).toBeGreaterThan(6500); expect(r.top).toBeLessThan(8500); });
