/** For the Xbox screens: what the player is holding and how far the next thing is, plus where the camera looks, fresh every frame. */
import { create } from 'zustand';
export interface Errand { held: 'rail' | 'rocket' | null; /** metres to the next thing, or null */ away: number | null; /** metres still to go before it is safe */ short: number; busy: boolean; /** the rocket is on the rail already */ loaded: boolean }
export const useErrand = create<Errand>()(() => ({ held: null, away: null, short: 0, busy: false, loaded: false }));
/** radians clockwise from north; read it in an animation frame, it does not announce changes */
export const facing = { heading: 0, goal: null as number | null };
