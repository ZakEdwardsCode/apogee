/** Starting a company: pick a name, or spell one out. No keyboard needed. */
import { useState, type ReactNode } from 'react';
import { uiSound } from '@/ui/kit';
import { Hints } from '../Glyph';
import { Layer } from '../Layer';
import { toCareer } from './HubParts';
import { Keys } from './SaveCodeKeys';
import './Hub.css';

const NAMES = ['Pelican Rockets', 'Northstar', 'First Light Space', 'Skyline Rocketry', 'Halcyon', 'Redwood Aerospace', 'Long Reach', 'Blue Harbour Space'];
const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789&-'];
const neat = (s: string): string => s.toLowerCase().replace(/(^|[ &-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
export function Naming({ onDone, onBack, onSkip }: { onDone: () => void; onBack: () => void; onSkip?: () => void }): ReactNode {
  const [own, setOwn] = useState(false), [name, setName] = useState('');
  const use = (n: string): void => { const t = n.trim(); if (!t) return; toCareer(t); uiSound('success'); onDone(); };
  if (own) return <Layer key="own" className="xh xn" on={{ b: () => { if (name) setName(name.slice(0, -1)); else setOwn(false); }, x: () => setName((s) => s && !s.endsWith(' ') && s.length < 27 ? `${s} ` : s), menu: () => use(neat(name)) }}>
    <div className="xn-say"><h1>Name your company</h1><output className="xk-name">{neat(name)}<i /></output><p>Up to 28 letters.</p></div>
    <Keys letters={LETTERS} columns={10} onKey={(k) => setName((s) => s.length < 28 ? s + k : s)} /><footer className="xh-foot"><span /><Hints of={[['a', 'Add'], ['x', 'Space'], ['b', name ? 'Delete' : 'Back'], ['menu', 'Use this name']]} /></footer></Layer>;
  return <Layer key="pick" className="xh xn" on={{ b: onBack, ...(onSkip && { y: onSkip }) }}>
    <div className="xn-say"><h1>Start your own rocket company</h1><p>You have a shed, £100 and one small rocket. Take jobs, buy better parts and work your way up to a starbase and Mars. Land safely and you keep your parts.</p><h2>What is it called?</h2></div>
    <div className="xn-names">{NAMES.map((n, i) => <button key={n} type="button" data-first={!i || undefined} onClick={() => use(n)}>{n}</button>)}<button type="button" className="is-own" onClick={() => { uiSound('open'); setOwn(true); }}>Spell out my own</button></div>
    <footer className="xh-foot"><span /><Hints of={[['a', 'Choose'], ...(onSkip ? [['y', 'Look round first'] as ['y', string]] : []), ['b', 'Back']]} /></footer></Layer>;
}
