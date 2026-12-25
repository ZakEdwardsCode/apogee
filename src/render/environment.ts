import * as THREE from 'three';
import type { FrameCtx, IEnvironment, Quality } from '@/core/contracts';
import type { SiteId, Weather } from '@/core/types';
import { Atmosphere, patchHaze } from './atmosphere';
import { Clouds } from './clouds';
import { CONSOLE, CONSOLE_SHADOW } from './console';
import { HAZE_GLSL } from './haze.glsl';
import { loadNoise } from './noise';
import { Ocean, type Bounds, type HeightSource } from './ocean';
import { SunShadow, patchShadowChunk } from './shadows';
import { ENV_FRAG, PLANET_GLSL, Sky } from './sky';
import { LOOKS, MAP_NEAR, SUN_E, SUN_TINT, mapFar, type SiteLook } from './sites';

const base = import.meta.env.BASE_URL.replace(/\/$/, '') + '/assets/render/';
const v3 = (): THREE.Vector3 => new THREE.Vector3();

export class Environment implements IEnvironment {
  readonly sunDirection = new THREE.Vector3(0, 1, 0);
  readonly sunLight = new THREE.DirectionalLight(0xffffff, 1);
  readonly haze: IEnvironment['haze'];
  /** everything drawable: added to the scene by the engine while outdoors */
  readonly group = new THREE.Group();
  /** exposure offset (EV) that suits the current site, sun height and altitude */
  autoEv = 0;
  site: SiteId = 'coast';
  look: SiteLook = LOOKS.coast;
  /** the photographed sky used for reflections and fill light */
  envMap: THREE.Texture | null = null;

  private atmo = new Atmosphere(); private noise: ReturnType<typeof loadNoise>; private clouds: Clouds; private sky: Sky; private sea: Ocean;
  private shadow: SunShadow; private quality: Quality = 'high';
  private moonDir = new THREE.Vector3(-0.35, 0.62, -0.5).normalize();
  private lightDir = v3(); private night = v3(); private up = v3(); private col = new THREE.Color(); private amb = new THREE.Color();
  private hour = 12; private weather: Weather = { windSpeed: 4, windFrom: 0, gust: 0.3, temperature: 0 }; private frame = 0; private lastTime = -1;
  private pmrem: THREE.PMREMGenerator; private envRT: THREE.WebGLRenderTarget | null = null; private envKey = new THREE.Vector4(9, 9, 9, 9); private envScene = new THREE.Scene(); private envMat: THREE.ShaderMaterial;
  private loader = new THREE.TextureLoader(); private maps: THREE.Texture[] = []; private earth: THREE.Texture | null = null; private token = 0;
  private placed = false; private shX = 1e9; private shY = 1e9; private windTime = 0; altitude = 2;

  constructor(private renderer: THREE.WebGLRenderer) {
    patchShadowChunk();
    this.noise = loadNoise(base + 'noise.bin');
    this.haze = { uniforms: this.atmo.uniforms, glsl: HAZE_GLSL };
    this.clouds = new Clouds(this.atmo.uniforms, this.noise);
    this.sky = new Sky(this.atmo, this.noise, this.clouds.uniforms);
    this.sea = new Ocean(this.atmo.uniforms, this.sky.planetUniforms, this.noise);
    this.sunLight.castShadow = true;
    this.shadow = new SunShadow(this.sunLight);
    this.group.add(this.sky.mesh, this.sea.mesh, this.clouds.group, this.sunLight, this.sunLight.target);
    this.group.name = 'environment';
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, toneMapped: false, fragmentShader: ENV_FRAG,
      vertexShader: 'varying highp vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      uniforms: { ...this.atmo.uniforms, tFlat: { value: this.noise.flat }, eGround: { value: v3() }, eSun: { value: new THREE.Color() }, eAmb: { value: new THREE.Color() }, eCloud: { value: new THREE.Color() }, eCover: { value: 0 }, eSunR: { value: 0 } },
    });
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), this.envMat));
    this.applyLook('coast');
  }

  get cloudBase(): number | null { return this.look.clouds ? this.look.clouds.base : null; }

  setQuality(q: Quality): void {
    this.quality = q; this.clouds.setQuality(q); this.sea.setQuality(q);
    if (CONSOLE && q === 'high') this.shadow.configure(CONSOLE_SHADOW.size, CONSOLE_SHADOW.count);
    else this.shadow.configure({ low: 1024, medium: 1024, high: 2048, ultra: 3072 }[q], q === 'low' || q === 'medium' ? 2 : 3, q === 'low' || q === 'medium');
  }

  async setSite(site: SiteId, hour: number, weather: Weather): Promise<void> {
    const token = ++this.token;
    this.weather = { ...weather };
    this.applyLook(site); this.setHour(hour);
    const load = (name: string): Promise<THREE.Texture | null> => this.loader.loadAsync(base + name).then(t => {
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
    }).catch(() => { console.warn('[render] missing ' + name); return null; });
    const [near, far, earth] = await Promise.all([load(`${site}_near.webp`), load(`${site}_far.webp`), site === 'moon' && !this.earth ? load('earth_globe.webp') : this.earth, this.noise.load().catch(() => { console.warn('[render] missing noise'); })]);
    if (token !== this.token) { near?.dispose(); far?.dispose(); return; }
    this.maps.forEach(t => t.dispose()); this.maps = [];
    const p = this.sky.planetUniforms;
    if (near) { p.pNear!.value = near; this.maps.push(near); }
    if (far) { p.pFar!.value = far; this.maps.push(far); }
    if (earth) { earth.wrapS = THREE.RepeatWrapping; this.earth = earth; this.sky.material.uniforms.tEarth!.value = earth; }
    p.pInfo!.value.w = 1;
  }

  private applyLook(site: SiteId): void {
    // the same place at another hour or in other weather keeps its sea level and sea bed
    const same = this.placed && site === this.site, level = this.look.seaLevel;
    this.placed = true; this.site = site; const L = this.look = same ? { ...LOOKS[site], seaLevel: level } : LOOKS[site];
    this.snow.value = site === 'alpine' ? 1 : 0;
    this.atmo.setLook(this.renderer, L);
    this.clouds.setLook(L.clouds, this.weather.gust);
    this.sky.material.uniforms.sCloudy!.value = L.clouds ? 1 : 0;
    this.sea.mesh.visible = L.ocean; this.sea.setWind(this.weather.windSpeed); if (!same) this.sea.clearHeightmap(); this.sea.material.uniforms.oLevel!.value = L.seaLevel;
    const p = this.sky.planetUniforms;
    p.pGain!.value.set(...L.map.gain); p.pDeep!.value.set(...L.map.deep); p.pMean!.value.set(...L.ground); p.pInfo!.value.set(MAP_NEAR, mapFar(site), L.map.saturation, 0);
    this.sky.material.uniforms.sBodyR!.value = site === 'moon' ? 0.062 : 0;
    this.envKey.set(9, 9, 9, 9);
  }

  setHour(hour: number): void {
    this.hour = ((hour % 24) + 24) % 24;
    const th = (this.hour - 6) / 12 * Math.PI, tilt = this.look.sunTilt;
    // rises in the east (+X), passes south of overhead (+Z), sets in the west
    this.sunDirection.set(Math.cos(th), Math.sin(th) * Math.cos(tilt), Math.sin(th) * Math.sin(tilt)).normalize();
    if (this.look.air === null && this.sunDirection.y < 0.05) this.sunDirection.setY(0.05).normalize(); // the lunar day lasts a month: never strand the player in the dark
  }

  setShadowFocus(p: THREE.Vector3, radius: number): void { this.shadow.setFocus(p, radius); }
  applyHaze(material: THREE.Material): void { patchHaze(material, this.atmo.uniforms); }

  /**
   * Like applyHaze, and between `start` and `end` metres from the site origin the surface also melts into the satellite
   * ground map, so a terrain mesh has no visible edge from altitude. For lit opaque terrain materials. Uses 3 more samplers.
   */
  applyTerrainBlend(material: THREE.Material, start = 9000, end = 24000): void {
    const u = this.sky.material.uniforms;
    patchHaze(material, this.atmo.uniforms, {
      key: `planet${start}_${end}`,
      uniforms: { ...this.sky.planetUniforms, pSnow: this.snow, sSunE: { value: this.groundSun }, sAmb: u.sAmb! },
      pars: PLANET_GLSL + 'uniform vec3 sSunE, sAmb; uniform float pSnow;',
      colour: /* glsl */ `
    highp vec3 pW = cameraPosition + hzRel;
    if (pSnow > 0.0) { // wind-bared rock and blue hollows, so distant snowfields never read as cloud
      vec3 sc = gl_FragColor.rgb; float hiC = max(sc.r, max(sc.g, sc.b)), loC = min(sc.r, min(sc.g, sc.b));
      float sn = smoothstep(0.62, 0.8, loC / max(hiC, 1e-3)) * smoothstep(0.12, 0.45, hiC) * smoothstep(5000.0, 13000.0, length(hzRel)) * pSnow;
      if (sn > 0.0) { vec2 sw = texture2D(pFlat, pW.xz / 17000.0).ra - 0.5; float rg = texture2D(pFlat, pW.xz / 14500.0 + sw * 0.12).b, fb = texture2D(pFlat, pW.xz / 5300.0 + 0.2).r;
        gl_FragColor.rgb = mix(sc, sc * mix(vec3(0.30, 0.31, 0.35), vec3(0.62, 0.76, 1.0), smoothstep(0.35, 0.6, fb) * 0.5), sn * 0.92 * smoothstep(0.68, 0.95, rg * 0.75 + fb * 0.5)) * mix(vec3(1.0), vec3(0.84, 0.95, 1.12), sn * 0.6); }
    }
    float pK = smoothstep(${start.toFixed(1)}, ${end.toFixed(1)}, length(pW.xz)) * smoothstep(1200.0, 7000.0, hzAlt);
    if (pK > 0.0) { vec4 pA = planetAlbedo(pW.xz, length(hzRel));
      gl_FragColor.rgb = mix(gl_FragColor.rgb, pA.rgb / 3.14159 * (sSunE * max(hzSun.y, 0.0) * hzCloudShadow(pW) + sAmb), pK); }`,
    });
  }
  private snow: THREE.IUniform = { value: 0 };
  private groundSun = new THREE.Color();

  /** Sea-bed shape for shoreline foam, depth colour and wave damping. `src` returns world y. */
  setHeightmap(src: HeightSource, bounds: Bounds, resolution = 512): void { this.sea.setHeightmap(src, bounds, resolution); }
  /** World y of still water (default 0). */
  setSeaLevel(y: number): void { this.sea.material.uniforms.oLevel!.value = y; this.atmo.uniforms.hzY0!.value = y; this.look = { ...this.look, seaLevel: y }; }
  setSeabedColour(c: THREE.ColorRepresentation): void { this.sea.material.uniforms.oSand!.value.set(c); }

  /** Called by Engine.render with the final camera. Calling it yourself as well is harmless. */
  update(ctx: FrameCtx): void {
    if (ctx.time === this.lastTime && ctx.dt > 0) return;
    this.lastTime = ctx.time; this.windTime += ctx.dt;
    const a = (this.weather.windFrom + Math.PI), sp = this.weather.windSpeed * 1.6 + 1.5, t = this.windTime;
    this.clouds.uniforms.cWind!.value.set(-Math.sin(a) * sp * t, Math.cos(a) * sp * t, t * 0.004);
    if (this.look.ocean && ctx.camera.position.y < 40000) this.sea.update(this.renderer, t);
  }

  /** Per-view work: sky tables, light colours, clouds. width/height are the real pixels being rendered. */
  prepare(cam: THREE.PerspectiveCamera, width: number, height: number, cloudPasses = 1): void {
    const r = this.renderer, L = this.look, u = this.atmo.uniforms, R = L.radius, y0 = u.hzY0!.value as number;
    const px = cam.position.x, py = cam.position.y - y0, pz = cam.position.z;
    const rr = Math.sqrt(px * px + (py + R) ** 2 + pz * pz), alt = this.altitude = Math.max(rr - R, 0.5);
    this.clouds.uniforms.uCamWorld!.value.copy(cam.matrixWorld); // the sky needs it even where there are no clouds
    this.up.set(px / rr, (py + R) / rr, pz / rr);
    u.hzAlt!.value = alt; u.hzUp!.value.copy(this.up); u.hzSun!.value.copy(this.sunDirection);
    u.hzRes!.value.set(width, height);
    u.hzProj!.value.set(cam.projectionMatrixInverse.elements[0], cam.projectionMatrixInverse.elements[5]);
    const mu = this.sunDirection.dot(this.up), S = THREE.MathUtils.smoothstep;
    const dark = 1 - S(mu, -0.16, 0.02);
    this.night.set(...L.night).multiplyScalar(dark);
    this.atmo.updateView(r, alt, mu, this.night);

    // sunlight at the camera; after dusk the same light becomes the moon
    const sun = this.atmo.sunThrough(alt, mu, this.col);
    const sunPower = SUN_E;
    const E = this.sky.material.uniforms.sSunE!.value as THREE.Color; E.setRGB(...SUN_TINT).multiplyScalar(sunPower);
    this.sky.material.uniforms.sSunTint!.value.set(...SUN_TINT);
    const lum = sun.r + sun.g + sun.b;
    const day = S(mu, -0.09, 0.32);
    this.amb.setRGB(...L.ambient).multiplyScalar(L.air ? 0.06 + 0.94 * day : 1);
    if (L.air) { const w = 1 - S(mu, 0, 0.35); this.amb.r *= 1 + w * 0.35; this.amb.b *= 1 - w * 0.2; }
    this.amb.r += this.night.x * 3; this.amb.g += this.night.y * 3; this.amb.b += this.night.z * 3;
    (this.sky.material.uniforms.sAmb!.value as THREE.Color).copy(this.amb); this.sky.material.uniforms.sNight!.value.copy(this.night);
    const pow = 1 - 0.0 * dark;
    if (lum > 0.004 || !dark) {
      this.lightDir.copy(this.sunDirection);
      this.sunLight.color.setRGB(sun.r * SUN_TINT[0], sun.g * SUN_TINT[1], sun.b * SUN_TINT[2]); this.sunLight.intensity = sunPower * pow;
    } else {
      this.lightDir.copy(this.moonDir);
      this.sunLight.color.setRGB(0.55, 0.72, 1); this.sunLight.intensity = 0.28 * S(-mu, 0.09, 0.2);
    }
    this.shadow.aim(this.lightDir);
    this.sunLight.position.copy(this.shadow.focus).addScaledVector(this.lightDir, 1000); this.sunLight.target.position.copy(this.shadow.focus);

    const g = this.atmo.sunThrough(0, this.sunDirection.y, this.col);
    this.groundSun.setRGB(g.r * E.r, g.g * E.g, g.b * E.b);
    this.sky.material.uniforms.sCam!.value.copy(cam.position);
    this.sky.material.uniforms.sPix!.value = 2 * u.hzProj!.value.y / height;

    const so = this.sea.material.uniforms; so.oSunE!.value.copy(this.groundSun); so.oAmb!.value.copy(this.amb);

    const cl = L.clouds, cu = this.clouds.uniforms, sh = u.hzShadow!.value as THREE.Vector4, s2 = u.hzShadow2!.value as THREE.Vector4;
    if (cl) {
      const at = this.atmo.sunThrough((cl.base + cl.top) / 2 + 200, this.sunDirection.y, this.col);
      cu.cSunCol!.value.setRGB(at.r * E.r * 0.97, at.g * E.g * 1.02, at.b * E.b * 1.04); // ice-white, not cream
      const hi = this.atmo.sunThrough(cl.cirrusAlt, this.sunDirection.y, this.col); cu.cHighSun!.value.setRGB(hi.r * E.r, hi.g * E.g, hi.b * E.b);
      cu.cAmbTop!.value.copy(this.amb).multiplyScalar(0.34);
      cu.cAmbLow!.value.copy(this.amb).multiplyScalar(0.17).add(this.col.setRGB(L.ground[0], L.ground[1], L.ground[2]).multiply(this.groundSun).multiplyScalar(0.1 * Math.max(this.sunDirection.y, 0)));
      (cu.cAmbLow!.value as THREE.Color).multiply(this.col.setRGB(0.9, 1.02, 1.0));
      const box = cu.sBox!.value as THREE.Vector4; const q = box.z / 128;
      box.x = Math.round(cam.position.x / q) * q; box.y = Math.round(cam.position.z / q) * q;
      sh.set(box.x, box.y, box.z, this.sunDirection.y > 0.02 ? (cl.sheet ? 0 : 0.85) * S(this.sunDirection.y, 0.02, 0.2) * (1 - S(alt, 9000, 40000)) : 0);
      const inside = S(alt, cl.base - 40, cl.base + 200) * (1 - S(alt, cl.top - 500, cl.top)) * (cl.sheet ? S(Math.hypot(px, pz), 5000, 9000) : 1);
      s2.set(cl.base, cl.top, 0.82, cl.sheet ? inside * 0.0005 : 0); // between cumulus the air is clear
      u.hzFogCol!.value.set(cu.cSunCol!.value.r * 0.14 + this.amb.r * 0.2, cu.cSunCol!.value.g * 0.14 + this.amb.g * 0.2, cu.cSunCol!.value.b * 0.14 + this.amb.b * 0.2);
      cu.sSun!.value.copy(this.sunDirection);
      if (sh.w > 0 && (cloudPasses > 1 || this.frame % 4 === 0 || box.x !== this.shX || box.y !== this.shY)) { this.shX = box.x; this.shY = box.y; this.atmo.drawShadow(r, this.clouds.shadow); }
      this.clouds.render(r, cam, width, height, cloudPasses);
    } else { sh.w = 0; s2.set(1e6, 2e6, 1, 0); }

    // reflections are re-photographed only when the light has really changed
    const k = this.envKey, ha = Math.log2(alt + 300);
    if (Math.abs(k.x - this.sunDirection.x) + Math.abs(k.y - this.sunDirection.y) > 0.03 || Math.abs(k.z - ha) > 0.7 || !this.envMap) {
      if (this.frame - k.w > 4 || !this.envMap || cloudPasses > 1) { k.set(this.sunDirection.x, this.sunDirection.y, ha, this.frame); this.shoot(alt); }
    }
    // The Moon has no sky to compress the range; Mars is dim; dusk opens the iris a little but stays dusk.
    this.autoEv = L.ev + (L.air ? L.duskEv * (1 - S(mu, -0.12, 0.3)) + (L.nightEv) * dark : 0) - (L.air ? 0.3 * S(alt, 8000, 60000) : 0) - (cl?.sheet ? 0.4 * S(alt, 1500, 8000) * (1 - S(alt, 40000, 90000)) : 0); // snow and cloud together would clip
    this.frame++;
  }

  private shoot(alt: number): void {
    const m = this.envMat.uniforms, L = this.look, r = this.renderer;
    const above = L.clouds ? THREE.MathUtils.smoothstep(alt, L.clouds.base, L.clouds.top) : 0;
    const cover = L.clouds?.cover ?? 0;
    m.eGround!.value.set(...L.ground).lerp(new THREE.Vector3(0.75, 0.75, 0.75), above * cover * 0.8);
    m.eSun!.value.copy(this.groundSun); m.eAmb!.value.copy(this.amb); m.eCover!.value = L.clouds && !L.clouds.sheet ? cover * (1 - above) : 0;
    const c = this.clouds.uniforms.cSunCol!.value as THREE.Color; m.eCloud!.value.setRGB(c.r * 0.22 + this.amb.r * 0.12, c.g * 0.22 + this.amb.g * 0.12, c.b * 0.22 + this.amb.b * 0.12);
    const auto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    const rt = this.pmrem.fromScene(this.envScene, 0, 0.1, 100);
    r.shadowMap.autoUpdate = auto;
    this.envRT?.dispose(); this.envRT = rt; this.envMap = rt.texture;
  }
  /** forget cloud history after a camera cut */
  cut(): void { this.clouds.reset(); }

  dispose(): void {
    this.clouds.dispose(); this.sea.dispose(); this.sky.dispose(); this.atmo.dispose(); this.noise.dispose(); this.pmrem.dispose(); this.envRT?.dispose(); this.envMat.dispose();
    this.maps.forEach(t => t.dispose()); this.earth?.dispose(); this.sunLight.dispose();
  }
}
