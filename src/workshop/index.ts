/**
 * The rocket workshop. The room is built and path traced offline (dev/workshop-bake) and shipped as geometry plus baked light;
 * at run time only the cradle, the rocket and one spotlight are live.
 *
 *   const w = await Workshop.create((k) => ...);       // or: new Workshop(); await w.ready
 *   engine.scene.add(w.group); w.mount.add(model.group);
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import type { FrameCtx, IWorkshop, Quality } from '../core/contracts';
import { useGame } from '../core/store';
import { Cradle } from './cradle';
import { CONSOLE } from '@/render/console';
import { bake, cloth, nearFade, plate, type FloorUniforms, type Section } from './materials';
import { FloorMirror } from './mirror';
import { findRest, plainRest, type Rest } from './rest';

const BASE = `${import.meta.env.BASE_URL}assets/workshop/`;
/** the way sunlight travels; matches the bake */
const SUN = new THREE.Vector3(.75, -1.05, .45).normalize();
const PLATE_RANGE = 3;
/** lying down, the painted name is turned towards the camera */
const ROLL = 1.3;
const TILE: Record<string, { map: string; nor: string; rough: string; r: number; n: number }> = {
  floor: { map: 'floor', nor: 'painted_concrete_02_nor', rough: 'painted_concrete_02_rough', r: .5, n: .3 },
  boards_white: { map: 'boards_white', nor: 'white_planks_clean_nor', rough: 'white_planks_clean_rough', r: 1, n: .8 },
  boards_teal: { map: 'boards_teal', nor: 'white_planks_clean_nor', rough: 'white_planks_clean_rough', r: .9, n: .8 },
  pine: { map: 'pine', nor: 'hinoki_planks_nor', rough: 'hinoki_planks_rough', r: 1, n: .8 },
  ply: { map: 'ply', nor: 'plywood_nor', rough: 'plywood_rough', r: 1, n: .7 },
};

export interface CameraRig { target: THREE.Vector3; min: number; max: number; azimuth: number; polar: number; distance: number; minPolar: number; maxPolar: number }

export class Workshop implements IWorkshop {
  readonly group = new THREE.Group();
  readonly mount = new THREE.Object3D();
  /** resolves when everything is loaded and in the scene */
  readonly ready: Promise<void>;
  /** picture of this room for reflections: update() puts it on the scene the group belongs to */
  environment: THREE.Texture | null = null;
  /** height of the floor under the rocket is always 0; this is the pose now being shown */
  pose: 'horizontal' | 'vertical' = 'horizontal';
  /** spins the turntable; radians a second */
  turnSpeed = .14;

  private readonly time = { value: 0 }; private readonly sections = new Map<string, Section>(); private readonly boxes = new Map<string, THREE.Box3>();
  private cradle: Cradle | null = null; private mirror: FloorMirror | null = null; private readonly key: THREE.SpotLight; private readonly rim: THREE.DirectionalLight; private readonly extras: THREE.Object3D[] = [];
  private readonly floorU: FloorUniforms = { uMarks: { value: null }, uMirror: { value: null }, uMirrorMatrix: { value: new THREE.Matrix4() }, uMirrorOn: { value: 0 }, uBlob: { value: new THREE.Vector4(0, 0, .5, .3) }, uBlobK: { value: 0 } };
  private L = 1.64; private R = .16; private k = 0; private dirty = true; private lastFit = -1; private clock = 0; private calm = false; private spin = 1.02; private fov = 40; private aspect = 16 / 9; private quality: Quality | null = null; private disposed = false; private seen = false;
  private readonly textures: THREE.Texture[] = []; private readonly rigOut: CameraRig = { target: new THREE.Vector3(), min: 1, max: 5, azimuth: -.3, polar: 1.4, distance: 3, minPolar: .35, maxPolar: 1.54 };
  private readonly qa = new THREE.Quaternion(); private readonly qb = new THREE.Quaternion(); private readonly qs = new THREE.Quaternion(); private readonly pa = new THREE.Vector3(); private readonly pb = new THREE.Vector3(); private readonly up = new THREE.Vector3(0, 1, 0); private readonly t0 = new THREE.Vector3(); private readonly ray = new THREE.Vector3();

  static async create(onProgress?: (k: number) => void): Promise<Workshop> { const w = new Workshop(onProgress); await w.ready; return w; }

  constructor(onProgress?: (k: number) => void) {
    this.group.name = 'workshop'; this.group.add(this.mount);
    // key light from high on the camera's left: shapes the tube and throws the rocket's shadow on the floor
    const k = this.key = new THREE.SpotLight('#fff1dc', 150, 0, .42, .9, 2); k.position.set(-2.6, 5.9, 4.4); k.castShadow = true; k.shadow.mapSize.set(2048, 2048); k.shadow.radius = 5; k.shadow.bias = -.0002; k.shadow.normalBias = .012; k.shadow.camera.near = 2; k.shadow.camera.far = 12;
    // rim: the morning sun through the roof lights. The baked room ignores it.
    const r = this.rim = new THREE.DirectionalLight('#ffe9c8', 2.6); r.position.copy(SUN).multiplyScalar(-10);
    this.group.add(k, k.target, r, r.target);
    this.ready = this.load(onProgress ?? (() => undefined));
    this.place(0);
  }

  private async load(progress: (k: number) => void): Promise<void> {
    const weights = { glb: 6, plates: 1.2 }; let done = 0; const total = 22 + weights.glb + weights.plates; const step = (n = 1): void => { done += n; progress(Math.min(1, done / total)); };
    const tl = new THREE.TextureLoader();
    const tex = async (f: string, srgb: boolean, tile = true): Promise<THREE.Texture> => { const t = await tl.loadAsync(BASE + f); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (tile) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; } this.textures.push(t); step(); return t; };
    const once = new Map<string, Promise<THREE.Texture>>(); const shared = (f: string, srgb: boolean): Promise<THREE.Texture> => { let p = once.get(f); if (!p) once.set(f, p = tex(f, srgb)); return p; };
    const flat = async (f: string): Promise<THREE.Texture> => { const t = await tex(f, false, false); t.flipY = false; t.channel = 1; t.needsUpdate = true; return t; };
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); let glbSeen = 0;
    const [glb, env, lm, lmFloor, pal, palMr, prints, marks, pano, door, ...tiles] = await Promise.all([
      loader.loadAsync(BASE + 'room.glb', (e) => { if (e.total) { const n = e.loaded / e.total * weights.glb; step(Math.max(0, n - glbSeen)); glbSeen = Math.max(glbSeen, n); } }),
      new HDRLoader().loadAsync(BASE + 'env.hdr'), flat('lm.webp'), flat('lm_floor.webp'), tex('palette.png', true, false), tex('palette_mr.png', false, false), tex('prints.webp', true, false), tex('marks.webp', true, false), tex('pano.webp', true, false), tex('door.webp', true, false),
      ...Object.entries(TILE).map(async ([k, t]) => [k, await shared(t.map + '.webp', true), await shared(t.nor + '.webp', false), await shared(t.rough + '.webp', false)] as const),
    ]);
    if (this.disposed) return;
    env.mapping = THREE.EquirectangularReflectionMapping; this.environment = env; this.textures.push(env);
    for (const p of [pal, palMr]) { p.minFilter = p.magFilter = THREE.NearestFilter; p.generateMipmaps = false; p.flipY = false; p.needsUpdate = true; }
    for (const p of [prints, marks]) { p.flipY = false; p.anisotropy = 8; p.needsUpdate = true; }
    marks.channel = 1; this.floorU.uMarks.value = marks;
    const tile = new Map(tiles.map(([k, a, b, c]) => [k as string, { map: a, nor: b, rough: c }] as const));
    for (const t of tile.values()) for (const x of [t.map, t.nor, t.rough]) if (x.flipY) { x.flipY = false; x.needsUpdate = true; }

    const made = new Map<string, THREE.Material>(); let floor: THREE.Mesh | null = null;
    const meshes: THREE.Mesh[] = []; glb.scene.updateMatrixWorld(true); glb.scene.traverse((o) => { if (o instanceof THREE.Mesh) meshes.push(o); });
    for (const m of meshes) {
      const src = m.material as THREE.MeshStandardMaterial, [name, sec, mode] = src.name.split('|') as [string, string, string];
      // one pane of clock glass made the whole room be drawn a second time, to bend what is seen through it
      if (CONSOLE && (src as THREE.MeshPhysicalMaterial).transmission > 0) continue;
      const g = m.geometry as THREE.BufferGeometry; if (g.attributes.color) { g.setAttribute('aLight', g.attributes.color); g.deleteAttribute('color'); }
      const s = this.section(sec); let mat = made.get(src.name);
      if (!mat) {
        const o = { section: s, env, time: this.time, light: mode === 'vc' ? 'vertex' as const : 'map' as const, lightMap: mode === 'floor' ? lmFloor : mode === 'lm' ? lm : undefined };
        const t = tile.get(name);
        if (mode === 'cloth') mat = cloth(s, this.time);
        else if (mode === 'none') { mat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd9a0').multiplyScalar(3.2) }); }
        else if (t) mat = bake(new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.nor, roughnessMap: t.rough, roughness: TILE[name]!.r, normalScale: new THREE.Vector2(TILE[name]!.n, TILE[name]!.n) }), { ...o, floor: name === 'floor' ? this.floorU : undefined });
        else if (name === 'pal') mat = bake(new THREE.MeshStandardMaterial({ map: pal, roughnessMap: palMr, metalnessMap: palMr, roughness: 1, metalness: 1 }), o);
        else if (name === 'prints') mat = bake(new THREE.MeshStandardMaterial({ map: prints, roughness: .62 }), o);
        else { mat = bake(src, o); if (src.alphaTest > 0 || src.transparent) { src.transparent = false; src.alphaTest = .45; src.side = THREE.DoubleSide; } }
        made.set(src.name, mat);
      }
      const keep = new THREE.Mesh(g, mat); keep.applyMatrix4(m.matrixWorld); keep.receiveShadow = mode !== 'cloth' && mode !== 'none'; keep.name = src.name; keep.updateMatrixWorld(); keep.matrixAutoUpdate = false;
      if (name === 'floor') floor = keep;
      this.group.add(keep); s.meshes.push(keep);
      if (/^[IH]\d/.test(sec)) { const b = new THREE.Box3().setFromObject(keep), e = this.boxes.get(sec); if (e) e.union(b); else this.boxes.set(sec, b); }
    }
    // the world outside: a whole turn at low detail, and the door's view at full detail in front of it
    const shell = (t: THREE.Texture, az0: number, az1: number, el0: number, el1: number, rad: number): THREE.Mesh => {
      const g = new THREE.SphereGeometry(rad, 64, 32, 0, 1, 0, 1), nx = 64, ny = 32, p: number[] = [], uv: number[] = [], ix: number[] = [];
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const a = az0 + (az1 - az0) * i / nx, e = el0 + (el1 - el0) * j / ny; p.push(Math.sin(a) * Math.cos(e) * rad, Math.sin(e) * rad, -Math.cos(a) * Math.cos(e) * rad); uv.push(i / nx, j / ny); if (i < nx && j < ny) { const q = j * (nx + 1) + i; ix.push(q, q + nx + 1, q + 1, q + 1, q + nx + 1, q + nx + 2); } }
      g.dispose(); const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); b.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); b.setIndex(ix);
      const m = plate(t, this.time, PLATE_RANGE); m.side = THREE.DoubleSide; const mesh = new THREE.Mesh(b, m); mesh.position.set(0, 1.7, 0); mesh.renderOrder = -10; mesh.frustumCulled = false; return mesh;
    };
    const D = Math.PI / 180; const far = shell(pano, -Math.PI, Math.PI, -Math.PI / 2, Math.PI / 2, 90), near = shell(door, -75 * D, 55 * D, -14 * D, 40 * D, 80); near.renderOrder = -9; this.group.add(far, near);
    const wood = tile.get('pine')!; this.cradle = new Cradle({ map: wood.map, normalMap: wood.nor, roughnessMap: wood.rough }); this.group.add(this.cradle.group);
    this.group.add(...this.air()); this.mirror = new FloorMirror(floor!, this.floorU); this.mirror.hide = this.extras;
    this.fit(); progress(1);
  }

  private section(id: string): Section { let s = this.sections.get(id); if (!s) this.sections.set(id, s = { fade: { value: 1 }, target: 1, meshes: [] }); return s; }

  /** sunbeams from the roof lights and dust drifting through them */
  private air(): THREE.Object3D[] {
    const strips: [number, number][] = [[-7.6, -5.4], [-4.8, -2], [-1.4, 1.4], [2, 4.8], [5.4, 7.6]], slope = 3.6 / 7, len = Math.hypot(7, 3.6), p: number[] = [], uv: number[] = [], ix: number[] = [];
    for (const [a, b] of strips) for (const s of [.8, 1.35, 1.9]) {
      const z = -6.5 + 7 * s / len, y = 4.6 + slope * 7 * s / len, run = (y - .02) / -SUN.y, n = p.length / 3;
      for (const [x, k] of [[a, 0], [b, 0], [b, 1], [a, 1]] as const) { p.push(x + SUN.x * run * k, y + SUN.y * run * k, z + SUN.z * run * k); uv.push(x === a ? 0 : 1, k); }
      ix.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
    const beams = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: this.time },
      vertexShader: 'varying vec2 vUv; varying vec3 vN, vV, vP; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vN = normal; vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec2 vUv; varying vec3 vN, vV, vP; uniform float uTime;
        void main() { float d = length(vV), e = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x), bar = 0.75 + 0.25 * smoothstep(0.02, 0.05, abs(fract(vUv.x * 4.0 + 0.5) - 0.5));
          float f = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.45, vUv.y), g = smoothstep(0.05, 0.5, abs(dot(normalize(vN), vV / d)));
          float s = 0.8 + 0.2 * sin(vP.x * 2.1 + uTime * 0.15) * sin(vP.y * 1.3 - uTime * 0.11);
          gl_FragColor = vec4(vec3(1.0, 0.9, 0.72) * 0.055 * e * f * g * s * bar * smoothstep(0.8, 2.6, d), 1.0); }`,
    })); beams.renderOrder = 20; beams.frustumCulled = false;
    const n = 420, q = new Float32Array(n * 3), sd = new Float32Array(n); let seed = 5; const rnd = (): number => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) { q[i * 3] = rnd() * 16 - 8; q[i * 3 + 1] = rnd() * 5.5; q[i * 3 + 2] = rnd() * 9 - 6; sd[i] = rnd(); }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(q, 3)); dg.setAttribute('seed', new THREE.BufferAttribute(sd, 1));
    const dust = new THREE.Points(dg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: this.time, uPx: { value: 1 } },
      vertexShader: `attribute float seed; uniform float uTime, uPx; varying float vA; void main() { vec3 p = position; float t = uTime * (0.03 + 0.04 * seed); p.x += sin(t * 3.0 + seed * 40.0) * 0.5; p.y = mod(p.y - uTime * 0.012 * (0.4 + seed) + sin(t * 5.0 + seed * 17.0) * 0.12, 5.5); p.z += cos(t * 2.3 + seed * 23.0) * 0.5;
        // brightest inside a sunbeam
        float back = (6.0 - p.y) / 1.05, z0 = p.z - 0.45 * back; float beam = smoothstep(-6.4, -5.7, z0) * smoothstep(-4.2, -5.0, z0);
        vec4 m = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * m; float d = -m.z; vA = (0.12 + 0.88 * beam) * smoothstep(0.5, 1.4, d) * (0.6 + 0.4 * sin(uTime * (0.5 + seed) + seed * 60.0)); gl_PointSize = clamp(uPx * 0.0065 * (0.5 + seed) / d, 1.0, 7.0); }`,
      fragmentShader: 'varying float vA; void main() { float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(1.0, 0.92, 0.78) * vA * 0.5 * smoothstep(0.5, 0.05, r), 1.0); }',
    })); dust.frustumCulled = false; dust.renderOrder = 21; this.extras.push(beams, dust); return this.extras;
  }

  /**
   * Lay the rocket down or stand it up. rocketRadius is the widest part, fins included (RocketModel.maxRadius).
   * The stands find the bare tube themselves from the design in the store, so they never foul a fin. Cheap: call it on every change.
   */
  setPose(pose: 'horizontal' | 'vertical', rocketLength: number, rocketRadius: number): void {
    this.pose = pose; this.L = rocketLength; this.R = rocketRadius; this.dirty = true;
    if (!this.seen) this.k = pose === 'vertical' ? 1 : 0;   // nothing on screen yet: start in place
    if (this.lastFit < 0 || this.clock - this.lastFit > .08) this.fit();
  }
  private rest(): Rest {
    const { design, analysis } = useGame.getState();
    try { const q = findRest(design, analysis ?? undefined, this.L); if (q.bodyR <= this.R * 1.05 && Object.values(q).every(Number.isFinite)) return q; } catch { /* a design from elsewhere: hold it by the middle */ }
    return plainRest(this.L, this.R * .38);
  }
  private fit(): void { if (!this.cradle) return; this.cradle.fit(this.L, this.R, this.rest()); this.dirty = false; this.lastFit = this.clock; this.place(this.k); }

  /** k: 0 lying .. 1 standing */
  private place(k: number): void {
    const c = this.cradle, axis = c?.axis ?? 1.1, base = c?.base ?? .5, L = this.L;
    this.qa.setFromAxisAngle(this.t0.set(0, 0, 1), -Math.PI / 2).multiply(this.qs.setFromAxisAngle(this.up, ROLL)); this.qb.setFromAxisAngle(this.up, this.spin);
    if (k <= 0) { this.mount.quaternion.copy(this.qa); this.mount.position.set(-L / 2, axis, 0); }
    else if (k >= 1) { this.mount.quaternion.copy(this.qb); this.mount.position.set(0, base, 0); }
    else {
      // lift, swing about the middle, set down
      const s = k * k * (3 - 2 * k), swing = THREE.MathUtils.smoothstep(k, .12, .88), hop = this.calm ? 0 : Math.sin(Math.PI * k) * (.12 + .06 * L);
      this.pa.set(0, axis, 0); this.pb.set(0, base + L / 2, 0); this.qs.slerpQuaternions(this.qa, this.qb, swing); this.mount.quaternion.copy(this.qs);
      this.mount.position.copy(this.pa.lerp(this.pb, s)); this.mount.position.y += hop; this.mount.position.sub(this.t0.set(0, L / 2, 0).applyQuaternion(this.qs));
    }
    this.mount.updateMatrixWorld();
    if (c) {
      const a = 1 - THREE.MathUtils.smoothstep(k, .12, .5), b = THREE.MathUtils.smoothstep(k, .5, .88); c.showTrolley.fade.value = a; c.showPedestal.fade.value = b; c.trolley.visible = a > 0; c.pedestal.visible = b > 0; c.turntable.rotation.y = this.spin;
      const u = this.floorU; if (a >= b) { u.uBlob.value.set(0, 0, c.floorHalf.x * 1.05, c.floorHalf.y * 1.2); u.uBlobK.value = .34 * a; } else { u.uBlob.value.set(0, 0, c.baseRadius * 1.5, c.baseRadius * 1.5); u.uBlobK.value = .5 * b; }
    }
  }

  /** Orbit suggestion for a camera of the given field of view. azimuth is measured from +Z towards +X and polar from straight up, as in THREE.Spherical. */
  cameraRig(fov = this.fov, aspect = this.aspect): CameraRig {
    const o = this.rigOut, L = this.L, c = this.cradle, vert = this.pose === 'vertical', t = Math.tan(fov * Math.PI / 360);
    // leave the outer thirds of the picture to the interface
    const fitW = L / (2 * t * aspect * .47), fitH = (L + .1 + .2 * Math.min(1, L)) / (2 * t * .66);
    o.target.set(0, vert ? (c?.base ?? .5) + L * .5 : (c?.axis ?? 1.1), 0);
    o.distance = THREE.MathUtils.clamp(vert ? fitH : fitW, .75, 10.5); o.min = Math.max(.28, this.R * 1.3 + .16, L * .22); o.max = Math.max(4.2, Math.min(11.5, o.distance * 1.7));
    o.azimuth = vert ? -.42 : -.36; o.polar = vert ? 1.45 : 1.37; o.minPolar = .3; o.maxPolar = Math.min(1.56, Math.acos(THREE.MathUtils.clamp((.12 - o.target.y) / o.max, -1, 1))); return o;
  }

  /** orbiting melts whatever is right in front of the lens; turn it off if the player ever walks about in here */
  setNearFade(on: boolean): void { nearFade.value = on ? 1 : 0; }

  setQuality(q: Quality): void {
    if (q === this.quality) return; this.quality = q;
    const s = this.key.shadow, n = q === 'low' ? 512 : q === 'medium' ? 1024 : q === 'high' ? 2048 : 4096; if (s.mapSize.x !== n) { s.mapSize.set(n, n); s.map?.dispose(); s.map = null; }
    if (this.mirror) { this.mirror.enabled = q === 'high' || q === 'ultra'; this.mirror.scale = q === 'ultra' ? .75 : CONSOLE ? .4 : .5; }
    if (this.extras[1]) this.extras[1].visible = q !== 'low';
  }

  update(ctx: FrameCtx): void {
    const dt = ctx.dt, cam = ctx.camera, calm = useGame.getState().settings.reducedMotion; if (!calm || this.time.value < .4) this.time.value += dt; this.clock += dt; this.calm = calm; this.fov = cam.fov; this.aspect = cam.aspect; if (this.mirror) { this.setQuality(ctx.quality); this.mirror.pending = true; } if (!this.cradle) return;
    let root: THREE.Object3D = this.group; while (root.parent) root = root.parent;
    if (root instanceof THREE.Scene && root.environment !== this.environment) { root.environment = this.environment; root.environmentIntensity = 1; root.environmentRotation.set(0, 0, 0); }
    if (this.dirty && this.clock - this.lastFit > .08) this.fit();
    const span = calm ? .35 : 1.25, goal = this.pose === 'vertical' ? 1 : 0, first = !this.seen; this.seen = true;
    if (this.k !== goal) this.k = first ? goal : goal > this.k ? Math.min(1, this.k + dt / span) : Math.max(0, this.k - dt / span);
    if (this.k > .5 && !calm) this.spin = (this.spin + dt * this.turnSpeed) % (Math.PI * 2);
    this.place(this.k);
    // light follows the middle of the rocket; the shadow map is spent only on what it needs
    const y = this.mount.position.y, mid = this.k > .5 ? y + this.L / 2 : y; this.key.target.position.set(0, mid * .55 + .2, 0); this.key.target.updateMatrixWorld(); this.key.angle = THREE.MathUtils.clamp(.3 + this.L * .055, .36, .62); this.key.shadow.focus = THREE.MathUtils.clamp((this.L * .5 + .55) / 7 / Math.tan(this.key.angle), .3, 1);
    (( this.extras[1] as THREE.Points).material as THREE.ShaderMaterial).uniforms.uPx!.value = 1080;
    this.hideWalls(cam.position, dt);
  }

  /** whatever would come between the camera and the rocket dissolves */
  private hideWalls(c: THREE.Vector3, dt: number): void {
    const set = (id: string, on: boolean): void => { const s = this.sections.get(id); if (s) s.target = on ? 1 : 0; };
    const roof = c.z < .5 ? 4.6 + 3.6 * (c.z + 6.5) / 7 : 4.6 + 3.6 * (7.5 - c.z) / 7;
    set('N', c.z > -5.2); set('S', c.z < 6.5); set('W', c.x > -7); set('E', c.x < 7); set('R2', c.z < 4.6 && c.y < Math.min(6.2, Math.max(4.5, roof - .35))); set('R', c.y < Math.min(6.2, Math.max(4.5, roof - .35)));
    const tgt = this.rigOut.target.set(0, this.pose === 'vertical' ? this.mount.position.y + this.L / 2 : this.mount.position.y, 0), half = this.L * .55;
    for (const [id, b] of this.boxes) {
      let hit = b.distanceToPoint(c) < .45;
      for (let i = -1; i <= 1 && !hit; i++) { this.t0.copy(tgt); if (this.pose === 'vertical') this.t0.y += i * half; else this.t0.x += i * half; hit = this.crosses(c, this.t0, b); }
      set(id, !hit);
    }
    for (const s of this.sections.values()) {
      const f = s.fade; f.value = this.clock < .3 || dt === 0 ? s.target : f.value + Math.sign(s.target - f.value) * Math.min(Math.abs(s.target - f.value), dt * 3.5);
      const v = f.value > .003; for (const m of s.meshes) m.visible = v;
    }
  }
  private crosses(a: THREE.Vector3, b: THREE.Vector3, box: THREE.Box3): boolean {
    let t0 = 0, t1 = 1; this.ray.subVectors(b, a);
    for (const ax of ['x', 'y', 'z'] as const) { const d = this.ray[ax], lo = box.min[ax] - .05 - a[ax], hi = box.max[ax] + .05 - a[ax]; if (Math.abs(d) < 1e-6) { if (lo > 0 || hi < 0) return false; continue; } const u = lo / d, v = hi / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); if (t0 > t1) return false; }
    return true;
  }

  /** settles every animation at once: for stills and for entering the room */
  snap(): void { this.k = this.pose === 'vertical' ? 1 : 0; this.fit(); for (const s of this.sections.values()) s.fade.value = s.target; }

  dispose(): void {
    this.disposed = true; this.group.removeFromParent(); this.cradle?.dispose(); this.mirror?.dispose(); this.key.shadow.map?.dispose();
    this.group.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Points) { o.geometry.dispose(); for (const m of Array.isArray(o.material) ? o.material : [o.material]) { for (const v of Object.values(m as object)) if (v instanceof THREE.Texture) v.dispose(); (m as THREE.Material).dispose(); } } });
    for (const t of this.textures) t.dispose();
  }
}
