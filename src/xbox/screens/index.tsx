/** Which Xbox screen goes with which phase. A phase that is missing here falls back to the phone's screen. */
import type { ComponentType } from 'react';
import type { Phase } from '@/core/store';
import { HubTv } from './Hub';
import { TitleTv } from './Title';
export const SCREENS: Partial<Record<Phase, ComponentType>> = {
  title: TitleTv,
  site: HubTv,
};
