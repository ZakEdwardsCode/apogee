/** After a flight, on a television: the rocket stands on the left where it came down, the report fills the rest. */
import { useEffect, useState, type ReactNode } from 'react';
import { emit, get, set, useGame } from '@/core/store';
import type { FlightRecord } from '@/core/types';
import { useCareer } from '@/career/state';
import { uiSound } from '@/ui/kit';
import { openReplayFor, togglePlay, useReplay } from '@/ui/results/replay';
import { useReplayClock } from '@/ui/results/ReplayDriver';
import type { Pic } from '../Glyph';
import { BumperTabs, Foot, Panel, turn, useOffers } from './BuildKit';
import { CheckOut } from './BuildCheck';
import { Overlays } from './BuildLearn';
import { FilmStrip, NumbersPage, StoryPage, Verdict, hopEvent, nextRate, nudge, rateName, useCharts, writeNote } from './ResultsPanels';

type Tab = 'story' | 'numbers' | 'charts' | 'replay';
const TABS: { id: Tab; label: string }[] = [{ id: 'story', label: 'Story' }, { id: 'numbers', label: 'Numbers' }, { id: 'charts', label: 'Charts' }, { id: 'replay', label: 'Replay' }];
export function ResultsScreen(): ReactNode { const f = useGame((s) => s.lastFlight); return f ? <Report key={f.id} flight={f} /> : null; }
function Report({ flight }: { flight: FlightRecord }): ReactNode {
  const a = useGame((s) => s.analysis), design = useGame((s) => s.design), slip = useCareer((c) => (c.on && c.slip?.flightId === flight.id ? c.slip : null)), full = useReplay((s) => s.fullscreen), playing = useReplay((s) => s.playing), rate = useReplay((s) => s.rate), [tab, setTab] = useState<Tab>(() => (useReplay.getState().fullscreen ? 'replay' : 'story')), [check, setCheck] = useState(false), [logged] = useState(() => useReplay.getState().fullscreen);
  const charts = useCharts(flight), same = design.id === flight.design.id && design.updatedAt === flight.design.updatedAt, predicted = same ? a?.predicted : null, replay = tab === 'replay';
  useOffers(); useReplayClock(); useEffect(() => { openReplayFor(flight); return () => openReplayFor(null); }, [flight]);
  const show = (t: Tab): void => { if (t === 'replay') { emit('replay', { flight }); useReplay.setState({ t: 0, playing: true, rate: 1, fullscreen: true, touched: true }); } else if (tab === 'replay') useReplay.setState({ fullscreen: false, playing: false, touched: t === 'charts' }); setTab(t); };
  // leaving a replay that was opened from the logbook goes back there
  const back = (): void => { uiSound('close'); if (logged) { useReplay.setState({ fullscreen: false, playing: false }); emit('exitReplay'); } else if (replay || full) show('story'); else on(); }, on = (): void => { uiSound('tap'); emit('go', { phase: slip ? 'site' : 'workshop' }); }, again = (): void => { if (logged) return; uiSound('open'); if (slip) setCheck(true); else emit('relaunch'); };
  const note = (): void => writeNote(flight, (v) => { const l = get().lastFlight; if (l?.id === flight.id) set({ lastFlight: { ...l, notes: v } }); }), by = (n: number) => () => show(turn(TABS, tab, n)), home = slip ? 'Back to base' : 'To the workshop';
  const hints: ([Pic, string] | false)[] = replay ? [['a', playing ? 'Pause' : 'Play'], ['left', 'Left, right: wind it'], ['up', 'Up, down: moments'], ['y', `Speed: ${rateName(rate)}`], !logged && ['x', 'Fly again'], ['b', logged ? 'Back to the logbook' : 'Close']] : tab === 'charts' ? [['a', home], ['up', 'Up, down: chart'], ['left', 'Left, right: move along it'], ['y', `Showing ${charts.range.toLowerCase()}`], !logged && ['x', 'Fly again']] : [['a', home], !logged && ['x', 'Fly again'], !!slip && ['menu', 'Workshop'], ['y', 'Why?'], ['view', flight.notes ? 'Change your note' : 'Write a note'], ['rs', 'Look round'], logged && ['b', 'Back to the logbook']];
  return <div className={`ak-root rx${replay ? ' is-replay' : ''}`}>
    <Panel className="rx-screen" on={{ lb: by(-1), rb: by(1), x: again, b: back, menu: () => emit('go', { phase: 'workshop' }), view: note, a: replay ? () => { uiSound('tap'); togglePlay(); } : on, ...(replay && { left: () => nudge(-1), right: () => nudge(1), up: () => hopEvent(1), down: () => hopEvent(-1), y: nextRate }), ...(tab === 'charts' && { left: charts.keys.left, right: charts.keys.right, up: charts.keys.up, down: charts.keys.down, y: charts.keys.range }) }}>
      {replay ? <><div className="rx-float"><BumperTabs of={TABS} value={tab} /></div><FilmStrip /></> : <section className="rx-panel"><Verdict flight={flight} predicted={predicted} /><BumperTabs of={TABS} value={tab} /><div className="rx-page" key={tab}>{tab === 'story' ? <StoryPage flight={flight} predicted={predicted} slip={slip} /> : tab === 'numbers' ? <NumbersPage flight={flight} predicted={predicted} /> : charts.page}</div></section>}
      <Foot of={hints} /></Panel>
    {check && <CheckOut again onClose={() => setCheck(false)} />}<Overlays /></div>;
}
