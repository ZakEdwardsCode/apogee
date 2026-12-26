import { describe, expect, it } from 'vitest';
import { cargo, finish, GIANT, knows, lacks, MAT_IDS, MATS, next, OPTIONS, RECIPES, recipe, spend, unload, works } from './craft';
import { straightUp } from './rocket';
const FINDS = ['light', 'harbour', 'needles', 'volcano', 'ring', 'jungle', 'mesa', 'snow'], clue = (found: string[]) => () => { const l = FINDS.filter(f => !found.includes(f)); return l.length ? [l[0]!, `Find ${l[0]}`] as [string, string] : null; };
describe('making things', () => {
  it('every lost rocket has a drawing, and every material has a home and a use', () => {
    expect(FINDS.every(f => RECIPES.some(r => r.plan === f))).toBe(true); for (const m of MAT_IDS) { expect(MATS[m].isles.length).toBeGreaterThan(0); expect(RECIPES.some(r => r.need[m]) || GIANT.some(g => g.need[m])).toBe(true); } });
  it('carried things weigh something, go on the shelf at home, and are spent once', () => {
    const w = works(); w.bag = { timber: 1, scrap: 1, cloth: 1, salt: 1 }; expect(cargo(w)).toBeCloseTo(4.2); expect(unload(w)).toBe(4); expect(cargo(w)).toBe(0); expect(spend(w, recipe('first').need)).toBe(true); expect(w.shed.timber).toBe(0); expect(spend(w, recipe('first').need)).toBe(false); });
  it('you can only choose what you have made', () => { const w = works(); expect(OPTIONS.grains(w)).toEqual([2]); finish(w, 'motor3', .5); expect(OPTIONS.grains(w)).toEqual([2, 3]); expect(w.pick.grains).toBe(3); expect(w.pick.neat).toBe(.5); });
  it('a neater motor flies a little higher, through the real flight sums', () => { const a = straightUp({ grains: 3, fuel: 'sugar', stages: 1, fins: 1 }).top, b = straightUp({ grains: 3, fuel: 'sugar', stages: 1, fins: 1, neat: 1 }).top; expect(b).toBeGreaterThan(a * 1.03); expect(b).toBeLessThan(a * 1.3); });
  it('always says what to do next, from the first plank to the last launch', () => {
    const w = works(), found: string[] = []; let flown = 0, n = 0; for (; n < 200; n++) { const q = next(w, found, flown, false, clue(found)); expect(q.text.length).toBeGreaterThan(5); if (q.to === 'gather') w.bag[q.mat!] = (w.bag[q.mat!] ?? 0) + 1; else if (q.to === 'shop') { const r = recipe(q.id!); expect(knows(r, found)).toBe(true); expect(lacks(w, r.need)).toEqual([]); spend(w, r.need); finish(w, r.id, .7); } else if (q.to === 'sky') flown++; else if (q.to === 'find') found.push(q.find!); else if (q.to === 'pad') { if (w.giant === GIANT.length) break; expect(spend(w, GIANT[w.giant]!.need)).toBe(true); w.giant++; } }
    expect(n).toBeLessThan(200); expect(found.length).toBe(8); expect(w.giant).toBe(5); expect(RECIPES.filter(r => r.plan).every(r => r.id in w.made)).toBe(true); });
});
