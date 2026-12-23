/**
 * Shared contracts. SI units everywhere (m, kg, s, N, Pa, K, radians) unless a name says otherwise.
 *
 * WORLD FRAME: right-handed, +Y up, +X east, -Z north. y = 0 is the site datum
 * (its real elevation above sea level is SiteDef.elevation).
 * ROCKET FRAME: +Y points at the nose, origin at the aft-most plane of that body
 * (nozzle exit excluded: it may poke below y = 0). Azimuth is measured clockwise from north.
 */

export type Vec3 = [number, number, number];
/** x, y, z, w (same order as THREE.Quaternion.toArray). */
export type Quat = [number, number, number, number];

/* ---------- Rocket design ---------- */

export type MaterialId =
  | 'cardboard' | 'plywood' | 'plastic' | 'fibreglass' | 'carbon' | 'aluminium' | 'titanium' | 'steel';

export type NoseShape = 'conical' | 'ogive' | 'elliptical' | 'parabolic' | 'haack' | 'power';
export type FinPlanform = 'trapezoid' | 'delta' | 'swept' | 'elliptical' | 'grid';
export type FinSection = 'square' | 'rounded' | 'airfoil' | 'diamond';
export type PropellantId = 'blackpowder' | 'sugar' | 'apcp' | 'apcpHot' | 'hybrid';
export type GrainShape = 'bates' | 'star' | 'endburner' | 'moonburner';
export type PayloadType = 'none' | 'altimeter' | 'camera' | 'egg' | 'weather' | 'cubesat';
export type PatternId = 'solid' | 'bands' | 'stripes' | 'checker' | 'spiral' | 'flames' | 'split';

export interface Finish {
  base: string;          // hex colours
  accent: string;
  pattern: PatternId;
  gloss: number;         // 0 matt .. 1 clear-coated
  decal: string;         // text painted up the side, may be ''
}

export interface NoseDesign {
  shape: NoseShape;
  length: number;
  /** 0..1, only used by shape 'power' and 'haack' (0 = LD-Haack/Von Karman, 1/3 = LV). */
  param: number;
  material: MaterialId;
  wall: number;
  ballast: number;       // kg added in the tip
  colour: string;
}

export interface FinDesign {
  planform: FinPlanform;
  section: FinSection;
  count: number;         // 3..8
  rootChord: number;
  tipChord: number;
  span: number;          // exposed semi-span
  sweep: number;         // leading-edge sweep LENGTH (axial, m)
  thickness: number;
  cant: number;          // radians, causes roll
  offset: number;        // aft end of root chord above the aft end of the stage body
  material: MaterialId;
  colour: string;
}

export interface MotorDesign {
  propellant: PropellantId;
  grain: GrainShape;
  grainCount: number;    // 1..8
  diameter: number;      // propellant OUTER diameter
  coreDiameter: number;  // ignored by endburner
  grainLength: number;   // each
  throat: number;        // nozzle throat diameter
  expansion: number;     // exit area / throat area
  casing: MaterialId;
  casingWall: number;
}

export interface StageDesign {
  id: string;
  body: { diameter: number; length: number; wall: number; material: MaterialId; finish: Finish };
  fins: FinDesign | null;
  motor: MotorDesign;
  cluster: number;       // number of identical motors: 1,2,3,4,5,7
  boatTail: { length: number; aftDiameter: number } | null;
  /** length of the conical adapter to the stage above (or ignored on the top stage). */
  adapterLength: number;
  /** seconds between the stage below burning out and this stage being released + lit. Ignored on stage 0. */
  ignitionDelay: number;
}

export interface ChuteDesign {
  diameter: number;
  shape: 'hemispherical' | 'cruciform' | 'toroidal';
  colourA: string;
  colourB: string;
}

export interface RecoveryDesign {
  drogue: ChuteDesign | null;   // out at apogee + delay
  drogueDelay: number;
  main: ChuteDesign | null;
  mainAltitude: number;         // m above ground, on the way down
}

export interface ControlDesign {
  /** 'tvc' = gimballed nozzle driven by a PID that tries to hold the launch direction. */
  type: 'none' | 'tvc';
  kp: number; ki: number; kd: number;
  maxAngle: number;
}

export interface RocketDesign {
  schema: 1;
  id: string;
  name: string;
  nose: NoseDesign;
  /** stages[0] is the BOTTOM stage and fires first. The last stage carries nose, payload, recovery. 1..3 */
  stages: StageDesign[];
  payload: { type: PayloadType; mass: number; length: number };
  recovery: RecoveryDesign;
  control: ControlDesign;
  createdAt: number;
  updatedAt: number;
}

/** Identifies a selectable/hoverable part. `stage` is omitted for nose/payload/recovery. */
export interface PartRef {
  kind: 'nose' | 'payload' | 'recovery' | 'body' | 'fins' | 'motor' | 'boatTail' | 'adapter' | 'control' | 'finish';
  stage?: number;
}

/* ---------- Launch set-up ---------- */

export type SiteId = 'coast' | 'desert' | 'alpine' | 'moon' | 'mars';

export interface Weather {
  windSpeed: number;     // at 10 m height
  windFrom: number;      // azimuth it blows FROM
  gust: number;          // 0..1 turbulence intensity
  temperature: number;   // K offset from the site's standard day
}

export interface LaunchConfig {
  site: SiteId;
  weather: Weather;
  railLength: number;
  /** tilt away from vertical and direction of tilt */
  tilt: number;
  azimuth: number;
  /** rail foot, world metres */
  position: Vec3;
  timeOfDay: number;     // 0..24 local hours
  seed: number;
}

/* ---------- Analysis ---------- */

export interface MotorCurve {
  t: number[]; thrust: number[]; pressure: number[]; mass: number[]; // mass = propellant left, one motor
  totalImpulse: number; avgThrust: number; peakThrust: number; burnTime: number;
  isp: number; peakPressure: number; burstPressure: number;
  propellantMass: number; casingMass: number;
  letterClass: string;   // 'H', 'K', ...
  exitVelocity: number; exitPressure: number; thrustCoefficient: number;
  /** burning area over throat area at ignition and at its maximum */
  kn0: number; knMax: number;
}

export interface MassItem { part: PartRef; label: string; mass: number; cg: number /* m from aft plane of the full stack */ }

export interface StageAnalysis {
  motor: MotorCurve;      // single motor
  clusterThrust: number;  // average
  massAtIgnition: number; // everything being pushed by this stage
  massAtBurnout: number;
  massRatio: number;
  deltaV: number;         // ideal, Tsiolkovsky
  twr: number;            // at ignition, on the chosen site
  /** measured from the aft plane of the stack as it is when this stage lights */
  cg: number; cgBurnout: number; cp: number;
  stability: number;      // calibres, at ignition
  stabilityBurnout: number;
  finFlutterSpeed: number;
  length: number;
  refDiameter: number;
}

export interface DesignWarning { level: 'danger' | 'warn' | 'tip'; code: string; text: string; part?: PartRef }

export interface DesignAnalysis {
  length: number; diameter: number; finenessRatio: number;
  massWet: number; massDry: number;
  masses: MassItem[];
  stages: StageAnalysis[];
  totalDeltaV: number;
  cnAlpha: number;
  /** Cd at Mach 0.3 split into what causes it, plus Cd against Mach */
  drag: { friction: number; nose: number; base: number; fins: number; other: number; total: number };
  cdCurve: { mach: number[]; cd: number[] };
  railExitVelocity: number;
  predicted: {
    apogee: number; maxSpeed: number; maxMach: number; maxAccel: number; maxQ: number;
    timeToApogee: number; flightTime: number; landingSpeed: number; drift: number;
    outcome: FlightOutcome;
  };
  warnings: DesignWarning[];
}

/* ---------- Flight ---------- */

export type FlightOutcome =
  | 'landed'            // under a parachute, gently
  | 'hardLanding'       // survived, damaged
  | 'crashed'           // ballistic impact
  | 'shredded'          // structural failure: fins/airframe
  | 'motorBurst'        // casing over-pressure
  | 'padFailure'        // never left the rail
  | 'escaped';          // faster than escape velocity (Moon!)

export type FlightEventType =
  | 'ignition' | 'liftoff' | 'railExit' | 'mach1' | 'maxQ' | 'burnout' | 'separation' | 'stageIgnition'
  | 'apogee' | 'drogue' | 'main' | 'chuteFail' | 'flutter' | 'breakup' | 'motorBurst' | 'karman'
  | 'touchdown' | 'impact';

export interface FlightEvent {
  type: FlightEventType;
  t: number;
  altitude: number;
  speed: number;
  bodyId: number;
  /** one friendly sentence, e.g. "Mach 1! Drag has roughly doubled." */
  text: string;
}

export type ChuteState = { kind: 'drogue' | 'main'; inflation: number /* 0..1 */; diameter: number; dir: Vec3 /* from rocket to canopy, unit */ };

/** One rigid body in flight. The intact rocket is body 0; spent stages and fragments get their own ids. */
export interface BodyState {
  id: number;
  kind: 'rocket' | 'spentStage' | 'fragment';
  /** indices into design.stages still attached, bottom first; [] for fragments */
  stages: number[];
  hasNose: boolean;
  /** world position of the body's AFT PLANE centre (its local origin): put the mesh here */
  origin: Vec3;
  cg: Vec3;
  quat: Quat;
  vel: Vec3;
  omega: Vec3;            // world frame, rad/s
  alive: boolean;         // false once destroyed
  landed: boolean;
  chute: ChuteState | null;
  radius: number; length: number;
}

export interface SimSnapshot {
  t: number;              // s since ignition command
  phase: 'pad' | 'rail' | 'boost' | 'coast' | 'descent' | 'landed' | 'destroyed';
  bodies: BodyState[];
  /** everything below describes body 0 */
  activeStage: number;
  altitude: number;       // above the launch point
  heightAboveGround: number;
  speed: number; verticalSpeed: number;
  mach: number;
  /** what an on-board accelerometer reads, in g (Earth g) */
  gLoad: number;
  acceleration: number;
  thrust: number; drag: number; lift: number; weight: number; mass: number;
  /** throttle-like 0..1 of peak thrust, for VFX */
  throttle: number;
  gimbal: [number, number];
  chamberPressure: number; ambientPressure: number;
  dynamicPressure: number; airDensity: number; soundSpeed: number; airTemperature: number;
  angleOfAttack: number;
  cg: number; cp: number; stability: number; cd: number;
  propellantFraction: number;   // of the active stage
  downrange: number;
  wind: Vec3;
  g: number;
  /** unit world vectors scaled by newtons, for drawing force arrows */
  forces: { thrust: Vec3; drag: Vec3; lift: Vec3; weight: Vec3 };
}

/** Columnar, sampled at `hz`. Every array has the same length. */
export interface Telemetry {
  hz: number;
  t: number[];
  altitude: number[]; speed: number[]; verticalSpeed: number[]; acceleration: number[]; gLoad: number[];
  mach: number[]; thrust: number[]; drag: number[]; mass: number[];
  dynamicPressure: number[]; airDensity: number[]; aoa: number[]; stability: number[]; cd: number[];
  /** position relative to the rail foot, and attitude, for the 3-D replay */
  x: number[]; y: number[]; z: number[];
  qx: number[]; qy: number[]; qz: number[]; qw: number[];
}

export interface FlightSummary {
  outcome: FlightOutcome;
  apogee: number; maxSpeed: number; maxMach: number; maxAccel: number; maxGLoad: number; maxQ: number;
  burnTime: number; timeToApogee: number; flightTime: number;
  railExitVelocity: number; landingSpeed: number;
  /** horizontal distance from pad to touchdown */
  drift: number;
  /** velocity budget, m/s: idealDeltaV = maxSpeed-ish + losses, integrated from telemetry */
  idealDeltaV: number; gravityLoss: number; dragLoss: number;
  payloadSurvived: boolean;
}

export interface FlightRecord {
  id: string;
  createdAt: number;
  design: RocketDesign;    // frozen copy
  launch: LaunchConfig;
  summary: FlightSummary;
  events: FlightEvent[];
  telemetry: Telemetry;
  missionId: string | null;
  notes: string;
}
