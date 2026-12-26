/** Music and the sound of the air, made as you play. */
import type { Now } from './now';
export type Cue = 'found' | 'beacon' | 'top' | 'wing' | 'place' | 'end' | 'splash' | 'thunder';
export interface Sound { start(): void; update(n: Now): void; cue(c: Cue): void }
export function makeSound(): Sound { return { start() { /* to come */ }, update() { /* to come */ }, cue() { /* to come */ } }; }
