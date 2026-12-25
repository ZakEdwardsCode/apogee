/** Which Xbox screen goes with which phase. A phase that is missing here falls back to the phone's screen. */
import type { ComponentType } from 'react';
import type { Phase } from '@/core/store';
import { ArmedTv } from './Armed';
import { BuildScreen } from './BuildScreen';
import { FieldTv } from './Field';
import { FlightTv } from './Flight';
import { LogbookScreen } from './LogbookScreen';
import { ResultsScreen } from './ResultsScreen';
export const SCREENS: Partial<Record<Phase, ComponentType>> = {
  workshop: BuildScreen,
  field: FieldTv,
  armed: ArmedTv,
  flight: FlightTv,
  results: ResultsScreen,
  logbook: LogbookScreen,
};
