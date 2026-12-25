import { describe, expect, it } from 'vitest';
import { next, type Box } from './pad';
const at = (x: number, y: number, w = 100, h = 40): Box => ({ left: x, right: x + w, top: y, bottom: y + h });
describe('moving the highlight', () => {
  const grid = [at(0, 0), at(120, 0), at(240, 0), at(0, 60), at(120, 60), at(240, 60)];
  it('goes to the neighbour, not across', () => { const m = grid[4]!, rest = grid.filter((b) => b !== m); expect(rest[next(m, rest, 'up')]).toBe(grid[1]); expect(rest[next(m, rest, 'left')]).toBe(grid[3]); expect(rest[next(m, rest, 'right')]).toBe(grid[5]); });
  it('stops at the edge', () => { expect(next(grid[0]!, grid.slice(1), 'left')).toBe(-1); expect(next(grid[0]!, grid.slice(1), 'up')).toBe(-1); });
});
