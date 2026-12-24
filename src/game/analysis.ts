/** Keeps store.analysis in step with the design and the launch settings. */
import { get, set, useGame } from '@/core/store';
import { analyseDesign } from '@/sim';

let dirty = false, last = 0, timer = 0, cost = 0, since = 0;
export function recompute(): void {
  dirty = false; last = performance.now(); const s = get();
  try { const a = analyseDesign(s.design, s.launch); cost = performance.now() - last; last += cost; set({ analysis: a }); } catch (e) { console.warn('Analysis failed', e); }
}
/** once per frame in the workshop; a few times a second on foot, where the picture matters more than the number */
function schedule(): void {
  // a long flight in thin air takes a while to forecast: wait for the finger to pause, but never leave the numbers old for long
  const slow = cost > 24, now = performance.now(); if (dirty && !slow) return; if (!dirty) since = now; dirty = true; clearTimeout(timer);
  const gap = get().phase === 'field' ? 160 : 0, due = slow ? Math.min(130, Math.max(0, since + 900 - now)) : Math.max(0, last + gap - now);
  timer = window.setTimeout(() => { if (!dirty) return; let done = false; const f = (): void => { if (!done && dirty) { done = true; recompute(); } }; requestAnimationFrame(f); setTimeout(f, 100); }, due);
}
export function startAnalysis(): () => void {
  recompute(); const a = useGame.subscribe((s) => s.design, schedule), b = useGame.subscribe((s) => s.launch, (l, p) => { if (l.position !== p.position && l.site === p.site && l.weather === p.weather && l.tilt === p.tilt && l.azimuth === p.azimuth && l.railLength === p.railLength) return; schedule(); });
  return () => { a(); b(); clearTimeout(timer); dirty = false; };
}
/** make sure the numbers belong to the rocket on the bench right now */
export function freshAnalysis(): NonNullable<ReturnType<typeof get>['analysis']> { if (dirty || !get().analysis) recompute(); return get().analysis!; }
