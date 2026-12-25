/** The rocket on the bench, and the two places it can go. */
import { useState, type ReactNode } from 'react';
import { bill, borrow, useCareer } from '@/career/state';
import { jobById } from '@/career/jobs';
import { SITES } from '@/core/sites';
import { emit, useGame } from '@/core/store';
import { missionById } from '@/ui/missions/missions';
import { Icon, RocketProfile, toast, uiSound, useFormat } from '@/ui/kit';
import { pounds, toCareer } from './HubParts';
import { LaunchCheckTv } from './JobsCheck';

export function BuildTab(): ReactNode {
  const c = useCareer(), d = useGame((s) => s.design), a = useGame((s) => s.analysis), l = useGame((s) => s.launch), m = useGame((s) => s.missionId), F = useFormat(), [check, setCheck] = useState(false), what = c.on ? jobById(c.job) : missionById(m), goal = what?.stars.find((g) => g.height)?.height, up = a?.predicted.apogee, bad = a?.warnings.find((w) => w.level === 'danger');
  return <><div className="xh-page xb"><div className="xb-draw"><RocketProfile design={d} horizontal fat={1.25} /></div>
    <div className="xb-facts"><div><small>On the bench</small><b>{d.name}</b></div><div><small>Should reach at {SITES[l.site].name}</small><b>{F(up, 'altitude').text}</b>{goal && up !== undefined && <span>{up < goal ? `Needs ${F(goal, 'altitude').text}` : 'High enough'}</span>}</div><div><small>{c.on ? 'Job' : 'Mission'}</small><b>{what?.title ?? (c.on ? 'Test flying' : 'Free flight')}</b></div>{c.on && <div><small>Launch costs</small><b>{pounds(bill(c, d).total)}</b></div>}</div>
    {bad && <p className="xc-warn"><Icon name="warning" size={26} />{bad.text}</p>}
    <div className="xh-acts"><button type="button" className="is-go" data-first onClick={() => { uiSound('open'); emit('go', { phase: 'workshop' }); }}>To the workshop</button><button type="button" onClick={() => { uiSound('open'); if (c.on) setCheck(true); else emit('go', { phase: 'field' }); }}>Take it outside</button>{c.on ? <button type="button" onClick={() => { borrow(); toast('Nan’s Shed Special is on the bench. No charge.', { kind: 'good' }); }}>Borrow Nan’s rocket</button> : c.company && <button type="button" onClick={() => { uiSound('snap'); toCareer(); }}>Back to {c.company}</button>}</div>
  </div>{check && <LaunchCheckTv onClose={() => setCheck(false)} />}</>;
}
