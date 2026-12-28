import { describe, expect, it } from 'vitest';
import { GIANT, RECIPES } from '@/sky/craft';
import { LIST, make, sf } from './questions';
const fits = [{ grains: 2, fuel: 'sugar', stages: 1, fins: 1 }, { grains: 3, fuel: 'apcp', stages: 1, fins: 2, width: 2 }, { grains: 4, fuel: 'apcp', stages: 2, fins: 1, neat: 1 }] as const;
const num = (id: string, s: number, k: number): number => parseFloat(make(id, s).steps[k]!.opts[0].t.replace(/,/g, '').replace('−', '-'));
describe('Grandad’s sums', () => {
  it('there is one for every part and every piece of the giant', () => { const l = LIST.map(q => q.id); for (const r of RECIPES) expect(l).toContain(r.id); GIANT.forEach((_, i) => expect(l).toContain(`g${i}`)); });
  it('touches every part of Edexcel mechanics, 6.1 to 9.1', () => { const all = LIST.flatMap(q => q.spec.split(', ')); for (const s of ['6.1', '7.1', '7.2', '7.3', '7.4', '7.5', '8.1', '8.2', '8.3', '8.4', '8.5', '8.6', '9.1']) expect(all, s).toContain(s); });
  it('always has three different, sensible choices, whatever the numbers', () => { for (const { id } of LIST) for (let s = 1; s < 200; s++) { const q = make(id, s, { fit: fits[s % 3]! }); const words = JSON.stringify(q); expect(words, id).not.toMatch(/NaN|undefined|Infinity|—|e\+/); for (const p of q.steps) { expect(new Set(p.opts.map(o => o.t)).size, `${id} ${s} ${p.ask} ${p.opts.map(o => o.t).join(' | ')}`).toBe(3); expect(p.opts.every(o => o.why)).toBe(true); } } });
  it('rounds to three significant figures', () => { expect(sf(1234.5)).toBe('1,230'); expect(sf(0.012345)).toBe('0.0123'); expect(sf(5.8799)).toBe('5.88'); expect(sf(-3.14159)).toBe('−3.14'); expect(sf(20)).toBe('20'); });
  it('the answers hold when worked out another way', () => { for (let s = 1; s < 25; s++) {
    // projectile, stepped through time
    { const q = make('quick', s), U = +/<b>(\d+) m s/.exec(q.text)![1]!, [, o, h] = /<sup>(\d+)<\/sup>⁄<sub>(\d+)/.exec(q.text)!, sn = +o! / +h!; let x = 0, y = 0, vy = U * sn, top = 0; const vx = U * Math.sqrt(1 - sn * sn), d = 5e-4; do { y += vy * d - 4.9 * d * d; vy -= 9.8 * d; x += vx * d; top = Math.max(top, y); } while (y > 0); expect(num('quick', s, 1) / top).toBeCloseTo(1, 1.9); expect(num('quick', s, 2) / x).toBeCloseTo(1, 1.9); }
    // changing acceleration, added up in small slices
    { const q = make('white', s), k = +/6<i>t<\/i> \+ (\d+)/.exec(q.text)![1]!, u = +/top at <b>(\d+)/.exec(q.text)![1]!, t = +/<i>t<\/i> = (\d)\?/.exec(q.steps[1]!.ask)![1]!; let v = u, y = 0; for (let i = 0; i < 4000; i++) { const w = t * (i + .5) / 4000, a = 6 * w + k; y += (v + a * t / 8000) * t / 4000; v += a * t / 4000; } expect(num('white', s, 1) / v).toBeCloseTo(1, 1.9); expect(num('white', s, 2) / y).toBeCloseTo(1, 1.9); }
    // ladder: moments about the top must balance as well
    { const q = make('g4', s), m = +/mass <b>(\d+)/.exec(q.text)![1]!, [, o, a] = /<sup>(\d+)<\/sup>⁄<sub>(\d+)/.exec(q.text)!, R = num('g4', s, 0), S = num('g4', s, 1), l = Math.hypot(+o!, +a!), sn = +o! / l, co = +a! / l; expect((R * 2 * co) / (m * 9.8 * co + S * 2 * sn)).toBeCloseTo(1, 1.9); expect(num('g4', s, 2) * R / S).toBeCloseTo(1, 1.9); }
    // plank: moments about B
    { const q = make('big', s), [, l, M, m, x] = /<b>(\d+) m<\/b> long, mass <b>(\d+) kg.*?mass <b>(\d+) kg<\/b>, sit <b>([\d.]+) m/.exec(q.text)!, RA = num('big', s, 2); expect(RA * +l! / (+M! * 9.8 * +l! / 2 + +m! * 9.8 * (+l! - +x!))).toBeCloseTo(1, 1.9); }
    // pulley: the counterweight's own equation
    { const q = make('g0', s), [, , m] = /<b>(\d+) kg.*?<b>(\d+) kg/.exec(q.text)!, a = num('g0', s, 1), T = num('g0', s, 2); expect((+m! * 9.8 - T) / (+m! * a)).toBeCloseTo(1, 1); }
    // two stages: the lower one's own equation
    { const q = make('two', s), p = +/mass <b>(\d+)/.exec(q.text)![1]!, P = +/with <b>([\d,]+) N/.exec(q.text)![1]!.replace(',', ''), a = num('two', s, 0), R = num('two', s, 1); expect((P - R - p * 9.8) / (p * a)).toBeCloseTo(1, 1); } } });
});
