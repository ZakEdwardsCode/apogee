import * as THREE from 'three';
import type { Environment } from '../src/render/environment';
import { curvatureDrop } from '../src/render/curvature';
import type { SiteId } from '../src/core/types';

const hash = (x: number, z: number): number => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
const vn = (x: number, z: number): number => { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };
const fbm = (x: number, z: number, o = 6): number => { let a = 0.5, s = 0; for (let i = 0; i < o; i++) { s += a * vn(x, z); x = x * 2.03 + 11.3; z = z * 2.03 + 5.7; a *= 0.5; } return s; };

/** Stand-in terrain: enough shape to judge light, haze, shoreline and the join with the globe. */
export function testHeight(site: SiteId, x: number, z: number): number {
  const r = Math.hypot(x, z);
  if (site === 'coast') { const n = fbm(x / 160, z / 160); const isl = 1 - Math.hypot(x / 420, (z + 60) / 260); return Math.max(-9, isl * 5 + (n - 0.5) * 5 + 0.6 + (r < 40 ? 0 : 0)); }
  const flat = THREE.MathUtils.smoothstep(r, 120, site === 'alpine' ? 1500 : 3500);
  if (site === 'desert') { const m = fbm(x / 2600, z / 2600); return flat * (THREE.MathUtils.smoothstep(m, 0.52, 0.56) * 260 + THREE.MathUtils.smoothstep(m, 0.6, 0.63) * 160) + fbm(x / 60, z / 60) * 1.5 * flat; }
  if (site === 'alpine') { const m = fbm(x / 3000 + 3, z / 3000); const ridge = 1 - Math.abs(fbm(x / 1700, z / 1700) * 2 - 1); return flat * (ridge * ridge * 2600 * m - 1000); }
  const cr = fbm(x / 900, z / 900); return flat * (cr - 0.45) * (site === 'moon' ? 700 : 420) + (fbm(x / 25, z / 25) - 0.5) * 0.6;
}

export function makeTestScene(env: Environment, site: SiteId): THREE.Group {
  const g = new THREE.Group();
  const size = 64000, seg = 420, pos: number[] = [], idx: number[] = [], col: number[] = [];
  const warp = (t: number): number => Math.sign(t) * Math.pow(Math.abs(t), 3.2) * size / 2;
  const c = new THREE.Color();
  for (let j = 0; j <= seg; j++) for (let i = 0; i <= seg; i++) {
    const x = warp(i / seg * 2 - 1), z = warp(j / seg * 2 - 1), h = testHeight(site, x, z); pos.push(x, h - curvatureDrop(Math.hypot(x, z), site), z);
    const n = vn(x / 7, z / 7) * 0.2 + 0.85, s = Math.abs(testHeight(site, x + 20, z) - h) / 20;
    if (site === 'coast') c.setRGB(0.72, 0.6, 0.42).lerp(new THREE.Color(0.13, 0.27, 0.05), THREE.MathUtils.smoothstep(h, 1.6, 2.6));
    else if (site === 'desert') c.setRGB(0.62, 0.36, 0.2).lerp(new THREE.Color(0.5, 0.2, 0.1), Math.min(1, s * 2));
    else if (site === 'alpine') c.setRGB(0.16, 0.27, 0.06).lerp(new THREE.Color(0.24, 0.22, 0.2), Math.min(1, s * 1.7)).lerp(new THREE.Color(0.85, 0.88, 0.92), THREE.MathUtils.smoothstep(h, 350, 700) * (1 - Math.min(1, s * 0.8)));
    else if (site === 'mars') c.setRGB(0.5, 0.23, 0.1); else c.setRGB(0.15, 0.145, 0.14);
    col.push(c.r * n, c.g * n, c.b * n);
  }
  for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + seg + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })); ground.receiveShadow = ground.castShadow = true;
  env.applyTerrainBlend(ground.material);
  g.add(ground);
  const base = testHeight(site, 0, 0);
  const add = (geom: THREE.BufferGeometry, m: THREE.MeshPhysicalMaterialParameters, x: number, y: number, z: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(geom, new THREE.MeshPhysicalMaterial(m)); mesh.position.set(x, base + y, z); mesh.castShadow = mesh.receiveShadow = true; env.applyHaze(mesh.material); g.add(mesh); return mesh;
  };
  const ball = new THREE.SphereGeometry(0.5, 48, 32);
  add(ball, { color: '#ffffff', roughness: 0.9 }, -3.2, 0.5, 0); add(ball, { color: '#777', roughness: 0.5 }, -2.1, 0.5, 0);
  add(ball, { color: '#dfe3e8', metalness: 1, roughness: 0.08 }, -1, 0.5, 0.2); add(ball, { color: '#e0a35a', metalness: 1, roughness: 0.35 }, 2.6, 0.5, 0.2);
  add(ball, { color: '#ff5a1f', roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05 }, 3.7, 0.5, 0);
  const rk = { color: '#ffffff', roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06 }, or = { ...rk, color: '#ff5a1f' };
  const rocket = new THREE.Group(); rocket.name = 'rocket';
  const part = (geom: THREE.BufferGeometry, m: THREE.MeshPhysicalMaterialParameters, y: number): void => { const o = add(geom, m, 0, 0, 0); o.position.set(0, y, 0); rocket.add(o); };
  part(new THREE.CylinderGeometry(0.16, 0.16, 2.2, 48), rk, 1.4); part(new THREE.CylinderGeometry(0.163, 0.163, 0.3, 48), or, 1.9);
  const nose = Array.from({ length: 24 }, (_, i) => new THREE.Vector2(0.16 * Math.sqrt(1 - (i / 23) ** 1.7), i / 23 * 0.8)); part(new THREE.LatheGeometry(nose, 48), or, 2.5);
  for (let i = 0; i < 4; i++) { const f = add(new THREE.BoxGeometry(0.34, 0.45, 0.012), or, 0, 0, 0); const a = i * Math.PI / 2 + 0.4; f.position.set(Math.cos(a) * 0.32, 0.55, -Math.sin(a) * 0.32); f.rotation.y = a; rocket.add(f); }
  add(new THREE.CylinderGeometry(0.7, 0.85, 0.3, 40), { color: '#8a8f96', roughness: 0.7, metalness: 0.2 }, 0, 0.1, 0);
  rocket.position.y = base; g.add(rocket);
  return g;
}
