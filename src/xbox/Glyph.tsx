/** Button pictures, coloured as on the controller, and the row of hints along the bottom of a screen. */
import type { ReactNode } from 'react';
import type { Btn } from './pad';
const TEXT: Partial<Record<Btn, string>> = { a: 'A', b: 'B', x: 'X', y: 'Y', lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', l3: 'L', r3: 'R' };
export type Pic = Btn | 'ls' | 'rs' | 'dpad';
export function Glyph({ b }: { b: Pic }): ReactNode {
  if (b === 'menu') return <i className="tv-g is-small" role="img" aria-label="Menu button"><svg viewBox="0 0 24 24"><path d="M6 8h12M6 12h12M6 16h12" /></svg></i>;
  if (b === 'view') return <i className="tv-g is-small" role="img" aria-label="View button"><svg viewBox="0 0 24 24"><path d="M5 6h9v7H5zM10 11h9v7h-9z" /></svg></i>;
  if (b === 'dpad' || b === 'up' || b === 'down' || b === 'left' || b === 'right') return <i className="tv-g is-small" role="img" aria-label="D-pad"><svg viewBox="0 0 24 24"><path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5z" /></svg></i>;
  if (b === 'ls' || b === 'rs') return <i className="tv-g is-stick" role="img" aria-label={b === 'ls' ? 'Left stick' : 'Right stick'}>{b === 'ls' ? 'L' : 'R'}</i>;
  return <i className={`tv-g is-${b}`} role="img" aria-label={`${TEXT[b]} button`}>{TEXT[b]}</i>;
}
export const Hints = ({ of }: { of: [Pic, string][] }): ReactNode => <div className="tv-hints">{of.map(([b, t]) => <span key={b + t}><Glyph b={b} />{t}</span>)}</div>;
