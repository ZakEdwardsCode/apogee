import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { emit, on, set, type FieldStep } from '../src/core/store';
import { db } from '../src/data';
import { ToastHost } from '../src/ui/kit';
import { EquationHost } from '../src/learn';
import { FieldHud, setFieldInfo } from '../src/ui/field';
import { ArmedHud, FlightHud } from '../src/ui/flight';
import { ResultsScreen, useReplay, watchReplay } from '../src/ui/results';
import { LogbookScreen } from '../src/ui/logbook';
import { MissionPicker, MissionToast } from '../src/ui/missions';
import { AccountButton, AccountSheet } from '../src/ui/account';
import { FLIGHTS, mockAnalysis, mockSnap } from './ui-flight-mock';

import { analyseDesign, createFlight } from '@/sim';
import { STARTER_DESIGNS } from '@/sim/starters';
import { makeDefaultDesign } from '@/core/defaults';
import { makeLaunch, useGame } from '@/core/store';
import type { FlightRecord, SiteId } from '@/core/types';
const q = new URLSearchParams(location.search), screen = q.get('s') ?? 'flight', which = (q.get('f') ?? 'first') as keyof typeof FLIGHTS, T = +(q.get('t') ?? 5);
document.getElementById('bg')!.className = q.get('bg') ?? 'sky';
/** `real=marmalade|tangerine|...` flies a starter in the actual simulator instead of using a mock */
function realFlight(id: string, site: SiteId): FlightRecord {
  const design = STARTER_DESIGNS.find((d) => d.id === `starter-${id}`) ?? makeDefaultDesign(), launch = makeLaunch(site), x = createFlight(design, launch, () => 0), summary = x.finish();
  return { ...FLIGHTS.first(), id: crypto.randomUUID(), createdAt: Date.now(), design, launch, summary, events: x.events, telemetry: x.telemetry };
}
const real = q.get('real');
const f = real ? realFlight(real, (q.get('site') ?? 'coast') as SiteId) : FLIGHTS[which](), a = real ? analyseDesign(f.design, f.launch) : mockAnalysis(f);
set({ design: f.design, analysis: a, launch: f.launch, missionId: q.get('m') ?? f.missionId, showEquations: q.has('eq'), prompt: null });
for (const k of ['go', 'interact', 'startCountdown', 'abort', 'skipFlight', 'relaunch', 'replay', 'exitReplay'] as const) on(k, (p?: unknown) => { (window as unknown as { __log: unknown[] }).__log.push([k, p]); });
(window as unknown as { __log: unknown[] }).__log = [];
on('startCountdown', () => set({ countdown: 10 })); on('abort', () => set({ countdown: null }));

let seeding: Promise<void> | null = null;
const seed = (): Promise<void> => (seeding ??= seedOnce());
async function seedOnce(): Promise<void> {
  if (!q.has('seed') || (await db.listFlights()).length) return;
  for (const [k, make] of Object.entries(FLIGHTS)) { const x = make(); await db.saveFlight(x); if (k !== 'burst') await db.saveDesign(x.design); }
  await db.saveProgress({ missions: { 'first-light': { stars: 3, flightId: 'x', at: 1 }, 'half-kilometre': { stars: 1, flightId: 'x', at: 1 } }, seenEquations: [] });
}
function App() {
  const [ok, setOk] = useState(false);
  useEffect(() => { void seed().then(() => {
    if (screen === 'field') { set({ phase: 'field', fieldStep: (q.get('step') ?? 'carryRail') as FieldStep, prompt: q.has('p') ? { key: 'E', text: q.get('p')! } : null }); setFieldInfo({ heading: 1.1, distance: q.has('d') ? +q.get('d')! : null, bearing: 0.7 }); }
    if (screen === 'armed') { set({ phase: 'armed', countdown: q.has('c') ? +q.get('c')! : null }); setFieldInfo({ distance: 62 }); }
    if (screen === 'flight') { const s = mockSnap(f, T); set({ phase: 'flight', snap: s, events: f.events.filter((e) => e.t <= T) }); }
    if (screen === 'results' || screen === 'replay') set({ phase: 'results', lastFlight: f });
    setOk(true); if (screen === 'replay') setTimeout(() => { watchReplay(f); useReplay.setState({ t: T, playing: false }); }, 100);
    setTimeout(() => { (window as unknown as { __ready: boolean }).__ready = true; }, 500);
  }); }, []);
  useEffect(() => { if (screen !== 'flight' || !q.has('run') || !ok) return; const t0 = performance.now(); const id = setInterval(() => { const t = T + (performance.now() - t0) / 1000; set({ snap: mockSnap(f, t), events: f.events.filter((e) => e.t <= t) }); }, 66); return () => clearInterval(id); }, [ok]);
  // the track needs history, so walk up to T first
  useEffect(() => { if (screen !== 'flight' || !ok || q.has('run')) return; let k = 0; const N = 60, id = setInterval(() => { k++; set({ snap: mockSnap(f, (T * k) / N) }); if (k >= N) clearInterval(id); }, 4); return () => clearInterval(id); }, [ok]);
  if (!ok) return null;
  return <>
    {screen === 'field' && <FieldHud />}{screen === 'armed' && <ArmedHud />}{screen === 'flight' && <FlightHud />}{(screen === 'results' || screen === 'replay') && <ResultsScreen />}
    {screen === 'logbook' && <LogbookScreen initialTab={(q.get('tab') ?? 'launches') as 'launches'} />}
    {screen === 'missions' && <div className="ak-root"><div className="ak-card ak-pad ak-scroll" style={{ position: 'absolute', left: 16, top: 16, bottom: 16, width: 'min(380px, calc(100vw - 32px))' }}><MissionPicker /></div><div style={{ position: 'absolute', right: 16, top: 16 }}><AccountButton /></div></div>}
    {screen === 'account' && <AccountSheet open onClose={() => emit('interact')} />}
    <MissionToast /><ToastHost /><EquationHost /></>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
Object.assign(window, { __dev: { game: useGame, on, replay: useReplay, db } });
