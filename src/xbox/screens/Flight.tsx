/** In the air on the Xbox: big numbers along the bottom, cameras on LB and RB, time on the D-pad, and the parachute on A. */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { emit, get, set, useGame, type CameraMode } from '@/core/store';
import { SITES } from '@/core/sites';
import type { SimSnapshot } from '@/core/types';
import { CHAPTERS } from '@/career/jobs';
import { pulled, took, useCareer } from '@/career/state';
import { chuteRipQ } from '@/sim/vehicle';
import { liveAltitude, Num, signedClock, useScale } from '@/ui/flight/bits';
import { evTone, EVENT_NAMES, eventText } from '@/ui/flight/events';
import { stepTime, verdict } from '@/ui/flight/FlightHud';
import { Icon, cx, uiSound, useFormat } from '@/ui/kit';
import { missionById } from '@/ui/missions/missions';
import { Glyph, Hints } from '../Glyph';
import { usePad } from '../pad';
import { clear, say, useSheets } from './Pause';
import './Field.css';

type Cam = CameraMode | 'auto';
const CAMS: [Cam, string][] = [['auto', 'Best view'], ['chase', 'Chase'], ['tracking', 'From the ground'], ['onboard', 'On board'], ['pad', 'By the pad'], ['free', 'Fly round it']];

export function FlightTv(): ReactNode {
  const s = useGame((g) => g.snap), arrows = useGame((g) => g.showForces), rate = useGame((g) => g.timeScale), [cam, setCam] = useState(0), { menu, view, sheet } = useSheets(), chute = useChute(), over = s?.phase === 'landed' || s?.phase === 'destroyed';
  const turn = (d: number): void => { const n = (cam + d + CAMS.length) % CAMS.length, id = CAMS[n]![0]; uiSound('tap'); setCam(n); if (id === 'auto') say('apogee:autocam'); else { if (get().cameraMode === id) set({ cameraMode: id === 'chase' ? 'tracking' : 'chase' }); set({ cameraMode: id }); } }, time = (d: 1 | -1): void => { uiSound('tap'); stepTime(d); };
  usePad({ menu, view, lb: () => turn(-1), rb: () => turn(1), left: () => time(-1), right: () => time(1), up: () => set({ timeScale: 1 }), a: chute.act, x: () => { if (clear()) { uiSound('tap'); emit('skipFlight'); } }, y: () => { uiSound('tap'); set({ showForces: !arrows }); } });
  return <div className="tf tf-air"><div className="tf-shade" />
    <Ticker t={s?.t ?? 0} />
    <div className="tf-cams"><div><Glyph b="lb" /><b>{CAMS[cam]![1]}</b><Glyph b="rb" /></div><div className={cx(rate !== 1 && 'is-on')}><Glyph b="dpad" /><b>{rate === 1 ? 'Real time' : rate < 1 ? `Slowed ${Math.round(1 / rate)} times` : `${rate} times faster`}</b></div><Target /></div>
    {s && <div className="tf-band"><Main s={s} /><Forces s={s} /></div>}
    {chute.text && <div className={cx('tf-now is-chute', chute.tone)} key={chute.key} role="status">{chute.ready && <Glyph b="a" />}<b>{chute.text}</b>{chute.note && <span>{chute.note}</span>}</div>}
    <div className="tf-foot"><Hints of={[...(over ? [] : [['x', 'Skip to landing'] as ['x', string]]), ['y', arrows ? 'Hide the arrows' : 'Show the forces'], ['rs', 'Look'], ['view', 'The sums'], ['menu', 'Pause']]} /></div>{sheet}</div>;
}

/** automatic unless you take it, and then the moment is yours */
function useChute(): { act: () => void; text: string | null; note?: string; ready: boolean; tone?: string; key: string } {
  const s = useGame((g) => g.snap), main = useGame((g) => g.design.recovery.main), events = useGame((g) => g.events), site = useGame((g) => g.launch.site), F = useFormat(), [mine, setMine] = useState(false), [open, setOpen] = useState(false);
  const out = events.some((e) => e.bodyId === 0 && ['main', 'chuteFail', 'touchdown', 'impact', 'breakup', 'motorBurst'].includes(e.type)), falling = s?.phase === 'descent', h = s?.heightAboveGround ?? 0, can = !!s && !!main && !!SITES[site].atmosphere && !out && !open && (s.phase === 'boost' || s.phase === 'coast' || falling);
  useEffect(() => { if (mine && falling && !open) set({ timeScale: 1 }); }, [mine, falling]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = (): void => { if (!can || !clear()) return; if (!mine) { uiSound('snap'); took(); emit('takeOver'); setMine(true); return; } if (!falling) return; uiSound('success'); pulled(h); emit('pullChute'); setOpen(true); };
  if (!can || !s) return { act, text: null, ready: false, key: 'none' }; if (!mine) return { act, text: 'Open the parachute myself', ready: true, key: 'take', tone: 'is-quiet' };
  if (!falling) return { act, text: 'Wait for the top', note: 'Then press A when you are ready', ready: false, key: 'wait' };
  const tears = s.dynamicPressure > chuteRipQ(main.diameter) * 0.9, need = Math.max(22, s.speed * 1.9 + 8), late = h < need, now = h < need * 1.5;
  return { act, text: 'Open the parachute', note: tears ? 'Too fast: it would tear' : late ? 'Now!' : now ? 'About now' : `${F(h, 'altitude').text} up`, ready: true, key: 'pull', tone: tears || late ? 'is-hot' : now ? 'is-go' : undefined };
}
function Target(): ReactNode {
  const id = useGame((s) => s.missionId), s = useGame((g) => g.snap), site = useGame((g) => g.launch.site), career = useCareer((c) => c.on), rex = useCareer((c) => c.rex), F = useFormat(), top = useRef(0), said = useRef(0); top.current = s && s.t < 0.3 ? 0 : Math.max(top.current, s?.altitude ?? 0);
  const goals = [...(missionById(id)?.stars.map((g) => g.height).filter((h): h is number => !!h).map((h) => ({ h, rex: false })) ?? []), ...(career ? CHAPTERS.filter((c) => c.site === site && !rex.includes(c.no)).map((c) => ({ h: c.rex.height, rex: true })) : [])].sort((a, b) => a.h - b.h).filter((g, i, l) => !i || g.h !== l[i - 1]!.h), passed = goals.filter((g) => top.current >= g.h).length;
  useEffect(() => { if (passed > said.current) { said.current = passed; uiSound('star'); } if (!top.current) said.current = 0; }, [passed]); if (!goals.length || !s) return null; const next = goals[passed], last = next ?? goals[goals.length - 1]!; if (goals.every((g) => g.rex) && top.current < last.h * 0.5) return null;
  return <div className="tf-goal"><Icon name={last.rex ? 'trophy' : next ? 'starOutline' : 'star'} size={24} /><span>{next ? `${last.rex ? 'Rex’s record' : 'Target'} ${F(next.h, 'altitude').text}` : last.rex ? 'You beat Rex’s record' : 'Height target reached'}</span><i><i style={{ transform: `scaleX(${next ? Math.min(1, top.current / next.h) : 1})` }} /></i></div>;
}
function Ticker({ t }: { t: number }): ReactNode {
  const shown = useGame((g) => g.events).filter((e) => e.bodyId === 0 || e.type === 'separation').slice(-3).reverse();
  return <ol className="tf-ticker" aria-live="polite">{shown.map((e, i) => <li key={`${e.type}${e.t}`} className={cx(i === 0 && 'is-now', i === 0 && t - e.t > 12 && 'is-old')}><i className={`is-${evTone(e.type)}`} /><div><b>{EVENT_NAMES[e.type]}</b>{i === 0 && eventText(e) && <p>{eventText(e)}</p>}</div></li>)}</ol>;
}
const saying = (s: SimSnapshot): string => { const c = s.bodies[0]?.chute; return s.phase === 'landed' ? 'Down' : s.phase === 'destroyed' ? 'Lost' : s.phase === 'pad' ? 'On the pad' : s.phase === 'rail' ? 'On the rail' : s.phase === 'boost' ? 'Motor burning' : s.phase === 'coast' ? 'Coasting up' : c ? (c.kind === 'main' ? 'Under the main parachute' : 'Under the drogue') : 'Falling'; };
function Main({ s }: { s: SimSnapshot }): ReactNode {
  const imperial = useGame((g) => g.settings.imperial), air = SITES[useGame((g) => g.launch.site)].atmosphere !== null, scale = useScale(), alt = liveAltitude(s.altitude, imperial), sp = scale('speed', s.speed >= 10_000 ? s.speed : 1), fuel = Math.max(0, Math.min(1, s.propellantFraction));
  return <div className="tf-main"><p><b>{signedClock(s.t)}</b>{saying(s)}</p><dl><div className="is-big"><dt>Height</dt><dd><Num v={alt.v} unit={alt.unit} dp={alt.dp} ch={6} /></dd></div><div className="is-big"><dt>Speed</dt><dd><Num v={s.speed * sp.mul} unit={sp.unit} dp={sp.unit === 'km/s' ? 2 : 0} ch={5} /></dd></div>{air && <div><dt>Mach</dt><dd><Num v={s.mach} dp={2} ch={4} /></dd></div>}<div><dt>Felt g</dt><dd><Num v={s.gLoad} dp={1} ch={4} /></dd></div><div className="tf-fuel"><dt>Propellant</dt><dd><Num v={fuel * 100} unit="%" ch={3} /></dd><i><i style={{ transform: `scaleX(${fuel})` }} /></i></div></dl></div>;
}
function Forces({ s }: { s: SimSnapshot }): ReactNode {
  const scale = useScale(), top = Math.max(s.thrust, s.drag, s.weight, 1), p10 = 10 ** Math.floor(Math.log10(top)), full = [1, 1.5, 2, 3, 5, 7.5, 10].map((k) => k * p10).find((v) => v >= top) ?? top, u = scale('force', top);
  return <div className="tf-forces">{([['thrust', 'Thrust'], ['drag', 'Drag'], ['weight', 'Weight']] as const).map(([k, name]) => <div key={k}><span>{name}</span><i><i style={{ '--c': `var(--q-${k})`, transform: `scaleX(${Math.min(1, s[k] / full)})` } as CSSProperties} /></i><Num v={s[k] * u.mul} unit={u.unit} dp={u.unit === 'kN' || top < 100 ? 1 : 0} ch={5} end /></div>)}<p>{verdict(s)}</p></div>;
}
