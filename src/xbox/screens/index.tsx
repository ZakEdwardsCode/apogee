/** Which Xbox screen goes with which phase. A phase that is missing here falls back to the phone's screen. */
import type { ComponentType } from 'react';
import type { Phase } from '@/core/store';
import { ArmedTv } from './Armed';
import { BuildScreen } from './BuildScreen';
import { FieldTv } from './Field';
import { FlightTv } from './Flight';
import { HubTv } from './Hub';
import { LogbookScreen } from './LogbookScreen';
import { ResultsScreen } from './ResultsScreen';
import { TitleTv } from './Title';
export const SCREENS: Partial<Record<Phase, ComponentType>> = {
  title: TitleTv, site: HubTv, field: FieldTv, armed: ArmedTv, flight: FlightTv,
  workshop: BuildScreen, results: ResultsScreen, logbook: LogbookScreen,
};
