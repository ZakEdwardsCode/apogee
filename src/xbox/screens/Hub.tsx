/** The console hub: everything you can do between flights, over the live world. LB and RB change page, B steps back outside. */
import { useState, type ReactNode } from 'react';
import { starsAll, unread, useCareer } from '@/career/state';
import { CHAPTERS, PEOPLE } from '@/career/jobs';
import { emit } from '@/core/store';
import { Icon, cx, uiSound } from '@/ui/kit';
import { Face } from '@/ui/career/BaseArt';
import { Glyph, Hints, type Pic } from '../Glyph';
import { Layer } from '../Layer';
import type { Presses } from '../pad';
import { BaseTab } from './Base';
import { BuildTab } from './HubBuild';
import { chapter, pounds, toCareer, toWorld } from './HubParts';
import { LogTab } from './HubLog';
import { SandboxTab } from './HubSandbox';
import { JobsTab } from './Jobs';
import { SettingsTab } from './Settings';
import { Naming } from './TitleName';
import './Hub.css';

const TABS = [['jobs', 'Jobs'], ['build', 'Build'], ['base', 'Base'], ['log', 'Logbook'], ['sandbox', 'Sandbox'], ['settings', 'Settings']] as const;
export type HubTab = (typeof TABS)[number][0];
/** the page you left it on */
let last: HubTab | null = null;
/** back from the sandbox's workshop or results, its place picker is the page to be on; otherwise the page you left */
const startTab = (): HubTab => { const c = useCareer.getState(); return !c.on && c.company && (!last || last === 'jobs' || last === 'base') ? 'sandbox' : last ?? (c.on || !c.company ? 'jobs' : 'sandbox'); };
export const openHub = (tab?: HubTab): void => { if (tab) last = tab; emit('go', { phase: 'site' }); };
const HINTS: Record<HubTab, [Pic, string][]> = {
  jobs: [['a', 'Take the job'], ['lt', 'Earlier'], ['rt', 'Later chapter']], build: [['a', 'Choose']], base: [['a', 'Choose']], log: [['dpad', 'Look through']], sandbox: [['a', 'Choose'], ['x', 'Head out'], ['y', 'Workshop']], settings: [['a', 'Choose'], ['dpad', 'Change']],
};
export function HubTv(): ReactNode {
  const c = useCareer(), [tab, setTab] = useState<HubTab>(startTab), [naming, setNaming] = useState(false), post = unread(c), need = !c.company && ['jobs', 'base'].includes(tab);
  const to = (by: number): void => { const i = TABS.findIndex(([t]) => t === tab), n = TABS[(i + by + TABS.length) % TABS.length]![0]; uiSound('slide'); last = n; setTab(n); }, on: Presses = { b: toWorld, menu: toWorld, lb: () => to(-1), rb: () => to(1) };
  return <><Layer className="xh" on={on}>
    <header className="xh-top"><Glyph b="lb" /><nav aria-label="Pages">{TABS.map(([id, name]) => <b key={id} className={cx(id === tab && 'is-on')} aria-current={id === tab ? 'page' : undefined}>{name}</b>)}</nav><Glyph b="rb" /><div className="xh-co">{c.on && c.company ? <><span><b>{c.company}</b><small>Day {c.day}, {CHAPTERS[chapter(c) - 1]!.name}</small></span><strong>{pounds(c.cash)}</strong><em><Icon name="star" size={22} />{starsAll(c)}</em></> : <span><b>Sandbox</b><small>Every part, every place, no money</small></span>}</div></header>
    <main key={tab} className="xh-main">{need ? <div className="xh-page xh-lead"><div className="xh-card"><h1>Start your own rocket company</h1><p>You have a shed, £100 and one small rocket. Take jobs, buy better parts and work your way up to a starbase and Mars.</p></div><div className="xh-acts"><button type="button" className="is-go" onClick={() => { uiSound('open'); setNaming(true); }}>Name your company</button></div></div>
      : tab === 'jobs' ? <JobsTab /> : tab === 'build' ? <BuildTab /> : tab === 'base' ? <BaseTab /> : tab === 'log' ? <LogTab /> : tab === 'sandbox' ? <SandboxTab /> : <SettingsTab />}</main>
    <footer className="xh-foot"><span /><Hints of={[...(need ? [['a', 'Choose'] as [Pic, string]] : HINTS[tab]), ['b', 'Back outside']]} /></footer>
  </Layer>{naming && <Naming onDone={() => setNaming(false)} onBack={() => setNaming(false)} />}{!need && c.company && c.on && post.length > 0 && <Letter key={post[0]!.id} id={post[0]!.id} left={post.length - 1} />}</>;
}
/** post for you, one at a time */
function Letter({ id, left }: { id: string; left: number }): ReactNode {
  const c = useCareer(), l = unread(c).find((x) => x.id === id), shut = (): void => { uiSound('close'); toCareer(); useCareer.setState({ read: [...useCareer.getState().read, id] }); }; if (!l) return null;
  return <Layer className="xh xl" on={{ a: shut, b: shut }}><article><Face who={l.who} size={132} /><div><b>{PEOPLE[l.who].name}</b><small>{PEOPLE[l.who].role}</small><p>{l.text}</p><Hints of={[['a', left ? `Next letter (${left})` : 'Close']]} /></div></article></Layer>;
}
