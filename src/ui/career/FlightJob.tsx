/** In the air: how close you are to being paid, and the parachute in your own hands. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { emit, set, useGame } from '@/core/store';
import { SITES } from '@/core/sites';
import { pulled, took, useCareer } from '@/career/state';
import { CHAPTERS } from '@/career/jobs';
import { chuteRipQ } from '@/sim/vehicle';
import { missionById } from '@/ui/missions/missions';
import { Icon, cx, uiSound, useFormat } from '@/ui/kit';
import './career.css';

function Target(): ReactNode {
  const id = useGame((s) => s.missionId), s = useGame((g) => g.snap), site = useGame((g) => g.launch.site), career = useCareer((c) => c.on), rex = useCareer((c) => c.rex), F = useFormat(), top = useRef(0), said = useRef(0); const alt = s?.altitude ?? 0; top.current = s && s.t < 0.3 ? 0 : Math.max(top.current, alt);
  const goals = [...(missionById(id)?.stars.map((g) => g.height).filter((h): h is number => !!h).map((h) => ({ h, who: 'star' as const })) ?? []), ...(career ? CHAPTERS.filter((c) => c.site === site && !rex.includes(c.no)).map((c) => ({ h: c.rex.height, who: 'rex' as const })) : [])].sort((a, b) => a.h - b.h).filter((g, i, l) => !i || g.h !== l[i - 1]!.h);
  const passed = goals.filter((g) => top.current >= g.h).length; useEffect(() => { if (passed > said.current) { said.current = passed; uiSound('star'); } if (!top.current) said.current = 0; }, [passed]); if (!goals.length || !s) return null;
  const next = goals[passed], star = goals.filter((g) => g.who === 'star'), last = next ?? goals[goals.length - 1]!; if (!star.length && last.who === 'rex' && top.current < last.h * 0.5) return null;
  return <div className={cx('hf-goal', !next && 'is-done')}><Icon name={last.who === 'rex' ? 'trophy' : next ? 'starOutline' : 'star'} size={20} /><div><span>{next ? <>{last.who === 'rex' ? 'Rex’s record' : 'Target'} <b>{F(next.h, 'altitude').text}</b></> : <b>{last.who === 'rex' ? 'You beat Rex’s record' : 'Height target reached'}</b>}</span><i><i style={{ transform: `scaleX(${next ? Math.min(1, top.current / next.h) : 1})` }} /></i></div></div>;
}
function Chute(): ReactNode {
  const s = useGame((g) => g.snap), main = useGame((g) => g.design.recovery.main), events = useGame((g) => g.events), site = useGame((g) => g.launch.site), F = useFormat(), [mine, setMine] = useState(false), [open, setOpen] = useState(false); const out = events.some((e) => e.bodyId === 0 && ['main', 'chuteFail', 'touchdown', 'impact', 'breakup', 'motorBurst'].includes(e.type));
  const falling = !!s && s.phase === 'descent', h = s?.heightAboveGround ?? 0; const can = !!s && !!main && !!SITES[site].atmosphere && !out && !open && (s.phase === 'boost' || s.phase === 'coast' || falling);
  const act = (): void => { if (!can) return; if (!mine) { uiSound('snap'); took(); emit('takeOver'); setMine(true); return; } if (!falling) return; uiSound('success'); pulled(h); emit('pullChute'); setOpen(true); };
  useEffect(() => { if (mine && falling && !open) set({ timeScale: 1 }); }, [mine, falling]); // eslint-disable-line react-hooks/exhaustive-deps
  const ref = useRef(act); ref.current = act; useEffect(() => { const k = (e: KeyboardEvent): void => { if (e.code === 'Space' && !e.repeat && !(e.target as Element | null)?.closest?.('button,input')) { e.preventDefault(); ref.current(); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  if (!can || !s) return null; if (!mine) return <button type="button" className="ak-card hf-take" onClick={act}><Icon name="hand" size={20} />Open the parachute myself</button>;
  const tears = s.dynamicPressure > chuteRipQ(main!.diameter) * 0.9, need = Math.max(22, s.speed * 1.9 + 8), now = falling && h < need * 1.5, late = falling && h < need;
  return <button type="button" className={cx('hf-pull', falling && 'is-live', tears && 'is-fast', now && !tears && 'is-now', late && 'is-late')} onClick={act} disabled={!falling}><Icon name="chute" size={34} /><b>{!falling ? 'Wait for the top' : 'Open'}</b><small>{!falling ? 'Then open it when you are ready' : tears ? 'Too fast: it would tear' : late ? 'Now!' : now ? 'About now' : `${F(h, 'altitude').text} up`}</small></button>;
}
export function FlightJob(): ReactNode { return <div className="hf"><Target /><Chute /></div>; }
