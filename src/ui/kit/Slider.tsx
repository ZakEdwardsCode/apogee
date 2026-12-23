import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { EquationId } from '@/learn/ids';
import { useGame } from '@/core/store';
import { cx } from './controls';
import { openEquation, useEquationBus } from './eqbus';
import { colourOf, num, unitFor, type Quantity } from './format';
import { uiSound } from './sound';

export interface SliderProps {
  /** stable control path such as 'fins.span'; lets equations and tips point at this slider */
  id?: string;
  label: string;
  /** SI value and range; the unit shown follows `quantity` */
  value: number; min: number; max: number; step?: number; quantity: Quantity;
  onChange: (v: number) => void;
  /** pointer released / typed / key pressed */
  onCommit?: (v: number) => void;
  /** a green stretch of track: "around here usually works well" */
  sweet?: [number, number];
  /** physical limits set by other parts. The track beyond is hatched, the thumb stops there and `limitText` says why. */
  limitMin?: number; limitMax?: number; limitText?: string;
  hint?: ReactNode; eq?: EquationId; stage?: number;
  /** spread small numbers out */
  log?: boolean; disabled?: boolean; dp?: number;
  /** overrides the readout, e.g. "09:30" or "from the west" */
  display?: (v: number) => string;
}
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
function niceStep(raw: number): number { const p = 10 ** Math.floor(Math.log10(raw)); const m = raw / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; }

export function Slider(props: SliderProps): ReactNode {
  const { id, label, value, min, max, quantity, onChange, onCommit, sweet, limitText, hint, eq, stage, log, disabled, display } = props;
  const imperial = useGame((s) => s.settings.imperial); const showEq = useGame((s) => s.showEquations);
  const u = unitFor(quantity, max, imperial);
  const step = props.step ?? niceStep(((max - min) * Math.abs(u.mul)) / 250) / Math.abs(u.mul);
  const dp = props.dp ?? clamp(-Math.floor(Math.log10(step * Math.abs(u.mul)) + 1e-6), 0, 3);
  const lo = Math.max(min, props.limitMin ?? min), hi = Math.min(max, Math.max(lo, props.limitMax ?? max));
  const root = useRef<HTMLDivElement>(null), track = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState<string | null>(null); const [start, setStart] = useState<number | null>(null); const [bump, setBump] = useState(false);
  const drag = useRef<{ x: number; k: number } | null>(null); const fade = useRef(0); const live = useRef(value); live.current = value;

  const toK = (v: number): number => clamp(log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min), 0, 1);
  const fromK = (k: number): number => (log ? min * (max / min) ** k : min + k * (max - min));
  const put = useCallback((raw: number, fine = false, commit = false): void => {
    const s = fine ? step / 10 : step; let v = Math.round(raw / s) * s;
    const out = v > hi + s * 0.01 && hi < max || v < lo - s * 0.01 && lo > min; v = clamp(v, lo, hi); setBump(out);
    if (Math.abs(v - live.current) > s * 1e-3) { live.current = v; onChange(v); }
    if (commit) onCommit?.(v);
  }, [step, lo, hi, min, max, onChange, onCommit]);
  const begin = (): void => { clearTimeout(fade.current); setStart((s) => s ?? live.current); };
  const end = (): void => { clearTimeout(fade.current); fade.current = window.setTimeout(() => { setStart(null); setBump(false); }, 1600); };
  useEffect(() => () => clearTimeout(fade.current), []);

  const down = (e: PointerEvent<HTMLDivElement>): void => {
    if (disabled || e.button) return; const r = track.current!.getBoundingClientRect(); const k = clamp((e.clientX - r.left) / r.width, 0, 1); begin();
    const onThumb = Math.abs(k - toK(value)) * r.width < 16; drag.current = { x: e.clientX, k: onThumb ? toK(value) : k };
    e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.focus({ preventScroll: true }); if (!onThumb) put(fromK(k), e.shiftKey);
  };
  const move = (e: PointerEvent<HTMLDivElement>): void => {
    const d = drag.current; if (!d) return; const w = track.current!.getBoundingClientRect().width; d.k = clamp(d.k + ((e.clientX - d.x) / w) * (e.shiftKey ? 0.1 : 1), 0, 1); d.x = e.clientX; put(fromK(d.k), e.shiftKey);
  };
  const up = (): void => { if (!drag.current) return; drag.current = null; uiSound('slide'); onCommit?.(live.current); end(); };
  const key = (e: KeyboardEvent): void => {
    const m = e.shiftKey ? 0.1 : 1; const big = (max - min) / 10;
    const j: Record<string, number | undefined> = { ArrowRight: value + step * m, ArrowUp: value + step * m, ArrowLeft: value - step * m, ArrowDown: value - step * m, PageUp: value + big, PageDown: value - big, Home: lo, End: hi };
    const v = j[e.key]; if (v === undefined || disabled) return; e.preventDefault(); e.stopPropagation(); begin(); put(v, e.shiftKey, true); end();
  };
  // wheel only while focused, so scrolling the panel never changes a value by accident
  useEffect(() => {
    const el = track.current?.parentElement; if (!el) return;
    const w = (e: WheelEvent): void => { if (disabled || document.activeElement !== el) return; e.preventDefault(); begin(); put(live.current - Math.sign(e.deltaY || e.deltaX) * step * (e.shiftKey ? 0.1 : 1), e.shiftKey, true); end(); };
    el.addEventListener('wheel', w, { passive: false }); return () => el.removeEventListener('wheel', w);
  });
  const focus = useEquationBus((s) => (id && s.focus?.control === id ? s.focus.nonce : 0));
  useEffect(() => {
    if (!focus || !root.current) return; const el = root.current; const t = setTimeout(() => {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.querySelector<HTMLElement>('[role=slider]')?.focus({ preventScroll: true }); el.classList.remove('is-flash'); void el.offsetWidth; el.classList.add('is-flash');
    }, 60); return () => clearTimeout(t);
  }, [focus]);

  const show = (v: number): string => num(v * u.mul + u.add, dp);
  const parse = (): void => {
    if (text === null) return; const m = text.replace(/,/g, '').replace('−', '-').match(/-?\d*\.?\d+/); setText(null);
    if (m) { begin(); const v = (parseFloat(m[0]) - u.add) / u.mul; put(v, true, true); end(); }
  };
  const over = value > hi * (1 + 1e-6) || value < lo * (1 - 1e-6) - 1e-12;
  const delta = start !== null && Math.abs(value - start) > step * 0.05 ? (value - start) * u.mul : null;
  const c = colourOf(quantity); const pct = (k: number): string => `${k * 100}%`;
  return (
    <div ref={root} className={cx('ak-slider', disabled && 'is-off', (bump || over) && 'is-limit')} data-control={id}>
      <div className="ak-slider-top">
        {eq && showEq ? <button type="button" className="ak-slider-eq" onClick={(e) => openEquation(eq, { stage, anchor: e.currentTarget })} aria-label={`${label}: show the equation`}>{label}<sup className="ak-f">ƒ</sup></button> : <span className="ak-slider-label">{label}</span>}
        {delta !== null && !display && <span className="ak-delta" aria-hidden="true">{delta > 0 ? '+' : ''}{num(delta, dp)}</span>}
        {display ? <span className="ak-slider-read">{display(value)}</span> : (
          <label className="ak-num"><input ref={input} inputMode="decimal" disabled={disabled} aria-label={`${label}, ${u.unit || 'value'}`} value={text ?? show(value)} size={Math.max(3, (text ?? show(value)).length)}
            onFocus={(e) => { setText(show(value)); const t = e.currentTarget; requestAnimationFrame(() => t.select()); }} onChange={(e) => setText(e.target.value)} onBlur={parse}
            onKeyDown={(e) => { if (e.key === 'Enter') { parse(); e.currentTarget.blur(); } else if (e.key === 'Escape') { setText(null); requestAnimationFrame(() => input.current?.blur()); } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setText(null); key(e); } }} /><span>{u.unit}</span></label>)}
      </div>
      <div className="ak-hit" role="slider" tabIndex={disabled ? -1 : 0} aria-label={label} aria-valuemin={lo} aria-valuemax={hi} aria-valuenow={value} aria-valuetext={display ? display(value) : `${show(value)} ${u.unit}`} aria-disabled={disabled}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key} style={{ '--k': pct(toK(value)), '--c': c.fill } as CSSProperties}>
        <div ref={track} className="ak-track">
          {sweet && <span className="ak-sweet" style={{ left: pct(toK(sweet[0])), right: pct(1 - toK(sweet[1])) }} />}
          {hi < max && <span className="ak-nogo" style={{ left: pct(toK(hi)), right: 0 }} />}{lo > min && <span className="ak-nogo" style={{ left: 0, right: pct(1 - toK(lo)) }} />}
          <span className="ak-fill" />{start !== null && delta !== null && <span className="ak-ghost" style={{ left: pct(toK(start)) }} />}<span className="ak-thumb" />
        </div>
      </div>
      {(bump || over) && limitText ? <p className="ak-hint is-warn" role="status">{limitText}</p> : hint ? <p className="ak-hint">{hint}</p> : null}
    </div>
  );
}
