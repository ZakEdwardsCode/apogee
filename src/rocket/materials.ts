/** Materials shared by every rocket, rail and fragment (never disposed: they live as long as the page). */
import * as THREE from 'three';
import { noiseTexture, pcbTexture } from './textures';

let set: ReturnType<typeof make> | null = null;
export const shared = () => (set ??= make());

function make() {
  const grain = (m: THREE.MeshStandardMaterial, scale: number, amt: number) => {
    // breaks up flat vertex-coloured surfaces with object-space noise so nothing looks like bare plastic CG
    m.onBeforeCompile = (s) => {
      s.uniforms.uN = { value: noiseTexture() };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO; varying vec3 vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position; vON = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO; varying vec3 vON; uniform sampler2D uN; float nTri(float k){ vec3 a = abs(vON); a /= a.x + a.y + a.z; return texture2D(uN, vO.zy * k).r * a.x + texture2D(uN, vO.xz * k).r * a.y + texture2D(uN, vO.xy * k).r * a.z; }')
        .replace('#include <roughnessmap_fragment>', `float nn = nTri(${scale.toFixed(2)}); float n2 = nTri(${(scale * 7.3).toFixed(2)}); diffuseColor.rgb *= 1. + (nn - .5) * ${amt.toFixed(2)} + (n2 - .5) * ${(amt * 0.6).toFixed(2)}; float roughnessFactor = clamp(roughness + (nn - .5) * ${amt.toFixed(2)}, .06, 1.);`);
    };
    m.customProgramCacheKey = () => `apogee-grain-${scale}-${amt}`;
    return m;
  };
  const matte = grain(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 }), 5, 0.22);
  const metal = grain(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 1 }), 6, 0.2);
  const board = new THREE.MeshPhysicalMaterial({ map: pcbTexture(), roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  const line = new THREE.MeshBasicMaterial({ color: '#1f8fff', transparent: true, opacity: 0.85, toneMapped: false });
  return { matte, metal, board, line };
}

/** Bell nozzle: vertex-coloured metal and graphite, with a blackbody glow weighted by aZone. */
export function nozzleMaterial(): THREE.MeshStandardMaterial & { heat: THREE.IUniform<number> } {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.9 }) as THREE.MeshStandardMaterial & { heat: THREE.IUniform<number> };
  m.heat = { value: 0 };
  m.onBeforeCompile = (s) => {
    s.uniforms.uHeat = m.heat; s.uniforms.uN = { value: noiseTexture() };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aZone; varying float vG; varying vec2 vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = aZone; vS = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vG; varying vec2 vS; uniform float uHeat; uniform sampler2D uN;')
      .replace('#include <roughnessmap_fragment>', 'float nz = texture2D(uN, vec2(vS.x * 2., vS.y * 34.)).b; float roughnessFactor = clamp(roughness + (nz - .5) * .2, .1, 1.); diffuseColor.rgb *= .8 + .4 * nz;')
      .replace('#include <emissivemap_fragment>', 'float th = clamp(uHeat * (.25 + 1.2 * vG) * step(.001, vG), 0., 1.3); totalEmissiveRadiance += vec3(1., .22 + .5 * th * th, .03 + .45 * th * th * th) * pow(th, 3.2) * 9.;');
  };
  m.customProgramCacheKey = () => 'apogee-nozzle';
  return m;
}

/** Screen-space-width inverted hull. */
export function outlineMaterial(colour: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uC: { value: new THREE.Color(colour) }, uK: { value: 0 } }, side: THREE.BackSide, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: `uniform float uK; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); vec3 n = normalize(normalMatrix * normal); mv.xyz += n * (-mv.z) * .0026 * uK; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uC; uniform float uK; void main(){ gl_FragColor = vec4(uC, uK); \n#include <colorspace_fragment>\n }`,
  });
}

export function markerMaterial(map: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, uR: { value: 0.03 } }, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: `uniform float uR; varying vec2 vU; void main(){ vU = uv; vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); float s = clamp(uR, -c.z * .013, -c.z * .034); c.xy += position.xy * s; gl_Position = projectionMatrix * c; }`,
    fragmentShader: `uniform sampler2D map; varying vec2 vU; void main(){ gl_FragColor = texture2D(map, vU); \n#include <colorspace_fragment>\n }`,
  });
}
