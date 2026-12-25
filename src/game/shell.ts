/** What the page around the picture needs to know: covers, errors, and how far the start-up has got. */
import { create } from 'zustand';
import type { SiteId } from '@/core/types';

export interface Shell {
  /** 'clear' = picture visible, 'fade' = quick sheet, 'load' = sheet with progress bar */
  cover: 'clear' | 'fade' | 'load';
  error: { title: string; text: string; reload: boolean } | null;
  booted: boolean;
  /** bumps when a photo has been taken */
  flash: number;
  /** the launch site that is loaded, if any */
  place: SiteId | null;
}
export const useShell = create<Shell>()(() => ({ cover: 'load', error: null, booted: false, flash: 0, place: null }));
export const FADE_MS = 260;
export const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
export const nextFrame = (): Promise<void> => new Promise((r) => { let done = false; const f = (): void => { if (!done) { done = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 120); });
