/** True in our Xbox app. Add ?tv to the address to see the Xbox version on a computer (arrows, Enter = A, Escape = B, X, Y, Q = LB, E = RB, M = Menu, V = View). */
import { isXboxApp } from '@/render/guard';
export const TV = isXboxApp() || (typeof location !== 'undefined' && new URLSearchParams(location.search).has('tv'));
