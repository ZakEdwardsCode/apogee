import { Suspense, lazy, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useEquationBus } from '@/ui/kit/eqbus';
import type { EquationId } from './ids';
import type { LearnContext } from './context';
import './learn.css';
const Popover = lazy(() => import('./card').then((m) => ({ default: m.EquationPopover })));
const Card = lazy(() => import('./card').then((m) => ({ default: m.EquationCard })));
const Grid = lazy(() => import('./library').then((m) => ({ default: m.Library })));

/** Mount once near the app root. Shows whichever equation openEquation() asked for. */
export function EquationHost(): ReactNode {
  const t = useEquationBus((s) => s.open); if (!t) return null;
  return createPortal(<Suspense fallback={null}><Popover target={t} /></Suspense>, document.body);
}
/** The card body on its own, for embedding in a page. */
export const EquationCard = (p: { id: EquationId; ctx: LearnContext | null; compact?: boolean }): ReactNode => <Suspense fallback={null}><Card {...p} /></Suspense>;
/** Every equation as a browsable grid (for the logbook or a help sheet). */
export const EquationLibrary = (): ReactNode => <Suspense fallback={null}><Grid /></Suspense>;
