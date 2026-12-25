/** The pages of a flight report on a television. Used after a flight and again in the logbook. */
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { SITES } from '@/core/sites';
import type { FlightRecord } from '@/core/types';
import { db } from '@/data';
import { CHAPTERS, jobById } from '@/career/jobs';
import { TROPHIES } from '@/career/story';
import { useCareer, type Slip } from '@/career/state';
import { Icon, LineChart, cx, toast, uiSound, useFormat, useTween } from '@/ui/kit';
import { Face } from '@/ui/career/BaseArt';
import { evaluateMission } from '@/ui/missions/missions';
import { liveAltitude, signedClock, useScale } from '@/ui/flight/bits';
import { EVENT_NAMES, evTone } from '@/ui/flight/events';
import { PARTS, RANGES, bigRows, usePast, useFlightCharts, type ChartRange, type ReportProps } from '@/ui/results/FlightReport';
import { flightEnd, scrub, useReplay, valueAt } from '@/ui/results/replay';
import { OUTCOMES, tellStory, velocityBudget } from '@/ui/results/story';
import { useGame } from '@/core/store';
import '@/ui/kit/kit.css';
import { Glyph } from '../Glyph';
import { Glide, Spot, money, pace } from './BuildKit';
import { typeText } from './BuildKeys';
import './Results.css';

type Predicted = ReportProps['predicted'];
export function Verdict({ flight, predicted }: { flight: FlightRecord; predicted?: Predicted }): ReactNode {
  const o = OUTCOMES[flight.summary.outcome], head = useMemo(() => tellStory(flight, predicted?.apogee).headline, [flight, predicted]), when = new Date(flight.createdAt);
  return <header className="rx-head"><p><span className={cx('rx-stamp', `is-${o.tone}`)}><Icon name={o.tone === 'good' ? 'check' : o.tone === 'warn' ? 'warning' : 'danger'} size={22} />{o.label}</span>{flight.design.name}, {SITES[flight.launch.site].name}, {when.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p><h1>{head}</h1></header>;
}

/* ---------- story ---------- */
export function StoryPage({ flight, predicted, slip }: { flight: FlightRecord; predicted?: Predicted; slip?: Slip | null }): ReactNode {
  const story = useMemo(() => tellStory(flight, predicted?.apogee), [flight, predicted]), past = usePast(), mission = useMemo(() => (flight.missionId ? evaluateMission(flight.missionId, flight, past) : null), [flight, past]);
  return <Glide><div className="rx-story">{slip && <Pay slip={slip} />}
    {mission && <Spot className="rx-goals"><h3>{mission.mission.title}<Won n={mission.stars} /></h3>{mission.broken.length > 0 && <p className="rx-broken">No stars this time, because a rule was missed: {mission.broken.join('. ')}.</p>}<ul>{mission.goals.map((g, i) => <li key={i} className={cx(g.met && 'is-met')}><Icon name={g.met ? 'star' : 'starOutline'} size={24} /><span>{g.text}</span><b>{g.actual}</b></li>)}</ul></Spot>}
    {story.sentences.map((s, i) => <Spot key={i} first={!i && !slip} className={cx('rx-line', s.tone && `is-${s.tone}`)} acts={{ eq: s.eq && { id: s.eq, flight } }}>{s.tone === 'tip' && <Icon name="tip" size={28} />}<p>{s.text}</p>{s.eq && <span><Glyph b="y" />Why?</span>}</Spot>)}
    {flight.notes && <Spot className="rx-line is-mine"><Icon name="edit" size={26} /><p>{flight.notes}</p></Spot>}</div></Glide>;
}
const Won = ({ n }: { n: number }): ReactNode => <span className="rx-stars" aria-label={`${n} of 3 stars`}>{[0, 1, 2].map((i) => <Icon key={i} name={i < n ? 'star' : 'starOutline'} size={32} className={cx(i < n && 'is-won')} style={{ animationDelay: `${.5 + i * .3}s` } as CSSProperties} />)}</span>;
function Pay({ slip: s }: { slip: Slip }): ReactNode {
  const cash = useCareer((c) => c.cash), [n, setN] = useState(false), shown = useTween(n ? cash : s.before), job = jobById(s.jobId), up = s.chapterUp;
  useEffect(() => { const t = Array.from({ length: s.stars }, (_, i) => window.setTimeout(() => uiSound('star'), 500 + i * 300)); t.push(window.setTimeout(() => { setN(true); if (s.total > 0) uiSound('success'); }, 500 + s.stars * 300)); return () => t.forEach(clearTimeout); }, [s.flightId]); // eslint-disable-line react-hooks/exhaustive-deps
  return <>{up !== null && <Spot first className="rx-up"><small>Chapter {up} finished</small><h2>{CHAPTERS[up] ? `Next stop: ${CHAPTERS[up]!.name}` : 'You finished the career'}</h2><p>{CHAPTERS[up] ? CHAPTERS[up]!.line : 'There is still the rest of the base to build, and records to beat.'}</p></Spot>}
    <Spot first={up === null} className="rx-pay"><header>{job ? <Won n={s.stars} /> : <h3>Test flight</h3>}<b>{money(shown)}</b></header>
      {s.lines.length ? <ul>{s.lines.map((l) => <li key={l.text} className={cx(l.cash < 0 && 'is-minus')}><span>{l.text}</span><b>{l.cash < 0 ? '−' : '+'}{money(Math.abs(l.cash))}</b></li>)}</ul> : job && <p>No pay this time. The goals are below.</p>}
      {s.damage && <p className="rx-hurt"><Icon name="warning" size={24} />{s.damage}</p>}{s.event && <p className="rx-hurt is-calm"><Icon name="info" size={24} />{s.event}</p>}{s.trophies.map((t) => { const x = TROPHIES.find((q) => q.id === t); return x && <p key={t} className="rx-hurt is-gold"><Icon name="trophy" size={24} /><span><b>{x.name}</b> {x.text}</span></p>; })}
      <footer><Face who={s.rex ? 'rex' : 'nan'} size={52} /><p>“{s.rex ? 'Well flown. You have beaten my record.' : s.quip}”</p></footer></Spot></>;
}

/* ---------- numbers ---------- */
export function NumbersPage({ flight, predicted }: { flight: FlightRecord; predicted?: Predicted }): ReactNode {
  const F = useFormat(), past = usePast(), rows = bigRows(flight, predicted, past), b = velocityBudget(flight);
  return <Glide><div className="rx-numbers">{rows.map((r, i) => { const t = F(r.v, r.q, { dp: r.dp }); return <Spot key={r.label} first={!i} className="rx-big" acts={{ eq: { id: r.eq, flight } }}><span>{r.label}</span><b>{t.value}<small>{t.unit}</small></b>{r.record ? <em><Icon name="trophy" size={20} />New best</em> : r.best !== null && <i>Your best {F(r.best, r.q, { dp: r.dp }).text}</i>}{r.pred !== undefined && Number.isFinite(r.pred) && <i>Forecast {F(r.pred, r.q, { ref: r.v, dp: r.dp }).text}</i>}</Spot>; })}
    {b.ideal >= 5 && <Spot className="rx-budget" acts={{ eq: { id: 'gravityLoss', flight } }}><h3>Where the speed went</h3><div>{PARTS.filter((p) => b[p.k] / b.ideal > .004).map((p) => <i key={p.k} style={{ background: p.colour, flexGrow: b[p.k] }}>{b[p.k] / b.ideal > .13 && `${Math.round(b[p.k] / b.ideal * 100)}%`}</i>)}</div><ul>{PARTS.map((p) => <li key={p.k}><i style={{ background: p.colour }} /><span><b>{F(b[p.k], 'speed', { dp: 0 }).text}</b> {p.name.toLowerCase()}</span></li>)}</ul></Spot>}</div></Glide>;
}

/* ---------- charts ---------- */
/** what the buttons do while the charts are up */
export interface ChartKeys { up: () => void; down: () => void; left: () => void; right: () => void; range: () => void }
export function useCharts(flight: FlightRecord): { page: ReactNode; keys: ChartKeys; range: string } {
  const [range, setRange] = useState<ChartRange>('climb'), [k, setK] = useState(0), charts = useFlightCharts(flight, range), at = Math.min(k, charts.length - 1), c = charts[at]!;
  const pick = (n: number) => (): void => { uiSound('tap'); setK((at + n + charts.length) % charts.length); }, slide = (d: number) => (): void => { const span = c.xMax ?? flightEnd(flight), t = useReplay.getState(); scrub(Math.min(span, (t.touched ? t.t : 0) + d * pace(d) * span / 150)); };
  const page = <div className="rx-charts"><nav>{charts.map((q, i) => <span key={q.title} className={cx(i === at && 'is-on')}>{q.title}</span>)}</nav><div className="bx-paper rx-chart"><LineChart key={c.title} {...c} height={300} table={false} className={undefined} /></div></div>;
  return { page, keys: { up: pick(-1), down: pick(1), left: slide(-1), right: slide(1), range: () => { uiSound('tap'); setRange(RANGES[(RANGES.findIndex((r) => r.id === range) + 1) % RANGES.length]!.id); } }, range: RANGES.find((r) => r.id === range)!.label };
}

/* ---------- replay ---------- */
const RATES = [.25, 1, 4, 16], RATE = ['quarter speed', 'real speed', '4 times', '16 times'];
export const rateName = (r: number): string => RATE[RATES.indexOf(r)] ?? `${r} times`;
export const nextRate = (): void => { uiSound('tap'); useReplay.setState((s) => ({ rate: RATES[(RATES.indexOf(s.rate) + 1) % RATES.length]! })); };
/** jump to the event before or after */
export function hopEvent(d: number): void { const { flight: f, t } = useReplay.getState(); if (!f) return; const list = f.events.filter((e) => e.bodyId === 0).map((e) => e.t), n = d > 0 ? list.find((x) => x > t + .05) : [...list].reverse().find((x) => x < t - .05); uiSound('tap'); scrub(n ?? (d > 0 ? flightEnd(f) : 0)); }
export function nudge(d: number): void { const { flight: f, t, playing } = useReplay.getState(); if (!f) return; scrub(t + d * pace(d) * flightEnd(f) / 240); if (playing) useReplay.setState({ playing: true }); }
export function FilmStrip(): ReactNode {
  const { flight, t, playing } = useReplay(), imperial = useGame((s) => s.settings.imperial), scale = useScale(); if (!flight) return null; const end = flightEnd(flight), tl = flight.telemetry, alt = liveAltitude(valueAt(tl, 'altitude', t), imperial), sp = scale('speed'), last = flight.events.filter((e) => e.bodyId === 0 && e.t <= t + .02).at(-1);
  return <div className="rx-film"><div className="rx-film-top"><Icon name={playing ? 'pause' : 'play'} size={40} /><b>{signedClock(t)}</b><span>{last ? EVENT_NAMES[last.type] : ''}</span><b className="is-alt">{alt.v.toFixed(alt.dp)}<small>{alt.unit}</small></b><b>{(valueAt(tl, 'speed', t) * sp.mul).toFixed(0)}<small>{sp.unit}</small></b></div>
    <div className="rx-film-bar"><i style={{ transform: `scaleX(${t / end})` }} />{flight.events.filter((e) => e.bodyId === 0 && e.t <= end).map((e) => <u key={e.type + e.t} className={`is-${evTone(e.type)}`} style={{ left: `${e.t / end * 100}%` }} />)}<em style={{ left: `${t / end * 100}%` }} /></div></div>;
}

export function writeNote(flight: FlightRecord, then?: (text: string) => void): void { typeText({ title: 'A note to yourself', value: flight.notes, max: 160, done: (v) => { void db.saveNotes(flight.id, v).then(() => { then?.(v); toast('Note saved', { kind: 'good' }); }).catch(() => toast('The note could not be saved. Try once more.', { kind: 'bad' })); } }); }
