/** Keeps store.analysis in step with the design and the launch settings. */
import { get, set, useGame } from '@/core/store';
import { analyseDesign } from '@/sim';

let dirty = false, last = 0, timer = 0;
export function recompute(): void {
  dirty = false; last = performance.now(); const s = get();
  try { set({ analysis: analyseDesign(s.design, s.launch) }); } catch (e) { console.warn('Analysis failed', e); }
}
/** once per frame in the workshop; a few times a second on foot, where the picture matters more than the number */
function schedule(): void {
  if (dirty) return; dirty = true; const gap = get().phase === 'field' ? 160 : 0, due = Math.max(0, last + gap - performance.now()); clearTimeout(timer);
  timer = window.setTimeout(() => { if (!dirty) return; let done = false; const f = (): void => { if (!done && dirty) { done = true; recompute(); } }; requestAnimationFrame(f); setTimeout(f, 100); }, due);
}
export function startAnalysis(): () => void {
  recompute(); const a = useGame.subscribe((s) => s.design, schedule), b = useGame.subscribe((s) => s.launch, (l, p) => { if (l.position !== p.position && l.site === p.site && l.weather === p.weather && l.tilt === p.tilt && l.azimuth === p.azimuth && l.railLength === p.railLength) return; schedule(); });
  return () => { a(); b(); clearTimeout(timer); dirty = false; };
}
/** make sure the numbers belong to the rocket on the bench right now */
export function freshAnalysis(): NonNullable<ReturnType<typeof get>['analysis']> { if (dirty || !get().analysis) recompute(); return get().analysis!; }
