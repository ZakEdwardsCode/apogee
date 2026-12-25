/** Loading helpers: small GLBs with v<variant>_l<lod> nodes, prop PBR sets, sprites. Everything made through a Bag is freed with it. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { ASSETS } from './heightfield';
import { patch, propMaterial, type Shared } from './shared';

export interface Part { geometry: THREE.BufferGeometry; material: THREE.Material }
/** [variant][lod] -> parts */
export type Model = Part[][][];
export interface LeafOpt { sway?: number; tint?: THREE.ColorRepresentation; translucent?: number; up?: number; fill?: number; round?: boolean }

function toFloat(g: THREE.BufferGeometry): THREE.BufferGeometry {   // quantised attributes cannot take a baked transform
  const o = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) { const n = a.itemSize, f = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) for (let j = 0; j < n; j++) f[i * n + j] = a.getComponent(i, j); o.setAttribute(k, new THREE.BufferAttribute(f, n)); }
  if (g.index) o.setIndex(new THREE.BufferAttribute(g.index.array.slice(), 1)); return o;
}
/** Leaves: normals lean to the sky, light glows through from behind, mips keep their coverage. */
export function leafMaterial(m: THREE.MeshStandardMaterial, sh: Shared, o: LeafOpt = {}): THREE.MeshStandardMaterial {
  m.side = THREE.DoubleSide; m.transparent = false; m.alphaTest = .38; m.depthWrite = true; m.metalness = 0; const up = o.up ?? .5, tr = o.translucent ?? .45;
  patch(m, `wleaf${up}_${tr}_${o.fill ?? .32}${o.round ? 'r' : ''}`, {}, s => {
    s.fragmentShader = s.fragmentShader.replace('#include <alphatest_fragment>', `#ifdef USE_MAP\n { vec2 q = vMapUv * vec2(textureSize(map, 0)); float l = 0.5 * log2(max(dot(dFdx(q), dFdx(q)), dot(dFdy(q), dFdy(q)))); diffuseColor.a *= 1.0 + max(0.0, l) * ${(o.fill ?? .32).toFixed(2)}; }\n#endif\n#include <alphatest_fragment>`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), ${up.toFixed(2)}));`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n reflectedLight.directSpecular *= 0.12; reflectedLight.indirectSpecular *= 0.3;\n#if NUM_DIR_LIGHTS > 0\n { float b = max(0.0, dot(normalize(vViewPosition), -directionalLights[0].direction)); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.15, 1.2, 0.55) * directionalLights[0].color * wLit * (0.10 + 0.55 * b * b * b) * ${tr.toFixed(2)} * RECIPROCAL_PI; }\n#endif`);
  });
  // cards that stand for one round crown keep the crown's own shading on both faces
  if (o.round) patch(m, 'wround', {}, s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal *= faceDirection;'); });
  return propMaterial(m, sh, { sway: o.sway ?? .05 });
}
/** Smaller copies made by hand: each keeps the same share of leaf as the full picture, so far leaves neither thin out nor sparkle. */
export function keepLeaves(t: THREE.Texture, cut = .38): void {
  const im = t.image as CanvasImageSource & { width: number; height: number }, W = im.width, H = im.height; if (!W || !H || (W & (W - 1)) || t.mipmaps?.length) return;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }); if (!x) return;
  x.drawImage(im, 0, 0); const src = x.getImageData(0, 0, W, H), lim = cut * 255, share = (d: Uint8ClampedArray, k: number) => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]! * k > lim) n++; return n / (d.length / 4); }, want = share(src.data, 1), out: ImageData[] = [];
  let a = new Uint8ClampedArray(src.data), w = W, h = H;
  while (w > 1 || h > 1) {
    const W2 = Math.max(1, w >> 1), H2 = Math.max(1, h >> 1), b = new Uint8ClampedArray(W2 * H2 * 4);
    for (let j = 0; j < H2; j++) for (let i = 0; i < W2; i++) { let r = 0, g = 0, u = 0, s = 0; for (let k = 0; k < 4; k++) { const q = (Math.min(h - 1, j * 2 + (k >> 1)) * w + Math.min(w - 1, i * 2 + (k & 1))) * 4, m = a[q + 3]! + 4; r += a[q]! * m; g += a[q + 1]! * m; u += a[q + 2]! * m; s += m; } const o = (j * W2 + i) * 4; b[o] = r / s; b[o + 1] = g / s; b[o + 2] = u / s; b[o + 3] = s / 4 - 4; }
    let lo = .5, hi = 4; for (let k = 0; k < 9; k++) { const m = (lo + hi) / 2; if (share(b, m) < want) lo = m; else hi = m; }
    const d = new ImageData(W2, H2); d.data.set(b); if (W2 > 2 && H2 > 2) for (let i = 3; i < b.length; i += 4) d.data[i] = b[i]! * hi; out.push(d); a = b; w = W2; h = H2;
  }
  t.image = src; t.mipmaps = [src, ...out] as unknown as THREE.Texture['mipmaps']; t.generateMipmaps = false; t.needsUpdate = true;
}
/** the scans are darker than the painted, sunlit things they stand for */
const GAIN: Record<string, number> = { weathered_planks: 3, rough_wood: 2.1, wood_planks: 1.7, concrete_floor_worn_001: 5.2, concrete_pavement: 1.5, tree_bark_03: 1.4, corrugated_iron_02: 2.6 };
export interface ModelOpt { leaf?: LeafOpt; tint?: THREE.ColorRepresentation; rough?: number; norm?: boolean; gain?: number; grey?: number }
export class Bag {
  private things: { dispose(): void }[] = []; private gl = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); private tl = new THREE.TextureLoader(); private mats = new Map<string, THREE.MeshStandardMaterial>(); private pics = new Map<string, Promise<THREE.Texture>>();
  constructor(readonly sh: Shared) {}
  own<T extends { dispose(): void }>(t: T): T { this.things.push(t); return t; }
  /** each picture is read and held once, however many materials use it */
  texture(path: string, srgb: boolean, repeat = false): Promise<THREE.Texture> { const k = path + srgb + repeat, e = this.pics.get(k); if (e) return e; const p = this.read(path, srgb, repeat); this.pics.set(k, p); return p; }
  /** a cut-out picture whose small copies keep their leaves */
  leafTexture(path: string): Promise<THREE.Texture> { const k = 'leaf:' + path, e = this.pics.get(k); if (e) return e; const p = this.read(path, true, false).then(t => { keepLeaves(t); return t; }); this.pics.set(k, p); return p; }
  private async read(path: string, srgb: boolean, repeat: boolean): Promise<THREE.Texture> {
    const t = await this.tl.loadAsync(ASSETS + path); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return this.own(t);
  }
  /** the same model asked for twice is one set of pictures and one material, so its copies can be drawn together */
  model(id: string, o: ModelOpt = {}): Promise<Model> { const k = id + JSON.stringify(o); let m = this.models.get(k); if (!m) this.models.set(k, m = this.load(id, o)); return m; }
  private models = new Map<string, Promise<Model>>();
  private async load(id: string, o: ModelOpt): Promise<Model> {
    const g = await this.gl.loadAsync(`${ASSETS}models/${id}.glb`), out: Model = [], done = new Set<THREE.Material>(); g.scene.updateMatrixWorld(true);
    g.scene.traverse(n => { const m = n as THREE.Mesh; if (!m.isMesh) return; let p: THREE.Object3D | null = m, k: RegExpMatchArray | null = null; while (p && !(k = p.name.match(/^v(\d+)_l(\d)/))) p = p.parent; if (!k) return;
      const geo = this.own(toFloat(m.geometry)); geo.applyMatrix4(m.matrixWorld); if (!geo.attributes.normal) geo.computeVertexNormals(); const mat = m.material as THREE.MeshStandardMaterial;
      if (!done.has(mat)) { done.add(mat); this.own(mat); for (const t of [mat.map, mat.normalMap, mat.roughnessMap]) if (t) { t.anisotropy = 4; this.own(t); } if (o.tint) mat.color.set(o.tint); if (o.gain) mat.color.multiplyScalar(o.gain); if (o.rough !== undefined) mat.roughness = o.rough; if (o.leaf) { if (mat.map) keepLeaves(mat.map); if (o.leaf.tint) mat.color.set(o.leaf.tint); if (o.gain) mat.color.multiplyScalar(o.gain); leafMaterial(mat, this.sh, o.leaf); } else { if (o.grey) patch(mat, 'wgrey' + o.grey, {}, s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#ifdef USE_MAP\n { vec4 tx = texture2D(map, vMapUv); tx.rgb = mix(tx.rgb, vec3(dot(tx.rgb, vec3(0.3, 0.5, 0.2))), ${o.grey!.toFixed(2)}); diffuseColor *= tx; }\n#endif`); }); propMaterial(mat, this.sh); } }
      ((out[+k[1]!] ??= [])[+k[2]!] ??= []).push({ geometry: geo, material: mat }); });
    const box = new THREE.Box3(), c = new THREE.Vector3(), s = new THREE.Vector3(), vs = out.filter(Boolean);   // stand every variant on its own origin; norm = widest side one metre
    for (const v of vs) { box.makeEmpty(); for (const p of v[0]!) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox!); } box.getCenter(c); box.getSize(s); const k = o.norm ? 1 / Math.max(s.x, s.z) : 1; for (const l of v) for (const p of l) { p.geometry.translate(-c.x, o.norm ? -box.min.y : 0, -c.z); if (k !== 1) p.geometry.scale(k, k, k); } }
    return vs;
  }
  /** scanned PBR set; textures repeat, meshes give UVs in metres / `size` */
  async pbr(id: string, o: { tint?: THREE.ColorRepresentation; rough?: number; metal?: number; bump?: number; gain?: number } = {}): Promise<THREE.MeshStandardMaterial> {
    const key = id + JSON.stringify(o), e = this.mats.get(key); if (e) return e;
    const [map, normalMap, roughnessMap] = await Promise.all([this.texture(`tex/${id}_c.webp`, true, true), this.texture(`tex/${id}_n.webp`, false, true), this.texture(`tex/${id}_r.webp`, false, true)]);
    const m = new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap, color: o.tint ?? '#fff', roughness: o.rough ?? 1, metalness: o.metal ?? 0 }); m.normalScale.setScalar(o.bump ?? 1); m.color.multiplyScalar(o.gain ?? GAIN[id] ?? 1); this.mats.set(key, m); return propMaterial(this.own(m), this.sh);
  }
  paint(color: THREE.ColorRepresentation, rough = .45, metal = 0, extra: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
    const key = [color, rough, metal, JSON.stringify(extra)].join(), e = this.mats.get(key); if (e) return e; const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra }); this.mats.set(key, m); return propMaterial(this.own(m), this.sh);
  }
  dispose(): void { this.things.forEach(t => t.dispose()); this.things.length = 0; this.mats.clear(); this.pics.clear(); }
}
