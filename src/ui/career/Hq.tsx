/** Home of the career: jobs, shop, base, letters and numbers. Shown in place of the launch site picker. */
import { useMemo, useState, type ReactNode } from 'react';
import { emit } from '@/core/store';
import { SITES } from '@/core/sites';
import { bigOpen, build, buy, chapterOf, enterCareer, jobOpen, leaveCareer, letters, oddJobs, resetCareer, starsAll, starsIn, takeJob, testFlight, unread, useCareer, visitBase, type Career } from '@/career/state';
import { CHAPTERS, dailyId, jobById, JOBS, PEOPLE, type Job } from '@/career/jobs';
import { UPGRADES, type Upgrade } from '@/career/parts';
import { EXTRAS, TROPHIES } from '@/career/story';
import { AccountButton } from '@/ui/account';
import { Button, Icon, IconButton, Sheet, Tabs, cx, toast, uiSound, useFormat, PHONE, useMedia, type IconName } from '@/ui/kit';
import { useBench } from '@/ui/workshop/state';
import { BaseArt, Face } from './BaseArt';
import { StatsBoard } from './StatsBoard';
import './career.css';

export const pounds = (v: number): string => `£${Math.round(v).toLocaleString('en-GB')}`;
export const Stars = ({ n, size = 18 }: { n: number; size?: number }): ReactNode => <span className="hq-stars" aria-label={`${n} of 3 stars`}>{[0, 1, 2].map((i) => <Icon key={i} name={i < n ? 'star' : 'starOutline'} size={size} className={cx(i < n && 'is-won')} />)}</span>;
const NAMES = ['Pelican Rockets', 'Northstar', 'First Light Space', 'Skyline Rocketry', 'Halcyon', 'Redwood Aerospace', 'Long Reach', 'Blue Harbour Space'];
const clearUndo = (): void => useBench.setState({ past: [], future: [], baseline: null });
export function openCareer(): void { enterCareer(); clearUndo(); emit('go', { phase: 'site' }); }
export function openSandbox(): void { leaveCareer(); clearUndo(); emit('go', { phase: 'workshop' }); }

function Welcome(): ReactNode {
  const [name, setName] = useState(() => NAMES[Math.floor(Math.random() * NAMES.length)]!); const go = (): void => { useCareer.setState({ company: name.trim().slice(0, 28) || NAMES[0]! }); uiSound('success'); };
  return <div className="ak-root hq-root is-welcome"><div className="ak-card hq-welcome"><div className="hq-art"><BaseArt chapter={1} extras={[]} /></div>
    <h1>Start your own rocket company</h1><p>You have a shed, £100 and one small rocket. Take jobs, buy better parts and work your way up to a starbase and Mars. Land safely and you keep your parts.</p>
    <label htmlFor="hq-name">What is your company called?</label><div className="hq-name"><input id="hq-name" value={name} maxLength={28} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') go(); }} /><IconButton icon="refresh" label="Another name" onClick={() => setName(NAMES[(NAMES.indexOf(name) + 1) % NAMES.length]!)} /></div>
    <div className="hq-row"><Button variant="primary" size="l" iconRight="arrowRight" onClick={go}>Open the shed</Button><Button variant="quiet" onClick={() => { leaveCareer(); emit('go', { phase: 'title' }); }}>Not now</Button></div></div></div>;
}
type Tab = 'jobs' | 'shop' | 'base' | 'story' | 'stats';
export function HqScreen(): ReactNode {
  const c = useCareer(), [tab, setTab] = useState<Tab>('jobs'), small = useMedia(PHONE), ch = chapterOf(c), post = unread(c), job = jobById(c.job); if (!c.company) return <Welcome />;
  const shop = UPGRADES.filter((u) => u.chapter <= ch && !c.owned.includes(u.id) && u.price <= c.cash).length, l = post[0], back = (): void => emit('go', { phase: 'title' });
  return <div className="ak-root hq-root"><div className="hq-page ak-scroll">
    <header className="hq-head"><IconButton icon="left" label="Back to the title" onClick={back} /><div className="ak-card hq-co"><b>{c.company}</b><span>Day {c.day}. {CHAPTERS[ch - 1]!.base}</span></div><div className="ak-card hq-cash" aria-label="Money in the bank"><b>{pounds(c.cash)}</b><span><Icon name="star" size={14} />{starsAll(c)}</span></div></header>
    {l && <section className="ak-card hq-letter" key={l.id}><Face who={l.who} size={small ? 52 : 64} /><div><b>{PEOPLE[l.who].name}</b><small>{PEOPLE[l.who].role}</small><p>{l.text}</p><Button variant="primary" size="s" onClick={() => useCareer.setState({ read: [...c.read, l.id] })}>{post.length > 1 ? `Next letter (${post.length - 1})` : 'Close'}</Button></div></section>}
    <section className="ak-card hq-main"><div className="hq-art"><BaseArt chapter={ch} extras={c.extras} /></div>
      <Tabs className="hq-tabs" label="Your base" value={tab} onChange={setTab} options={[{ id: 'jobs', label: 'Jobs' }, { id: 'shop', label: shop ? `Shop (${shop})` : 'Shop' }, { id: 'base', label: 'Base' }, { id: 'story', label: 'Letters' }, { id: 'stats', label: 'Stats' }]} />
      <div className="hq-body">{tab === 'jobs' ? <Jobs c={c} /> : tab === 'shop' ? <Shop c={c} ch={ch} /> : tab === 'base' ? <Base c={c} ch={ch} /> : tab === 'story' ? <Letters c={c} /> : <><StatsBoard career /><Trophies c={c} /></>}</div></section>
    <div className="hq-pad" /></div>
    <footer className="ak-card hq-foot"><span>{job ? <><small>On the go</small><b>{job.title}</b></> : <><small>No job picked</small><b>Test flying only</b></>}</span><Button variant="primary" size="l" iconRight="arrowRight" onClick={() => emit('go', { phase: 'workshop' })}>{small ? 'Workshop' : 'To the workshop'}</Button></footer>
  </div>;
}

/* ---------- jobs ---------- */
function take(j: Job): void { takeJob(j.id); toast(`${j.title} is on`, { kind: 'good' }); emit('go', { phase: 'workshop' }); }
function JobCard({ j, c }: { j: Job; c: Career }): ReactNode {
  const open = jobOpen(c, j), r = c.jobs[j.id], on = c.job === j.id, [more, setMore] = useState(on || (j === JOBS[0] && !c.launches)), ch = CHAPTERS[j.no - 1]!, left = ch.gate - starsIn(c, j.no);
  return <article className={cx('hq-job', on && 'is-on', j.big && 'is-big', !open && 'is-locked')}>
    <button type="button" className="hq-job-h" aria-expanded={more} disabled={!open} onClick={() => { uiSound(more ? 'close' : 'open'); setMore(!more); }}><Face who={j.who} size={46} /><span><b>{j.title}</b><small>{!open ? `Big launch. ${left} more ${left === 1 ? 'star' : 'stars'} to go` : j.big ? `Big launch, for ${PEOPLE[j.who].name}` : `For ${PEOPLE[j.who].name}`}</small></span><em><b>{pounds(j.pay)}</b>{j.kind !== 'odd' && open && <Stars n={r?.stars ?? 0} size={16} />}{!open && <Icon name="lock" size={18} />}</em></button>
    {more && open && <div className="hq-job-b"><p>“{j.brief}”</p><ul>{j.stars.map((g, i) => <li key={i}><Icon name={(r?.stars ?? 0) > i ? 'star' : 'starOutline'} size={18} />{g.text}</li>)}</ul>{j.constraints.length > 1 && <p className="hq-rules">{j.constraints.slice(1).map((x) => x.text).join('. ')}.</p>}<p className="hq-hint"><Icon name="tip" size={18} />{j.hint}</p><Button variant="primary" block iconRight="arrowRight" onClick={() => take(j)}>{on ? 'Carry on with it' : r?.stars === 3 ? 'Fly it again' : 'Take the job'}</Button></div>}
  </article>;
}
function Jobs({ c }: { c: Career }): ReactNode {
  const ch = chapterOf(c), [no, setNo] = useState(ch), shown = Math.min(no, ch), C = CHAPTERS[shown - 1]!, list = JOBS.filter((j) => j.no === shown), have = starsIn(c, shown), F = useFormat(), best = c.best[C.site] ?? 0, beat = c.rex.includes(shown), day = jobById(dailyId())!;
  return <>
    {ch > 1 && <div className="hq-chapters" role="radiogroup" aria-label="Chapter">{CHAPTERS.map((x) => <button type="button" key={x.no} role="radio" aria-checked={shown === x.no} ref={(e) => { if (e && shown === x.no) { const r = e.parentElement!; r.scrollLeft = e.offsetLeft - r.offsetLeft - 60; } }} disabled={x.no > ch} onClick={() => { uiSound('tap'); setNo(x.no); }}>{x.no > ch ? <Icon name="lock" size={15} /> : x.no}<span>{x.name}</span></button>)}</div>}
    <div className="hq-gate"><h2>{C.name}</h2><p>{C.line}</p><div className="hq-meter" role="img" aria-label={`${have} of ${C.gate} stars for the big launch`}><i style={{ width: `${Math.min(100, have / C.gate * 100)}%` }} /></div><small>{bigOpen(c, shown) ? 'The big launch is open.' : `${have} of ${C.gate} stars for the big launch.`}</small></div>
    <div className="hq-list">{list.map((j) => <JobCard key={j.id} j={j} c={c} />)}</div>
    <section className={cx('hq-rex', beat && 'is-beat')}><Face who="rex" size={54} /><div><b>{beat ? 'You beat Rex here' : `Rex’s record here: ${F(C.rex.height, 'altitude').text}`}</b><p>{beat ? 'He sent his congratulations.' : `“${C.rex.says}”`}</p><div className="hq-meter"><i style={{ width: `${Math.min(100, best / C.rex.height * 100)}%` }} /></div><small>Your best at {SITES[C.site].name}: {F(best, 'altitude').text}{!beat && `. Beat him for ${pounds(C.rex.prize)}.`}</small></div></section>
    <h3>Odd jobs</h3><p className="hq-sub">Quick money. A new set each time you finish one.</p><div className="hq-list">{oddJobs(c, shown).map((id) => <JobCard key={id} j={jobById(id)!} c={c} />)}</div>
    <h3>Today’s challenge</h3><div className="hq-list"><JobCard j={day} c={c} /></div>
    <Button icon="rocket" onClick={() => { testFlight(C.site); toast('Test flight. This one does not pay.'); emit('go', { phase: 'workshop' }); }}>Just a test flight at {SITES[C.site].name}</Button>
  </>;
}

/* ---------- shop ---------- */
function Shop({ c, ch }: { c: Career; ch: number }): ReactNode {
  const get_ = (u: Upgrade): void => { if (buy(u)) { uiSound('success'); toast(`${u.name} is yours`, { kind: 'good' }); } }; const list = UPGRADES.filter((u) => u.chapter <= ch).sort((a, b) => Number(c.owned.includes(a.id)) - Number(c.owned.includes(b.id)) || a.price - b.price), later = UPGRADES.filter((u) => u.chapter === ch + 1);
  return <><p className="hq-sub">Buy it once and it is yours for good. Parts themselves are paid for when you launch.</p><div className="hq-shop">{list.map((u) => { const own = c.owned.includes(u.id), can = c.cash >= u.price; return <article key={u.id} className={cx(own && 'is-own')}><i><Icon name={u.icon as IconName} size={26} /></i><div><b>{u.name}</b><p>{u.blurb}</p></div>{own ? <span className="hq-own"><Icon name="check" size={18} />Yours</span> : <Button size="s" variant={can ? 'primary' : 'secondary'} disabled={!can} aria-label={`Buy ${u.name} for ${pounds(u.price)}`} onClick={() => get_(u)}>{pounds(u.price)}</Button>}</article>; })}</div>
    {later.length > 0 && <><h3>After the next big launch</h3><div className="hq-soon">{later.map((u) => <span key={u.id}><Icon name="lock" size={14} />{u.name}</span>)}</div></>}</>;
}
function Base({ c, ch }: { c: Career; ch: number }): ReactNode {
  return <><Button variant="primary" icon="walk" onClick={visitBase}>Walk round your base</Button><p className="hq-sub">Everything you buy here is built outside, where you can walk up to it. Extras do not change how your rockets fly.</p><div className="hq-shop">{EXTRAS.filter((e) => e.chapter <= ch + 1).map((e) => { const own = c.extras.includes(e.id), shut = e.chapter > ch, can = c.cash >= e.price && !shut; return <article key={e.id} className={cx(own && 'is-own', shut && 'is-shut')}><div><b>{e.name}</b><p>{shut ? 'After the next big launch.' : e.blurb}</p></div>{own ? <span className="hq-own"><Icon name="check" size={18} />Built</span> : <Button size="s" variant={can ? 'primary' : 'secondary'} disabled={!can} aria-label={`Build ${e.name} for ${pounds(e.price)}`} onClick={() => { if (build(e.id)) { uiSound('success'); toast(`${e.name}: built`, { kind: 'good', action: { label: 'Go and see it', run: visitBase } }); } }}>{pounds(e.price)}</Button>}</article>; })}</div></>;
}
function Letters({ c }: { c: Career }): ReactNode {
  const [sure, setSure] = useState(false); const all = useMemo(() => letters(c).filter((l) => c.read.includes(l.id)).reverse(), [c]);
  return <>{all.length === 0 ? <p className="hq-sub">Letters you have read are kept here.</p> : <div className="hq-letters">{all.map((l) => <article key={l.id}><Face who={l.who} size={44} /><div><b>{PEOPLE[l.who].name}</b><p>{l.text}</p></div></article>)}</div>}
    <div className="hq-row hq-end"><AccountButton /><Button variant="quiet" onClick={() => setSure(true)}>Start the career again</Button></div>
    <Sheet open={sure} onClose={() => setSure(false)} title="Start again from the shed?" footer={<><Button onClick={() => setSure(false)}>Keep my company</Button><Button variant="danger" onClick={() => { resetCareer(); setSure(false); enterCareer(); }}>Start again</Button></>}><p>{c.company}, your {pounds(c.cash)} and everything you have bought will be gone. Your sandbox rockets, logbook and lifetime stats stay.</p></Sheet></>;
}
function Trophies({ c }: { c: Career }): ReactNode { return <><h3>Trophies ({c.trophies.length} of {TROPHIES.length})</h3><div className="hq-trophies">{TROPHIES.map((t) => { const on = c.trophies.includes(t.id); return <article key={t.id} className={cx(on && 'is-on')}><i><Icon name={on ? t.icon as IconName : 'lock'} size={22} /></i><b>{t.name}</b><small>{t.text}</small></article>; })}</div></>; }
