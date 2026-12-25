/**
 * Materials for the baked room. Light arrives three ways:
 *  - from a light map (walls, benches) or per-vertex light (props), both path traced offline;
 *  - from the environment picture, for reflections only;
 *  - from the one live spotlight over the rocket, so the rocket throws a real, moving shadow on a baked floor.
 * Every section of the room can dissolve, so the camera may orbit outside the walls.
 */
import * as THREE from 'three';
import { CONSOLE } from '@/render/console';

/** light maps store sqrt(radiance / LIGHT_RANGE) */
export const LIGHT_RANGE = 4;

export interface Section { fade: { value: number }; target: number; meshes: THREE.Object3D[] }

export interface BakeOpts { light: 'map' | 'vertex'; section: Section; lightMap?: THREE.Texture; env: THREE.Texture; time: { value: number }; floor?: FloorUniforms; sway?: boolean }
export interface FloorUniforms { uMarks: { value: THREE.Texture | null }; uMirror: { value: THREE.Texture | null }; uMirrorMatrix: { value: THREE.Matrix4 }; uMirrorOn: { value: number }; uBlob: { value: THREE.Vector4 }; uBlobK: { value: number } }

/** console: melting parts thin out through the chip's four samples a pixel, not through speckle */
const SOFT = CONSOLE, FADE = SOFT ? /* glsl */ `
  float fd = uFade; if (fd < 0.02) discard;` : /* glsl */ `
  if (uFade < 0.999) { float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (ign >= uFade) discard; }`;

// the room already contains the sun, sky and lamps, so only spotlights (the rocket's key light) may add to it
const DIRECT = THREE.ShaderChunk.lights_fragment_begin.replace(/NUM_(DIR|SUN|POINT|RECT_AREA|HEMI)_LIGHTS\b/g, '0');

/** 1: parts of the room right in front of the lens melt away (orbiting); 0: solid (walking about) */
export const nearFade = { value: 1 };
const NEAR = SOFT ? FADE.replace('fd = uFade', 'fd = uFade * mix(1.0, smoothstep(1.0, 2.3, length(vViewPosition)), uNear)') : FADE.replace('if (uFade < 0.999)', 'float fd = uFade * mix(1.0, smoothstep(1.0, 2.3, length(vViewPosition)), uNear); if (fd < 0.999)').replace('ign >= uFade', 'ign >= fd');

const soft = (mat: THREE.Material, s: { fragmentShader: string }): void => { if (SOFT) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>\n  gl_FragColor.a = ${mat.alphaTest > 0 ? 'gl_FragColor.a' : '1.0'} * fd;`); };

export function dissolve(mat: THREE.Material, section: Section): void {
  if (SOFT) mat.alphaToCoverage = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => {
    prev.call(mat, s, r); s.uniforms.uFade = section.fade;
    s.fragmentShader = s.fragmentShader.replace('void main() {', `uniform float uFade;\nvoid main() {${FADE}`); soft(mat, s);
  };
}

export function bake(mat: THREE.MeshStandardMaterial, o: BakeOpts): THREE.MeshStandardMaterial {
  mat.envMap = o.env; mat.vertexColors = false; if (SOFT) mat.alphaToCoverage = true;
  const vertex = o.light === 'vertex', floor = o.floor;
  if (o.lightMap) { mat.lightMap = o.lightMap; mat.lightMapIntensity = 1; }
  mat.onBeforeCompile = (s) => {
    s.uniforms.uFade = o.section.fade; s.uniforms.uNear = nearFade; s.uniforms.uTime = o.time; if (floor) Object.assign(s.uniforms, floor);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${vertex ? 'attribute vec3 aLight; varying vec3 vLight;' : ''}${floor ? 'uniform mat4 uMirrorMatrix; varying vec4 vMirror; varying vec3 vW;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex ? 'vLight = aLight;' : ''}${floor ? 'vMirror = uMirrorMatrix * modelMatrix * vec4(position, 1.0); vW = (modelMatrix * vec4(position, 1.0)).xyz;' : ''}`);
    const baked = `${vertex ? 'vec3 bk = vLight * vLight;' : 'vec3 bk = texture2D(lightMap, vLightMapUv).rgb; bk *= bk;'} bk *= ${LIGHT_RANGE.toFixed(1)};
      ${floor ? 'vec2 bd = (vW.xz - uBlob.xy) / uBlob.zw; bk *= 1.0 - uBlobK * exp(-dot(bd, bd) * 1.6);' : ''}
      irradiance = bk * PI; iblIrradiance = vec3(0.0);
      float bl = dot(bk, vec3(0.3, 0.59, 0.11)); radiance *= clamp(bl * 1.9 + 0.06, 0.0, 1.0);
      ${floor ? `if (uMirrorOn > 0.0) {
        vec2 mu = vMirror.xy / vMirror.w; float rg = texture2D(roughnessMap, vRoughnessMapUv).g;
        float lod = 0.6 + rg * 2.0; vec2 px = 1.6 * exp2(lod) / vec2(textureSize(uMirror, 0)); vec3 m = vec3(0.0);
        m += textureLod(uMirror, mu, lod).rgb * 2.0; m += textureLod(uMirror, mu + px * vec2(.7, .9), lod).rgb + textureLod(uMirror, mu + px * vec2(-.9, .6), lod).rgb + textureLod(uMirror, mu + px * vec2(.8, -.7), lod).rgb + textureLod(uMirror, mu + px * vec2(-.6, -.95), lod).rgb;
        float fr = 0.035 + 0.62 * pow(1.0 - saturate(dot(geometryViewDir, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)), 3.6);
        radiance = vec3(0.0); reflectedLight.indirectSpecular += min(m / 6.0, vec3(2.5)) * fr * uMirrorOn * (1.15 - 0.75 * rg); }` : ''}`;
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', `uniform float uFade, uTime;${vertex ? 'varying vec3 vLight;' : ''}${floor ? 'uniform sampler2D uMarks, uMirror; uniform float uMirrorOn, uBlobK; uniform vec4 uBlob; varying vec4 vMirror; varying vec3 vW;' : ''}\nuniform float uNear;\nvoid main() {${floor ? FADE : NEAR}`)
      .replace('#include <lights_fragment_begin>', DIRECT)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n{ ${baked} }`);
    if (floor) s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { vec4 mk = texture2D(uMarks, vLightMapUv); float wear = smoothstep(0.10, 0.42, dot(sampledDiffuseColor.rgb, vec3(0.333))); diffuseColor.rgb = mix(diffuseColor.rgb, mk.rgb, mk.a * 0.94 * (0.6 + 0.4 * wear)); }`);
    soft(mat, s);
  };
  mat.customProgramCacheKey = () => `ws|${o.light}|${floor ? 'f' : ''}`;
  return mat;
}

/** cloth: colour and light were traced together, because daylight shines through it. It stirs a little in the breeze. */
export function cloth(section: Section, time: { value: number }): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, alphaToCoverage: SOFT });
  m.onBeforeCompile = (s) => {
    s.uniforms.uFade = section.fade; s.uniforms.uTime = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aLight; varying vec3 vLight; uniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvLight = aLight; { vec3 w = (modelMatrix * vec4(position, 1.0)).xyz; float k = 0.02; transformed += k * vec3(sin(uTime * 0.9 + w.x * 1.7 + w.y * 2.3), 0.35 * sin(uTime * 1.3 + w.z * 2.0), sin(uTime * 0.7 + w.y * 3.0 + w.x)); }`);
    s.fragmentShader = s.fragmentShader.replace('void main() {', `uniform float uFade; varying vec3 vLight;\nvoid main() {${FADE}`)
      .replace('#include <map_fragment>', `diffuseColor.rgb = vLight * vLight * ${LIGHT_RANGE.toFixed(1)};`); soft(m, s);
  };
  m.customProgramCacheKey = () => 'ws|cloth'; return m;
}

/** the view outside: a rendered picture on a far shell, with the sea gently moving */
export function plate(map: THREE.Texture, time: { value: number }, range: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { uMap: { value: map }, uTime: time, uRange: { value: range } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `uniform sampler2D uMap; uniform float uTime, uRange; varying vec2 vUv;
      void main() {
        vec3 a = texture2D(uMap, vUv).rgb; float sea = smoothstep(0.02, 0.2, a.b - a.r) * smoothstep(0.0, 0.1, a.g - a.r) ;
        vec2 p = vUv * vec2(900.0, 1700.0); vec2 w = vec2(sin(p.y * 0.9 + uTime * 1.1) + sin(p.x * 0.23 + p.y * 0.5 - uTime * 0.8), sin(p.x * 0.31 + uTime * 0.9)) * vec2(0.00035, 0.00022);
        vec3 c = texture2D(uMap, vUv + w * sea).rgb;
        gl_FragColor = vec4(c * uRange, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
