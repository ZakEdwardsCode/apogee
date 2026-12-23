/** Small pieces shared by the on-foot, countdown and in-flight overlays. */
import type { CSSProperties, ReactNode } from 'react';
import { useGame } from '@/core/store';
import { cx } from '@/ui/kit';
import { unitFor } from '@/ui/kit/format';

/** A number whose box never changes width: digits are tabular and room is reserved for `ch` characters plus the unit. `end` lines it up on the right. */
export function Num({ v, unit, ch, dp = 0, end, className }: { v: number; unit?: string; ch: number; dp?: number; end?: boolean; className?: string }): ReactNode {
  const n = Number.isFinite(v) ? v : 0;
  const s = Math.abs(n).toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  return <span className={cx('af-num', end && 'is-end', className)}><b style={end ? { minWidth: `${ch}ch` } : undefined}>{n < 0 && /[1-9]/.test(s) ? '−' : ''}{s}</b>{unit && <small>{unit}</small>}{!end && <i aria-hidden="true" style={{ '--ch': Math.max(0, ch - s.length - (n < 0 ? 1 : 0)) } as CSSProperties} />}</span>;
}
export interface Live { v: number; unit: string; dp: number }
/** Height for a live display: whole metres until 10 km, then hundredths of a kilometre (same width). */
export function liveAltitude(h: number, imperial: boolean): Live {
  if (imperial) return Math.abs(h) < 30480 ? { v: h * 3.28084, unit: 'ft', dp: 0 } : { v: h * 6.21371e-4, unit: 'mi', dp: 1 };
  return Math.abs(h) < 10_000 ? { v: h, unit: 'm', dp: 0 } : { v: h / 1000, unit: 'km', dp: Math.abs(h) < 100_000 ? 2 : 1 };
}
export function useScale(): (q: 'speed' | 'force' | 'altitude', ref?: number) => { mul: number; unit: string } {
  const imperial = useGame((s) => s.settings.imperial);
  return (q, ref = 1) => unitFor(q, ref, imperial);
}
export const signedClock = (t: number): string => `${t < 0 ? 'T−' : 'T+'}${String(Math.floor(Math.abs(t) / 60)).padStart(2, '0')}:${(Math.abs(t) % 60).toFixed(1).padStart(4, '0')}`;
export const wrap = (a: number): number => ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
