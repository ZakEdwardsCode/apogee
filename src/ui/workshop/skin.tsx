/** Lets the Xbox version draw the same settings its own way. Without a <SkinCtx.Provider> everything looks exactly as it does on a phone. */
import { createContext, useContext, type ComponentType, type ReactNode } from 'react';
import * as Kit from '@/ui/kit';
import { FinEditor as PhoneFin } from './FinEditor';

const Plain = ({ children }: { children: ReactNode }): ReactNode => children;
const phone = { Button: Kit.Button, More: Kit.More, PickGrid: Kit.PickGrid, Segmented: Kit.Segmented, Slider: Kit.Slider, Stat: Kit.Stat, Swatches: Kit.Swatches, TextField: Kit.TextField, Toggle: Kit.Toggle, FinEditor: PhoneFin, /** pictures and read-outs that sit beside the settings on a television */ Aside: Plain, Resize: null as null | ComponentType<{ onChange: (k: number) => void }> };
export type Skin = Partial<typeof phone>;
export const SkinCtx = createContext<Skin | null>(null);
const swap = <K extends keyof typeof phone>(k: K): NonNullable<(typeof phone)[K]> => { const F = (p: object): ReactNode => { const C = (useContext(SkinCtx)?.[k] ?? phone[k]) as ComponentType<object>; return <C {...p} />; }; F.displayName = k; return F as unknown as NonNullable<(typeof phone)[K]>; };

export const Button = swap('Button'), More = swap('More'), PickGrid = swap('PickGrid'), Segmented = swap('Segmented'), Slider = swap('Slider'), Stat = swap('Stat'), Swatches = swap('Swatches'), TextField = swap('TextField'), Toggle = swap('Toggle'), FinEditor = swap('FinEditor'), Aside = swap('Aside');
