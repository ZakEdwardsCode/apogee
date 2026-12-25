/** The name over the live world. One press and you are standing in it. */
import { useEffect, useState, type ReactNode } from 'react';
import { strollAt, useCareer } from '@/career/state';
import { emit } from '@/core/store';
import { useShell } from '@/game/shell';
import { uiSound } from '@/ui/kit';
import { Glyph } from '../Glyph';
import { Layer } from '../Layer';
import { toCareer } from './HubParts';
import { Naming } from './TitleName';
import './Hub.css';

const walk = (): void => { const at = useShell.getState().place; if (at) strollAt(at); emit('go', { phase: 'field' }); };
export function TitleTv(): ReactNode {
  const company = useCareer((c) => c.company), [naming, setNaming] = useState(false), [going, setGoing] = useState(false);
  useEffect(() => { if (!going) return; const t = setTimeout(walk, 380); return () => clearTimeout(t); }, [going]);
  const start = (): void => { if (going) return; uiSound('success'); if (company) { toCareer(); setGoing(true); } else setNaming(true); };
  if (naming && !going) return <Naming onDone={() => setGoing(true)} onBack={() => { uiSound('close'); setNaming(false); }} onSkip={() => setGoing(true)} />;
  return <Layer className={`xh xt${going ? ' is-going' : ''}`} on={{ a: start, menu: start }}>
    <svg className="xt-arc" viewBox="0 0 900 190" aria-hidden="true"><path pathLength={1} d="M20 182C120 20 280 14 430 14C610 14 770 70 872 178" /></svg>
    <h1>APOGEE</h1><p className="xt-sub">{company ? `Welcome back to ${company}` : 'Build rockets, take on jobs and grow from a shed to a starbase'}</p>
    <p className="xt-go">Press <Glyph b="a" /> to start</p>
  </Layer>;
}
