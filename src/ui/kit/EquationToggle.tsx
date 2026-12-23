import type { ReactNode } from 'react';
import { set, useGame } from '@/core/store';
import { Tooltip, cx } from './controls';
import { Icon } from './icons';
import { uiSound } from './sound';
/** The quiet ƒ button for a screen corner. */
export function EquationToggle({ onPicture, className }: { onPicture?: boolean; className?: string }): ReactNode {
  const on = useGame((s) => s.showEquations);
  return <Tooltip text={on ? 'Hide the equation marks' : 'Show which numbers have an equation behind them'}><button type="button" className={cx('ak-func', on && 'is-on', onPicture && 'on-picture', className)} aria-pressed={on} aria-label="Show equations" onClick={() => { uiSound('tap'); set({ showEquations: !on }); }}><Icon name="func" size={20} /></button></Tooltip>;
}
