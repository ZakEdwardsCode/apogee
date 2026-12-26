import * as THREE from 'three';
import { BloomEffect, DepthOfFieldEffect, EffectComposer, EffectPass, RenderPass, SMAAEffect, SMAAPreset, EdgeDetectionMode } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { FrameCtx, IEngine, Quality } from '@/core/contracts';
import { Environment } from './environment';
import { FinishEffect } from './post';
import { CONSOLE, Pace, STEPS } from './console';
import './calm';
import { guard, isXbox, isXboxApp } from './guard';
import { autoQuality } from './quality';

export { autoQuality };

interface Tier { ratio: number; ao: 0 | 1 | 2; aoSamples: number; smaa: SMAAPreset | null; msaa: number; shafts: boolean; sharpen: boolean; floor: number; /** most pixels rendered, in millions, whatever the window */ mp: number }
const TIERS: Record<Quality, Tier> = {
  low: { ratio: 1.6, ao: 0, aoSamples: 0, smaa: SMAAPreset.LOW, msaa: 0, shafts: false, sharpen: false, floor: 0.5, mp: 0.95 },
  medium: { ratio: 2, ao: 1, aoSamples: 8, smaa: SMAAPreset.MEDIUM, msaa: 0, shafts: false, sharpen: true, floor: 0.5, mp: 1.5 },
  high: { ratio: 1.5, ao: 1, aoSamples: 16, smaa: SMAAPreset.HIGH, msaa: 0, shafts: true, sharpen: true, floor: 0.55, mp: 3.7 },
  ultra: { ratio: 2, ao: 2, aoSamples: 24, smaa: SMAAPreset.ULTRA, msaa: 4, shafts: true, sharpen: true, floor: 0.6, mp: 8.3 },
};
/** a television shows softness, and pixels are cheap next to textures */
if (isXbox() && !isXboxApp()) TIERS.medium.mp = 2.1;
/** 1080p to 1440p at 60: four samples a pixel in place of edge guessing, and never a sharpening filter: it turns texture into grit */
if (CONSOLE) TIERS.high = TIERS.ultra = { ratio: 2, ao: 1, aoSamples: 12, smaa: null, msaa: 4, shafts: true, sharpen: false, floor: 0.75, mp: 3.7 };
const FAR = 300000;

export class Engine implements IEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.08, FAR);
  readonly environment: Environment;
  quality: Quality = 'high';
  /** set to a small number (e.g. 0.03) for the on-board camera; null = chosen from altitude */
  nearOverride: number | null = null;
  /** resolution follows frame time when true */
  dynamicResolution = true;
  reducedMotion = false;

  private composer!: EffectComposer; private ao: N8AOPostPass | null = null; private finish!: FinishEffect; private bloom!: BloomEffect;
  private dofPass: EffectPass | null = null; private dof: DepthOfFieldEffect | null = null; private focus: { distance: number; strength: number } | null = null;
  private mode: 'outdoor' | 'indoor' = 'outdoor'; private indoorEnv: THREE.WebGLRenderTarget | null = null; private envAssigned: THREE.Texture | null = null;
  private ev = 0; private shakeAmt = 0; private w = 1; private h = 1; private scale = 1; private ms = 16; private sinceScale = 0; private evNow: number | null = null;
  private keepPos = new THREE.Vector3(); private keepQuat = new THREE.Quaternion(); private tmp = new THREE.Vector3(); private fwd = new THREE.Vector3(); private euler = new THREE.Euler(); private q = new THREE.Quaternion();
  private lastPos = new THREE.Vector3(); private capturing = false;

  constructor(target: HTMLCanvasElement | HTMLElement, opts: { quality?: Quality } = {}) {
    const isCanvas = target instanceof HTMLCanvasElement;
    this.renderer = new THREE.WebGLRenderer({ canvas: isCanvas ? target : undefined, antialias: false, stencil: false, depth: false, alpha: false, powerPreference: 'high-performance' });
    if (!isCanvas) target.appendChild(this.renderer.domElement);
    const r = this.renderer;
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
    // three shrinks any picture above this limit as it is sent to the chip
    const most = guard.textures(); if (most) r.capabilities.maxTextureSize = Math.min(most, r.capabilities.maxTextureSize);
    this.camera.position.set(0, 1.7, 6);
    this.environment = new Environment(r);
    this.scene.add(this.environment.group);
    this.quality = opts.quality ?? autoQuality(r);
    const el = r.domElement;
    this.w = el.clientWidth || el.width || 1280; this.h = el.clientHeight || el.height || 720;
    this.setQuality(this.quality);
  }

  /** the settings made for the Xbox app are the 'high' ones */
  private get tuned(): boolean { return CONSOLE && this.quality === 'high'; }
  private pace = new Pace();
  /** how dark the contact shade is; grass speckles above 1.3 */
  private shade(m: 'outdoor' | 'indoor'): number { return m === 'indoor' ? (this.tuned ? 2 : 2.6) : this.tuned ? 1 : 1.3; }

  setQuality(q: Quality): void {
    this.pace.reset(); this.quality = q; this.scale = CONSOLE && TIERS[q].msaa ? STEPS[0]! : 1; this.ms = 16; this.sinceScale = 0; this.seen = 0; this.settled = 0; this.hold = 0; this.capped = 0;
    this.environment.setQuality(q);
    this.build(); this.resize(this.w, this.h);
  }

  private build(): void {
    const t = TIERS[this.quality];
    this.composer?.dispose(); this.dof = null; this.dofPass = null;
    const c = this.composer = new EffectComposer(this.renderer, { frameBufferType: THREE.HalfFloatType, multisampling: t.msaa, stencilBuffer: false });
    c.autoRenderToScreen = true;
    c.addPass(new RenderPass(this.scene, this.camera));
    this.ao = null;
    if (t.ao) {
      const ao = this.ao = new N8AOPostPass(this.scene, this.camera, this.w, this.h);
      // the depth buffer is spread over 300 km, so contact shading is only trustworthy, and only visible, close by
      const configure = ao.configureAOPass.bind(ao);
      ao.configureAOPass = (d, o) => {
        configure(d, o);
        const m = ao.effectShaderQuad.material;
        m.fragmentShader = m.fragmentShader.replace('vec3 worldPos = getWorldPos(depth, vUv);', 'vec3 worldPos = getWorldPos(depth, vUv); float rangeK = clamp((-worldPos.z - 60.0) / 140.0, 0.0, 1.0); if (rangeK >= 1.0) { gl_FragColor = vec4(1.0); return; }')
          .replace(/(float occ\s*=\s*)([^;]+);/, '$1mix($2, 1.0, rangeK);');
        m.needsUpdate = true;
      };
      ao.configureAOPass(0 as number, false);
      if (this.tuned) {
        // along a thin blade nothing nearby matches, and nothing divided by nothing is a black dot: leave those pixels unshaded
        const join = ao.configureEffectCompositer.bind(ao);
        ao.configureEffectCompositer = (d, o) => {
          join(d, o);
          const m = ao.effectCompositerQuad.material;
          m.fragmentShader = m.fragmentShader.replace('if (totalWeight == 0.0) {\n            texel = texture2D(tDiffuse, vUv);', 'if (!(totalWeight > 0.02)) {\n            texel = vec4(1.0);').replace('float finalAo = pow(texel.r, intensity);', 'float finalAo = texel.r >= 0.0 ? max(pow(texel.r, intensity), 0.3) : 1.0;');
          m.needsUpdate = true;
        };
        ao.configureEffectCompositer(0 as number, false);
      }
      ao.autoDetectTransparency = false; ao.autosetGamma = false;
      Object.assign(ao.configuration, { gammaCorrection: false, transparencyAware: false, aoSamples: t.aoSamples, denoiseSamples: t.ao === 2 ? 8 : 6, denoiseRadius: 10, aoRadius: 1.6, distanceFalloff: 1, intensity: this.shade(this.mode), halfRes: t.ao === 1 });
      if (this.tuned) Object.assign(ao.configuration, { denoiseSamples: 8, denoiseIterations: 3, denoiseRadius: 12 }); // smooth, not speckled
      ao.configuration.color.set(0.02, 0.025, 0.05);
      c.addPass(ao);
    }
    this.bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 2.6, luminanceSmoothing: 1.6, intensity: 0.55, radius: 0.72, levels: this.quality === 'low' ? 5 : 7 });
    if (this.tuned) {
      // bloom spreads whatever it is given: one broken pixel at a triangle's edge would flash up as a second sun
      const l = this.bloom.luminancePass.fullscreenMaterial as THREE.ShaderMaterial;
      l.fragmentShader = l.fragmentShader.replace('texture2D(inputBuffer,vUv);', 'texture2D(inputBuffer,vUv);texel.rgb=min(max(texel.rgb,vec3(0.0)),vec3(400.0));if(!(dot(texel.rgb,vec3(1.0))>=0.0))texel=vec4(0.0);'); l.needsUpdate = true;
    }
    this.finish = new FinishEffect({ shafts: t.shafts, sharpen: t.sharpen, gentle: this.tuned });
    // two passes: the grade reads its neighbours, so bloom has to be in the picture already. Without sharpening one will do.
    if (this.tuned) c.addPass(new EffectPass(this.camera, this.bloom, this.finish));
    else { c.addPass(new EffectPass(this.camera, this.bloom)); c.addPass(new EffectPass(this.camera, this.finish)); }
    if (t.smaa !== null) c.addPass(new EffectPass(this.camera, new SMAAEffect({ preset: t.smaa, edgeDetectionMode: EdgeDetectionMode.COLOR })));
    if (this.focus) this.setFocus(this.focus);
  }

  setMode(mode: 'outdoor' | 'indoor'): void {
    this.mode = mode; if (this.ao) this.ao.configuration.intensity = this.shade(mode);
    if (mode === 'indoor') {
      this.scene.remove(this.environment.group);
      if (!this.indoorEnv) { const p = new THREE.PMREMGenerator(this.renderer); const room = new RoomEnvironment(); this.indoorEnv = p.fromScene(room, 0.03); room.dispose(); p.dispose(); }
      if (!this.scene.environment || this.scene.environment === this.envAssigned) this.scene.environment = this.envAssigned = this.indoorEnv.texture;
    } else { this.scene.add(this.environment.group); this.environment.cut(); this.scene.environment = this.envAssigned = this.environment.envMap; }
    this.evNow = null;
  }

  setFocus(o: { distance: number; strength: number } | null): void {
    this.focus = o;
    if (!o || this.quality === 'low' || this.tuned) { if (this.dofPass) this.dofPass.enabled = false; return; }
    if (!this.dof) {
      this.dof = new DepthOfFieldEffect(this.camera, { worldFocusDistance: o.distance, worldFocusRange: o.distance, bokehScale: 3, resolutionScale: 0.5 });
      this.dofPass = new EffectPass(this.camera, this.dof);
      this.composer.addPass(this.dofPass, this.ao ? 2 : 1);
    }
    this.dofPass!.enabled = true;
    this.aimFocus();
  }
  /** the blur works in depth-buffer units, so it must be re-aimed whenever near/far move */
  private aimFocus(): void {
    const o = this.focus; if (!o || !this.dof || !this.dofPass?.enabled) return;
    const m = this.dof.cocMaterial;
    m.worldFocusDistance = o.distance; m.worldFocusRange = Math.max(0.5, o.distance * (1.6 - o.strength));
    this.dof.bokehScale = 1 + 4 * o.strength;
  }
  setExposure(ev: number): void { this.ev = ev; }
  shake(a: number): void { this.shakeAmt = Math.min(1, Math.max(this.shakeAmt, a)); }

  resize(w: number, h: number): void {
    this.w = Math.max(1, w); this.h = Math.max(1, h);
    this.applySize();
    this.camera.aspect = this.w / this.h; this.camera.updateProjectionMatrix();
  }
  /** pixels per CSS pixel with nothing held back: small screens get close to their real pixels, big ones are limited by the total */
  private full(): number { const t = TIERS[this.quality]; return Math.min(CONSOLE && t.msaa ? t.ratio : window.devicePixelRatio || 1, t.ratio, Math.sqrt(t.mp * 1e6 / (this.w * this.h))); }
  private applySize(): void {
    const ratio = this.full() * this.scale;
    this.renderer.setPixelRatio(ratio);
    this.composer.setSize(this.w, this.h, false);
    this.renderer.setSize(this.w, this.h, !(this.renderer.domElement.style.width === '100%'));
  }

  /**
   * Hands a new place to the graphics chip a little at a time: pictures first, then its programs a few at once, each built in the background.
   * Everything in a single frame can take long enough for a browser to decide the page has hung and take the picture away.
   */
  async warm(root: THREE.Object3D, ctx: FrameCtx, alive: () => boolean): Promise<void> {
    const r = this.renderer, cam = this.camera, breath = (): Promise<void> => new Promise((ok) => setTimeout(ok, 16));
    if (this.mode === 'outdoor') { const e = this.environment; e.update(ctx); await breath(); const s = r.getDrawingBufferSize(new2); e.prepare(cam, s.x, s.y, 1); if (e.envMap) this.scene.environment = this.envAssigned = e.envMap; await breath(); }
    const jobs = new Map<string, THREE.Object3D>(), pics = new Set<THREE.Texture>();
    for (const top of this.mode === 'outdoor' ? [root, this.environment.group] : [root]) top.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.material || !m.geometry) return;
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        const a = m.geometry.attributes; jobs.set([mat.uuid, (o as THREE.InstancedMesh).isInstancedMesh, !!(o as THREE.InstancedMesh).instanceColor, (o as THREE.SkinnedMesh).isSkinnedMesh, m.receiveShadow, !!a.color, !!a.tangent, !!a.uv1, !!a.normal].join(), o);
        const take = (v: unknown): void => { if (v instanceof THREE.Texture && !v.isRenderTargetTexture && v.image) pics.add(v); }; Object.values(mat).forEach(take); if (mat instanceof THREE.ShaderMaterial) Object.values(mat.uniforms).forEach((u) => take(u.value));
      }
    });
    let n = 0; for (const t of pics) { if (!alive()) return; r.initTexture(t); if (++n % 3 === 0) await breath(); }
    const todo = [...jobs.values()];
    for (let i = 0; i < todo.length && alive(); i += 3) {
      const was = r.getRenderTarget(); r.setRenderTarget(this.composer.inputBuffer); // programs differ with what they draw into
      const wait = todo.slice(i, i + 3).map((o) => { const kids = o.children; o.children = []; try { return r.compileAsync(o, cam, this.scene); } finally { o.children = kids; } }); r.setRenderTarget(was);
      await Promise.race([Promise.all(wait), new Promise((ok) => setTimeout(ok, 20_000))]);
    }
  }

  render(ctx: FrameCtx): void {
    const cam = this.camera, r = this.renderer, env = this.environment;
    r.info.reset();
    if (!this.capturing) this.adapt(ctx.dt);
    this.keepPos.copy(cam.position); this.keepQuat.copy(cam.quaternion);
    if (this.shakeAmt > 0.001) {
      const k = this.shakeAmt * this.shakeAmt * (this.reducedMotion ? 0 : 1), t = ctx.time * 31;
      const n = (s: number): number => Math.sin(t * 1.13 + s) * 0.6 + Math.sin(t * 2.31 + s * 2.7) * 0.4;
      this.euler.set(n(1) * k * 0.022, n(4) * k * 0.022, n(9) * k * 0.03); cam.quaternion.multiply(this.q.setFromEuler(this.euler));
      cam.position.x += n(12) * k * 0.06; cam.position.y += n(17) * k * 0.06;
      this.shakeAmt *= Math.exp(-ctx.dt * 1.9);
    }
    const outdoor = this.mode === 'outdoor';
    const alt = Math.max(0, cam.position.y - env.look.seaLevel);
    cam.near = this.nearOverride ?? (outdoor ? THREE.MathUtils.clamp(0.08 + Math.max(0, alt - 30) * 0.0006, 0.08, 1.2) : 0.05);
    cam.far = outdoor ? FAR : 400;
    cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    this.aimFocus();
    let ev = this.ev;
    const f = this.finish;
    if (outdoor) {
      if (cam.position.distanceToSquared(this.lastPos) > 4e6) env.cut();
      this.lastPos.copy(cam.position);
      env.update(ctx);
      const size = r.getDrawingBufferSize(new2);
      env.prepare(cam, size.x, size.y, this.capturing ? 10 : 1);
      if (env.envMap && this.scene.environment !== env.envMap) this.scene.environment = this.envAssigned = env.envMap;
      ev += env.autoEv;
      // blue sky is dimmest overhead: open the iris when looking up from low down, as an eye would
      if (env.site !== 'moon') ev += 1.5 * THREE.MathUtils.smoothstep(cam.getWorldDirection(this.fwd).y, 0.15, 0.8) * (1 - THREE.MathUtils.smoothstep(cam.position.y, 6000, 18000)) * THREE.MathUtils.smoothstep(env.sunDirection.y, 0, 0.15);
      f.set('uSat', env.look.saturation); f.set('uWarm', env.look.warmth); f.set('uVig', 0.3);
      // where is the sun on the picture?
      const s = env.sunDirection; cam.getWorldDirection(this.fwd);
      const facing = this.fwd.dot(s);
      if (facing > 0.05) {
        this.tmp.copy(s).applyQuaternion(this.q.copy(cam.quaternion).invert());
        const pe = cam.projectionMatrix.elements, x = this.tmp.x / -this.tmp.z * pe[0]! * 0.5 + 0.5, y = this.tmp.y / -this.tmp.z * pe[5]! * 0.5 + 0.5;
        const off = Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5));
        f.sun.set(x, y, 1 - THREE.MathUtils.smoothstep(off, 0.48, 0.75));
      } else f.sun.set(0, 0, 0);
    } else { f.sun.set(0, 0, 0); f.set('uSat', 1.08); f.set('uWarm', 0.01); f.set('uVig', 0.22); }
    this.evNow = this.evNow === null || this.capturing ? ev : this.evNow + (ev - this.evNow) * Math.min(1, ctx.dt * 3);
    f.set('uExposure', 0.92 * Math.pow(2, this.evNow)); f.set('uTimeN', this.tuned ? 0 : Math.floor(ctx.time * 60) % 64);
    // the bloom threshold is a scene brightness, so it has to follow the iris
    this.bloom.luminanceMaterial.threshold = 2.6 / Math.pow(2, this.evNow);
    this.composer.render(ctx.dt);
    cam.position.copy(this.keepPos); cam.quaternion.copy(this.keepQuat); cam.updateMatrixWorld(true);
  }

  private seen = 0; private settled = 0; private prevDt = 0; private hold = 0; private msFull = 16; private capped = 0;
  /**
   * Drop or raise the internal resolution to hold ~60 fps. For the first 8 s after a start or tier change it reacts within
   * about a third of a second and jumps straight to the size the frame time calls for; after that it moves gently.
   */
  private adapt(dt: number): void {
    if (!this.dynamicResolution || dt <= 0 || dt > 1) return;
    if (++this.seen < 4) return; // shader compilation, not frame rate
    if (this.tuned) { const s = this.pace.add(dt); if (s !== this.scale) { this.scale = s; this.applySize(); } return; }
    const eager = this.settled < 8; this.settled += dt; this.sinceScale += dt;
    // the faster of the last two frames: a lone hitch is ignored, a truly slow machine is not
    const now = Math.min(dt, this.prevDt) * 1000; this.prevDt = dt;
    this.ms += (Math.min(now, this.ms * 2 + 4) - this.ms) * (eager ? 0.3 : 0.05);
    if (this.hold > 0) { this.hold -= dt; return; }
    if (this.sinceScale < (eager ? 0.3 : 1.5)) return;
    const full = this.full(), small = this.w * this.h < 5e5, floor = small ? Math.min(1, Math.max(TIERS[this.quality].floor, 1.25 / full)) : TIERS[this.quality].floor;
    // a phone screen shows softness far more than it shows 45 frames instead of 60
    const slow = this.capped || (small ? 23.5 : 19.5);
    let s = this.scale;
    if (s === 1) this.msFull = now;
    if (this.ms > slow && s <= floor && this.sinceScale > 1 && this.ms > this.msFull * 0.93) {
      // fewer pixels did not help, so the processor or a 30 Hz screen (battery saver) is the limit: go back to sharp and stay there
      s = 1; this.capped = Math.max(slow, this.msFull * 1.25); this.hold = 5;
    } else if (this.ms > slow && s > floor) s = Math.max(floor, s * (eager ? THREE.MathUtils.clamp(Math.sqrt(16 / this.ms), 0.6, 0.92) : this.ms > 28 ? 0.8 : 0.9));
    else if (this.ms < slow - 2.3 && s < 1 && this.sinceScale > 6) s = Math.min(1, s * 1.08);
    if (s !== this.scale) { this.scale = s; this.sinceScale = 0; this.ms = Math.min(this.ms, slow - .5); this.applySize(); }
  }

  capture(width: number, height: number): string {
    const r = this.renderer, { w, h, scale } = this, ratio = r.getPixelRatio(), aspect = this.camera.aspect;
    this.capturing = true;
    r.setPixelRatio(1); r.setSize(width, height, false); this.composer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.render({ dt: 0, time: performance.now() / 1000, camera: this.camera, quality: this.quality });
    const url = r.domElement.toDataURL('image/jpeg', 0.9);
    this.capturing = false; this.camera.aspect = aspect; this.scale = scale; this.w = w; this.h = h;
    r.setPixelRatio(ratio); this.applySize(); this.camera.updateProjectionMatrix();
    return url;
  }

  dispose(): void {
    this.composer.dispose(); this.environment.dispose(); this.indoorEnv?.dispose(); this.renderer.dispose();
  }
}
const new2 = new THREE.Vector2();
