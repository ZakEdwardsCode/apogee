/** Before you go outside: the goals, the forecast and the bill. */
import type { ReactNode } from 'react';
import { affordable, bill, borrow, lacking, useCareer, waitADay } from '@/career/state';
import { jobById } from '@/career/jobs';
import { SITES } from '@/core/sites';
import { emit, get, useGame } from '@/core/store';
import { Icon, compass, cx, toast, useFormat } from '@/ui/kit';
import { Hints, type Pic } from '../Glyph';
import { Layer } from '../Layer';
import { pounds } from './HubParts';
import './Hub.css';

const WHAT = { fuel: '', new: 'new', swap: 'changed, old one traded in', repair: 'mended' } as const;
/** `again` flies the same rocket from the results screen */
export function LaunchCheckTv({ onClose, again }: { onClose: () => void; again?: boolean }): ReactNode {
  const c = useCareer(), d = useGame((s) => s.design), a = useGame((s) => s.analysis), l = useGame((s) => s.launch), F = useFormat(), job = jobById(c.job), b = bill(c, d), need = lacking(d), poor = !affordable(c, b.total), stop = need.length > 0 || poor, air = !!SITES[l.site].atmosphere, p = a?.predicted, bad = a?.warnings.find((w) => w.level === 'danger'), goal = job?.stars.find((g) => g.height)?.height, wait = air && !again && !job?.wind;
  const go = (): void => { if (get().loading) return; onClose(); if (again) emit('relaunch'); else emit('go', { phase: 'field' }); }, nan = (): void => { borrow(); toast('Nan’s Shed Special is on the bench. No charge.', { kind: 'good' }); if (again) { onClose(); emit('go', { phase: 'workshop' }); } }, tomorrow = (): void => { waitADay(); toast('A new day, and new weather.'); };
  const warn = [...need.length ? [[`This rocket needs ${need.map((u) => u.name).join(', ')} from the shop.`, true]] : [], ...poor ? [[`You have ${pounds(c.cash)} and this costs ${pounds(b.total)}. Make it cheaper, or borrow Nan’s.`, true]] : [], ...(job?.constraints.filter((x) => !x.ok(d, l)) ?? []).map((x) => [`They will not pay unless: ${x.text.toLowerCase()}.`, false]), ...bad ? [[bad.text, false]] : []] as [string, boolean][];
  return <Layer className="xh xc" on={{ b: onClose, ...(wait && { y: tomorrow }) }}><div className="xc-l"><small>Launch check</small><h1>{job ? job.title : 'Test flight'}</h1>{warn.slice(0, 3).map(([t, r]) => <p key={t} className={cx('xc-warn', r && 'is-bad')}><Icon name={r ? 'danger' : 'warning'} size={26} />{t}</p>)}
      {job && <ul className="xj-goals">{job.stars.map((g, i) => <li key={i}><Icon name="starOutline" size={26} />{g.text}</li>)}</ul>}
      <div className="xc-two"><div><small>Should reach</small><b>{p ? F(p.apogee, 'altitude').text : '…'}</b><span>{goal && p ? p.apogee < goal ? `Short of ${F(goal, 'altitude').text}` : 'High enough' : ''}</span></div><div><small>{SITES[l.site].name}</small><b>{air ? F(l.weather.windSpeed, 'speed').text : 'No air'}</b><span>{air ? `Wind from the ${compass(l.weather.windFrom)}` : 'No wind'}</span></div></div></div>
    <div className="xc-r"><ul className="xc-bill">{b.lines.slice(0, 9).map((x) => <li key={x.name}><span>{x.name}{WHAT[x.what] && <small>{WHAT[x.what]}</small>}</span><b>{pounds(x.price)}</b></li>)}{b.lines.length > 9 && <li><span>{b.lines.length - 9} more</span><b>{pounds(b.lines.slice(9).reduce((t, x) => t + x.price, 0))}</b></li>}<li className="is-total"><span>To pay<small>leaves {pounds(Math.max(0, c.cash - b.total))}</small></span><b>{pounds(b.total)}</b></li></ul><p>Land it safely and you keep every part.</p>
      <div className="xh-acts">{stop ? <button type="button" className="is-go" onClick={nan}>Borrow Nan’s rocket</button> : <button type="button" className="is-go" onClick={go}>{again ? 'Fly again' : 'Head out'} for {pounds(b.total)}</button>}</div></div>
    <footer className="xh-foot"><span /><Hints of={[['a', stop ? 'Borrow it' : 'Go'], ...(wait ? [['y', 'Wait for tomorrow’s weather'] as [Pic, string]] : []), ['b', 'Back']]} /></footer></Layer>;
}
