/** On foot, on the Xbox: left stick walks, right stick looks, A does the next thing. The next thing is always written in the middle at the bottom. */
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { emit, set, useGame, type FieldStep } from '@/core/store';
import { SITES } from '@/core/sites';
import { facing, useErrand } from '@/game/field/errand';
import { compass } from '@/ui/kit/format';
import { cx, uiSound, useFormat } from '@/ui/kit';
import { Glyph, Hints, type Pic } from '../Glyph';
import { usePad, type Presses } from '../pad';
import { clear, say, useSheets } from './Pause';
import './Field.css';

const STEPS: [FieldStep, string, string][] = [
  ['carryRail', 'Plant the launch rail', 'Set it on flat, open ground. Anywhere you like.'],
  ['aimRail', 'Aim the rail', 'Lean it a little into the wind and your rocket lands closer to home.'],
  ['fetchRocket', 'Fetch the rocket', 'It is waiting on its stand. Mind the fins.'],
  ['loadRocket', 'Slide it on the rail', 'The guides slot straight into the groove.'],
  ['walkBack', 'Walk back', 'Get outside the ring before you light anything.'],
  ['ready', 'Ready to launch', 'You are far enough away. Open the launch box when you like.'],
];
const D = Math.PI / 180, MOST = 15 * D, tau = Math.PI * 2;
const aim = (tilt: number, turn: number): void => set((s) => ({ launch: { ...s.launch, tilt: Math.max(0, Math.min(MOST, s.launch.tilt + tilt)), azimuth: (s.launch.azimuth + turn + tau) % tau } }));

export function FieldTv(): ReactNode { return useGame((s) => s.fieldStep) === 'stroll' ? <Stroll /> : <Trip />; }

/** looking round the base: the hub has the Menu button here */
function Stroll(): ReactNode {
  usePad({ a: () => emit('interact'), y: () => say('apogee:view'), r3: () => say('apogee:behind') });
  return <div className="tf"><Compass /><div className="tf-foot is-light"><Hints of={[['ls', 'Walk'], ['rs', 'Look'], ['a', 'Jump'], ['y', 'Closer or further']]} /></div></div>;
}

function Trip(): ReactNode {
  const step = useGame((s) => s.fieldStep), prompt = useGame((s) => s.prompt), e = useErrand(), fmt = useFormat(), { menu, view, sheet } = useSheets(), aiming = step === 'aimRail';
  const skip = (): void => { uiSound('tap'); say('apogee:skip'); }, undo = (): void => { uiSound('tap'); say('apogee:undo'); }, m = (v: number): string => fmt(v, 'altitude', { dp: 0 }).text;
  // what B and X do at this step, in words
  const back = step === 'carryRail' ? (e.held === 'rail' ? 'Put it back' : null) : step === 'loadRocket' ? 'Put it back' : aiming ? null : 'Aim again';
  const forMe = step === 'carryRail' ? 'Plant it for me' : step === 'fetchRocket' ? 'Fetch it for me' : step === 'loadRocket' ? 'Load it for me' : step === 'walkBack' ? 'Take me there' : null;
  const can = !e.busy && !aiming, on: Presses = {
    menu, view: aiming ? view : undefined, r3: () => say('apogee:behind'), a: () => { if (clear() && !e.busy) emit('interact'); },
    b: back && can ? () => { if (clear()) undo(); } : undefined, x: forMe && (can || e.busy) ? () => { if (clear()) skip(); } : undefined, y: aiming ? undefined : () => say('apogee:view'),
  };
  usePad(on, !aiming);
  // the one thing to do now
  const no = prompt?.key === '×'; const now: [Pic | null, string, string?] = e.busy ? [null, step === 'carryRail' ? 'Unfolding the legs' : 'Easing it on'] : prompt ? [no ? null : 'a', prompt.text, no ? 'Walk to flatter, open ground' : undefined]
    : step === 'carryRail' ? ['ls', 'Walk to the launch rail', e.away === null ? undefined : m(e.away)] : step === 'fetchRocket' ? ['ls', 'Walk to your rocket', e.away === null ? undefined : m(e.away)] : step === 'loadRocket' ? ['ls', 'Carry it to the rail', e.away === null ? undefined : m(e.away)] : ['ls', 'Walk away from the rail', `${m(e.short)} to go`];
  return <div className="tf">
    <Steps step={step} /><Compass />
    {aiming ? <Aim menu={menu} view={view} undo={undo} /> : <>
      <div className={cx('tf-now', no && 'is-no')} key={now[1]} role="status">{now[0] && <Glyph b={now[0]} />}<b>{now[1]}</b>{now[2] && <span>{now[2]}</span>}</div>
      <div className="tf-foot"><Hints of={[...(forMe && !e.busy ? [['x', forMe] as [Pic, string]] : e.busy ? [['x', 'Hurry it along'] as [Pic, string]] : []), ...(back && can ? [['b', back] as [Pic, string]] : []), ['rs', 'Look'], ['y', 'Closer or further'], ['menu', 'Pause']]} /></div></>}
    {sheet}
  </div>;
}

function Steps({ step }: { step: FieldStep }): ReactNode {
  const i = Math.max(0, STEPS.findIndex((s) => s[0] === step)), [, title, help] = STEPS[i]!;
  return <section className="tf-steps" aria-label="Launch steps"><ol>{STEPS.map((s, k) => <li key={s[0]} className={cx(k < i && 'is-done', k === i && 'is-now')} />)}</ol><h1>{title}</h1><p>{help}</p></section>;
}

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], WIDE = 420, PX = WIDE / 2.5; // pixels to a radian
/** slides with the camera every frame, without asking React */
function Compass(): ReactNode {
  const strip = useRef<SVGGElement>(null), goal = useRef<SVGPathElement>(null), wind = useRef<SVGSVGElement>(null), w = useGame((s) => s.launch.weather), site = useGame((s) => s.launch.site), fmt = useFormat(), air = SITES[site].atmosphere !== null, to = w.windFrom + Math.PI;
  useEffect(() => { let id = 0; const f = (): void => { id = requestAnimationFrame(f); const h = ((facing.heading % tau) + tau) % tau; strip.current?.setAttribute('transform', `translate(${(WIDE / 2 - h * PX).toFixed(1)} 0)`); const g = goal.current; if (g) { if (facing.goal === null) g.style.display = 'none'; else { const d = Math.atan2(Math.sin(facing.goal - h), Math.cos(facing.goal - h)); g.style.display = ''; g.setAttribute('transform', `translate(${(WIDE / 2 + Math.max(-WIDE / 2 + 12, Math.min(WIDE / 2 - 12, d * PX))).toFixed(1)} 34)`); } } if (wind.current) wind.current.style.transform = `rotate(${(to - h).toFixed(3)}rad)`; }; f(); return () => cancelAnimationFrame(id); }, [to]);
  const marks = useMemo(() => Array.from({ length: 48 }, (_, k) => { const a = ((k - 12) * Math.PI) / 12, x = a * PX, n = ((k - 12) % 24 + 24) % 24; return <g key={k}>{n % 3 === 0 && <text x={x} y={19} textAnchor="middle" className={n % 6 === 0 ? 'is-main' : ''}>{POINTS[n / 3]}</text>}<line x1={x} x2={x} y1={n % 3 === 0 ? 27 : 30} y2={36} /></g>; }), []);
  return <div className="tf-compass"><svg viewBox={`0 0 ${WIDE} 44`} width={WIDE} height="44" aria-hidden="true"><defs><linearGradient id="tf-f"><stop offset="0" stopColor="#000" /><stop offset=".18" stopColor="#fff" /><stop offset=".82" stopColor="#fff" /><stop offset="1" stopColor="#000" /></linearGradient><mask id="tf-m"><rect width={WIDE} height="44" fill="url(#tf-f)" /></mask></defs><g mask="url(#tf-m)"><g ref={strip}>{marks}</g></g><path d={`M${WIDE / 2 - 6} 44h12l-6-8z`} /><path ref={goal} d="M0-9l8 9-8 9-8-9z" className="is-goal" /></svg>
    {air && w.windSpeed > 0.2 ? <span><svg ref={wind} viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M12 21V4M6 10l6-6.5L18 10" /></svg>Wind {fmt(w.windSpeed, 'speed', { dp: 0 }).text} from the {compass(w.windFrom)}</span> : <span>{air ? 'Dead calm' : 'No air, no wind'}</span>}</div>;
}

const R = 104;
function Aim({ menu, view, undo }: { menu: () => void; view: () => void; undo: () => void }): ReactNode {
  const l = useGame((s) => s.launch), a = useGame((s) => s.analysis), fmt = useFormat(), air = SITES[l.site].atmosphere !== null, w = l.weather, loaded = useErrand((e) => e.loaded), deg = l.tilt / D, best = Math.min(MOST, 0.012 * Math.max(1, w.windSpeed));
  const lands = useMemo(() => { if (!a) return null; const p = a.predicted, fall = Math.max(0, p.flightTime - p.timeToApogee), k = w.windSpeed * fall * (air ? 1.1 : 0), up = p.apogee * Math.tan(l.tilt) * 1.6, e = Math.sin(w.windFrom + Math.PI) * k + Math.sin(l.azimuth) * up, n = Math.cos(w.windFrom + Math.PI) * k + Math.cos(l.azimuth) * up; return { dir: Math.atan2(e, n), drift: p.drift }; }, [a, l, w, air]);
  const long = (d: number): void => { uiSound('tap'); set((s) => ({ launch: { ...s.launch, railLength: Math.max(2, Math.min(12, s.launch.railLength + d)) } })); };
  usePad({ menu, view, a: () => { if (clear()) emit('interact'); }, b: loaded ? undefined : () => { if (clear()) undo(); }, x: air ? () => { uiSound('tap'); set((s) => ({ launch: { ...s.launch, tilt: best, azimuth: w.windFrom } })); } : undefined, y: () => { uiSound('tap'); set((s) => ({ launch: { ...s.launch, tilt: 0 } })); }, up: () => aim(D / 2, 0), down: () => aim(-D / 2, 0), left: () => aim(0, -5 * D), right: () => aim(0, 5 * D), lb: () => long(-0.5), rb: () => long(0.5) });
  const k = (l.tilt / MOST) * R, x = Math.sin(l.azimuth) * k, y = -Math.cos(l.azimuth) * k;
  return <>
    <section className="tf-aim tv-aim" aria-label="Aim the rail">
      <svg viewBox="-134 -134 268 268" width="268" height="268" role="img" aria-label={`${deg.toFixed(1)} degrees towards the ${compass(l.azimuth)}`}><circle r={R + 6} className="is-face" />{[5, 10, 15].map((d) => <circle key={d} r={(d / 15) * R} className="is-ring" />)}{['N', 'E', 'S', 'W'].map((c, i) => <text key={c} x={Math.sin((i * Math.PI) / 2) * 122} y={-Math.cos((i * Math.PI) / 2) * 122 + 7} textAnchor="middle">{c}</text>)}
        {air && w.windSpeed > 0.2 && <g transform={`rotate(${w.windFrom / D})`} className="is-wind"><path d="M0-104V-66M-9-77l9 11 9-11" /></g>}<line x2={x} y2={y} /><circle r="4" className="is-foot" /><circle cx={x} cy={y} r="13" className="is-grip" /></svg>
      <h2>{deg < 0.25 ? 'Straight up' : <>{deg.toFixed(1)}° to the {compass(l.azimuth)}</>}</h2>
      {lands && <p>{lands.drift < 15 ? 'Should land beside the pad' : `Should land about ${fmt(lands.drift, 'altitude').text} to the ${compass(lands.dir)}`}</p>}
      <ul><li><Glyph b="ls" /><span>Lean and turn it</span></li><li><Glyph b="dpad" /><span>Small nudges</span></li><li><Glyph b="lb" /><Glyph b="rb" /><span>Rail {fmt(l.railLength, 'length').text}</span></li></ul>
    </section>
    <div className="tf-now" role="status"><Glyph b="a" /><b>Lock it in place</b></div>
    <div className="tf-foot"><Hints of={[...(air ? [['x', 'Lean into the wind'] as [Pic, string]] : []), ['y', 'Straight up'], ...(loaded ? [] : [['b', 'Pick it up again'] as [Pic, string]]), ['rs', 'Look'], ['view', 'The sums'], ['menu', 'Pause']]} /></div>
  </>;
}
