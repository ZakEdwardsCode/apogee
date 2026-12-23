/** Drag the corners of the fin. Each handle also takes the arrow keys. */
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { FinDesign, StageDesign } from '@/core/types';
import { finPath, uiSound, useFormat } from '@/ui/kit';

type Handle = 'root' | 'tipTop' | 'tipEnd';
export function FinEditor({ stage, fin: f, onChange }: { stage: StageDesign; fin: FinDesign; onChange: (fn: (f: FinDesign) => void) => void }): ReactNode {
  const F = useFormat(); const svg = useRef<SVGSVGElement>(null); const [frozen, setFrozen] = useState<{ mpp: number; top: number; chord: number } | null>(null); const [active, setActive] = useState<Handle | null>(null); const drag = useRef<{ h: Handle; x: number; y: number; f: FinDesign } | null>(null);
  const W = 316, H = 216, x0 = 74, y0 = 24; const need = Math.max(f.span / (W - x0 - 44), Math.max(f.rootChord, f.sweep + f.tipChord) / (H - y0 - 34)); const mpp = frozen?.mpp ?? need * 1.12; const k = 1 / mpp;
  const free = f.planform === 'trapezoid' || f.planform === 'swept'; const tip = f.planform === 'delta' ? 0 : f.tipChord; const sweep = f.planform === 'delta' ? f.rootChord : f.planform === 'elliptical' ? f.rootChord * 0.55 : f.planform === 'grid' ? f.rootChord * 0.35 : f.sweep; const D = stage.body.diameter; const q = Math.max(0.0005, D / 200);
  const apply = (h: Handle, dx: number, dy: number, b: FinDesign): void => onChange((t) => {
    const r = (v: number): number => Math.round(v / q) * q; const lim = (v: number, a: number, z: number): number => Math.min(z, Math.max(a, r(v)));
    if (h === 'root') { t.rootChord = lim(b.rootChord - dy, D * 0.2, Math.min(D * 8, stage.body.length - b.offset)); }
    if (h === 'tipTop') { t.span = lim(b.span + dx, D * 0.15, D * 4); if (free) t.sweep = lim(b.sweep + dy, -D, D * 6); }
    if (h === 'tipEnd') { t.span = lim(b.span + dx, D * 0.15, D * 4); t.tipChord = lim(b.tipChord + dy, D * 0.05, D * 6); }
  });
  const down = (h: Handle) => (e: PointerEvent<SVGGElement>): void => { e.currentTarget.setPointerCapture(e.pointerId); setFrozen({ mpp, top, chord }); setActive(h); drag.current = { h, x: e.clientX, y: e.clientY, f: structuredClone(f) }; };
  const move = (e: PointerEvent): void => { const d = drag.current; if (!d || !svg.current) return; const s = (W / svg.current.getBoundingClientRect().width) * mpp * (e.shiftKey ? 0.25 : 1); apply(d.h, (e.clientX - d.x) * s, (e.clientY - d.y) * s, d.f); };
  const up = (): void => { if (drag.current) uiSound('snap'); drag.current = null; setFrozen(null); setActive(null); };
  const key = (h: Handle) => (e: KeyboardEvent): void => { const v = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!v) return; e.preventDefault(); e.stopPropagation(); const s = q * (e.shiftKey ? 1 : 4); apply(h, v[0] * s, v[1] * s, structuredClone(f)); };
  // while dragging, the edge you are not holding stays where it is
  const top = frozen ? (active === 'root' ? frozen.chord - f.rootChord * k : frozen.top) : y0; const X = x0 + f.span * k;
  const hs: { id: Handle; x: number; y: number; label: string }[] = [{ id: 'root', x: x0, y: top, label: `Root chord ${F(f.rootChord, 'small').text}` }, { id: 'tipTop', x: X, y: top + sweep * k, label: `Span ${F(f.span, 'small').text}${free ? `, sweep ${F(f.sweep, 'small').text}` : ''}` }];
  if (free) hs.push({ id: 'tipEnd', x: X, y: top + (sweep + tip) * k, label: `Tip chord ${F(f.tipChord, 'small').text}` });
  const chord = top + f.rootChord * k;
  return (
    <div className="ws-fin"><svg ref={svg} viewBox={`0 0 ${W} ${H}`} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label="Fin outline editor. Drag the round handles.">
      <defs><pattern id="ws-grid" width="14" height="14" patternUnits="userSpaceOnUse"><path d="M14 0H0V14" fill="none" stroke="#dfe7f3" /></pattern></defs><rect width={W} height={H} rx="12" fill="#f1f5fb" /><rect width={W} height={H} rx="12" fill="url(#ws-grid)" />
      <path d={`M22 0H${x0}V${H}H22z`} fill={stage.body.finish.base} stroke="#14213d" strokeWidth="1.800" /><path d={`M22 14H${x0}v10H22z`} fill={stage.body.finish.accent} />
      <g transform={`translate(${x0} ${top}) scale(${k})`}><path d={finPath(f)} fill={f.colour} stroke="#14213d" strokeWidth={2 / k} strokeLinejoin="round" /></g>
      <g className="ws-dims"><path d={`M${x0} ${H - 16}H${X}M${x0} ${H - 20}v8M${X} ${H - 20}v8`} /><text x={(x0 + X) / 2} y={H - 21} textAnchor="middle">{F(f.span, 'small').text}</text><path d={`M12 ${top}V${chord}M8 ${top}h8M8 ${chord}h8`} /><text transform={`translate(30 ${(top + chord) / 2}) rotate(-90)`} textAnchor="middle" y="4">{F(f.rootChord, 'small').text}</text>{free && <text x={X + 12} y={top + (sweep + tip / 2) * k + 4}>{F(f.tipChord, 'small').text}</text>}</g>
      {hs.map((h) => <g key={h.id} tabIndex={0} role="button" aria-label={`${h.label}. Arrow keys to move.`} className={`ws-handle${active === h.id ? ' is-on' : ''}`} onPointerDown={down(h.id)} onKeyDown={key(h.id)} transform={`translate(${h.x} ${h.y})`}><circle r="22" fill="transparent" /><circle r="8.500" className="d" /></g>)}
    </svg></div>
  );
}
