import { useEffect, useState, type ReactNode } from 'react';
import { emit, useGame } from '@/core/store';
import { AccountButton } from '@/ui/account';
import { Button, IconButton } from '@/ui/kit';
import { SettingsSheet } from './SettingsSheet';
import './title.css';

/** the flight that draws itself over the name: up fast, over the top, down gently */
const Arc = (): ReactNode => (
  <svg className="ti-arc" viewBox="0 0 560 96" aria-hidden="true"><path className="ti-path" pathLength={1} d="M14 94C70 10 170 8 262 8C372 8 470 34 540 88" /><g className="ti-dot"><path d="M0-15C5-10 6-4 6 2V10H-6V2C-6-4-5-10 0-15Z" fill="#ff5a1f" /><path d="M-6 3L-11 12H-6ZM6 3L11 12H6Z" fill="#14213d" /></g><path d="M262 22V34" stroke="#8b98b3" strokeWidth="2.500" strokeLinecap="round" /></svg>
);
export function TitleScreen(): ReactNode {
  const [settings, setSettings] = useState(false); const loading = useGame((s) => s.loading); const name = useGame((s) => s.design.name);
  useEffect(() => { const k = (e: KeyboardEvent): void => { if (e.key === 'Enter' && document.activeElement === document.body) emit('go', { phase: 'workshop' }); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  return (
    <div className="ak-root ti-root">
      <main className="ak-card ti-box">
        <Arc /><h1>APOGEE</h1>
        <p>Build a rocket. Carry it out. See how high it goes, and why.</p>
        <div className="ti-go"><Button variant="primary" size="l" icon="play" disabled={!!loading} onClick={() => emit('go', { phase: 'workshop' })}>Play</Button><Button size="l" icon="book" onClick={() => emit('go', { phase: 'logbook' })}>Logbook</Button></div>
        <small>{loading ? `${loading.label} ${Math.round(loading.progress * 100)}%` : <>On the bench: <b>{name}</b></>}</small>
      </main>
      <div className="ti-corner"><AccountButton /><IconButton icon="settings" label="Settings" onClick={() => setSettings(true)} /></div>
      <SettingsSheet open={settings} onClose={() => setSettings(false)} />
    </div>
  );
}
