/** The Menu button outdoors: a short sheet over the picture, with everything behind it holding still. And the sums, on View. */
import { useEffect, useState, type ReactNode } from 'react';
import { emit, get, useGame } from '@/core/store';
import { SITES } from '@/core/sites';
import { EquationCard, loadEquations, useLearnContext, type EquationId } from '@/learn';
import { pause } from '@/game/stage/pause';
import { useShell } from '@/game/shell';
import { uiSound } from '@/ui/kit';
import { Glyph, Hints } from '../Glyph';
import { Layer } from '../Layer';
import './Field.css';

/** a button only counts while the picture is showing and nothing is fading */
export const clear = (): boolean => useShell.getState().cover === 'clear';
export const say = (name: string): void => { window.dispatchEvent(new CustomEvent(name)); };
const useHold = (): void => useEffect(() => { pause.on = true; return () => { pause.on = false; }; }, []);

export function PauseTv({ onClose, onSums }: { onClose: () => void; onSums: () => void }): ReactNode {
  useHold(); const phase = useGame((s) => s.phase), rocket = useGame((s) => s.design.name), site = useGame((s) => s.launch.site), [told, setTold] = useState(false);
  const back = (): void => { uiSound('close'); onClose(); }, away = (p: 'site' | 'workshop'): void => { uiSound('tap'); onClose(); emit('go', { phase: p }); };
  // whoever owns the settings page answers by calling preventDefault()
  const settings = (): void => { uiSound('tap'); setTold(window.dispatchEvent(new CustomEvent('tv:settings', { cancelable: true }))); };
  return <Layer className="tf tf-pause" on={{ b: back, menu: back }}>
    <div className="tf-sheet"><header><h1>Paused</h1><p>{rocket || 'Your rocket'}, {SITES[site].name}</p></header>
      <button type="button" data-first onClick={back}>Carry on</button>
      {phase === 'flight' && <button type="button" onClick={() => { uiSound('tap'); onClose(); emit('skipFlight'); }}>Skip to the landing</button>}
      <button type="button" onClick={() => { uiSound('tap'); onSums(); }}>The sums behind it</button>
      <button type="button" onClick={settings}>Settings</button>{told && <p className="tf-told">Settings are at your base.</p>}
      {phase !== 'flight' && <><button type="button" onClick={() => away('workshop')}>Back to the workshop</button><button type="button" onClick={() => away('site')}>Back to base</button></>}
      <Hints of={[['a', 'Choose'], ['b', 'Carry on']]} /></div>
  </Layer>;
}

/** which sums matter now */
function chapter(): EquationId[] {
  const s = get(), air = SITES[s.launch.site].atmosphere !== null, p = s.snap?.phase;
  if (s.phase === 'field') return air ? ['windDrift', 'railExit', 'weight'] : ['moonFall', 'weight', 'railExit'];
  if (s.phase !== 'flight') return air ? ['twr', 'stability', 'railExit', 'tsiolkovsky'] : ['twr', 'moonFall', 'tsiolkovsky'];
  if (p === 'descent' || p === 'landed') return air ? ['terminalVelocity', 'drag', 'windDrift', 'kineticEnergy'] : ['moonFall', 'kineticEnergy'];
  if (p === 'coast') return air ? ['coastHeight', 'drag', 'mach', 'potentialEnergy'] : ['coastHeight', 'potentialEnergy', 'moonFall'];
  return air ? ['newton2', 'thrust', 'drag', 'gLoad', 'mach'] : ['newton2', 'thrust', 'weight', 'gLoad'];
}
export function SumsTv({ onClose }: { onClose: () => void }): ReactNode {
  useHold(); const [ids] = useState(chapter), [n, setN] = useState(0), [names, setNames] = useState<Record<string, { title: string }> | null>(null), id = ids[n]!, [t] = useState({}), ctx = useLearnContext(t);
  useEffect(() => { let on = true; void loadEquations().then((m) => { if (on) setNames(m.EQUATIONS); }); return () => { on = false; }; }, []);
  const go = (d: number): void => { uiSound('tap'); setN((k) => (k + d + ids.length) % ids.length); }, shut = (): void => { uiSound('close'); onClose(); };
  return <Layer className="tf tf-sums" on={{ b: shut, view: shut, menu: shut, lb: () => go(-1), rb: () => go(1) }}>
    <section className="eq-card tf-eq"><header><Glyph b="lb" /><h1>{names?.[id]?.title ?? ' '}</h1><Glyph b="rb" /></header><div className="tf-eq-body"><EquationCard key={id} id={id} ctx={ctx} /></div><Hints of={[['lb', 'Last'], ['rb', 'Next'], ['b', 'Close']]} /></section>
  </Layer>;
}
/** Menu and View, the same in every outdoor screen. `off` while the hub has the Menu button. */
export function useSheets(): { menu: () => void; view: () => void; sheet: ReactNode } {
  const [open, setOpen] = useState<'pause' | 'sums' | null>(null); useEffect(() => useShell.subscribe((s) => { if (s.cover !== 'clear') setOpen(null); }), []);
  return { menu: () => { if (clear()) { uiSound('open'); setOpen('pause'); } }, view: () => { if (clear()) { uiSound('open'); setOpen('sums'); } }, sheet: open === 'pause' ? <PauseTv onClose={() => setOpen(null)} onSums={() => setOpen('sums')} /> : open === 'sums' ? <SumsTv onClose={() => setOpen(null)} /> : null };
}
