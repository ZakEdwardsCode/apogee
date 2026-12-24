import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { emit, set, useGame } from '@/core/store';
import { SITES, SITE_LIST } from '@/core/sites';
import { uid } from '@/core/defaults';
import type { FlightRecord, RocketDesign, SiteId, Telemetry } from '@/core/types';
import { db, FriendlyError, type FlightListItem } from '@/data';
import { AccountButton, useUser } from '@/ui/account';
import { Button, EquationToggle, Icon, IconButton, LineChart, RocketProfile, Segmented, Sheet, Tabs, cx, rocketLayout, toast, uiSound, useFormat, useMedia, type IconName, type Quantity } from '@/ui/kit';
import { chooseMission, MissionBoard } from '@/ui/missions/MissionPicker';
import { missionById, propellantMass, type PastFlight } from '@/ui/missions/missions';
import { FlightReport } from '../results/FlightReport';
import { openReplayFor } from '../results/replay';
import { useReplayClock } from '../results/ReplayDriver';
import { watchReplay } from '../results/ResultsScreen';
import { OUTCOMES } from '../results/story';
import { diffDesigns } from './diff';
import { StatsBoard } from '@/ui/career/StatsBoard';
import '../results/results.css';
import './logbook.css';

type Tab = 'launches' | 'rockets' | 'records' | 'missions';
type Sort = 'newest' | 'highest' | 'fastest' | 'longest';
/** order the comparison colours are handed out in; checked for colour blindness as a set */
const COMPARE = ['#1f8fff', '#ff5a1f', '#17a865', '#7a4dff'];

export function useLibrary(): { flights: FlightListItem[] | null; designs: RocketDesign[] | null } {
  const [flights, setF] = useState<FlightListItem[] | null>(null), [designs, setD] = useState<RocketDesign[] | null>(null);
  useEffect(() => { let live = true; const load = (): void => { void Promise.all([db.listFlights(), db.listDesigns()]).then(([f, d]) => { if (live) { setF(f); setD(d); } }).catch(() => { if (live) { setF((v) => v ?? []); setD((v) => v ?? []); } }); }; load(); const a = db.onChange(load), b = db.onUser(load); return () => { live = false; a(); b(); }; }, []);
  return { flights, designs };
}

/** Mount while phase === 'logbook'. Fills the window. */
export function LogbookScreen({ initialTab = 'launches' }: { initialTab?: Tab }): ReactNode {
  const { flights, designs } = useLibrary(), [tab, setTab] = useState<Tab>(initialTab), [open, setOpen] = useState<string | null>(null), small = useMedia('(max-width: 720px)');
  useReplayClock();
  return (
    <div className="ak-root al-page"><div className="al-scroll ak-scroll">
      <header className="al-top"><div className="al-top-in"><IconButton icon="arrowLeft" label="Back to the workshop" onClick={() => emit('go', { phase: 'workshop' })} /><h1>Logbook</h1><AccountButton /></div>
        <Tabs className="al-tabs" label="Logbook pages" value={tab} onChange={setTab} options={[{ id: 'launches', label: 'Launches', icon: small ? undefined : 'book' }, { id: 'rockets', label: small ? 'Rockets' : 'My rockets', icon: small ? undefined : 'rocket' }, { id: 'records', label: 'Records', icon: small ? undefined : 'trophy' }, { id: 'missions', label: 'Missions', icon: small ? undefined : 'star' }]} /></header>
      <main className="al-main">
        {!flights || !designs ? <p className="al-wait">Fetching your logbook</p>
          : tab === 'launches' ? <Launches flights={flights} onOpen={setOpen} /> : tab === 'rockets' ? <Rockets designs={designs} flights={flights} /> : tab === 'records' ? <Records flights={flights} onOpen={setOpen} />
            : <MissionBoard onStart={(m) => { chooseMission(m); emit('go', { phase: 'workshop' }); toast(`${m.title} is on. Build something for it.`, { kind: 'good' }); }} />}
      </main></div>
      <Detail id={open} onClose={() => setOpen(null)} />
    </div>
  );
}

/* ---------- small pictures ---------- */
export function Spark({ values, tone }: { values: number[]; tone?: string }): ReactNode {
  if (values.length < 2) return null; const W = 150, H = 42, top = Math.max(...values, 1), x = (i: number): number => 3 + (i / (values.length - 1)) * (W - 6), y = (v: number): number => H - 3 - (Math.max(0, v) / top) * (H - 9), d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(''), k = values.indexOf(Math.max(...values));
  return <svg className="al-spark" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" style={{ '--c': tone ?? 'var(--q-altitude)' } as CSSProperties}><path d={`${d}L${x(values.length - 1)} ${H - 3}L3 ${H - 3}Z`} className="is-area" /><path d={d} /><circle cx={x(k)} cy={y(values[k]!)} r="4" /></svg>;
}
/** The launch photo, or a drawn stand-in tinted for the place. */
function Thumb({ f }: { f: FlightListItem }): ReactNode {
  return <div className={cx('al-thumb', `at-${f.launch.site}`)}>{f.thumbnail ? <img src={f.thumbnail} alt="" loading="lazy" /> : <><i /><RocketProfile design={f.design} fat={1.8} height="78%" /></>}</div>;
}
const Stamp = ({ f }: { f: PastFlight }): ReactNode => { const o = OUTCOMES[f.summary.outcome], icon: IconName = o.tone === 'good' ? 'check' : o.tone === 'warn' ? 'warning' : 'danger'; return <span className={cx('ar-stamp al-stamp', `is-${o.tone}`)}><Icon name={icon} size={16} />{o.label}</span>; };
export function when(ms: number): string {
  const d = new Date(ms), days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 864e5), time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return days <= 0 ? `Today, ${time}` : days === 1 ? `Yesterday, ${time}` : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }) + `, ${time}`;
}
function Empty({ icon, title, text, action, run }: { icon: IconName; title: string; text: string; action: string; run: () => void }): ReactNode {
  return <div className="al-empty"><span><Icon name={icon} size={46} /></span><h2>{title}</h2><p>{text}</p><Button variant="primary" size="l" iconRight="arrowRight" onClick={run}>{action}</Button></div>;
}

/* ---------- launches ---------- */
function Launches({ flights, onOpen }: { flights: FlightListItem[]; onOpen: (id: string) => void }): ReactNode {
  const fmt = useFormat(), [q, setQ] = useState(''), [site, setSite] = useState<SiteId | 'all'>('all'), [end, setEnd] = useState<'all' | 'good' | 'bad'>('all'), [sort, setSort] = useState<Sort>('newest'), [picked, setPicked] = useState<string[]>([]), [comparing, setComparing] = useState(false);
  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const by: Record<Sort, (f: FlightListItem) => number> = { newest: (f) => f.createdAt, highest: (f) => f.summary.apogee, fastest: (f) => f.summary.maxSpeed, longest: (f) => f.summary.flightTime };
    return flights.filter((f) => { const text = `${f.design.name} ${SITES[f.launch.site].name} ${OUTCOMES[f.summary.outcome].label} ${missionById(f.missionId)?.title ?? ''} ${f.notes}`.toLowerCase(), good = OUTCOMES[f.summary.outcome].tone === 'good';
      return words.every((w) => text.includes(w)) && (site === 'all' || f.launch.site === site) && (end === 'all' || good === (end === 'good')); }).sort((a, b) => by[sort](b) - by[sort](a));
  }, [flights, q, site, end, sort]);
  const chosen = picked.filter((id) => flights.some((f) => f.id === id));
  if (!flights.length) return <Empty icon="rocket" title="No launches yet" text="Every rocket you fly lands in here with its photo, its numbers and what went wrong. The first page is the best one." action="Build a rocket" run={() => emit('go', { phase: 'workshop' })} />;
  const pick = (id: string): void => { uiSound('snap'); if (!chosen.includes(id) && chosen.length === 4) { toast('Four at a time is the most a chart can take.'); return; } setPicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]); };
  return (
    <>
      <div className="al-tools">
        <label className="al-search"><Icon name="search" size={20} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a flight" aria-label="Find a flight" /></label>
        <Pick label="Place" value={site} onChange={setSite} options={[['all', 'Everywhere'], ...SITE_LIST.filter((s) => flights.some((f) => f.launch.site === s.id)).map((s): [SiteId, string] => [s.id, s.name])]} />
        <Pick label="Ending" value={end} onChange={setEnd} options={[['all', 'Any ending'], ['good', 'Came home'], ['bad', 'Went wrong']]} />
        <Pick label="Order" value={sort} onChange={setSort} options={[['newest', 'Newest'], ['highest', 'Highest'], ['fastest', 'Fastest'], ['longest', 'Longest']]} />
      </div>
      {shown.length === 0 && <div className="al-none"><p>Nothing matches that.</p><Button size="s" onClick={() => { setQ(''); setSite('all'); setEnd('all'); }}>Show every launch</Button></div>}
      <ul className="al-list">{shown.map((f) => { const m = missionById(f.missionId), on = chosen.includes(f.id);
        return <li key={f.id} className={cx('al-row', on && 'is-picked')}>
          <button type="button" className="al-open" onClick={() => { uiSound('open'); onOpen(f.id); }} aria-label={`Open ${f.design.name}, ${when(f.createdAt)}`} />
          <Thumb f={f} />
          <div className="al-shape" aria-hidden="true"><RocketProfile design={f.design} fat={1.5} /></div>
          <div className="al-name"><b>{f.design.name}</b><span>{SITES[f.launch.site].name}, {when(f.createdAt).replace(/^[TY]/, (c) => c.toLowerCase())}</span><div><Stamp f={f} />{m && <em><Icon name="star" size={14} />{m.title}</em>}</div></div>
          <Spark values={f.spark} />
          <dl><div><dt>Height</dt><dd>{fmt(f.summary.apogee, 'altitude').text}</dd></div><div><dt>Top speed</dt><dd>{fmt(f.summary.maxSpeed, 'speed', { dp: 0 }).text}</dd></div></dl>
          <button type="button" className="al-tick" role="checkbox" aria-checked={on} aria-label={`Compare ${f.design.name}`} onClick={() => pick(f.id)}><i>{on && <Icon name="check" size={18} />}</i><span>Compare</span></button>
        </li>; })}</ul>
      {chosen.length > 0 && <div className="al-comparebar ak-card"><span>{chosen.length === 1 ? 'Pick another launch to compare with' : `${chosen.length} launches picked`}</span><Button variant="quiet" onClick={() => setPicked([])}>Clear</Button><Button variant="primary" icon="chart" disabled={chosen.length < 2} onClick={() => setComparing(true)}>Compare</Button></div>}
      <Compare ids={comparing ? chosen : null} flights={flights} onClose={() => setComparing(false)} />
    </>
  );
}
function Pick<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: [T, string][] }): ReactNode {
  return <label className="al-pick"><select aria-label={label} value={value} onChange={(e) => { uiSound('tap'); onChange(e.target.value as T); }}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select><Icon name="down" size={18} /></label>;
}

/* ---------- one flight ---------- */
function useFlight(id: string | null): { flight: FlightRecord | null; error: string | null } {
  const [s, setS] = useState<{ flight: FlightRecord | null; error: string | null }>({ flight: null, error: null });
  useEffect(() => { setS({ flight: null, error: null }); if (!id) return; let live = true; db.getFlight(id).then((flight) => { if (live) { openReplayFor(flight); setS({ flight, error: null }); } }).catch((e: unknown) => { if (live) setS({ flight: null, error: e instanceof FriendlyError ? e.message : 'That flight could not be opened.' }); }); return () => { live = false; openReplayFor(null); }; }, [id]);
  return s;
}
function Detail({ id, onClose }: { id: string | null; onClose: () => void }): ReactNode {
  const { flight, error } = useFlight(id), [sure, setSure] = useState(false); useEffect(() => setSure(false), [id]);
  const remove = async (): Promise<void> => { if (!flight) return; try { await db.deleteFlight(flight.id); onClose(); toast('Launch removed', { action: { label: 'Put it back', run: () => void db.saveFlight(flight) } }); } catch { toast('That launch could not be removed.', { kind: 'bad' }); } };
  return (
    <Sheet open={id !== null} onClose={onClose} wide title="Flight report" actions={<EquationToggle />} footer={flight && <div className="al-foot">{sure ? <><span>Remove this launch for good?</span><Button variant="danger" onClick={() => void remove()}>Remove it</Button><Button onClick={() => setSure(false)}>Keep it</Button></>
      : <><Button variant="primary" icon="rocket" onClick={() => loadDesign(flight.design)}>Load rocket</Button><Button icon="replay" onClick={() => { onClose(); watchReplay(flight); }}>Watch replay</Button><IconButton icon="trash" label="Remove this launch" variant="plain" onClick={() => setSure(true)} /></>}</div>}>
      {error ? <p className="aa-note is-bad"><Icon name="warning" />{error}</p> : flight ? <FlightReport flight={flight} /> : <p className="al-wait">Unpacking the flight data</p>}
    </Sheet>
  );
}
/** Puts a copy on the bench, so the logged rocket stays as it flew. */
function loadDesign(d: RocketDesign, copy = false): void {
  const now = Date.now(); set({ design: { ...structuredClone(d), ...(copy && { id: uid(), name: `${d.name} copy`.slice(0, 40), createdAt: now }), updatedAt: now }, selected: null });
  toast(`${d.name} is on the bench.`, { kind: 'good' }); emit('go', { phase: 'workshop' });
}

/* ---------- compare ---------- */
const METRICS: { id: 'altitude' | 'speed' | 'mach' | 'thrust' | 'drag' | 'gLoad'; label: string; q: Quantity }[] = [{ id: 'altitude', label: 'Height', q: 'altitude' }, { id: 'speed', label: 'Speed', q: 'speed' }, { id: 'mach', label: 'Mach', q: 'number' }, { id: 'thrust', label: 'Thrust', q: 'force' }, { id: 'drag', label: 'Drag', q: 'force' }, { id: 'gLoad', label: 'Felt g', q: 'gload' }];
function Compare({ ids, flights, onClose }: { ids: string[] | null; flights: FlightListItem[]; onClose: () => void }): ReactNode {
  const fmt = useFormat(), small = useMedia('(max-width: 720px)'), [metric, setMetric] = useState<(typeof METRICS)[number]['id']>('altitude'), [whole, setWhole] = useState<'climb' | 'all'>('climb'), [tele, setTele] = useState<Record<string, Telemetry>>({}), [failed, setFailed] = useState(false), [all, setAll] = useState(false);
  const key = ids?.join() ?? '';
  useEffect(() => { if (!key) return; let live = true; setFailed(false); void Promise.all(key.split(',').map(async (id) => [id, (await db.getFlight(id)).telemetry] as const)).then((e) => { if (live) setTele(Object.fromEntries(e)); }).catch(() => { if (live) setFailed(true); }); return () => { live = false; }; }, [key]);
  const list = useMemo(() => (key ? key.split(',').map((id) => flights.find((f) => f.id === id)).filter((f): f is FlightListItem => !!f) : []), [key, flights]);
  const names = list.map((f, i) => (list.some((g, j) => j !== i && g.design.name === f.design.name) ? `${f.design.name}, ${new Date(f.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : f.design.name));
  const m = METRICS.find((x) => x.id === metric)!, xMax = whole === 'climb' ? Math.max(...list.map((f) => f.summary.timeToApogee), 1) * 1.05 : undefined;
  const series = useMemo(() => list.flatMap((f, i) => { const t = tele[f.id]; if (!t) return []; const n = xMax ? t.t.findIndex((v) => v > xMax) : -1, c = (a: number[]): number[] => (n < 0 ? a : a.slice(0, n)); return [{ id: f.id, label: names[i]!, x: c(t.t), y: c(t[metric]), colour: COMPARE[i]!, dash: i % 2 === 1 }]; }), [list, tele, metric, xMax]);
  const diffs = useMemo(() => diffDesigns(list.map((f) => f.design)), [list]), rows = diffs.filter((r) => all || r.differs), S = (label: string, f: (x: FlightListItem) => string): [string, string[]] => [label, list.map(f)];
  const results = [S('Place', (f) => SITES[f.launch.site].name), S('Ending', (f) => OUTCOMES[f.summary.outcome].label), S('Height', (f) => fmt(f.summary.apogee, 'altitude').text), S('Top speed', (f) => fmt(f.summary.maxSpeed, 'speed', { dp: 0 }).text), S('Hardest push', (f) => fmt(f.summary.maxGLoad, 'gload', { dp: 1 }).text), S('Lost to drag', (f) => fmt(f.summary.dragLoss, 'speed', { dp: 0 }).text), S('Lost to gravity', (f) => fmt(f.summary.gravityLoss, 'speed', { dp: 0 }).text), S('Landing speed', (f) => (f.summary.landingSpeed > 0 ? fmt(f.summary.landingSpeed, 'speed', { dp: 1 }).text : '–')), S('From the pad', (f) => fmt(f.summary.drift, 'altitude').text), S('Wind', (f) => (SITES[f.launch.site].atmosphere ? fmt(f.launch.weather.windSpeed, 'speed', { dp: 1 }).text : 'none'))];
  return (
    <Sheet open={ids !== null} onClose={onClose} wide title="Side by side">
      <div className="al-compare">
        <div className="al-cmp-tools">{small ? <Pick label="What to compare" value={metric} onChange={setMetric} options={METRICS.map((x) => [x.id, x.label])} /> : <Segmented label="What to compare" value={metric} onChange={setMetric} options={METRICS.map((x) => ({ id: x.id, label: x.label }))} />}<Segmented label="How much" value={whole} onChange={setWhole} options={[{ id: 'climb', label: 'Climb' }, { id: 'all', label: 'Whole flight' }]} /></div>
        {failed ? <p className="aa-note is-bad"><Icon name="warning" />The data for one of these launches could not be fetched. Check your connection and open this again.</p> : series.length === list.length ? <LineChart title={m.label} yQuantity={m.q} series={series} height={small ? 220 : 300} xMin={0} xMax={xMax} /> : <p className="al-wait">Unpacking the flight data</p>}
        <div className="al-table ak-scroll"><table><thead><tr><th />{list.map((f, i) => <th key={f.id}><i style={{ background: COMPARE[i] }} />{names[i]}</th>)}</tr></thead>
          <tbody>{results.map(([l, v]) => <tr key={l}><th>{l}</th>{v.map((x, i) => <td key={i}>{x}</td>)}</tr>)}
            <tr className="is-head"><th colSpan={list.length + 1}>{rows.length && !all ? 'What is different about the rockets' : all ? 'Everything about the rockets' : 'The rockets are identical. Only the place, weather or aim changed'}</th></tr>
            {rows.map((r) => <tr key={r.label} className={cx(all && r.differs && 'is-diff')}><th>{r.label}</th>{r.values.map((v, i) => <td key={i}>{v}</td>)}</tr>)}</tbody></table></div>
        <div><Button size="s" onClick={() => setAll(!all)}>{all ? 'Only show differences' : 'Show every part'}</Button></div>
      </div>
    </Sheet>
  );
}

/* ---------- rockets ---------- */
function Rockets({ designs, flights }: { designs: RocketDesign[]; flights: FlightListItem[] }): ReactNode {
  const fmt = useFormat(), current = useGame((s) => s.design.id);
  const remove = useCallback(async (d: RocketDesign) => { try { await db.deleteDesign(d.id); toast(`${d.name} is gone from the shelf`, { action: { label: 'Put it back', run: () => void db.saveDesign(d) } }); } catch { toast('That rocket could not be removed.', { kind: 'bad' }); } }, []);
  const copy = async (d: RocketDesign): Promise<void> => { const now = Date.now(); try { await db.saveDesign({ ...structuredClone(d), id: uid(), name: `${d.name} copy`.slice(0, 40), createdAt: now, updatedAt: now }); toast(`Made a copy of ${d.name}`, { kind: 'good' }); } catch { toast('The copy could not be saved.', { kind: 'bad' }); } };
  if (!designs.length) return <Empty icon="gallery" title="The shelf is empty" text="Save a rocket in the workshop and it will stand here, ready to fly again or to pull apart for ideas." action="Go to the workshop" run={() => emit('go', { phase: 'workshop' })} />;
  return <ul className="al-shelf">{designs.map((d) => { const mine = flights.filter((f) => f.design.id === d.id), best = Math.max(0, ...mine.map((f) => f.summary.apogee)), g = rocketLayout(d);
    return <li key={d.id}><button type="button" className="al-stand" onClick={() => loadDesign(d)} aria-label={`Load ${d.name}`}><RocketProfile design={d} fat={1.35} height="100%" /></button>
      <div className="al-plate"><h3>{d.name}{d.id === current && <em>On the bench</em>}</h3><p>{fmt(g.length, 'length').text} tall, {d.stages.length === 1 ? 'one stage' : `${d.stages.length === 2 ? 'two' : 'three'} stages`}, {fmt(propellantMass(d), 'mass').text} of propellant</p><p>{mine.length ? `${mine.length} ${mine.length === 1 ? 'launch' : 'launches'}, best ${fmt(best, 'altitude').text}` : 'Not flown yet'}</p>
        <div><Button size="s" variant="primary" onClick={() => loadDesign(d)}>Load</Button><IconButton icon="copy" label={`Copy ${d.name}`} variant="plain" onClick={() => void copy(d)} /><IconButton icon="trash" label={`Delete ${d.name}`} variant="plain" onClick={() => void remove(d)} /></div></div></li>; })}</ul>;
}

/* ---------- records ---------- */
function Records({ flights, onOpen }: { flights: FlightListItem[]; onOpen: (id: string) => void }): ReactNode {
  const fmt = useFormat(), user = useUser();
  if (!flights.length) return <Empty icon="trophy" title="No records to beat" text="Which makes this the easiest day you will ever have to set one." action="Build a rocket" run={() => emit('go', { phase: 'workshop' })} />;
  const down = flights.filter((f) => ['landed', 'hardLanding'].includes(f.summary.outcome)), top = (l: FlightListItem[], v: (f: FlightListItem) => number, low = false): FlightListItem | undefined => l.reduce<FlightListItem | undefined>((b, f) => (!b || (low ? v(f) < v(b) : v(f) > v(b)) ? f : b), undefined);
  const cards: { icon: IconName; label: string; f?: FlightListItem; say: (f: FlightListItem) => string }[] = [
    { icon: 'altitude', label: 'Highest', f: top(flights, (f) => f.summary.apogee), say: (f) => fmt(f.summary.apogee, 'altitude').text }, { icon: 'speed', label: 'Fastest', f: top(flights, (f) => f.summary.maxSpeed), say: (f) => fmt(f.summary.maxSpeed, 'speed', { dp: 0 }).text },
    { icon: 'fast', label: 'Most supersonic', f: top(flights.filter((f) => f.summary.maxMach >= 1), (f) => f.summary.maxMach), say: (f) => `Mach ${f.summary.maxMach.toFixed(2)}` }, { icon: 'clock', label: 'Longest in the air', f: top(flights, (f) => f.summary.flightTime), say: (f) => fmt(f.summary.flightTime, 'time', { dp: f.summary.flightTime >= 600 ? 1 : 0 }).text },
    { icon: 'target', label: 'Closest to the pad', f: top(down, (f) => f.summary.drift, true), say: (f) => fmt(f.summary.drift, 'altitude').text }, { icon: 'chute', label: 'Softest landing', f: top(down, (f) => f.summary.landingSpeed, true), say: (f) => fmt(f.summary.landingSpeed, 'speed', { dp: 1 }).text },
  ];
  return (
    <div className="al-records"><p className="al-total">{user ? `${user.name}, you have` : 'You have'} flown <b>{flights.length}</b> {flights.length === 1 ? 'time' : 'times'}, spent <b>{fmt(flights.reduce((s, f) => s + f.summary.flightTime, 0), 'time', { dp: 0 }).text}</b> in the air and brought <b>{down.length}</b> home.</p>
      <ul className="al-cards">{cards.map((c) => <li key={c.label}><button type="button" disabled={!c.f} onClick={() => c.f && onOpen(c.f.id)}><span><Icon name={c.icon} size={24} />{c.label}</span><b>{c.f ? c.say(c.f) : 'Still open'}</b><small>{c.f ? `${c.f.design.name} at ${SITES[c.f.launch.site].name}` : 'Nobody has done it yet'}</small></button></li>)}</ul>
      <h2>Best height at each place</h2>
      <SiteBars flights={flights} onOpen={onOpen} /><h2>Everything, ever</h2><StatsBoard /></div>
  );
}
/** Bars share a log scale, because the Moon is not playing by the same rules. */
function SiteBars({ flights, onOpen }: { flights: FlightListItem[]; onOpen: (id: string) => void }): ReactNode {
  const fmt = useFormat(), best = SITE_LIST.map((s) => ({ s, f: flights.filter((f) => f.launch.site === s.id).reduce<FlightListItem | undefined>((b, f) => (!b || f.summary.apogee > b.summary.apogee ? f : b), undefined) }));
  const lo = 10, hi = Math.max(1000, ...best.map((b) => b.f?.summary.apogee ?? 0)), w = (v: number): number => Math.max(0.03, Math.log(Math.max(v, lo) / lo) / Math.log(hi / lo));
  return <div className="al-bars">{best.map(({ s, f }) => <button key={s.id} type="button" disabled={!f} title={f ? `${f.design.name}, ${when(f.createdAt)}` : undefined} onClick={() => f && onOpen(f.id)}><span>{s.name}</span><i>{f && <i style={{ width: `${w(f.summary.apogee) * 100}%` }} />}<b>{f ? fmt(f.summary.apogee, 'altitude').text : 'Not visited yet'}</b></i></button>)}<p className="ak-hint">Each step along the bar is ten times higher than the last, or the Moon would squash the rest flat.</p></div>;
}
