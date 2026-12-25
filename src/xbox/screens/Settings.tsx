/** Settings, all on one page. */
import { useEffect, useState, type ReactNode } from 'react';
import { resetCareer, useCareer } from '@/career/state';
import { set, useGame, type Settings as S } from '@/core/store';
import { showCode, useCloud } from '@/data/cloud';
import { uiSound } from '@/ui/kit';
import { fpsOn, setFps } from '../Fps';
import { Hints } from '../Glyph';
import { Layer } from '../Layer';
import { OnOff, Pills, Range, pounds } from './HubParts';
import { SaveCodeTv } from './SaveCode';

const put = (p: Partial<S>): void => set((s) => ({ settings: { ...s.settings, ...p } }));
const NOTE: Record<S['quality'], string> = { auto: 'The game picks what runs smoothly.', low: 'Quickest. Plainer trees and water.', medium: 'A good balance.', high: 'Full shadows, haze and glow.', ultra: 'Everything on. Can be slower.' };
const pc = (v: number): string => `${Math.round(v * 100)}%`;
export function SettingsTab({ away = false }: { /** opened from the pause sheet: no changing which game this is halfway through a launch */ away?: boolean }): ReactNode {
  const s = useGame((g) => g.settings), eq = useGame((g) => g.showEquations), code = useCloud((c) => c.code), company = useCareer((c) => c.company), [fps, setF] = useState(fpsOn), [over, setOver] = useState<'code' | 'again' | null>(null);
  return <><div className="xh-page xs">
    <Pills first label="Picture quality" note={NOTE[s.quality]} value={s.quality} onChange={(quality) => put({ quality })} options={[{ id: 'auto', label: 'Auto' }, { id: 'low', label: 'Low' }, { id: 'medium', label: 'Medium' }, { id: 'high', label: 'High' }, { id: 'ultra', label: 'Ultra' }]} />
    <Range label="Sound" value={s.volume} text={pc(s.volume)} min={0} max={1} step={0.05} onChange={(volume) => put({ volume })} />
    <Range label="Music" value={s.music} text={pc(s.music)} min={0} max={1} step={0.05} onChange={(music) => put({ music })} />
    <Pills label="Units" value={s.imperial ? 'i' : 'm'} onChange={(v) => put({ imperial: v === 'i' })} options={[{ id: 'm', label: 'Metres, kilograms' }, { id: 'i', label: 'Feet, pounds' }]} />
    <OnOff label="Frames a second" note="Shown small, top left" value={fps} onChange={(v) => { setFps(v); setF(v); }} />
    <OnOff label="Less movement" note="Calmer cameras and no shake" value={s.reducedMotion} onChange={(reducedMotion) => put({ reducedMotion })} />
    <OnOff label="Equation marks" note="Mark numbers that have one" value={eq} onChange={(showEquations) => set({ showEquations })} />
    {!away && <div className="xh-row" data-row=""><span>Your game</span><div className="xh-pills"><button type="button" onClick={() => { uiSound('open'); setOver('code'); }}>{code ? `Save code ${showCode(code)}` : 'Save code'}</button>{company && <button type="button" onClick={() => { uiSound('open'); setOver('again'); }}>Start the career again</button>}</div></div>}
  </div>{over === 'code' && <SaveCodeTv onClose={() => setOver(null)} />}{over === 'again' && <Again onClose={() => setOver(null)} />}</>;
}
/** the pause sheet asks for settings with a 'tv:settings' event; they open over whatever is showing, and B goes back to the sheet */
export function SettingsOver(): ReactNode {
  const [open, setOpen] = useState(false); useEffect(() => { const f = (e: Event): void => { e.preventDefault(); setOpen(true); }; addEventListener('tv:settings', f); return () => removeEventListener('tv:settings', f); }, []);
  const shut = (): void => { uiSound('close'); setOpen(false); }; if (!open) return null;
  return <Layer className="xh is-over" on={{ b: shut, menu: shut }}><header className="xh-top"><h1>Settings</h1></header><main className="xh-main"><SettingsTab away /></main><footer className="xh-foot"><span /><Hints of={[['a', 'Choose'], ['dpad', 'Change'], ['b', 'Back']]} /></footer></Layer>;
}
function Again({ onClose }: { onClose: () => void }): ReactNode {
  const c = useCareer();
  return <Layer className="xh xn" on={{ b: onClose }}><div className="xn-say"><h1>Start again from the shed?</h1><p>{c.company}, your {pounds(c.cash)} and everything you have bought will be gone. Your sandbox rockets, logbook and lifetime numbers stay.</p></div>
    <div className="xn-names is-one"><button type="button" onClick={onClose}>Keep my company</button><button type="button" className="is-danger" onClick={() => { onClose(); resetCareer(); }}>Start again</button></div><footer className="xh-foot"><span /><Hints of={[['a', 'Choose'], ['b', 'Back']]} /></footer></Layer>;
}
