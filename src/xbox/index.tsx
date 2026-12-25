/** The Xbox version. Phones and computers never load this folder's screens. Each phase has its own file in screens/. */
import { useEffect, type ReactNode } from 'react';
import { emit, useGame } from '@/core/store';
import { useShell } from '@/game/shell';
import { ToastHost, uiSound } from '@/ui/kit';
import { Fps } from './Fps';
import { Hints } from './Glyph';
import { Layer } from './Layer';
import { startPad, usePad } from './pad';
import { SCREENS } from './screens';
import { ClashTv } from './screens/SaveCode';
import { SettingsOver } from './screens/Settings';
import './tv.css';

export function XboxExtras(): ReactNode { useEffect(() => { document.documentElement.classList.add('is-tv-app'); }, []); return <><ToastHost /><SettingsOver /><ClashTv /><Fps /></>; }
/** walking about at home: any direction on the D-pad, or Menu, opens the hub */
function HubDoor(): ReactNode {
  const open = (): void => { if (useShell.getState().cover !== 'clear') return; uiSound('open'); emit('go', { phase: 'site' }); };
  usePad({ menu: open, up: open, down: open, left: open, right: open }); return <div className="tv-stroll"><Hints of={[['menu', 'Jobs and everything else']]} /></div>;
}
/** a phone screen with no Xbox version of its own can still be used with the D-pad */
const Borrowed = ({ children }: { children: ReactNode }): ReactNode => <Layer on={{ b: () => emit('go', { phase: 'site' }) }}>{children}</Layer>;
export function XboxScreen({ phone }: { phone: ReactNode }): ReactNode {
  const phase = useGame((s) => s.phase), stroll = useGame((s) => s.fieldStep === 'stroll'), S = SCREENS[phase];
  return phase === 'field' && stroll ? <>{S && <S />}<HubDoor /></> : S ? <S /> : ['workshop', 'results', 'logbook'].includes(phase) ? <Borrowed key={phase}>{phone}</Borrowed> : phone;
}
/** the error card, with a button the controller can press */
export const XboxError = ({ children }: { children: ReactNode }): ReactNode => <Layer>{children}</Layer>;
let on = false; export function startXbox(): void { if (!on) { on = true; startPad(); addEventListener('tv:move', () => uiSound('hover')); } }
