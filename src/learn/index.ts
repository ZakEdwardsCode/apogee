/** Equation layer. Mount <EquationHost /> once at the app root; then anything can call openEquation(id). */
export { EQUATION_IDS, type EquationId } from './ids';
export { openEquation, closeEquation, focusControl, useEquationBus, type EquationTarget } from '@/ui/kit/eqbus';
export { EquationToggle } from '@/ui/kit/EquationToggle';
export { EquationHost, EquationCard, EquationLibrary } from './host';
export { buildContext, useLearnContext, type LearnContext } from './context';
export type { Equation, SymbolDef } from './registry';
/** The registry pulls in KaTeX through the card, so load it lazily: (await loadEquations()).EQUATIONS */
export const loadEquations = (): Promise<typeof import('./registry')> => import('./registry');
