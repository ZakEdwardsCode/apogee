/** What the rest of the world is told every frame. */
import type * as THREE from 'three';
import type { Mode } from './hero';
export interface Now { dt: number; t: number; pos: THREE.Vector3; vel: THREE.Vector3; eye: THREE.Vector3; mode: Mode; speed: number; /** metres above the ground or sea */ height: number; /** metres above where you took off */ high: number; /** the motor is burning */ lit: boolean; /** 0..1 stillness at the top of a flight */ hush: number; /** m/s of rising air under you */ lift: number; night: number; storm: number; /** isle id, or 'sea' */ place: string; found: number }
