import type { Progress } from '@/core/contracts';

export const emptyProgress = (): Progress => ({ missions: {}, seenEquations: [] });

/** Best of both: most stars wins, ties keep the earlier flight. */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const missions = { ...a.missions };
  for (const [id, m] of Object.entries(b.missions)) {
    const mine = missions[id];
    if (!mine || m.stars > mine.stars || (m.stars === mine.stars && m.at < mine.at)) missions[id] = m;
  }
  return { missions, seenEquations: [...new Set([...a.seenEquations, ...b.seenEquations])] };
}

const canon = (p: Progress): string => JSON.stringify([
  Object.entries(p.missions).sort(([x], [y]) => (x < y ? -1 : 1)).map(([k, m]) => [k, m.stars, m.flightId, m.at]),
  [...p.seenEquations].sort(),
]);
export const sameProgress = (a: Progress, b: Progress): boolean => canon(a) === canon(b);
