import * as THREE from 'three';
import type { Atmosphere } from './atmosphere';
import { AIR_GLSL, HAZE_GLSL } from './haze.glsl';
import { DENSITY_GLSL, RAY_VERT } from './clouds';
import { triangle } from './fullscreen';
import type { NoiseSet } from './noise';

/** Colour of the ground as seen from far off. Needs uniforms from Planet.uniforms. xz in metres from the site. */
export const PLANET_GLSL = /* glsl */ `
uniform sampler2D pNear, pFar, pFlat; uniform vec3 pGain, pDeep, pMean; uniform vec4 pInfo; // near half-size, far half-size, saturation, ready
vec4 planetAlbedo(highp vec2 xz, float viewDist) { // a = water 0..1
  highp float m = max(abs(xz.x), abs(xz.y));
  highp vec2 un = vec2(xz.x, -xz.y) / (2.0 * pInfo.x) + 0.5, uf = vec2(xz.x, -xz.y) / (2.0 * pInfo.y) + 0.5;
  vec4 f = texture2D(pFar, clamp(uf, 0.001, 0.999)), n = texture2D(pNear, clamp(un, 0.001, 0.999));
  vec4 c = mix(n, f, smoothstep(pInfo.x * 0.62, pInfo.x * 0.92, m));
  float water = clamp((1.0 - c.a) * 1.275, 0.0, 1.0);
  vec3 a = c.rgb * pGain;
  a = mix(vec3(dot(a, vec3(0.2126, 0.7152, 0.0722))), a, pInfo.z);
  a = mix(a, vec3(0.0), smoothstep(pInfo.y * 0.8, pInfo.y, m)) + pMean * smoothstep(pInfo.y * 0.8, pInfo.y, m);
  // detail finer than the imagery, faded out by distance so it never shimmers
  float k1 = 1.0 - smoothstep(30000.0, 160000.0, viewDist), k2 = 1.0 - smoothstep(4000.0, 40000.0, viewDist);
  float d = (texture2D(pFlat, xz / 9100.0).r - 0.5) * k1 + (texture2D(pFlat, xz / 1370.0 + 0.4).r - 0.5) * k2 + (texture2D(pFlat, xz / 33000.0 + 0.2).b - 0.6) * mix(0.22, 0.03, water);
  a *= 1.0 + d * mix(0.85, 0.25, water);
  a = mix(a, max(a, pDeep), water);
  return vec4(max(a, vec3(0.0)), water);
}`;

const FRAG = /* glsl */ `
precision highp float; precision highp sampler3D; varying highp vec3 vRay; varying vec2 vUv;
${DENSITY_GLSL}
uniform float sCloudy;
${AIR_GLSL}
${HAZE_GLSL}
${PLANET_GLSL}
uniform sampler2D tTrans, tEarth; uniform highp vec3 sCam; uniform vec3 sSunE, sAmb, sNight, sBody; uniform float sPix, sStars, sBodyR, sSunR; uniform vec3 sSunTint;
float h13(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
vec3 starLayer(vec3 d, float n, float keep, float size) {
  vec3 p = d * n, c = floor(p); float h = h13(c);
  if (h > keep) return vec3(0.0);
  float k = h / keep; vec3 o = vec3(h13(c + 7.1), h13(c + 13.7), h13(c + 29.3)) * 0.6 + 0.2;
  vec3 q = normalize(c + o);
  float dist = length(q - d), r = max(sPix * 0.75, size);
  float b = pow(k, 9.0) * 2.4 + 0.07;
  float tint = h13(c + 3.3);
  vec3 col = mix(vec3(1.0, 0.78, 0.58), vec3(0.68, 0.82, 1.0), tint);
  return col * b * exp(-dist * dist / (r * r));
}
vec3 stars(vec3 d) {
  vec3 s = starLayer(d, 90.0, 0.022, 0.0005) * 1.5 + starLayer(d, 210.0, 0.035, 0.0003) * 0.55;
  vec3 mw = normalize(vec3(0.42, 0.55, -0.72)); float band = dot(d, mw);
  vec3 w = textureLod(tVol, d * 0.9 + 0.2, 0.0).xyz; float dust = 0.5 * w.z + 0.65 * textureLod(tVol, d * 0.55 + w * 0.12, 0.0).z, glow = textureLod(tVol, d * 0.38 + 0.6, 0.0).x + 0.15;
  float core = exp(-band * band * 26.0), lane = smoothstep(0.45, 0.72, dust) * exp(-band * band * 90.0);
  vec3 milk = mix(vec3(0.28, 0.42, 0.85), vec3(0.86, 0.80, 0.86), exp(-band * band * 70.0)) * core * (0.25 + 1.1 * glow * glow) * (1.0 - 0.75 * lane);
  s += milk * 0.06 + starLayer(d, 420.0, 0.10 * core, 0.0003) * 0.35;
  return s;
}
vec3 ground(vec3 dir, highp float t) {
  highp vec3 p = sCam + dir * t; highp float ry = p.y - hzY0 + hzR, rxz = length(p.xz);
  highp vec3 n = normalize(vec3(p.x, ry, p.z));
  highp vec2 q = p.xz * (rxz < 1.0 ? 1.0 : hzR * atan(rxz, ry) / rxz);
  vec4 al = planetAlbedo(q, t);
  float mu = dot(n, hzSun);
  vec3 sunT = texture2D(tTrans, transUv(0.0, mu)).rgb * smoothstep(-0.02, 0.03, mu);
  vec3 amb = sAmb * smoothstep(-0.12, 0.45, mu);
  float lit = max(mu, 0.0);
  float shade = hzCloudShadow(vec3(q.x, hzY0, q.y));
  vec3 c = al.rgb / 3.14159 * (sSunE * sunT * lit * shade + amb + sNight * 3.0);
  if (al.a > 0.02) {
    float nv = max(dot(n, -dir), 0.0); vec3 hv = normalize(hzSun - dir); float nh = max(dot(n, hv), 0.0);
    float s2 = 0.010 + 0.022 * texture2D(pFlat, q / 60000.0).r, th = (1.0 - nh * nh) / max(nh * nh, 1e-3);
    float D = exp(-th / s2) / (3.14159 * s2 * nh * nh * nh * nh + 1e-5);
    float F = 0.02 + 0.98 * pow(1.0 - max(dot(hv, -dir), 0.0), 5.0), Fv = 0.02 + 0.98 * pow(1.0 - nv, 5.0) * 0.55;
    c = c * (1.0 - Fv) + al.a * (sSunE * sunT * shade * F * D * 0.9 / max(nv, 0.2) * step(0.0, mu) + Fv * amb * 0.5);
  }
  // beyond the reach of the volumetric clouds, the same weather painted on the globe
  float fc = sCloudy * smoothstep(300000.0, 420000.0, t);
  if (fc > 0.0) { float w = weather(q), k = (cShape.x > 0.5 ? smoothstep(0.35, 0.8, w) : smoothstep(-0.05, 0.5, column(q, w, 3.0, 1.0))) * fc; c = mix(c, vec3(0.8) / 3.14159 * (sSunE * sunT * (lit * 0.9 + 0.05) + amb), k * 0.85); }
  return c;
}
vec3 body(vec3 dir) { // the Earth, seen from the Moon
  float c = dot(dir, sBody); if (c < cos(sBodyR * 1.35)) return vec3(-1.0);
  vec3 x = normalize(cross(vec3(0.0, 1.0, 0.0), sBody)), y = cross(sBody, x);
  vec2 q = vec2(dot(dir, x), dot(dir, y)) / sin(sBodyR); float r2 = dot(q, q);
  float edge = sPix / sBodyR;
  float cover = 1.0 - smoothstep(1.0 - edge, 1.0 + edge, sqrt(r2));
  float z = sqrt(max(1.0 - r2, 0.0)); vec3 n = normalize(x * q.x + y * q.y - sBody * z);
  float mu = dot(n, hzSun), lit = smoothstep(-0.08, 0.25, mu) * max(mu, 0.0) + 0.0;
  float a = 0.41; vec3 e = vec3(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a), z);
  float lon = atan(e.x, e.z), lat = asin(clamp(e.y, -1.0, 1.0));
  vec3 map = textureLod(tEarth, vec2(lon / 6.2831853 + 0.30, max(lat / 3.14159265 + 0.5, 0.0)), 0.6).rgb;
  map = mix(map, vec3(0.75, 0.8, 0.88), smoothstep(-1.0, -1.3, lat));
  map = pow(map, vec3(0.95)) * vec3(0.92, 1.0, 1.14); map += vec3(0.0, 0.012, 0.05);
  float fres = pow(1.0 - z, 2.4);
  vec3 surf = map * lit * 1.15 + vec3(0.18, 0.45, 1.1) * fres * smoothstep(-0.2, 0.5, mu) * 1.0;
  vec3 hv = normalize(hzSun - dir); surf += vec3(1.0, 0.95, 0.85) * pow(max(dot(n, hv), 0.0), 60.0) * 0.35 * lit;
  float halo = exp(-max(sqrt(r2) - 1.0, 0.0) * 26.0) * smoothstep(-0.3, 0.4, dot(normalize(x * q.x + y * q.y), hzSun) + 0.15) * 0.5;
  return surf * cover + vec3(0.2, 0.5, 1.2) * halo * (1.0 - cover) + vec3(0.0) ;
}
void main() {
  highp vec3 dir = normalize(vRay);
  vec3 L = hzSkyLight(dir), T = hzSkyThrough(dir), behind;
  highp float b = (hzR + hzAlt) * dot(dir, hzUp), c = hzAlt * (2.0 * hzR + hzAlt), disc = b * b - c;
  if (b < 0.0 && disc > 0.0) behind = ground(dir, c / (-b + sqrt(disc)));
  else {
    behind = vec3(0.0);
    float lum = dot(L, vec3(0.3, 0.6, 0.1)), vis = sStars * (1.0 - smoothstep(0.004, 0.035, lum));
    vec3 bd = sBodyR > 0.0 ? body(dir) : vec3(-1.0);
    if (bd.x >= 0.0) behind = bd * 1.25; else if (vis > 0.002) behind = stars(dir) * vis;
    float ang = acos(clamp(dot(dir, hzSun), -1.0, 1.0));
    float disk = 1.0 - smoothstep(sSunR - sPix * 0.6, sSunR + sPix * 0.6, ang);
    float limb = sqrt(max(1.0 - ang * ang / (sSunR * sSunR), 0.0)) * 0.5 + 0.5;
    behind += sSunTint * disk * limb * 420.0;
    if (hzOn < 0.5) behind += sSunTint * (0.06 * exp(-ang * 14.0) + 0.9 * exp(-ang * 130.0)); // camera glare, no air to scatter
  }
  gl_FragColor = vec4(min(behind * T + L, vec3(900.0)), 1.0);
}`;

/** Everything beyond the terrain: air, stars, sun, and the globe itself. */
export class Sky {
  readonly mesh: THREE.Mesh; readonly material: THREE.ShaderMaterial;
  readonly planetUniforms: Record<string, THREE.IUniform>;
  constructor(atmo: Atmosphere, noise: NoiseSet, cloud: Record<string, THREE.IUniform>) {
    const blank = new THREE.DataTexture(new Uint8Array([90, 90, 90, 255]), 1, 1); blank.needsUpdate = true;
    this.planetUniforms = {
      pNear: { value: blank }, pFar: { value: blank }, pFlat: { value: noise.flat }, pGain: { value: new THREE.Vector3(1, 1, 1) },
      pDeep: { value: new THREE.Vector3() }, pMean: { value: new THREE.Vector3(0.1, 0.1, 0.1) }, pInfo: { value: new THREE.Vector4(2e5, 1.8e6, 1, 0) },
    };
    this.material = new THREE.ShaderMaterial({
      vertexShader: RAY_VERT, fragmentShader: FRAG, depthWrite: false, depthTest: true, depthFunc: THREE.LessEqualDepth, toneMapped: false,
      uniforms: {
        ...atmo.airUniforms, ...atmo.uniforms, ...this.planetUniforms, uCamWorld: cloud.uCamWorld!, tVol: cloud.tVol!, tFlat: cloud.tFlat!, cDeck: cloud.cDeck!, cShape: cloud.cShape!, cWind: cloud.cWind!, sCloudy: { value: 1 }, uFarPlane: { value: 1 },
        tTrans: { value: atmo.trans.texture }, tEarth: { value: blank }, sCam: { value: new THREE.Vector3() }, sSunE: { value: new THREE.Color() },
        sAmb: { value: new THREE.Color() }, sNight: { value: new THREE.Vector3() }, sBody: { value: new THREE.Vector3(-0.52, 0.42, -0.74).normalize() },
        sBodyR: { value: 0 }, sPix: { value: 0.001 }, sStars: { value: 1 }, sSunR: { value: 0.0066 }, sSunTint: { value: new THREE.Vector3(1, 0.96, 0.9) },
      },
    });
    this.mesh = new THREE.Mesh(triangle, this.material);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1e5; this.mesh.raycast = () => {};
  }
  dispose(): void { this.material.dispose(); }
}

/** Small scene that the reflection probe photographs: sky above, lit ground below, a few clouds. */
export const ENV_FRAG = /* glsl */ `
precision highp float; varying highp vec3 vDir;
${HAZE_GLSL}
uniform sampler2D tFlat; uniform vec3 eGround, eSun, eAmb, eCloud; uniform float eCover, eSunR;
void main() {
  highp vec3 d = normalize(vDir);
  vec3 L = hzSkyLight(d), T = hzSkyThrough(d); vec3 c = L;
  if (d.y < 0.0) c = L + T * eGround / 3.14159 * (eSun * max(hzSun.y, 0.0) + eAmb);
  else if (eCover > 0.0) {
    vec2 q = d.xz / (d.y + 0.12); float n = texture2D(tFlat, q * 0.09).r * 0.6 + textureLod(tFlat, q * 0.05 + 0.4, 2.0).g * 0.4;
    float k = smoothstep(0.56 - eCover * 0.22, 0.72 - eCover * 0.2, n) * smoothstep(0.02, 0.2, d.y) * 0.8;
    c = mix(c, eCloud * (0.75 + 0.5 * n), k);
  }
  gl_FragColor = vec4(min(c, vec3(30.0)), 1.0);
}`;
