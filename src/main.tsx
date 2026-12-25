import { createRoot } from 'react-dom/client';
import { App } from '@/ui/App';
import { canDraw, comeBack, Game } from '@/game/Game';
import { guard, isXbox, isXboxApp } from '@/render/guard';
import { startPadPointer } from '@/game/padPointer';
import { lockOn } from '@/career/parts';
import { onLocked, startCareer, useCareer } from '@/career/state';
import { seedStats, startClock } from '@/career/stats';
import { db } from '@/data';
import { dropLocal, findLocal } from '@/data/local';
import { startCloud } from '@/data/cloud';
import { setPickLock, toast } from '@/ui/kit';
import { useShell } from '@/game/shell';
import { TV } from '@/xbox/tv';

const canvas = document.getElementById('view') as HTMLCanvasElement;
createRoot(document.getElementById('ui')!).render(<App />);
document.getElementById('boot')?.remove();

const debug = import.meta.env.DEV || new URLSearchParams(location.search).has('debug');
guard.open(); if (TV) void import('@/xbox').then((m) => m.startXbox()); else if (isXboxApp()) startPadPointer();
if (!canDraw()) { if (guard.recent() || isXbox()) comeBack(); else useShell.setState({ error: { title: 'This browser cannot draw the game', text: 'APOGEE needs WebGL 2. A current Chrome, Edge, Firefox or Safari has it. If yours is up to date, look for a setting called hardware acceleration and switch it on.', reload: true } }); }
else {
  const game = new Game(canvas); startCareer(); startClock(); onLocked((u) => toast(`You need ${u.name} for that. It is £${u.price.toLocaleString('en-GB')} in the shop.`, { kind: 'bad' })); setPickLock((k) => useCareer.getState().on ? lockOn(k, useCareer.getState().owned)?.name ?? null : null); void db.ready?.().then(() => db.listFlights()).then(seedStats).catch(() => { /* nothing to count */ }); addEventListener('apogee:skip', () => game.skipStep());
  const hooks = debug ? import('@/game/debug').then((m) => m.install(game)) : Promise.resolve();
  void hooks.then(() => findLocal(() => { if (!useShell.getState().booted) location.reload(); })).then(() => startCloud()).then(() => game.boot()).then(async () => { if (TV) (await import('@/xbox/probe')).startProbe(game.engine); }).catch((e: unknown) => { console.error(e); guard.report('stuck', { why: String(e).slice(0, 300) }); if (dropLocal()) { location.reload(); return; } useShell.setState({ error: { title: 'It did not start', text: 'Something went wrong while opening the workshop. Starting again usually sorts it out.', reload: true } }); });
}
