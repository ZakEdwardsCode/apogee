/** The Xbox loading screen: the place you are off to, edge to edge, with one true thing about rockets over it. */
import { useEffect, useState, type ReactNode } from 'react';
import { homeSite, useCareer } from '@/career/state';
import { useGame } from '@/core/store';
import { useShell } from '@/game/shell';
import { FACTS } from '@/ui/facts';
import './Cover.css';

export function XboxCover(): ReactNode {
  const cover = useShell((s) => s.cover), load = useGame((s) => s.loading), booted = useShell((s) => s.booted), site = useGame((s) => s.launch.site), home = useCareer(homeSite), [n, setN] = useState(() => Math.floor(Math.random() * FACTS.length)), loading = cover === 'load', k = load?.progress ?? 0;
  useEffect(() => { if (!loading) return; setN((i) => (i + 1) % FACTS.length); const t = setInterval(() => setN((i) => (i + 1) % FACTS.length), 7000); return () => clearInterval(t); }, [loading]);
  const pic = /workshop/i.test(load?.label ?? '') ? 'workshop' : booted ? site : home;
  return <div className={`tc is-${cover}`} aria-hidden={cover === 'clear'}>{loading && <><img src={`/assets/xbox/${pic}.webp`} alt="" /><div className="tc-say" role="status"><small>Did you know?</small><p key={n}>{FACTS[n]}</p></div>
    <div className="tc-foot"><span>{load?.label ?? 'Getting ready'}</span><div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(k * 100)} aria-label={load?.label ?? 'Loading'}><i style={{ transform: `scaleX(${k})` }} /></div></div></>}</div>;
}
