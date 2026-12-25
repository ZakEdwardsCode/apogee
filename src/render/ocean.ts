import * as THREE from 'three';
import type { Quality } from '@/core/contracts';
import { CONSOLE } from './console';
import { FS_VERT, FullscreenPass } from './fullscreen';
import { HAZE_GLSL } from './haze.glsl';
import { PLANET_GLSL } from './sky';
import type { NoiseSet } from './noise';

const WAVES = 32;
const WAVE_FRAG = /* glsl */ `
precision highp float; varying vec2 vUv; uniform vec4 uW[${WAVES}]; // kx, kz (whole cycles per tile), amplitude, phase
uniform float uTile;
void main() {
  float h = 0.0; vec2 s = vec2(0.0); float j = 0.0;
  for (int i = 0; i < ${WAVES}; i++) {
    vec4 w = uW[i]; float p = 6.2831853 * dot(w.xy, vUv) + w.w; vec2 k = w.xy * 6.2831853 / uTile;
    // sharpened crests: exp(sin - 1) has the peaked top and flat trough of real water
    float e = exp(sin(p) - 1.0); h += w.z * (e - 0.466) * 2.0; vec2 g = 2.0 * w.z * e * cos(p) * k; s += g; j += w.z * length(k) * e;
  }
  gl_FragColor = vec4(h, s, j);
}`;

interface WaveSet { tile: number; rt: THREE.WebGLRenderTarget; pass: FullscreenPass; omega: Float32Array; phase0: Float32Array }

const VERT = /* glsl */ `
uniform highp sampler2D tWaveA; uniform highp float hzR, oLevel, oScale, oTileA; uniform highp vec2 oCentre; uniform float oAmp;
uniform highp sampler2D tBed; uniform highp vec4 oBox; uniform float oHasBed;
varying highp vec3 vW; varying float vH;
float bedDepth(highp vec2 p) { highp vec2 q = (p - oBox.xy) / oBox.zw; if (oHasBed < 0.5) return 30.0; return oLevel - textureLod(tBed, clamp(q, 0.001, 0.999), 0.0).r; }
void main() {
  highp vec2 xz = oCentre + position.xz * oScale; highp float r = length(position.xz * oScale);
  float near = 1.0 - smoothstep(120.0, 420.0, r);
  float h = near > 0.0 ? textureLod(tWaveA, xz / oTileA, 0.0).r * near * oAmp : 0.0;
  h *= smoothstep(0.0, 2.5, bedDepth(xz));
  highp float d2 = dot(xz, xz);
  vW = vec3(xz.x, oLevel + h - d2 / (2.0 * hzR), xz.y); vH = h;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;

const FRAG = /* glsl */ `
precision highp float;
${HAZE_GLSL}
${PLANET_GLSL}
varying highp vec3 vW; varying float vH;
uniform highp sampler2D tWaveA, tWaveB, tBed, tBedFar; uniform float oFarHalf; uniform highp float oLevel, oTileA, oTileB; uniform highp vec4 oBox; uniform float oHasBed, oTime, oAmp, oWhite, oOuter;
uniform vec3 oSunE, oAmb, oSand, oShallow, oDeep;
float bedAt(highp vec2 p) {
  highp vec2 q = (p - oBox.xy) / oBox.zw;
  float bank = 2.6 + (texture2D(pFlat, p / 2600.0).r - 0.42) * 9.0 + (texture2D(pFlat, p / 610.0).b - 0.6) * 1.6;
  bank = max(bank, 0.7);
  if (oHasBed < 0.5) return bank;
  float inside = 1.0 - smoothstep(0.46, 0.5, max(abs(q.x - 0.5), abs(q.y - 0.5)));
  float d = oLevel - texture2D(tBed, clamp(q, 0.001, 0.999)).r;
  float o = max(bank + 2.0, 2.0);
  if (oFarHalf > 0.0 && inside < 1.0) { highp vec2 w = p / (2.0 * oFarHalf) + 0.5; o = mix(oLevel - texture2D(tBedFar, clamp(w, 0.001, 0.999)).r, o, smoothstep(0.45, 0.5, max(abs(w.x - 0.5), abs(w.y - 0.5)))); }
  return mix(o, d, inside);
}
void main() {
  highp vec3 rel = vW - cameraPosition; highp float dist = length(rel); vec3 V = -rel / dist;
  highp vec2 p = vW.xz;
  float px = dist * hzProj.y * 2.0 / hzRes.y / max(V.y, 0.03); // metres covered by one pixel along the view
  float dep = bedAt(p);
  float shoal = smoothstep(0.0, 2.0, dep);
  // three scales of waves; mip-mapping removes what a pixel cannot resolve and the loss goes into roughness instead
  vec4 a = texture2D(tWaveA, p / oTileA), a3 = texture2D(tWaveA, vec2(p.x * 0.788 - p.y * 0.616, p.x * 0.616 + p.y * 0.788) / (oTileA * 2.37)), b1 = texture2D(tWaveB, p / oTileB), b2 = texture2D(tWaveB, vec2(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8) / (oTileB * 0.31) + oTime * 0.013);
  float gust = 0.55 + 0.9 * texture2D(pFlat, p / 900.0 + oTime * 0.0011).r;
  // from height, a second turned swell and wandering slicks hide the repeat of the first
  float mixA = smoothstep(150.0, 900.0, dist), slick = texture2D(pFlat, p / 5200.0 + 0.3).r * 0.6 + texture2D(pFlat, p / 1700.0 - oTime * 0.0006).r * 0.4;
  a.yz = mix(a.yz, vec2(a3.y * 0.788 + a3.z * 0.616, a3.z * 0.788 - a3.y * 0.616) * 0.9, mixA * smoothstep(0.4, 0.6, slick)) * (1.0 - 0.75 * smoothstep(600.0, 2600.0, dist)); gust *= mix(1.0, 0.35 + 1.5 * smoothstep(0.35, 0.68, slick), smoothstep(200.0, 1500.0, dist));
  vec2 s = a.yz * oAmp * mix(0.35, 1.0, shoal) + (b1.yz * 0.85 + b2.yz * 0.5) * gust * mix(0.5, 1.0, shoal);
  float la = smoothstep(oTileA / 60.0, oTileA / 5.0, px), lb = smoothstep(oTileB / 90.0, oTileB / 7.0, px), lc = smoothstep(oTileB * 0.31 / 90.0, oTileB * 0.31 / 7.0, px);
  float var_ = 0.0011 + 0.004 * la * oAmp * oAmp + 0.0095 * lb * gust * gust + 0.006 * lc * gust * gust;
  vec3 N = normalize(vec3(-s.x, 1.0, -s.y));
  float nv = max(dot(N, V), 0.02);
  float alpha = sqrt(2.0 * var_);
  float shade = hzCloudShadow(vW);
  vec3 E = oSunE * shade;
  // ---- body colour: light down to the sand and back, losing red first
  float muW = max(sqrt(1.0 - (1.0 - V.y * V.y) * 0.565), 0.3);
  vec2 bend = (V.xz * 0.32 - N.xz * 0.9) * min(max(dep, 0.0), 6.0);
  float bed = max(bedAt(p - bend), 0.0); bed = mix(max(dep, 0.0), bed, 0.75);
  // reefs, sand bars and darker channels, seen as colour only: the shoreline itself is left alone
  float open_ = smoothstep(1.6, 5.0, dep);
  if (open_ > 0.0) { float bar = texture2D(pFlat, p / 9300.0 + 0.23).r, chan = texture2D(pFlat, p / 6100.0 + (bar - 0.5) * 0.12).b, lump = texture2D(pFlat, p / 1150.0 + 0.61).r;
    bed = max(bed + open_ * (smoothstep(0.42, 0.72, bar) * 17.0 + smoothstep(0.72, 0.98, chan) * 9.0 + (lump - 0.5) * 7.0 - 1.0), 0.9 * open_);
    bed = mix(bed, 2.6 + lump * 9.0, smoothstep(0.55, 0.70, bar * 0.8 + lump * 0.2) * smoothstep(6.0, 20.0, dep) * (1.0 - smoothstep(26000.0, 42000.0, length(p)))); }
  float path = bed * (1.0 / muW + 1.0 / max(sqrt(1.0 - (1.0 - hzSun.y * hzSun.y) * 0.565), 0.5));
  vec3 K = vec3(0.32, 0.047, 0.038);
  highp vec2 pb = p - V.xz * bed * 0.7;
  float k2 = 1.0 - smoothstep(60.0, 260.0, dist);
  float grass = smoothstep(0.55, 0.72, texture2D(pFlat, pb / 310.0 + 0.17).r + (texture2D(pFlat, pb / 47.0).g - 0.5) * 0.35) * smoothstep(1.2, 3.0, bed);
  vec3 floor_ = oSand * (0.86 + 0.28 * texture2D(pFlat, pb / 37.0).r); floor_ = mix(floor_, vec3(0.05, 0.13, 0.08), grass * 0.62);
  float ca = 0.0;
  if (k2 > 0.0 && hzSun.y > 0.05) { // dancing light on the sand
    vec2 c1 = pb / 5.3 + oTime * vec2(0.021, 0.013), c2 = pb / 4.1 - oTime * vec2(0.015, 0.024);
    float m = min(texture2D(pFlat, c1).g, texture2D(pFlat, c2 + 0.5).g); ca = pow(clamp(1.0 - m, 0.0, 1.0) * 1.55, 5.0) * k2 * smoothstep(0.15, 0.9, bed) * exp(-bed * 0.18);
  }
  float Es = max(hzSun.y, 0.0);
  vec3 light = E * Es + oAmb;
  vec3 through = exp(-K * path);
  vec3 body = floor_ / 3.14159 * (light + E * Es * ca * 1.1) * through * 0.95;
  vec3 scatter = mix(oShallow, oDeep, 1.0 - exp(-bed * 0.075));
  body += scatter * light / 3.14159 * (1.0 - exp(-vec3(0.22, 0.16, 0.15) * path));
  // light shining through the thin tops of waves
  body += vec3(0.02, 0.16, 0.13) * E * pow(max(dot(V, -vec3(hzSun.x, 0.0, hzSun.z)), 0.0), 3.0) * clamp(vH * 1.6, 0.0, 0.6) * 0.5;
  // ---- far out, take the colour of the real sea floor seen from orbit
  float rp = length(p), far = oFarHalf > 0.0 ? smoothstep(12000.0, 44000.0, rp) : smoothstep(5000.0, 17000.0, rp);
  far = max(far, smoothstep(16000.0, 45000.0, hzAlt));
  if (far > 0.0) { vec4 al = planetAlbedo(p, dist); body = mix(body, al.rgb / 3.14159 * light, far); }
  // ---- surface
  float F = 0.02 + 0.98 * pow(1.0 - nv, 5.0 * exp(-2.69 * alpha)) / (1.0 + 22.7 * pow(alpha, 1.5));
  vec3 R = reflect(-V, N); R.y = abs(R.y) + alpha * 0.25; R = normalize(R);
  vec3 sky = hzSkyLight(R);
  vec3 H = normalize(hzSun + V); float nh = max(dot(N, H), 0.0), nl = max(dot(N, hzSun), 0.0), a2 = max(alpha * alpha, 0.0009);
  float q = nh * nh * (a2 - 1.0) + 1.0, D = a2 / (3.14159 * q * q);
  float FH = 0.02 + 0.98 * pow(1.0 - max(dot(H, V), 0.0), 5.0);
  vec3 spec = E * min(D * FH * nl / (4.0 * max(nl * (nv * 0.8 + 0.2), 0.05)), 60.0);
  vec3 col = body * (1.0 - F) + sky * F * mix(0.75, 1.0, shade) + spec;
  // ---- foam: swash lines rolling up the beach, and whitecaps when it blows
  float fn = texture2D(pFlat, p / 6.1 + oTime * vec2(0.01, 0.006)).g, fn2 = texture2D(pFlat, p / 1.9 - oTime * 0.012).g, big = texture2D(pFlat, p / 70.0).r;
  float roll = dep * 2.1 + big * 5.0 + oTime * 0.42;
  float crest = pow(0.5 + 0.5 * sin(roll * 1.6), 7.0) * smoothstep(1.7, 0.25, dep);
  float lap = smoothstep(0.34, 0.0, dep - 0.06 - 0.10 * sin(oTime * 0.7 + big * 14.0));
  float foam = clamp(crest * 0.95 + lap, 0.0, 1.0);
  foam = smoothstep(0.98 - foam, 1.32 - foam, 0.55 * fn + 0.45 * fn2 + 0.18);
  float caps = smoothstep(0.62, 0.95, (a.w * 5.5 * oAmp + b1.w * 0.6) * oWhite * gust) * smoothstep(0.35, 0.7, fn) * smoothstep(3.0, 7.0, dep);
  foam = max(foam, caps * 0.8) * (1.0 - smoothstep(250.0, 1500.0, dist) * 0.6);
  col = mix(col, vec3(0.86, 0.9, 0.9) / 3.14159 * (E * (Es * 0.85 + 0.1) + oAmb), foam * 0.92);
  col = applyHaze(col, vW, cameraPosition);
  float al = smoothstep(-0.02, 0.22, dep) ; al = max(al, foam * smoothstep(-0.05, 0.02, dep)); al = mix(al, 1.0, oFarHalf > 0.0 ? smoothstep(oFarHalf * 0.9, oFarHalf, rp) : far);
  al *= 1.0 - smoothstep(oOuter * 0.72, oOuter * 0.97, length(rel.xz));
  if (al < 0.004) discard; // never claim depth over dry land
  gl_FragColor = vec4(min(col, vec3(200.0)), al);
}`;

export type HeightSource = THREE.Texture | ((x: number, z: number) => number);
export interface Bounds { minX: number; minZ: number; maxX: number; maxZ: number }

export class Ocean {
  readonly mesh: THREE.Mesh; readonly material: THREE.ShaderMaterial;
  private sets: WaveSet[]; private bed: THREE.DataTexture | null = null; private bedFar: THREE.DataTexture | null = null; private outer = 130000;

  constructor(haze: Record<string, THREE.IUniform>, planet: Record<string, THREE.IUniform>, noise: NoiseSet) {
    this.sets = [this.waves(170, 3, 24, 7, 1.7), this.waves(14, 2, 34, 19, 1.25)];
    const none = new THREE.DataTexture(new Float32Array([-30, 0, 0, 1]), 1, 1, THREE.RGBAFormat, THREE.FloatType); none.needsUpdate = true;
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: true, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -4,
      uniforms: {
        ...haze, ...planet, pFlat: { value: noise.flat }, tWaveA: { value: this.sets[0]!.rt.texture }, tWaveB: { value: this.sets[1]!.rt.texture }, tBed: { value: none }, tBedFar: { value: none }, oFarHalf: { value: 0 },
        oLevel: { value: 0 }, oScale: { value: 1 }, oCentre: { value: new THREE.Vector2() }, oTileA: { value: 170 }, oTileB: { value: 14 }, oAmp: { value: 0.6 },
        oBox: { value: new THREE.Vector4(-1, -1, 2, 2) }, oHasBed: { value: 0 }, oTime: { value: 0 }, oWhite: { value: 0.5 }, oOuter: { value: this.outer },
        oSunE: { value: new THREE.Color() }, oAmb: { value: new THREE.Color() }, oSand: { value: new THREE.Color(0.86, 0.76, 0.58) },
        oShallow: { value: new THREE.Color(0.008, 0.22, 0.27) }, oDeep: { value: new THREE.Color(0.003, 0.055, 0.16) },
      },
    });
    this.mesh = new THREE.Mesh(this.sheet(), this.material);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = -2000; this.mesh.raycast = () => {};
    this.mesh.onBeforeRender = (_r, _s, cam) => {
      const u = this.material.uniforms, c = cam.position;
      u.oCentre!.value.set(Math.round(c.x * 2) / 2, Math.round(c.z * 2) / 2);
      u.oScale!.value = 1;
    };
  }

  private waves(tile: number, kMin: number, kMax: number, seed: number, fall: number): WaveSet {
    let s = seed; const rnd = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 5; i++) rnd();
    const w: THREE.Vector4[] = [], omega = new Float32Array(WAVES), phase0 = new Float32Array(WAVES);
    let slope2 = 0;
    for (let i = 0; i < WAVES; i++) {
      const k = kMin * Math.pow(kMax / kMin, (i + rnd() * 0.8) / WAVES);
      const th = 0.6 + (rnd() + rnd() + rnd() - 1.5) * 1.25;
      let kx = Math.round(Math.cos(th) * k), kz = Math.round(Math.sin(th) * k);
      if (!kx && !kz) kx = 1;
      const len = Math.hypot(kx, kz), amp = Math.pow(len, -fall);
      w.push(new THREE.Vector4(kx, kz, amp, 0)); phase0[i] = rnd() * Math.PI * 2;
      omega[i] = Math.sqrt(9.81 * len * 2 * Math.PI / tile);
      slope2 += (amp * len * 2 * Math.PI / tile) ** 2 * 0.5;
    }
    const target = tile > 50 ? 0.075 : 0.105, g = target / Math.sqrt(slope2);
    w.forEach(v => { v.z *= g; });
    const rt = new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    rt.texture.wrapS = rt.texture.wrapT = THREE.RepeatWrapping; rt.texture.anisotropy = 8;
    return { tile, rt, omega, phase0, pass: new FullscreenPass(new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: WAVE_FRAG, uniforms: { uW: { value: w }, uTile: { value: tile } } })) };
  }
  private sheet(): THREE.BufferGeometry { return CONSOLE ? this.grid(160, 0.042) : this.grid(); }
  private grid(seg = 192, grow = 0.034): THREE.BufferGeometry {
    const radii = [0]; let r = 0.6;
    while (r < this.outer) { radii.push(r); r += Math.max(0.6, r * grow); }
    radii.push(this.outer);
    const pos: number[] = [], idx: number[] = [];
    radii.forEach((q, i) => { for (let j = 0; j < seg; j++) { const a = (j + (i & 1) * 0.5) / seg * Math.PI * 2; pos.push(Math.cos(a) * q, 0, Math.sin(a) * q); } });
    for (let i = 0; i < radii.length - 1; i++) for (let j = 0; j < seg; j++) {
      const a = i * seg + j, b = i * seg + (j + 1) % seg, c = a + seg, d = b + seg;
      if (i & 1) idx.push(a, d, c, a, b, d); else idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    return g;
  }

  /** Sea-bed heights (world y, metres). Give a function to be sampled, or a texture whose red channel is height. */
  setHeightmap(src: HeightSource, b: Bounds, resolution = 512): void {
    const u = this.material.uniforms;
    if (typeof src === 'function') {
      const make = (n: number, q: Bounds): THREE.DataTexture => {
        const data = new Uint16Array(n * n * 4), h = THREE.DataUtils.toHalfFloat;
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
          const y = src(q.minX + (i + 0.5) / n * (q.maxX - q.minX), q.minZ + (j + 0.5) / n * (q.maxZ - q.minZ));
          const o = (j * n + i) * 4; data[o] = h(THREE.MathUtils.clamp(Number.isFinite(y) ? y : -100, -6000, 6000)); data[o + 3] = 15360;
        }
        const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
        t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
      };
      this.bed?.dispose(); this.bedFar?.dispose();
      const wide = 45000;
      u.tBed!.value = this.bed = make(resolution, b);
      // the same function sampled coarsely far out, so distant islands stay dry when seen from high up
      u.tBedFar!.value = this.bedFar = make(384, { minX: -wide, minZ: -wide, maxX: wide, maxZ: wide }); u.oFarHalf!.value = wide;
    } else { u.tBed!.value = src; u.oFarHalf!.value = 0; }
    u.oBox!.value.set(b.minX, b.minZ, b.maxX - b.minX, b.maxZ - b.minZ); u.oHasBed!.value = 1;
  }
  clearHeightmap(): void { this.material.uniforms.oHasBed!.value = 0; this.material.uniforms.oFarHalf!.value = 0; this.bed?.dispose(); this.bedFar?.dispose(); this.bed = this.bedFar = null; }
  setWind(speed: number): void { const u = this.material.uniforms; u.oAmp!.value = THREE.MathUtils.clamp(0.3 + speed * 0.075, 0.3, 1.3); u.oWhite!.value = THREE.MathUtils.smoothstep(speed, 4, 13); }
  private lite = false; private turn = 0;
  /** phones get a third of the triangles, and refresh the two wave tiles on alternate frames */
  setQuality(q: Quality): void {
    const lite = q === 'low'; if (lite === this.lite) return; this.lite = lite;
    this.mesh.geometry.dispose(); this.mesh.geometry = lite ? this.grid(112, 0.058) : this.sheet();
  }

  update(r: THREE.WebGLRenderer, time: number): void {
    this.material.uniforms.oTime!.value = time % 3600;
    this.turn++;
    for (let n = 0; n < this.sets.length; n++) {
      if (this.lite && this.turn > 4 && (this.turn & 1) !== n) continue;
      const s = this.sets[n]!, w = s.pass.material.uniforms.uW!.value as THREE.Vector4[];
      for (let i = 0; i < WAVES; i++) w[i]!.w = (s.phase0[i]! - s.omega[i]! * time) % (Math.PI * 2);
      s.pass.render(r, s.rt);
    }
  }
  dispose(): void { this.mesh.geometry.dispose(); this.material.dispose(); this.sets.forEach(s => { s.rt.dispose(); s.pass.dispose(); }); this.bed?.dispose(); this.bedFar?.dispose(); }
}
