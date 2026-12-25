/** Before you go outside: the job, the forecast and the bill, across the whole screen. `again` is for flying the same rocket from the results. */
import type { ReactNode } from 'react';
import { emit, useGame } from '@/core/store';
import { SITES } from '@/core/sites';
import { affordable, bill, borrow, lacking, useCareer, waitADay } from '@/career/state';
import { jobById } from '@/career/jobs';
import { Icon, compass, cx, toast, uiSound, useFormat } from '@/ui/kit';
import { Hints, type Pic } from '../Glyph';
import { Panel, money } from './BuildKit';

const WHAT = { fuel: '', new: 'new', swap: 'changed, old one traded in', repair: 'mended' } as const;
export function CheckOut({ again, onClose }: { again?: boolean; onClose: () => void }): ReactNode {
  const c = useCareer(), d = useGame((s) => s.design), a = useGame((s) => s.analysis), l = useGame((s) => s.launch), F = useFormat();
  const job = jobById(c.job), b = bill(c, d), need = lacking(d), broken = job?.constraints.filter((x) => !x.ok(d, l)) ?? [], poor = !affordable(c, b.total), air = !!SITES[l.site].atmosphere, p = a?.predicted, bad = a?.warnings.find((w) => w.level === 'danger'), stuck = need.length > 0 || poor, goal = job?.stars.find((g) => g.height)?.height, dawn = air && !again && !job?.wind;
  const go = (): void => { if (stuck) { uiSound('error'); return; } uiSound('success'); onClose(); if (again) emit('relaunch'); else emit('go', { phase: 'field' }); };
  const lend = (): void => { borrow(); toast('Nan’s Shed Special is on the bench. No charge.', { kind: 'good' }); onClose(); if (again) emit('go', { phase: 'workshop' }); }, wait = (): void => { uiSound('tap'); waitADay(); toast('A new day, and new weather.'); };
  const hints: [Pic, string][] = stuck ? [['x', 'Borrow Nan’s rocket'], ['b', 'Change the rocket']] : [['a', `${again ? 'Fly again' : 'Head out'} for ${money(b.total)}`], ...(dawn ? [['y', 'Wait for tomorrow’s weather'] as [Pic, string]] : []), ['b', again ? 'Back' : 'Change the rocket']];
  return <div className="ak-root bx-veil"><Panel className="bx-check" on={{ a: go, b: onClose, menu: go, x: () => { if (stuck) lend(); }, y: () => { if (dawn && !stuck) wait(); } }}>
    <header><h2>{job ? job.title : 'Test flight'}</h2><b className="bx-cash">{money(c.cash)}</b></header>
    <div className="bx-check-two"><section>
      {need.length > 0 && <p className="bx-note is-bad"><Icon name="lock" />This rocket needs {need.map((u) => u.name).join(', ')} from the shop.</p>}{poor && <p className="bx-note is-bad"><Icon name="danger" />You have {money(c.cash)} and this costs {money(b.total)}. Make it cheaper, or borrow Nan’s.</p>}
      {broken.map((x) => <p key={x.text} className="bx-note"><Icon name="warning" />They will not pay unless: {x.text.toLowerCase()}.</p>)}{bad && <p className="bx-note"><Icon name="warning" />{bad.text}</p>}
      {job && <ul className="bx-goals">{job.stars.map((g, i) => <li key={i}><Icon name="starOutline" size={26} />{g.text}</li>)}</ul>}
      <div className="bx-pair"><div><small>Should reach</small><b>{p ? F(p.apogee, 'altitude').text : '…'}</b>{goal && p && <span className={cx(p.apogee < goal && 'is-short')}>{p.apogee < goal ? `Short of ${F(goal, 'altitude').text}` : 'High enough'}</span>}</div><div><small>{SITES[l.site].name}</small><b>{air ? F(l.weather.windSpeed, 'speed').text : 'No air'}</b><span>{air ? `Wind from the ${compass(l.weather.windFrom)}` : 'No wind'}</span></div></div>
    </section><section className="bx-bill"><ul>{b.lines.map((x) => <li key={x.name}><span>{x.name}{WHAT[x.what] && <small>{WHAT[x.what]}</small>}</span><b>{money(x.price)}</b></li>)}</ul><p className="is-total"><span>To pay<small>leaves {money(Math.max(0, c.cash - b.total))}</small></span><b>{money(b.total)}</b></p><p className="bx-soft">Land it safely and you keep every part.</p></section></div>
    <Hints of={hints} /></Panel></div>;
}
