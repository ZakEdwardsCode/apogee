import { expect, it } from 'vitest';
import { next, sum, type Plan } from './trial';
const p: Plan = { id: 'b', spots: [], tries: [{ name: 'now', with: '', spots: 1 }, { name: 'hd', with: 'hd', spots: 1 }] };
it('goes through every change once, tries a cut-short one twice, then stops', () => {
  const a = next(p, { id: 'a', i: 9, n: 0 }, false)!; expect(a).toEqual({ id: 'b', i: 0, n: 1 }); const b = next(p, a, true)!; expect(b).toEqual({ id: 'b', i: 1, n: 1 });
  const c = next(p, b, false)!; expect(c).toEqual({ id: 'b', i: 1, n: 2 }); expect(next(p, c, false)).toBeNull(); expect(next(p, b, true)).toBeNull(); expect(next(p, { id: 'b', i: 2, n: 0 }, false)).toBeNull();
});
it('sums up frame times', () => { expect(sum([10, 10, 10, 50])).toEqual({ fps: 50, mid: 10, p95: 50, worst: 50, late: 1, n: 4 }); });
