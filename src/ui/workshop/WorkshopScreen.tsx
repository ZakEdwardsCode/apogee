import { useEffect, useRef, useState, type ReactNode } from 'react';
import { editDesign, emit, set, useGame } from '@/core/store';
import { EquationToggle, Icon, IconButton, toast, useMedia } from '@/ui/kit';
import { useCareer } from '@/career/state';
import { JobPlate } from '@/ui/career';
import { DataDrawer } from './DataDrawer';
import { Inspector } from './Inspector';
import { Rail, RailStrip } from './Rail';
import { Strip, Tips } from './Strip';
import { Templates } from './Templates';
import { redo, saveDesign, startBench, undo, useBench } from './state';
import './workshop.css';

function Name(): ReactNode {
  const name = useGame((s) => s.design.name); const [t, setT] = useState<string | null>(null); const ref = useRef<HTMLInputElement>(null); const done = (): void => { const v = t?.trim(); if (v && v !== name) editDesign((d) => { d.name = v.slice(0, 32); }); setT(null); };
  useEffect(() => { if (t !== null) ref.current?.select(); }, [t === null]); // eslint-disable-line react-hooks/exhaustive-deps
  return t === null ? <button type="button" className="ws-name" onClick={() => setT(name)} aria-label={`Rename ${name}`}><span>{name}</span><Icon name="edit" size={18} /></button>
    : <input ref={ref} className="ws-name" autoFocus value={t} maxLength={32} aria-label="Rocket name" onChange={(e) => setT(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') done(); if (e.key === 'Escape') setT(null); }} />;
}
const flip = (k: 'xray' | 'explode' | 'markers'): void => set((s) => ({ view: { ...s.view, [k]: !s.view[k] } }));
const pose = (): void => set((s) => ({ view: { ...s.view, pose: s.view.pose === 'horizontal' ? 'vertical' : 'horizontal' } }));
async function save(): Promise<void> { try { await saveDesign(); toast(`${useGame.getState().design.name} saved`, { kind: 'good' }); } catch (e) { toast(e instanceof Error ? e.message : 'That did not save. Try again.', { kind: 'bad' }); } }

export function ViewTools(): ReactNode {
  const v = useGame((s) => s.view); return <div className="ak-card ws-tools" role="toolbar" aria-label="View">
    <IconButton variant="plain" icon="xray" label="See inside" active={v.xray} onClick={() => flip('xray')} /><IconButton variant="plain" icon="explode" label="Pull apart" active={v.explode} onClick={() => flip('explode')} /><IconButton variant="plain" icon="markers" label="Balance points" active={v.markers} onClick={() => flip('markers')} />
    <IconButton variant="plain" icon={v.pose === 'horizontal' ? 'stand' : 'lay'} label={v.pose === 'horizontal' ? 'Stand it up' : 'Lay it down'} onClick={pose} /></div>;
}
export function WorkshopScreen(): ReactNode {
  const career = useCareer((c) => c.on); const phone = useMedia('(max-width: 760px), (max-height: 500px)'); const [kits, setKits] = useState(false); const past = useBench((s) => s.past.length), future = useBench((s) => s.future.length), savedAt = useBench((s) => s.savedAt); const updated = useGame((s) => s.design.updatedAt); const sel = useGame((s) => s.selected);
  useEffect(() => {
    startBench();
    const k = (e: KeyboardEvent): void => { if ((e.target as Element | null)?.closest?.('input,textarea,[role=dialog]') || e.altKey) return; const c = e.ctrlKey || e.metaKey, q = e.key.toLowerCase(); if (c && q === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); } else if (c && q === 'y') { e.preventDefault(); redo(); } else if (c && q === 's') { e.preventDefault(); void save(); } else if (!c && q === 'x') flip('xray'); else if (!c && q === 'e') flip('explode'); else if (!c && q === 'escape' && useGame.getState().selected) set({ selected: null }); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
  const dirty = updated !== savedAt;
  const bar = <header className="ak-card ws-bar"><IconButton variant="plain" icon="left" label={career ? 'Back to base' : 'Back to the title'} onClick={() => emit('go', { phase: career ? 'site' : 'title' })} /><Name />
    <div className="ws-bar-act"><IconButton variant="plain" icon="undo" label="Undo" disabled={!past} onClick={undo} /><IconButton variant="plain" icon="redo" label="Redo" disabled={!future} onClick={redo} /><IconButton variant="plain" icon="gallery" label="Start from another rocket" onClick={() => setKits(true)} /><span className="ws-save"><IconButton variant="plain" icon="save" label={dirty ? 'Save this rocket' : 'Saved'} onClick={() => void save()} />{dirty && <i aria-hidden="true" />}</span></div></header>;
  return (
    <div className={`ak-root ws-root${phone ? ' is-phone' : ''}${sel ? ' has-sel' : ''}`}>
      {bar}<JobPlate />
      <div className="ws-right"><ViewTools />{!phone && <div className="ak-card ws-fx"><IconButton variant="plain" icon="book" label="Logbook" onClick={() => emit('go', { phase: 'logbook' })} /><EquationToggle /></div>}</div>
      {phone ? <div className="ws-dock"><Tips /><div className="ak-card ws-dockcard"><RailStrip />{sel ? <Inspector /> : null}</div><Strip /></div> : <><Rail /><Inspector /><div className="ws-tipbox"><Tips /></div><Strip /></>}
      {phone && <div className="ws-phonefx"><IconButton icon="data" label="All the numbers" tip={false} onClick={() => useBench.setState({ data: true })} /><div className="ak-card"><EquationToggle /></div></div>}
      <DataDrawer /><Templates open={kits} onClose={() => setKits(false)} />
    </div>
  );
}
