import type { DesignAnalysis, RocketDesign } from '../core/types';
import { computeLayout } from '../rocket/layout';

/** where a rocket can be held: two clear bits of tube lying down, and the aft ring standing up */
export interface Rest { aft: number; aftR: number; fore: number; foreR: number; ringR: number; poke: number; bodyR: number }

export const plainRest = (L: number, r: number): Rest => ({ aft: .26 * L, aftR: r, fore: .74 * L, foreR: r, ringR: r, poke: 0, bodyR: r });

/** L is the length on show, which is longer than the design when the parts are pulled apart */
export function findRest(d: RocketDesign, a: DesignAnalysis | undefined, L: number): Rest {
  const l = computeLayout(d, a), k = L / l.length, s0 = l.stages[0]!, half = Math.max(.02, l.maxBodyR * .4), blocked: [number, number][] = [[l.noseY0, l.length], [0, s0.tube0]], n = l.stages.length;
  l.stages.forEach((s, i) => { if (s.adapter) blocked.push([s.adapter.y0, i + 1 < n ? l.stages[i + 1]!.tube0 : s.adapter.y1]); const f = d.stages[i]!.fins; if (f) blocked.push([s.tube0 + f.offset, s.tube0 + f.offset + f.rootChord]); });
  const radius = (y: number): number => { let r = s0.radius; for (const s of l.stages) if (y >= s.tube0) r = s.radius; return r; };
  const pick = (want: number, lo: number, hi: number): number => {
    let best = want, score = Infinity;
    for (let i = 0; i <= 60; i++) { const y = lo + (hi - lo) * i / 60; let hit = 0; for (const [p, q] of blocked) hit = Math.max(hit, Math.min(y + half, q) - Math.max(y - half, p)); const c = Math.abs(y - want) + (hit > 0 ? l.length + hit * 10 : 0); if (c < score) { score = c; best = y; } }
    return best;
  };
  const aft = pick(.25 * l.length, half, .46 * l.length), fore = pick(.74 * l.length, .54 * l.length, .9 * l.length);
  return { aft: aft * k, aftR: radius(aft), fore: fore * k, foreR: radius(fore), ringR: s0.aftRadius, poke: Math.max(0, s0.poke), bodyR: l.maxBodyR };
}
