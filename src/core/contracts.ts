/** Interfaces between modules. Each names the file that must implement it. */
import type * as THREE from 'three';
import type {
  BodyState, ChuteState, DesignAnalysis, FlightEvent, FlightRecord, LaunchConfig, MotorCurve, MotorDesign,
  PartRef, RocketDesign, SimSnapshot, SiteId, Telemetry, FlightSummary, Vec3, Weather,
} from './types';

export type Quality = 'low' | 'medium' | 'high' | 'ultra';

export interface FrameCtx {
  dt: number;          // real seconds, clamped to 0.1
  time: number;        // real seconds since start
  camera: THREE.PerspectiveCamera;
  quality: Quality;
}

/* src/render/engine.ts  -> export class Engine implements IEngine */
export interface IEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;           // the engine renders whatever is in here
  readonly camera: THREE.PerspectiveCamera;
  quality: Quality;
  setQuality(q: Quality): void;
  /** outdoors = sky + sun + shadows + haze; indoors = no sky, the workshop supplies its own lights */
  setMode(mode: 'outdoor' | 'indoor'): void;
  readonly environment: IEnvironment;
  /** depth of field for beauty shots; null = off */
  setFocus(opts: { distance: number; strength: number } | null): void;
  setExposure(ev: number): void;
  /** camera shake 0..1, decays by itself */
  shake(amount: number): void;
  render(ctx: FrameCtx): void;
  resize(w: number, h: number): void;
  /** renders one frame and returns a JPEG data URL (photo mode, logbook thumbnails) */
  capture(width: number, height: number): string;
  dispose(): void;
}

/* src/render/environment.ts -> sky, sun light, clouds, ocean, haze, stars, planet curvature */
export interface IEnvironment {
  setSite(site: SiteId, hour: number, weather: Weather): Promise<void>;
  setHour(hour: number): void;
  readonly sunDirection: THREE.Vector3;  // towards the sun
  readonly sunLight: THREE.DirectionalLight;
  /** the point shadows should be sharp around (player or rocket) */
  setShadowFocus(p: THREE.Vector3, radius: number): void;
  /** GLSL chunk + uniforms so terrain/ocean/smoke can fade into the same sky */
  readonly haze: { uniforms: Record<string, THREE.IUniform>; glsl: string /* vec3 applyHaze(vec3 col, vec3 worldPos, vec3 camPos) */ };
  /** patches a built-in material so it receives haze */
  applyHaze(material: THREE.Material): void;
  /** height in m of the cloud deck, for audio/VFX; null = no clouds */
  readonly cloudBase: number | null;
  update(ctx: FrameCtx): void;
}

/* src/world/index.ts -> export async function loadWorld(site, env, onProgress): Promise<IWorld> */
export interface IWorld {
  readonly site: SiteId;
  readonly group: THREE.Group;
  heightAt(x: number, z: number): number;       // solid ground (or water surface where deeper)
  normalAt(x: number, z: number, out?: THREE.Vector3): THREE.Vector3;
  isWater(x: number, z: number): boolean;
  /** vertical cylinders / boxes the player must not walk through */
  readonly colliders: Collider[];
  /** where the player appears, and the ready-made launch spots */
  readonly spawn: { position: Vec3; heading: number };
  readonly launchSpots: { name: string; position: Vec3; blurb: string }[];
  update(ctx: FrameCtx, player: THREE.Vector3): void;
  /** bends grass / kicks dust around a rocket exhaust; strength 0..1 */
  setBlast(position: THREE.Vector3 | null, strength: number): void;
  dispose(): void;
}
export type Collider =
  | { type: 'cylinder'; x: number; z: number; radius: number; y0: number; y1: number }
  | { type: 'box'; x: number; z: number; hx: number; hz: number; rotation: number; y0: number; y1: number };

/* src/rocket/model.ts -> export class RocketModel implements IRocketModel */
export interface IRocketModel {
  /** local frame = ROCKET FRAME (origin aft plane, +Y nose) */
  readonly group: THREE.Group;
  /** rebuild from a design; cheap enough to call on every slider tick (<8 ms) */
  setDesign(d: RocketDesign, a?: DesignAnalysis): void;
  readonly length: number;
  readonly maxRadius: number;              // including fins
  /** centre of a part in local coords, for camera framing and call-out lines */
  partAnchor(p: PartRef): THREE.Vector3;
  pick(raycaster: THREE.Raycaster): PartRef | null;
  setHighlight(hover: PartRef | null, selected: PartRef | null): void;
  /** 0 = assembled .. 1 = exploded */
  setExplode(k: number): void;
  /** 0 = solid .. 1 = see-through skin showing grain, chute, payload, ballast */
  setXray(k: number): void;
  /** CG (checkered) and CP (red) markers */
  setMarkers(show: boolean): void;
  /** which stages/nose are present: used after separation. */
  setStages(stages: number[], hasNose: boolean): void;
  /** nozzle exit positions in local coords for the lowest attached stage, plus exit radius */
  nozzles(): { positions: THREE.Vector3[]; exitRadius: number };
  setGimbal(x: number, y: number): void;
  /** glowing nozzle, 0..1 */
  setHeat(k: number): void;
  dispose(): void;
}

/* src/vfx/index.ts -> export class Vfx implements IVfx */
export interface IVfx {
  readonly group: THREE.Group;
  /** call once per launch */
  begin(design: RocketDesign, analysis: DesignAnalysis, launch: LaunchConfig, groundAt: (x: number, z: number) => number): void;
  /** everything continuous: plume, smoke trail, dust, vapour cone, chutes, debris */
  update(snap: SimSnapshot, ctx: FrameCtx, simDt: number): void;
  onEvent(e: FlightEvent, snap: SimSnapshot): void;
  /** coloured force arrows on body 0 */
  setForceArrows(on: boolean): void;
  /** draws the path flown so far */
  setTrail(on: boolean): void;
  clear(): void;
}

/* src/sim/index.ts -> functions named exactly like this */
export interface SimModule {
  computeMotor(m: MotorDesign, ambientPressure: number): MotorCurve;
  /** fast (<15 ms for one stage): runs on every slider change */
  analyseDesign(d: RocketDesign, launch: LaunchConfig): DesignAnalysis;
  createFlight(d: RocketDesign, launch: LaunchConfig, groundAt: (x: number, z: number) => number): IFlight;
  /** atmosphere at height above the site datum */
  airAt(site: SiteId, y: number, tempOffset?: number): { density: number; pressure: number; temperature: number; sound: number; viscosity: number };
  gravityAt(site: SiteId, y: number): number;
}
export interface IFlight {
  readonly snapshot: SimSnapshot;           // mutated in place each step
  readonly telemetry: Telemetry;
  readonly events: FlightEvent[];
  /** advances simulated time (internally sub-stepped); returns events that fired */
  step(dt: number): FlightEvent[];
  readonly done: boolean;
  finish(): FlightSummary;                  // runs to the end if needed
  /** open the main parachute by hand instead of at its set height; false when it is too late or there is none */
  takeOver?(): boolean;
  pull?(): void;
}

/* src/workshop/index.ts -> export class Workshop implements IWorkshop: the indoor set */
export interface IWorkshop {
  readonly group: THREE.Group;
  /** where the rocket model is mounted, lying on its cradle or standing up */
  readonly mount: THREE.Object3D;
  setPose(pose: 'horizontal' | 'vertical', rocketLength: number, rocketRadius: number): void;
  /** suggested camera orbit target + distance limits for the current pose */
  cameraRig(): { target: THREE.Vector3; min: number; max: number; azimuth: number; polar: number };
  update(ctx: FrameCtx): void;
  dispose(): void;
}

/* src/audio/index.ts -> export const audio: IAudio (Web Audio, all synthesised) */
export interface IAudio {
  unlock(): void;                            // from a user gesture
  setVolume(master: number, music: number): void;
  ui(sound: 'tap' | 'hover' | 'slide' | 'open' | 'close' | 'success' | 'error' | 'star' | 'snap'): void;
  footstep(surface: 'grass' | 'sand' | 'rock' | 'metal' | 'dust'): void;
  countdown(n: number): void;                // 10..0
  ambience(site: SiteId | 'workshop' | null, windSpeed: number): void;
  /** per frame during flight. distance in m delays and dulls the roar; airDensity 0 = silence outside */
  engine(state: { throttle: number; thrust: number; distance: number; airDensity: number; speed: number; mach: number } | null): void;
  event(e: FlightEvent, distance: number): void;
}

/* src/data/index.ts -> export const db: IData. Guest = IndexedDB; signed in = Supabase, local copy merged up */
export interface IData {
  user(): { id: string; email: string; name: string } | null;
  onUser(cb: () => void): () => void;
  signUp(email: string, password: string, name: string): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  listDesigns(): Promise<RocketDesign[]>;
  saveDesign(d: RocketDesign): Promise<void>;
  deleteDesign(id: string): Promise<void>;
  /** newest first, telemetry left out */
  listFlights(): Promise<Omit<FlightRecord, 'telemetry'>[]>;
  getFlight(id: string): Promise<FlightRecord>;
  saveFlight(f: FlightRecord, thumbnail?: string): Promise<void>;
  deleteFlight(id: string): Promise<void>;
  getProgress(): Promise<Progress>;
  saveProgress(p: Progress): Promise<void>;
}
export interface Progress { missions: Record<string, { stars: 0 | 1 | 2 | 3; flightId: string; at: number }>; seenEquations: string[] }

export type { BodyState, ChuteState };
