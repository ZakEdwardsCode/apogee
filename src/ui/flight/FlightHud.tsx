import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { emit, set, useGame, type CameraMode } from '@/core/store';
import { SITES } from '@/core/sites';
import type { FlightEvent, SimSnapshot } from '@/core/types';
import { EquationToggle, Icon, IconButton, Segmented, Stat, cx, openEquation, uiSound, useMedia, type IconName, type Option } from '@/ui/kit';
import { evTone, EVENT_NAMES, eventText } from './events';
import { liveAltitude, Num, signedClock, useScale } from './bits';
import './overlay.css';
import './flight.css';

const CAMS: Option<CameraMode>[] = [{ id: 'chase', label: 'Chase', icon: 'camera' }, { id: 'tracking', label: 'Ground', icon: 'eye' }, { id: 'onboard', label: 'On board', icon: 'rocket' }, { id: 'pad', label: 'Pad', icon: 'pin' }, { id: 'free', label: 'Free', icon: 'hand' }];
export const TIME_SCALES = [0.1, 0.25, 0.5, 1, 2, 4, 8, 16];
export const stepTime = (dir: 1 | -1): void => set((s) => {
  const i = TIME_SCALES.reduce((b, v, k) => (Math.abs(v - s.timeScale) < Math.abs(TIME_SCALES[b]! - s.timeScale) ? k : b), 3);
  return { timeScale: TIME_SCALES[Math.max(0, Math.min(TIME_SCALES.length - 1, i + dir))]! };
});

/** Everything on screen during the flight. Mount while phase === 'flight'. */
export function FlightHud(): ReactNode {
  const s = useGame((g) => g.snap), small = useMedia('(max-width: 720px)');
  const track = useTrack(s);
  return (
    <div className={cx('ak-root af-flight', small && 'is-small')}>
      <div className="af-shade" aria-hidden="true" />
      <Ticker small={small} t={s?.t ?? 0} />
      <Controls small={small} />
      {s && <>
        {!small && <AltitudeTape s={s} />}
        <div className="af-band">
          <Primary s={s} small={small} />
          <Profile s={s} track={track} />
          <Forces s={s} small={small} />
          {!small && <Attitude s={s} />}
        </div>
      </>}
    </div>
  );
}

/* ---------- path flown so far, gathered from the snapshots ---------- */
type Track = { t: number[]; h: number[] };
function useTrack(s: SimSnapshot | null): Track {
  const ref = useRef<Track>({ t: [], h: [] }), tr = ref.current;
  if (s) {
    const last = tr.t[tr.t.length - 1] ?? -1;
    if (s.t < last - 0.01) { tr.t = []; tr.h = []; }
    const gap = Math.max(0.05, (tr.t[tr.t.length - 1] ?? 0) / 240);
    if (!tr.t.length || s.t >= tr.t[tr.t.length - 1]! + gap) { tr.t.push(s.t); tr.h.push(s.altitude); }
    if (tr.t.length > 700) { tr.t = tr.t.filter((_, i) => i % 2 === 0); tr.h = tr.h.filter((_, i) => i % 2 === 0); }
  }
  return tr;
}

function Primary({ s, small }: { s: SimSnapshot; small: boolean }): ReactNode {
  const imperial = useGame((g) => g.settings.imperial), site = useGame((g) => g.launch.site), scale = useScale();
  const alt = liveAltitude(s.altitude, imperial), sp = scale('speed', s.speed >= 10_000 ? s.speed : 1), air = SITES[site].atmosphere !== null;
  const boost = s.phase === 'boost' || s.phase === 'rail' || s.phase === 'pad';
  return (
    <div className="af-primary af-pic">
      <div className="af-clock"><b>{signedClock(s.t)}</b><span>{phaseText(s)}</span></div>
      <div className="af-big">
        <Stat label="Height" value={s.altitude} quantity="altitude" eq="coastHeight" live onPicture size="l"><Num v={alt.v} unit={alt.unit} dp={alt.dp} ch={6} /></Stat>
        <Stat label="Speed" value={s.speed} quantity="speed" eq={air ? 'newton2' : 'moonFall'} live onPicture size="l"><Num v={s.speed * sp.mul} unit={sp.unit} dp={sp.unit === 'km/s' ? 2 : 0} ch={5} /></Stat>
      </div>
      <div className="af-minor">
        {air && <Stat label="Mach" value={s.mach} quantity="mach" eq="mach" live onPicture size="s"><Num v={s.mach} dp={2} ch={5} /></Stat>}
        <Stat label="Felt g" value={s.gLoad} quantity="gload" eq="gLoad" live onPicture size="s"><Num v={s.gLoad} dp={1} ch={4} /></Stat>
        <button type="button" className={cx('af-fuel', !boost && 'is-out')} title="Propellant left in this stage" onClick={(e) => { uiSound('tap'); openEquation('burnRate', { anchor: e.currentTarget, stage: s.activeStage }); }}>
          <span>{small ? 'Propellant' : `Propellant${s.bodies[0] && s.bodies[0].stages.length > 1 ? `, stage ${s.activeStage + 1}` : ''}`}</span>
          <i><i style={{ transform: `scaleX(${Math.max(0, Math.min(1, s.propellantFraction))})` }} /></i>
          <Num v={Math.max(0, s.propellantFraction) * 100} unit="%" ch={3} /></button>
      </div>
    </div>
  );
}
function phaseText(s: SimSnapshot): string {
  if (s.phase === 'landed') return 'On the ground'; if (s.phase === 'destroyed') return 'Lost'; if (s.phase === 'pad') return 'On the pad'; if (s.phase === 'rail') return 'On the rail';
  if (s.phase === 'boost') return 'Motor burning'; if (s.phase === 'coast') return 'Coasting up';
  const c = s.bodies[0]?.chute; return c ? (c.kind === 'main' ? 'Under the main parachute' : 'Under the drogue') : 'Falling';
}

/* ---------- altitude tape ---------- */
function AltitudeTape({ s }: { s: SimSnapshot }): ReactNode {
  const a = useGame((g) => g.analysis), scale = useScale(), H = 340, C = H / 2;
  const u = scale('altitude', Math.max(Math.abs(s.altitude), 1));
  const h = s.altitude * u.mul, km = u.unit !== 'm' && u.unit !== 'ft';
  const span = km ? Math.max(20, Math.abs(h) * 0.5) : Math.max(200, Math.min(2000, Math.abs(h) * 0.8 + 200)), p10 = 10 ** Math.floor(Math.log10(span / 5)), r = span / 5 / p10, step = (r < 2 ? 1 : r < 5 ? 2 : 5) * p10;
  const beyond = !!a && s.phase !== 'descent' && a.predicted.apogee * u.mul > h + span / 2;
  const px = H / span, y = (v: number): number => C - (v - h) * px, ticks: number[] = [];
  for (let k = Math.ceil((h - span / 2) / step); k <= (h + span / 2) / step; k++) if (k * step >= 0) ticks.push(k * step);
  const mark = (v: number, text: string, cls: string): ReactNode => { const yy = Math.max(9, Math.min(H - 9, y(v * u.mul))); return <g className={cls}><path d={`M27 ${yy}l9-6v12z`} /><text x={42} y={yy + 4.5}>{text}{y(v * u.mul) < 0 ? ' ↑' : ''}</text></g>; };
  return (
    <svg className="af-tape" viewBox={`0 0 170 ${H}`} width="170" height={H} aria-hidden="true">
      <defs><linearGradient id="af-fade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#000" /><stop offset=".14" stopColor="#fff" /><stop offset=".86" stopColor="#fff" /><stop offset="1" stopColor="#000" /></linearGradient><mask id="af-mask"><rect width="170" height={H} fill="url(#af-fade)" /></mask></defs>
      <rect x={-12} y={-6} width={146} height={H + 12} rx={13} className="af-tape-back" /><g mask="url(#af-mask)"><line x1={1} x2={1} y1={0} y2={Math.min(H, y(0))} className="af-tape-spine" />
        {ticks.map((v) => <g key={v}><line x1={1} x2={18} y1={y(v)} y2={y(v)} />{v !== 0 && Math.abs(y(v) - C) > 21 && !(beyond && y(v) < 32) && <text x={25} y={y(v) + 4.5}>{v.toLocaleString('en-GB', { maximumFractionDigits: 1 })}</text>}{[0.2, 0.4, 0.6, 0.8].map((k) => <line key={k} x1={1} x2={8} y1={y(v + k * step)} y2={y(v + k * step)} opacity={y(v + k * step) < -2 ? 0 : 0.75} />)}</g>)}
        {y(0) < H && <rect x={0} y={y(0)} width={60} height={3} fill="#fff" />}</g>
      {a && s.phase !== 'descent' && a.predicted.apogee > 5 && mark(a.predicted.apogee, 'forecast', 'af-tape-goal')}
      <path d={`M3 ${C}l11-12h72a4 4 0 014 4v16a4 4 0 01-4 4H14z`} className="af-tape-now" /><text x={82} y={C + 5.5} textAnchor="end" className="af-tape-num">{h.toLocaleString('en-GB', { minimumFractionDigits: km ? 1 : 0, maximumFractionDigits: km ? 1 : 0 })}</text>
      <text x={96} y={C + 5} className="af-tape-unit">{u.unit}</text>
    </svg>
  );
}

/* ---------- ascent profile ---------- */
function Profile({ s, track }: { s: SimSnapshot; track: Track }): ReactNode {
  const a = useGame((g) => g.analysis), events = useGame((g) => g.events), W = 300, H = 104, down = s.phase === 'descent' || s.phase === 'landed';
  const p = a?.predicted, tMax = Math.max(s.t * 1.04, down ? (p?.flightTime ?? 0) : (p?.timeToApogee ?? 0) * 1.12, 4), hMax = Math.max(p?.apogee ?? 0, ...track.h, 20) * 1.08;
  const x = (t: number): number => 6 + (t / tMax) * (W - 12), y = (h: number): number => H - 5 - (Math.max(0, h) / hMax) * (H - 14);
  const d = track.t.map((t, i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)} ${y(track.h[i]!).toFixed(1)}`).join('');
  const tA = p?.timeToApogee ?? 0, ghost = p && !down && tA > 0 ? Array.from({ length: 21 }, (_, i) => { const k = i / 20; return `${i ? 'L' : 'M'}${x(k * tA).toFixed(1)} ${y(p.apogee * (1 - (1 - k) ** 2)).toFixed(1)}`; }).join('') : '';
  const dots = events.filter((e) => e.bodyId === 0 && e.t <= s.t + 0.05 && e.type !== 'ignition' && e.type !== 'liftoff'), named = down ? ['apogee', 'main'] : ['mach1', 'burnout', 'karman', 'separation'];
  let lastX = -99;
  return (
    <svg className="af-profile" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Height against time so far">
      <line x1={4} x2={W - 4} y1={H - 4} y2={H - 4} className="af-prof-ground" />{ghost && <path d={ghost} className="af-prof-ghost" />}<path d={d} className="af-prof-path" />
      {dots.map((e) => { const ex = x(e.t), ey = y(e.altitude), show = named.includes(e.type) && ex - lastX > 58 && ex < W - 60 && Math.hypot(x(s.t) - ex, y(s.altitude) - ey) > 84; if (show) lastX = ex; return <g key={e.type + e.t}><circle cx={ex} cy={ey} r={4} className={`is-${evTone(e.type)}`} />{show && <text x={ex + 9} y={Math.min(H - 10, ey + 14)}>{EVENT_NAMES[e.type]}</text>}</g>; })}
      <circle cx={x(s.t)} cy={y(s.altitude)} r={5.5} className="af-prof-now" />
    </svg>
  );
}

/* ---------- the three forces ---------- */
const FORCES = [{ k: 'thrust', name: 'Thrust', eq: 'thrust' }, { k: 'drag', name: 'Drag', eq: 'drag' }, { k: 'weight', name: 'Weight', eq: 'weight' }] as const;
function Forces({ s, small }: { s: SimSnapshot; small: boolean }): ReactNode {
  const scale = useScale(), top = Math.max(s.thrust, s.drag, s.weight, 1), p10 = 10 ** Math.floor(Math.log10(top)), full = [1, 1.5, 2, 3, 5, 7.5, 10].map((k) => k * p10).find((v) => v >= top) ?? top;
  const u = scale('force', top);
  return (
    <div className="af-forces af-pic">
      {FORCES.map(({ k, name, eq }) => (
        <Stat key={k} className="af-force" label={name} value={s[k]} quantity="force" colour={k} eq={eq} live onPicture size="s">
          <span className="af-bar"><i style={{ '--c': `var(--q-${k})`, transform: `scaleX(${Math.min(1, s[k] / full)})` } as CSSProperties} /></span><Num v={s[k] * u.mul} unit={u.unit} dp={u.unit === 'kN' ? 1 : top < 100 ? 1 : 0} ch={6} end />
        </Stat>))}
      {!small && <p>{verdict(s)}</p>}
    </div>
  );
}
/** One line that ties the three bars to what you see. */
export function verdict(s: SimSnapshot): string {
  if (s.phase === 'landed' || s.phase === 'destroyed') return 'Nothing left to push';
  if (s.phase === 'pad') return s.thrust > s.weight ? 'Push beats weight: here we go' : 'Weight is winning: it stays put';
  if (s.phase === 'boost' || s.phase === 'rail') return s.thrust > s.drag + s.weight ? 'Push is winning: speeding up' : 'Drag and weight are winning: slowing down';
  if (s.phase === 'coast') return s.drag > s.weight ? 'No push left, and the air is a wall' : s.drag > 0.02 * s.weight ? 'No push left: slowing down' : 'Only gravity now: you would float';
  const r = s.drag / Math.max(1e-6, s.weight); return r > 0.9 && r < 1.1 ? 'Drag equals weight: a steady fall' : r >= 1.1 ? 'Drag is winning: braking hard' : 'Weight is winning: falling faster';
}

/* ---------- attitude ---------- */
function Attitude({ s }: { s: SimSnapshot }): ReactNode {
  const b = s.bodies[0]; if (!b) return null; const [x, y, z, w] = b.quat;
  const ux = 2 * (x * y - w * z), uy = 1 - 2 * (x * x + z * z), uz = 2 * (y * z + w * x), hz = Math.hypot(ux, uz), lean = Math.atan2(hz, uy);
  const [vx, vy, vz] = b.vel, going = Math.hypot(vx, vy, vz) > 3, course = going ? Math.atan2(hz > 1e-4 ? (vx * ux + vz * uz) / hz : Math.hypot(vx, vz), vy) : lean, D = 180 / Math.PI;
  return (
    <div className="af-att af-pic" role="img" aria-label={`Leaning ${Math.round(lean * D)} degrees from vertical`}>
      <svg viewBox="-50 -50 100 100" width="96" height="96"><circle r={46} className="af-att-dial" />{Array.from({ length: 12 }, (_, i) => <line key={i} y1={-46} y2={i % 3 ? -41 : -37} transform={`rotate(${i * 30})`} />)}
        {going && <path d="M0-14V-33M-5-28l5-7 5 7" transform={`rotate(${course * D})`} className="af-att-course" />}
        <path d="M0-24c5 6 6 11 6 17v17l6 8v5l-7-4H-5l-7 4v-5l6-8V-7c0-6 1-11 6-17z" transform={`rotate(${lean * D})`} className="af-att-rocket" /></svg>
      <span>Lean <Num v={lean * D} unit="°" ch={3} end /></span>
    </div>
  );
}

/* ---------- ticker ---------- */
function Ticker({ small, t }: { small: boolean; t: number }): ReactNode {
  const events = useGame((g) => g.events); const shown = events.filter((e) => e.bodyId === 0 || e.type === 'separation').slice(small ? -1 : -3).reverse();
  return <ol className="af-ticker af-pic" aria-live="polite">{shown.map((e: FlightEvent, i) => <li key={`${e.type}${e.t}`} className={cx(i === 0 ? 'is-now' : '', i === 0 && t - e.t > 12 && 'is-old')}><i className={`is-${evTone(e.type)}`} /><div><b>{EVENT_NAMES[e.type]}</b>{i === 0 && eventText(e) && <p>{eventText(e)}</p>}</div><time>{signedClock(e.t).slice(0, -2)}</time></li>)}</ol>;
}

/* ---------- controls ---------- */
function Controls({ small }: { small: boolean }): ReactNode {
  const cam = useGame((g) => g.cameraMode), ts = useGame((g) => g.timeScale), forces = useGame((g) => g.showForces);
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element | null)?.closest?.('input,textarea')) return;
      if (e.key >= '1' && e.key <= '5') set({ cameraMode: CAMS[+e.key - 1]!.id }); else if (e.key === ',') stepTime(-1); else if (e.key === '.') stepTime(1); else if (e.key.toLowerCase() === 'v') set((s) => ({ showForces: !s.showForces }));
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, []);
  const i = CAMS.findIndex((c) => c.id === cam), icon = (CAMS[i]?.icon ?? 'camera') as IconName;
  return (
    <div className="af-controls">
      <div>
        {small ? <button type="button" className="af-camcycle" aria-label={`Camera: ${CAMS[i]?.label}. Tap to change`} onClick={() => { uiSound('tap'); set({ cameraMode: CAMS[(i + 1) % CAMS.length]!.id }); }}><Icon name={icon} size={20} />{CAMS[i]?.label}</button>
          : <div className="ak-card af-cams"><Segmented label="Camera" options={CAMS} value={cam} onChange={(c) => set({ cameraMode: c })} /></div>}
        <IconButton icon="forces" label={forces ? 'Hide the force arrows' : 'Show the forces as arrows'} active={forces} onClick={() => set({ showForces: !forces })} />
        <EquationToggle onPicture />
      </div>
      <div className="af-warp">
        <span className="ak-card"><IconButton variant="plain" icon="fast" className="af-slower" label="Slower time" disabled={ts <= TIME_SCALES[0]!} onClick={() => stepTime(-1)} /><button type="button" className={cx('af-rate', ts !== 1 && 'is-on')} title="Back to real time" onClick={() => { uiSound('tap'); set({ timeScale: 1 }); }}>{ts < 1 ? `1/${Math.round(1 / ts)}` : `${ts}×`}</button><IconButton variant="plain" icon="fast" label="Faster time" disabled={ts >= TIME_SCALES.at(-1)!} onClick={() => stepTime(1)} /></span>
        <button type="button" className="ak-card af-skip" onClick={() => { uiSound('tap'); emit('skipFlight'); }}><Icon name="skip" size={20} />{small ? 'Skip' : 'Skip to landing'}</button>
      </div>
    </div>
  );
}
