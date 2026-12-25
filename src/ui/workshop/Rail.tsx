/** The parts rail: a model-kit sprue with your actual parts on it, beside a live side view. */
import { useEffect, useRef, type ReactNode } from 'react';
import { emit, set, useGame } from '@/core/store';
import type { PartRef, RocketDesign } from '@/core/types';
import { PROPELLANTS } from '@/core/defaults';
import { Icon, IconButton, PartTag, RocketProfile, cx, samePart, uiSound, useFormat } from '@/ui/kit';
import { PartThumb } from './art';
import { addStage, partName, partTag, removeStage } from './Inspector';

export function pickPart(p: PartRef | null): void { uiSound(p ? 'snap' : 'close'); set({ selected: p }); emit('framePart', { part: p }); }
export function useSpec(d: RocketDesign): (p: PartRef) => string {
  const F = useFormat(); const an = useGame((s) => s.analysis);
  return (p) => { const s = d.stages[p.stage ?? 0]; switch (p.kind) {
    case 'nose': return F(d.nose.length, 'length').text; case 'payload': return d.payload.type === 'none' ? 'Nothing' : F(d.payload.mass, 'mass').text;
    case 'recovery': { const r = d.recovery; return r.main ? F(r.main.diameter, 'length').text : r.drogue ? 'Drogue only' : 'None fitted'; }
    case 'body': return `${F(s.body.diameter, 'small').text} wide`; case 'fins': return s.fins ? `${s.fins.count} fins` : 'None';
    case 'motor': { const c = an?.stages[p.stage ?? 0]?.motor.letterClass; return `${s.cluster > 1 ? `${s.cluster} × ` : ''}${c ? `Class ${c}` : PROPELLANTS[s.motor.propellant].name}`; }
    case 'boatTail': return s.boatTail ? `${F(s.boatTail.length, 'small').text}` : 'None'; case 'control': return d.control.type === 'tvc' ? 'Swivel nozzle' : 'Fins only'; case 'finish': return s.body.finish.decal || 'Plain'; default: return '';
  } };
}
export function partList(d: RocketDesign): { stage: number | null; parts: PartRef[] }[] {
  return [{ stage: null, parts: [{ kind: 'nose' }, { kind: 'payload' }, { kind: 'recovery' }] }, ...d.stages.map((_, i) => ({ stage: i, parts: (['body', 'fins', 'motor', 'boatTail'] as const).map((kind) => ({ kind, stage: i })) })).reverse(), { stage: null, parts: [{ kind: 'finish', stage: 0 }, { kind: 'control' }] }];
}
export function Rail(): ReactNode {
  const d = useGame((s) => s.design), sel = useGame((s) => s.selected), hov = useGame((s) => s.hovered), a = useGame((s) => s.analysis); const markers = useGame((s) => s.view.markers); const spec = useSpec(d); const many = d.stages.length > 1; const hover = (p: PartRef | null): void => set({ hovered: p });
  return (
    <nav className="ak-card ws-rail" aria-label="Rocket parts">
      <div className="ws-side"><RocketProfile design={d} fat={1.15} selected={sel} hovered={hov} onPick={pickPart} onHover={hover} cg={markers ? a?.stages[0]?.cg : undefined} cp={markers ? a?.stages[0]?.cp : undefined} /></div>
      <div className="ws-sprue ak-scroll">
        {partList(d).map((g, gi) => <div key={gi} className="ws-group">
          {g.stage !== null && many && <div className="ws-stage"><span>Stage {g.stage + 1}{g.stage === 0 ? <small>fires first</small> : null}</span><IconButton icon="trash" label={`Remove stage ${g.stage + 1}`} variant="plain" onClick={() => removeStage(g.stage!)} /></div>}
          <ul>{g.parts.map((p) => { const on = samePart(sel, p); return <li key={p.kind}><button type="button" aria-pressed={on} className={cx('ws-part', on && 'is-on', samePart(hov, p) && 'is-hov')} onClick={() => pickPart(on ? null : p)} onPointerEnter={() => hover(p)} onPointerLeave={() => hover(null)}>
            <i className="ws-gate" aria-hidden="true" /><span className="ws-thumb"><PartThumb part={p} design={d} /></span><span className="ws-pname"><b>{partName(p)}</b><small>{spec(p)}</small></span><PartTag on={on}>{partTag(p)}</PartTag></button></li>; })}</ul></div>)}
        {d.stages.length < 3 && <button type="button" className="ws-add" onClick={addStage}><Icon name="plus" size={20} />Add a stage</button>}
      </div>
    </nav>
  );
}
/** phones: the same parts as a swipeable row */
export function RailStrip(): ReactNode {
  const ref = useRef<HTMLElement>(null); const pick = useGame((s) => s.selected); useEffect(() => { const n = ref.current, b = n?.querySelector<HTMLElement>('.is-on'); if (n && b) n.scrollTo({ left: b.offsetLeft - n.clientWidth / 2 + b.offsetWidth / 2, behavior: 'smooth' }); }, [pick]);
  const d = useGame((s) => s.design), sel = useGame((s) => s.selected); const many = d.stages.length > 1;
  return <nav ref={ref} className="ws-chips ak-scroll" aria-label="Rocket parts">{partList(d).flatMap((g) => g.parts).map((p) => { const on = samePart(sel, p); return <button type="button" key={p.kind + (p.stage ?? '')} aria-pressed={on} className={cx(on && 'is-on')} onClick={() => pickPart(on ? null : p)}><PartThumb part={p} design={d} /><span>{partName(p).split(' ')[0]}{many && p.stage !== undefined && p.kind !== 'finish' ? ` ${p.stage + 1}` : ''}</span></button>; })}{d.stages.length < 3 && <button type="button" onClick={addStage}><span className="ws-plus"><Icon name="plus" /></span><span>Stage</span></button>}</nav>;
}
