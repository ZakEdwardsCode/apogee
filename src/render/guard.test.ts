import { describe, expect, it } from 'vitest';
import { isXbox, room, stepDown } from './guard';
describe('after the picture drops', () => {
  it('steps down one tier at a time, then shrinks the textures', () => { const a = stepDown({}, 'high', 1); expect(a).toMatchObject({ max: 'medium', lite: false }); const b = stepDown(a, 'medium', 2); expect(b.max).toBe('low'); const c = stepDown(b, 'low', 3); expect(c).toMatchObject({ max: 'low', lite: true }); expect(c.drops).toEqual([1, 2, 3]); });
  it('knows a console by its browser', () => { expect(isXbox('Mozilla/5.0 (Windows NT 10.0; Win64; x64; Xbox; Xbox Series X) Edg/140.0')).toBe(true); expect(isXbox('Mozilla/5.0 (iPhone)')).toBe(false); });
  it('reads the memory our app reports', () => { expect(room('?app=xbox&room=5120')).toBe(5120); expect(room('?app=xbox')).toBe(0); });
});
