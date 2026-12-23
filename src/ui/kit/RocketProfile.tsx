/** Live side view of a RocketDesign as SVG. Shared by the workshop rail, template gallery, equations and logbook. */
import { useId, useMemo, type KeyboardEvent, type ReactNode } from 'react';
import type { FinDesign, NoseDesign, NoseShape, PartRef, RocketDesign } from '@/core/types';

/** radius fraction (0..1) at x (0 = tip .. 1 = base) */
export function noseRadius(shape: NoseShape, x: number, param = 0.5, slenderness = 4): number {
  const k = Math.min(1, Math.max(0, x));
  switch (shape) {
    case 'conical': return k;
    case 'ogive': { const L = slenderness * 2; const rho = (1 + L * L) / 2; return Math.sqrt(Math.max(0, rho * rho - (L - k * L) ** 2)) + 1 - rho; }
    case 'elliptical': return Math.sqrt(Math.max(0, 1 - (1 - k) ** 2));
    case 'parabolic': return 2 * k - k * k;
    case 'power': return k ** Math.max(0.2, Math.min(1, param));
    case 'haack': { const t = Math.acos(1 - 2 * k); return Math.sqrt(Math.max(0, (t - Math.sin(2 * t) / 2 + param * Math.sin(t) ** 3) / Math.PI)); }
  }
}
const N = (v: number): string => (Math.round(v * 1e5) / 1e5).toString();
/** outline in metres, tip up at y = 0, base at y = length (SVG axes) */
export function nosePath(n: Pick<NoseDesign, 'shape' | 'length' | 'param'>, r: number, cx = 0, top = 0): string {
  const right: string[] = [], left: string[] = []; const s = n.length / (2 * r || 1);
  for (let i = 0; i <= 26; i++) { const k = (i / 26) ** 1.7; const x = noseRadius(n.shape, k, n.param, s) * r; right.push(`${N(cx + x)} ${N(top + k * n.length)}`); left.unshift(`${N(cx - x)} ${N(top + k * n.length)}`); }
  return `M${right.join('L')}L${left.join('L')}Z`;
}
/** one fin seen flat, root on x = 0 pointing right, top of root chord at y = 0 */
export function finPath(f: Pick<FinDesign, 'planform' | 'rootChord' | 'tipChord' | 'span' | 'sweep'>): string {
  const { rootChord: c, tipChord: t, span: s, sweep: w } = f;
  if (f.planform === 'elliptical') return `M0 0C${N(s * 0.75)} ${N(c * 0.05)} ${N(s)} ${N(c * 0.3)} ${N(s)} ${N(c * 0.55)}C${N(s)} ${N(c * 0.8)} ${N(s * 0.6)} ${N(c)} 0 ${N(c)}Z`;
  if (f.planform === 'delta') return `M0 0L${N(s)} ${N(c)}L0 ${N(c)}Z`;
  if (f.planform === 'grid') return `M0 ${N(c * 0.35)}H${N(s)}V${N(c * 0.6)}H0Z`;
  return `M0 0L${N(s)} ${N(w)}L${N(s)} ${N(w + t)}L0 ${N(c)}Z`;
}

export interface ProfileSection { part: PartRef; y0: number; y1: number }
/** heights measured from the aft plane of the full stack */
export function rocketLayout(d: RocketDesign): { length: number; radius: number; finSpan: number; sections: ProfileSection[] } {
  const out: ProfileSection[] = []; let y = 0, r = 0, span = 0;
  d.stages.forEach((s, i) => {
    if (s.boatTail) { out.push({ part: { kind: 'boatTail', stage: i }, y0: y, y1: y + s.boatTail.length }); y += s.boatTail.length; }
    out.push({ part: { kind: 'body', stage: i }, y0: y, y1: y + s.body.length }); y += s.body.length; r = Math.max(r, s.body.diameter / 2);
    if (s.fins) span = Math.max(span, s.body.diameter / 2 + s.fins.span);
    if (i < d.stages.length - 1) { out.push({ part: { kind: 'adapter', stage: i }, y0: y, y1: y + s.adapterLength }); y += s.adapterLength; }
  });
  if (d.payload.type !== 'none') { out.push({ part: { kind: 'payload' }, y0: y - d.payload.length, y1: y }); }
  out.push({ part: { kind: 'nose' }, y0: y, y1: y + d.nose.length }); y += d.nose.length;
  return { length: y, radius: r, finSpan: Math.max(span, r), sections: out };
}
export const samePart = (a: PartRef | null | undefined, b: PartRef | null | undefined): boolean => !!a && !!b && a.kind === b.kind && (a.stage ?? 0) === (b.stage ?? 0);

export interface RocketProfileProps {
  design: RocketDesign; width?: number | string; height?: number | string; className?: string;
  /** lie it on its side, nose to the right */ horizontal?: boolean;
  /** widen the diameter so a slim rocket still reads at thumbnail size (1 = true scale) */ fat?: number;
  onPick?: (p: PartRef) => void; onHover?: (p: PartRef | null) => void; selected?: PartRef | null; hovered?: PartRef | null;
  /** draw the balance point and the pressure point (metres from the aft plane) */ cg?: number; cp?: number; title?: string;
}
export function RocketProfile({ design: d, width = '100%', height = '100%', className, horizontal, fat = 1, onPick, onHover, selected, hovered, cg, cp, title }: RocketProfileProps): ReactNode {
  const id = useId(); const g = useMemo(() => rocketLayout(d), [d]);
  const H = g.length, W = g.finSpan * fat; const pad = H * 0.025; const Y = (y: number): number => H - y; const tail = H * 0.02;
  const cls = (p: PartRef): string => `ak-pp${samePart(selected, p) ? ' is-sel' : ''}${samePart(hovered, p) ? ' is-hov' : ''}`;
  const hit = (p: PartRef, label: string): object => (onPick ? { onClick: (e: { stopPropagation: () => void }) => { e.stopPropagation(); onPick(p); }, onPointerEnter: () => onHover?.(p), onPointerLeave: () => onHover?.(null), role: 'button', tabIndex: -1, 'aria-label': label, style: { cursor: 'pointer' }, onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter') onPick(p); } } : {});
  let y = 0; const top = d.stages[d.stages.length - 1]; const sw = H * 0.0035;
  const body = d.stages.map((s, i) => {
    const bt = s.boatTail; const r = (s.body.diameter / 2) * fat, ya = y, y0 = y + (bt?.length ?? 0), y1 = y0 + s.body.length; y = y1; const f = s.fins; const fin = s.body.finish; const next = d.stages[i + 1]; const ad = next ? s.adapterLength : 0; y += ad;
    const h = s.body.length; const by = Y(y1); const clip = `${id}c${i}`; const m = s.motor; const ml = Math.min(h, m.grainCount * m.grainLength); const exit = Math.min(r * 0.8, (m.throat / 2) * Math.sqrt(m.expansion) * fat);
    const pt = `M${-r} ${by}H${r}V${Y(y0)}H${-r}Z`;
    const A = fin.accent;
    return (
      <g key={s.id}>
        <g className={cls({ kind: 'motor', stage: i })} {...hit({ kind: 'motor', stage: i }, 'Motor')}><path d={`M${-exit * 0.55} ${Y(ya) - tail * 0.2}H${exit * 0.55}L${exit} ${Y(ya) + tail}H${-exit}Z`} fill="#4a5878" /></g>
        {f && <g className={cls({ kind: 'fins', stage: i })} {...hit({ kind: 'fins', stage: i }, 'Fins')} fill={f.colour}>
          {[1, -1].map((k) => <path key={k} d={finPath(f)} transform={`translate(${k * r * 0.99} ${Y(y0 + f.offset + f.rootChord)}) scale(${k * fat} 1)`} />)}</g>}
        <g className={cls({ kind: 'body', stage: i })} {...hit({ kind: 'body', stage: i }, 'Body')}>
          <clipPath id={clip}><path d={pt} /></clipPath><path d={pt} fill={fin.base} />
          <g clipPath={`url(#${clip})`} fill={A}>
            {fin.pattern === 'bands' && <><rect x={-r} width={2 * r} y={by + h * 0.06} height={h * 0.07} /><rect x={-r} width={2 * r} y={by + h * 0.17} height={h * 0.025} /><rect x={-r} width={2 * r} y={by + h * 0.8} height={h * 0.05} /></>}
            {fin.pattern === 'stripes' && <><rect x={-r * 0.55} width={r * 0.3} y={by} height={h} /><rect x={r * 0.25} width={r * 0.3} y={by} height={h} /></>}
            {fin.pattern === 'split' && <rect x={0} width={r} y={by} height={h} />}
            {fin.pattern === 'spiral' && Array.from({ length: 8 }, (_, k) => <path key={k} d={`M${-r} ${by + (h * k) / 6}L${r} ${by + (h * k) / 6 - h * 0.1}v${h * 0.06}L${-r} ${by + (h * k) / 6 + h * 0.06}Z`} />)}
            {fin.pattern === 'checker' && Array.from({ length: 6 }, (_, k) => <rect key={k} x={k % 2 ? -r : 0} width={r} y={by + r * k} height={r} />)}
            {fin.pattern === 'flames' && <path d={`M${-r} ${by + h}V${by + h * 0.55}Q${-r * 0.6} ${by + h * 0.75} ${-r * 0.4} ${by + h * 0.45}Q0 ${by + h * 0.8} ${r * 0.15} ${by + h * 0.35}Q${r * 0.5} ${by + h * 0.75} ${r} ${by + h * 0.5}V${by + h}Z`} />}
            <rect x={r * 0.45} width={r * 0.55} y={by} height={h} fill="#14213d" opacity={0.13} /><rect x={-r * 0.72} width={r * 0.26} y={by} height={h} fill="#fff" opacity={0.45} />
          </g><path d={pt} fill="none" className="ak-pp-line" strokeWidth={sw} /></g>
        {bt && <g className={cls({ kind: 'boatTail', stage: i })} {...hit({ kind: 'boatTail', stage: i }, 'Boat tail')}><path d={`M${-r} ${Y(y0)}H${r}L${(bt.aftDiameter / 2) * fat} ${Y(ya)}H${(-bt.aftDiameter / 2) * fat}Z`} fill="#c3cde0" className="ak-pp-line" strokeWidth={sw} /></g>}
        {(samePart(selected, { kind: 'motor', stage: i }) || samePart(hovered, { kind: 'motor', stage: i })) && <rect className="ak-pp-in" x={(-m.diameter / 2) * fat} width={m.diameter * fat} y={Y(ya + ml)} height={ml} />}
        {next && <g className={cls({ kind: 'adapter', stage: i })} {...hit({ kind: 'adapter', stage: i }, 'Adapter')}><path d={`M${(-next.body.diameter / 2) * fat} ${Y(y1 + ad)}H${(next.body.diameter / 2) * fat}L${r} ${Y(y1)}H${-r}Z`} fill="#8b98b3" className="ak-pp-line" strokeWidth={sw} /></g>}
      </g>);
  });
  const rt = (top.body.diameter / 2) * fat; const bodyTop = y; const pl = d.payload.type !== 'none' ? d.payload.length : 0; const showIn = (k: PartRef['kind']): boolean => selected?.kind === k || hovered?.kind === k;
  const vb = horizontal ? `${-pad} ${-W - pad} ${H + tail + 2 * pad} ${2 * (W + pad)}` : `${-W - pad} ${-pad} ${2 * (W + pad)} ${H + tail + 2 * pad}`;
  return (
    <svg className={className} viewBox={vb} width={width} height={height} role="img" aria-label={title ?? `Side view of ${d.name}`} preserveAspectRatio="xMidYMid meet">
      <g transform={horizontal ? `translate(${H} 0) rotate(90)` : undefined}>
        {body}
        <g className={cls({ kind: 'nose' })} {...hit({ kind: 'nose' }, 'Nose')}><path d={nosePath({ ...d.nose }, rt, 0, 0)} fill={d.nose.colour} className="ak-pp-line" strokeWidth={sw} /></g>
        {pl > 0 && showIn('payload') && <rect className="ak-pp-in" x={-rt * 0.8} width={rt * 1.6} y={Y(bodyTop)} height={pl} />}
        {showIn('recovery') && <rect className="ak-pp-in" x={-rt * 0.8} width={rt * 1.6} y={Y(bodyTop - pl)} height={Math.min(top.body.length * 0.3, rt * 5)} />}
        {cp !== undefined && <circle cx={0} cy={Y(cp)} r={H * 0.018} fill="#e5295f" stroke="#fff" strokeWidth={H * 0.005} />}
        {cg !== undefined && <g transform={`translate(0 ${Y(cg)})`}><circle r={H * 0.018} fill="#fff" stroke="#14213d" strokeWidth={H * 0.005} /><path d={`M0 0V${-H * 0.018}A${H * 0.018} ${H * 0.018} 0 01${H * 0.018} 0ZM0 0V${H * 0.018}A${H * 0.018} ${H * 0.018} 0 01${-H * 0.018} 0Z`} fill="#14213d" /></g>}
      </g>
    </svg>
  );
}
