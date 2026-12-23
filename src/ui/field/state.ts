/** Things only the 3-D side knows while the player is on foot. The game writes these about ten times a second. */
import { create } from 'zustand';
import type { DesignAnalysis } from '@/core/types';

export interface FieldInfo {
  /** where the camera looks: radians clockwise from north */
  heading: number;
  /** player to rail foot in metres, or null before the rail is planted */
  distance: number | null;
  /** direction from the player to the rail foot (or to the next thing to fetch), radians clockwise from north */
  bearing: number | null;
}
export const useFieldInfo = create<FieldInfo>()(() => ({ heading: 0, distance: null, bearing: null }));
export const setFieldInfo = (f: Partial<FieldInfo>): void => useFieldInfo.setState(f);

/** How far back to stand, after the hobby codes: more total push, more distance. */
export function safeDistance(a: DesignAnalysis | null, clusters: number[]): number {
  if (!a) return 30;
  const impulse = a.stages.reduce((s, st, i) => s + (st.motor?.totalImpulse ?? 0) * (clusters[i] ?? 1), 0);
  return impulse < 320 ? 15 : impulse < 640 ? 30 : impulse < 2560 ? 60 : 90;
}
