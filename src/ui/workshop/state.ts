/** Undo history, the "since your last change" baseline, and optional modules other people own. */
import { create } from 'zustand';
import { get, set, useGame } from '@/core/store';
import type { DesignAnalysis, RocketDesign } from '@/core/types';
import type { IData } from '@/core/contracts';

interface BenchState { past: RocketDesign[]; future: RocketDesign[]; baseline: DesignAnalysis | null; settled: DesignAnalysis | null; savedAt: number; data: boolean }
export const useBench = create<BenchState>()(() => ({ past: [], future: [], baseline: null, settled: null, savedAt: 0, data: false }));

const GAP = 700; let last = 0; let travelling = false; let started = false;
/** Watches the design in the store. Safe to call more than once. */
export function startBench(): void {
  if (started) return; started = true; useBench.setState({ settled: get().analysis, savedAt: get().design.updatedAt });
  useGame.subscribe((s) => s.design, (d, before) => {
    if (travelling) return; const now = performance.now(); const b = useBench.getState();
    // a drag is one step: edits that follow each other quickly are folded together
    if (now - last > GAP || d.id !== before.id) useBench.setState({ past: [...b.past.slice(-79), before], future: [], baseline: d.id === before.id ? b.settled ?? get().analysis : null });
    last = now;
  });
  let t = 0; useGame.subscribe((s) => s.analysis, (a) => { clearTimeout(t); if (!useBench.getState().settled) useBench.setState({ settled: a }); t = window.setTimeout(() => useBench.setState({ settled: a }), GAP); });
}
function travel(d: RocketDesign): void { travelling = true; useBench.setState({ baseline: get().analysis }); set({ design: d }); travelling = false; last = 0; }
export function undo(): void { const { past, future } = useBench.getState(); const p = past[past.length - 1]; if (!p) return; const cur = get().design; useBench.setState({ past: past.slice(0, -1), future: [cur, ...future] }); travel(p); }
export function redo(): void { const { past, future } = useBench.getState(); const n = future[0]; if (!n) return; const cur = get().design; useBench.setState({ past: [...past, cur], future: future.slice(1) }); travel(n); }

/* ---------- lazy neighbours ---------- */
export const loadDb = async (): Promise<IData> => (await import('@/data')).db;
export async function loadStarters(): Promise<{ design: RocketDesign; name: string; blurb: string }[]> {
  const { STARTER_DESIGNS, STARTER_INFO } = await import('@/sim/starters'); return STARTER_DESIGNS.map((d) => ({ design: d, name: d.name, blurb: [STARTER_INFO[d.id]?.blurb, STARTER_INFO[d.id]?.lesson].filter(Boolean).join(' ') }));
}
export async function saveDesign(): Promise<void> { const d = get().design; await (await loadDb()).saveDesign(d); useBench.setState({ savedAt: d.updatedAt }); }
