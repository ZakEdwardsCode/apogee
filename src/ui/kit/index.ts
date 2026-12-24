/** Shared UI kit. Import everything from '@/ui/kit'. Fonts, tokens and styles come with it. */
import '@fontsource-variable/rubik';
import '@fontsource-variable/spline-sans-mono';
import '../tokens.css';
import './kit.css';
import { useGame } from '@/core/store';

// the player's own "less movement" switch works like the system one: every stylesheet can key off :root[data-reduced-motion]
if (typeof document !== 'undefined') useGame.subscribe((s) => s.settings.reducedMotion, (on) => { document.documentElement.toggleAttribute('data-reduced-motion', on); }, { fireImmediately: true });

export { Icon, ICON_NAMES, type IconName } from './icons';
export * from './controls';
export { Slider, type SliderProps } from './Slider';
export { Stat, useTween, type StatProps } from './Stat';
export { LineChart, type LineChartProps, type Series, type ChartEvent, type RefLine } from './LineChart';
export * from './format';
export { RocketProfile, nosePath, finPath, noseRadius, rocketLayout, samePart, type RocketProfileProps } from './RocketProfile';
export { openEquation, closeEquation, focusControl, useEquationBus, type EquationTarget } from './eqbus';
export { setUiSound, uiSound } from './sound';
export { EquationToggle } from './EquationToggle';
export { PHONE, SIDEWAYS, useMedia } from './useMedia';
