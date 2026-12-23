import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useGame } from '@/core/store';
import { cx } from './controls';
import { num, unitFor, type Quantity } from './format';

export interface Series { id: string; label: string; x: ArrayLike<number>; y: ArrayLike<number>; /** a mark colour: use quantityColour(...).fill */ colour: string; /** second channel when two series sit close in hue */ dash?: boolean; /** ~10% wash below the line */ area?: boolean }
export interface ChartEvent { x: number; label: string; /** shown bigger/firmer */ major?: boolean }
export interface RefLine { y: number; label: string; tone?: 'plain' | 'bad' }
export interface LineChartProps {
  title?: string; series: Series[]; xQuantity?: Quantity; yQuantity: Quantity; xLabel?: string;
  height?: number; events?: ChartEvent[]; refLines?: RefLine[];
  /** your rocket's current point */ point?: { x: number; y: number; label: string } | null;
  yMin?: number; yMax?: number; xMin?: number; xMax?: number;
  /** controlled crosshair (share one between charts); undefined = the chart keeps its own */
  cursor?: number | null; onCursor?: (x: number | null) => void; /** click/drag, e.g. to scrub a replay */ onPick?: (x: number) => void;
  /** no axes or labels: a sparkline */ bare?: boolean; /** offer the numbers as a table (default true unless bare) */ table?: boolean; className?: string;
}

const nice = (span: number, n: number): number => { const r = span / Math.max(1, n); const p = 10 ** Math.floor(Math.log10(r)); const m = r / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; };
function ticks(a: number, b: number, n: number): number[] { const s = nice(b - a || 1, n); const out: number[] = []; for (let v = Math.ceil(a / s - 1e-9) * s; v <= b + s * 1e-6; v += s) out.push(Math.abs(v) < s * 1e-9 ? 0 : v); return out; }
function indexAt(x: ArrayLike<number>, v: number): number { let a = 0, b = x.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (x[m] <= v) a = m; else b = m; } return v - x[a] < x[b] - v ? a : b; }
/** keeps the peaks: first, lowest, highest and last sample of every pixel column */
function thin(x: ArrayLike<number>, y: ArrayLike<number>, px: (v: number) => number, py: (v: number) => number): string {
  let d = ''; let col = -1e9; let lo = 0, hi = 0, last = 0; const add = (i: number): void => { d += `${d ? 'L' : 'M'}${px(x[i]).toFixed(1)} ${py(y[i]).toFixed(1)}`; };
  for (let i = 0; i < x.length; i++) {
    if (!Number.isFinite(y[i])) continue; const c = Math.floor(px(x[i]));
    if (c !== col) { if (col > -1e8) { const [a, b] = lo < hi ? [lo, hi] : [hi, lo]; add(a); if (b !== a) add(b); if (last !== b) add(last); } col = c; lo = hi = i; add(i); }
    if (y[i] < y[lo]) lo = i; if (y[i] > y[hi]) hi = i; last = i;
  }
  if (last) add(last); return d;
}

export function LineChart(p: LineChartProps): ReactNode {
  const { title, series, xQuantity = 'time', yQuantity, xLabel, height = 200, events = [], refLines = [], point, bare, onPick, className } = p;
  const imperial = useGame((s) => s.settings.imperial); const box = useRef<HTMLDivElement>(null); const [w, setW] = useState(0); const [own, setOwn] = useState<number | null>(null); const [tableOn, setTable] = useState(false); const id = useId();
  useLayoutEffect(() => { const el = box.current; if (!el) return; const o = new ResizeObserver(() => setW(el.clientWidth)); o.observe(el); setW(el.clientWidth); return () => o.disconnect(); }, []);
  const cursor = p.cursor !== undefined ? p.cursor : own; const setCursor = (v: number | null): void => { setOwn(v); p.onCursor?.(v); };

  const m = useMemo(() => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const s of series) { for (let i = 0; i < s.x.length; i++) { const a = s.x[i], b = s.y[i]; if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < y0) y0 = b; if (b > y1) y1 = b; } }
    for (const r of refLines) { y0 = Math.min(y0, r.y); y1 = Math.max(y1, r.y); } if (point) { y1 = Math.max(y1, point.y); y0 = Math.min(y0, point.y); x1 = Math.max(x1, point.x); }
    if (!Number.isFinite(x0)) { x0 = 0; x1 = 1; } if (!Number.isFinite(y0)) { y0 = 0; y1 = 1; }
    if (y0 > 0) y0 = 0; if (y1 < 0) y1 = 0; x0 = p.xMin ?? x0; x1 = p.xMax ?? x1; y0 = p.yMin ?? y0; y1 = p.yMax ?? y1; if (x1 <= x0) x1 = x0 + 1; if (y1 <= y0) y1 = y0 + 1;
    const ux = unitFor(xQuantity, Math.max(Math.abs(x0), Math.abs(x1)), imperial), uy = unitFor(yQuantity, Math.max(Math.abs(y0), Math.abs(y1)), imperial);
    if (!bare) { const s = nice((y1 - y0) * uy.mul, Math.max(2, height / 46)) / uy.mul; if (p.yMax === undefined) y1 = Math.ceil(y1 / s - 1e-6) * s; if (p.yMin === undefined) y0 = Math.floor(y0 / s + 1e-6) * s; }
    return { x0, x1, y0, y1, ux, uy };
  }, [series, refLines, point, p.xMin, p.xMax, p.yMin, p.yMax, imperial, bare, height, xQuantity, yQuantity]);

  const { x0, x1, y0, y1, ux, uy } = m;
  const yt = bare ? [] : ticks(y0 * uy.mul, y1 * uy.mul, Math.max(2, height / 46)); const tdp = (v: number[]): number => { const s = v.length > 1 ? v[1] - v[0] : 1; return s >= 1 && Number.isInteger(+s.toFixed(6)) ? 0 : Math.min(4, Math.max(1, -Math.floor(Math.log10(s) + 1e-9) + (/[^0]5/.test(String(+s.toPrecision(3))) ? 1 : 0))); };
  const ydp = tdp(yt); const ylab = yt.map((v) => num(v, ydp)); const L = bare ? 2 : 14 + Math.max(...ylab.map((s) => s.length), 1) * 7.4, R = bare ? 2 : 14;
  const iw = Math.max(10, w - L - R); const px = (v: number): number => L + ((v - x0) / (x1 - x0)) * iw;
  // event labels: greedy two-row layout; those that do not fit keep their tick and appear in the readout
  const rows = [-1e9, -1e9]; const ev = bare ? [] : [...events].filter((e) => e.x >= x0 && e.x <= x1).sort((a, b) => a.x - b.x).map((e) => { const half = e.label.length * 3.4 + 5; const c = Math.min(L + iw - half + R - 2, Math.max(L + half - 4, px(e.x))); const r = rows.findIndex((q) => c - half > q); if (r >= 0) rows[r] = c + half; return { ...e, c, r }; });
  const T = bare ? 3 : ev.some((e) => e.r === 1) ? 38 : ev.length ? 22 : 10, B = bare ? 3 : 26; const ih = height - T - B; const py = (v: number): number => T + (1 - (v - y0) / (y1 - y0)) * ih;
  const xt = bare ? [] : ticks(x0 * ux.mul, x1 * ux.mul, Math.max(2, iw / 78)); const xdp = tdp(xt);
  const paths = useMemo(() => (w ? series.map((s) => ({ s, d: thin(s.x, s.y, px, py) })) : []), [series, w, x0, x1, y0, y1, T, L, height]);

  const at = (e: PointerEvent): number => { const r = box.current!.getBoundingClientRect(); return Math.min(x1, Math.max(x0, x0 + (((e.clientX - r.left) * (w / (r.width || 1)) - L) / iw) * (x1 - x0))); };
  const hits = cursor == null ? [] : series.map((s) => { const i = indexAt(s.x, cursor); return { s, x: s.x[i], y: s.y[i] }; });
  const snap = hits[0]?.x ?? cursor; const near = cursor == null ? undefined : events.find((e) => Math.abs(px(e.x) - px(snap!)) < 7);
  const key = (e: KeyboardEvent): void => { const n = e.shiftKey ? 0.1 : 0.02; const c = cursor ?? x0; const v = e.key === 'ArrowRight' ? c + (x1 - x0) * n : e.key === 'ArrowLeft' ? c - (x1 - x0) * n : e.key === 'Home' ? x0 : e.key === 'End' ? x1 : null; if (v === null) return; e.preventDefault(); const k = Math.min(x1, Math.max(x0, v)); setCursor(k); onPick?.(k); };
  const uxs = ux.unit ? ` ${ux.unit}` : '', uys = uy.unit ? (uy.unit === '%' || uy.unit === '°' ? uy.unit : ` ${uy.unit}`) : ''; const yv = (v: number): string => num(v * uy.mul + uy.add) + uys;
  const showTable = !bare && p.table !== false; const tipLeft = snap != null && px(snap) > w * 0.6;
  return (
    <figure className={cx('ak-chart', bare && 'is-bare', className)}>
      {!bare && (title || showTable) && <figcaption>{title && <b>{title}</b>}{uy.unit && <span className="ak-chart-unit">{uy.unit}</span>}
        {series.length > 1 && <span className="ak-legend">{series.map((s) => <span key={s.id}><svg width="18" height="8" aria-hidden="true"><path d="M1 4h16" stroke={s.colour} strokeWidth="2.500" strokeLinecap="round" strokeDasharray={s.dash ? '5 4' : undefined} /></svg>{s.label}</span>)}</span>}
        {showTable && <button type="button" className="ak-chart-table" aria-pressed={tableOn} onClick={() => setTable(!tableOn)}>{tableOn ? 'Chart' : 'Table'}</button>}</figcaption>}
      <div ref={box} className="ak-plot" style={{ height }} hidden={tableOn}>
        {w > 0 && <svg width={w} height={height} role="img" aria-labelledby={id} tabIndex={bare ? -1 : 0} onKeyDown={key}
          onPointerMove={(e) => { if (bare) return; const v = at(e); setCursor(v); if (e.buttons && onPick) onPick(v); }} onPointerDown={(e) => { if (bare) return; const v = at(e); setCursor(v); onPick?.(v); }} onPointerLeave={() => { if (p.cursor === undefined || p.onCursor) setCursor(null); }}>
          <title id={id}>{title ?? series.map((s) => s.label).join(', ')}</title>
          {yt.map((v, i) => { const y = py(v / uy.mul); return <g key={v}><line x1={L} x2={L + iw} y1={y} y2={y} className={v === 0 ? 'ak-axis' : 'ak-grid'} /><text x={L - 7} y={y + 4} textAnchor="end">{ylab[i]}</text></g>; })}
          {xt.map((v, i) => <text key={v} x={px(v / ux.mul)} y={height - 8} textAnchor={i === xt.length - 1 && px(v / ux.mul) > L + iw - 20 ? 'end' : 'middle'}>{num(v, xdp)}{i === xt.length - 1 ? (xLabel ? ` ${xLabel}` : uxs) : ''}</text>)}
          {ev.map((e, i) => <g key={i} className={cx('ak-ev', e.major && 'is-major')}><line x1={px(e.x)} x2={px(e.x)} y1={T - 3} y2={T + ih} />{e.r >= 0 && <text x={e.c} y={T - 8 - e.r * 15} textAnchor="middle">{e.label}</text>}</g>)}
          {paths.map(({ s, d }) => <g key={s.id}>{s.area && d && <path d={`${d}L${px(s.x[s.x.length - 1]).toFixed(1)} ${py(Math.max(0, y0))}L${px(s.x[0]).toFixed(1)} ${py(Math.max(0, y0))}Z`} fill={s.colour} opacity={0.11} />}<path d={d} fill="none" stroke={s.colour} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dash ? '6 5' : undefined} /></g>)}
          {refLines.map((r) => <g key={r.label} className={cx('ak-ref', r.tone === 'bad' && 'is-bad')}><line x1={L} x2={L + iw} y1={py(r.y)} y2={py(r.y)} /><text x={L + iw - 2} y={py(r.y) + (py(r.y) < T + 16 ? 15 : -6)} textAnchor="end">{r.label} {yv(r.y)}</text></g>)}
          {point && <g className="ak-point"><circle cx={px(point.x)} cy={py(point.y)} r={5.5} /><text x={px(point.x) + (px(point.x) > w * 0.65 ? -10 : 10)} y={py(point.y) - 9} textAnchor={px(point.x) > w * 0.65 ? 'end' : 'start'}>{point.label}</text></g>}
          {!bare && snap != null && <g className="ak-cross"><line x1={px(snap)} x2={px(snap)} y1={T} y2={T + ih} />{hits.map((h) => <circle key={h.s.id} cx={px(h.x)} cy={py(h.y)} r={4.5} fill={h.s.colour} />)}</g>}
        </svg>}
        {!bare && snap != null && w > 0 && <div className="ak-readout" style={tipLeft ? { right: w - px(snap) + 10, top: T } : { left: px(snap) + 10, top: T }}>
          <span>{xLabel && !ux.unit ? `${xLabel} ` : ''}{num(snap * ux.mul + ux.add)}{uxs}{near && ` · ${near.label}`}</span>{hits.map((h) => <div key={h.s.id}><i style={{ background: h.s.colour }} /><b>{yv(h.y)}</b>{series.length > 1 && <span>{h.s.label}</span>}</div>)}</div>}
      </div>
      {tableOn && <div className="ak-table-wrap" style={{ maxHeight: height }} tabIndex={0}><table><thead><tr><th>{xLabel ?? 'Time'}{uxs && ` (${ux.unit})`}</th>{series.map((s) => <th key={s.id}>{s.label}{uy.unit && ` (${uy.unit})`}</th>)}</tr></thead>
        <tbody>{Array.from({ length: 25 }, (_, i) => x0 + ((x1 - x0) * i) / 24).map((x) => <tr key={x}><td>{num(x * ux.mul + ux.add)}</td>{series.map((s) => <td key={s.id}>{num(s.y[indexAt(s.x, x)] * uy.mul + uy.add)}</td>)}</tr>)}</tbody></table>
        {(events.length > 0 || refLines.length > 0) && <p className="ak-hint">{[...events.map((e) => `${e.label} at ${num(e.x * ux.mul)}${uxs}`), ...refLines.map((r) => `${r.label} ${yv(r.y)}`)].join('. ')}.</p>}</div>}
    </figure>
  );
}
