import * as THREE from 'three';

/**
 * Three concentric shadow cascades (tight round the player or rocket, then wider and wider) in ONE shadow map, on an
 * ordinary DirectionalLight. All cascades share a centre, so the shader derives every lookup from the light's single matrix.
 * The cascade layout travels to the shader inside `shadow.radius`: count * 10000 + ratio * 100 + blur.
 */
let patched = false;
export function patchShadowChunk(): void {
  if (patched) return; patched = true;
  const C = THREE.ShaderChunk as Record<string, string>;
  const src = C.shadowmap_pars_fragment!;
  const sig = 'float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {';
  if (!src.includes(sig)) { console.warn('[render] three.js shadow chunk changed: cascades off'); return; }
  C.shadowmap_pars_fragment = src.replace(sig, /* glsl */ `float getCascadedShadow( sampler2DShadow shadowMap, vec2 mapSize, float intensity, float bias, float packed_, vec4 sc ) {
      float count = floor( packed_ / 10000.0 ); packed_ -= count * 10000.0;
      float ratio = floor( packed_ / 100.0 ), blur = packed_ - ratio * 100.0;
      highp vec3 c = sc.xyz / sc.w; if ( c.z > 1.0 || c.z < 0.0 ) return 1.0;
      highp vec2 q = c.xy - 0.5; float far = max( abs( q.x ), abs( q.y ) );
      float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
      float shrink = 1.0, idx = 0.0;
      // a little noise in the switch hides the seam between cascades
      float lim = 0.47 - 0.05 * interleavedGradientNoise( gl_FragCoord.yx + 17.0 );
      if ( far > lim ) { shrink = 1.0 / ratio; idx = 1.0; }
      if ( far * shrink > lim && count > 2.5 ) { shrink /= ratio; idx = 2.0; }
      if ( far * shrink >= 0.499 ) return 1.0;
      highp vec2 uv = q * shrink + 0.5;
      float px = 1.0 / mapSize.x, spread = blur * ( idx < 0.5 ? 1.0 : ( idx < 1.5 ? 0.62 : 0.5 ) );
      highp float z = c.z + bias * ( idx < 0.5 ? 1.0 : ( idx < 1.5 ? ratio * 0.5 : ratio * ratio * 0.3 ) );
      highp vec2 cell = vec2( mod( idx, 2.0 ), floor( idx * 0.5 ) );
      float s = 0.0; int taps = blur < 2.0 ? 5 : 9;
      for ( int i = 0; i < 9; i ++ ) {
        if ( i >= taps ) break;
        vec2 o = vogelDiskSample( i, taps, phi ) * spread * px;
        highp vec2 p = clamp( uv + o, vec2( px ), vec2( 1.0 - px ) );
        s += texture( shadowMap, vec3( ( p + cell ) * 0.5, z ) );
      }
      s /= float( taps );
      float edge = count > 2.5 ? idx - 1.0 : idx;
      s = mix( s, 1.0, max( edge, 0.0 ) * smoothstep( 0.4, 0.49, far * shrink ) );
      return mix( 1.0, s, intensity );
    }
    ${sig}
      if ( shadowRadius >= 10000.0 ) return getCascadedShadow( shadowMap, shadowMapSize, shadowIntensity, shadowBias, shadowRadius, shadowCoord );`);
}

const RATIO = 7, DEPTH = 1600;

const ORIGIN = new THREE.Vector3();
export class SunShadow {
  readonly focus = new THREE.Vector3();
  private r0 = 14; private count = 3;
  private cams: THREE.OrthographicCamera[] = []; private frusta: THREE.Frustum[] = [];
  private toLight = new THREE.Vector3(0, 1, 0);
  private m = new THREE.Matrix4(); private inv = new THREE.Matrix4(); private c = new THREE.Vector3();

  constructor(readonly light: THREE.DirectionalLight) {
    for (let i = 0; i < 3; i++) { this.cams.push(new THREE.OrthographicCamera(-1, 1, 1, -1, 0, DEPTH * 2)); this.frusta.push(new THREE.Frustum()); }
    // LightShadow already supports several viewports per map; a DirectionalLight just never asks for them
    const s = light.shadow as unknown as Record<string, unknown> & { matrix: THREE.Matrix4 };
    s._frameExtents = new THREE.Vector2(2, 2);
    s._viewports = [new THREE.Vector4(0, 0, 1, 1), new THREE.Vector4(1, 0, 1, 1), new THREE.Vector4(0, 1, 1, 1)];
    s.camera = this.cams[0];
    s.getCamera = (i = 0) => this.cams[i];
    s.getFrustum = (i = 0) => this.frusta[i];
    s.getViewportCount = () => this.count;
    s.updateMatrices = () => this.fit();
    this.configure(2048, 3);
  }
  configure(size: number, count: number, lite = false): void {
    const s = this.light.shadow;
    this.count = count;
    if (s.mapSize.x !== size) { s.mapSize.set(size, size); s.map?.dispose(); s.map = null as never; }
    s.radius = count * 10000 + RATIO * 100 + (lite ? 1.7 : 2.6); // a blur under 2 also means fewer taps
  }
  aim(toLight: THREE.Vector3): void { this.toLight.copy(toLight); }
  setFocus(p: THREE.Vector3, radius: number): void {
    this.focus.copy(p);
    // whole steps, so the texel size does not breathe as the focus distance changes
    this.r0 = Math.pow(1.25, Math.ceil(Math.log(THREE.MathUtils.clamp(radius, 4, 60)) / Math.log(1.25)));
  }
  private fit(): void {
    const l = this.toLight, size = this.light.shadow.mapSize.x;
    const up = Math.abs(l.y) > 0.99 ? this.c.set(0, 0, 1) : this.c.set(0, 1, 0);
    this.m.lookAt(l, ORIGIN, up);   // camera looks down -Z, i.e. away from the sun
    this.inv.copy(this.m).invert();
    // hold the shared centre on the middle cascade's texel grid: nothing crawls as you walk
    const texel = (2 * this.r0 * RATIO) / size;
    const p = this.c.copy(this.focus).applyMatrix4(this.inv);
    p.x = Math.round(p.x / texel) * texel; p.y = Math.round(p.y / texel) * texel; p.z += DEPTH;
    p.applyMatrix4(this.m);
    for (let i = 0; i < this.count; i++) {
      const cam = this.cams[i]!, r = this.r0 * RATIO ** i;
      cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r; cam.near = 0; cam.far = DEPTH * 2;
      cam.updateProjectionMatrix();
      cam.position.copy(p); cam.quaternion.setFromRotationMatrix(this.m); cam.updateMatrixWorld(true);
      this.inv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      this.frusta[i]!.setFromProjectionMatrix(this.inv);
      if (i === 0) this.light.shadow.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(this.inv);
    }
    const s = this.light.shadow;
    s.normalBias = Math.max(0.012, (2 * this.r0) / size * 1.6);
    s.bias = -((2 * this.r0) / size * 1.2) / (DEPTH * 2);
  }
}
