/** Where the rail, the rocket and the launch box wait. */
import * as THREE from 'three';
import type { IWorld } from '@/core/contracts';
import type { Vec3 } from '@/core/types';

/** `top` is the height of the supporting surface above `position`; `heading` is the yaw of the thing's long axis (forward = sin, cos) */
export interface Spot { position: THREE.Vector3; heading: number; top: number }
interface Raw { position: Vec3; heading: number; top?: number }
type Named = 'railRack' | 'rocketStand' | 'console';

/** Uses the world's own furniture where it has any, and otherwise plain spots of ground in front of the player. */
export function spotOf(w: IWorld, _root: THREE.Object3D, _haze: (m: THREE.Material) => void): { rack: Spot; stand: Spot; console: Spot | null } {
  const props = (w as IWorld & { props?: Partial<Record<Named, Raw>> }).props ?? {}, s = w.spawn, a = Math.PI - s.heading;
  const get = (k: Named, right: number, ahead: number): Spot => {
    const p = props[k]; if (p) { // a rail lies across the rack's middle hooks, a rocket along the cradle's two V blocks
      const h = p.heading, out = k === 'railRack' ? 0.14 : 0, x = p.position[0] + Math.sin(h) * out, z = p.position[2] + Math.cos(h) * out; return { position: new THREE.Vector3(x, w.heightAt(x, z), z), heading: k === 'railRack' ? h + Math.PI / 2 : h, top: k === 'railRack' ? 0.965 : 0.875 }; }
    const x = s.position[0] + Math.sin(a) * ahead - Math.cos(a) * right, z = s.position[2] + Math.cos(a) * ahead + Math.sin(a) * right; return { position: new THREE.Vector3(x, w.heightAt(x, z), z), heading: a + Math.PI / 2, top: 0.5 };
  };
  return { rack: get('railRack', 2.4, 3), stand: get('rocketStand', -2.4, 3), console: props.console ? get('console', 0, 0) : null };
}
