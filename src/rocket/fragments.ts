/** Torn pieces of a particular rocket: used by explosions and by the sim's 'fragment' bodies. */
import * as THREE from 'three';
import type { RocketDesign } from '../core/types';
import { Geo, ZONE } from './geo';
import { finGeo } from './parts';
import { createSkin, setSkin, type SkinMaterial } from './skin';

/** curved panel with ragged edges, centred on its own middle */
function panel(R: number, arc: number, len: number, wall: number, seed: number): THREE.BufferGeometry {
  const g = new Geo(), N = 9, M = 7, j = (k: number) => (Math.sin(k * 12.9898 + seed * 78.233) * 43758.5453) % 1;
  for (const side of [1, -1]) {
    const b = g.count, r = side > 0 ? R : R - wall;
    for (let y = 0; y <= M; y++) for (let x = 0; x <= N; x++) {
      const ex = x === 0 || x === N ? j(y + (x ? 9 : 3)) * arc * 0.13 : 0, ey = y === 0 || y === M ? j(x + (y ? 40 : 20)) * len * 0.14 : 0;
      const a = (x / N - 0.5) * arc + ex, bend = 1 + 0.12 * Math.sin(y * 0.9 + seed);
      g.v(Math.cos(a) * r * bend - R, (y / M - 0.5) * len + ey, Math.sin(a) * r * bend, Math.cos(a) * side, 0, Math.sin(a) * side, a / 6.28319 + 0.25, (y / M) * len, side > 0 ? ZONE.skin : ZONE.raw);
    }
    const w = N + 1; for (let y = 0; y < M; y++) for (let x = 0; x < N; x++) { const a = b + y * w + x; if (side > 0) g.i.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); else g.i.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  }
  return g.build();
}
export interface ShardSet { panel: THREE.BufferGeometry; fin: THREE.BufferGeometry | null; skin: SkinMaterial; finSkin: SkinMaterial | null; dispose(): void }
export function makeShards(d: RocketDesign, stage: number): ShardSet {
  const s = d.stages[Math.min(stage, d.stages.length - 1)], R = s.body.diameter / 2, f = s.body.finish, skin = createSkin();
  setSkin(skin, { kind: 'tube', material: s.body.material, base: f.base, accent: f.accent, pattern: f.pattern === 'solid' ? 'solid' : 'stripes', gloss: Math.min(f.gloss, 0.2), circ: 2 * Math.PI * R, y0: -1, y1: 5, detail: false }); skin.side = THREE.DoubleSide;
  let fin: THREE.BufferGeometry | null = null, finSkin: SkinMaterial | null = null;
  if (s.fins) { fin = finGeo(s.fins, R, 0).build(); fin.translate(-R - s.fins.span / 2, -s.fins.rootChord / 2, 0); finSkin = createSkin(); setSkin(finSkin, { kind: 'fin', material: s.fins.material, base: s.fins.colour, accent: f.base, gloss: 0.2, circ: 1, y0: 0, y1: 1, detail: false, fin: [s.fins.rootChord, s.fins.span, 0, 0] }); }
  const p = panel(R, 1.7, R * 3.4, Math.max(s.body.wall, R * 0.03), 3);
  return { panel: p, fin, skin, finSkin, dispose() { p.dispose(); fin?.dispose(); skin.dispose(); finSkin?.dispose(); } };
}
/** a broken length of airframe, origin at its aft end */
export function makeWreck(d: RocketDesign, length: number, seed: number): { group: THREE.Group; dispose(): void } {
  const s = d.stages[seed % d.stages.length], R = s.body.diameter / 2, set = makeShards(d, seed % d.stages.length), g = new THREE.Group(), geos: THREE.BufferGeometry[] = [];
  const n = Math.max(1, Math.round(length / (R * 5)));
  for (let i = 0; i < n * 2; i++) { const q = panel(R, 2.9, (length / n) * 1.06, Math.max(s.body.wall, R * 0.03), seed + i * 1.7); geos.push(q); const m = new THREE.Mesh(q, set.skin); m.castShadow = true; m.position.y = ((Math.floor(i / 2) + 0.5) * length) / n; const h = new THREE.Group(); m.position.x = R; h.add(m); h.rotation.y = i % 2 ? Math.PI : 0; if ((i + seed) % 5 !== 3) g.add(h); }
  return { group: g, dispose() { geos.forEach((q) => q.dispose()); set.dispose(); g.removeFromParent(); } };
}
