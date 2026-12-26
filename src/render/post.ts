import * as THREE from 'three';
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';

const FRAG = /* glsl */ `
uniform float uExposure, uSat, uWarm, uVig, uFlare, uShaft, uSharp, uTimeN; uniform vec3 uSunPos; // xy = uv, z = visible 0..1
// Filmic shoulder and toe on a straight mid-section (after Uchimura), so mid-tones keep their colour
vec3 curve(vec3 x) {
  const float P = 1.0, a = 1.08, m = 0.24, l = 0.36, c = TOE;
  const float l0 = ((P - m) * l) / a, S0 = m + l0, S1 = m + a * l0, C2 = (a * P) / (P - S1);
  vec3 w0 = 1.0 - smoothstep(0.0, m, x), w2 = step(m + l0, x), w1 = 1.0 - w0 - w2;
  return m * pow(max(x, 0.0) / m, vec3(c)) * w0 + (m + a * (x - m)) * w1 + (P - (P - S1) * exp(-C2 * (x - S0) / P)) * w2;
}
vec3 filmic(vec3 c) {
  vec3 per = curve(c); float pk = max(max(c.r, c.g), max(c.b, 1e-5)), k = curve(vec3(pk)).x;
  vec3 hue = c / pk * k;                       // same hue, only brightness squeezed: skies stay blue, flames stay orange
  hue = mix(hue, vec3(k), smoothstep(1.6, 12.0, pk) * 0.8);  // very hot things still go white
  return mix(per, hue, 0.55);
}
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float disc(vec2 d, float r, float soft) { return smoothstep(r, r - soft, length(d)); }
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = max(inputColor.rgb, vec3(0.0));
  #ifdef SHARPEN
  { vec3 n = texture2D(inputBuffer, uv + vec2(0.0, texelSize.y)).rgb + texture2D(inputBuffer, uv - vec2(0.0, texelSize.y)).rgb + texture2D(inputBuffer, uv + vec2(texelSize.x, 0.0)).rgb + texture2D(inputBuffer, uv - vec2(texelSize.x, 0.0)).rgb;
    vec3 t0 = c / (1.0 + c), t1 = n * 0.25; t1 /= 1.0 + t1; vec3 t = clamp(t0 + clamp((t0 - t1) * uSharp, -0.05, 0.05), 0.0, 0.995); c = t / (1.0 - t); }
  #endif
  vec2 asp = vec2(aspect, 1.0);
  if (uSunPos.z > 0.0) {
    float vis = 0.0;  // read back the picture where the sun should be: hidden behind anything = no flare
    for (int i = 0; i < 5; i++) { float an = float(i) * 1.2566; vis += smoothstep(6.0, 60.0, texture2D(inputBuffer, uSunPos.xy + vec2(cos(an), sin(an)) * 0.0035 / asp).g); }
    vis *= 0.2 * uSunPos.z;
    #ifdef SHAFTS
    { vec2 st = (uSunPos.xy - uv) / 20.0; vec2 p = uv + st * ign(gl_FragCoord.xy); float s = 0.0;
      for (int i = 0; i < 20; i++) { vec3 q = texture2D(inputBuffer, p).rgb; s += smoothstep(1.2, 9.0, dot(q, vec3(0.3, 0.5, 0.2))); p += st; }
      float fall = exp(-length((uv - uSunPos.xy) * asp) * 2.4); c += vec3(1.0, 0.86, 0.66) * s / 20.0 * fall * uShaft * uSunPos.z; }
    #endif
    if (vis > 0.001) {
      vec2 ax = (vec2(0.5) - uSunPos.xy) * asp, d = (uv - uSunPos.xy) * asp; vec3 f = vec3(0.0);
      float r = length(d), th = atan(d.y, d.x);
      f += vec3(1.0, 0.8, 0.55) * (0.035 / (r * 9.0 + 0.12)) * (0.75 + 0.25 * sin(th * 6.0 + 0.4) * sin(th * 11.0));
      f += vec3(1.0, 0.92, 0.8) * exp(-abs(d.y) * 260.0) * exp(-abs(d.x) * 3.4) * 0.10;
      f += vec3(0.25, 0.75, 0.55) * disc(d - ax * 1.38, 0.030, 0.016) * 0.030;
      f += vec3(0.95, 0.5, 0.25) * disc(d - ax * 1.72, 0.062, 0.02) * 0.018;
      f += vec3(0.35, 0.5, 1.0) * disc(d - ax * 2.25, 0.105, 0.03) * 0.016;
      f += vec3(0.4, 0.8, 1.0) * disc(d - ax * 0.62, 0.016, 0.01) * 0.045;
      c += f * vis * uFlare;
    }
  }
  c *= uExposure;
  c *= vec3(1.0 + uWarm, 1.0, 1.0 - uWarm);
  vec2 q = (uv - 0.5) * vec2(mix(1.0, aspect, 0.35), 1.0);
  c *= 1.0 - uVig * smoothstep(0.32, 0.95, length(q) * 1.25);
  c = filmic(c);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float mx = max(c.r, max(c.g, c.b)), sat = (mx - min(c.r, min(c.g, c.b))) / max(mx, 1e-4);
  c = mix(vec3(l), c, 1.0 + (uSat - 1.0) * (1.0 - sat * 0.6));    // lift dull colours more than already vivid ones
  c += vec3(-0.004, 0.001, 0.008) * (1.0 - smoothstep(0.0, 0.25, l)) * smoothstep(0.0, 0.03, l); // cool shadows
  c += (ign(gl_FragCoord.xy + uTimeN * 5.3) - 0.5) / 255.0 * 1.2;   // hides banding in skies
  outputColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

/** Sun flare, light shafts, sharpening, exposure, tone curve and grade in one full-screen pass. */
export class FinishEffect extends Effect {
  constructor(opts: { shafts: boolean; sharpen: boolean; /** softer shadows in the tone curve */ gentle?: boolean }) {
    super('FinishEffect', FRAG, {
      blendFunction: BlendFunction.SRC, attributes: EffectAttribute.CONVOLUTION,
      defines: new Map<string, string>([['TOE', opts.gentle ? '1.17' : '1.28'], ...(opts.shafts ? [['SHAFTS', '1'] as [string, string]] : []), ...(opts.sharpen ? [['SHARPEN', '1'] as [string, string]] : [])]),
      uniforms: new Map<string, THREE.Uniform>([
        ['uExposure', new THREE.Uniform(1)], ['uSat', new THREE.Uniform(1.1)], ['uWarm', new THREE.Uniform(0.02)], ['uVig', new THREE.Uniform(0.28)],
        ['uFlare', new THREE.Uniform(1)], ['uShaft', new THREE.Uniform(0.35)], ['uSharp', new THREE.Uniform(0.35)], ['uTimeN', new THREE.Uniform(0)], ['uSunPos', new THREE.Uniform(new THREE.Vector3())],
      ]),
    });
  }
  set(name: string, v: number): void { this.uniforms.get(name)!.value = v; }
  get sun(): THREE.Vector3 { return this.uniforms.get('uSunPos')!.value as THREE.Vector3; }
}
