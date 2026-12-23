/** Harness: ?screen=workshop|title|site|kit|equations&bg=bright|dark&part=motor&stage=0&design=<starter id>&eq=thrust&f=1 */
import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { editDesign, get, set, on, useGame } from '../src/core/store';
import type { PartRef } from '../src/core/types';
import { analyseDesign } from '../src/sim';
import { STARTER_DESIGNS } from '../src/sim/starters';
import * as kit from '../src/ui/kit';
import { EquationHost, EquationLibrary, openEquation, buildContext, loadEquations, EQUATION_IDS } from '../src/learn';
import { WorkshopScreen } from '../src/ui/workshop';
import { TitleScreen } from '../src/ui/title';
import { SiteScreen } from '../src/ui/site';

const q = new URLSearchParams(location.search); document.body.dataset.bg = q.get('bg') ?? 'bright'; const screen = q.get('screen') ?? 'workshop';
const start = STARTER_DESIGNS.find((d) => d.id === q.get('design')); if (start) set({ design: structuredClone(start) });
const run = (): void => set({ analysis: analyseDesign(get().design, get().launch) });
run(); useGame.subscribe((s) => s.design, run); useGame.subscribe((s) => s.launch, run); on('go', ({ phase }) => set({ phase }));
set({ phase: (['workshop', 'title', 'site'].includes(screen) ? screen : 'workshop') as 'workshop', showEquations: q.get('f') === '1', selected: q.get('part') ? { kind: q.get('part') as PartRef['kind'], stage: Number(q.get('stage') ?? 0) } : null });
if (q.get('imperial')) set((s) => ({ settings: { ...s.settings, imperial: true } }));
function App(): ReactNode {
  const p = useGame((s) => s.phase), d = useGame((s) => s.design);
  return <>{p !== 'site' && <div id="r"><kit.RocketProfile design={d} horizontal height={200} /></div>}{screen === 'equations' ? <div className="ak-root ak-scroll" style={{ background: '#fff', padding: 24 }}><EquationLibrary /></div> : p === 'title' ? <TitleScreen /> : p === 'site' ? <SiteScreen /> : <WorkshopScreen />}<EquationHost /><kit.ToastHost /></>;
}
createRoot(document.getElementById('app')!).render(<StrictMode><App /></StrictMode>);
if (q.get('eq')) setTimeout(() => openEquation(q.get('eq') as 'thrust', { anchor: document.querySelector('.ws-strip .ak-stat') }), 200);
Object.assign(window, { __ready: true, game: { get, set, editDesign }, learn: { openEquation, buildContext, loadEquations, EQUATION_IDS, card: () => import('../src/learn/card') }, STARTER_DESIGNS, analyseDesign, kit });
