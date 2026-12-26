/** Everything alive that is not a person or a plant. */
import * as THREE from 'three';
import type { Now } from './now';
import type { Places } from './places';
export interface Life { group: THREE.Group; update(n: Now): void }
export function makeLife(_places: Places): Life { return { group: new THREE.Group(), update() { /* to come */ } }; }
