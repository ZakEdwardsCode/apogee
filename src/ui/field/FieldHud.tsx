import { useCallback, useEffect, useMemo, useRef, type PointerEvent, type ReactNode } from 'react';
import { emit, set, useGame, type FieldStep } from '@/core/store';
import { SITES } from '@/core/sites';
import { Button, Card, EquationToggle, Icon, Slider, cx, openEquation, uiSound, useFormat, PHONE, useMedia } from '@/ui/kit';
import { compass } from '@/ui/kit/format';
import { MissionChip } from '@/ui/missions/MissionChip';
import { chapterOf, useCareer } from '@/career/state';
import { CHAPTERS } from '@/career/jobs';
import { isXbox } from '@/render/guard';
import { wrap } from '@/ui/flight/bits';
import { safeDistance, useFieldInfo } from './state';
import './field.css';

const STEPS: { id: FieldStep; title: string; short: string; help: string }[] = [
  { id: 'carryRail', title: 'Plant the launch rail', short: 'Rail', help: 'Pick up the rail and set it on flat, open ground. Anywhere you like.' },
  { id: 'aimRail', title: 'Aim it', short: 'Aim', help: 'Lean the rail a little into the wind and your rocket lands closer to home.' },
  { id: 'fetchRocket', title: 'Fetch the rocket', short: 'Fetch', help: 'It is waiting on its stand. Pick it up and mind the fins.' },
  { id: 'loadRocket', title: 'Slide it on the rail', short: 'Load', help: 'Carry it to the rail. The guides slot straight into the groove.' },
  { id: 'walkBack', title: 'Walk back', short: 'Back', help: 'Get outside the ring before you light anything.' },
  { id: 'ready', title: 'Ready to launch', short: 'Launch', help: 'Head to the launch box when you are.' },
];

/** The whole on-foot overlay. Mount while phase === 'field'. */
export function FieldHud(): ReactNode {
  const step = useGame((s) => s.fieldStep);
  const touch = useMedia('(pointer: coarse)') || isXbox(), small = useMedia(PHONE);
  const aiming = step === 'aimRail';
  return (
    <div className={cx('ak-root af-field', small && 'is-small', isXbox() && 'is-tv', aiming && 'is-aiming')}>
      {touch && !aiming && <LookPad />}
      <div className="af-field-left">{step === 'stroll' ? <Stroll /> : <><Checklist step={step} small={small} /><MissionChip /></>}</div>
      <CompassStrip />
      <div className="af-corner"><EquationToggle onPicture /></div>
      {aiming ? <AimPanel /> : <PadDistance step={step} />}
      {touch && !aiming && <Joystick />}
      <Prompt touch={touch} />
    </div>
  );
}

/** just looking round */
function Stroll(): ReactNode { const c = useCareer(); return <section className="ak-card af-steps"><div className="af-step-now"><div><h2>{c.company}</h2><p>{CHAPTERS[chapterOf(c) - 1]!.base}. {c.extras.length ? `${c.extras.length} ${c.extras.length === 1 ? 'extra' : 'extras'} built.` : 'Extras you buy turn up here.'}</p></div></div></section>; }

function Checklist({ step, small }: { step: FieldStep; small: boolean }): ReactNode {
  const i = Math.max(0, STEPS.findIndex((s) => s.id === step)), now = STEPS[i]!;
  return (
    <section className="ak-card af-steps" aria-label="Launch steps">
      <div className="af-step-now" key={now.id}>
        <span className="af-step-n">{i + 1}</span>
        <div><h2>{now.title}</h2>{!small && <p>{now.help}</p>}</div>
      </div>
      <ol>{STEPS.map((s, k) => <li key={s.id} className={cx(k < i && 'is-done', k === i && 'is-now')} aria-current={k === i ? 'step' : undefined}><i>{k < i ? <Icon name="check" size={14} /> : null}</i><span>{s.short}</span></li>)}</ol>
    </section>
  );
}

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export function CompassStrip(): ReactNode {
  const { heading, bearing } = useFieldInfo(); const w = useGame((s) => s.launch.weather); const site = useGame((s) => s.launch.site); const fmt = useFormat();
  const W = 340, view = 1.25, px = (a: number): number | null => { const d = wrap(a - heading); return Math.abs(d) < view ? W / 2 + (d / view) * (W / 2) : null; };
  const air = SITES[site].atmosphere !== null, windTo = w.windFrom + Math.PI;
  return (
    <div className="af-compass">
      <svg viewBox={`0 0 ${W} 40`} role="img" aria-label={`Facing ${compass(heading)}`}>
        {Array.from({ length: 24 }, (_, k) => { const a = (k * Math.PI) / 12, x = px(a); if (x === null) return null; const main = k % 3 === 0, o = Math.min(1, (1 - Math.abs(x - W / 2) / (W / 2)) * 2.4);
          return <g key={k} opacity={o}>{main ? <text x={x} y={16} textAnchor="middle" className={k % 6 === 0 ? 'is-main' : ''}>{POINTS[k / 3]}</text> : null}<line x1={x} x2={x} y1={main ? 23 : 26} y2={31} /></g>; })}
        <path d={`M${W / 2 - 5} 40h10l-5-7z`} className="af-compass-tip" />
        {bearing !== null && (() => { const d = wrap(bearing - heading), x = W / 2 + Math.max(-1, Math.min(1, d / view)) * (W / 2 - 8); return <path d={`M${x} 21l5 5-5 5-5-5z`} className="af-compass-goal" />; })()}
      </svg>
      {air && w.windSpeed > 0.2 ? <span className="af-wind"><svg viewBox="0 0 24 24" width="24" height="24" style={{ transform: `rotate(${windTo - heading}rad)` }} aria-hidden="true"><path d="M12 21V4M6 10l6-6.500L18 10" /></svg><b>Wind {fmt(w.windSpeed, 'speed', { dp: 0 }).text}<i> from the {compass(w.windFrom)}</i></b></span>
        : <span className="af-wind">{air ? 'Dead calm' : 'No air, no wind'}</span>}
    </div>
  );
}

function PadDistance({ step }: { step: FieldStep }): ReactNode {
  const { distance, bearing, heading } = useFieldInfo(); const a = useGame((s) => s.analysis), stages = useGame((s) => s.design.stages); const fmt = useFormat();
  if (distance === null || step === 'carryRail' || step === 'stroll') return null;
  const safe = safeDistance(a, stages.map((s) => s.cluster)), leaving = step === 'walkBack' || step === 'ready', ok = distance >= safe, R = 34, r = Math.min(1.25, distance / safe) * R;
  const dir = (bearing ?? 0) + Math.PI - heading; // where you stand, seen from the pad, screen-up = ahead
  return (
    <div className={cx('af-pad', leaving && (ok ? 'is-ok' : 'is-near'))}>
      <svg viewBox="-46 -46 92 92" width="92" height="92" aria-hidden="true"><circle r={R} className="af-pad-ring" /><path d="M0-7l5 12H-5z" className="af-pad-rail" /><circle cx={Math.sin(dir) * r} cy={-Math.cos(dir) * r} r="6" className="af-pad-you" /></svg>
      <div><small>Rail</small><b className="af-num"><b style={{ minWidth: '4ch' }}>{fmt(distance, 'altitude', { dp: 0 }).text}</b></b>
        {leaving && <span>{ok ? 'Safe distance' : `${fmt(safe - distance, 'altitude', { dp: 0 }).text} more to go`}</span>}</div>
    </div>
  );
}

function Prompt({ touch }: { touch: boolean }): ReactNode {
  const p = useGame((s) => s.prompt);
  if (!p) return null;
  return touch
    ? <button type="button" className="af-act" onClick={() => { uiSound('tap'); emit('interact'); }}><Icon name="hand" size={30} /><span>{p.text}</span></button>
    : <button type="button" className="af-prompt" onClick={(e) => { e.currentTarget.blur(); uiSound('tap'); emit('interact'); }}><kbd>{p.key}</kbd><span>{p.text}</span></button>;
}

/* ---------- aiming ---------- */
const MAX_TILT = (15 * Math.PI) / 180, DIAL = 92;
export function AimPanel(): ReactNode {
  const l = useGame((s) => s.launch), a = useGame((s) => s.analysis); const fmt = useFormat(); const svg = useRef<SVGSVGElement>(null);
  const air = SITES[l.site].atmosphere !== null, w = l.weather;
  const edit = useCallback((tilt: number, azimuth: number) => set((s) => ({ launch: { ...s.launch, tilt: Math.max(0, Math.min(MAX_TILT, tilt)), azimuth: ((azimuth % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) } })), []);
  const lands = useMemo(() => {
    if (!a) return null; const p = a.predicted, fall = Math.max(0, p.flightTime - p.timeToApogee);
    const we = Math.sin(w.windFrom + Math.PI) * w.windSpeed * fall * (air ? 1.1 : 0), wn = Math.cos(w.windFrom + Math.PI) * w.windSpeed * fall * (air ? 1.1 : 0), up = p.apogee * Math.tan(l.tilt) * 1.6;
    const e = we + Math.sin(l.azimuth) * up, n = wn + Math.cos(l.azimuth) * up;
    return { dir: Math.atan2(e, n), drift: p.drift, wind: Math.hypot(we, wn) };
  }, [a, l, w, air]);
  const drag = (e: PointerEvent): void => {
    if (e.type === 'pointerdown') (e.currentTarget as Element).setPointerCapture(e.pointerId); else if (!e.buttons) return;
    const r = svg.current!.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width - 0.5) * 240, y = ((e.clientY - r.top) / r.height - 0.5) * 240;
    edit((Math.hypot(x, y) / DIAL) * MAX_TILT, Math.atan2(x, -y));
  };
  const k = (l.tilt / MAX_TILT) * DIAL, hx = Math.sin(l.azimuth) * k, hy = -Math.cos(l.azimuth) * k, deg = (l.tilt * 180) / Math.PI;
  return (
    <Card className="af-aim" title="Aim the rail" tag="L2">
      <div className="af-aim-body">
        <svg ref={svg} viewBox="-120 -120 240 240" className="af-dial" role="slider" tabIndex={0} aria-label="Rail lean" aria-valuemin={0} aria-valuemax={15} aria-valuenow={+deg.toFixed(1)} aria-valuetext={`${deg.toFixed(1)} degrees towards the ${compass(l.azimuth)}`}
          onPointerDown={drag} onPointerMove={drag} onKeyDown={(e) => {
            const s = Math.PI / 360, t = Math.PI / 24, m: Record<string, [number, number]> = { ArrowUp: [s, 0], ArrowDown: [-s, 0], ArrowLeft: [0, -t], ArrowRight: [0, t] }, d = m[e.key];
            if (d) { e.preventDefault(); edit(l.tilt + d[0], l.azimuth + d[1]); } }}>
          <circle r={DIAL + 8} className="af-dial-face" />
          {[5, 10, 15].map((d) => <g key={d}><circle r={(d / 15) * DIAL} className="af-dial-ring" /><text x={3} y={(d / 15) * DIAL - 4} className="af-dial-deg">{d}°</text></g>)}
          {(['N', 'E', 'S', 'W'] as const).map((c, i) => <text key={c} x={Math.sin((i * Math.PI) / 2) * 110} y={-Math.cos((i * Math.PI) / 2) * 110 + 5} textAnchor="middle" className="af-dial-nesw">{c}</text>)}
          {air && w.windSpeed > 0.2 && <g transform={`rotate(${(w.windFrom * 180) / Math.PI})`} className="af-dial-wind"><path d="M0-96V-62M-7-71l7 9 7-9" /><path d="M-14-94V-76M14-94V-76" opacity=".5" /></g>}
          <line x1={0} y1={0} x2={hx} y2={hy} className="af-dial-arm" /><circle r={4} className="af-dial-foot" /><circle cx={hx} cy={hy} r={13} className="af-dial-grip" />
        </svg>
        <div className="af-aim-read">
          <p className="af-aim-big">{deg < 0.25 ? 'Straight up' : <><b>{deg.toFixed(1)}°</b> towards the {compass(l.azimuth)}</>}</p>
          {lands && <button type="button" className="af-lands" onClick={(e) => openEquation('windDrift', { anchor: e.currentTarget })}>
            <svg viewBox="-20 -20 40 40" width="40" height="40" aria-hidden="true"><circle r="18" /><g transform={`rotate(${(lands.dir * 180) / Math.PI})`}><path d="M0 9V-10M-5-4l5-7 5 7" /></g></svg>
            <span>{lands.drift < 15 ? <>Should land right <b>beside the pad</b></> : <>Should land about <b>{fmt(lands.drift, 'altitude').text}</b> to the {compass(lands.dir)}</>}</span></button>}
          {lands && air && lands.wind > 20 && <p className="ak-hint">Pointing straight up, this wind would carry it about {fmt(lands.wind, 'altitude').text}.</p>}
        </div>
      </div>
      <div className="af-aim-quick"><Button size="s" onClick={() => edit(0, l.azimuth)}>Straight up</Button>{air && <Button size="s" icon="wind" onClick={() => edit(Math.min(MAX_TILT, 0.012 * Math.max(1, w.windSpeed)), w.windFrom)}>Lean into the wind</Button>}</div>
      <Slider label="Rail length" value={l.railLength} min={2} max={12} step={0.5} quantity="length" eq="railExit" onChange={(v: number) => set((s) => ({ launch: { ...s.launch, railLength: v } }))} />
      <Button variant="primary" block icon="check" onClick={() => emit('interact')}>Lock it in place</Button>
    </Card>
  );
}

/* ---------- touch ---------- */
export function Joystick(): ReactNode {
  const knob = useRef<HTMLElement>(null), id = useRef<number | null>(null);
  const stop = useCallback(() => { id.current = null; if (knob.current) knob.current.style.transform = ''; emit('move', { x: 0, y: 0 }); }, []);
  useEffect(() => stop, [stop]);
  const go = (e: PointerEvent<HTMLDivElement>): void => {
    if (e.type === 'pointerdown') { id.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); } else if (id.current !== e.pointerId) return;
    const r = e.currentTarget.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / (r.width * 0.34), y = (e.clientY - r.top - r.height / 2) / (r.height * 0.34); const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; } if (knob.current) knob.current.style.transform = `translate(${x * r.width * 0.3}px, ${y * r.height * 0.3}px)`;
    emit('move', m < 0.12 ? { x: 0, y: 0 } : { x, y: -y });
  };
  return <div className="af-stick ak-take" onPointerDown={go} onPointerMove={go} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop} aria-hidden="true"><i ref={knob} /></div>;
}
/** The whole picture turns the head; other controls sit above it. */
function LookPad(): ReactNode {
  const at = useRef<{ id: number; x: number; y: number } | null>(null);
  return <div className="af-look ak-take" aria-hidden="true"
    onPointerDown={(e) => { if (!at.current) { at.current = { id: e.pointerId, x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); } }}
    onPointerMove={(e) => { const p = at.current; if (!p || p.id !== e.pointerId) return; const c = (v: number): number => Math.max(-1, Math.min(1, v)); emit('look', { dx: c(((e.clientX - p.x) / innerWidth) * 4), dy: c(((e.clientY - p.y) / innerHeight) * 4) }); p.x = e.clientX; p.y = e.clientY; }}
    onPointerUp={(e) => { if (at.current?.id === e.pointerId) at.current = null; }} onPointerCancel={() => { at.current = null; }} />;
}
