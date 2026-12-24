import { useEffect, useState, type ReactNode } from 'react';
import { emit, useGame } from '@/core/store';
import { AccountButton } from '@/ui/account';
import { Button, IconButton } from '@/ui/kit';
import { openCareer, openSandbox } from '@/ui/career';
import { CHAPTERS } from '@/career/jobs';
import { chapterOf, useCareer } from '@/career/state';
import { SettingsSheet } from './SettingsSheet';
import './title.css';

/** the flight that draws itself over the name: up fast, over the top, down gently */
const Arc = (): ReactNode => (
  <svg className="ti-arc" viewBox="0 0 560 96" aria-hidden="true"><path className="ti-path" pathLength={1} d="M14 94C70 10 170 8 262 8C372 8 470 34 540 88" /><g className="ti-dot"><path d="M0-15C5-10 6-4 6 2V10H-6V2C-6-4-5-10 0-15Z" fill="#ff5a1f" /><path d="M-6 3L-11 12H-6ZM6 3L11 12H6Z" fill="#14213d" /></g><path d="M262 22V34" stroke="#8b98b3" strokeWidth="2.500" strokeLinecap="round" /></svg>
);
export function TitleScreen(): ReactNode {
  const [settings, setSettings] = useState(false); const loading = useGame((s) => s.loading); const c = useCareer();
  useEffect(() => { const k = (e: KeyboardEvent): void => { if (e.key === 'Enter' && document.activeElement === document.body) openCareer(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  return (
    <div className="ak-root ti-root">
      <main className="ak-card ti-box">
        <Arc /><h1>APOGEE</h1>
        <p>Build rockets, take on jobs, and grow from a shed to a starbase.</p>
        <div className="ti-go"><Button variant="primary" size="l" icon="play" disabled={!!loading} onClick={openCareer}>{c.company ? 'Carry on' : 'Play'}</Button><Button size="l" icon="rocket" disabled={!!loading} onClick={openSandbox}>Sandbox</Button><Button size="l" icon="book" className="ti-log" aria-label="Logbook" onClick={() => emit('go', { phase: 'logbook' })}>Logbook</Button></div>
        <small>{loading ? `${loading.label} ${Math.round(loading.progress * 100)}%` : c.company ? <><b>{c.company}</b>, day {c.day}. {CHAPTERS[chapterOf(c) - 1]!.name}, £{Math.round(c.cash).toLocaleString('en-GB')}</> : 'Sandbox has every part unlocked, on all five sites.'}</small>
      </main>
      <div className="ti-corner"><AccountButton /><IconButton icon="settings" label="Settings" onClick={() => setSettings(true)} /></div>
      <SettingsSheet open={settings} onClose={() => setSettings(false)} />
    </div>
  );
}
