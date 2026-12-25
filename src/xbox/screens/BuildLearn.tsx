/** The sums behind the numbers, one to a screen, plus everything else that can open over my screens. */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { EQUATION_IDS, EquationCard, loadEquations, useEquationBus, useLearnContext, type EquationId } from '@/learn';
import { Icon, uiSound } from '@/ui/kit';
import { Hints } from '../Glyph';
import { AskBox, Glide, Mixer, OfferBox, Panel, Spot, explain, useOver } from './BuildKit';
import { KeysHost } from './BuildKeys';

export type Titles = Record<string, { title: string }>;
export function useTitles(): Titles | null { const [t, setT] = useState<Titles | null>(null); useEffect(() => { let live = true; void loadEquations().then((m) => { if (live) setT(m.EQUATIONS); }); return () => { live = false; }; }, []); return t; }

function Sum(): ReactNode {
  const q = useOver((s) => s.eq)!, [id, setId] = useState<EquationId>(q.id), titles = useTitles(), target = useMemo(() => ({ id, stage: q.stage, flight: q.flight ?? undefined, mode: q.flight ? 'results' as const : undefined }), [id, q]), ctx = useLearnContext(target), i = EQUATION_IDS.indexOf(id);
  const shut = (): void => { uiSound('close'); useOver.setState({ eq: null }); }, go = (d: number): void => { uiSound('tap'); setId(EQUATION_IDS[(i + d + EQUATION_IDS.length) % EQUATION_IDS.length]!); };
  const jump = useEquationBus((s) => s.focus?.nonce), [first] = useState(jump); useEffect(() => { if (jump !== first) useOver.setState({ eq: null }); }, [jump, first]);
  return <div className="ak-root bx-veil"><Panel className="bx-sum" on={{ b: shut, y: shut, lb: () => go(-1), rb: () => go(1) }}><header><h2>{titles?.[id]?.title}</h2><small>{i + 1} of {EQUATION_IDS.length}</small></header>
    <div className="bx-paper" key={id}><EquationCard id={id} ctx={ctx} /></div><Hints of={[['a', 'Pick out a letter, or go to a setting'], ['lb', 'Before'], ['rb', 'Next'], ['b', 'Close']]} /></Panel></div>;
}
export function Library(): ReactNode {
  const t = useTitles(); if (!t) return <p className="bx-wait">Fetching the sums</p>;
  return <Glide><div className="bx-lib">{EQUATION_IDS.map((id, i) => <Spot key={id} first={!i} acts={{ a: () => explain(id), eq: { id } }}><Icon name="func" size={24} /><b>{t[id]?.title}</b></Spot>)}</div></Glide>;
}
/** mount once on each screen */
export function Overlays(): ReactNode { const eq = useOver((s) => s.eq); useEffect(() => () => useOver.setState({ eq: null, offer: null, ask: null }), []); return <>{eq && <Sum />}<OfferBox /><AskBox /><Mixer /><KeysHost /></>; }
