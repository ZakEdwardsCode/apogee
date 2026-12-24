/** Lifetime numbers with a sense of scale. Used at the base and in the logbook. */
import type { ReactNode } from 'react';
import { SITES, SITE_LIST } from '@/core/sites';
import { useCareer } from '@/career/state';
import { fuelName, matName, playTime, safe, sum, tall, useStats } from '@/career/stats';
import type { MaterialId, PropellantId } from '@/core/types';
import { useFormat } from '@/ui/kit';
import './career.css';

const kg = (v: number): string => v < 1 ? `${Math.round(v * 1000)} g` : v < 100 ? `${v.toFixed(1)} kg` : v < 10_000 ? `${Math.round(v).toLocaleString('en-GB')} kg` : `${(v / 1000).toFixed(1)} t`;
const money = (v: number): string => `£${Math.round(v).toLocaleString('en-GB')}`;
const HUES = ['#ff5a1f', '#1f8fff', '#17a865', '#ffc61a', '#7a4dff', '#e5295f', '#4a5878', '#8b98b3'];
function Mix({ title, items }: { title: string; items: [string, number][] }): ReactNode {
  const all = items.reduce((a, [, v]) => a + v, 0); if (!all) return null; const s = [...items].sort((a, b) => b[1] - a[1]);
  return <section className="hs-mix"><h4>{title}<span>{kg(all)}</span></h4><div aria-hidden="true">{s.map(([n, v], i) => <i key={n} style={{ flexGrow: Math.max(0.01, v / all), background: HUES[i % 8] }} />)}</div><ul>{s.map(([n, v], i) => <li key={n}><i style={{ background: HUES[i % 8] }} />{n}<b>{kg(v)}</b></li>)}</ul></section>;
}
export function StatsBoard({ career }: { career?: boolean }): ReactNode {
  const s = useStats(), c = useCareer(), F = useFormat(), T = (label: string, value: string, note?: string): ReactNode => <div><small>{label}</small><b>{value}</b>{note && <span>{note}</span>}</div>; const lost = (s.outcomes.crashed ?? 0) + (s.outcomes.shredded ?? 0) + (s.outcomes.motorBurst ?? 0);
  if (!s.launches) return <p className="hq-sub">Nothing to count yet. {s.seconds > 60 ? `You have been building for ${playTime(s.seconds)}.` : 'Launch a rocket to get started.'}</p>;
  return <div className="hs">
    <div className="hs-grid">{T('Time played', playTime(s.seconds), s.days.length > 1 ? `on ${s.days.length} different days` : undefined)}{T('Launches', String(s.launches), `${Math.round(safe(s) / s.launches * 100)}% landed safely`)}{T('Climbed altogether', F(s.climbed, 'altitude').text, tall(s.climbed))}{T('Highest', F(s.highest, 'altitude').text, tall(s.highest))}{T('Fastest', F(s.fastest, 'speed').text, s.mach >= 0.3 ? `Mach ${s.mach.toFixed(2)}` : undefined)}{T('Longest flight', s.longest >= 90 ? `${Math.floor(s.longest / 60)} min ${Math.round(s.longest % 60)} s` : `${Math.round(s.longest)} s`)}{T('Rockets lost', String(lost), lost ? undefined : 'None so far')}{T('Hardest squeeze', `${s.peakG.toFixed(0)} g`, 'A fast jet pulls 9')}{T('Walked to fetch them', F(s.walked, 'altitude').text)}{T('Parts made', s.parts.toLocaleString('en-GB'))}
      {s.eggs.saved + s.eggs.broken > 0 && T('Eggs home whole', `${s.eggs.saved} of ${s.eggs.saved + s.eggs.broken}`)}{s.hands > 0 && T('Opened by hand', String(s.hands), s.lowest ? `lowest at ${Math.round(s.lowest)} m` : undefined)}
      {career && <>{T('Money earned', money(c.earned))}{T('Money spent', money(c.spent))}{T('Best run of landings', String(c.bestStreak), c.streak > 1 ? `${c.streak} right now` : undefined)}{T('Odd jobs done', String(c.oddDone))}</>}</div>
    <Mix title="Propellant burnt" items={(Object.entries(s.fuel) as [PropellantId, number][]).map(([k, v]) => [fuelName(k), v])} /><Mix title="Materials used" items={(Object.entries(s.materials) as [MaterialId, number][]).map(([k, v]) => [matName(k), v])} />
    {sum(Object.fromEntries(Object.entries(s.sites).map(([k, v]) => [k, v.n]))) > 0 && <section className="hs-sites"><h4>Best at each place</h4>{SITE_LIST.filter((x) => s.sites[x.id]).map((x) => <p key={x.id}><span>{SITES[x.id].name}</span><small>{s.sites[x.id]!.n} {s.sites[x.id]!.n === 1 ? 'launch' : 'launches'}</small><b>{F(s.sites[x.id]!.best, 'altitude').text}</b></p>)}</section>}
  </div>;
}
