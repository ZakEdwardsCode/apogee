/** The Xbox version. Phones and computers never load this folder's screens. Each phase has its own file in screens/. */
import { useEffect, type ReactNode } from 'react';
import { useGame } from '@/core/store';
import { Fps } from './Fps';
import { startPad } from './pad';
import { SCREENS } from './screens';
import './tv.css';

export function XboxExtras(): ReactNode { useEffect(() => { document.documentElement.classList.add('is-tv-app'); }, []); return <Fps />; }
export function XboxScreen({ phone }: { phone: ReactNode }): ReactNode { const S = SCREENS[useGame((s) => s.phase)]; return S ? <S /> : phone; }
let on = false; export function startXbox(): void { if (!on) { on = true; startPad(); } }
