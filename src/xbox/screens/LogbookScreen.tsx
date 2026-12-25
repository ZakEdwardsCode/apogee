/** The logbook on a television: walls of cards, one highlight, nothing to scroll. LB and RB turn the pages. */
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { emit, set, useGame } from '@/core/store';
import { SITES, SITE_LIST } from '@/core/sites';
import { uid } from '@/core/defaults';
import type { FlightRecord, RocketDesign, SiteId, Telemetry } from '@/core/types';
import { db, FriendlyError, type FlightListItem } from '@/data';
import { Icon, LineChart, RocketProfile, cx, rocketLayout, toast, uiSound, useFormat, type IconName, type Quantity } from '@/ui/kit';
import { MissionBrief, Stars, chooseMission, missionNumber } from '@/ui/missions/MissionPicker';
import { MISSIONS, missionById, propellantMass, type Mission } from '@/ui/missions/missions';
import { useProgress } from '@/ui/missions/progress';
import { StatsBoard } from '@/ui/career/StatsBoard';
import { diffDesigns } from '@/ui/logbook/diff';
import { Spark, useLibrary, when } from '@/ui/logbook/LogbookScreen';
import { openReplayFor } from '@/ui/results/replay';
import { watchReplay } from '@/ui/results/ResultsScreen';
import { OUTCOMES } from '@/ui/results/story';
import { Hints } from '../Glyph';
import { BumperTabs, Choose, Foot, Glide, OneGroup, Panel, Press, Spot, askFirst, turn } from './BuildKit';
import { typeText } from './BuildKeys';
import { Overlays } from './BuildLearn';
import { NumbersPage, StoryPage, Verdict, useCharts, writeNote } from './ResultsPanels';
import './Logbook.css';

type Tab = 'launches' | 'rockets' | 'records' | 'totals' | 'missions';
const TABS: { id: Tab; label: string }[] = [{ id: 'launches', label: 'Launches' }, { id: 'rockets', label: 'My rockets' }, { id: 'records', label: 'Records' }, { id: 'totals', label: 'Totals' }, { id: 'missions', label: 'Missions' }];
const COMPARE = ['#1f8fff', '#ff5a1f', '#17a865', '#7a4dff'], home = ['landed', 'hardLanding'];
/** `copy` leaves the saved one alone */
function load(d: RocketDesign): void { set({ design: { ...structuredClone(d), updatedAt: Date.now() }, selected: null }); toast(`${d.name} is on the bench`, { kind: 'good' }); emit('go', { phase: 'workshop' }); }
const Wait = ({ children }: { children: ReactNode }): ReactNode => <p className="bx-wait">{children}</p>;
const Stamp = ({ f }: { f: FlightListItem }): ReactNode => { const o = OUTCOMES[f.summary.outcome]; return <span className={cx('rx-stamp', `is-${o.tone}`)}><Icon name={o.tone === 'good' ? 'check' : o.tone === 'warn' ? 'warning' : 'danger'} size={18} />{o.label}</span>; };

interface Find { q: string; site: SiteId | 'all'; end: 'all' | 'good' | 'bad'; sort: 'newest' | 'highest' | 'fastest' | 'longest' }
const ALL: Find = { q: '', site: 'all', end: 'all', sort: 'newest' }, SORTS = { newest: 'Newest first', highest: 'Highest first', fastest: 'Fastest first', longest: 'Longest first' };
export function LogbookScreen(): ReactNode {
  const { flights, designs } = useLibrary(), [tab, setTab] = useState<Tab>('launches'), [open, setOpen] = useState<string | null>(null), [find, setFind] = useState(ALL), [asking, setAsking] = useState(false), [picked, setPicked] = useState<string[]>([]), [comparing, setComparing] = useState(false), [mission, setMission] = useState<Mission | null>(null), [lit, setLit] = useState<string | null>(null);
  const chosen = picked.filter((id) => flights?.some((f) => f.id === id)), by = (n: number) => () => { setLit(null); setTab(turn(TABS, tab, n)); }, out = (): void => { uiSound('close'); emit('go', { phase: 'workshop' }); }, rocket = designs?.find((d) => d.id === lit);
  const shown = useMemo(() => { const words = find.q.toLowerCase().split(/\s+/).filter(Boolean), v = { newest: (f: FlightListItem) => f.createdAt, highest: (f: FlightListItem) => f.summary.apogee, fastest: (f: FlightListItem) => f.summary.maxSpeed, longest: (f: FlightListItem) => f.summary.flightTime }[find.sort];
    return (flights ?? []).filter((f) => { const o = OUTCOMES[f.summary.outcome], text = `${f.design.name} ${SITES[f.launch.site].name} ${o.label} ${missionById(f.missionId)?.title ?? ''} ${f.notes}`.toLowerCase(); return words.every((w) => text.includes(w)) && (find.site === 'all' || f.launch.site === find.site) && (find.end === 'all' || (o.tone === 'good') === (find.end === 'good')); }).sort((a, b) => v(b) - v(a)); }, [flights, find]);
  const pick = (): void => { if (!lit) return; if (!chosen.includes(lit) && chosen.length === 4) { uiSound('error'); toast('Four at a time is the most a chart can take.'); return; } uiSound('snap'); setPicked(chosen.includes(lit) ? chosen.filter((x) => x !== lit) : [...chosen, lit]); };
  const copy = async (d: RocketDesign): Promise<void> => { const now = Date.now(); try { await db.saveDesign({ ...structuredClone(d), id: uid(), name: `${d.name} copy`.slice(0, 40), createdAt: now, updatedAt: now }); toast(`Made a copy of ${d.name}`, { kind: 'good' }); } catch { toast('The copy could not be saved.', { kind: 'bad' }); } };
  const bin = (d: RocketDesign): void => askFirst({ title: `Remove ${d.name}?`, text: 'It comes off your shelf for good. Flights you made with it stay in the logbook.', yes: 'Remove it', no: 'Keep it', run: () => void db.deleteDesign(d.id).then(() => toast(`${d.name} is gone from the shelf`)).catch(() => toast('That rocket could not be removed.', { kind: 'bad' })) });
  const compare = (): void => { if (chosen.length < 2) { uiSound('error'); toast('Pick at least two launches with X first.'); } else { uiSound('open'); setComparing(true); } }, some = !!flights?.length, filtered = find.q || find.site !== 'all' || find.end !== 'all';
  return <div className="ak-root lx"><Panel className="lx-screen" on={{ lb: by(-1), rb: by(1), b: out, menu: () => { if (tab === 'launches' && some) compare(); }, x: () => { if (tab === 'launches') pick(); else if (tab === 'rockets' && rocket) void copy(rocket); }, y: () => { if (tab === 'launches' && some) { uiSound('open'); setAsking(true); } else if (tab === 'rockets' && rocket) bin(rocket); } }}>
    <header className="lx-head"><h1>Logbook</h1><BumperTabs of={TABS} value={tab} /></header>
    <div className="lx-page" key={tab}>{!flights || !designs ? <Wait>Fetching your logbook</Wait>
      : tab === 'launches' ? (!some ? <Wait>No launches yet. Every rocket you fly lands in here with its picture, its numbers and how it ended.</Wait> : <><p className="lx-sub"><b>{shown.length}</b> {shown.length === 1 ? 'launch' : 'launches'}, {SORTS[find.sort].toLowerCase()}{filtered && ', filtered'}{chosen.length > 0 && <span>{chosen.length} picked to compare</span>}</p>{shown.length ? <Launches list={shown} chosen={chosen} onOpen={setOpen} onLit={setLit} /> : <Wait>Nothing matches that. Press Y to change what you are looking for.</Wait>}</>)
        : tab === 'rockets' ? <Rockets designs={designs} flights={flights} onLit={setLit} /> : tab === 'records' ? <Records flights={flights} onOpen={setOpen} /> : tab === 'totals' ? <Glide><Spot first className="lx-totals"><StatsBoard /></Spot></Glide> : <Missions onOpen={setMission} />}</div>
    <Foot of={[tab === 'launches' && some ? ['a', 'Open'] : tab === 'rockets' && !!rocket ? ['a', 'Put on the bench'] : tab === 'records' || tab === 'missions' ? ['a', 'Open'] : null, tab === 'launches' && some && ['x', lit && chosen.includes(lit) ? 'Leave out' : 'Pick to compare'], tab === 'launches' && chosen.length > 1 && ['menu', `Compare ${chosen.length}`], tab === 'launches' && some && ['y', 'Sort and find'], tab === 'rockets' && !!rocket && ['x', 'Make a copy'], tab === 'rockets' && !!rocket && ['y', 'Remove'], ['b', 'Back to the workshop']]} />
  </Panel>
    {asking && flights && <Finder find={find} flights={flights} onFind={setFind} onClose={() => setAsking(false)} />}
    {open && <Detail id={open} onClose={() => setOpen(null)} />}{comparing && <Compare list={chosen.map((id) => flights!.find((f) => f.id === id)!)} onClose={() => setComparing(false)} onClear={() => { setComparing(false); setPicked([]); }} />}
    {mission && <Brief m={mission} onClose={() => setMission(null)} />}<Overlays /></div>;
}

/* ---------- the walls ---------- */
/** draws a few rows at a time, so a long logbook opens at once */
function useSome<T>(list: T[], start: number): { list: T[]; near: (i: number) => void } { const [n, setN] = useState(start); return { list: list.slice(0, n), near: (i) => { if (i > n - 9) setN((x) => (x < list.length ? x + 16 : x)); } }; }
function Launches({ list, chosen, onOpen, onLit }: { list: FlightListItem[]; chosen: string[]; onOpen: (id: string) => void; onLit: (id: string) => void }): ReactNode {
  const F = useFormat(), some = useSome(list, 16);
  return <Glide><div className="lx-wall">{some.list.map((f, i) => { const m = missionById(f.missionId); return <div key={f.id} onFocus={() => { onLit(f.id); some.near(i); }}><Spot first={!i} className={cx('lx-card', chosen.includes(f.id) && 'is-picked')} acts={{ a: () => { uiSound('open'); onOpen(f.id); } }}>
    <figure className={`at-${f.launch.site}`}>{f.thumbnail ? <img src={f.thumbnail} alt="" /> : <RocketProfile design={f.design} fat={1.8} height="82%" />}<Stamp f={f} />{chosen.includes(f.id) && <em><Icon name="check" size={24} /></em>}<Spark values={f.spark} /></figure>
    <b>{f.design.name}</b><p><strong>{F(f.summary.apogee, 'altitude').text}</strong><strong>{F(f.summary.maxSpeed, 'speed', { dp: 0 }).text}</strong></p><small>{SITES[f.launch.site].name}</small><small>{m ? <><Icon name="star" size={16} /> {m.title}</> : when(f.createdAt)}</small></Spot></div>; })}</div></Glide>;
}
function Rockets({ designs, flights, onLit }: { designs: RocketDesign[]; flights: FlightListItem[]; onLit: (id: string) => void }): ReactNode {
  const F = useFormat(), now = useGame((s) => s.design.id), some = useSome(designs, 16); if (!designs.length) return <Wait>The shelf is empty. Save a rocket in the workshop and it will stand here, ready to fly again.</Wait>;
  return <Glide><div className="lx-wall">{some.list.map((d, i) => { const mine = flights.filter((f) => f.design.id === d.id), best = Math.max(0, ...mine.map((f) => f.summary.apogee)); return <div key={d.id} onFocus={() => { onLit(d.id); some.near(i); }}><Spot first={!i} className="lx-card is-rocket" acts={{ a: () => load(d) }}><figure><RocketProfile design={d} fat={1.35} height="88%" />{d.id === now && <span className="rx-stamp">On the bench</span>}</figure>
    <b>{d.name}</b><p><strong>{mine.length ? F(best, 'altitude').text : 'Not flown yet'}</strong>{mine.length > 0 && <span>{mine.length} {mine.length === 1 ? 'launch' : 'launches'}</span>}</p><small>{F(rocketLayout(d).length, 'length').text} tall, {['one stage', 'two stages', 'three stages'][d.stages.length - 1]}</small><small>{F(propellantMass(d), 'mass').text} of propellant</small></Spot></div>; })}</div></Glide>;
}
function Records({ flights, onOpen }: { flights: FlightListItem[]; onOpen: (id: string) => void }): ReactNode {
  const F = useFormat(); if (!flights.length) return <Wait>No records to beat yet, which makes today the easiest day to set one.</Wait>;
  const down = flights.filter((f) => home.includes(f.summary.outcome)), top = (l: FlightListItem[], v: (f: FlightListItem) => number): FlightListItem | undefined => l.reduce<FlightListItem | undefined>((b, f) => (!b || v(f) > v(b) ? f : b), undefined);
  const cards: [IconName, string, FlightListItem | undefined, (f: FlightListItem) => string][] = [['altitude', 'Highest', top(flights, (f) => f.summary.apogee), (f) => F(f.summary.apogee, 'altitude').text], ['speed', 'Fastest', top(flights, (f) => f.summary.maxSpeed), (f) => F(f.summary.maxSpeed, 'speed', { dp: 0 }).text], ['fast', 'Most supersonic', top(flights.filter((f) => f.summary.maxMach >= 1), (f) => f.summary.maxMach), (f) => `Mach ${f.summary.maxMach.toFixed(2)}`], ['clock', 'Longest in the air', top(flights, (f) => f.summary.flightTime), (f) => F(f.summary.flightTime, 'time', { dp: f.summary.flightTime >= 600 ? 1 : 0 }).text], ['target', 'Closest to the pad', top(down, (f) => -f.summary.drift), (f) => F(f.summary.drift, 'altitude').text], ['chute', 'Softest landing', top(down, (f) => -f.summary.landingSpeed), (f) => F(f.summary.landingSpeed, 'speed', { dp: 1 }).text]];
  const best = SITE_LIST.map((s) => ({ s, f: top(flights.filter((f) => f.launch.site === s.id), (f) => f.summary.apogee) })), hi = Math.max(1000, ...best.map((b) => b.f?.summary.apogee ?? 0)), w = (v: number): number => Math.max(.03, Math.log(Math.max(v, 10) / 10) / Math.log(hi / 10));
  return <Glide><div className="lx-records">{cards.map(([icon, label, f, say], i) => <Spot key={label} first={!i} className={cx('lx-record', !f && 'is-open')} acts={{ a: () => { if (f) { uiSound('open'); onOpen(f.id); } } }}><span><Icon name={icon} size={28} />{label}</span><b>{f ? say(f) : 'Still open'}</b><small>{f ? `${f.design.name}, ${SITES[f.launch.site].name}` : 'Nobody has done it yet'}</small></Spot>)}
    <h2>Best height at each place</h2>{best.map(({ s, f }) => <Spot key={s.id} className="lx-bar" acts={{ a: () => { if (f) { uiSound('open'); onOpen(f.id); } } }}><span>{s.name}</span><i>{f && <i style={{ width: `${w(f.summary.apogee) * 100}%` }} />}</i><b>{f ? F(f.summary.apogee, 'altitude').text : 'Not visited yet'}</b></Spot>)}<p className="bx-soft">Each step along a bar is ten times higher than the last, or the Moon would squash the rest flat.</p></div></Glide>;
}
function Missions({ onOpen }: { onOpen: (m: Mission) => void }): ReactNode {
  const p = useProgress(), total = Object.values(p.missions).reduce((s, m) => s + m.stars, 0), on = useGame((s) => s.missionId), next = MISSIONS.find((m) => !p.missions[m.id]?.stars);
  return <Glide><div className="lx-missions"><p className="lx-sub"><b>{total}</b> of {MISSIONS.length * 3} stars</p>{[...new Set(MISSIONS.map((m) => m.chapter))].map((c) => <section key={c}><h2>{c}</h2><div className="lx-wall">{MISSIONS.filter((m) => m.chapter === c).map((m) => <Spot key={m.id} first={m === (next ?? MISSIONS[0])} className="lx-mission" acts={{ a: () => { uiSound('open'); onOpen(m); } }}><span>{missionNumber(m)}{on === m.id && <em>Chosen</em>}</span><b>{m.title}</b><small>{m.site ? SITES[m.site].name : 'Any site'}</small><Stars n={p.missions[m.id]?.stars ?? 0} size={26} /></Spot>)}</div></section>)}</div></Glide>;
}
function Brief({ m, onClose }: { m: Mission; onClose: () => void }): ReactNode {
  const won = useProgress().missions[m.id]?.stars ?? 0, on = useGame((s) => s.missionId === m.id), go = (): void => { uiSound('success'); chooseMission(m); emit('go', { phase: 'workshop' }); toast(`${m.title} is on. Build something for it.`, { kind: 'good' }); };
  return <div className="ak-root bx-veil"><Panel className="bx-ask lx-brief" on={{ a: go, b: onClose, x: () => { if (on) { chooseMission(null); toast('No goals now. Fly as you like.'); onClose(); } } }}><p>{missionNumber(m)}, {m.site ? SITES[m.site].name : 'any site'}<Stars n={won} size={28} /></p><h2>{m.title}</h2><MissionBrief m={m} /><Hints of={[['a', won ? 'Fly it again' : 'Take it on'], ...(on ? [['x', 'Drop it'] as ['x', string]] : []), ['b', 'Back']]} /></Panel></div>;
}
function Finder({ find, flights, onFind, onClose }: { find: Find; flights: FlightListItem[]; onFind: (f: Find) => void; onClose: () => void }): ReactNode {
  const [help, setHelp] = useState<HTMLElement | null>(null), opt = (o: Record<string, string>): { id: string; label: string }[] => Object.entries(o).map(([id, label]) => ({ id, label }));
  return <div className="ak-root bx-veil is-side"><Panel className="bx-drawer" on={{ b: onClose, y: onClose, x: () => { uiSound('tap'); onFind(ALL); } }}><h2>Sort and find</h2><OneGroup help={help}><div className="bx-rows">
    <Choose name="Order" value={find.sort} options={opt(SORTS)} onChange={(v) => onFind({ ...find, sort: v as Find['sort'] })} /><Choose name="Place" value={find.site} options={[{ id: 'all', label: 'Everywhere' }, ...SITE_LIST.filter((s) => flights.some((f) => f.launch.site === s.id)).map((s) => ({ id: s.id as string, label: s.name }))]} onChange={(v) => onFind({ ...find, site: v as Find['site'] })} />
    <Choose name="Ending" value={find.end} options={opt({ all: 'Any ending', good: 'Came home', bad: 'Went wrong' })} onChange={(v) => onFind({ ...find, end: v as Find['end'] })} /><Press icon="search" onClick={() => typeText({ title: 'Find a flight', value: find.q, max: 40, done: (q) => onFind({ ...find, q }) })}>{find.q ? `Looking for “${find.q}”` : 'Find by name'}</Press></div></OneGroup><div className="bx-help" ref={setHelp} />
    <Hints of={[['left', 'Change'], ['x', 'Show everything'], ['b', 'Done']]} /></Panel></div>;
}

/* ---------- one flight ---------- */
type Page = 'story' | 'numbers' | 'charts' | 'more';
const PAGES: { id: Page; label: string }[] = [{ id: 'story', label: 'Story' }, { id: 'numbers', label: 'Numbers' }, { id: 'charts', label: 'Charts' }, { id: 'more', label: 'What next' }];
function Detail({ id, onClose }: { id: string; onClose: () => void }): ReactNode {
  const [s, setS] = useState<{ flight?: FlightRecord; error?: string }>({}); useEffect(() => { let live = true; db.getFlight(id).then((flight) => { if (live) { openReplayFor(flight); setS({ flight }); } }).catch((e: unknown) => { if (live) setS({ error: e instanceof FriendlyError ? e.message : 'That flight could not be opened.' }); }); return () => { live = false; }; }, [id]);
  return s.flight ? <Report flight={s.flight} onNote={(notes) => setS({ flight: { ...s.flight!, notes } })} onClose={onClose} /> : <div className="ak-root bx-veil"><Panel className="bx-menu" on={{ b: onClose }}><Wait>{s.error ?? 'Unpacking the flight data'}</Wait><Hints of={[['b', 'Back']]} /></Panel></div>;
}
function Report({ flight: f, onNote, onClose }: { flight: FlightRecord; onNote: (t: string) => void; onClose: () => void }): ReactNode {
  const [tab, setTab] = useState<Page>('story'), charts = useCharts(f), by = (n: number) => () => setTab(turn(PAGES, tab, n)), watch = (): void => { uiSound('open'); watchReplay(f); };
  const remove = (): void => askFirst({ title: 'Remove this launch?', text: `${f.design.name}, ${when(f.createdAt)}. It leaves your logbook for good.`, yes: 'Remove it', no: 'Keep it', run: () => void db.deleteFlight(f.id).then(() => { onClose(); toast('Launch removed'); }).catch(() => toast('That launch could not be removed.', { kind: 'bad' })) });
  const item = (icon: IconName, title: string, say: string, run: () => void, first = false, bad = false): ReactNode => <Spot first={first} className={cx('bx-item', bad && 'is-bad')} acts={{ a: run }}><Icon name={icon} size={36} /><span><b>{title}</b><small>{say}</small></span></Spot>;
  return <div className="ak-root bx-veil"><Panel className="bx-menu lx-report" on={{ b: onClose, lb: by(-1), rb: by(1), x: watch, ...(tab === 'charts' && { left: charts.keys.left, right: charts.keys.right, up: charts.keys.up, down: charts.keys.down, y: charts.keys.range }) }}>
    <aside><RocketProfile design={f.design} fat={1.5} height="100%" /></aside><section><Verdict flight={f} /><BumperTabs of={PAGES} value={tab} /><div className="rx-page" key={tab}>{tab === 'story' ? <StoryPage flight={f} /> : tab === 'numbers' ? <NumbersPage flight={f} /> : tab === 'charts' ? charts.page
      : <div className="bx-items">{item('replay', 'Watch the replay', 'See the whole flight again', watch, true)}{item('rocket', 'Put this rocket on the bench', 'Just as it flew that day', () => load(f.design))}{item('edit', f.notes ? 'Change your note' : 'Write a note', f.notes || 'Something to remember it by', () => writeNote(f, onNote))}{item('trash', 'Remove this launch', 'It leaves the logbook for good', remove, false, true)}</div>}</div></section>
    <Hints of={tab === 'charts' ? [['up', 'Up, down: chart'], ['left', 'Left, right: move along it'], ['y', `Showing ${charts.range.toLowerCase()}`], ['x', 'Watch replay'], ['b', 'Back']] : [['x', 'Watch replay'], ...(tab === 'more' ? [['a', 'Choose'] as ['a', string]] : [['y', 'Why?'] as ['y', string]]), ['b', 'Back']]} /></Panel></div>;
}

/* ---------- side by side ---------- */
const METRICS: { id: 'altitude' | 'speed' | 'mach' | 'thrust' | 'drag' | 'gLoad'; label: string; q: Quantity }[] = [{ id: 'altitude', label: 'Height', q: 'altitude' }, { id: 'speed', label: 'Speed', q: 'speed' }, { id: 'mach', label: 'Mach', q: 'number' }, { id: 'thrust', label: 'Thrust', q: 'force' }, { id: 'drag', label: 'Drag', q: 'force' }, { id: 'gLoad', label: 'Felt g', q: 'gload' }];
const SIDES: { id: 'chart' | 'results' | 'rockets'; label: string }[] = [{ id: 'chart', label: 'Chart' }, { id: 'results', label: 'Results' }, { id: 'rockets', label: 'The rockets' }];
function Compare({ list, onClose, onClear }: { list: FlightListItem[]; onClose: () => void; onClear: () => void }): ReactNode {
  const F = useFormat(), [tab, setTab] = useState(SIDES[0]!.id), [k, setK] = useState(0), [climb, setClimb] = useState(true), [all, setAll] = useState(false), [tele, setTele] = useState<Record<string, Telemetry> | null>(null), [failed, setFailed] = useState(false), key = list.map((f) => f.id).join();
  useEffect(() => { let live = true; void Promise.all(key.split(',').map(async (id) => [id, (await db.getFlight(id)).telemetry] as const)).then((e) => { if (live) setTele(Object.fromEntries(e)); }).catch(() => { if (live) setFailed(true); }); return () => { live = false; }; }, [key]);
  const m = METRICS[k]!, names = list.map((f, i) => (list.some((g, j) => j !== i && g.design.name === f.design.name) ? `${f.design.name} (${i + 1})` : f.design.name)), xMax = climb ? Math.max(...list.map((f) => f.summary.timeToApogee), 1) * 1.05 : undefined, by = (n: number) => () => setTab(turn(SIDES, tab, n)), metric = (n: number) => () => { uiSound('tap'); setK((k + n + METRICS.length) % METRICS.length); };
  const series = useMemo(() => (tele ? list.map((f, i) => { const t = tele[f.id]!, n = xMax ? t.t.findIndex((v) => v > xMax) : -1, c = (a: number[]): number[] => (n < 0 ? a : a.slice(0, n)); return { id: f.id, label: names[i]!, x: c(t.t), y: c(t[m.id]), colour: COMPARE[i]!, dash: i % 2 === 1 }; }) : []), [key, tele, m, xMax]); // eslint-disable-line react-hooks/exhaustive-deps
  const S = (label: string, f: (x: FlightListItem) => string): { label: string; values: string[]; differs: boolean } => ({ label, values: list.map(f), differs: false }), rows = tab === 'rockets' ? diffDesigns(list.map((f) => f.design)).filter((r) => all || r.differs) : [S('Place', (f) => SITES[f.launch.site].name), S('Ending', (f) => OUTCOMES[f.summary.outcome].label), S('Height', (f) => F(f.summary.apogee, 'altitude').text), S('Top speed', (f) => F(f.summary.maxSpeed, 'speed', { dp: 0 }).text), S('Hardest push', (f) => F(f.summary.maxGLoad, 'gload', { dp: 1 }).text), S('Lost to drag', (f) => F(f.summary.dragLoss, 'speed', { dp: 0 }).text), S('Lost to gravity', (f) => F(f.summary.gravityLoss, 'speed', { dp: 0 }).text), S('Landing speed', (f) => (f.summary.landingSpeed > 0 ? F(f.summary.landingSpeed, 'speed', { dp: 1 }).text : '–')), S('From the pad', (f) => F(f.summary.drift, 'altitude').text), S('Wind', (f) => (SITES[f.launch.site].atmosphere ? F(f.launch.weather.windSpeed, 'speed', { dp: 1 }).text : 'none'))];
  return <div className="ak-root bx-veil"><Panel className="bx-menu lx-compare" on={{ b: onClose, x: onClear, lb: by(-1), rb: by(1), ...(tab === 'chart' && { left: metric(-1), right: metric(1), y: () => { uiSound('tap'); setClimb(!climb); } }), ...(tab === 'rockets' && { y: () => { uiSound('tap'); setAll(!all); } }) }}>
    <header><h2>Side by side</h2><BumperTabs of={SIDES} value={tab} /></header><ul className="lx-key">{list.map((f, i) => <li key={f.id}><i style={{ background: COMPARE[i] } as CSSProperties} /><b>{names[i]}</b><small>{when(f.createdAt)}</small></li>)}</ul>
    <div className="bx-menu-body" key={tab}>{tab === 'chart' ? <div className="rx-charts"><nav>{METRICS.map((x, i) => <span key={x.id} className={cx(i === k && 'is-on')}>{x.label}</span>)}</nav>{failed ? <Wait>The data for one of these launches could not be fetched. Check your connection and open this again.</Wait> : tele ? <div className="bx-paper rx-chart"><LineChart title={m.label} yQuantity={m.q} series={series} height={370} xMin={0} xMax={xMax} table={false} /></div> : <Wait>Unpacking the flight data</Wait>}</div>
      : rows.length ? <Glide key={String(all)}><div className="lx-table">{rows.map((r, i) => <Spot key={r.label} first={!i} className={cx(all && r.differs && 'is-diff')}><span>{r.label}</span>{r.values.map((v, j) => <b key={j}>{v}</b>)}</Spot>)}</div></Glide> : <Wait>The rockets are identical. Only the place, weather or aim changed.</Wait>}</div>
    <Hints of={[...(tab === 'chart' ? [['left', 'Another number'], ['y', climb ? 'Show the whole flight' : 'Only the climb']] as ['left' | 'y', string][] : tab === 'rockets' ? [['y', all ? 'Only the differences' : 'Every part']] as ['y', string][] : []), ['x', 'Clear the picks'], ['b', 'Back']]} /></Panel></div>;
}
