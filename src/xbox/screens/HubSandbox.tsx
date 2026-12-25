/** The sandbox: any place, any weather, any time of day. The world behind changes as you move the sliders. */
import { useState, type ReactNode } from 'react';
import { useCareer } from '@/career/state';
import { SITES, SITE_LIST } from '@/core/sites';
import { emit, get, makeLaunch, set, useGame } from '@/core/store';
import type { LaunchConfig, SiteId } from '@/core/types';
import { airAt } from '@/sim/atmosphere';
import { chooseMission } from '@/ui/missions/MissionPicker';
import { missionById, MISSIONS, type Mission } from '@/ui/missions/missions';
import { useProgress } from '@/ui/missions/progress';
import { Icon, compass, cx, hourText, uiSound, useFormat } from '@/ui/kit';
import { Scene } from '@/ui/site/scenes';
import { Hints } from '../Glyph';
import { Layer } from '../Layer';
import { usePad } from '../pad';
import { Range, toSandbox, Won } from './HubParts';

const change = (fn: (l: LaunchConfig) => void): void => set((s) => { const launch = structuredClone(s.launch); fn(launch); return { launch }; });
const pc = (v: number): string => `${Math.round(v * 100)}%`, DEG = Math.PI / 180;
function choose(id: SiteId): void { const { launch } = get(); if (launch.site === id) return; uiSound('snap'); set({ launch: { ...makeLaunch(id), railLength: launch.railLength, tilt: launch.tilt, seed: launch.seed } }); }
export function SandboxTab(): ReactNode {
  const on = useCareer((c) => c.on), company = useCareer((c) => c.company); if (!on) return <Bench />;
  return <div className="xh-page xh-lead"><div className="xh-card"><h1>The sandbox</h1><p>Every part unlocked, all five places, any weather and any time of day. Nothing costs anything. {company} waits exactly as you left it.</p></div><div className="xh-acts"><button type="button" className="is-go" onClick={() => { uiSound('success'); toSandbox(); }}>Open the sandbox</button></div></div>;
}
function Bench(): ReactNode {
  const l = useGame((s) => s.launch), a = useGame((s) => s.analysis), m = missionById(useGame((s) => s.missionId)), F = useFormat(), [list, setList] = useState(false), S = SITES[l.site], W = l.weather, airy = !!S.atmosphere, g = S.g0 / SITES.coast.g0, air = airAt(l.site, 0, 0).density / airAt('coast', 0, 0).density, bad = a?.warnings.find((w) => w.level === 'danger');
  usePad({ x: () => { uiSound('open'); emit('go', { phase: 'field' }); }, y: () => { uiSound('open'); emit('go', { phase: 'workshop' }); } }, !list);
  return <><div className="xh-page xw"><div className="xh-split"><div className="xh-card" key={l.site}><small>{S.tagline}</small><h1>{S.name}</h1><p>{S.lesson}</p><div className="xw-facts"><div><small>Gravity</small><b>{pc(g)}</b></div><div><small>Air</small><b>{air <= 0 ? 'None' : air < 0.1 ? `${(air * 100).toFixed(1)}%` : pc(air)}</b></div><div><small>Should reach</small><b>{F(a?.predicted.apogee, 'altitude').text}</b></div></div>{bad && <p className="xc-warn"><Icon name="warning" size={26} />{bad.text}</p>}</div>
      <div className="xw-dials"><Range label="Time of day" value={l.timeOfDay} text={hourText(l.timeOfDay)} min={0} max={24} step={0.25} onChange={(v) => change((q) => { q.timeOfDay = v; })} />
        {airy && <><Range label="Wind" value={W.windSpeed} text={F(W.windSpeed, 'speed').text} min={S.windRange[0]} max={S.windRange[1]} step={0.1} onChange={(v) => change((q) => { q.weather.windSpeed = v; })} /><Range label="Wind from" value={Math.round(((W.windFrom / DEG) % 360 + 360) % 360)} text={compass(W.windFrom)} min={0} max={355} step={5} onChange={(v) => change((q) => { q.weather.windFrom = v * DEG; })} /><Range label="Gustiness" value={W.gust} text={pc(W.gust)} min={0} max={1} step={0.01} onChange={(v) => change((q) => { q.weather.gust = v; })} /><Range label="Warmer or colder" value={W.temperature} text={F(W.temperature, 'tempDelta', { signed: true, dp: 0 }).text} min={-20} max={20} step={1} onChange={(v) => change((q) => { q.weather.temperature = v; })} /></>}
        <Range label="Rail length" value={l.railLength} text={F(l.railLength, 'length').text} min={1} max={12} step={0.1} onChange={(v) => change((q) => { q.railLength = v; })} />
        <button type="button" className="xh-row xw-mis" onClick={() => { uiSound('open'); setList(true); }}><span>Mission</span><b>{m?.title ?? 'Free flight'}</b></button></div></div>
    <div className="xw-sites" role="radiogroup" aria-label="Launch site">{SITE_LIST.map((s) => <button key={s.id} type="button" role="radio" aria-checked={s.id === l.site} data-first={s.id === l.site || undefined} className={cx(s.id === l.site && 'is-on')} onClick={() => choose(s.id)}><Scene id={s.id} /><b>{s.name}</b></button>)}</div></div>
    {list && <Missions onClose={() => setList(false)} />}</>;
}
function Missions({ onClose }: { onClose: () => void }): ReactNode {
  const now = useGame((s) => s.missionId), p = useProgress(), [m, setM] = useState<Mission | null>(missionById(now)), pick = (x: Mission | null): void => { uiSound('snap'); chooseMission(x); onClose(); };
  return <Layer className="xh xm" on={{ b: () => { uiSound('close'); onClose(); } }}><div className="xm-list"><button type="button" data-first={!now || undefined} onFocus={() => setM(null)} onClick={() => pick(null)}><b>Free flight</b></button>{MISSIONS.map((x) => <button key={x.id} type="button" data-first={now === x.id || undefined} onFocus={() => setM(x)} onClick={() => pick(x)}><b>{x.title}</b><Won n={p.missions[x.id]?.stars ?? 0} size={18} /></button>)}</div>
    <div className="xh-card is-wide" key={m?.id ?? 'free'}>{m ? <><small>{m.chapter}. {m.site ? SITES[m.site].name : 'Any site'}</small><h1>{m.title}</h1><p>{m.brief}</p><ul className="xj-goals">{m.stars.map((g, i) => <li key={i}><Icon name="starOutline" size={26} />{g.text}</li>)}</ul>{m.constraints.length > 0 && <p className="xj-rule"><Icon name="info" size={24} />{m.constraints.map((x) => x.text).join('. ')}.</p>}<p className="xj-hint"><Icon name="tip" size={24} />{m.hint}</p></> : <><h1>Free flight</h1><p>No goals. Go anywhere, try anything.</p></>}</div>
    <footer className="xh-foot"><span /><Hints of={[['a', 'Choose'], ['b', 'Back']]} /></footer></Layer>;
}
