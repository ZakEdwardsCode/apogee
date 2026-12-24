import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { emit, makeLaunch, set, useGame } from '@/core/store';
import { SITES, SITE_LIST } from '@/core/sites';
import type { DesignAnalysis, LaunchConfig, SiteId, Weather } from '@/core/types';
import { analyseDesign } from '@/sim/analyse';
import { airAt } from '@/sim/atmosphere';
import { MissionPicker, MissionChip } from '@/ui/missions';
import { Button, Card, EquationToggle, Icon, IconButton, Slider, Stat, compass, cx, hourText, uiSound, useFormat, useMedia } from '@/ui/kit';
import { Scene } from './scenes';
import './site.css';

const change = (fn: (l: LaunchConfig) => void): void => set((s) => { const launch = structuredClone(s.launch); fn(launch); return { launch }; });
const weather = (p: Partial<Weather>): void => change((l) => { Object.assign(l.weather, p); });
function chooseSite(id: SiteId): void { const { launch } = useGame.getState(); if (launch.site === id) return; uiSound('snap'); set({ launch: { ...makeLaunch(id), railLength: launch.railLength, tilt: launch.tilt, seed: launch.seed } }); }

/** predicted flights at every site; the chosen one uses the real weather settings */
function useForecast(): Partial<Record<SiteId, DesignAnalysis>> {
  const d = useGame((s) => s.design), launch = useGame((s) => s.launch); const [out, setOut] = useState<Partial<Record<SiteId, DesignAnalysis>>>({}); const all = useRef<{ d: unknown; rail: number; r: Partial<Record<SiteId, DesignAnalysis>> }>({ d: null, rail: 0, r: {} });
  useEffect(() => {
    let i = 0, t = 0; const fresh = all.current.d !== d || all.current.rail !== launch.railLength; if (fresh) all.current = { d, rail: launch.railLength, r: {} };
    const ids = [launch.site, ...SITE_LIST.map((s) => s.id).filter((s) => s !== launch.site)];
    const next = (): void => { const id = ids[i++]; if (!id) return; if (id === launch.site || !all.current.r[id]) { try { all.current.r[id] = analyseDesign(d, id === launch.site ? launch : { ...makeLaunch(id), railLength: launch.railLength }); } catch { /* skip */ } setOut({ ...all.current.r }); } t = window.setTimeout(next, 0); };
    t = window.setTimeout(next, 90); return () => clearTimeout(t);
  }, [d, launch]);
  return out;
}

/** drag the arrow round the dial to set where the wind comes from */
function WindRose({ from, speed, max, onChange }: { from: number; speed: number; max: number; onChange: (a: number) => void }): ReactNode {
  const ref = useRef<SVGSVGElement>(null); const on = useRef(false); const deg = (((from * 180) / Math.PI) % 360 + 360) % 360;
  const at = (e: PointerEvent): void => { const r = ref.current!.getBoundingClientRect(); const a = Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))); onChange(((Math.round((a * 180) / Math.PI / 5) * 5 + 360) % 360) * (Math.PI / 180)); };
  const key = (e: KeyboardEvent): void => { const s = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key]; if (!s) return; e.preventDefault(); onChange(((deg + s + 360) % 360) * (Math.PI / 180)); };
  const k = max > 0 ? speed / max : 0; return <div className="si-rose"><svg ref={ref} viewBox="0 0 160 160" role="slider" tabIndex={0} aria-label="Wind direction" aria-valuemin={0} aria-valuemax={355} aria-valuenow={Math.round(deg)} aria-valuetext={`from the ${compass(from)}`} onKeyDown={key}
    onPointerDown={(e) => { on.current = true; e.currentTarget.setPointerCapture(e.pointerId); at(e); }} onPointerMove={(e) => { if (on.current) at(e); }} onPointerUp={() => { on.current = false; uiSound('snap'); }}>
    <circle cx="80" cy="80" r="62" fill="#f1f5fb" stroke="#c3cfe3" strokeWidth="2" />{Array.from({ length: 24 }, (_, i) => <path key={i} d={`M80 ${i % 6 ? 23 : 21}V${i % 2 ? 26 : 30}`} transform={`rotate(${i * 15} 80 80)`} stroke="#8b98b3" strokeWidth={i % 6 ? 1.200 : 2.400} />)}
    {([['N', 80, 12], ['E', 151, 85], ['S', 80, 158], ['W', 9, 85]] as const).map(([t, x, y]) => <text key={t} x={x} y={y} textAnchor="middle">{t}</text>)}
    <g transform={`rotate(${deg} 80 80)`}><path d={`M80 24V${70 - (1 - k) * 14}`} stroke="#1f8fff" strokeWidth={4 + k * 9} strokeLinecap="round" /><path d={`M${80 - 11 - k * 5} ${64 - (1 - k) * 14}L80 ${82 - (1 - k) * 10}L${80 + 11 + k * 5} ${64 - (1 - k) * 14}Z`} fill="#1f8fff" stroke="#1f8fff" strokeWidth="3" strokeLinejoin="round" /><circle cx="80" cy="22" r="9" fill="#fff" stroke="#1f8fff" strokeWidth="4" /></g>
    <circle cx="80" cy="96" r="4" fill="#ff5a1f" opacity="0" /></svg><p>From the <b>{compass(from)}</b></p></div>;
}
const BEAUFORT: [number, string][] = [[0.5, 'Dead calm'], [3.4, 'A light breeze'], [5.5, 'Leaves and flags moving'], [8, 'Hats need holding'], [10.8, 'Too windy for most clubs'], [99, 'A silly day to fly']];

function Versus({ label, k, zero, note }: { label: string; k: number; zero?: string; note: string }): ReactNode {
  return <div className="si-vs"><span>{label}</span><b>{k <= 0 ? zero : k < 0.1 ? `${(k * 100).toFixed(1)}%` : `${Math.round(k * 100)}%`}</b><i aria-hidden="true"><u style={{ width: `${Math.max(k > 0 ? 1.5 : 0, Math.min(100, k * 100))}%` }} /></i><small>{note}</small></div>;
}

/** how high you would jump: gravity you can feel */
function Jump({ g, name }: { g: number; name: string }): ReactNode {
  const F = useFormat(); const h = (0.45 * 9.807) / g; const px = (m: number): number => m * 20; const who = (x: number, m: number, on: boolean): ReactNode => <g transform={`translate(${x} ${96 - px(m)})`} stroke={on ? '#ff5a1f' : '#8b98b3'} strokeWidth="4.500" strokeLinecap="round" strokeLinejoin="round" fill="none" style={{ transition: 'transform .4s cubic-bezier(.2,.8,.2,1)' }}><circle cy="-34" r="4.500" fill={on ? '#ff5a1f' : '#8b98b3'} stroke="none" /><path d="M0-26V-14M-9-34L0-24L9-34M0-14L-6-6L-3 0M0-14L6-7L8 0" /></g>;
  return <figure className="si-jump"><svg viewBox="0 0 280 106" role="img" aria-label={`The same jump reaches ${F(h, 'length').text} here`}><path d="M6 99H274" stroke="#c3cfe3" strokeWidth="4" strokeLinecap="round" />{who(76, 0.45, false)}{who(170, h, true)}<path d={`M196 96V${96 - px(h)}M191 96h10M191 ${96 - px(h)}h10`} stroke="#14213d" strokeWidth="1.600" /><text x="206" y={101 - px(h) / 2}>{F(h, 'altitude', { dp: 2 }).text}</text></svg><figcaption>A good jump at home, and the same jump here.</figcaption></figure>;
}

export function SiteScreen(): ReactNode {
  const launch = useGame((s) => s.launch), name = useGame((s) => s.design.name), mission = useGame((s) => s.missionId); const f = useForecast(); const F = useFormat(); const phone = useMedia('(max-width: 760px), (max-height: 500px)'); const site = SITES[launch.site], W = launch.weather; const a = f[launch.site]; const here = airAt(launch.site, 0, 0), ref = airAt('coast', 0, 0);
  const g = site.g0 / SITES.coast.g0, air = here.density / ref.density; const airy = !!site.atmosphere; const home = f.coast?.predicted.apogee; const ratio = a && home && launch.site !== 'coast' ? a.predicted.apogee / home : null; const wind = useMemo(() => BEAUFORT.find((b) => W.windSpeed <= b[0])![1], [W.windSpeed]); const bad = a?.warnings.find((w) => w.level === 'danger') ?? a?.warnings.find((w) => ['chutesUseless', 'noControl', 'railSlow'].includes(w.code));
  return (
    <div className="ak-root si-root"><div className="si-page ak-scroll">
      <header className="si-head"><IconButton icon="left" label="Back to the workshop" onClick={() => emit('go', { phase: 'workshop' })} /><h1 className="ak-card">Where shall we fly {name}?</h1><div className="ak-card si-fx"><EquationToggle /></div></header>
      <div className="si-sites" role="radiogroup" aria-label="Launch site" onKeyDown={(e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const i = (SITE_LIST.findIndex((s) => s.id === launch.site) + d + 5) % 5; chooseSite(SITE_LIST[i].id); (e.currentTarget.children[i] as HTMLElement).focus(); }}>
        {SITE_LIST.map((s) => { const on = s.id === launch.site; const p = f[s.id]?.predicted; return <button key={s.id} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} className={cx('ak-card si-site', on && 'is-on')} onClick={() => chooseSite(s.id)}><Scene id={s.id} /><span className="si-site-t"><b>{s.name}</b><span>{s.tagline}</span></span><em>{p ? (p.outcome === 'padFailure' ? 'Will not lift off' : p.outcome === 'escaped' ? 'Never comes back' : F(p.apogee, 'altitude').text) : '…'}</em>{on && <i className="si-tick"><Icon name="check" size={18} /></i>}</button>; })}
      </div>
      <div className="si-cols">
        <Card title={`What is different at ${site.name}`}><p className="si-lesson">{site.lesson}</p>
          <div className="si-vsl"><Versus label="Gravity" k={g} note={`${F(site.g0, 'accel').text}. ${g > 0.99 ? 'The usual pull.' : `A 1 kg bag feels like ${F(g, 'mass').text}.`}`} /><Versus label="Air" k={air} zero="None" note={!airy ? 'No drag, no lift, nothing to steer against.' : launch.site === 'coast' ? 'As thick as it gets here.' : 'Compared with Pelican Key at sea level.'} /></div><Jump g={site.g0} name={site.name} /></Card>
        <Card title="Weather and time">{airy ? <div className="si-wx"><WindRose from={W.windFrom} speed={W.windSpeed} max={site.windRange[1]} onChange={(windFrom) => weather({ windFrom })} /><div>
            <Slider id="launch.wind" label="Wind" quantity="speed" value={W.windSpeed} min={site.windRange[0]} max={site.windRange[1]} step={0.1} onChange={(windSpeed) => weather({ windSpeed })} eq="windDrift" hint={`${wind}.`} /><Slider id="launch.gust" label="Gustiness" quantity="percent" dp={0} step={0.01} value={W.gust} min={0} max={1} onChange={(gust) => weather({ gust })} /></div></div> : <p className="si-none"><Icon name="wind" />No weather. There has not been a breeze here for four billion years.</p>}
          <div className="si-two">{airy && <Slider id="launch.temperature" label="Warmer or colder" quantity="tempDelta" dp={0} step={1} value={W.temperature} min={-20} max={20} onChange={(temperature) => weather({ temperature })} eq="soundSpeed" />}<Slider label="Time of day" quantity="hour" display={hourText} value={launch.timeOfDay} min={0} max={24} step={0.25} onChange={(v) => change((l) => { l.timeOfDay = v; })} /><Slider id="launch.railLength" label="Rail length" quantity="length" value={launch.railLength} min={1} max={12} step={0.1} onChange={(v) => change((l) => { l.railLength = v; })} eq="railExit" hint={airy && a ? `Leaves it at ${F(a.railExitVelocity, 'speed').text}.` : undefined} /></div></Card>
        <Card title="Mission" className="si-mission"><div className="si-mlist ak-scroll"><MissionPicker /></div></Card>
      </div></div>
      <footer className="ak-card si-foot"><Stat label={`Should reach at ${site.name}`} quantity="altitude" value={a?.predicted.apogee} eq="coastHeight" size={phone ? 'm' : 'l'} />
        {!phone && <><p className="si-cmp">{ratio === null ? 'Every other site is compared with this one.' : ratio > 1.03 ? <><b>{ratio >= 10 ? Math.round(ratio) : ratio.toFixed(1)} times</b> what it manages at Pelican Key.</> : ratio < 0.97 ? <><b>{Math.round(ratio * 100)}%</b> of what it manages at Pelican Key.</> : 'About the same as Pelican Key.'}</p>{bad ? <p className={cx('si-warn', bad.level === 'danger' && 'is-bad')}><Icon name={bad.level === 'danger' ? 'danger' : 'warning'} /><span>{bad.text}</span></p> : airy && <Stat label="Expect to walk" quantity="altitude" value={a?.predicted.drift} eq="windDrift" />}</>}
        {mission && !phone && <MissionChip />}
        <Button variant="primary" size="l" iconRight="walk" onClick={() => emit('go', { phase: 'field' })}>Head out</Button></footer>
    </div>
  );
}
