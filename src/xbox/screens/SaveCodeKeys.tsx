/** Letters to pick from with the D-pad. */
import type { ReactNode } from 'react';
import { uiSound } from '@/ui/kit';
export const Keys = ({ letters, columns, onKey }: { letters: string[]; columns: number; onKey: (k: string) => void }): ReactNode =>
  <div className="xk-keys" style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}>{letters.map((k, i) => <button key={k} type="button" data-first={!i || undefined} onClick={() => { uiSound('tap'); onKey(k); }}>{k}</button>)}</div>;
