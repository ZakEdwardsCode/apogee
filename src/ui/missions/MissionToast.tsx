import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useGame } from '@/core/store';
import { Icon, cx, uiSound } from '@/ui/kit';
import type { MissionResult } from './missions';
import { awardMission } from './progress';
import './missions.css';

/**
 * Watches `lastFlight`: when a mission flight finishes it saves the stars and announces them.
 * Mount once near the app root. Pass `result` to show a given result instead.
 */
export function MissionToast({ result }: { result?: MissionResult }): ReactNode {
  const flight = useGame((s) => s.lastFlight), phase = useGame((s) => s.phase);
  const [won, setWon] = useState<MissionResult | null>(null);
  useEffect(() => {
    if (result) { setWon(result); return; }
    if (!flight?.missionId || phase !== 'results') { setWon(null); return; }
    let live = true, timers: number[] = [];
    void awardMission(flight).then((a) => {
      if (!live || !a || a.result.stars <= a.before) return; // only cheer for something new
      setWon(a.result);
      timers = [...Array.from({ length: a.result.stars }, (_, i) => window.setTimeout(() => uiSound('star'), 350 + i * 320)), window.setTimeout(() => setWon(null), 6500)];
    }).catch(() => { /* the report still shows the goals */ });
    return () => { live = false; timers.forEach(clearTimeout); };
  }, [flight, phase, result]);
  if (!won) return null;
  return createPortal(
    <div className="am-toast" role="status" onClick={() => setWon(null)}>
      <span className="am-toast-stars" aria-label={`${won.stars} of 3 stars`}>{[0, 1, 2].map((i) => <Icon key={i} name={i < won.stars ? 'star' : 'starOutline'} size={i === 1 ? 52 : 42} className={cx(i < won.stars && 'is-won')} style={{ flex: 'none', animationDelay: `${0.35 + i * 0.32}s` } as CSSProperties} />)}</span>
      <span><small>{won.stars === 3 ? 'All three stars' : 'Mission complete'}</small><b>{won.mission.title}</b></span>
    </div>, document.body);
}
