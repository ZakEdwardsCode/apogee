import { expect, it } from 'vitest';
import * as THREE from 'three';
import { Shape } from './shape';
import { Solids } from './solid';
it('walls stop you, floors hold you, and a doorway lets you through', () => {
  const s = new Shape(); s.box(4, 3, .2, '#fff', -3, 0, 0).box(4, 3, .2, '#fff', 3, 0, 0).box(10, .2, 4, '#fff', 0, 3, 0); s.box(.1, .1, .1, '#fff', 0, 1, 0); const g = s.done(), S = new Solids().add(g.userData.solid as Float32Array);
  const p = new THREE.Vector3(3, 0, .3); S.push(p, 1, .34); expect(p.z).toBeCloseTo(.44, 2); const d = new THREE.Vector3(0, 0, .1); expect(S.push(d, 1, .34)).toBeNull(); expect(S.floor(0, 0, 4)).toBeCloseTo(3.2, 3); expect(S.floor(0, 0, 2)).toBeNull(); expect(S.ray(new THREE.Vector3(3, 1, 3), 0, 0, -1, 9)).toBeCloseTo(2.9, 3);
});
