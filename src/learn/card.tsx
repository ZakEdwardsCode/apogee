/** The equation card itself (loaded on demand together with KaTeX). */
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useGame } from '@/core/store';
import { IconButton, PartTag } from '@/ui/kit/controls';
import { Icon } from '@/ui/kit/icons';
import { closeEquation, focusControl, openEquation, type EquationTarget } from '@/ui/kit/eqbus';
import { format, quantityColour } from '@/ui/kit/format';
import { uiSound } from '@/ui/kit/sound';
import { useLearnContext, type LearnContext } from './context';
import { EQUATION_IDS, type EquationId } from './ids';
import { EQUATIONS, type Equation, type SymbolDef, type Values } from './registry';

/** the number exactly as printed: 4 significant figures, so what you see is what is multiplied */
export const shownValue = (v: number): number => (v === 0 || !Number.isFinite(v) ? v : Number(v.toPrecision(4)));
export function texNumber(v: number): string {
  if (!Number.isFinite(v)) return '-'; if (v === 0) return '0'; const a = Math.abs(v);
  if (a >= 1e6 || a < 1e-3) { const e = Math.floor(Math.log10(a)); return `${+(v / 10 ** e).toPrecision(4)}{\\times}10^{${e}}`; }
  const s = String(shownValue(v)); const [i, f] = s.split('.'); return i.replace(/\B(?=(\d{3})+$)/g, '{,}') + (f ? `.${f}` : '');
}
const paint = (k: string, s: SymbolDef, inner: string): string => `\\htmlData{s=${k}}{\\textcolor{${quantityColour(s.colour).ink}}{${inner}}}`;
export const symbolic = (e: Equation): string => e.tex.replace(/«(\w+)»/g, (_, k: string) => paint(k, e.symbols[k], e.symbols[k].tex));
export function evaluate(e: Equation, c: LearnContext): { v: Values; r: number } | null {
  const raw = e.live(c); if (!raw) return null; const v = Object.fromEntries(Object.entries(raw).map(([k, x]) => [k, k.startsWith('_') ? x : shownValue(x)])); const r = e.calc(v); return Number.isFinite(r) ? { v, r } : null;
}
export const substituted = (e: Equation, v: Values): string => e.sub.replace(/«(\w+)»/g, (_, k: string) => { const n = texNumber(v[k]); return paint(k, e.symbols[k], v[k] < 0 ? `(${n})` : n); });
const unitTex = (u?: string): string => (u ? `\\;\\text{${u.replace('°', '\\textdegree{}').replace('²', '$^2$').replace('³', '$^3$').replace('·', '$\\cdot$')}}` : '');
const render = (t: string): string => katex.renderToString(t, { trust: true, strict: false, throwOnError: false, displayMode: true });

function Tex({ tex, on, onPick, className }: { tex: string; on: string | null; onPick: (k: string | null) => void; className?: string }): ReactNode {
  const ref = useRef<HTMLDivElement>(null); const inner = useRef<HTMLDivElement>(null); const html = useMemo(() => ({ __html: render(tex) }), [tex]);
  useLayoutEffect(() => { ref.current?.querySelectorAll<HTMLElement>('[data-s]').forEach((e) => e.classList.toggle('is-dim', !!on && e.dataset.s !== on)); }, [on, html]);
  // shrink long lines to fit rather than scroll
  useLayoutEffect(() => { const o = ref.current, i = inner.current; if (!o || !i) return; const fit = (): void => { i.style.fontSize = ''; const k = i.querySelector<HTMLElement>('.katex-html')?.scrollWidth ?? 0; const base = [...i.querySelectorAll<HTMLElement>('.katex-html .base')].reduce((s, b) => s + b.offsetWidth, 0); const w = Math.max(k && base, base); const m = o.clientWidth - 4; if (w > m) i.style.fontSize = `${Math.max(0.52, m / w)}em`; }; fit(); document.fonts?.ready.then(fit); const r = new ResizeObserver(fit); r.observe(o); return () => r.disconnect(); }, [html]);
  return <div ref={ref} className={`eq-tex ${className ?? ''}`} onClick={(e) => { const k = (e.target as Element).closest<HTMLElement>('[data-s]')?.dataset.s; onPick(k && k !== on ? k : null); }}><div ref={inner} dangerouslySetInnerHTML={html} /></div>;
}

/** Embeddable body: formula, live sum, meaning, picture, what to change. */
export function EquationCard({ id, ctx, compact }: { id: EquationId; ctx: LearnContext | null; compact?: boolean }): ReactNode {
  const e = EQUATIONS[id]; const [on, setOn] = useState<string | null>(null); const imperial = useGame((s) => s.settings.imperial); const phase = useGame((s) => s.phase);
  useEffect(() => setOn(null), [id]);
  const ev = ctx ? evaluate(e, ctx) : null; const res = e.symbols[e.result]; const top = useMemo(() => symbolic(e), [e]); const shown = ctx && ev ? e.shown?.(ctx) ?? null : null; const off = shown !== null && ev && Math.abs(ev.r - shown) > Math.max(Math.abs(shown) * 0.015, 1e-9);
  const q = res.quantity; const friendly = ev && q && q !== 'number' && q !== 'ratio' ? format(ev.r, q, { imperial }) : null; const raw = ev ? `${shownValue(ev.r)}` : ''; const convert = friendly && friendly.value.replace(/,/g, '') !== raw && friendly.unit !== res.unit && friendly.unit !== '' && friendly.unit !== 'Mach' && friendly.unit !== 'cal';
  const useWhen = ctx && ev && Object.values(ev.v).some((x) => x === shownValue(ctx.now.v)) && ctx.now.v !== 0;
  const D = e.Diagram; const keys = Object.keys(e.symbols);
  return (
    <div className="eq-body">
      <Tex tex={top} on={on} onPick={setOn} className="eq-main" />
      {ev && ctx ? <div className="eq-live"><Tex tex={`${substituted(e, ev.v)} = ${paint(e.result, res, `\\mathbf{${texNumber(ev.r)}}`)}${unitTex(res.unit)}`} on={on} onPick={setOn} />
        <p className="eq-cap">Your numbers{useWhen ? `, ${ctx.when}` : ''}{convert ? `. That is ${friendly!.text}` : ''}.</p></div>
        : <p className="eq-none">{ctx?.site.atmosphere === null ? 'There is no air here, so there is nothing to work out. That is the fun of the Moon.' : 'Your rocket has no numbers for this one yet.'}</p>}
      {off && shown !== null && q && ctx && <p className="eq-gap"><Icon name="info" size={18} /><span>The screen shows <b>{q === 'number' || q === 'ratio' ? format(shown, 'ratio').text : format(shown, q, { imperial }).text}</b>. {e.gap?.(ctx) ?? 'The full simulation counts more than this short formula does.'}</span></p>}
      {ev && ctx && <p className="eq-say">{e.explain(ctx, ev.r, ev.v)}</p>}
      {!compact && ev && ctx && D && <div className="eq-diagram"><D c={ctx} r={ev.r} v={ev.v} /></div>}
      <ul className="eq-sym">{keys.map((k) => { const s = e.symbols[k]; const c = quantityColour(s.colour).ink; return <li key={k}><button type="button" aria-pressed={on === k} onClick={() => setOn(on === k ? null : k)}><span style={{ color: c }} dangerouslySetInnerHTML={{ __html: katex.renderToString(s.tex, { throwOnError: false }) }} />{s.name}</button></li>; })}</ul>
      {ctx && ctx.mode !== 'flight' && <div className="eq-try"><h4>To change it</h4>{e.tryThis(ctx).map((t) => (t.control && phase === 'workshop' && !t.control.startsWith('launch.') || t.control?.startsWith('launch.') && phase === 'site'
        ? <button type="button" key={t.text} onClick={() => { uiSound('snap'); focusControl(t.control!, t.part); if (innerWidth < 900) closeEquation(); }}>{t.text}<Icon name="arrowRight" size={16} /></button> : <span key={t.text}>{t.text}</span>))}</div>}
    </div>
  );
}

export function EquationPopover({ target }: { target: EquationTarget }): ReactNode {
  const ref = useRef<HTMLDivElement>(null); const ctx = useLearnContext(target); const [pos, setPos] = useState<CSSProperties | null>(null); const n = EQUATION_IDS.indexOf(target.id); const e = EQUATIONS[target.id];
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const place = (): void => {
      if (innerWidth < 640) { setPos({ left: 0, right: 0, bottom: 0, top: 'auto', width: 'auto' }); return; }
      const z = el.getBoundingClientRect().width / el.offsetWidth || 1; const w = el.offsetWidth, h = el.offsetHeight, W = innerWidth / z, H = innerHeight / z; const a = target.anchor; const g = 14;
      let x = W / 2 - w / 2, y = H / 2 - h / 2;
      if (a) {
        const L = a.left / z, R = a.right / z, T = a.top / z, B = a.bottom / z; y = Math.min((T + B) / 2 - 90, H - h - g);
        if (T - g > h && T > H * 0.6) { x = (L + R) / 2 - w / 2; y = T - h - g; } else if (H - B - g > h && B < H * 0.3) { x = (L + R) / 2 - w / 2; y = B + g; } else if (R > W / 2 && L - w - g > 0) x = L - w - g; else if (R + w + g < W) x = R + g; else x = R > W / 2 ? g : W - w - g;
      }
      setPos({ left: Math.max(g, Math.min(W - w - g, x)), top: Math.max(g, Math.min(H - h - g, y)) });
    };
    place(); const o = new ResizeObserver(place); o.observe(el); addEventListener('resize', place); return () => { o.disconnect(); removeEventListener('resize', place); };
  }, [target]);
  useEffect(() => { const back = document.activeElement as HTMLElement | null; ref.current?.focus({ preventScroll: true }); const k = (ev: KeyboardEvent): void => { if (ev.key === 'Escape') { ev.stopPropagation(); closeEquation(); back?.focus?.({ preventScroll: true }); } }; addEventListener('keydown', k, true); return () => removeEventListener('keydown', k, true); }, []);
  const go = (d: number): void => { uiSound('tap'); openEquation(EQUATION_IDS[(n + d + EQUATION_IDS.length) % EQUATION_IDS.length], { ...target, anchor: target.anchor }); };
  return (
    <div ref={ref} className="eq-card" role="dialog" aria-label={e.title} tabIndex={-1} style={pos ?? { left: 0, top: 0, visibility: 'hidden' }}>
      <header><PartTag>{`ƒ${String(n + 1).padStart(2, '0')}`}</PartTag><h3>{e.title}</h3>
        <IconButton icon="left" label="Previous equation" variant="plain" tip={false} onClick={() => go(-1)} /><IconButton icon="right" label="Next equation" variant="plain" tip={false} onClick={() => go(1)} /><IconButton icon="close" label="Close" variant="plain" tip={false} onClick={closeEquation} /></header>
      <div className="eq-scroll"><EquationCard id={target.id} ctx={ctx} /></div>
    </div>
  );
}
