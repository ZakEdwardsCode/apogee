/** Which Xbox screen goes with which phase. A phase that is missing here falls back to the phone's screen. */
import type { ComponentType } from 'react';
import type { Phase } from '@/core/store';
import { BuildScreen } from './BuildScreen';
import { ResultsScreen } from './ResultsScreen';
import { LogbookScreen } from './LogbookScreen';
export const SCREENS: Partial<Record<Phase, ComponentType>> = {
  workshop: BuildScreen,
  results: ResultsScreen,
  logbook: LogbookScreen,
};
