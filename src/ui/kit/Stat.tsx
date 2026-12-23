import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { EquationId } from '@/learn/ids';
import type { FlightRecord } from '@/core/types';
import { useGame } from '@/core/store';
import { cx } from './controls';
import { openEquation } from './eqbus';
import { colourOf, format, quantityColour, type ColourKey, type Quantity } from './format';

/** Eases a number towards its target; jumps when motion is reduced or `live` data already changes every frame. */
export function useTween(target: number, ms = 380): number {
  const reduced = useGame((s) => s.settings.reducedMotion) || (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [v, setV] = useState(target); const cur = useRef(target);
  useEffect(() => {
    const a = cur.current; if (reduced || ms <= 0 || !Number.isFinite(a) || !Number.isFinite(target) || a === target) { cur.current = target; setV(target); return; }
    let id = 0; const t0 = performance.now();
    const f = (t: number): void => { const k = Math.min(1, (t - t0) / ms); cur.current = a + (target - a) * (1 - (1 - k) ** 3); setV(cur.current); if (k < 1) id = requestAnimationFrame(f); };
    id = requestAnimationFrame(f); return () => cancelAnimationFrame(id);
  }, [target, ms, reduced]);
  return v;
}

export interface StatProps {
  label: string; value: number | null | undefined; quantity: Quantity;
  /** makes the number tappable: opens that equation with live values */
  eq?: EquationId; stage?: number; /** explain a saved flight instead of the live game */ flight?: FlightRecord | null;
  size?: 's' | 'm' | 'l' | 'xl';
  /** earlier value; shows a small "+12 m" beside the number */
  baseline?: number | null; /** which direction is good news, for tinting the delta */ goodWhen?: 'up' | 'down' | null;
  colour?: ColourKey; dp?: number; /** 'live' = no easing (HUD numbers fed 15 times a second) */ live?: boolean;
  /** text straight over the picture: white with a soft shadow */ onPicture?: boolean;
  note?: ReactNode; /** replaces the number */ children?: ReactNode; className?: string;
}
export function Stat({ label, value, quantity, eq, stage, flight, size = 'm', baseline, goodWhen, colour, dp, live, onPicture, note, children, className }: StatProps): ReactNode {
  const imperial = useGame((s) => s.settings.imperial); const showEq = useGame((s) => s.showEquations);
  const t = useTween(value ?? NaN, live ? 0 : 380);
  const f = format(value == null ? null : t, quantity, { imperial, dp, ref: value ?? undefined });
  const d = baseline != null && value != null ? value - baseline : 0; const shown = Math.abs(d) > Math.max(1e-9, Math.abs(value ?? 0) * 0.002);
  const df = shown ? format(d, quantity, { imperial, signed: true, ref: value ?? undefined, dp }) : null;
  const c = colour ? quantityColour(colour) : colourOf(quantity);
  const body = (
    <>
      <span className="ak-stat-label"><i style={{ background: c.fill }} aria-hidden="true" />{label}{eq && <sup className={cx('ak-f', !showEq && 'is-hidden')} aria-hidden="true">ƒ</sup>}</span>
      <span className="ak-stat-value">{children ?? <>{f.unit === 'Mach' && <small className="ak-pre">Mach</small>}<b>{f.value}</b>{f.unit && f.unit !== 'Mach' && <small>{f.unit}</small>}</>}
        {df && !children && <em className={cx('ak-stat-delta', goodWhen && ((d > 0) === (goodWhen === 'up') ? 'is-good' : 'is-poor'))}>{df.text}</em>}</span>
      {note && <span className="ak-stat-note">{note}</span>}
    </>
  );
  const cl = cx('ak-stat', `ak-stat-${size}`, onPicture && 'on-picture', className); const style = { '--c': c.fill } as CSSProperties;
  return eq
    ? <button type="button" className={cl} style={style} title="Tap to see where this number comes from" onClick={(e) => openEquation(eq, { stage, flight, anchor: e.currentTarget })}>{body}</button>
    : <div className={cl} style={style}>{body}</div>;
}
