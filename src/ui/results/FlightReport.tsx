/** The report body, used on the results screen and again in the logbook. */
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { FlightRecord } from '@/core/types';
import { SITES } from '@/core/sites';
import { db } from '@/data';
import type { EquationId } from '@/learn/ids';
import { Button, Icon, LineChart, RocketProfile, Segmented, cx, openEquation, quantityColour, toast, uiSound, useFormat, type ChartEvent, type LineChartProps, type Quantity, type Series } from '@/ui/kit';
import { evaluateMission, type PastFlight } from '@/ui/missions/missions';
import { Stars } from '@/ui/missions/MissionPicker';
import { EVENT_NAMES, eventText, evTone } from '../flight/events';
import { signedClock } from '../flight/bits';
import { ReplayBar } from './ReplayDriver';
import { scrub, useReplay } from './replay';
import { OUTCOMES, tellStory, toCsv, velocityBudget, type Budget } from './story';

export interface ReportProps { flight: FlightRecord; /** what the workshop said this flight would do */ predicted?: { apogee: number; maxSpeed: number; maxGLoad?: number; flightTime: number; landingSpeed: number; drift: number } | null }

export function FlightReport({ flight, predicted }: ReportProps): ReactNode {
  const past = usePast(), story = useMemo(() => tellStory(flight, predicted?.apogee), [flight, predicted]);
  const mission = useMemo(() => (flight.missionId ? evaluateMission(flight.missionId, flight, past) : null), [flight, past]);
  const o = OUTCOMES[flight.summary.outcome], when = new Date(flight.createdAt);
  return (
    <article className="ar-report">
      <header className="ar-head">
        <div className="ar-art"><RocketProfile design={flight.design} fat={1.5} /></div>
        <div><p className="ar-meta"><span className={cx('ar-stamp', `is-${o.tone}`)}><Icon name={o.tone === 'good' ? 'check' : o.tone === 'warn' ? 'warning' : 'danger'} size={18} />{o.label}</span><span>{flight.design.name}, {SITES[flight.launch.site].name}, {when.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></p>
          <h1>{story.headline}</h1></div>
      </header>
      <ul className="ar-story">{story.sentences.map((s, i) => <li key={i} className={s.tone && `is-${s.tone}`}>{s.tone === 'tip' && <Icon name="tip" size={20} />}<span>{s.text}{s.eq && <button type="button" className="ar-why" aria-label="Show the equation" onClick={(e) => openEquation(s.eq!, { flight, mode: 'results', anchor: e.currentTarget })}>ƒ</button>}</span></li>)}</ul>

      {mission && <section className="ar-mission"><header><h2>{mission.mission.title}</h2><Stars n={mission.stars} size={28} /></header>
        {mission.broken.length > 0 && <p className="ar-broken"><Icon name="warning" size={18} />No stars this time, because a rule was missed: {mission.broken.join('. ')}.</p>}
        <ul>{mission.goals.map((g, i) => <li key={i} className={cx(g.met && 'is-met')}><Icon name={g.met ? 'star' : 'starOutline'} size={20} /><span>{g.text}</span><b>{g.actual}</b></li>)}</ul></section>}

      <BigStats flight={flight} predicted={predicted} past={past} />
      <BudgetBar flight={flight} />
      <Charts flight={flight} />
      <Notes flight={flight} />
    </article>
  );
}

export function usePast(): PastFlight[] {
  const [p, set] = useState<PastFlight[]>([]);
  useEffect(() => { let live = true; const load = (): void => { void db.listFlights().then((f) => { if (live) set(f); }).catch(() => { /* no history, no comparison */ }); }; load(); const off = db.onChange(load); return () => { live = false; off(); }; }, []);
  return p;
}

/* ---------- big numbers ---------- */
export interface BigRow { label: string; v: number; q: Quantity; eq: EquationId; pred?: number; best: number | null; low?: boolean; dp?: number; show?: boolean; record: boolean }
export function bigRows(flight: FlightRecord, p: ReportProps['predicted'], past: PastFlight[]): BigRow[] {
  const s = flight.summary, others = past.filter((f) => f.id !== flight.id), safe = others.filter((f) => ['landed', 'hardLanding'].includes(f.summary.outcome)), touched = ['landed', 'hardLanding', 'crashed'].includes(s.outcome);
  const best = (list: PastFlight[], get: (f: PastFlight) => number, low = false): number | null => { const v = list.map(get).filter(Number.isFinite); return v.length ? (low ? Math.min(...v) : Math.max(...v)) : null; };
  const rows: Omit<BigRow, 'record'>[] = [
    { label: 'Height reached', v: s.apogee, q: 'altitude', eq: 'coastHeight', pred: p?.apogee, best: best(others, (f) => f.summary.apogee) },
    { label: 'Top speed', v: s.maxSpeed, q: 'speed', eq: 'tsiolkovsky', pred: p?.maxSpeed, best: best(others, (f) => f.summary.maxSpeed), dp: 0 },
    { label: 'Hardest push', v: s.maxGLoad, q: 'gload', eq: 'gLoad', pred: p?.maxGLoad, best: null, dp: 1 },
    { label: 'Time in the air', v: s.flightTime, q: 'time', eq: 'terminalVelocity', pred: p?.flightTime, best: best(others, (f) => f.summary.flightTime), dp: s.flightTime >= 600 ? 1 : 0 },
    { label: 'Landing speed', v: s.landingSpeed, q: 'speed', eq: 'terminalVelocity', pred: p?.landingSpeed, best: best(safe, (f) => f.summary.landingSpeed, true), low: true, dp: s.landingSpeed < 20 ? 1 : 0, show: touched },
    { label: 'From the pad', v: s.drift, q: 'altitude', eq: 'windDrift', pred: p?.drift, best: best(safe, (f) => f.summary.drift, true), low: true, show: touched },
  ];
  return rows.filter((r) => r.show !== false).map((r) => ({ ...r, record: r.best !== null && (r.low ? r.v < r.best && s.outcome !== 'crashed' : r.v > r.best) }));
}
function BigStats({ flight, predicted, past }: { flight: FlightRecord; predicted: ReportProps['predicted']; past: PastFlight[] }): ReactNode {
  const fmt = useFormat(), rows = bigRows(flight, predicted, past);
  return (
    <section className="ar-stats" aria-label="Key numbers">{rows.map((r, i) => {
      const record = r.record, t = fmt(r.v, r.q, { dp: r.dp });
      return <button type="button" key={r.label} className={cx(i === 0 && 'is-hero')} onClick={(e) => openEquation(r.eq, { flight, mode: 'results', anchor: e.currentTarget })}>
        <span>{r.label}</span><b>{t.value}<small>{t.unit}</small></b>
        <em>{r.pred !== undefined && Number.isFinite(r.pred) && <i>Forecast {fmt(r.pred, r.q, { ref: r.v, dp: r.dp }).text}</i>}{r.best !== null && (record ? <i className="is-record"><Icon name="trophy" size={16} />New best</i> : <i>Your best {fmt(r.best, r.q, { dp: r.dp }).text}</i>)}</em></button>; })}</section>
  );
}

/* ---------- velocity budget ---------- */
export const PARTS: { k: Exclude<keyof Budget, 'ideal'>; name: string; colour: string; eq: EquationId; say: string }[] = [
  { k: 'speed', name: 'Kept as speed', colour: 'var(--q-velocity)', eq: 'tsiolkovsky', say: 'what the rocket actually gained' },
  { k: 'drag', name: 'Lost to drag', colour: 'var(--q-drag)', eq: 'drag', say: 'spent shoving air aside' },
  { k: 'gravity', name: 'Lost to gravity', colour: 'var(--q-weight)', eq: 'gravityLoss', say: 'spent holding it up while it climbed' },
];
function BudgetBar({ flight }: { flight: FlightRecord }): ReactNode {
  const b = velocityBudget(flight), fmt = useFormat(); if (b.ideal < 5) return null;
  return (
    <section className="ar-budget"><h2>Where the speed went</h2><p>The motor{flight.design.stages.length > 1 ? 's' : ''} had <b>{fmt(b.ideal, 'speed', { dp: 0 }).text}</b> to give. That is the budget; here is the bill.</p>
      <div className="ar-budget-bar">{PARTS.filter((p) => b[p.k] / b.ideal > 0.004).map((p) => <button key={p.k} type="button" style={{ '--c': p.colour, flexGrow: b[p.k] } as CSSProperties} title={`${p.name}: ${fmt(b[p.k], 'speed', { dp: 0 }).text}, ${Math.round((b[p.k] / b.ideal) * 100)}%`} aria-label={`${p.name}: ${fmt(b[p.k], 'speed', { dp: 0 }).text}`} onClick={(e) => openEquation(p.eq, { flight, mode: 'results', anchor: e.currentTarget })}>{b[p.k] / b.ideal > 0.13 && <span>{Math.round((b[p.k] / b.ideal) * 100)}%</span>}</button>)}</div>
      <ul>{PARTS.map((p) => <li key={p.k}><i style={{ background: p.colour }} /><span><b>{fmt(b[p.k], 'speed', { dp: 0 }).text}</b> {p.name.toLowerCase()}<small>{p.say}</small></span></li>)}</ul></section>
  );
}

/* ---------- charts ---------- */
const V = quantityColour('velocity').fill;
export type ChartRange = 'burn' | 'climb' | 'all';
export const RANGES: { id: ChartRange; label: string }[] = [{ id: 'burn', label: 'Motor burn' }, { id: 'climb', label: 'Climb' }, { id: 'all', label: 'Whole flight' }];
export type FlightChart = LineChartProps & { title: string };
/** every chart of a flight, ready for <LineChart>, sharing one crosshair with the replay */
export function useFlightCharts(flight: FlightRecord, range: ChartRange): FlightChart[] {
  const tl = flight.telemetry, air = SITES[flight.launch.site].atmosphere !== null, t = useReplay((s) => (s.touched ? s.t : null)), s = flight.summary;
  const climbEnd = Math.min(tl.t.at(-1) ?? 1, s.timeToApogee * 1.01 + 0.2), burnEnd = Math.min(climbEnd, s.burnTime * 1.5 + 0.5);
  const xMax = range === 'burn' ? burnEnd : range === 'climb' ? climbEnd : tl.t.at(-1) ?? 1;
  const cut = useMemo(() => { let n = tl.t.findIndex((v) => v > xMax); if (n < 0) n = tl.t.length; const c = (a: number[]): number[] => a.slice(0, n), x = c(tl.t); const g = SITES[flight.launch.site];
    const weight = tl.mass.map((m, i) => m * g.g0 * (g.radius / (g.radius + tl.altitude[i]!)) ** 2);
    return { x, altitude: c(tl.altitude), speed: c(tl.speed), mach: c(tl.mach), g: c(tl.gLoad), thrust: c(tl.thrust), drag: c(tl.drag), weight: c(weight), stability: c(tl.stability) }; }, [tl, xMax, flight.launch.site]);
  const ev = useMemo<ChartEvent[]>(() => flight.events.filter((e) => e.bodyId === 0 && !['ignition', 'liftoff', 'railExit'].includes(e.type) && e.t <= xMax).map((e) => ({ x: e.t, label: EVENT_NAMES[e.type], major: ['apogee', 'burnout', 'mach1'].includes(e.type) })), [flight.events, xMax]);
  const one = (id: string, label: string, y: number[], colour: string, area = false): Series[] => [{ id, label, x: cut.x, y, colour, area }];
  const common = { xMin: 0, xMax, cursor: t !== null && t <= xMax ? t : null, onCursor: (v: number | null) => { if (v !== null) scrub(v); }, onPick: scrub, height: 150 };
  const finStart = tl.t.findIndex((v) => v > 0.4), stab = cut.stability.slice(Math.max(0, finStart)), stabX = cut.x.slice(Math.max(0, finStart));
  const inAir = (x: FlightChart): FlightChart[] => (air ? [x] : []);
  return [
    { ...common, height: 190, className: 'is-wide', title: 'Height', yQuantity: 'altitude', series: one('altitude', 'Height', cut.altitude, quantityColour('altitude').fill, true), events: ev },
    { ...common, title: 'Speed', yQuantity: 'speed', series: one('speed', 'Speed', cut.speed, V) },
    ...inAir({ ...common, title: 'Mach number', yQuantity: 'number', series: one('mach', 'Mach', cut.mach, V), refLines: s.maxMach > 0.8 ? [{ y: 1, label: 'Speed of sound, Mach' }] : [] }),
    { ...common, height: 190, className: 'is-wide', title: 'Forces', yQuantity: 'force', events: ev, series: [{ id: 'thrust', label: 'Thrust', x: cut.x, y: cut.thrust, colour: 'var(--q-thrust)' }, { id: 'weight', label: 'Weight', x: cut.x, y: cut.weight, colour: 'var(--q-weight)' }, ...(air ? [{ id: 'drag', label: 'Drag', x: cut.x, y: cut.drag, colour: 'var(--q-drag)', dash: true }] : [])] },
    { ...common, title: 'Felt acceleration', yQuantity: 'gload', series: one('g', 'Felt g', cut.g, 'var(--ink-2)') },
    ...inAir({ ...common, title: 'Stability', yQuantity: 'calibre', series: [{ id: 'stability', label: 'Stability', x: stabX, y: stab, colour: quantityColour('size').fill }], refLines: [{ y: 1, label: 'Needs at least' }] }),
  ];
}
function Charts({ flight }: { flight: FlightRecord }): ReactNode {
  const [range, setRange] = useState<ChartRange>('climb'), charts = useFlightCharts(flight, range);
  return (
    <section className="ar-charts"><header><h2>The flight, second by second</h2><Segmented label="Part of the flight" value={range} onChange={setRange} options={RANGES} /></header>
      <p className="ak-hint">Slide along any chart. The others follow, and so does the rocket.</p>
      <div className="ar-scrub"><ReplayBar /></div>
      <div className="ar-chart-grid">
        {charts.map((c) => <LineChart key={c.title} {...c} />)}
      </div>
      <ol className="ar-events">{flight.events.filter((e) => e.bodyId === 0).map((e) => <li key={e.type + e.t}><button type="button" onClick={() => { uiSound('tap'); scrub(e.t); }}><time>{signedClock(e.t)}</time><i className={`is-${evTone(e.type)}`} /><span><b>{EVENT_NAMES[e.type]}</b> {eventText(e)}</span></button></li>)}</ol>
    </section>
  );
}

/* ---------- notes and export ---------- */
function Notes({ flight }: { flight: FlightRecord }): ReactNode {
  const [text, setText] = useState(flight.notes), [saved, setSaved] = useState(flight.notes);
  useEffect(() => { setText(flight.notes); setSaved(flight.notes); }, [flight.id]);
  const save = async (): Promise<void> => { try { await db.saveNotes(flight.id, text); setSaved(text); toast('Note saved', { kind: 'good' }); } catch { toast('The note could not be saved. Try once more.', { kind: 'bad' }); } };
  const csv = (): void => { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([toCsv(flight)], { type: 'text/csv' })); a.href = u; a.download = `${flight.design.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'rocket'}-${new Date(flight.createdAt).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); };
  return (
    <section className="ar-notes"><h2>Notes to yourself</h2><textarea value={text} maxLength={2000} rows={3} placeholder="What would you change next time?" aria-label="Notes" onChange={(e) => setText(e.target.value)} />
      <div><Button icon="save" disabled={text === saved} onClick={() => void save()}>Save note</Button><Button variant="quiet" icon="download" onClick={csv}>Download the data (CSV)</Button></div></section>
  );
}
