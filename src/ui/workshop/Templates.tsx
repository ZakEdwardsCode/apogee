import { useEffect, useState, type ReactNode } from 'react';
import { get, set } from '@/core/store';
import type { RocketDesign } from '@/core/types';
import { makeDefaultDesign, uid } from '@/core/defaults';
import { Button, RocketProfile, Sheet, Tabs, rocketLayout, toast, useFormat } from '@/ui/kit';
import { lacking, useCareer } from '@/career/state';
import { loadDb, loadStarters, undo } from './state';

export function Templates({ open, onClose }: { open: boolean; onClose: () => void }): ReactNode {
  const [tab, setTab] = useState<'new' | 'mine'>('new'); const [starters, setStarters] = useState<{ design: RocketDesign; name: string; blurb: string }[]>([]); const [mine, setMine] = useState<RocketDesign[]>([]); const F = useFormat();
  useEffect(() => { if (!open) return; void loadStarters().then((s) => setStarters([{ design: makeDefaultDesign(), name: 'Marmalade', blurb: 'The one on the bench when you first arrive. A friendly all-rounder.' }, ...s])); void loadDb().then((db) => db.listDesigns()).then((l) => setMine(l.sort((a, b) => b.updatedAt - a.updatedAt))).catch(() => setMine([])); }, [open]);
  const use = (d: RocketDesign, copy: boolean): void => { const now = Date.now(); const was = get().design.name; set({ design: copy ? { ...structuredClone(d), id: uid(), createdAt: now, updatedAt: now } : structuredClone(d), selected: null }); toast(`${d.name} is on the bench`, { kind: 'good', action: { label: `Back to ${was}`, run: undo } }); onClose(); };
  const career = useCareer((c) => c.on); const list = tab === 'new' ? starters.map((s) => ({ ...s, copy: true })) : mine.map((d) => ({ design: d, name: d.name, blurb: '', copy: false }));
  return <Sheet open={open} onClose={onClose} wide title="Start from">
    <Tabs label="Which rockets" options={[{ id: 'new', label: 'Ready-made kits' }, { id: 'mine', label: `My rockets${mine.length ? ` (${mine.length})` : ''}` }]} value={tab} onChange={setTab} />
    {list.length === 0 ? <div className="ws-empty"><p>Nothing saved yet. Press the save button on the bench and your rocket will be kept here.</p><Button onClick={() => setTab('new')}>See the kits</Button></div> :
      <div className="ws-kits">{list.map((k) => { const L = rocketLayout(k.design).length; const n = k.design.stages.length; const need = career ? lacking(k.design) : []; return <button type="button" key={k.design.id + k.name} disabled={need.length > 0} onClick={() => use(k.design, k.copy)}><span className="ws-kit-art"><RocketProfile design={k.design} horizontal fat={1.35} /></span><b>{k.name}</b>{need.length > 0 ? <span>Needs {need.map((u) => u.name).join(', ')}.</span> : k.blurb && <span>{k.blurb}</span>}<small>{F(L, 'length').text} tall, {n === 1 ? 'one stage' : `${n} stages`}</small></button>; })}</div>}
  </Sheet>;
}
