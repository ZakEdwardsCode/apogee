/** The one painted/bare airframe material. Patterns, weave, grain and seams are evaluated per pixel so they stay crisp at 30 cm. */
import * as THREE from 'three';
import type { MaterialId, PatternId } from '../core/types';
import { marksTexture, noiseTexture } from './textures';

export const MAT_INDEX: Record<MaterialId, number> = { cardboard: 0, plywood: 1, plastic: 2, fibreglass: 3, carbon: 4, aluminium: 5, titanium: 6, steel: 7 };
const PAT_INDEX: Record<PatternId, number> = { solid: 0, bands: 1, stripes: 2, checker: 3, spiral: 4, flames: 5, split: 6 };
export type SkinKind = 'tube' | 'nose' | 'fin' | 'cone';
const KIND = { tube: 0, nose: 1, fin: 2, cone: 3 };

const PARS = /* glsl */`
varying vec2 vS; varying float vZone; varying vec3 vObj;
uniform vec3 uBase, uAccent, uDecalCol;
uniform int uPattern, uMat, uKind;
uniform float uGloss, uCirc, uY0, uY1, uXray, uHover, uSelect, uSeed, uDecalOn, uDetail;
uniform vec4 uSeams; uniform vec4 uDecalRect; uniform vec4 uMarkA; uniform vec4 uFin;
uniform sampler2D uNoise, uDecal, uMarks;
float sat1(float x){ return clamp(x, 0., 1.); }
float aastep(float e, float x){ float w = max(fwidth(x), 1e-6) * .7; return smoothstep(e - w, e + w, x); }
float band(float x, float a, float b){ return aastep(a, x) * (1. - aastep(b, x)); }
float lum(vec3 c){ return dot(c, vec3(.2126,.7152,.0722)); }
float fade(float metresPerCycle, vec2 m){ return 1. - smoothstep(.22, .6, max(length(dFdx(m)), length(dFdy(m))) / metresPerCycle); }
// 0..1 mask of the accent colour. t = turns, y = metres above the painted region's foot, H = its height
float pattern(float t, float y, float H, float C){
  float D = C / 3.14159;
  if (uPattern == 1) {
    float m = band(y, H - D * .95, H - D * .42) + band(y, H - D * .3, H - D * .2);
    return sat1(m + band(y, D * .3, D * .95) * step(D * 3., H));
  }
  if (uPattern == 2) { float s = abs(fract(t * 4. + .125) - .5) * C / 4.; return (1. - aastep(C / 26., s)) * aastep(D * .12, y) * (1. - aastep(H - D * .12, y)); }
  if (uPattern == 3) {
    float n = 8., h = C / n; vec2 q = vec2(t * n, y / h) + .5;
    vec2 f = abs(fract(q * .5) - .5) - .25; vec2 w = max(fwidth(q * .5), 1e-5) * .7;
    vec2 e = smoothstep(-w, w, f);
    float k = mix(e.x, 1. - e.x, e.y);
    float rows = floor(clamp(H * .42 / h, 2., 8.));
    return k * (1. - aastep(h * rows, y)) + k * aastep(H - h * 2., y);
  }
  if (uPattern == 4) { float q = fract(t + y / (D * 3.4)); float w = max(length(vec2(dFdx(t + y / (D * 3.4)), dFdy(t + y / (D * 3.4)))), 1e-5) * .7; return smoothstep(.0 - w, w, q) * (1. - smoothstep(.36 - w, .36 + w, q)) + smoothstep(1. - w, 1. + w, q); }
  if (uPattern == 5) {
    float d = H - y;
    float q = t * 6. + sin(y / D * 3.6 + 1.) * .16 * smoothstep(D * .3, D * 1.5, d); float id = mod(floor(q), 6.);
    float r = fract(sin(id * 12.9898 + uSeed) * 43758.5453);
    float f = abs(fract(q) - .5) * 2.;
    float len = min(H * .8, D * (2.2 + 2.2 * r));
    float edge = d / len;
    float tongue = pow(sat1(1. - edge), .62);
    float notch = D * .55;
    return max(1. - aastep(notch, d + f * f * D * .35), (1. - aastep(tongue * .92, f)) * (1. - aastep(.985, edge)));
  }
  if (uPattern == 6) { float q = abs(fract(t + .25) - .5) * 2.; return aastep(.5 + (y / H - .5) * .5, q); }
  return 0.;
}
struct Sub { vec3 col; float rough; float metal; vec2 g; };
Sub substrate(int m, vec2 s, vec2 nuv, vec3 tint, float z){
  Sub o; o.metal = 0.; o.g = vec2(0.); o.rough = .6; o.col = tint;
  vec4 n = texture2D(uNoise, nuv * 9.), nf = texture2D(uNoise, nuv * 61.);
  if (m == 0) {
    float w = s.y - s.x * .55, p = fract(w / .062), sm = abs(p - .5) * .062;
    float seam = 1. - smoothstep(.0003, .0011, sm);
    o.col = vec3(.50,.33,.18) * (.82 + .3 * n.r) * (.9 + .2 * nf.g) * (1. - .5 * seam);
    o.g = vec2(.0, seam * .5) + (nf.ga - .5) * .12; o.rough = .86;
    if (z > 1.5) o.col = vec3(.62,.46,.28) * (.8 + .3 * nf.g);
  } else if (m == 1) {
    vec2 q = vec2(s.x * 5., s.y * 60.) ; vec4 g1 = texture2D(uNoise, vec2(s.x * 3.1, s.y * .55) + uSeed);
    vec4 g2 = texture2D(uNoise, vec2(s.x * 46., s.y * 1.6));
    float ring = .5 + .5 * sin((g1.r * 9. + s.x * 60.) * 2.4);
    o.col = mix(vec3(.80,.60,.38), vec3(.60,.38,.20), ring * .5 + smoothstep(.55, .2, g2.r) * .6);
    o.g = vec2((g2.g - .5) * .28, 0.); o.rough = .62;
    if (z > 1.5) { float p = s.y / .0009; float k = smoothstep(-.4, .4, sin(p * 3.14159)); o.col = mix(vec3(.42,.25,.13), vec3(.84,.66,.43), k) * (.85 + .25 * nf.g); o.g = vec2(0.); }
  } else if (m == 2) {
    float f = fade(.0004, s); o.col = tint * (.95 + .08 * n.b);
    o.g = vec2((nf.g - .5) * .05, cos(s.y / .0004 * 6.28318) * .42 * f); o.rough = .5;
  } else if (m == 3) {
    float f = fade(.0012, s); vec2 q = s / .0012 * 3.14159;
    o.col = vec3(.50,.56,.34) * (.9 + .16 * n.r); o.col *= 1. - .16 * f * (sin(q.x) * sin(q.y));
    o.g = vec2(cos(q.x), cos(q.y)) * .05 * f; o.rough = .34;
  } else if (m == 4) {
    // 2x2 twill, tows 2.2 mm wide
    vec2 q = s / .0022; vec2 c = floor(q); vec2 fr = fract(q) - .5;
    float over = step(1.5, mod(c.x + c.y, 4.));
    float f = fade(.0044, s), f2 = fade(.0011, s);
    float along = over > .5 ? fr.x : fr.y;
    vec2 tilt = over > .5 ? vec2(fr.y * .3, fr.x * .75) : vec2(fr.y * .75, fr.x * .3);
    tilt = over > .5 ? vec2(0., fr.y * 1.1) : vec2(fr.x * 1.1, 0.);
    float bend = (over > .5 ? fr.x : fr.y) * .35;
    o.g = (tilt + (over > .5 ? vec2(bend, 0.) : vec2(0., bend))) * .55 * f;
    float gap = smoothstep(.5, .36, abs(over > .5 ? fr.y : fr.x));
    float fil = sin((over > .5 ? fr.y : fr.x) * 44.) * .5 + .5;
    o.col = vec3(.021,.022,.025) * mix(1., mix(.45, 1.25, gap) * (over > .5 ? 1.75 : .55) * (.8 + .35 * fil * f2), f);
    o.rough = mix(.42, .34, f); o.metal = .25;
  } else {
    // brushed / turned metal: streaks run round tubes, along fins
    vec2 bq = uKind == 2 ? vec2(s.x * 2.2, s.y * 210.) : vec2(s.x * 2.2, s.y * 210.);
    vec4 b = texture2D(uNoise, bq), b2 = texture2D(uNoise, bq * vec2(1.7, 3.1) + .37);
    float st = (b.g + b2.g) * .5 - .5; float f = fade(.0016, s);
    vec3 c = m == 5 ? vec3(.93,.935,.945) : m == 6 ? vec3(.68,.64,.60) : vec3(.78,.77,.76);
    o.col = c * (1. + st * .12) * (.985 + .03 * n.r);
    o.g = vec2(0., st * .3 * f); o.rough = (m == 5 ? .2 : m == 6 ? .27 : .13) + st * .12 + n.b * .04; o.metal = 1.;
  }
  return o;
}
float sRough, sMetal, sCoat, sCoatR, sXa; vec2 sG, sGC;
vec3 skinColour(){
  vec2 s = vec2(uKind == 2 ? vS.x : vS.x * uCirc, vS.y);
  vec2 nuv = uKind == 2 ? s * 2.3 : vec2(vS.x * max(1., floor(uCirc * 2.3 + .5)), s.y * 2.3);
  // keep the weave whole round the tube
  vec2 sm = s; if (uKind != 2) { float k = max(1., floor(uCirc / .0088 + .5)) * .0088; sm.x = vS.x * k; }
  vec4 n = texture2D(uNoise, nuv), nf = texture2D(uNoise, nuv * 23.);
  vec3 tint = uBase; float acc = 0.; float H = uY1 - uY0, y = s.y - uY0;
  float D = uCirc / 3.14159;
  if (uKind == 0 || uKind == 3) acc = pattern(vS.x, y, H, uCirc);
  vec3 paint = mix(uBase, uAccent, acc);
  float bare = 0.;                              // 1 = substrate showing
  float metalMat = step(4.5, float(uMat));
  if (vZone > .5) bare = 1.;
  else {
    if (uKind == 0) {
      float aft = uMat == 4 ? min(D * 1.25, H * .24) : uMat <= 1 ? D * .1 : uMat == 3 ? 0. : D * .055;
      float fwd = uMat == 4 ? min(D * .34, H * .1) : uMat <= 1 ? D * .045 : 0.;
      bare = max(1. - aastep(aft, y), aastep(H - fwd, y)) * step(1e-5, aft);
      float pin = uMat == 4 ? band(y, aft + D * .03, aft + D * .055) + band(y, H - fwd - D * .055, H - fwd - D * .03) : 0.;
      paint = mix(paint, uAccent, pin);
      // roll pattern: two rows of small black and white checks under the forward joint
      float rh = uCirc / 24.; float ry = y - (H - max(D * 1.32, rh * 5.) );
      if (uDetail > .5 && uPattern != 3 && uPattern != 5) {
        vec2 q = vec2(vS.x * 12., ry / rh * .5) + .25; vec2 f = abs(fract(q) - .5) - .25; vec2 w = max(fwidth(q), 1e-5) * .7;
        vec2 e = smoothstep(-w, w, f); float k = mix(e.x, 1. - e.x, e.y);
        float inb = band(ry, 0., rh * 2.);
        paint = mix(paint, mix(vec3(.88), vec3(.012), k), inb);
      }
    } else if (uKind == 1) {
      // bare metal tip on long noses, a pinstripe where the paint stops
      float tipL = uFin.x; bare = aastep(H - tipL, y) * step(1e-5, tipL);
      if (uMat == 4) { bare = max(bare, aastep(H * .46, y)); paint = mix(paint, uAccent, band(y, H * .46 - D * .07, H * .46 - D * .035)); }
      paint = mix(paint, mix(paint, vec3(.9), .9), band(y, H - tipL - D * .05, H - tipL - D * .022) * step(1e-5, tipL));
    } else if (uKind == 2) {
      // uFin = root chord, span, tip mask, -
      float sp = s.y / uFin.y;
      if (uMat == 4) { bare = 1. - aastep(.7, sp + (s.x / uFin.x) * .18); paint = mix(paint, uAccent, band(sp + (s.x / uFin.x) * .18, .72, .745)); }
      else if (uMat == 1) bare = 0.;
      paint = mix(paint, uAccent, band(sp, .9, .955) * (uMat == 4 || uMat == 1 ? 0. : 1.));
    }
  }
  float decal = 0., halo = 0.;
  if (uKind == 0 && uDecalOn > .5 && vZone < .5) {
    // text climbs the tube, on both sides
    float th = fract(vS.x * 2. + .5) - .5;      // half turns: centred at 0 and pi
    vec2 q = vec2((s.y - uDecalRect.x) / uDecalRect.y, .5 + (th * .5 * uCirc) / uDecalRect.z);
    if (abs(q.y - .5) < .5 && q.x > 0. && q.x < 1.) {
      vec2 px = vec2(dFdx(s.y), dFdy(s.y)) / uDecalRect.y, py = vec2(dFdx(vS.x), dFdy(vS.x)) * uCirc / uDecalRect.z;
      vec4 d = textureGrad(uDecal, vec2(.5 + (q.x - .5) * uDecalRect.w, q.y), vec2(px.x * uDecalRect.w, py.x), vec2(px.y * uDecalRect.w, py.y));
      decal = smoothstep(.35, .65, d.r); halo = smoothstep(.35, .65, d.g);
    }
  }
  float ink = 0.;
  if (uKind == 0 && uDetail > .5 && vZone < .5) {
    for (int i = 0; i < 4; i++) {
      float yc = uMarkA[i]; if (yc < -9.) continue;
      float h = min(D * .17, .018), w = h * 4.;
      float ac = i == 0 ? .25 : i == 1 ? .75 : i == 2 ? .27 : .5;
      vec2 q = vec2((ac - vS.x) * uCirc / w + .5, (s.y - yc) / h + .5);
      if (i == 3) q = vec2((s.y - yc) / w + .5, (vS.x - ac) * uCirc / h + .5);
      if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) {
        vec2 dx = i == 3 ? vec2(dFdx(s.y) / w, dFdx(vS.x) * uCirc / h) : vec2(-dFdx(vS.x) * uCirc / w, dFdx(s.y) / h);
        vec2 dy = i == 3 ? vec2(dFdy(s.y) / w, dFdy(vS.x) * uCirc / h) : vec2(-dFdy(vS.x) * uCirc / w, dFdy(s.y) / h);
        ink = max(ink, textureGrad(uMarks, vec2(q.x, 1. - (float(i) + 1. - q.y) * .25), dx * vec2(1., .25), dy * vec2(1., .25)).r);
      }
    }
  }
  vec3 inkCol = lum(paint) > .22 ? vec3(.015,.02,.04) : vec3(.86);
  vec3 halCol = lum(uDecalCol) > .3 ? vec3(.012,.016,.035) : vec3(.92);
  paint = mix(paint, inkCol, ink * .88);
  paint = mix(paint, halCol, halo * .96); paint = mix(paint, uDecalCol, decal);

  // scuffs and chips when the finish is dull
  float worn = 1. - smoothstep(.12, .42, uGloss);
  if (worn > .01 && vZone < .5) {
    float edge = uKind == 2 ? 0. : exp(-min(y, H - y) / (D * .05 + .002));
    vec4 nm = texture2D(uNoise, nuv * 6.); float chips = smoothstep(.80 - edge * .4, .83 - edge * .4, nm.r * .7 + nf.g * .3);
    float scr = smoothstep(.80, .86, texture2D(uNoise, vec2(nuv.x * 1.3 + nuv.y * .4, nuv.y * 11.)).g) * smoothstep(.45, .7, n.a);
    bare = max(bare, sat1(chips + scr * .6) * worn);
  }
  Sub b = substrate(uMat, sm, nuv, uBase, vZone);
  if (uKind == 1 && uFin.x > 1e-5 && uMat < 4 && vZone < .5) { b = substrate(5, sm, nuv, uBase, 0.); }
  if (uKind == 1 && uMat == 4 && y > H - uFin.x && uFin.x > 1e-5) b = substrate(5, sm, nuv, uBase, 0.);
  // what the paint itself is like over each material
  float pr = mix(.74, .3, uGloss), pm = 0.; vec2 pg = (n.ga - .5) * .012;
  if (metalMat > .5) {                          // anodised: colour carried by the metal
    vec3 an = mix(b.col, mix(vec3(lum(paint)), paint, 1.12) * mix(1.15, .97, lum(paint)), uMat == 6 ? .72 : .9);
    float dye = 1. - max(ink * .88, halo);      // lettering is printed on top
    paint = mix(paint, max(an, 0.), dye); pm = .92 * dye; pr = mix(pr, b.rough + .04, dye); pg = b.g * dye;
  } else if (uMat == 1) {                       // wood stain
    vec3 gr = b.col / vec3(.70,.50,.29); paint = mix(paint, paint * gr * sqrt(gr), .85 * (1. - max(ink, halo))); pg += b.g * .8;
  } else if (uMat == 0) pg += b.g * .55;
  else if (uMat == 2) { pg += b.g * .85; pr += .08; }
  vec3 col = mix(paint, b.col, bare);
  sRough = mix(pr, b.rough, bare); sMetal = mix(pm, b.metal, bare); sG = mix(pg, b.g, bare);
  sCoat = smoothstep(.1, .75, uGloss) * mix(1., uMat == 4 ? 1. : .0, bare) * (metalMat > .5 ? .55 : 1.);
  if (vZone > .5) sCoat = uMat == 4 && vZone < 1.5 ? .4 : 0.;
  sCoatR = mix(.4, .025, uGloss);
  sGC = (texture2D(uNoise, nuv * 7.).ra - .5) * .009 + (texture2D(uNoise, nuv * 2.).ra - .5) * .006;
  // panel seams
  if (uKind != 2 && vZone < .5) for (int i = 0; i < 4; i++) {
    float d = (s.y - uSeams[i]) / max(.00055, D * .0045), w = max(fwidth(s.y) / max(.00055, D * .0045), .001);
    float g = exp(-d * d / (1. + w * w)) / sqrt(1. + w * w);
    col *= 1. - .82 * g; sG.y += d * exp(-d * d) * .9 / (1. + w * w); sCoat *= 1. - g;
  }
  return col;
}
vec3 skinPerturb(vec3 n, vec2 g){
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 a = vec2(uKind == 2 ? vS.x : vS.x * uCirc, vS.y);
  vec2 st0 = dFdx(a), st1 = dFdy(a);
  vec3 q1p = cross(q1, n), q0p = cross(n, q0);
  vec3 T = q1p * st0.x + q0p * st1.x, B = q1p * st0.y + q0p * st1.y;
  float det = max(dot(T, T), dot(B, B)); float sc = det == 0. ? 0. : inversesqrt(det);
  return normalize(n - (T * g.x + B * g.y) * sc);
}
`;

export interface SkinParams {
  kind: SkinKind; material: MaterialId; base: string; accent: string; pattern?: PatternId; gloss: number;
  circ: number; y0: number; y1: number; seams?: number[]; marks?: number[]; detail?: boolean;
  decal?: { texture: THREE.Texture; rect: [number, number, number, number]; colour: string } | null;
  fin?: [number, number, number, number];
}
type U = Record<string, THREE.IUniform>;
export type SkinMaterial = THREE.MeshPhysicalMaterial & { u: U };

let blank: THREE.DataTexture | null = null;
export function createSkin(): SkinMaterial {
  blank ??= Object.assign(new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1), { needsUpdate: true });
  const m = new THREE.MeshPhysicalMaterial({ clearcoat: 1, roughness: 0.4, metalness: 0 }) as SkinMaterial;
  m.u = {
    uBase: { value: new THREE.Color() }, uAccent: { value: new THREE.Color() }, uDecalCol: { value: new THREE.Color() },
    uPattern: { value: 0 }, uMat: { value: 3 }, uKind: { value: 0 }, uGloss: { value: 0.8 }, uCirc: { value: 0.3 }, uY0: { value: 0 }, uY1: { value: 1 },
    uXray: { value: 0 }, uHover: { value: 0 }, uSelect: { value: 0 }, uSeed: { value: 0 }, uDecalOn: { value: 0 }, uDetail: { value: 1 },
    uSeams: { value: new THREE.Vector4(-99, -99, -99, -99) }, uDecalRect: { value: new THREE.Vector4(0, 1, 1, 1) }, uMarkA: { value: new THREE.Vector4(-99, -99, -99, -99) },
    uFin: { value: new THREE.Vector4() }, uNoise: { value: noiseTexture() }, uDecal: { value: blank }, uMarks: { value: marksTexture() },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, m.u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aZone; varying vec2 vS; varying float vZone; varying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = uv; vZone = aZone; vObj = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\n' + PARS)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = skinColour();')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(sRough, .05, 1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sMetal;')
      .replace('#include <normal_fragment_maps>', 'normal = skinPerturb(normal, sG);')
      .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = skinPerturb(nonPerturbedNormal, sGC);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat = sCoat; material.clearcoatRoughness = min(max(sCoatR, .045) + geometryRoughness, 1.);')
      .replace('#include <opaque_fragment>', /* glsl */`
        float nv = sat1(abs(dot(normalize(vViewPosition), nonPerturbedNormal)));
        float fr = pow(1. - nv, 2.4);
        if (uXray > .001) {
          vec3 glass = mix(vec3(.62,.84,1.), diffuseColor.rgb, .45) * (.35 + fr * 1.0) + totalSpecular * .6 + (outgoingLight - totalDiffuse) * .4;
          outgoingLight = mix(outgoingLight, glass, uXray);
          diffuseColor.a = mix(1., sat1((uKind == 2 ? .30 : .11) + fr * .9 + lum(totalSpecular) * .3), uXray);
        }
        float hi = max(uHover * .55, uSelect);
        if (hi > .001) { vec3 hc = mix(vec3(.12,.55,1.), vec3(1.,.36,.09), step(.001, uSelect)); outgoingLight += hc * (pow(1. - nv, 1.8) * 1.5 + .05) * hi; }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'apogee-skin-1';
  return m;
}

export function setSkin(m: SkinMaterial, p: SkinParams) {
  const u = m.u;
  (u.uBase.value as THREE.Color).set(p.base); (u.uAccent.value as THREE.Color).set(p.accent);
  u.uPattern.value = PAT_INDEX[p.pattern ?? 'solid']; u.uMat.value = MAT_INDEX[p.material]; u.uKind.value = KIND[p.kind];
  u.uGloss.value = p.gloss; u.uCirc.value = p.circ; u.uY0.value = p.y0; u.uY1.value = p.y1; u.uDetail.value = p.detail === false ? 0 : 1;
  const s = p.seams ?? [], k = p.marks ?? [];
  (u.uSeams.value as THREE.Vector4).set(s[0] ?? -99, s[1] ?? -99, s[2] ?? -99, s[3] ?? -99);
  (u.uMarkA.value as THREE.Vector4).set(k[0] ?? -99, k[1] ?? -99, k[2] ?? -99, k[3] ?? -99);
  (u.uFin.value as THREE.Vector4).fromArray(p.fin ?? [0, 1, 0, 0]);
  u.uDecalOn.value = p.decal ? 1 : 0;
  if (p.decal) { u.uDecal.value = p.decal.texture; (u.uDecalRect.value as THREE.Vector4).fromArray(p.decal.rect); (u.uDecalCol.value as THREE.Color).set(p.decal.colour); }
}
