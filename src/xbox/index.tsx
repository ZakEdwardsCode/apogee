/** The Xbox version. Phones and computers never load this folder's screens. Each phase has its own file in screens/. */
import type { ReactNode } from 'react';
import { Fps } from './Fps';
import './tv.css';
export const XboxExtras = (): ReactNode => <Fps />;
