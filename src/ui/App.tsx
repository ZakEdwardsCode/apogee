/** Which screen goes with which phase, plus the sheet that covers the joins. */
import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { emit, useGame } from '@/core/store';
import { useShell } from '@/game/shell';
import { EquationHost } from '@/learn';
import { FieldHud } from '@/ui/field';
import { ArmedHud, FlightHud } from '@/ui/flight';
import { Button, Icon, IconButton, uiSound, PHONE, useMedia } from '@/ui/kit';
import { MissionToast } from '@/ui/missions';
import { FlightJob, PadCrew } from '@/ui/career';
import { useCareer } from '@/career/state';
import { TitleScreen } from '@/ui/title';
import { ClashSheet } from '@/ui/account/SaveCode';
import { FACTS } from './facts';
import { TV } from '@/xbox/tv';
import './app.css';
import './landscape.css';

const XboxExtras = lazy(() => import('@/xbox').then((m) => ({ default: m.XboxExtras })));
const XboxScreen = lazy(() => import('@/xbox').then((m) => ({ default: m.XboxScreen })));
const XboxError = lazy(() => import('@/xbox').then((m) => ({ default: m.XboxError })));
const XboxCover = lazy(() => import('@/xbox/Cover').then((m) => ({ default: m.XboxCover })));
const WorkshopScreen = lazy(() => import('@/ui/workshop').then((m) => ({ default: m.WorkshopScreen })));
const SiteScreen = lazy(() => import('@/ui/site').then((m) => ({ default: m.SiteScreen })));
const ResultsScreen = lazy(() => import('@/ui/results').then((m) => ({ default: m.ResultsScreen })));
const HqScreen = lazy(() => import('@/ui/career').then((m) => ({ default: m.HqScreen })));
const LogbookScreen = lazy(() => import('@/ui/logbook').then((m) => ({ default: m.LogbookScreen })));

/** a broken panel should not take the picture down with it */
class Guard extends Component<{ children: ReactNode; name: string }, { bad: boolean }> {
  state = { bad: false }; static getDerivedStateFromError(): { bad: boolean } { return { bad: true }; }
  componentDidCatch(e: unknown): void { console.error(e); }
  componentDidUpdate(p: { name: string }): void { if (p.name !== this.props.name && this.state.bad) this.setState({ bad: false }); }
  render(): ReactNode { return this.state.bad ? <div className="ak-root gx-oops"><div className="ak-card"><p>This panel tripped over itself.</p><Button onClick={() => this.setState({ bad: false })}>Try again</Button></div></div> : this.props.children; }
}
function Screen(): ReactNode {
  const career = useCareer((c) => c.on);
  switch (useGame((s) => s.phase)) { case 'title': return <TitleScreen />; case 'workshop': return <WorkshopScreen />; case 'site': return career ? <HqScreen /> : <SiteScreen />; case 'field': return <><FieldHud /><FieldExtras /></>; case 'armed': return <ArmedHud />; case 'flight': return <><FlightHud /><FlightExtras /></>; case 'results': return <ResultsScreen />; case 'logbook': return <LogbookScreen />; }
}
const FlightExtras = (): ReactNode => { const small = useMedia(PHONE); return <div className={`ak-root${small ? ' is-small' : ''}`}><FlightJob /></div>; };
const SKIP = { stroll: null, carryRail: 'Plant it for me', aimRail: null, fetchRocket: 'Fetch it for me', loadRocket: 'Load it for me', walkBack: 'Take me to a safe spot', ready: null } as const;
/** ways round the walking, for the fifth launch of the evening */
function FieldExtras(): ReactNode {
  const step = useGame((s) => s.fieldStep), small = useMedia(`(pointer: coarse), ${PHONE}`), text = SKIP[step];
  if (step === 'stroll') return <div className={`ak-root gx-field is-stroll${small ? ' is-small' : ''}`}><button type="button" className="ak-card gx-skip" onClick={() => { uiSound('tap'); emit('go', { phase: 'site' }); }}><Icon name="left" size={20} />Back inside</button></div>;
  return <div className={`ak-root gx-field${small ? ' is-small' : ''}`}><span className="ak-card"><IconButton variant="plain" icon="left" label="Back to the workshop" onClick={() => emit('go', { phase: 'workshop' })} /></span>{text && <button type="button" className="ak-card gx-skip" onClick={() => { uiSound('tap'); window.dispatchEvent(new CustomEvent('apogee:skip')); }}><Icon name="skip" size={20} />{text}</button>}</div>;
}

function Cover(): ReactNode {
  const cover = useShell((s) => s.cover), load = useGame((s) => s.loading), [n, setN] = useState(() => Math.floor(Math.random() * FACTS.length)); const loading = cover === 'load';
  useEffect(() => { if (!loading) return; setN((k) => (k + 1) % FACTS.length); const t = setInterval(() => setN((k) => (k + 1) % FACTS.length), 6500); return () => clearInterval(t); }, [loading]);
  const k = load?.progress ?? 0;
  return <div className={`gx-cover is-${cover}`} aria-hidden={cover === 'clear'}>{loading && <div className="gx-load" role="status">
    <p key={n} className="gx-fact">{FACTS[n]}</p><div className="gx-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(k * 100)} aria-label={load?.label ?? 'Loading'}><i style={{ transform: `scaleX(${k})` }} /><svg viewBox="0 0 44 20" style={{ left: `${k * 100}%` }} aria-hidden="true"><path d="M44 10C38 4 30 3 24 3H8v14h16c6 0 14-1 20-7Z" fill="#ff5a1f" /><path d="M14 3L4 0v6l4 0M14 17L4 20v-6h4" fill="#14213d" /></svg></div><small>{load?.label ?? 'Getting ready'}</small></div>}</div>;
}
export function App(): ReactNode {
  const err = useShell((s) => s.error), booted = useShell((s) => s.booted), phase = useGame((s) => s.phase), flash = useShell((s) => s.flash);
  if (err) return TV ? <Suspense fallback={<ErrorCard {...err} />}><XboxError><ErrorCard {...err} /></XboxError></Suspense> : <ErrorCard {...err} />;
  return <>{booted && <Guard name={phase}><Suspense fallback={null}>{TV ? <XboxScreen phone={<Screen />} /> : <Screen />}</Suspense></Guard>}<EquationHost /><MissionToast /><PadCrew />{!TV && <ClashSheet />}{flash > 0 && <div key={flash} className="gx-flash" />}{TV ? <Suspense fallback={<div className="gx-cover" style={{ background: '#0b1c3f' }} />}><XboxCover /><XboxExtras /></Suspense> : <Cover />}</>;
}
export function ErrorCard({ title, text, reload }: { title: string; text: string; reload: boolean }): ReactNode {
  return <div className="ak-root gx-oops is-full"><div className="ak-card"><h1>{title}</h1><p>{text}</p>{reload && <Button variant="primary" icon="refresh" onClick={() => location.reload()}>Start again</Button>}</div></div>;
}
