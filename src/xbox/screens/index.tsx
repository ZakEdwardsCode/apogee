/** Which Xbox screen goes with which phase. A phase that is missing here falls back to the phone's screen. */
import type { ComponentType } from 'react';
import type { Phase } from '@/core/store';
import { ArmedTv } from './Armed';
import { FieldTv } from './Field';
import { FlightTv } from './Flight';
export const SCREENS: Partial<Record<Phase, ComponentType>> = {
  field: FieldTv,
  armed: ArmedTv,
  flight: FlightTv,
};
