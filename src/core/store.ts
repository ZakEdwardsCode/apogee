/** The single source of truth shared by the React UI and the 3-D game. */
import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import type {
  DesignAnalysis, FlightEvent, FlightRecord, LaunchConfig, PartRef, RocketDesign, SimSnapshot, SiteId,
} from './types';
import type { Quality } from './contracts';
import { SITES } from './sites';
import { makeDefaultDesign } from './defaults';

/**
 * title    -> attract screen
 * workshop -> build the rocket
 * site     -> pick a place, weather, time, mission
 * field    -> on foot: carry the rocket, plant the rail, load it, walk to safety
 * armed    -> at the launch console: countdown
 * flight   -> in the air
 * results  -> what happened and why
 * logbook  -> past launches and saved rockets
 */
export type Phase = 'title' | 'workshop' | 'site' | 'field' | 'armed' | 'flight' | 'results' | 'logbook';

/** steps on foot, in order */
export type FieldStep = 'stroll' | 'carryRail' | 'aimRail' | 'fetchRocket' | 'loadRocket' | 'walkBack' | 'ready';

export type CameraMode = 'chase' | 'tracking' | 'onboard' | 'free' | 'pad';

export interface Settings {
  quality: Quality | 'auto';
  volume: number;
  music: number;
  imperial: boolean;
  reducedMotion: boolean;
}

export interface GameState {
  phase: Phase;
  design: RocketDesign;
  analysis: DesignAnalysis | null;
  selected: PartRef | null;
  hovered: PartRef | null;
  view: { xray: boolean; explode: boolean; markers: boolean; pose: 'horizontal' | 'vertical' };
  launch: LaunchConfig;
  missionId: string | null;
  fieldStep: FieldStep;
  /** contextual on-foot prompt such as { key: 'E', text: 'Pick up rocket' } */
  prompt: { key: string; text: string } | null;
  /** T-minus while armed; null otherwise */
  countdown: number | null;
  /** copied from the sim ~15 times a second, so React can render it. The 3-D side reads the sim directly. */
  snap: SimSnapshot | null;
  events: FlightEvent[];
  cameraMode: CameraMode;
  timeScale: number;             // 0.1 .. 16
  showForces: boolean;
  showEquations: boolean;        // the subtle ƒ toggle
  lastFlight: FlightRecord | null;
  loading: { label: string; progress: number } | null;
  settings: Settings;
}

export const useGame = create<GameState>()(
  subscribeWithSelector((): GameState => ({
    phase: 'title',
    design: makeDefaultDesign(),
    analysis: null,
    selected: null,
    hovered: null,
    view: { xray: false, explode: false, markers: true, pose: 'horizontal' },
    launch: makeLaunch('coast'),
    missionId: null,
    fieldStep: 'carryRail',
    prompt: null,
    countdown: null,
    snap: null,
    events: [],
    cameraMode: 'chase',
    timeScale: 1,
    showForces: false,
    showEquations: false,
    lastFlight: null,
    loading: null,
    settings: loadSettings(),
  })),
);

export const get = useGame.getState;
export const set = useGame.setState;

export function makeLaunch(site: SiteId): LaunchConfig {
  const s = SITES[site];
  return {
    site,
    weather: { windSpeed: s.defaultWind, windFrom: 4.4, gust: 0.25, temperature: 0 },
    railLength: 4, tilt: 0.03, azimuth: 0, position: [0, 0, 0],
    timeOfDay: s.sun.defaultHour, seed: 1,
  };
}

function loadSettings(): Settings {
  const d: Settings = { quality: 'auto', volume: 0.8, music: 0.5, imperial: false, reducedMotion: false };
  try { return { ...d, ...JSON.parse(localStorage.getItem('apogee.settings') ?? '{}') }; } catch { return d; }
}
useGame.subscribe((s) => s.settings, (s) => { try { localStorage.setItem('apogee.settings', JSON.stringify(s)); } catch { /* private mode */ } });

/* ---------- Actions: UI calls these; the game listens. ---------- */

export interface Actions {
  /** go to a phase; the game does the fades, loading and clean-up */
  go: { phase: Phase };
  /** on-foot interaction, same as pressing E (touch button) */
  interact: void;
  startCountdown: void;
  abort: void;
  /** skip to the end of the flight, keeping the physics */
  skipFlight: void;
  /** take the main parachute off automatic, then open it */
  takeOver: void;
  pullChute: void;
  /** relaunch same rocket, same spot */
  relaunch: void;
  replay: { flight: FlightRecord };
  exitReplay: void;
  /** virtual joystick / look for touch: -1..1 */
  move: { x: number; y: number };
  look: { dx: number; dy: number };
  framePart: { part: PartRef | null };
  photo: void;
}
type Handler<K extends keyof Actions> = (p: Actions[K]) => void;
const handlers = new Map<keyof Actions, Set<Handler<never>>>();
export function on<K extends keyof Actions>(k: K, h: Handler<K>): () => void {
  const s = handlers.get(k) ?? new Set(); handlers.set(k, s); s.add(h as Handler<never>);
  return () => { s.delete(h as Handler<never>); };
}
export function emit<K extends keyof Actions>(k: K, ...p: Actions[K] extends void ? [] : [Actions[K]]): void {
  handlers.get(k)?.forEach((h) => (h as Handler<K>)(p[0] as Actions[K]));
}

/** Edits the current design immutably; analysis is recomputed by the sim bridge (src/game/analysis.ts). */
let guard: ((next: RocketDesign, was: RocketDesign) => boolean) | null = null;
/** the career uses this to say no to parts that have not been bought */
export function setEditGuard(f: typeof guard): void { guard = f; }
export function editDesign(fn: (d: RocketDesign) => void): void {
  const d = structuredClone(get().design); fn(d); if (guard && !guard(d, get().design)) return; d.updatedAt = Date.now(); set({ design: d });
}
