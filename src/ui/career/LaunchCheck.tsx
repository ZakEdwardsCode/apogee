/** Before you go outside: the job, the forecast and the bill. Also the little job plate over the workbench. */
import { useEffect, useState, type ReactNode } from 'react';
import { emit, get, useGame } from '@/core/store';
import { SITES } from '@/core/sites';
import { affordable, bill, borrow, lacking, useCareer, waitADay } from '@/career/state';
import { jobById } from '@/career/jobs';
import { Button, Icon, Sheet, compass, cx, toast, uiSound, useFormat } from '@/ui/kit';
import { pounds } from './Hq';
import './career.css';

const WHAT = { fuel: '', new: 'new', swap: 'changed, old one traded in', repair: 'mended' } as const;
/** `again` is for flying the same rocket from the results screen */
export function LaunchCheck({ open, onClose, again }: { open: boolean; onClose: () => void; again?: boolean }): ReactNode {
  const c = useCareer(), d = useGame((s) => s.design), a = useGame((s) => s.analysis), l = useGame((s) => s.launch), F = useFormat(); if (!open) return null;
  const job = jobById(c.job), b = bill(c, d), need = lacking(d), broken = job?.constraints.filter((x) => !x.ok(d, l)) ?? [], poor = !affordable(c, b.total), air = !!SITES[l.site].atmosphere, p = a?.predicted, bad = a?.warnings.find((w) => w.level === 'danger');
  const go = (): void => { onClose(); if (again) emit('relaunch'); else emit('go', { phase: 'field' }); }, goal = job?.stars.find((g) => g.height)?.height;
  return <Sheet open onClose={onClose} title={job ? job.title : 'Test flight'} footer={need.length || poor ? <><Button onClick={onClose}>Change the rocket</Button><Button variant="primary" onClick={() => { borrow(); toast('Nan’s Shed Special is on the bench. No charge.', { kind: 'good' }); onClose(); if (again) emit('go', { phase: 'workshop' }); }}>Borrow Nan’s rocket</Button></> : <Button variant="primary" size="l" block iconRight={again ? 'rocket' : 'walk'} onClick={go}>{again ? 'Fly again' : 'Head out'} for {pounds(b.total)}</Button>}>
    <div className="hc">
      {need.length > 0 && <p className="hc-warn is-bad"><Icon name="lock" />This rocket needs {need.map((u) => u.name).join(', ')} from the shop.</p>}
      {poor && <p className="hc-warn is-bad"><Icon name="danger" />You have {pounds(c.cash)} and this costs {pounds(b.total)}. Make it cheaper, or borrow Nan’s.</p>}
      {broken.map((x) => <p key={x.text} className="hc-warn"><Icon name="warning" />They will not pay unless: {x.text.toLowerCase()}.</p>)}{bad && <p className="hc-warn"><Icon name="warning" />{bad.text}</p>}
      {job && <ul className="hc-goals">{job.stars.map((g, i) => <li key={i}><Icon name="starOutline" size={18} />{g.text}</li>)}</ul>}
      <div className="hc-two"><div><small>Should reach</small><b>{p ? F(p.apogee, 'altitude').text : '…'}</b>{goal && p && <span className={cx(p.apogee < goal && 'is-short')}>{p.apogee < goal ? `Short of ${F(goal, 'altitude').text}` : 'High enough'}</span>}</div><div><small>{SITES[l.site].name}</small><b>{air ? F(l.weather.windSpeed, 'speed').text : 'No air'}</b><span>{air ? `Wind from the ${compass(l.weather.windFrom)}` : 'No wind'}</span></div></div>
      {air && !again && !job?.wind && <Button size="s" icon="clock" onClick={() => { waitADay(); toast('A new day, and new weather.'); }}>Wait for tomorrow’s weather</Button>}
      <table className="hc-bill"><tbody>{b.lines.map((x) => <tr key={x.name}><td>{x.name}{WHAT[x.what] && <small>{WHAT[x.what]}</small>}</td><td>{pounds(x.price)}</td></tr>)}<tr className="is-total"><td>To pay<small>leaves {pounds(Math.max(0, c.cash - b.total))}</small></td><td>{pounds(b.total)}</td></tr></tbody></table>
      <p className="hq-sub">Land it safely and you keep every part.</p>
    </div></Sheet>;
}
/** job, money and running cost, over the workbench */
export function JobPlate(): ReactNode {
  const c = useCareer(), d = useGame((s) => s.design), a = useGame((s) => s.analysis), F = useFormat(); if (!c.on) return null; const job = jobById(c.job), b = bill(c, d).total, goal = job?.stars.find((g) => g.height)?.height, up = a?.predicted.apogee ?? 0;
  return <button type="button" className="ak-card hq-plate" onClick={() => { uiSound('tap'); emit('go', { phase: 'site' }); }} aria-label={`${job ? job.title : 'Test flight'}. Back to base`}><span><b>{job ? job.title : 'Test flight'}</b><small>{goal ? `Reaches ${F(up, 'altitude').text}, needs ${F(goal, 'altitude').text}` : job ? job.stars[0].text : 'This one does not pay'}</small></span><em><b>{pounds(c.cash)}</b><small className={cx(!affordable(c, b) && 'is-bad')}>launch {pounds(b)}</small></em></button>;
}
/** the hired hands carry everything out; you still choose the angle */
export function PadCrew(): ReactNode {
  const crew = useCareer((c) => c.on && c.owned.includes('crew')), phase = useGame((s) => s.phase), [said, setSaid] = useState(false);
  useEffect(() => { if (!crew || phase !== 'field' || get().fieldStep === 'stroll') return; const i = setInterval(() => { const s = get(); if (s.phase !== 'field' || s.loading || s.fieldStep === 'aimRail' || s.fieldStep === 'stroll') return; window.dispatchEvent(new CustomEvent('apogee:skip')); }, 700); if (!said) { setSaid(true); toast('The pad crew are carrying it out.'); } return () => clearInterval(i); }, [crew, phase]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
