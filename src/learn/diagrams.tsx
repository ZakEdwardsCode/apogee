/** Small pictures that go with the equations. Curves are hoverable; the black dot is always your rocket. */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { MATERIALS, PROPELLANTS } from '@/core/defaults';
import { useGame } from '@/core/store';
import { LineChart, type Series } from '@/ui/kit/LineChart';
import { fmt, num, quantityColour, type ColourKey, type Quantity } from '@/ui/kit/format';
import { RocketProfile, rocketLayout } from '@/ui/kit/RocketProfile';
import { Slider } from '@/ui/kit/Slider';
import type { LearnContext } from './context';
import { interp } from './context';
import type { Values } from './registry';

interface P { c: LearnContext; r: number; v: Values }
const col = (k: ColourKey): string => quantityColour(k).fill; const ink = (k: ColourKey): string => quantityColour(k).ink;
const { sqrt, exp, log, max, min, PI, abs } = Math;

function Curve({ f, a, b, x, xq, yq, label, colour, here = 'You', title, refLine, yMax }: { f: (x: number) => number; a: number; b: number; x?: number; xq: Quantity; yq: Quantity; label: string; colour: ColourKey; here?: string; title: string; refLine?: { y: number; label: string; tone?: 'bad' | 'plain' }; yMax?: number }): ReactNode {
  const s = useMemo<Series[]>(() => { const xs: number[] = [], ys: number[] = []; for (let i = 0; i <= 80; i++) { const t = a + ((b - a) * i) / 80; xs.push(t); ys.push(f(t)); } return [{ id: 'c', label, x: xs, y: ys, colour: col(colour) }]; }, [a, b, x, label, colour, f(a), f((a + b) / 2), f(b)]);
  return <LineChart title={title} series={s} xQuantity={xq} yQuantity={yq} height={158} table={false} point={x !== undefined ? { x, y: f(x), label: here } : null} refLines={refLine ? [refLine] : []} yMax={yMax} xLabel={undefined} />;
}

/** horizontal comparison bars with the value written at the end */
function Bars({ rows, q, title }: { title?: string; q: Quantity; rows: { label: string; v: number; colour: ColourKey; note?: string }[] }): ReactNode {
  const m = max(...rows.map((r) => abs(r.v)), 1e-9);
  return <div className="eq-bars">{title && <b>{title}</b>}{rows.map((r) => <div key={r.label}><span>{r.label}</span><i><u style={{ width: `${max(1, (abs(r.v) / m) * 100)}%`, background: col(r.colour) }} /></i><em>{fmt(r.v, q)}{r.note && <small> {r.note}</small>}</em></div>)}</div>;
}

export function ForceArrows({ c }: P): ReactNode {
  const F = c.snap ? c.now.thrust : c.sa.clusterThrust, W = c.snap ? c.now.mass * c.now.g : c.sa.massAtIgnition * c.g, D = c.snap ? c.now.drag : 0; const m = max(F, W, D, 1); const L = (x: number): number => max(4, (x / m) * 62);
  const arrow = (x: number, y: number, len: number, up: boolean, k: ColourKey): ReactNode => { const s = up ? -1 : 1; return <path d={`M${x - 3.500} ${y}V${y + s * (len - 9)}H${x - 9}L${x} ${y + s * len}L${x + 9} ${y + s * (len - 9)}H${x + 3.500}V${y}Z`} fill={col(k)} />; };
  return <svg viewBox="0 0 320 170" className="eq-svg" role="img" aria-label={`Thrust ${fmt(F, 'force')} up, weight ${fmt(W, 'force')} down`}>
    <g transform="translate(138 32)"><RocketProfile design={c.design} width={44} height={106} fat={1.300} /></g>
    {arrow(120, 86, L(F), true, 'thrust')}<text x="104" y={86 - L(F) / 2} textAnchor="end">Thrust</text><text x="104" y={102 - L(F) / 2} textAnchor="end" className="v">{fmt(F, 'force')}</text>
    {arrow(200, 86, L(W), false, 'weight')}<text x="216" y={92 + min(50, L(W) / 2)}>Weight</text><text x="216" y={108 + min(50, L(W) / 2)} className="v">{fmt(W, 'force')}</text>
    {D > 0.01 * m && <>{arrow(200, 72, L(D), false, 'drag')}<text x="216" y={52}>Drag</text><text x="216" y={68} className="v">{fmt(D, 'force')}</text></>}
  </svg>;
}

export const GravityFade = ({ c }: P): ReactNode => { const R = c.site.radius; const top = c.site.body === 'earth' ? 4e5 : R * 0.200; const h = c.snap?.altitude ?? 0; return <Curve title="Gravity against height" f={(x) => c.site.g0 * (R / (R + x)) ** 2} a={0} b={max(top, h * 1.200)} x={h} xq="altitude" yq="accel" label="g" colour="weight" />; };

export function ThrustCurve({ c }: P): ReactNode {
  const s = useMemo<Series[]>(() => [{ id: 't', label: 'Thrust', x: c.motor.t, y: c.motor.thrust, colour: col('thrust'), area: true }], [c.motor]);
  return <LineChart title="Thrust while it burns" series={s} yQuantity="force" height={158} table={false} refLines={[{ y: c.motor.avgThrust, label: 'average' }]} />;
}
export function RocketEquation({ c }: P): ReactNode {
  const ve = c.motor.isp * 9.80665; const k = 1 - c.sa.massAtBurnout / c.sa.massAtIgnition;
  return <Curve title="Speed gained against how much of it is propellant" f={(x) => -ve * log(1 - x)} a={0} b={0.950} x={k} xq="percent" yq="speed" label="Δv" colour="velocity" />;
}
export function BurnRate({ c }: P): ReactNode {
  const s = useMemo<Series[]>(() => (['sugar', 'apcp', 'apcpHot'] as const).map((id, i) => { const p = PROPELLANTS[id], x: number[] = [], y: number[] = []; for (let k = 1; k <= 40; k++) { x.push(k * 0.250e6); y.push(p.a * (k * 0.250) ** p.n); } return { id, label: p.name, x, y, colour: [col('velocity'), col('thrust'), col('weight')][i], dash: i === 1 }; }), []);
  const p = PROPELLANTS[c.st.motor.propellant];
  return <LineChart title="Burn rate against pressure" series={s} xQuantity="pressure" yQuantity="burnrate" height={168} table={false} point={{ x: min(c.motor.peakPressure, 1e7), y: p.a * (min(c.motor.peakPressure, 1e7) / 1e6) ** p.n, label: 'You' }} />;
}
export function PressureKn({ c }: P): ReactNode {
  const p = PROPELLANTS[c.st.motor.propellant]; const f = (k: number): number => 1e6 * ((p.density * p.a * p.cstar * p.efficiency * k) / 1e6) ** (1 / (1 - p.n)); const b = max(c.motor.knMax * 1.500, 60);
  return <Curve title="Pressure against Kn" f={f} a={1} b={b} x={c.motor.knMax} xq="number" yq="pressure" label="Pressure" colour="pressure" refLine={c.motor.burstPressure < f(b) * 1.300 ? { y: c.motor.burstPressure, label: 'bursts at', tone: 'bad' } : undefined} />;
}
export function NozzlePlume({ c }: P): ReactNode {
  const [h, setH] = useState(0); const a = c.site.atmosphere; const H = a ? (a.R * a.T0) / c.site.g0 : 1; const pa = a ? c.air.pressure * exp(-h / H) : 0; const k = pa > 0 ? c.motor.exitPressure / pa : 9;
  const e = min(30, 10 * sqrt(c.st.motor.expansion / 3)); const w = max(-e * 0.450, min(46, (log(max(0.050, k)) / log(3)) * 15)); const y = (s: number, q: number): string => `${60 + s * q}`;
  const word = !a ? 'No air at all: the plume balloons out' : k > 1.400 ? 'Leaves too squashed: it billows outside the bell' : k < 0.700 ? 'Air pinches the jet: the bell is too big here' : 'Matched: a neat straight jet';
  return <div className="eq-stack"><svg viewBox="0 0 320 120" className="eq-svg" role="img" aria-label={word}>
    <path d={`M118 ${y(-1, e)}C160 ${y(-1, e + w)} 220 ${y(-1, e + w * 1.500)} 306 ${y(-1, e + w * 1.700)}V${y(1, e + w * 1.700)}C220 ${y(1, e + w * 1.500)} 160 ${y(1, e + w)} 118 ${y(1, e)}Z`} fill="#ff5a1f" opacity=".25" /><path d={`M118 ${y(-1, e * 0.600)}C170 ${y(-1, (e + w) * 0.550)} 220 ${y(-1, (e + w) * 0.350)} 280 60C220 ${y(1, (e + w) * 0.350)} 170 ${y(1, (e + w) * 0.550)} 118 ${y(1, e * 0.600)}Z`} fill="#ffc61a" />
    <path d={`M10 26H52C64 26 66 50 74 50C88 50 100 ${y(-1, e)} 118 ${y(-1, e)}V${y(-1, e + 7)}H${100}C88 ${y(-1, e + 7)} 84 40 74 40L64 16H10Z M10 94H52C64 94 66 70 74 70C88 70 100 ${y(1, e)} 118 ${y(1, e)}V${y(1, e + 7)}H100C88 ${y(1, e + 7)} 84 80 74 80L64 104H10Z`} fill="#4a5878" /><path d="M10 26H52C64 26 66 50 74 50V70C66 70 64 94 52 94H10Z" fill="#ff8a4a" opacity=".5" /></svg>
    <p className="eq-cap">{word}.</p>{a && <Slider label="Pretend you are at" quantity="altitude" value={h} min={0} max={30000} onChange={setH} />}</div>;
}
export function Hoop({ c, r }: P): ReactNode {
  const y = MATERIALS[c.st.motor.casing].yield; const k = min(1.150, r / y); const R = 44, t = max(3, min(18, (c.st.motor.casingWall / (c.st.motor.diameter / 2)) * R)); const tone = k > 1 ? '#c0164a' : k > 0.750 ? '#d98500' : '#17a865';
  return <svg viewBox="0 0 320 130" className="eq-svg" role="img" aria-label={`Stress is ${num(k * 100, 0)}% of what the casing can take`}><circle cx="70" cy="65" r={R + t / 2} fill="#ffe0cf" stroke="#4a5878" strokeWidth={t} />{Array.from({ length: 8 }, (_, i) => <path key={i} transform={`rotate(${i * 45} 70 65)`} d="M70 53V36M65 42L70 35.500L75 42" stroke="#9a1579" strokeWidth="2.500" fill="none" strokeLinecap="round" strokeLinejoin="round" />)}
    <text x="146" y="42">Stress against strength</text><rect x="146" y="54" width="150" height="14" rx="7" fill="#e4eaf4" /><rect x="146" y="54" width={max(8, min(150, k * 130))} height="14" rx="7" fill={tone} /><path d="M276 48V74" stroke="#14213d" strokeWidth="2" /><text x="276" y="90" textAnchor="middle">splits</text><text x="146" y="92" className="v">{num((r / y) * 100, 0)}%</text></svg>;
}
export const DragSpeed = ({ c }: P): ReactNode => { const top = max(c.analysis.predicted.maxSpeed, c.now.v) * 1.250 || 10; const f = (v: number): number => 0.5 * c.now.rho * v * v * c.area * interp(c.analysis.cdCurve.mach, c.analysis.cdCurve.cd, v / c.now.sound); return c.now.rho > 0 ? <Curve title="Drag against speed" f={f} a={0} b={top} x={c.now.v} xq="speed" yq="force" label="Drag" colour="drag" /> : null; };
export function CdMach({ c }: P): ReactNode {
  const k = c.analysis.cdCurve; const M = c.now.sound > 0 ? c.now.v / c.now.sound : 0; const s = useMemo<Series[]>(() => [{ id: 'cd', label: 'Drag coefficient', x: k.mach, y: k.cd, colour: col('drag') }], [k]); if (!k.mach.length) return null;
  return <LineChart title="Drag coefficient against Mach number" series={s} xQuantity="number" xLabel="Mach" yQuantity="ratio" height={164} table={false} events={k.mach[k.mach.length - 1] > 1 ? [{ x: 1, label: 'speed of sound' }] : []} point={{ x: M, y: interp(k.mach, k.cd, M), label: 'You' }} />;
}
export const SoundTemp = ({ c }: P): ReactNode => { const a = c.site.atmosphere; return a ? <Curve title="Speed of sound against temperature" f={(T) => sqrt(a.gamma * a.R * T)} a={a.model === 'mars' ? 150 : 213} b={323} x={c.now.temperature} xq="temperature" yq="speed" label="Sound" colour="velocity" /> : null; };
export const DensityHeight = ({ c, v }: P): ReactNode => (v.H ? <Curve title="Air density against height" f={(h) => v.r0 * exp(-h / v.H)} a={0} b={max(12000, v.h * 1.200)} x={v.h} xq="altitude" yq="density" label="Density" colour="size" here={c.snap ? 'You' : 'Top of flight'} /> : null);

/** the rocket pivots on its balance point while the breeze leans on the pressure point */
export function SeeSaw({ c }: P): ReactNode {
  const reduced = useGame((s) => s.settings.reducedMotion); const [push, setPush] = useState(0); const [a, setA] = useState(0); const cg = c.snap?.cg ?? c.sa.cg, cp = c.snap?.cp ?? c.sa.cp, L = c.sa.length; const design = c.stage ? { ...c.design, stages: c.design.stages.slice(c.stage) } : c.design; const S = (cg - cp) / c.sa.refDiameter;
  useEffect(() => {
    if (!push) return; let id = 0, th = 0.350, w = 0, last = performance.now(); if (reduced) { setA(S > 0 ? 0 : 1.300); return; }
    const f = (t: number): void => { const dt = min(0.030, (t - last) / 1000); last = t; const k = max(-26, min(60, S * 22)); w += (-k * th - 2.600 * w) * dt; th += w * dt; if (abs(th) > 1.450) { th = Math.sign(th) * 1.450; w = 0; } setA(th); if (abs(th) > 0.003 && abs(th) < 1.440 || abs(w) > 0.020) id = requestAnimationFrame(f); else if (abs(th) <= 0.003) setA(0); };
    id = requestAnimationFrame(f); return () => cancelAnimationFrame(id);
  }, [push]); // eslint-disable-line react-hooks/exhaustive-deps
  const W = 270, x0 = 25, X = (m: number): number => x0 + (m / L) * W; const gx = X(cg), px = X(cp);
  return <div className="eq-stack"><svg viewBox="0 0 320 132" className="eq-svg" role="img" aria-label={`Balance point ${fmt(cg, 'length')} and pressure point ${fmt(cp, 'length')} from the tail`}>
    <path d={`M${gx} 78l-13 24h26z`} fill="#c3cde0" /><path d={`M${gx - 40} 102.500h80`} stroke="#c3cde0" strokeWidth="3" strokeLinecap="round" />
    <g transform={`rotate(${(-a * 180) / PI} ${gx} 66)`}><g transform={`translate(${x0 - 0.025 * W} 36)`}><RocketProfile design={design} width={1.07 * W} height={60} horizontal fat={min(1.6, (0.086 * L) / rocketLayout(design).finSpan)} /></g>
      <circle cx={gx} cy="66" r="8" fill="#fff" stroke="#14213d" strokeWidth="2" /><path d={`M${gx} 66V58A8 8 0 01${gx + 8} 66ZM${gx} 66V74A8 8 0 01${gx - 8} 66Z`} fill="#14213d" /><circle cx={px} cy="66" r="7" fill="#e5295f" stroke="#fff" strokeWidth="2.500" /></g>
    <text x={gx} y="122" textAnchor="middle">Balance</text><text x={max(58, min(262, px))} y="20" textAnchor="middle" style={{ fill: ink('drag') }}>Air pushes here</text><path d={`M${px} 26V52M${px - 5} 46L${px} 53L${px + 5} 46`} stroke="#e5295f" strokeWidth="2.500" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
    <button type="button" className="ak-btn ak-btn-secondary ak-btn-s" onClick={() => setPush((n) => n + 1)}>Give it a nudge</button></div>;
}
export const Flutter = ({ c, v }: P): ReactNode => { const f = c.st.fins; if (!f || !v.t) return null; const k = (v.G ? sqrt(v.G / ((1.337 * v.AR ** 3 * v.P * (v.l + 1)) / (2 * (v.AR + 2)))) : 0) * v.c; return <Curve title="Safe speed against fin thickness" f={(t) => k * (t / f.rootChord) ** 1.500} a={0} b={max(0.006, f.thickness * 2)} x={f.thickness} xq="small" yq="speed" label="Flutter speed" colour="velocity" refLine={{ y: c.analysis.predicted.maxSpeed, label: 'your top speed' }} />; };
export function InertiaBars({ c }: P): ReactNode {
  const rows = [...c.analysis.masses].map((m) => ({ label: m.label, v: m.mass * (m.cg - c.sa.cg) ** 2 })).sort((a, b) => b.v - a.v).slice(0, 5); const t = c.analysis.masses.reduce((s, m) => s + m.mass * (m.cg - c.sa.cg) ** 2, 0) || 1;
  return <Bars title="Who makes it hard to turn" q="percent" rows={rows.map((r) => ({ label: r.label, v: r.v / t, colour: 'mass' as const }))} />;
}
export const RailSpeed = ({ c, v, r }: P): ReactNode => (v.a ? <Curve title="Speed against rail length" f={(L) => sqrt(2 * v.a * L)} a={0} b={max(10, c.launch.railLength * 1.300)} x={c.launch.railLength} xq="length" yq="speed" label="Speed" colour="velocity" refLine={r < 60 ? { y: 15, label: 'fins start to steer near' } : undefined} /> : null);
export const ChuteSpeed = ({ c, v }: P): ReactNode => { const d = (c.design.recovery.main ?? c.design.recovery.drogue)?.diameter; if (!d || !v.rho) return null; return <Curve title="Landing speed against canopy width" f={(x) => sqrt((2 * v.m * v.g) / (v.rho * v.Cd * (PI / 4) * x * x))} a={max(0.150, d * 0.300)} b={d * 2.500} x={d} xq="length" yq="speed" label="Landing speed" colour="velocity" />; };
export function EnergyBars({ c }: P): ReactNode {
  const m = c.snap ? c.now.mass : c.analysis.stages[c.analysis.stages.length - 1].massAtBurnout; const v = c.now.v, h = max(0, c.snap ? c.snap.altitude : c.flight?.summary.apogee ?? c.analysis.predicted.apogee);
  return <Bars q="energy" rows={[{ label: c.snap ? 'Movement' : 'Movement, at top speed', v: 0.5 * m * v * v, colour: 'velocity' }, { label: c.snap ? 'Height' : 'Height, at the top', v: m * c.g * h, colour: 'altitude' }]} />;
}
export function Drift({ c, r }: P): ReactNode {
  const w = c.launch.weather.windSpeed; const x = min(250, 40 + r / 6); return <svg viewBox="0 0 320 126" className="eq-svg" role="img" aria-label={`Drifts about ${fmt(r, 'altitude')}`}><path d="M0 112H320" stroke="#17a865" strokeWidth="4" /><path d={`M30 110Q30 20 44 16Q60 14 ${x + 30} 104`} fill="none" stroke="#8b98b3" strokeWidth="2" strokeDasharray="5 5" /><g transform={`translate(${(44 + x) / 2 + 8} 38)`}><path d="M-19 0A19 16 0 0119 0Q9.500 -5 0 0Q-9.500 -5 -19 0Z" fill="#ff5a1f" /><path d="M-19 0L0 24L19 0" fill="none" stroke="#14213d" strokeWidth="1.200" /><rect x="-3" y="22" width="6" height="18" rx="3" fill="#14213d" /></g>{[0, 1, 2].map((i) => <path key={i} d={`M${190 + i * 8} ${24 + i * 14}h${14 + w * 4}m-6 -5l6 5l-6 5`} stroke="#1f8fff" strokeWidth="2.500" fill="none" strokeLinecap="round" strokeLinejoin="round" />)}<path d="M27 111V80M24 80h6" stroke="#14213d" strokeWidth="3" strokeLinecap="round" /><text x={min(286, x + 40)} y="88" className="v" textAnchor="middle">{fmt(r, 'altitude')}</text></svg>;
}
export function VelocityBudget({ c, r }: P): ReactNode {
  const s = c.flight?.summary; const top = s?.maxSpeed ?? c.analysis.predicted.maxSpeed, ideal = s?.idealDeltaV || c.analysis.totalDeltaV, g = s?.gravityLoss ?? r; const d = s?.dragLoss ?? max(0, ideal - top - g);
  return <Bars title={`Where ${fmt(ideal, 'speed')} goes`} q="speed" rows={[{ label: 'Kept as speed', v: top, colour: 'velocity' }, { label: 'Lost to drag', v: d, colour: 'drag' }, { label: 'Lost to gravity', v: g, colour: 'weight' }]} />;
}
export function PidResponse({ c }: P): ReactNode {
  const k0 = c.design.control; const s = useMemo<Series[]>(() => { const t: number[] = [], y: number[] = []; let e = 5, w = 0, I = 0; const lim = max(1, (k0.maxAngle * 180) / PI); for (let i = 0; i <= 400; i++) { const T = i * 0.010; t.push(T); y.push(e); const u = max(-lim, min(lim, k0.kp * e + k0.ki * I + k0.kd * w)); I += e * 0.010; w += -u * 22 * 0.010 - w * 0.400 * 0.010; e += w * 0.010; e = max(-40, min(40, e)); } return [{ id: 'e', label: 'Tilt', x: t, y: y.map((d) => (d * PI) / 180), colour: col('thrust') }]; }, [k0.kp, k0.ki, k0.kd, k0.maxAngle]);
  return <LineChart title="A 5° knock, put right by your settings" series={s} yQuantity="angle" height={158} table={false} />;
}
export function FallRace(): ReactNode {
  const [t, setT] = useState(0); const [run, setRun] = useState(0); useEffect(() => { if (!run) return; let id = 0; const t0 = performance.now(); const f = (n: number): void => { const s = (n - t0) / 1000; setT(s); if (s < 3.700) id = requestAnimationFrame(f); }; id = requestAnimationFrame(f); return () => cancelAnimationFrame(id); }, [run]);
  const T = run ? t : 0; const places: [string, number, string][] = [['Earth', 9.807, '#1f8fff'], ['Mars', 3.721, '#d9400b'], ['Moon', 1.620, '#8b98b3']];
  return <div className="eq-stack"><svg viewBox="0 0 320 130" className="eq-svg" role="img" aria-label="The same 10 m drop on Earth, Mars and the Moon">{places.map(([n, g, k], i) => { const x = 60 + i * 100, land = sqrt(20 / g), y = 12 + min(1, (0.5 * g * T * T) / 10) * 82; return <g key={n}><path d={`M${x - 32} 104h64`} stroke={k} strokeWidth="4" strokeLinecap="round" /><circle cx={x} cy={y} r="8" fill="#ff5a1f" /><text x={x} y="124" textAnchor="middle">{n} {T >= land || !run ? `${num(land, 1)} s` : `${num(T, 1)} s`}</text></g>; })}</svg><button type="button" className="ak-btn ak-btn-secondary ak-btn-s" onClick={() => setRun((n) => n + 1)}>Drop them from 10 m</button></div>;
}
export const EscapeBars = ({ c }: P): ReactNode => <Bars q="speed" rows={[{ label: 'Your rocket has', v: c.analysis.totalDeltaV, colour: 'thrust' }, { label: 'Moon needs', v: 2376, colour: 'time' }, { label: 'Mars needs', v: 5027, colour: 'time' }, { label: 'Earth needs', v: 11186, colour: 'time' }]} />;
