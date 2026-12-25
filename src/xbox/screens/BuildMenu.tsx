/** The two menus of the workshop: X adds or takes off a part, Y is everything else on the bench. */
import { useEffect, useState, type ReactNode } from 'react';
import { editDesign, emit, get, set, useGame } from '@/core/store';
import { makeDefaultDesign, uid } from '@/core/defaults';
import type { PartRef, RocketDesign } from '@/core/types';
import { lacking, useCareer } from '@/career/state';
import { lockOn } from '@/career/parts';
import { Icon, RocketProfile, cx, rocketLayout, toast, uiSound, useFormat, type IconName } from '@/ui/kit';
import { DataBody, type DataTab } from '@/ui/workshop/DataDrawer';
import { addStage, removeStage } from '@/ui/workshop/Inspector';
import { finsLike } from '@/ui/workshop/limits';
import { SkinCtx } from '@/ui/workshop/skin';
import { loadDb, loadStarters, redo, saveDesign, undo, useBench } from '@/ui/workshop/state';
import { Hints } from '../Glyph';
import { BumperTabs, Glide, Panel, Spot, TV_SKIN, askFirst, money, turn } from './BuildKit';
import { typeText } from './BuildKeys';
import { Library } from './BuildLearn';

/* ---------- add a part ---------- */
interface Item { id: string; icon: IconName; name: string; say: string; lock?: string; run: () => void; off?: boolean; to?: PartRef; bad?: boolean }
export function AddPart({ onClose, onDone }: { onClose: () => void; onDone: (p: PartRef | null) => void }): ReactNode {
  const d = useGame((s) => s.design), c = useCareer(), n = d.stages.length, top = d.stages[n - 1]!, D = top.body.diameter, stage = (i: number): string => (n > 1 ? `, stage ${i + 1}` : ''), list: Item[] = [], out: Item[] = [];
  if (n < 3) list.push({ id: 'stage', icon: 'stage', name: 'Booster stage', say: 'Goes underneath and fires first', lock: `stages:${n + 1}`, run: addStage, to: { kind: 'motor', stage: 0 } });
  d.stages.forEach((s, i) => {
    if (!s.fins) list.push({ id: `f${i}`, icon: 'fins', name: `Fins${stage(i)}`, say: 'Keep it pointing the right way', run: () => editDesign((x) => { x.stages[i]!.fins = finsLike(x.stages[i]!); }), to: { kind: 'fins', stage: i } }); else out.push({ id: `rf${i}`, icon: 'trash', name: `Fins${stage(i)}`, say: 'Take them off', bad: true, run: () => editDesign((x) => { x.stages[i]!.fins = null; }) });
    if (!s.boatTail) list.push({ id: `t${i}`, icon: 'boatTail', name: `Boat tail${stage(i)}`, say: 'A tapered tail for less drag', lock: 'tail:yes', run: () => editDesign((x) => { const q = x.stages[i]!; q.boatTail = { length: q.body.diameter * 1.1, aftDiameter: Math.max(Math.min(q.body.diameter, (q.motor.diameter + 2 * q.motor.casingWall) * 1.02 + 2 * q.body.wall), q.body.diameter * .72) }; }), to: { kind: 'boatTail', stage: i } }); else out.push({ id: `rt${i}`, icon: 'trash', name: `Boat tail${stage(i)}`, say: 'Take it off', bad: true, run: () => editDesign((x) => { x.stages[i]!.boatTail = null; }) });
  });
  if (!d.recovery.main) list.push({ id: 'main', icon: 'chute', name: 'Main parachute', say: 'The big one, for a gentle landing', run: () => editDesign((x) => { x.recovery.main = { diameter: Math.max(.2, D * 19), shape: 'hemispherical', colourA: '#ff5a1f', colourB: '#ffffff' }; }), to: { kind: 'recovery' } });
  if (!d.recovery.drogue) list.push({ id: 'drogue', icon: 'chute', name: 'Drogue', say: 'A small one, to fall fast but tidily', lock: 'drogue:yes', run: () => editDesign((x) => { x.recovery.drogue = { diameter: Math.max(.2, D * 4.5), shape: 'cruciform', colourA: '#ffd21f', colourB: '#ff5a1f' }; }), to: { kind: 'recovery' } });
  if (d.payload.type === 'none') list.push({ id: 'pay', icon: 'altitude', name: 'Something to carry', say: 'An altimeter, a camera, an egg', run: () => editDesign((x) => { x.payload = { type: 'altimeter', mass: .15, length: .12 }; }), to: { kind: 'payload' } });
  if (d.control.type !== 'tvc') list.push({ id: 'tvc', icon: 'target', name: 'Swivel nozzle', say: 'Steers by pointing the thrust', lock: 'steer:tvc', run: () => editDesign((x) => { x.control.type = 'tvc'; }), to: { kind: 'control' } });
  if (n > 1) d.stages.forEach((_, i) => out.push({ id: `rs${i}`, icon: 'trash', name: `Stage ${i + 1}`, say: i ? 'Take it off' : 'Take it off. It fires first', bad: true, run: () => removeStage(i) }));
  const use = (q: Item): void => { const was = get().design; q.run(); if (get().design === was) return; uiSound('snap'); onDone(q.to ?? null); };
  const draw = (q: Item, i: number): ReactNode => { const u = c.on && q.lock ? lockOn(q.lock, c.owned) : null; return <Spot key={q.id} first={!i} className={cx('bx-item', q.bad && 'is-bad')} acts={{ a: () => use(q) }}><Icon name={q.icon} size={36} /><span><b>{q.name}</b><small>{q.say}</small></span>{u && <em><Icon name="lock" size={18} />{money(u.price)}</em>}</Spot>; };
  return <div className="ak-root bx-veil is-side"><Panel className="bx-drawer" on={{ b: onClose, x: onClose }}><h2>Add a part</h2><Glide><div className="bx-items">{list.map(draw)}{out.length > 0 && <h3>Take off</h3>}{out.map((q, i) => draw(q, i + 1))}</div></Glide><Hints of={[['a', 'Choose'], ['b', 'Back']]} /></Panel></div>;
}

/* ---------- the bench menu ---------- */
type Tab = 'bench' | 'kits' | 'mine' | 'numbers' | 'sums';
const TABS: { id: Tab; label: string }[] = [{ id: 'bench', label: 'Bench' }, { id: 'kits', label: 'Kits' }, { id: 'mine', label: 'My rockets' }, { id: 'numbers', label: 'Numbers' }, { id: 'sums', label: 'Equations' }];
export function BenchMenu({ onClose }: { onClose: () => void }): ReactNode {
  const [tab, setTab] = useState<Tab>('bench'), titles: Record<Tab, string> = { bench: 'On the bench', kits: 'Start from a kit', mine: 'Your saved rockets', numbers: 'All the numbers', sums: 'The sums behind it all' };
  return <div className="ak-root bx-veil"><Panel className="bx-menu" on={{ b: onClose, menu: onClose, lb: () => setTab(turn(TABS, tab, -1)), rb: () => setTab(turn(TABS, tab, 1)) }}><header><h2>{titles[tab]}</h2><BumperTabs of={TABS} value={tab} /></header>
    <div className="bx-menu-body" key={tab}>{tab === 'bench' ? <Bench onClose={onClose} /> : tab === 'numbers' ? <Numbers onClose={onClose} /> : tab === 'sums' ? <Library /> : <Kits mine={tab === 'mine'} onClose={onClose} />}</div>
    <Hints of={[['a', 'Choose'], ...(tab === 'numbers' || tab === 'sums' ? [['y', 'See the sum'] as ['y', string]] : []), ['b', 'Back to the rocket']]} /></Panel></div>;
}
const flip = (k: 'xray' | 'explode' | 'markers'): void => { uiSound('tap'); set((s) => ({ view: { ...s.view, [k]: !s.view[k] } })); };
export async function save(): Promise<void> { try { await saveDesign(); toast(`${get().design.name} saved`, { kind: 'good' }); } catch (e) { toast(e instanceof Error ? e.message : 'That did not save. Try again.', { kind: 'bad' }); } }
export const rename = (): void => typeText({ title: 'Rocket name', value: get().design.name, max: 32, done: (v) => { if (v && v !== get().design.name) editDesign((d) => { d.name = v; }); } });
function Bench({ onClose }: { onClose: () => void }): ReactNode {
  const v = useGame((s) => s.view), name = useGame((s) => s.design.name), past = useBench((s) => s.past.length), future = useBench((s) => s.future.length), dirty = useGame((s) => s.design.updatedAt) !== useBench((s) => s.savedAt), career = useCareer((c) => c.on);
  const B = (icon: IconName, title: string, say: string, run: () => void, o: { on?: boolean; off?: boolean; first?: boolean } = {}): ReactNode => o.off ? <div className="bx-item is-off"><Icon name={icon} size={36} /><span><b>{title}</b><small>{say}</small></span></div> : <Spot first={o.first} className={cx('bx-item', o.on && 'is-on')} acts={{ a: run }}><Icon name={icon} size={36} /><span><b>{title}</b><small>{say}</small></span>{o.on !== undefined && <em className={o.on ? undefined : 'is-off'}>{o.on ? 'On' : 'Off'}</em>}</Spot>;
  return <div className="bx-items is-three">{B('save', dirty ? 'Save this rocket' : 'Saved', dirty ? 'Keep it on your shelf' : 'It is on your shelf', () => void save(), { first: true })}{B('edit', 'Change its name', name, rename)}{B('book', 'Logbook', 'Every flight and every rocket', () => emit('go', { phase: 'logbook' }))}
    {B('undo', 'Undo', past ? 'Take back the last change' : 'Nothing to take back', () => { uiSound('tap'); undo(); }, { off: !past })}{B('redo', 'Redo', future ? 'Put it back again' : 'Nothing to put back', () => { uiSound('tap'); redo(); }, { off: !future })}{B(v.pose === 'horizontal' ? 'stand' : 'lay', v.pose === 'horizontal' ? 'Stand it up' : 'Lay it down', 'Turn the rocket on its stand', () => { uiSound('tap'); set((s) => ({ view: { ...s.view, pose: s.view.pose === 'horizontal' ? 'vertical' : 'horizontal' } })); })}
    {B('xray', 'See inside', 'Look through the skin', () => flip('xray'), { on: v.xray })}{B('explode', 'Pull apart', 'Spread the parts out', () => flip('explode'), { on: v.explode })}{B('markers', 'Balance points', 'Weight and air', () => flip('markers'), { on: v.markers })}
    {B('left', career ? 'Back to base' : 'Back to the title', 'Your rocket stays as it is', () => { onClose(); emit('go', { phase: career ? 'site' : 'title' }); })}</div>;
}
function Kits({ mine, onClose }: { mine: boolean; onClose: () => void }): ReactNode {
  const [list, setList] = useState<{ design: RocketDesign; name: string; blurb: string }[] | null>(null), F = useFormat(), career = useCareer((c) => c.on), owned = useCareer((c) => c.owned);
  useEffect(() => { let live = true; void (mine ? loadDb().then((db) => db.listDesigns()).then((l) => l.sort((a, b) => b.updatedAt - a.updatedAt).map((d) => ({ design: d, name: d.name, blurb: '' }))) : loadStarters().then((s) => [{ design: makeDefaultDesign(), name: 'Marmalade', blurb: 'The one on the bench when you first arrive. A friendly all-rounder.' }, ...s])).then((l) => { if (live) setList(l); }).catch(() => { if (live) setList([]); }); return () => { live = false; }; }, [mine]);
  const put = (d: RocketDesign): void => { const now = Date.now(); set({ design: mine ? structuredClone(d) : { ...structuredClone(d), id: uid(), createdAt: now, updatedAt: now }, selected: null }); toast(`${d.name} is on the bench`, { kind: 'good' }); onClose(); };
  const use = (d: RocketDesign): void => { const dirty = get().design.updatedAt !== useBench.getState().savedAt && useBench.getState().past.length > 0; if (dirty) askFirst({ title: `Swap for ${d.name}?`, text: `${get().design.name} has changes you have not saved. LB on the bench brings it back.`, yes: 'Swap', run: () => put(d) }); else put(d); };
  if (!list) return <p className="bx-wait">Fetching the rockets</p>; if (!list.length) return <p className="bx-wait">Nothing saved yet. Choose “Save this rocket” under Bench and it will be kept here.</p>;
  return <Glide><div className="bx-kits">{list.map((k, i) => { const need = career ? lacking(k.design).filter((u) => !owned.includes(u.id)) : [], n = k.design.stages.length; return <Spot key={k.design.id + k.name} first={!i} className={cx('bx-kit', need.length > 0 && 'is-shut')} acts={{ a: () => { if (need.length) { uiSound('error'); toast(`Needs ${need.map((u) => u.name).join(', ')}.`, { kind: 'bad' }); } else use(k.design); } }}><i><RocketProfile design={k.design} horizontal fat={1.35} /></i><b>{k.name}</b><p>{need.length ? <><Icon name="lock" size={18} /> Needs {need.map((u) => u.name).join(', ')}.</> : k.blurb}</p><small>{F(rocketLayout(k.design).length, 'length').text} tall, {n === 1 ? 'one stage' : `${n} stages`}</small></Spot>; })}</div></Glide>;
}
const DATA: { id: Exclude<DataTab, 'maths'>; label: string }[] = [{ id: 'flight', label: 'Flight' }, { id: 'weight', label: 'Weight' }, { id: 'drag', label: 'Drag' }, { id: 'stages', label: 'Motors and stages' }];
function Numbers({ onClose }: { onClose: () => void }): ReactNode {
  const [tab, setTab] = useState<Exclude<DataTab, 'maths'>>('flight'), sel = useGame((s) => s.selected), [first] = useState(sel); useEffect(() => { if (sel !== first && sel) onClose(); }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="bx-numbers"><nav>{DATA.map((d, i) => <Spot key={d.id} first={!i} className={cx('bx-item', tab === d.id && 'is-on')} acts={{ a: () => setTab(d.id) }}><b>{d.label}</b></Spot>)}</nav><Glide key={tab}><div className="bx-data"><SkinCtx.Provider value={TV_SKIN}><DataBody tab={tab} /></SkinCtx.Provider></div></Glide></div>;
}
