/** The workshop on a television: the rocket fills the shed. Left and right walk along its parts, A opens one, the settings sit on the right. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { editDesign, emit, set, useGame } from '@/core/store';
import { SITES } from '@/core/sites';
import type { PartRef } from '@/core/types';
import { affordable, bill, useCareer } from '@/career/state';
import { jobById } from '@/career/jobs';
import { Icon, cx, format, samePart, toast, uiSound, useEquationBus, useFormat, type Quantity } from '@/ui/kit';
import { PartSettings, partName } from '@/ui/workshop/Inspector';
import { partList, useSpec } from '@/ui/workshop/Rail';
import { useTips } from '@/ui/workshop/Strip';
import { SkinCtx } from '@/ui/workshop/skin';
import { redo, startBench, undo, useBench } from '@/ui/workshop/state';
import '@/ui/workshop/workshop.css';
import { Glyph } from '../Glyph';
import { focus } from '../pad';
import { BumperTabs, Foot, Glide, GroupCtx, Panel, TV_SKIN, money, turn, useOffers, type Groups } from './BuildKit';
import { CheckOut } from './BuildCheck';
import { AddPart, BenchMenu } from './BuildMenu';
import { Overlays } from './BuildLearn';

type Kind = PartRef['kind'] | 'basics';
/** which settings go together. The first group takes whatever is not named. */
const GROUPS: Record<Kind, [string, string[]][]> = {
  basics: [['The basics', []]], nose: [['Shape', []], ['Material', ['Made of', 'nose.wall']], ['Colour', ['Colour']]],
  body: [['Size', []], ['Build', ['Made of', 'body.wall', 'adapter.length', 'ignitionDelay']]], adapter: [['Size', []], ['Build', ['Made of', 'body.wall', 'adapter.length', 'ignitionDelay']]],
  fins: [['Shape', []], ['Fitting', ['How many', 'fins.thickness', 'Edge', 'fins.offset', 'fins.cant']], ['Finish', ['Made of', 'Colour', 'Remove these fins']]],
  motor: [['Fuel', []], ['Nozzle', ['motor.diameter', 'motor.throat', 'motor.expansion', 'cluster']], ['Casing', ['Casing', 'motor.casingWall']]],
  recovery: [['Main', []], ['Drogue', ['Drogue', 'recovery.drogue', 'Drogue shape', 'Wait after the top']], ['Look', ['Main shape', 'Main colour', 'Second colour']]],
  payload: [['Carry', []]], boatTail: [['Tail', []]], control: [['Steering', []]], finish: [['Paint', []], ['Nose and fins', ['Nose', 'Fins']], ['Finish', ['Shine', 'Name up the side']]],
};
const title = (p: PartRef | null, many: boolean): string => (p ? partName(p) + (many && p.stage !== undefined && p.kind !== 'finish' ? `, stage ${p.stage + 1}` : '') : 'Whole rocket');
const parts = (d: Parameters<typeof partList>[0]): (PartRef | null)[] => [null, ...partList(d).flatMap((g) => g.parts)];

/* ---------- numbers that are always there ---------- */
function Fact({ label, value, was, q, up, dp, note, tone }: { label: string; value?: number; was?: number; q: Quantity; up?: boolean; dp?: number; note?: string; tone?: string }): ReactNode {
  const imperial = useGame((s) => s.settings.imperial), f = format(value ?? null, q, { imperial, dp }), d = value !== undefined && was !== undefined ? value - was : 0, some = Math.abs(d) > Math.max(Math.abs(value ?? 0) * .002 + 1e-9, dp === 1 ? .05 : 0);
  return <div className={cx('bx-fact', tone && `is-${tone}`)}><small>{label}</small><b>{f.value}{f.unit && <i>{f.unit}</i>}</b><span>{some ? <em className={(d > 0) === !!up ? 'is-good' : 'is-poor'}>{format(d, q, { imperial, signed: true, ref: value, dp }).text}</em> : note}</span></div>;
}
function Facts(): ReactNode {
  const a = useGame((s) => s.analysis), site = useGame((s) => s.launch.site), b = useBench((s) => s.baseline), F = useFormat(); if (!a) return null; const p = a.predicted, s = a.stages[0]!, t = b?.stages[0], air = !!SITES[site].atmosphere, k = s.stability;
  const word = !air ? 'No air here' : k < 0 ? 'Will tumble' : k < 1 ? 'Twitchy' : k <= 3.5 ? 'Steady' : 'Turns into wind', tone = !air ? undefined : k < 0 ? 'bad' : k < 1 || k > 3.5 ? 'warn' : 'good';
  return <div className="bx-facts"><Fact label="Should reach" value={p.apogee} was={b?.predicted.apogee} q="altitude" up note={`from ${SITES[site].name}`} /><Fact label="Top speed" value={p.maxSpeed} was={b?.predicted.maxSpeed} q="speed" up dp={0} note={air ? F(p.maxMach, 'mach').text : undefined} /><Fact label="Stability" value={k} was={t?.stability} q="ratio" dp={1} up note={word} tone={tone} />
    <Fact label="Thrust to weight" value={s.twr} was={t?.twr} q="ratio" dp={1} up note={s.twr < 1 ? 'Stuck on the pad' : s.twr < 4 ? 'A slow start' : s.twr > 25 ? 'Quite a kick' : 'Plenty'} tone={s.twr < 1 ? 'bad' : undefined} /><Fact label="Weight" value={a.massWet} was={b?.massWet} q="mass" note={`${F(a.massDry, 'mass').text} empty`} /></div>;
}
function Head(): ReactNode {
  const name = useGame((s) => s.design.name), d = useGame((s) => s.design), dirty = useBench((s) => s.savedAt) !== d.updatedAt, c = useCareer(), a = useGame((s) => s.analysis), F = useFormat(), job = c.on ? jobById(c.job) : null, cost = c.on ? bill(c, d).total : 0, goal = job?.stars.find((g) => g.height)?.height, up = a?.predicted.apogee ?? 0;
  return <header className="bx-head ws-mark-top"><h1>{name}{dirty && <i aria-label="Not saved" />}</h1>{c.on && <p><b>{job ? job.title : 'Test flight'}</b><span className={cx(!!goal && up < goal && 'is-short')}>{goal ? `Needs ${F(goal, 'altitude').text}` : job ? job.stars[0]!.text : 'This one does not pay'}</span><span>You have {money(c.cash)}</span><span className={cx(!affordable(c, cost) && 'is-short')}>Launch {money(cost)}</span></p>}</header>;
}

/* ---------- one part ---------- */
function Settings({ part, start, onClose, onHop }: { part: PartRef | null; start: string | null; onClose: () => void; onHop: (d: number) => void }): ReactNode {
  const kind: Kind = part?.kind ?? 'basics', many = useGame((s) => s.design.stages.length > 1), spec = useSpec(useGame((s) => s.design)), all = GROUPS[kind], find = useCallback((k: string): string => all.find(([, l]) => l.includes(k))?.[0] ?? all[0]![0], [all]), startGroup = start ? start === 'body.material' || start === 'fins.material' ? find('Made of') : start === 'motor.casing' ? 'Casing' : start === 'recovery.mainShape' ? 'Look' : find(start) : all[0]![0];
  const [now, setNow] = useState(startGroup), [live, setLive] = useState<Record<string, number>>({}), [help, setHelp] = useState<HTMLElement | null>(null), [aside, setAside] = useState<HTMLElement | null>(null), tabs = all.filter(([g]) => live[g]).map(([g]) => ({ id: g, label: g }));
  const note = useCallback((g: string, n: number) => setLive((l) => ({ ...l, [g]: (l[g] ?? 0) + n })), []), ctx = useMemo<Groups>(() => ({ now, of: (k) => find(k), note, help, aside }), [now, find, note, help, aside]);
  useEffect(() => { if (!start) return; const t = setTimeout(() => { const e = document.querySelector<HTMLElement>(`[data-row="${start}"]`); if (e) focus(e, false); }, 60); return () => clearTimeout(t); }, [start]);
  useEffect(() => { if (tabs.length && !tabs.some((t) => t.id === now)) setNow(tabs[0]!.id); }, [live]); // eslint-disable-line react-hooks/exhaustive-deps
  const by = (n: number): void => { if (tabs.length > 1) setNow(turn(tabs, now, n)); };
  return <GroupCtx.Provider value={ctx}><Panel className="bx-edit" on={{ b: onClose, x: () => { uiSound('tap'); undo(); }, lb: () => by(-1), rb: () => by(1), lt: () => onHop(-1), rt: () => onHop(1) }}>
    <aside className="bx-aside" data-nav="off" ref={setAside} />
    <section className="bx-side"><header><h2>{title(part, many)}</h2><small>{part ? spec(part) : 'Four settings that change the most'}</small></header><BumperTabs of={tabs} value={now} />
      <Glide><div className="bx-rows" key={now}><SkinCtx.Provider value={TV_SKIN}><PartSettings /></SkinCtx.Provider></div></Glide><div className="bx-help" ref={setHelp} /></section>
  </Panel></GroupCtx.Provider>;
}

/* ---------- choosing a part ---------- */
function Tip({ onShow }: { onShow: (p: PartRef) => void }): ReactNode {
  const tips = useTips(), [i, setI] = useState(0), t = tips[Math.min(i, tips.length - 1)], fix = (): void => { if (!t) return; if (t.fix) { editDesign(t.fix.run); toast(`${t.fix.label}. Done`, { kind: 'good' }); } else if (t.part) onShow(t.part); };
  tipActs.fix = fix; tipActs.next = () => { if (tips.length > 1) { uiSound('tap'); setI((Math.min(i, tips.length - 1) + 1) % tips.length); } }; useEffect(() => () => { tipActs.fix = tipActs.next = () => { /* no tip up */ }; }, []);
  if (!t) return null; return <div className={cx('bx-tip', `is-${t.level}`)}><Icon name={t.level === 'danger' ? 'danger' : t.level === 'warn' ? 'warning' : 'tip'} size={30} /><p>{t.text}</p><span>{(t.fix || t.part) && <><Glyph b="rt" />{t.fix ? t.fix.label : 'Show me'}</>}{tips.length > 1 && <><Glyph b="lt" />Next ({Math.min(i, tips.length - 1) + 1} of {tips.length})</>}</span></div>;
}
const tipActs = { fix: (): void => { /* no tip up */ }, next: (): void => { /* no tip up */ } };
type Over = 'edit' | 'add' | 'bench' | 'check' | null;
export function BuildScreen(): ReactNode {
  const d = useGame((s) => s.design), view = useGame((s) => s.view), career = useCareer((c) => c.on), list = useMemo(() => parts(d), [d]), [i, setI] = useState(() => 1), [over, setOver] = useState<Over>(null), [start, setStart] = useState<string | null>(null), spec = useSpec(d), at = Math.min(i, list.length - 1), part = list[at]!, many = d.stages.length > 1, past = useBench((s) => s.past.length);
  useOffers(); useEffect(() => { startBench(); set({ selected: null }); emit('framePart', { part: null }); return () => set({ hovered: null }); }, []);
  // the highlight on the rocket itself
  useEffect(() => { set({ hovered: over ? null : part }); }, [part, over]);
  const open = useCallback((p: PartRef | null, control: string | null = null): void => { const n = parts(useGame.getState().design).findIndex((q) => q === p || samePart(q, p)); if (n >= 0) setI(n); uiSound(p ? 'snap' : 'open'); set({ selected: p }); emit('framePart', { part: p && ['finish', 'control'].includes(p.kind) ? null : p }); setStart(control); setOver('edit'); }, []);
  const shut = (): void => { uiSound('close'); set({ selected: null }); emit('framePart', { part: null }); setOver(null); }, move = (n: number): void => { uiSound('tap'); setI((at + n + list.length) % list.length); };
  const hop = (n: number): void => open(list[(at + n + list.length) % list.length]!);
  // the D-pad also zooms the bench camera, so put the framing back after every move
  useEffect(() => { const back = (): void => { const p = useGame.getState().selected; emit('framePart', { part: p && ['finish', 'control'].includes(p.kind) ? null : p }); }; window.addEventListener('tv:move', back); return () => window.removeEventListener('tv:move', back); }, []);
  // "To change it" in an equation brings you straight to the setting
  const go = useEquationBus((s) => s.focus), seen = useRef(go?.nonce); useEffect(() => { if (go && go.nonce !== seen.current) { seen.current = go.nonce; open(useGame.getState().selected, go.control); } }, [go, open]);
  // picking a row in the numbers does the same
  const sel = useGame((s) => s.selected); useEffect(() => { if (sel && over === 'bench') open(sel); }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps
  const look = (): void => { uiSound('tap'); set((s) => ({ view: { ...s.view, xray: !s.view.xray && !s.view.explode, explode: s.view.xray } })); }, seeing = view.explode ? 'Put it together' : view.xray ? 'Pull it apart' : 'See inside';
  const outside = (): void => { uiSound('open'); if (career) setOver('check'); else emit('go', { phase: 'site' }); }, name = (n: number): string => title(list[(at + n + list.length) % list.length]!, many);
  return <div className={cx('ak-root bx', over && `is-${over}`)}>
    <Panel className="bx-shop" on={{ left: () => move(-1), right: () => move(1), up: () => { /* one row */ }, down: () => { /* one row */ }, a: () => open(part), x: () => { uiSound('open'); setOver('add'); }, y: () => { uiSound('open'); setOver('bench'); }, menu: outside, view: look, lb: () => { uiSound('tap'); undo(); }, rb: () => { uiSound('tap'); redo(); }, rt: () => tipActs.fix(), lt: () => tipActs.next(), b: () => emit('go', { phase: career ? 'site' : 'title' }) }}>
      <Head />{over !== 'edit' && <Tip onShow={open} />}
      <div className="bx-base ws-mark-low"><Facts />{over !== 'edit' && <div className="bx-reel"><span>{name(-1)}</span><Icon name="left" size={34} /><div key={at}><b>{title(part, many)}</b><small>{part ? spec(part) : 'Four settings that change the most'}</small></div><Icon name="right" size={34} /><span>{name(1)}</span></div>}</div>
      <i className="ws-rail bx-mark" aria-hidden="true" /><i className="ws-inspector bx-mark" aria-hidden="true" /><i className="ws-strip bx-mark" aria-hidden="true" /><i className="ws-bar bx-mark" aria-hidden="true" /><Marks edit={over === 'edit'} />
      {over === 'edit' ? <Foot of={[['dpad', 'Change'], ['rs', 'Turn it'], !!past && ['x', 'Undo'], ['lt', 'Part before'], ['rt', 'Next part'], ['b', 'Done']]} /> : <Foot of={[['a', 'Change'], ['x', 'Add a part'], ['y', 'Bench'], ['view', seeing], !!past && ['lb', 'Undo'], ['rs', 'Turn it'], ['menu', 'Take it outside']]} />}
    </Panel>
    {over === 'edit' && <Settings key={part ? part.kind + (part.stage ?? '') + (start ?? '') : 'b'} part={part} start={start} onClose={shut} onHop={hop} />}
    {over === 'add' && <AddPart onClose={() => setOver(null)} onDone={(p) => { if (p) open(p); else { setOver(null); setI((n) => Math.min(n, parts(useGame.getState().design).length - 1)); } }} />}
    {over === 'bench' && <BenchMenu onClose={() => setOver(null)} />}{over === 'check' && <CheckOut onClose={() => setOver(null)} />}<Overlays />
  </div>;
}
/** tells the camera which part of the picture is clear, through the same names it looks for on a phone (WorkshopStage.measure) */
function Marks({ edit }: { edit: boolean }): ReactNode {
  useLayoutEffect(() => {
    const put = (): void => { const q = (s: string): DOMRect | undefined => document.querySelector(s)?.getBoundingClientRect(), set_ = (s: string, x: number, y: number, w: number, h: number): void => { const e = document.querySelector<HTMLElement>(`.bx-mark.${s}`); if (e) e.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`; }; const top = q('.bx-head'), low = q('.ws-mark-low'), side = q('.bx-side'), art = q('.bx-aside'); set_('ws-rail', 0, 0, edit && art?.height ? art.right : 1, 10); set_('ws-bar', 0, 0, 10, (top?.bottom ?? 60) / .6); set_('ws-strip', 0, low?.top ?? 520, 10, 10); set_('ws-inspector', edit ? side?.left ?? 780 : innerWidth, 0, 10, 10); };
    put(); const t = setTimeout(put, 80); return () => clearTimeout(t);
  });
  return null;
}
