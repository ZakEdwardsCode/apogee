/** Tiny store that lets any number open its equation without importing the (lazy, heavy) equation card. */
import { create } from 'zustand';
import type { EquationId } from '@/learn/ids';
import type { PartRef } from '@/core/types';
import type { FlightRecord } from '@/core/types';
import { set } from '@/core/store';

export interface EquationTarget {
  id: EquationId;
  /** which stage the number belongs to (default 0) */
  stage?: number;
  /** explain a saved flight instead of the live state */
  flight?: FlightRecord | null;
  /** force where the numbers come from; default follows the phase */
  mode?: 'build' | 'flight' | 'results';
  /** screen box the card should sit next to */
  anchor?: { left: number; top: number; right: number; bottom: number } | null;
}
export const useEquationBus = create<{ open: EquationTarget | null; focus: { control: string; nonce: number } | null }>()(() => ({ open: null, focus: null }));

export function openEquation(id: EquationId, opts: Omit<EquationTarget, 'id' | 'anchor'> & { anchor?: Element | EquationTarget['anchor'] } = {}): void {
  const a = opts.anchor; const r = a instanceof Element ? a.getBoundingClientRect() : a;
  useEquationBus.setState({ open: { ...opts, id, anchor: r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null } });
}
export const closeEquation = (): void => useEquationBus.setState({ open: null });

/** Selects the part and flashes the slider whose `id` is `control` (e.g. 'fins.span'). */
let nonce = 0;
export function focusControl(control: string, part?: PartRef): void {
  if (part) set({ selected: part });
  useEquationBus.setState({ focus: { control, nonce: ++nonce } });
}
