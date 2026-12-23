import { useState, type ReactNode } from 'react';
import { useGame } from '@/core/store';
import { Icon, PartTag, cx, uiSound } from '@/ui/kit';
import { missionNumber } from './MissionPicker';
import { missionById } from './missions';
import './missions.css';

/** The current mission and its three goals, for the field and the countdown. Shows nothing on a free flight. */
export function MissionChip({ defaultOpen = false }: { defaultOpen?: boolean }): ReactNode {
  const m = missionById(useGame((s) => s.missionId)); const [open, setOpen] = useState(defaultOpen);
  if (!m) return null;
  return (
    <section className={cx('ak-card am-chip', open && 'is-open')}><button type="button" aria-expanded={open} onClick={() => { uiSound(open ? 'close' : 'open'); setOpen(!open); }}><PartTag>{missionNumber(m)}</PartTag><b>{m.title}</b><Icon name={open ? 'up' : 'down'} size={18} /></button>
      {open && <ol>{m.stars.map((g, i) => <li key={i}><Icon name="starOutline" size={16} />{g.text}</li>)}</ol>}</section>
  );
}
