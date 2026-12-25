import { local } from '@/data/local';
import * as THREE from 'three';
import { FS_VERT, FullscreenPass } from './fullscreen';

const NOISE_GLSL = /* glsl */ `
precision highp float; precision highp int;
uvec3 h3(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec3 rnd(ivec3 p, int per) { ivec3 q = ((p % per) + per) % per; return vec3(h3(uvec3(q) + uint(per) * 7u)) / 4294967295.0; }
float worley(vec3 p, int per) {
  ivec3 i = ivec3(floor(p)); vec3 f = fract(p); float d = 1.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 o = vec3(float(x), float(y), float(z)); vec3 r = o + rnd(i + ivec3(x, y, z), per) - f; d = min(d, dot(r, r));
  }
  return 1.0 - sqrt(d);
}
float grad(ivec3 c, vec3 f, int per) { return dot(rnd(c, per) * 2.0 - 1.0, f); }
float perlin(vec3 p, int per) {
  ivec3 i = ivec3(floor(p)); vec3 f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define G(a, b, c) grad(i + ivec3(a, b, c), f - vec3(a, b, c), per)
  return mix(mix(mix(G(0,0,0), G(1,0,0), u.x), mix(G(0,1,0), G(1,1,0), u.x), u.y), mix(mix(G(0,0,1), G(1,0,1), u.x), mix(G(0,1,1), G(1,1,1), u.x), u.y), u.z);
}
float pfbm(vec3 p, int per) { float a = 0.5, s = 0.0; int q = per; vec3 x = p; for (int i = 0; i < 3; i++) { s += a * perlin(x, q); x *= 2.0; q *= 2; a *= 0.5; } return s; }
float wfbm(vec3 p, int per) { return worley(p, per) * 0.625 + worley(p * 2.0, per * 2) * 0.25 + worley(p * 4.0, per * 4) * 0.125; }
float remap01(float v, float a, float b) { return clamp((v - a) / (b - a), 0.0, 1.0); }
`;
const FRAG_3D = NOISE_GLSL + /* glsl */ `
varying vec2 vUv; uniform float uZ;
void main() {
  vec3 p = vec3(vUv, uZ);
  float pf = clamp(pfbm(p * 4.0, 4) * 1.1 + 0.5, 0.0, 1.0), w = wfbm(p * 4.0, 4);
  float puff = worley(p * 4.0, 4) * 0.6 + worley(p * 8.0, 8) * 0.28 + worley(p * 16.0, 16) * 0.12;
  float base = clamp(mix(puff, pf, 0.35), 0.0, 1.0);        // billowy heaps, broken up by gradient noise
  float detail = worley(p * 6.0 + 0.3, 6) * 0.6 + worley(p * 12.0, 12) * 0.28 + worley(p * 20.0, 20) * 0.12;
  gl_FragColor = vec4(base, detail, pf, w);
}`;
const FRAG_2D = NOISE_GLSL + /* glsl */ `
varying vec2 vUv;
float ridge(vec3 p, int per) { float a = 0.55, s = 0.0; vec3 x = p; int q = per; for (int i = 0; i < 5; i++) { s += a * (1.0 - abs(perlin(x, q)) * 2.2); x *= 2.0; q *= 2; a *= 0.5; } return s; }
float fb(vec3 p, int per) { float a = 0.5, s = 0.0; int q = per; vec3 x = p; for (int i = 0; i < 6; i++) { s += a * perlin(x, q); x *= 2.0; q *= 2; a *= 0.52; } return s; }
void main() {
  float r = clamp(fb(vec3(vUv * 6.0, 0.5), 6) * 0.95 + 0.5, 0.0, 1.0);
  float g = clamp(wfbm(vec3(vUv * 10.0, 3.3), 10), 0.0, 1.0);
  float b = clamp(ridge(vec3(vUv * 7.0, 7.7), 7), 0.0, 1.0);
  float a = clamp(fb(vec3(vUv * 40.0, 1.5), 40) * 0.95 + 0.5, 0.0, 1.0);
  gl_FragColor = vec4(r, g, b, a);
}`;

export interface NoiseSet { vol: THREE.Data3DTexture; flat: THREE.Texture; dispose(): void }

const SIDE = 128, FLAT = 512;
/** The same noise, worked out beforehand. Turning the code that makes it into something the chip can run takes some browsers so long that they give up on the page. */
export function loadNoise(url: string): NoiseSet & { load(): Promise<void> } {
  const vol = new THREE.Data3DTexture(new Uint8Array(4), 1, 1, 1); vol.format = THREE.RGBAFormat; vol.wrapS = vol.wrapT = vol.wrapR = THREE.RepeatWrapping; vol.minFilter = vol.magFilter = THREE.LinearFilter; vol.needsUpdate = true;
  const flat = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat); flat.wrapS = flat.wrapT = THREE.RepeatWrapping; flat.minFilter = THREE.LinearMipmapLinearFilter; flat.magFilter = THREE.LinearFilter; flat.anisotropy = 8; flat.generateMipmaps = true; flat.needsUpdate = true;
  let job: Promise<void> | null = null;
  const work = async (): Promise<void> => {
    const res = await fetch(local(url)); if (!res.ok || !res.body) throw new Error('noise ' + res.status);
    const d = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), n = SIDE ** 3 + FLAT * FLAT; if (d.length !== n * 4) throw new Error('noise size');
    const px = new Uint8Array(n * 4); for (let c = 0; c < 4; c++) { let v = 0; for (let i = 0, o = c * n; i < n; i++) { v = v + d[o + i]! & 255; px[i * 4 + c] = v; } }
    vol.dispose(); vol.image = { data: px.subarray(0, SIDE ** 3 * 4), width: SIDE, height: SIDE, depth: SIDE }; vol.needsUpdate = true;
    flat.dispose(); flat.image = { data: px.subarray(SIDE ** 3 * 4), width: FLAT, height: FLAT }; flat.needsUpdate = true;
  };
  return { vol, flat, load: () => (job ??= work().catch((e: unknown) => { job = null; throw e; })), dispose() { vol.dispose(); flat.dispose(); } };
}
/** Tileable noise made on the GPU. vol: 3-D cloud shapes, flat: 512 px general-purpose. tools/bake-noise.cjs keeps the result as a file. */
export function makeNoise(r: THREE.WebGLRenderer, size = 128): NoiseSet {
  const vol = new THREE.WebGL3DRenderTarget(size, size, size, { depthBuffer: false, generateMipmaps: false });
  vol.texture.wrapS = vol.texture.wrapT = vol.texture.wrapR = THREE.RepeatWrapping;
  vol.texture.minFilter = vol.texture.magFilter = THREE.LinearFilter;
  const p3 = new FullscreenPass(new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: FRAG_3D, uniforms: { uZ: { value: 0 } } }));
  for (let i = 0; i < size; i++) { p3.material.uniforms.uZ!.value = (i + 0.5) / size; p3.render(r, vol, i); }
  p3.dispose();
  const flat = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false, generateMipmaps: true });
  flat.texture.wrapS = flat.texture.wrapT = THREE.RepeatWrapping;
  flat.texture.minFilter = THREE.LinearMipmapLinearFilter; flat.texture.magFilter = THREE.LinearFilter; flat.texture.anisotropy = 8;
  const p2 = new FullscreenPass(new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: FRAG_2D }));
  p2.render(r, flat); p2.dispose();
  return { vol: vol.texture as unknown as THREE.Data3DTexture, flat: flat.texture, dispose() { vol.dispose(); flat.dispose(); } };
}
