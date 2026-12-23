import { createRoot } from 'react-dom/client';
import { App } from '@/ui/App';
import { canDraw, Game } from '@/game/Game';
import { useShell } from '@/game/shell';

const canvas = document.getElementById('view') as HTMLCanvasElement;
createRoot(document.getElementById('ui')!).render(<App />);
document.getElementById('boot')?.remove();

const debug = import.meta.env.DEV || new URLSearchParams(location.search).has('debug');
if (!canDraw()) useShell.setState({ error: { title: 'This browser cannot draw the game', text: 'APOGEE needs WebGL 2. A current Chrome, Edge, Firefox or Safari has it. If yours is up to date, look for a setting called hardware acceleration and switch it on.', reload: true } });
else {
  const game = new Game(canvas); addEventListener('apogee:skip', () => game.skipStep());
  const hooks = debug ? import('@/game/debug').then((m) => m.install(game)) : Promise.resolve();
  void hooks.then(() => game.boot()).catch((e: unknown) => { console.error(e); useShell.setState({ error: { title: 'It did not start', text: 'Something went wrong while opening the workshop. Starting again usually sorts it out.', reload: true } }); });
}
