import * as THREE from 'three';
import { AIR_GLSL, HAZE_GLSL, HZ_HEIGHT, HZ_ROWS, HZ_SH, HZ_W } from './haze.glsl';
import { FS_VERT, FullscreenPass } from './fullscreen';
import { SUN_E, SUN_TINT, type SiteLook } from './sites';

const lutTarget = (w: number, h: number): THREE.WebGLRenderTarget => {
  const t = new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    depthBuffer: false, generateMipmaps: false,
  });
  t.texture.wrapS = t.texture.wrapT = THREE.ClampToEdgeWrapping;
  return t;
};

const TRANS_FRAG = /* glsl */ `
precision highp float; varying vec2 vUv;
${AIR_GLSL}
void main() {
  float u = clamp((vUv.x * 256.0 - 0.5) / 255.0, 0.0, 1.0), v = clamp((vUv.y * 64.0 - 0.5) / 63.0, 0.0, 1.0);
  highp float H = sqrt(aRt * aRt - aRb * aRb), rho = v * H;
  highp float r = sqrt(rho * rho + aRb * aRb), h = rho * rho / (r + aRb);
  highp float dmin = aRt - r, dmax = rho + H, d = dmin + u * (dmax - dmin);
  highp float mu = d < 1e-4 ? 1.0 : clamp((H * H - rho * rho - d * d) / (2.0 * r * d), -1.0, 1.0);
  highp vec3 od = vec3(0.0);
  for (int i = 0; i < 48; i++) {
    highp float t = (float(i) + 0.5) / 48.0 * d;
    highp float q = h * (2.0 * aRb + h) + 2.0 * r * mu * t + t * t;
    vec3 a, b, e; air(q / (sqrt(max(aRb * aRb + q, 1.0)) + aRb), a, b, e);
    od += e * (d / 48.0);
  }
  gl_FragColor = vec4(exp(-od), 1.0);
}`;

const MULTI_FRAG = /* glsl */ `
precision highp float; varying vec2 vUv;
${AIR_GLSL}
uniform sampler2D tTrans; uniform vec3 aGround;
void main() {
  float muS = clamp((vUv.x * 32.0 - 0.5) / 31.0, 0.0, 1.0) * 2.0 - 1.0;
  float h = clamp((vUv.y * 32.0 - 0.5) / 31.0, 0.0, 1.0) * (aRt - aRb - 0.02) + 0.01;
  vec3 sun = vec3(sqrt(max(1.0 - muS * muS, 0.0)), muS, 0.0);
  vec3 lum = vec3(0.0), fms = vec3(0.0);
  for (int j = 0; j < 64; j++) {
    float k = float(j) + 0.5, cy = 1.0 - 2.0 * k / 64.0, sy = sqrt(max(1.0 - cy * cy, 0.0)), ph = k * 2.39996323;
    vec3 dir = vec3(cos(ph) * sy, cy, sin(ph) * sy);
    highp float g = toGround(h, dir.y), tm = g > 0.0 ? g : toSphere(h, dir.y, aRt - aRb - h);
    vec3 T = vec3(1.0), l = vec3(0.0), f = vec3(0.0);
    for (int i = 0; i < 20; i++) {
      highp float t = (float(i) + 0.5) / 20.0 * tm, dt = tm / 20.0;
      highp vec3 p = vec3(0.0, aRb + h, 0.0) + dir * t; highp float r = length(p), hh = r - aRb;
      vec3 sR, sM, e; air(hh, sR, sM, e);
      float ms = dot(p, sun) / r;
      vec3 st = texture2D(tTrans, transUv(max(hh, 0.0), ms)).rgb * smoothstep(-0.02, 0.02, ms + sqrt(max(2.0 * hh / aRb, 0.0)));
      vec3 s = sR + sM, dT = exp(-e * dt), ee = max(e, vec3(1e-7));
      l += T * (s * st - s * st * dT) / ee / (4.0 * PI_);
      f += T * (s - s * dT) / ee;
      T *= dT;
    }
    if (g > 0.0) l += T * texture2D(tTrans, transUv(0.0, muS)).rgb * max(muS, 0.0) * aGround / PI_;
    lum += l / 64.0; fms += f / 64.0;
  }
  gl_FragColor = vec4(lum / max(1.0 - fms, vec3(0.05)), 1.0);
}`;

const VIEW_FRAG = /* glsl */ `
precision highp float; varying vec2 vUv;
${AIR_GLSL}
uniform sampler2D tTrans, tMulti; uniform vec3 aSun, aNight; uniform float uAlt, uMuS, uGain, uSatur;
float hg(float c, float g) { float k = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (4.0 * PI_ * pow(max(k, 1e-4), 1.5)); }
void main() {
  float py = vUv.y * ${HZ_ROWS * 2}.0;
  bool through = py > ${HZ_ROWS}.0;
  float row = (through ? py - ${HZ_ROWS}.0 : py);
  highp float h = max(uAlt, 1.0) * 1e-3;
  highp float dip = atan(sqrt(h * (2.0 * aRb + h)), aRb);
  float s, el;
  if (row >= 96.0) { s = clamp((row - 96.5) / 95.0, 0.0, 1.0); el = s * s * (1.5707963 + dip) - dip; }
  else { s = clamp((95.5 - row) / 95.0, 0.0, 1.0); el = -s * s * (1.5707963 - dip) - dip; }
  float u = clamp((vUv.x * 256.0 - 0.5) / 255.0, 0.0, 1.0), cp = 1.0 - 2.0 * u * u, sp = sqrt(max(1.0 - cp * cp, 0.0));
  float ce = cos(el);
  vec3 dir = vec3(ce * cp, sin(el), ce * sp), sun = vec3(sqrt(max(1.0 - uMuS * uMuS, 0.0)), uMuS, 0.0);
  highp vec3 o = vec3(0.0, aRb + h, 0.0);
  highp float hStart = h, muV = dir.y;
  highp float t0 = 0.0, topGap = aRt - aRb - h;
  vec3 L = vec3(0.0), T = vec3(1.0);
  bool miss = false;
  highp float b = (aRb + h) * muV;
  if (topGap < 0.0) { // above the air: step in to where it begins
    highp float c = -topGap * (2.0 * aRt - topGap), disc = b * b - c;
    if (b >= 0.0 || disc <= 0.0) miss = true; else t0 = c / (-b + sqrt(disc));
  }
  if (!miss) {
    bool ground = row < 96.0;
    highp float tEnd, bb = b;
    if (ground) { highp float g = toGround(h, min(muV, -1e-6)); tEnd = g > 0.0 ? g : -bb; }
    else if (topGap < 0.0) { highp float c = -topGap * (2.0 * aRt - topGap); tEnd = -b + sqrt(max(b * b - c, 0.0)); }
    else tEnd = toSphere(h, muV, topGap);
    highp float len = max(tEnd - t0, 0.0);
    float c = dot(dir, sun);
    float pr = 0.0596831 * (1.0 + c * c);
    vec3 pm = vec3(hg(c, aG.x), hg(c, aG.y), hg(c, aG.z));
    float curve = mix(1.0, 0.0, smoothstep(8.0, 40.0, h));
    float a0 = 0.0;
    for (int i = 0; i < 48; i++) {
      float x = (float(i) + 1.0) / 48.0; float a1 = mix(x, x * x, curve);
      highp float t = t0 + 0.5 * (a0 + a1) * len, dt = (a1 - a0) * len; a0 = a1;
      highp float q = h * (2.0 * aRb + h) + 2.0 * b * t + t * t, r = sqrt(max(aRb * aRb + q, 1.0)), hh = max(q / (r + aRb), 0.0);
      float ms = clamp((o.y * sun.y + t * c) / r, -1.0, 1.0);
      vec3 sR, sM, e; air(hh, sR, sM, e);
      float low = -sqrt(max(2.0 * hh / aRb, 0.0));
      vec3 st = texture2D(tTrans, transUv(hh, ms)).rgb * smoothstep(low - 0.008, low + 0.008, ms);
      vec3 msc = texture2D(tMulti, vec2((ms * 0.5 + 0.5) * 31.0 / 32.0 + 0.5 / 32.0, hh / (aRt - aRb) * 31.0 / 32.0 + 0.5 / 32.0)).rgb;
      vec3 S = aSun * ((sR * pr + sM * pm) * st + (sR + sM) * msc) + (sR + sM) * aNight;
      vec3 dT = exp(-e * dt);
      L += T * (S - S * dT) / max(e, vec3(1e-7));
      T *= dT;
    }
  }
  // the boost is for the sky itself; looking down it fades out so the ground keeps its own colours
  float skyK = row >= 96.0 ? 1.0 : 1.0 - smoothstep(0.02, 0.30, -el - dip);
  L *= mix(0.9, uGain, skyK); L = max(mix(vec3(dot(L, vec3(0.2126, 0.7152, 0.0722))), L, mix(1.0, uSatur, skyK)), vec3(0.0));
  gl_FragColor = vec4(through ? T : min(L, vec3(500.0)), 1.0);
}`;

/** Owns the scattering tables and the CPU copy of the same air model. */
export class Atmosphere {
  readonly trans = lutTarget(256, 64);
  readonly multi = lutTarget(32, 32);
  readonly atlas = lutTarget(HZ_W, HZ_HEIGHT);
  readonly airUniforms: Record<string, THREE.IUniform> = {
    aRb: { value: 6371 }, aRt: { value: 6471 }, aElev: { value: 0 },
    aBr: { value: new THREE.Vector3() }, aBms: { value: new THREE.Vector3() }, aBme: { value: new THREE.Vector3() },
    aBo: { value: new THREE.Vector3() }, aG: { value: new THREE.Vector3() }, aH: { value: new THREE.Vector2(8, 1.2) },
  };
  readonly uniforms: Record<string, THREE.IUniform>;
  private look!: SiteLook;
  private pTrans: FullscreenPass; private pMulti: FullscreenPass; private pView: FullscreenPass;

  constructor() {
    this.uniforms = {
      hzLut: { value: this.atlas.texture }, hzR: { value: 6.371e6 }, hzAlt: { value: 2 }, hzOn: { value: 1 }, hzY0: { value: 0 },
      hzUp: { value: new THREE.Vector3(0, 1, 0) }, hzSun: { value: new THREE.Vector3(0, 1, 0) },
      hzBetaR: { value: new THREE.Vector3() }, hzBetaM: { value: new THREE.Vector3() }, hzFogCol: { value: new THREE.Vector3() },
      hzH: { value: new THREE.Vector2(8000, 1200) }, hzRes: { value: new THREE.Vector2(1, 1) }, hzProj: { value: new THREE.Vector2(1, 1) },
      hzShadow: { value: new THREE.Vector4(0, 0, 8000, 0) }, hzShadow2: { value: new THREE.Vector4(1e6, 2e6, 1, 0) },
    };
    const mk = (frag: string, u: Record<string, THREE.IUniform>) =>
      new FullscreenPass(new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: frag, uniforms: { ...this.airUniforms, ...u } }));
    this.pTrans = mk(TRANS_FRAG, {});
    this.pMulti = mk(MULTI_FRAG, { tTrans: { value: this.trans.texture }, aGround: { value: new THREE.Vector3() } });
    this.pView = mk(VIEW_FRAG, {
      tTrans: { value: this.trans.texture }, tMulti: { value: this.multi.texture },
      aSun: { value: new THREE.Vector3(...SUN_TINT).multiplyScalar(SUN_E) }, aNight: { value: new THREE.Vector3() },
      uAlt: { value: 2 }, uMuS: { value: 1 }, uGain: { value: 1 }, uSatur: { value: 1 },
    });
  }

  private seen = new THREE.Vector3(-1e9, 9, 0);
  setLook(r: THREE.WebGLRenderer, look: SiteLook): void {
    this.seen.set(-1e9, 9, 0);
    this.look = look;
    const a = this.airUniforms, u = this.uniforms, km = look.radius / 1000;
    u.hzR!.value = look.radius; u.hzY0!.value = look.seaLevel;
    u.hzOn!.value = look.air ? 1 : 0;
    a.aRb!.value = km;
    if (!look.air) { // no air: the tables must read "nothing added, everything passes"
      a.aRt!.value = km + 50; a.aElev!.value = 0;
      for (const k of ['aBr', 'aBms', 'aBme', 'aBo', 'aG']) (a[k]!.value as THREE.Vector3).set(0, 0, 0);
      u.hzBetaR!.value.set(0, 0, 0); u.hzBetaM!.value.set(0, 0, 0);
    } else {
      const air = look.air, e = look.elevation / 1000;
      a.aRt!.value = km + air.top; a.aElev!.value = e;
      a.aBr!.value.set(...air.betaR); a.aBms!.value.set(...air.betaMs); a.aBme!.value.set(...air.betaMe);
      a.aBo!.value.set(...air.ozone); a.aG!.value.set(...air.g); a.aH!.value.set(air.HR, air.HM);
      u.hzH!.value.set(air.HR * 1000, air.HM * 1000);
      u.hzBetaR!.value.set(...air.betaR).multiplyScalar(1e-3 * Math.exp(-e / air.HR));
      u.hzBetaM!.value.set(...air.betaMe).multiplyScalar(1e-3 * Math.exp(-e / air.HM));
    }
    this.pMulti.material.uniforms.aGround!.value.set(...look.ground);
    this.pView.material.uniforms.uGain!.value = look.skyGain; this.pView.material.uniforms.uSatur!.value = look.skySat;
    this.pTrans.render(r, this.trans);
    this.pMulti.render(r, this.multi);
  }

  /** Refresh the sky for this camera height and sun height. Cheap: 256 x 384 texels. */
  updateView(r: THREE.WebGLRenderer, altitude: number, muSun: number, night: THREE.Vector3): void {
    // standing still costs nothing: redraw only for a visible change of height or light
    const k = this.seen; if (Math.abs(altitude - k.x) < 1 + k.x * 0.002 && Math.abs(muSun - k.y) < 2e-4 && Math.abs(night.z - k.z) < 1e-5) return;
    k.set(altitude, muSun, night.z);
    const u = this.pView.material.uniforms;
    u.uAlt!.value = altitude; u.uMuS!.value = muSun; u.aNight!.value.copy(night);
    this.atlas.viewport.set(0, 0, HZ_W, HZ_ROWS * 2); this.atlas.scissor.set(0, 0, HZ_W, HZ_ROWS * 2);
    this.pView.render(r, this.atlas);
  }
  /** the cloud module draws its shadow map into the spare rows */
  drawShadow(r: THREE.WebGLRenderer, pass: FullscreenPass): void {
    this.atlas.viewport.set(0, HZ_ROWS * 2, HZ_SH, HZ_SH); this.atlas.scissor.set(0, HZ_ROWS * 2, HZ_SH, HZ_SH);
    pass.render(r, this.atlas);
  }

  /** Colour of sunlight that reaches `altitude` (m) with the sun at sine-elevation `mu`. */
  sunThrough(altitude: number, mu: number, out: THREE.Color): THREE.Color {
    const air = this.look.air;
    const R = this.look.radius / 1000, h = Math.max(altitude / 1000, 0);
    const dip = -Math.sqrt(Math.max(0, 1 - (R / (R + h)) ** 2));
    const lit = THREE.MathUtils.smoothstep(mu, dip - 0.006, dip + 0.012);
    if (!air) return out.setRGB(lit, lit, lit);
    const e = this.look.elevation / 1000, r = R + h, b = r * mu;
    const gap = air.top - h;
    if (gap <= 0 && mu > dip + 0.05) return out.setRGB(1, 1, 1);
    const end = -b + Math.sqrt(Math.max(b * b + gap * (2 * r + gap), 0));
    let x = 0, y = 0, z = 0;
    const N = 64;
    for (let i = 0; i < N; i++) {
      const t0 = (i / N) ** 2 * end, t1 = ((i + 1) / N) ** 2 * end, t = (t0 + t1) / 2, dt = t1 - t0;
      const hh = Math.max(Math.sqrt(r * r + 2 * b * t + t * t) - R, 0) + e;
      const dr = Math.exp(-hh / air.HR), dm = Math.exp(-hh / air.HM), oz = Math.max(0, 1 - Math.abs(hh - 25) / 15);
      x += (air.betaR[0] * dr + air.betaMe[0] * dm + air.ozone[0] * oz) * dt;
      y += (air.betaR[1] * dr + air.betaMe[1] * dm + air.ozone[1] * oz) * dt;
      z += (air.betaR[2] * dr + air.betaMe[2] * dm + air.ozone[2] * oz) * dt;
    }
    return out.setRGB(Math.exp(-x) * lit, Math.exp(-y) * lit, Math.exp(-z) * lit);
  }

  dispose(): void {
    this.trans.dispose(); this.multi.dispose(); this.atlas.dispose();
    this.pTrans.dispose(); this.pMulti.dispose(); this.pView.dispose();
  }
}

let patchId = 0;
/** Adds haze and cloud shadow to any three.js material, keeping whatever onBeforeCompile it already has. */
export function patchHaze(material: THREE.Material, uniforms: Record<string, THREE.IUniform>, extra?: { key: string; uniforms: Record<string, THREE.IUniform>; pars: string; colour: string }): void {
  const m = material as THREE.Material & { onBeforeCompile: THREE.Material['onBeforeCompile'] };
  if (m.userData.hazed) return;
  m.userData.hazed = true;
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey.bind(m);
  const t = m as unknown as Record<string, boolean>;
  const lit = !!(t.isMeshStandardMaterial || t.isMeshPhongMaterial || t.isMeshLambertMaterial || t.isMeshToonMaterial);
  const additive = m.blending === THREE.AdditiveBlending;
  const raw = !!t.isShaderMaterial;
  // two materials with different earlier patches must not share a program: three's default key is the
  // text of onBeforeCompile, which would now be the same wrapper for all of them
  const own = prevKey === undefined ? String(++patchId) : prevKey();
  m.onBeforeCompile = function (this: THREE.Material, shader, renderer) {
    prev.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms, extra?.uniforms);
    let f = shader.fragmentShader;
    const main = f.search(/void\s+main\s*\(/);
    if (main < 0) return;
    f = f.slice(0, main) + HAZE_GLSL + (extra?.pars ?? '') + '\n' + f.slice(main);
    const rel = lit
      ? 'highp vec3 hzRel = (-vViewPosition) * mat3(viewMatrix);'
      : 'highp vec3 hzRel = vec3((gl_FragCoord.xy / hzRes * 2.0 - 1.0) * hzProj, -1.0) / gl_FragCoord.w * mat3(viewMatrix);';
    const finish = /* glsl */ `
  { ${rel}
    ${extra ? extra.colour : ''}
    vec3 hzAdd; vec3 hzT = hzSegment(hzRel, hzAdd);
    gl_FragColor.rgb = gl_FragColor.rgb * hzT${additive ? '' : ` + hzAdd${m.premultipliedAlpha ? ' * gl_FragColor.a' : ''}`}; }
`;
    if (f.includes('#include <opaque_fragment>')) f = f.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n' + finish);
    else { const end = f.lastIndexOf('}'); f = f.slice(0, end) + finish + f.slice(end); }
    if (lit) f = f.replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
  #if NUM_DIR_LIGHTS > 0
  { float hzS = hzCloudShadow(cameraPosition + (-vViewPosition) * mat3(viewMatrix));
    reflectedLight.directDiffuse *= hzS; reflectedLight.directSpecular *= hzS; }
  #endif`);
    shader.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `${own}|haze${lit ? 1 : 0}${additive ? 1 : 0}${raw ? 1 : 0}${extra?.key ?? ''}`;
  m.needsUpdate = true;
}
