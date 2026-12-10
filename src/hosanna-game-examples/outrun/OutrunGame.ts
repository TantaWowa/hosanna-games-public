/* eslint-disable @hosanna-eslint/no-large-numeric-literals -- 0xRRGGBBAA color
 * constants intentionally exceed 2^31; they lower to roLongInteger on Roku and
 * the values must stay bit-exact (repo color convention, never ARGB). */
const WORLD_WIDTH = 1920;
const WORLD_HEIGHT = 1080;
const ROAD_SLICE_COUNT = 32;
const MAX_ROADSIDE_PROPS = 10;
const MAX_TRAFFIC_CARS = 6;

export const OUTRUN_WORLD_WIDTH = WORLD_WIDTH;
export const OUTRUN_WORLD_HEIGHT = WORLD_HEIGHT;
export const OUTRUN_ROAD_SLICE_COUNT = ROAD_SLICE_COUNT;
export const OUTRUN_MAX_ROADSIDE_PROPS = MAX_ROADSIDE_PROPS;
export const OUTRUN_MAX_TRAFFIC_CARS = MAX_TRAFFIC_CARS;

// Numeric hill/curve kinds: integer compares per slice per frame instead of
// string compares (same style as the numeric `theme` field).
export const HILL_FLAT = 0;
export const HILL_UPHILL = 1;
export const HILL_DOWNHILL = 2;
export const HILL_CREST = 3;
export const CURVE_STRAIGHT = 0;
export const CURVE_MEDIUM_LEFT = 1;
export const CURVE_SHARP_LEFT = 2;
export const CURVE_MEDIUM_RIGHT = 3;
export const CURVE_SHARP_RIGHT = 4;

// Snapshot color palette, 0xRRGGBBAA. Numbers flow straight to DrawRect —
// no per-frame string-keyed color-cache lookups in the renderer.
const COLOR_ROAD_BRIGHT_A = 0x515761ff;
const COLOR_ROAD_BRIGHT_B = 0x464b55ff;
const COLOR_ROAD_A = 0x3f444dff;
const COLOR_ROAD_B = 0x343942ff;
const COLOR_GRASS_DOWNHILL_A = 0x347c33ff;
const COLOR_GRASS_DOWNHILL_B = 0x2b6c31ff;
const COLOR_GRASS_A = 0x4fb047ff;
const COLOR_GRASS_B = 0x3d963dff;
const COLOR_SHOULDER_BRIGHT_A = 0xeadfbfff;
const COLOR_SHOULDER_BRIGHT_B = 0xd2c7a6ff;
const COLOR_SHOULDER_A = 0xd8d0b0ff;
const COLOR_SHOULDER_B = 0xbeb492ff;
const COLOR_RUMBLE_A = 0xe64b4bff;
const COLOR_RUMBLE_B = 0xf4f4f4ff;
const COLOR_EDGE_BRIGHT = 0xf8f1d6ff;
const COLOR_EDGE = 0x9b9278ff;
const COLOR_LANE_DOWNHILL = 0xcbd5e1ff;
const COLOR_LANE = 0xfff4b8ff;
const COLOR_HIGHLIGHT_BRIGHT = 0x6d7480ff;
const COLOR_HIGHLIGHT = 0x555c67ff;
const COLOR_SHADOW_DOWNHILL = 0x242832ff;
const COLOR_SHADOW = 0x2d323bff;
const COLOR_PROP_COLUMN = 0xb8b2a6ff;
const COLOR_PROP_COLUMN_ACCENT = 0x6f6a60ff;
const COLOR_PROP_TREE = 0x1f6e2aff;
const COLOR_PROP_TREE_ACCENT = 0x754622ff;
/** Traffic paint jobs (fallback tints when the sprite sheet is unavailable). */
const TRAFFIC_COLORS = [0x36c7e8ff, 0xf2d34fff, 0xe95f43ff, 0xf5f5f5ff];
/** Same-direction traffic cruise speeds, display mph; converted once at construction. */
const TRAFFIC_SPEED_PATTERN_MPH = [42, 68, 90, 30];

export interface OutrunInputState {
  left: boolean;
  right: boolean;
  accelerate: boolean;
  brake: boolean;
  restart: boolean;
}

/** One-shot audio cues emitted by the sim; the controller maps them to sfx. */
export type OutrunSound = 'bump' | 'skid' | 'crash' | 'turbo' | 'checkpoint' | 'gameover';

export interface OutrunRoadSliceSnapshot {
  index: number;
  /** World track-segment index this slice projects. Stable as the road
   * scrolls, so the renderer can anchor structures (tunnel arches) to it. */
  segmentIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  /** 0..1: how far the left (oncoming) side is squeezed out of this slice. */
  narrow: number;
  /** Visual theme of this slice: 0 forest, 1 columns, 2 tunnel. */
  theme: number;
  curveAmount: number;
  /** CURVE_* numeric kind (0 straight … 4 sharpRight). */
  curveKind: number;
  hillAmount: number;
  /** HILL_* numeric kind (0 flat, 1 uphill, 2 downhill, 3 crest). */
  hillKind: number;
  /** Shared, immutable color set for this slice (see OutrunSlicePalette). */
  palette: OutrunSlicePalette;
}

/** Precomputed per-slice color set, keyed by band × isHillBright × isDownhill.
 * Built once at construction so projectRoad assigns a single palette REFERENCE
 * per slice instead of evaluating nested ternary color picks (or copying eight
 * color fields) every slice every frame. Instances are shared and must never
 * be mutated by consumers. */
export interface OutrunSlicePalette {
  roadColor: number;
  grassColor: number;
  shoulderColor: number;
  rumbleColor: number;
  edgeColor: number;
  laneColor: number;
  highlightColor: number;
  shadowColor: number;
}

export interface OutrunTrafficSnapshot {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** 0xRRGGBBAA fallback tint. */
  color: number;
  laneX: number;
  depth: number;
  /** Stable sprite-variant index (0..3) so the renderer can pick a car skin. */
  variant: number;
}

export interface OutrunRoadsidePropSnapshot {
  id: string;
  kind: 'tree' | 'column';
  side: -1 | 1;
  x: number;
  y: number;
  width: number;
  height: number;
  /** 0xRRGGBBAA body/accent tints. */
  color: number;
  accentColor: number;
  depth: number;
}

export interface OutrunPickupSnapshot {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  laneX: number;
}

export interface OutrunGateSnapshot {
  visible: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
}

export interface OutrunPlayerSnapshot {
  x: number;
  y: number;
  width: number;
  height: number;
  roadX: number;
  lean: -1 | 0 | 1;
  /** Smoothed steering wheel position in -1..1; eases toward the held steer
   * direction and snaps back to 0 when steering is released. */
  wheelAngle: number;
  isInvulnerable: boolean;
}

export interface OutrunSnapshot {
  road: OutrunRoadSliceSnapshot[];
  traffic: OutrunTrafficSnapshot[];
  props: OutrunRoadsidePropSnapshot[];
  pickups: OutrunPickupSnapshot[];
  player: OutrunPlayerSnapshot;
  /** Overhead checkpoint gate projected onto the road (visible=false if none). */
  checkpointGate: OutrunGateSnapshot;
  /** 0..1 how enclosed the near view is by a tunnel (0 = open road). */
  tunnelDepth: number;
  /** Countdown to the next checkpoint, in ms. */
  timeRemainingMs: number;
  /** 0..1 position across the full 5-stage track loop. */
  progress: number;
  /** 0..1 windshield-crack intensity after a head-on crash (0 = none). */
  crashEffect: number;
  /** 1→0 countdown of the stage-complete celebration (0 = no celebration).
   * Set to 1 when a checkpoint/stage boundary is crossed; the renderer keys
   * the STAGE COMPLETE banner and fireworks off it. */
  stageCelebration: number;
  isTurbo: boolean;
  /** Stacked nitro level 0..3 (0 = not boosting); each level lifts the MPH cap. */
  turboLevel: number;
  speed: number;
  score: number;
  /** 1-based difficulty level, advancing as the track progresses. */
  level: number;
  distance: number;
  elapsedMs: number;
  message: string;
  isGameOver: boolean;
  /** Sound-event ring for this tick; only the first soundEventCount entries are valid. */
  soundEvents: OutrunSound[];
  soundEventCount: number;
}

interface TrackSegment {
  curve: number;
  hill: number;
  band: number;
  narrow: number;
  theme: number;
}

interface TrafficCar {
  /** Pre-generated slot id (traffic-0..5); slots are pooled and reused. */
  id: string;
  isActive: boolean;
  distance: number;
  speed: number;
  laneX: number;
  /** 0xRRGGBBAA fallback tint. */
  color: number;
  variant: number;
  sizeW: number;
  sizeH: number;
  hitLane: number;
}

interface TurboPickup {
  /** Pre-generated slot id (turbo-0..2); slots are pooled and reused. */
  id: string;
  isActive: boolean;
  distance: number;
  laneX: number;
}

const STEP_MS = 16;
const MAX_FRAME_STEPS = 5;
const SEGMENT_LENGTH = 120;
// Horizon sits ~62% down the screen (was 455) so the road reads lower and the
// first-person camera feels seated on it.
const ROAD_HORIZON_Y = 671;
const ROAD_BOTTOM_Y = 1088;
const MIN_ROAD_SLICE_HEIGHT = 7;
const START_SPEED = 420;
const MAX_SPEED = 860;
const DISPLAY_MAX_MPH = 130;
const SPEED_ACCELERATION = 520;
const BRAKE_DECELERATION = 1180;
// Difficulty progression: the track is TRACK_LEVELS blocks of LEVEL_SEGMENTS
// segments each; the loop restarts at level 1 when the track wraps.
const TRACK_LEVELS = 5;
// ~35s of driving per level at cruise speed, ~17s flat out.
const LEVEL_SEGMENTS = 480;
const LEVEL_MESSAGE_MS = 2400;
// Checkpoints: one per level boundary, each adds time to the countdown.
const START_TIME_MS = 60000;
const CHECKPOINT_BONUS_MS = 60000;
const MAX_TIME_MS = 99000;
// STAGE COMPLETE banner + fireworks run this long after a checkpoint.
const STAGE_CELEBRATION_MS = 3000;
// Nitro boost STACKS: grab a pickup to burst past the 130 mph base cap, and grab
// another while still boosting to bump the level (max 3). Each level is a higher
// multiple of MAX_SPEED, so the top speed — and the displayed MPH — climbs with
// every stack instead of leveling at 130. Level 1 matches the old single burst.
const TURBO_LEVEL_MULTIPLIERS = [1.45, 1.7, 1.95];
const TURBO_MAX_LEVEL = TURBO_LEVEL_MULTIPLIERS.length;
const TURBO_TOP_SPEED = MAX_SPEED * TURBO_LEVEL_MULTIPLIERS[TURBO_MAX_LEVEL - 1];
const TURBO_DURATION_MS = 4200;
// How fast (internal units/s) speed climbs toward the active level's top speed,
// so a boost visibly ramps the MPH up rather than snapping to it.
const TURBO_ACCEL = 1500;
const MAX_TURBO_PICKUPS = 3;
// Head-on (oncoming lane) collisions: windshield cracks, the car limps back
// to the right side over a few seconds while control is locked.
const BIG_CRASH_DURATION_MS = 3200;
const BIG_CRASH_RECOVERY_ROAD_X = 0.5;
const BIG_CRASH_RECOVERY_RATE = 0.55;
const BIG_CRASH_SPEED = 240;
// Same-direction (rear-end) contact is a gentle glancing knock: it sheds only
// a sliver of speed, and the bounce below shoves you clear of the struck car so
// you keep rolling — you are NEVER pinned to its slow pace. Only oncoming
// head-ons keep the heavy crash (that path is left totally unchanged).
// 0.95 = shed just 5% of speed on the contact frame (was 0.88 / a 12% loss).
const REAR_END_SPEED_FACTOR = 0.95;
// Floor the post-bump speed high enough that the dip reads as a light tap, not
// a stall — the car keeps rolling briskly out of a rear-end.
const REAR_END_MIN_SPEED = 380;
// Rear-end bump: the car is knocked toward the right shoulder off the struck
// car's tail with a decaying lateral impulse (road-units/s and units/s^2).
// Combined with the hard block below, traffic is still solid — you bounce off,
// never drive through. Total lateral displacement is impulse^2 / (2 * decay)
// ~= 0.31 road units, LARGER than the widest same-direction hit window
// (~0.22, lorry) so the bounce carries you clear of the struck car's lane in a
// fraction of a second — the solidity clamp releases immediately and you are
// never held at the slow car's speed. The push is always toward +x (the
// shoulder, see detectTrafficCollision), never across the median, so a
// rear-end can never fling you into oncoming traffic.
const TRAFFIC_BOUNCE_IMPULSE = 1.8;
const TRAFFIC_BOUNCE_DECAY = 5.2;
// A rear-end bump needs a real closing speed (internal units, ~6 mph). Below
// this it's blockBehindTraffic holding the player in a tailgate, not an
// impact — throttle creep against the clamp must not re-fire the bump every
// time the invulnerability window expires.
const REAR_END_MIN_CLOSING_SPEED = 40;
// Bounded sound ring: worst case is bump+skid plus a checkpoint on one tick.
const MAX_SOUND_EVENTS = 6;
const NARROW_PUSH_RATE = 1.6;
// How far the camera pans toward the narrowed road's centre (road units) so
// the vacated oncoming side shows as grass instead of scrolling off-screen.
const NARROW_VIEW_SHIFT = 0.42;
const STEER_SPEED = 1.55;
const WHEEL_TURN_SPEED = 5.2;
const WHEEL_RETURN_SPEED = 3.6;
const COLLISIONS_ENABLED = true;
// Doubled from 2: the world moves twice as fast at the same displayed mph.
const WORLD_SPEED_MULTIPLIER = 4;
const CRASH_INVULNERABLE_MS = 900;
const CRASH_MESSAGE_MS = 700;
const PLAYER_Y = 850;
const PLAYER_WIDTH = 192;
const PLAYER_HEIGHT = 168;
// Traffic is visible almost to the horizon for early warning.
const TRAFFIC_VISIBLE_DISTANCE = 30 * SEGMENT_LENGTH;
// Divided highway: road x spans -1..1 with the median at 0. The player drives
// on the right side; lanes are centered at +-0.28 (inner) and +-0.72 (outer).
const PLAYER_START_ROAD_X = 0.72;
const STEER_RATE = 1.7;
const SAME_DIRECTION_LANES = [0.28, 0.72];
const ONCOMING_LANES = [-0.28, -0.72];

const NO_INPUT: OutrunInputState = {
  left: false,
  right: false,
  accelerate: false,
  brake: false,
  restart: false,
};

export class OutrunGame {
  private readonly track: TrackSegment[] = this.createTrack();
  private accumulatedMs = 0;
  private elapsedMs = 0;
  private distance = 0;
  private speed = START_SPEED;
  private playerRoadX = PLAYER_START_ROAD_X;
  private steerVelocity = 0;
  private wheelAngle = 0;
  /** Fixed pool of MAX_TRAFFIC_CARS sim cars; inactive slots are reused on spawn. */
  private readonly traffic: TrafficCar[] = [];
  private trafficId = 0;
  private nextTrafficDistance = 2400;
  private invulnerableUntilMs = 0;
  private crashMessageUntilMs = 0;
  private stageCelebrationUntilMs = 0;
  private currentLevel = 0;
  private levelMessage = '';
  private levelMessageUntilMs = 0;
  private timeRemainingMs = START_TIME_MS;
  private nextCheckpointDistance = LEVEL_SEGMENTS * SEGMENT_LENGTH;
  private turboUntilMs = 0;
  /** Stacked nitro level 0..TURBO_MAX_LEVEL; 0 when not boosting. */
  private turboLevel = 0;
  private preTurboSpeed = START_SPEED;
  /** Fixed pool of MAX_TURBO_PICKUPS pickups; inactive slots are reused on spawn. */
  private readonly pickups: TurboPickup[] = [];
  private pickupId = 0;
  private nextPickupDistance = 2600;
  private bigCrashUntilMs = 0;
  private gameOverMessage = '';
  private gameOver = false;
  /** Decaying lateral kick (road-units/s) from bouncing off a traffic car. */
  private bounceVelocity = 0;
  /** Pre-allocated sound ring; soundEventCount marks the valid prefix. */
  private readonly soundEvents: OutrunSound[] = [];
  private soundEventCount = 0;
  /**
   * Pre-allocated projection pools mutated in place every frame — the old
   * projectors allocated ~45 objects per frame (32 road slices, traffic,
   * props, player, snapshot). tick()/getRenderSnapshot() expose these live;
   * getSnapshot() returns a detached deep copy for tests/serialization.
   */
  /** Scratch buffer for per-slice curve offsets, filled near-to-far each frame. */
  private readonly curveOffsets: number[] = [];
  /** Preallocated edge-Y buffer (ROAD_SLICE_COUNT + 1), written by index each
   * frame by projectRoadEdges — avoids a per-frame array + 33 pushes. */
  private readonly roadEdges: number[] = [];
  /** Precomputed slice palettes (change 4): 8 combinations of
   * band(0/1) × isHillBright × isDownhill, built once at construction so the
   * per-slice loop copies fields from a picked palette instead of running
   * nested ternary color selections every slice every frame. */
  private readonly slicePalettes: OutrunSlicePalette[] = [];
  private readonly roadSlicePool: OutrunRoadSliceSnapshot[] = [];
  private readonly trafficPool: OutrunTrafficSnapshot[] = [];
  private readonly trafficView: OutrunTrafficSnapshot[] = [];
  private readonly propPool: OutrunRoadsidePropSnapshot[] = [];
  private readonly propView: OutrunRoadsidePropSnapshot[] = [];
  private readonly pickupPool: OutrunPickupSnapshot[] = [];
  private readonly pickupView: OutrunPickupSnapshot[] = [];
  private readonly gateSnapshot: OutrunGateSnapshot = { visible: false, x: 0, y: 0, width: 0, height: 0, depth: 0 };
  private readonly playerSnapshot: OutrunPlayerSnapshot = {
    x: 0,
    y: PLAYER_Y,
    width: PLAYER_WIDTH,
    height: PLAYER_HEIGHT,
    roadX: 0,
    lean: 0,
    wheelAngle: 0,
    isInvulnerable: false,
  };
  private readonly snapshot: OutrunSnapshot;
  /** TRAFFIC_SPEED_PATTERN_MPH converted to world units once at construction. */
  private readonly trafficSpeedPattern: number[] = [];

  constructor() {
    // Build the 8 slice palettes once. Index encodes
    // band * 4 + (isHillBright ? 2 : 0) + (isDownhill ? 1 : 0). Each field uses
    // the exact same selection the per-slice ternaries used, so output is
    // bit-identical; the per-slice loop just picks a palette reference.
    for (let paletteIndex = 0; paletteIndex < 8; paletteIndex++) {
      const band = paletteIndex >= 4 ? 1 : 0;
      const isHillBright = (paletteIndex & 2) !== 0;
      const isDownhill = (paletteIndex & 1) !== 0;
      this.slicePalettes.push({
        roadColor: isHillBright ? (band === 0 ? COLOR_ROAD_BRIGHT_A : COLOR_ROAD_BRIGHT_B) : (band === 0 ? COLOR_ROAD_A : COLOR_ROAD_B),
        grassColor: isDownhill ? (band === 0 ? COLOR_GRASS_DOWNHILL_A : COLOR_GRASS_DOWNHILL_B) : (band === 0 ? COLOR_GRASS_A : COLOR_GRASS_B),
        shoulderColor: isHillBright ? (band === 0 ? COLOR_SHOULDER_BRIGHT_A : COLOR_SHOULDER_BRIGHT_B) : (band === 0 ? COLOR_SHOULDER_A : COLOR_SHOULDER_B),
        rumbleColor: band === 0 ? COLOR_RUMBLE_A : COLOR_RUMBLE_B,
        edgeColor: isHillBright ? COLOR_EDGE_BRIGHT : COLOR_EDGE,
        laneColor: isDownhill ? COLOR_LANE_DOWNHILL : COLOR_LANE,
        highlightColor: isHillBright ? COLOR_HIGHLIGHT_BRIGHT : COLOR_HIGHLIGHT,
        shadowColor: isDownhill ? COLOR_SHADOW_DOWNHILL : COLOR_SHADOW,
      });
    }
    for (let i = 0; i <= ROAD_SLICE_COUNT; i++) {
      this.roadEdges.push(0);
    }
    for (let i = 0; i < ROAD_SLICE_COUNT; i++) {
      this.curveOffsets.push(0);
      this.roadSlicePool.push({
        index: i, segmentIndex: 0, x: 0, y: 0, width: 0, height: 0, depth: 0, narrow: 0, theme: 0,
        curveAmount: 0, curveKind: CURVE_STRAIGHT, hillAmount: 0, hillKind: HILL_FLAT,
        palette: this.slicePalettes[0],
      });
    }
    for (let i = 0; i < MAX_TRAFFIC_CARS; i++) {
      this.trafficPool.push({ id: '', x: 0, y: 0, width: 0, height: 0, color: 0, laneX: 0, depth: 0, variant: 0 });
      this.traffic.push({
        id: `traffic-${i}`, isActive: false, distance: 0, speed: 0, laneX: 0,
        color: 0, variant: 0, sizeW: 1, sizeH: 1, hitLane: 0.25,
      });
    }
    for (let i = 0; i < MAX_ROADSIDE_PROPS; i++) {
      // Stable pool-slot id (change 6). Nothing reads prop.id per frame — the
      // controller keys props by array position — so a fixed id here avoids
      // building a `prop-${segmentIndex}` string per prop per frame.
      this.propPool.push({ id: `prop-${i}`, kind: 'tree', side: 1, x: 0, y: 0, width: 0, height: 0, color: 0, accentColor: 0, depth: 0 });
    }
    for (let i = 0; i < MAX_TURBO_PICKUPS; i++) {
      this.pickupPool.push({ id: '', x: 0, y: 0, width: 0, height: 0, depth: 0, laneX: 0 });
      this.pickups.push({ id: `turbo-${i}`, isActive: false, distance: 0, laneX: 0 });
    }
    for (let i = 0; i < TRAFFIC_SPEED_PATTERN_MPH.length; i++) {
      this.trafficSpeedPattern.push(this.fromDisplayMph(TRAFFIC_SPEED_PATTERN_MPH[i]));
    }
    for (let i = 0; i < MAX_SOUND_EVENTS; i++) {
      this.soundEvents.push('bump');
    }
    this.snapshot = {
      road: this.roadSlicePool,
      traffic: this.trafficView,
      props: this.propView,
      pickups: this.pickupView,
      player: this.playerSnapshot,
      checkpointGate: this.gateSnapshot,
      tunnelDepth: 0,
      timeRemainingMs: START_TIME_MS,
      progress: 0,
      crashEffect: 0,
      stageCelebration: 0,
      isTurbo: false,
      turboLevel: 0,
      speed: 0,
      score: 0,
      level: 1,
      distance: 0,
      elapsedMs: 0,
      message: '',
      isGameOver: false,
      soundEvents: this.soundEvents,
      soundEventCount: 0,
    };
    this.reset();
  }

  reset(): void {
    this.accumulatedMs = 0;
    this.elapsedMs = 0;
    this.distance = 0;
    this.speed = START_SPEED;
    this.playerRoadX = PLAYER_START_ROAD_X;
    this.steerVelocity = 0;
    this.wheelAngle = 0;
    for (let i = 0; i < this.traffic.length; i++) {
      this.traffic[i].isActive = false;
    }
    this.trafficId = 0;
    this.nextTrafficDistance = 2400;
    this.invulnerableUntilMs = 0;
    this.crashMessageUntilMs = 0;
    this.stageCelebrationUntilMs = 0;
    this.currentLevel = 0;
    this.levelMessage = '';
    this.levelMessageUntilMs = 0;
    this.timeRemainingMs = START_TIME_MS;
    this.nextCheckpointDistance = LEVEL_SEGMENTS * SEGMENT_LENGTH;
    this.turboUntilMs = 0;
    this.turboLevel = 0;
    this.preTurboSpeed = START_SPEED;
    for (let i = 0; i < this.pickups.length; i++) {
      this.pickups[i].isActive = false;
    }
    this.pickupId = 0;
    this.nextPickupDistance = 2600;
    this.bigCrashUntilMs = 0;
    this.gameOverMessage = '';
    this.gameOver = false;
    this.bounceVelocity = 0;
    this.soundEventCount = 0;
  }

  tick(deltaMs: number, input: OutrunInputState = NO_INPUT): OutrunSnapshot {
    // Sound events describe THIS tick only; the ring restarts every call.
    this.soundEventCount = 0;
    if (input.restart && this.gameOver) {
      this.reset();
      return this.buildSnapshot();
    }
    this.advance(deltaMs, input);
    return this.buildSnapshot();
  }

  /** Deep-copied view for tests/serialization; the render path uses the
   * reused snapshot from tick()/getRenderSnapshot() instead. */
  getSnapshot(): OutrunSnapshot {
    const live = this.buildSnapshot();
    return {
      ...live,
      road: live.road.map((slice) => ({ ...slice })),
      traffic: live.traffic.map((car) => ({ ...car })),
      props: live.props.map((prop) => ({ ...prop })),
      pickups: live.pickups.map((pickup) => ({ ...pickup })),
      checkpointGate: { ...live.checkpointGate },
      player: { ...live.player },
      soundEvents: live.soundEvents.slice(),
    };
  }

  getRenderSnapshot(): OutrunSnapshot {
    return this.buildSnapshot();
  }

  private buildSnapshot(): OutrunSnapshot {
    const road = this.projectRoad();
    this.projectTraffic(road);
    this.projectRoadsideProps(road);
    this.projectPickups(road);
    this.projectCheckpointGate(road);
    this.updatePlayerSnapshot();
    const snapshot = this.snapshot;
    // Tunnel enclosure = fraction of the nearest slices flagged as tunnel.
    let tunnelCount = 0;
    for (let i = road.length - 8; i < road.length; i++) {
      if (i >= 0 && road[i].theme === 2) {
        tunnelCount++;
      }
    }
    snapshot.tunnelDepth = tunnelCount / 8;
    snapshot.timeRemainingMs = this.timeRemainingMs;
    snapshot.progress = (this.distance % (this.track.length * SEGMENT_LENGTH)) / (this.track.length * SEGMENT_LENGTH);
    snapshot.crashEffect = this.clamp((this.bigCrashUntilMs - this.elapsedMs) / BIG_CRASH_DURATION_MS, 0, 1);
    snapshot.stageCelebration = this.clamp((this.stageCelebrationUntilMs - this.elapsedMs) / STAGE_CELEBRATION_MS, 0, 1);
    snapshot.isTurbo = this.elapsedMs < this.turboUntilMs;
    snapshot.turboLevel = this.turboLevel;
    snapshot.speed = this.toDisplayMph(this.speed);
    snapshot.score = Math.floor(this.distance / 10);
    snapshot.level = this.currentLevel + 1;
    snapshot.distance = Math.floor(this.distance);
    snapshot.elapsedMs = this.elapsedMs;
    snapshot.message = this.getMessage();
    snapshot.isGameOver = this.gameOver;
    snapshot.soundEventCount = this.soundEventCount;
    return snapshot;
  }

  private emitSound(sound: OutrunSound): void {
    if (this.soundEventCount < MAX_SOUND_EVENTS) {
      this.soundEvents[this.soundEventCount] = sound;
      this.soundEventCount++;
    }
  }

  private advance(deltaMs: number, input: OutrunInputState): void {
    if (this.gameOver) {
      return;
    }
    this.accumulatedMs += Math.min(Math.max(deltaMs, 0), 80);
    let steps = 0;
    while (this.accumulatedMs >= STEP_MS && steps < MAX_FRAME_STEPS) {
      this.step(STEP_MS / 1000, input, STEP_MS);
      this.accumulatedMs -= STEP_MS;
      steps++;
    }
  }

  private step(dt: number, input: OutrunInputState, stepMs: number): void {
    this.elapsedMs += stepMs;

    // Checkpoint countdown: run out of time and the run ends.
    this.timeRemainingMs -= stepMs;
    if (this.timeRemainingMs <= 0) {
      this.timeRemainingMs = 0;
      this.gameOver = true;
      this.gameOverMessage = 'TIME UP - OK TO RESTART';
      this.emitSound('gameover');
      return;
    }

    const turboActive = this.elapsedMs < this.turboUntilMs;
    const bigCrashActive = this.elapsedMs < this.bigCrashUntilMs;
    if (turboActive) {
      // Climb toward the current stack level's top speed so the MPH visibly
      // ramps up as boosts stack, instead of snapping to a fixed turbo speed.
      const target = this.turboTargetSpeed();
      if (this.speed < target) {
        this.speed = Math.min(target, this.speed + TURBO_ACCEL * dt);
      } else {
        this.speed = target;
      }
    } else {
      if (this.turboLevel > 0) {
        // Boost expired: drop the stack and settle back to the pre-boost speed.
        this.turboLevel = 0;
        this.speed = this.preTurboSpeed;
      }
      if (!bigCrashActive) {
        if (input.brake) {
          this.speed -= BRAKE_DECELERATION * dt;
        } else if (input.accelerate) {
          this.speed += SPEED_ACCELERATION * dt;
        }
      }
      this.speed = this.clamp(this.speed, 0, MAX_SPEED);
    }

    // Free-position steering: hold to slide across the road at a constant
    // rate, release to hold the current x offset exactly — no snapping, no
    // auto-centering, no drift. During big-crash recovery the wheel is dead
    // and the car eases itself back into the right-side driving lane.
    const steer = bigCrashActive ? 0 : (input.right ? 1 : 0) - (input.left ? 1 : 0);
    this.steerVelocity = steer * STEER_SPEED;
    if (steer === 0) {
      this.wheelAngle = this.approachZero(this.wheelAngle, WHEEL_RETURN_SPEED * dt);
    } else {
      this.wheelAngle = this.clamp(this.wheelAngle + steer * WHEEL_TURN_SPEED * dt, -1, 1);
    }
    if (bigCrashActive) {
      const recoverDelta = BIG_CRASH_RECOVERY_ROAD_X - this.playerRoadX;
      const recoverStep = BIG_CRASH_RECOVERY_RATE * dt;
      if (recoverDelta > recoverStep) {
        this.playerRoadX += recoverStep;
      } else if (recoverDelta < -recoverStep) {
        this.playerRoadX -= recoverStep;
      } else {
        this.playerRoadX = BIG_CRASH_RECOVERY_ROAD_X;
      }
    } else {
      this.playerRoadX = this.clamp(this.playerRoadX + steer * STEER_RATE * dt, -1.2, 1.2);
    }
    // Bounce-off from a traffic bump: a decaying lateral impulse away from
    // the struck car, applied on top of (and steerable against) normal input.
    if (this.bounceVelocity !== 0) {
      this.playerRoadX = this.clamp(this.playerRoadX + this.bounceVelocity * dt, -1.2, 1.2);
      this.bounceVelocity = this.approachZero(this.bounceVelocity, TRAFFIC_BOUNCE_DECAY * dt);
    }
    // Narrow sections squeeze out the left side: nudge the player right.
    const narrowNow = this.track[Math.floor(this.distance / SEGMENT_LENGTH) % this.track.length].narrow;
    const minRoadX = -1.2 + narrowNow * 1.26;
    if (this.playerRoadX < minRoadX) {
      this.playerRoadX = Math.min(minRoadX, this.playerRoadX + NARROW_PUSH_RATE * dt);
    }

    // Solidity clamp BEFORE integrating distance: while touching a
    // same-direction car the player cannot out-pace it, so throttle input
    // can never creep the car through the contact box between frames. The
    // pre-clamp speed is what the collision check compares against — it is
    // the true approach speed of an impact the clamp is about to absorb.
    const speedBeforeBlock = this.speed;
    this.blockBehindTraffic();
    this.distance += this.speed * dt * WORLD_SPEED_MULTIPLIER;
    const level = Math.floor((Math.floor(this.distance / SEGMENT_LENGTH) % this.track.length) / LEVEL_SEGMENTS) % TRACK_LEVELS;
    if (level !== this.currentLevel) {
      this.currentLevel = level;
      this.levelMessage = `LEVEL ${level + 1}`;
      this.levelMessageUntilMs = this.elapsedMs + LEVEL_MESSAGE_MS;
    }
    if (this.distance >= this.nextCheckpointDistance) {
      this.nextCheckpointDistance += LEVEL_SEGMENTS * SEGMENT_LENGTH;
      this.timeRemainingMs = Math.min(MAX_TIME_MS, this.timeRemainingMs + CHECKPOINT_BONUS_MS);
      this.levelMessage = 'CHECKPOINT +60s';
      this.levelMessageUntilMs = this.elapsedMs + LEVEL_MESSAGE_MS;
      this.stageCelebrationUntilMs = this.elapsedMs + STAGE_CELEBRATION_MS;
      this.emitSound('checkpoint');
    }
    this.updatePickups();
    this.updateTraffic(dt);
    this.detectTrafficCollision(speedBeforeBlock);
  }

  private updatePickups(): void {
    let freeSlot: TurboPickup | undefined;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pickup = this.pickups[i];
      if (!pickup.isActive) {
        freeSlot = pickup;
        continue;
      }
      const relativeDistance = pickup.distance - this.distance;
      if (relativeDistance < -80) {
        pickup.isActive = false;
        freeSlot = pickup;
        continue;
      }
      // Generous nitro grab window: a wide lane tolerance plus a long
      // longitudinal reach (comfortably more than one full-speed step) so a
      // boost is easy to scoop up even at turbo pace and from either lane.
      if (relativeDistance >= -60 && relativeDistance <= 140 && Math.abs(pickup.laneX - this.playerRoadX) < 0.42) {
        if (this.elapsedMs >= this.turboUntilMs) {
          // Fresh boost: remember the cruising speed to settle back to, start at level 1.
          this.preTurboSpeed = this.speed;
          this.turboLevel = 1;
        } else if (this.turboLevel < TURBO_MAX_LEVEL) {
          // Stacked onto an active boost: bump the level so the top speed climbs.
          this.turboLevel++;
        }
        this.turboUntilMs = this.elapsedMs + TURBO_DURATION_MS;
        pickup.isActive = false;
        freeSlot = pickup;
        this.emitSound('turbo');
      }
    }
    if (freeSlot && this.distance >= this.nextPickupDistance) {
      const id = this.pickupId;
      this.pickupId += 1;
      freeSlot.isActive = true;
      freeSlot.distance = this.distance + TRAFFIC_VISIBLE_DISTANCE * 0.9;
      freeSlot.laneX = SAME_DIRECTION_LANES[id % SAME_DIRECTION_LANES.length];
      this.nextPickupDistance = this.distance + 4600 + (id % 3) * 900;
    }
  }

  private projectRoad(): OutrunRoadSliceSnapshot[] {
    const slices = this.roadSlicePool;
    const baseSegment = Math.floor(this.distance / SEGMENT_LENGTH);
    const segmentOffset = (this.distance % SEGMENT_LENGTH) / SEGMENT_LENGTH;
    const edgeY = this.projectRoadEdges(baseSegment, segmentOffset);

    // change 2: hoist module constants + this.track/length/playerRoadX and the
    // curveOffsets/slicePalettes fields to locals so each is one accessor call
    // per frame rather than per slice.
    const sliceCount = ROAD_SLICE_COUNT;
    const worldWidth = WORLD_WIDTH;
    const worldHeight = WORLD_HEIGHT;
    const horizonY = ROAD_HORIZON_Y;
    const minSliceHeight = MIN_ROAD_SLICE_HEIGHT;
    const narrowViewShift = NARROW_VIEW_SHIFT;
    // Hoist the HILL_*/CURVE_* numeric kinds so the per-slice classification
    // chains reference locals, not per-branch module-accessor calls.
    const hillFlat = HILL_FLAT;
    const hillUphill = HILL_UPHILL;
    const hillDownhill = HILL_DOWNHILL;
    const hillCrest = HILL_CREST;
    const curveStraight = CURVE_STRAIGHT;
    const curveMediumLeft = CURVE_MEDIUM_LEFT;
    const curveSharpLeft = CURVE_SHARP_LEFT;
    const curveMediumRight = CURVE_MEDIUM_RIGHT;
    const curveSharpRight = CURVE_SHARP_RIGHT;
    const track = this.track;
    const trackLength = track.length;
    const curveOffsets = this.curveOffsets;
    const palettes = this.slicePalettes;
    const playerRoadX = this.playerRoadX;
    const halfWorldWidth = worldWidth / 2;
    const xMin = -worldWidth * 2.5;
    const xMax = worldWidth * 3.5;
    const widthMax = worldWidth * 3.8;

    // Accumulate curve from the car (near, high i) toward the horizon (i=0)
    // so bends grow with distance and the road under the car stays straight.
    let curveVelocity = 0;
    let curveOffset = 0;
    for (let i = sliceCount - 1; i >= 0; i--) {
      const distanceRatio = 1 - (i + 1) / sliceCount;
      const segment = track[(baseSegment + sliceCount - i) % trackLength];
      curveVelocity += segment.curve * (0.1 + distanceRatio * 0.55);
      curveOffset += curveVelocity;
      curveOffsets[i] = curveOffset;
    }

    for (let i = 0; i < sliceCount; i++) {
      const bottomDepth = (i + 1) / sliceCount;
      const segment = track[(baseSegment + sliceCount - i) % trackLength];
      const nextSegment = track[(baseSegment + sliceCount - i + 1) % trackLength];
      const bottomScale = bottomDepth * bottomDepth;
      const width = 480 + bottomScale * 6480;
      // Lateral position scales with slice width: the near road shifts by half
      // its width per road unit while the vanishing point stays put, so lane
      // changes read as the car translating, not the road bending.
      // In narrow (single-lane) sections the camera pans right toward the
      // road's remaining centre so the removed oncoming side reads as grass on
      // screen rather than vanishing off the left edge.
      const frameAnchor = playerRoadX - segment.narrow * narrowViewShift;
      const x = halfWorldWidth - frameAnchor * width * 0.5 + curveOffsets[i];
      const yTop = edgeY[i];
      const yBottom = edgeY[i + 1];
      const heightRaw = yBottom - yTop + 2;
      const height = heightRaw > minSliceHeight ? heightRaw : minSliceHeight;
      const band = (segment.band + Math.floor(i / 2)) % 2;
      // change 5: inline clamp for curveAmount/hillAmount (range -1..1).
      let curveAmount = segment.curve / 6.5;
      if (curveAmount < -1) {
        curveAmount = -1;
      } else if (curveAmount > 1) {
        curveAmount = 1;
      }
      let hillAmount = (segment.hill * (1 - segmentOffset) + nextSegment.hill * segmentOffset) / 2.2;
      if (hillAmount < -1) {
        hillAmount = -1;
      } else if (hillAmount > 1) {
        hillAmount = 1;
      }
      // change 3: flat if/else if chains instead of nested ternaries.
      // paletteRow tracks isHillBright(2)/isDownhill(1) as we classify hillKind,
      // so the palette index needs no ternary (change 4).
      let hillKind: number;
      let paletteRow: number;
      if (hillAmount < -0.52) {
        hillKind = hillCrest;
        paletteRow = 2;
      } else if (hillAmount < -0.18) {
        hillKind = hillUphill;
        paletteRow = 2;
      } else if (hillAmount > 0.22) {
        hillKind = hillDownhill;
        paletteRow = 1;
      } else {
        hillKind = hillFlat;
        paletteRow = 0;
      }
      let curveKind: number;
      if (curveAmount < -0.66) {
        curveKind = curveSharpLeft;
      } else if (curveAmount < -0.3) {
        curveKind = curveMediumLeft;
      } else if (curveAmount > 0.66) {
        curveKind = curveSharpRight;
      } else if (curveAmount > 0.3) {
        curveKind = curveMediumRight;
      } else {
        curveKind = curveStraight;
      }

      const slice = slices[i];
      slice.segmentIndex = baseSegment + sliceCount - i;
      // change 5: inline clamps.
      let clampedX = x;
      if (clampedX < xMin) {
        clampedX = xMin;
      } else if (clampedX > xMax) {
        clampedX = xMax;
      }
      slice.x = clampedX;
      let clampedY = yTop;
      if (clampedY < horizonY) {
        clampedY = horizonY;
      } else if (clampedY > worldHeight) {
        clampedY = worldHeight;
      }
      slice.y = clampedY;
      let clampedWidth = width;
      if (clampedWidth < 24) {
        clampedWidth = 24;
      } else if (clampedWidth > widthMax) {
        clampedWidth = widthMax;
      }
      slice.width = clampedWidth;
      slice.height = height;
      slice.depth = bottomDepth;
      slice.narrow = segment.narrow;
      slice.theme = segment.theme;
      slice.curveAmount = curveAmount;
      slice.curveKind = curveKind;
      slice.hillAmount = hillAmount;
      slice.hillKind = hillKind;
      // Assign the precomputed palette by reference — one write instead of
      // eight per slice. Index encodes band × isHillBright × isDownhill;
      // paletteRow already holds the (isHillBright ? 2 : isDownhill ? 1 : 0) row.
      slice.palette = palettes[band * 4 + paletteRow];
    }

    return slices;
  }

  private projectRoadsideProps(road: OutrunRoadSliceSnapshot[]): OutrunRoadsidePropSnapshot[] {
    const props = this.propView;
    props.length = 0;
    const baseSegment = Math.floor(this.distance / SEGMENT_LENGTH);
    const start = 4 + (baseSegment % 3);
    // Depth is (i + 1) / road.length with ascending i, so the fill order is
    // already back-to-front — no sort needed.
    for (let i = start; i < road.length - 1 && props.length < MAX_ROADSIDE_PROPS; i++) {
      const slice = road[i];
      // Tunnel sections are lined by the aqueduct arch piers instead.
      if (slice.theme === 2) {
        continue;
      }
      const depth = (i + 1) / road.length;
      const scale = depth * depth;
      const side: -1 | 1 = props.length % 2 === 0 ? -1 : 1;
      // Tunnel (theme 2) and column (theme 1) sections line the road with
      // pillars instead of trees; pillars sit tighter to the tarmac.
      const isColumn = slice.theme !== 0;
      const width = isColumn ? 54 + scale * 190 : 70 + scale * 273;
      const height = isColumn ? 190 + scale * 720 : 154 + scale * 595;
      const roadEdgeX = slice.x + side * slice.width * 0.5;
      const edgeGap = isColumn ? 18 + scale * 120 : 58 + scale * 310;
      const x = roadEdgeX + side * edgeGap - (side < 0 ? width : 0);
      const y = slice.y + slice.height - height;
      const prop = this.propPool[props.length];
      // change 6: prop.id is set once at pool init (nothing reads it per frame);
      // building `prop-${segmentIndex}` here allocated a string per prop per frame.
      prop.kind = isColumn ? 'column' : 'tree';
      prop.side = side;
      prop.x = this.clamp(x, -240, WORLD_WIDTH + 240);
      // Tall props legitimately poke above the horizon line; only stop them
      // rising past where the tallest near-field one can reach.
      prop.y = this.clamp(y, ROAD_HORIZON_Y - 760, WORLD_HEIGHT);
      prop.width = width;
      prop.height = height;
      prop.color = isColumn ? COLOR_PROP_COLUMN : COLOR_PROP_TREE;
      prop.accentColor = isColumn ? COLOR_PROP_COLUMN_ACCENT : COLOR_PROP_TREE_ACCENT;
      prop.depth = depth;
      props.push(prop);
    }
    return props;
  }

  private projectTraffic(road: OutrunRoadSliceSnapshot[]): OutrunTrafficSnapshot[] {
    const projected = this.trafficView;
    projected.length = 0;
    for (let i = 0; i < this.traffic.length; i++) {
      const car = this.traffic[i];
      if (!car.isActive) {
        continue;
      }
      const relativeDistance = car.distance - this.distance;
      if (relativeDistance <= 0 || relativeDistance > TRAFFIC_VISIBLE_DISTANCE) {
        continue;
      }

      const depth = this.clamp(1 - relativeDistance / TRAFFIC_VISIBLE_DISTANCE, 0.05, 0.96);
      const sliceIndex = Math.min(road.length - 1, Math.max(0, Math.floor(depth * (road.length - 1))));
      const slice = road[sliceIndex];
      const scale = depth * depth;
      // Tiny at the horizon, full 3x size up close — distant traffic reads as
      // a dot long before it matters, giving plenty of warning. Per-vehicle
      // size factors make lorries loom and bikes stay slim.
      const width = (30 + scale * 522) * car.sizeW;
      const height = (20 + scale * 382) * car.sizeH;
      // laneX is in road units (road half-width = 1), same mapping as the
      // player and the painted lane lines, so cars sit centered in lanes.
      const x = slice.x + car.laneX * slice.width * 0.5 - width / 2;
      const y = slice.y + slice.height - height - 3;
      const entry = this.trafficPool[projected.length];
      entry.id = car.id;
      entry.x = this.clamp(x, -1600, WORLD_WIDTH + 1600);
      // Near cars are tall enough that their roofs rise above the horizon.
      entry.y = this.clamp(y, ROAD_HORIZON_Y - 420, WORLD_HEIGHT);
      entry.width = width;
      entry.height = height;
      entry.color = car.color;
      entry.laneX = car.laneX;
      entry.depth = depth;
      entry.variant = car.variant;
      // Insertion sort keeps back-to-front order without a comparator
      // closure or splice allocation; at most MAX_TRAFFIC_CARS entries.
      projected.push(entry);
      let j = projected.length - 1;
      while (j > 0 && projected[j - 1].depth > projected[j].depth) {
        const swap = projected[j - 1];
        projected[j - 1] = projected[j];
        projected[j] = swap;
        j--;
      }
    }
    return projected;
  }

  private updateTraffic(dt: number): void {
    // Advance active cars; cull passed vehicles, and oncoming ones whose lane
    // a narrow section has squeezed out from under them.
    let freeSlot: TrafficCar | undefined;
    for (let i = 0; i < this.traffic.length; i++) {
      const car = this.traffic[i];
      if (!car.isActive) {
        freeSlot = car;
        continue;
      }
      // Traffic advances in the same accelerated world units as the player.
      car.distance += car.speed * dt * WORLD_SPEED_MULTIPLIER;
      if (car.distance <= this.distance - 80 || (car.speed < 0 && this.isNarrowAt(car.distance))) {
        car.isActive = false;
        freeSlot = car;
      }
    }
    if (!freeSlot || this.distance < this.nextTrafficDistance) {
      return;
    }

    const id = this.trafficId;
    this.trafficId += 1;
    const spawnDistance = this.distance + TRAFFIC_VISIBLE_DISTANCE * 0.9;
    // Every third vehicle is oncoming (front-view variants) unless the spawn
    // point is inside a narrow section, which has no oncoming lanes.
    const oncoming = id % 3 === 2 && !this.isNarrowAt(spawnDistance);
    // Vehicle class mix: mostly cars, a couple of lorries per cycle, one bike.
    const classRoll = id % 10;
    let variant: number;
    let sizeW = 1;
    let sizeH = 1;
    // Hit windows are ~30% narrower than the old values (15% shaved off each
    // side): a lateral graze slides past, so collisions favor head-on hits.
    let hitLane = 0.25;
    let speedMph: number;
    if (classRoll >= 7 && classRoll <= 8) {
      // Lorry: wide, tall, slow.
      variant = oncoming ? 9 : 8;
      sizeW = 1.3;
      sizeH = 1.65;
      hitLane = 0.31;
      speedMph = 30 + (id % 2) * 6;
    } else if (classRoll === 9) {
      // Motorbike: slim and quick.
      variant = oncoming ? 11 : 10;
      sizeW = 0.5;
      sizeH = 1.05;
      hitLane = 0.17;
      speedMph = 78 + (id % 3) * 8;
    } else {
      variant = oncoming ? 4 + (id % 4) : id % 4;
      speedMph = oncoming ? 42 + (id % 3) * 14 : 0;
    }
    // Same-direction cars are easier to dodge: shrink their hit window so a
    // lateral graze slides past. Oncoming windows are left exactly as-is, so
    // the head-on crash triggers and behaves identically to before.
    if (!oncoming) {
      hitLane *= 0.72;
    }
    freeSlot.isActive = true;
    freeSlot.distance = spawnDistance;
    freeSlot.speed = oncoming
      ? -this.fromDisplayMph(speedMph)
      : (classRoll <= 6 ? this.trafficSpeedPattern[id % this.trafficSpeedPattern.length] : this.fromDisplayMph(speedMph));
    freeSlot.laneX = oncoming ? ONCOMING_LANES[id % ONCOMING_LANES.length] : SAME_DIRECTION_LANES[id % SAME_DIRECTION_LANES.length];
    freeSlot.color = TRAFFIC_COLORS[id % TRAFFIC_COLORS.length];
    freeSlot.variant = variant;
    freeSlot.sizeW = sizeW;
    freeSlot.sizeH = sizeH;
    freeSlot.hitLane = hitLane;
    // Sparse traffic: ~70% fewer vehicles than the original 1300-unit
    // cadence on stage 1, tightening by 700 units per stage so later stages
    // get busier — but even stage 5 stays well under the old density.
    this.nextTrafficDistance = this.distance + 5400 - this.currentLevel * 700 + (id % 3) * 420;
  }

  private isNarrowAt(distance: number): boolean {
    if (distance < 0) {
      return false;
    }
    return this.track[Math.floor(distance / SEGMENT_LENGTH) % this.track.length].narrow > 0.25;
  }

  private projectPickups(road: OutrunRoadSliceSnapshot[]): OutrunPickupSnapshot[] {
    const projected = this.pickupView;
    projected.length = 0;
    for (let i = 0; i < this.pickups.length && projected.length < MAX_TURBO_PICKUPS; i++) {
      const pickup = this.pickups[i];
      if (!pickup.isActive) {
        continue;
      }
      const relativeDistance = pickup.distance - this.distance;
      if (relativeDistance <= 0 || relativeDistance > TRAFFIC_VISIBLE_DISTANCE) {
        continue;
      }
      const depth = this.clamp(1 - relativeDistance / TRAFFIC_VISIBLE_DISTANCE, 0.05, 0.96);
      const sliceIndex = Math.min(road.length - 1, Math.max(0, Math.floor(depth * (road.length - 1))));
      const slice = road[sliceIndex];
      const scale = depth * depth;
      const size = 26 + scale * 130;
      const entry = this.pickupPool[projected.length];
      entry.id = pickup.id;
      entry.x = this.clamp(slice.x + pickup.laneX * slice.width * 0.5 - size / 2, -1600, WORLD_WIDTH + 1600);
      entry.y = this.clamp(slice.y + slice.height - size, ROAD_HORIZON_Y - 200, WORLD_HEIGHT);
      entry.width = size;
      entry.height = size;
      entry.depth = depth;
      entry.laneX = pickup.laneX;
      projected.push(entry);
    }
    return projected;
  }

  private projectCheckpointGate(road: OutrunRoadSliceSnapshot[]): OutrunGateSnapshot {
    const gate = this.gateSnapshot;
    const checkpointSpacing = LEVEL_SEGMENTS * SEGMENT_LENGTH;
    const nextGateDistance = Math.ceil((this.distance + 1) / checkpointSpacing) * checkpointSpacing;
    const relativeDistance = nextGateDistance - this.distance;
    if (relativeDistance <= 0 || relativeDistance > TRAFFIC_VISIBLE_DISTANCE) {
      gate.visible = false;
      return gate;
    }
    const depth = this.clamp(1 - relativeDistance / TRAFFIC_VISIBLE_DISTANCE, 0.02, 0.99);
    const sliceIndex = Math.min(road.length - 1, Math.max(0, Math.floor(depth * (road.length - 1))));
    const slice = road[sliceIndex];
    const scale = depth * depth;
    // Gantry spans a little wider than the road and stands tall above it.
    const width = slice.width * 1.24;
    const height = 90 + scale * 620;
    gate.visible = true;
    gate.x = slice.x - width / 2;
    gate.y = this.clamp(slice.y - height, ROAD_HORIZON_Y - 760, WORLD_HEIGHT);
    gate.width = width;
    gate.height = height;
    gate.depth = depth;
    return gate;
  }

  private detectTrafficCollision(approachSpeed: number): void {
    if (!COLLISIONS_ENABLED) {
      return;
    }
    if (this.elapsedMs < this.invulnerableUntilMs) {
      return;
    }

    for (let i = 0; i < this.traffic.length; i++) {
      const car = this.traffic[i];
      if (!car.isActive) {
        continue;
      }
      const relativeDistance = car.distance - this.distance;
      const laneOverlap = Math.abs(car.laneX - this.playerRoadX);
      // Only cars visibly AHEAD can be hit: projectTraffic culls anything at
      // relativeDistance <= 0, so a car at or behind the bumper is off-screen
      // and must never cause a surprise crash during a lane change.
      if (relativeDistance > 0 && relativeDistance <= 130 && laneOverlap < car.hitLane) {
        // Near-matched-speed contact with same-direction traffic is
        // tailgating held by blockBehindTraffic, not an impact — without this
        // the bump would re-fire every invulnerability window while pinned
        // behind a car, and the repeated bounces could squeeze you around it.
        if (car.speed >= 0 && approachSpeed - car.speed <= REAR_END_MIN_CLOSING_SPEED) {
          continue;
        }
        this.turboUntilMs = 0;
        this.turboLevel = 0;
        if (car.speed < 0) {
          // Head-on with oncoming traffic: windshield cracks, control locks,
          // and the car limps back into the right-side lane while it fades.
          this.bigCrashUntilMs = this.elapsedMs + BIG_CRASH_DURATION_MS;
          this.speed = BIG_CRASH_SPEED;
          this.preTurboSpeed = BIG_CRASH_SPEED;
          this.invulnerableUntilMs = this.elapsedMs + BIG_CRASH_DURATION_MS + 600;
          this.crashMessageUntilMs = this.elapsedMs + 1400;
          this.emitSound('crash');
        } else {
          // Rear-ending same-direction traffic is forgiving now: a small speed
          // dip and a brief nudge off the tail — no windshield crash, no
          // control lock, no long stall. The solidity clamp (blockBehindTraffic)
          // still stops you driving THROUGH the car; this just softens the tap.
          this.speed = Math.max(REAR_END_MIN_SPEED, this.speed * REAR_END_SPEED_FACTOR);
          // Always shove toward the right shoulder (+x). Same-direction traffic
          // sits on the right half of the divided road, so a rightward bounce
          // reliably carries you clear of the struck car (its window is smaller
          // than the bounce reach) without ever crossing the median into
          // oncoming traffic — the solidity clamp then releases and you keep
          // your speed instead of being pinned behind the slow car.
          this.bounceVelocity = TRAFFIC_BOUNCE_IMPULSE;
          this.invulnerableUntilMs = this.elapsedMs + CRASH_INVULNERABLE_MS;
          this.crashMessageUntilMs = this.elapsedMs + CRASH_MESSAGE_MS;
          this.emitSound('bump');
          this.emitSound('skid');
        }
        return;
      }
    }
  }

  /**
   * Hard solidity guarantee, applied every step regardless of the post-bump
   * invulnerability window: while overlapping a same-direction car's rear
   * contact box the player can never move faster than that car, so traffic
   * cannot be driven through — you bounce off and drop in behind instead.
   * (Contact box is 130 units long; at turbo speed a step advances ~80, so
   * the box cannot be tunnelled through between checks. The box starts at 0,
   * matching the collision window: a car at or behind the bumper is
   * off-screen and no longer blocks — passing it there is finishing a legal
   * around-the-side overtake, not driving through it.)
   */
  private blockBehindTraffic(): void {
    if (!COLLISIONS_ENABLED) {
      return;
    }
    for (let i = 0; i < this.traffic.length; i++) {
      const car = this.traffic[i];
      if (!car.isActive || car.speed < 0) {
        continue;
      }
      const relativeDistance = car.distance - this.distance;
      if (relativeDistance > 0 && relativeDistance <= 130 && Math.abs(car.laneX - this.playerRoadX) < car.hitLane && this.speed > car.speed) {
        this.speed = car.speed;
      }
    }
  }

  private updatePlayerSnapshot(): void {
    const player = this.playerSnapshot;
    player.x = WORLD_WIDTH / 2 - PLAYER_WIDTH / 2 + this.playerRoadX * 210;
    player.roadX = this.playerRoadX;
    player.lean = this.getPlayerLean();
    player.wheelAngle = this.wheelAngle;
    player.isInvulnerable = this.elapsedMs < this.invulnerableUntilMs;
  }

  private getPlayerLean(): -1 | 0 | 1 {
    if (this.steerVelocity < -0.22) {
      return -1;
    }
    if (this.steerVelocity > 0.22) {
      return 1;
    }
    return 0;
  }

  private getMessage(): string {
    if (this.gameOver) {
      return this.gameOverMessage || 'GAME OVER - OK TO RESTART';
    }
    if (this.elapsedMs < this.bigCrashUntilMs) {
      return 'CRASH!';
    }
    if (this.elapsedMs < this.turboUntilMs) {
      return 'TURBO!';
    }
    if (this.elapsedMs < this.levelMessageUntilMs) {
      return this.levelMessage;
    }
    if (this.elapsedMs < this.crashMessageUntilMs) {
      return 'CRASH';
    }
    if (Math.abs(this.playerRoadX) > 1) {
      return 'OFF ROAD';
    }
    if (this.playerRoadX < -0.06) {
      return 'WRONG WAY';
    }
    if (this.elapsedMs < 2200) {
      return 'LEFT-RIGHT CHANGE LANE - UP-DOWN SET SPEED';
    }
    return '';
  }

  private createTrack(): TrackSegment[] {
    // Procedural track with difficulty levels. Each level alternates straights
    // and curves from a seeded LCG (deterministic — no Math.random): higher
    // levels shorten the straights, lengthen/sharpen the curves, and raise the
    // (still low) chance of a genuinely sharp corner. Directions are biased
    // against repeating so the road keeps swinging both ways.
    const segments: TrackSegment[] = [];
    let seed = 987654321;
    for (let level = 0; level < TRACK_LEVELS; level++) {
      let remaining = LEVEL_SEGMENTS;
      let lastDirection = 1;
      // Each level opens with one guaranteed long sweeping bend so sustained
      // curves are distributed across the whole track, not left to chance.
      let longSweepPending = true;
      while (remaining > 0) {
        seed = (seed * 48271) % 2147483647;
        const straightRoll = seed / 2147483647;
        seed = (seed * 48271) % 2147483647;
        const sharpRoll = seed / 2147483647;
        seed = (seed * 48271) % 2147483647;
        const directionRoll = seed / 2147483647;
        seed = (seed * 48271) % 2147483647;
        const shapeRoll = seed / 2147483647;
        seed = (seed * 48271) % 2147483647;
        const narrowRoll = seed / 2147483647;
        seed = (seed * 48271) % 2147483647;
        const themeRoll = seed / 2147483647;

        // Section theme: mostly forest, some columns, occasional tunnel.
        const theme = themeRoll < 0.13 ? 2 : themeRoll < 0.3 ? 1 : 0;

        // Long sweeping bend: a sustained gentle-to-medium curve held for many
        // hundred segments, with magnitude ramped up and back down at the ends
        // so it reads as a real highway sweep rather than a hard kink. Fires
        // once per level (guaranteed, keeping sweeps distributed across every
        // stage) plus an occasional extra from the LCG, but never inside the
        // last stretch of a level where it couldn't run its full length.
        if ((longSweepPending || narrowRoll > 0.86) && remaining > 180 && theme !== 2) {
          longSweepPending = false;
          // 150-320 segments, sharper and longer at higher levels.
          const sweepLength = Math.min(
            remaining - 20,
            150 + level * 24 + Math.round(shapeRoll * 150),
          );
          // Peak magnitude 1.7 (gentle) .. 3.3 (medium) — well below the 4.3
          // sharp-corner threshold, so it stays a sweeping bend.
          const peak = 1.7 + level * 0.2 + straightRoll * 1.2;
          const direction = directionRoll < (lastDirection > 0 ? 0.62 : 0.38) ? -1 : 1;
          lastDirection = direction;
          const ramp = Math.min(28, Math.floor(sweepLength / 4));
          for (let i = 0; i < sweepLength; i++) {
            const inRamp = ramp > 0 ? Math.min(1, (i + 1) / ramp) : 1;
            const outRamp = ramp > 0 ? Math.min(1, (sweepLength - i) / ramp) : 1;
            const envelope = Math.min(inRamp, outRamp);
            segments.push({
              curve: direction * peak * envelope,
              hill: 0,
              band: Math.floor(segments.length / 3) % 2,
              narrow: 0,
              theme,
            });
          }
          remaining -= sweepLength;
          continue;
        }

        // Long single-lane stretch: a dedicated straight that pinches to 2
        // lanes with short ramps and a LONG hold (34-66 segments held).
        if (narrowRoll < 0.3 && remaining > 46) {
          const hold = 34 + Math.round(shapeRoll * 32);
          const ramp = 6;
          const length = Math.min(remaining, ramp * 2 + hold);
          const narrowTheme = theme === 2 ? 1 : theme; // no tunnel while pinched
          const holdEnd = length - ramp;
          for (let i = 0; i < length; i++) {
            const intoRamp = (i + 1) / ramp;
            const outRamp = (length - i) / ramp;
            const narrow = i < ramp ? Math.min(1, intoRamp) : i >= holdEnd ? Math.min(1, outRamp) : 1;
            segments.push({ curve: 0, hill: 0, band: Math.floor(segments.length / 3) % 2, narrow, theme: narrowTheme });
          }
          remaining -= length;
          continue;
        }

        // Tunnel: kept straight for clarity, long enough that the aqueduct
        // arches read as a proper stretch you drive through.
        if (theme === 2) {
          const length = Math.min(remaining, 56 + Math.round(shapeRoll * 44));
          for (let i = 0; i < length; i++) {
            segments.push({ curve: 0, hill: 0, band: Math.floor(segments.length / 3) % 2, narrow: 0, theme: 2 });
          }
          remaining -= length;
          continue;
        }

        // Normal straight (forest or columns).
        const straightLength = Math.min(remaining, Math.round((46 - level * 6) * (0.7 + straightRoll * 0.6)));
        for (let i = 0; i < straightLength; i++) {
          segments.push({ curve: 0, hill: 0, band: Math.floor(segments.length / 3) % 2, narrow: 0, theme });
        }
        remaining -= straightLength;
        if (remaining <= 0) {
          break;
        }

        // Curve: mostly long and gentle; sharp corners are rare and short.
        const sharp = sharpRoll < 0.08 + level * 0.05;
        const magnitude = sharp ? 5.2 + shapeRoll * 0.8 : 2.4 + level * 0.25 + shapeRoll * 1.2;
        const curveLength = Math.min(remaining, sharp ? 10 + Math.round(straightRoll * 6) : 20 + level * 2 + Math.round(shapeRoll * 12));
        const direction = directionRoll < (lastDirection > 0 ? 0.62 : 0.38) ? -1 : 1;
        lastDirection = direction;
        for (let i = 0; i < curveLength; i++) {
          segments.push({ curve: direction * magnitude, hill: 0, band: Math.floor(segments.length / 3) % 2, narrow: 0, theme });
        }
        remaining -= curveLength;
      }
    }
    return segments;
  }

  private projectRoadEdges(baseSegment: number, segmentOffset: number): number[] {
    // change 1: write into a preallocated buffer by index (no per-frame array
    // + 33 pushes). change 2: hoist module constants + this.track/length to
    // locals (one accessor call per frame instead of per slice). change 5:
    // inline clamp with if statements.
    const edges = this.roadEdges;
    const sliceCount = ROAD_SLICE_COUNT;
    const horizonY = ROAD_HORIZON_Y;
    const bottomY = ROAD_BOTTOM_Y;
    const minSliceHeight = MIN_ROAD_SLICE_HEIGHT;
    const track = this.track;
    const trackLength = track.length;
    const span = bottomY - horizonY;
    for (let i = 0; i <= sliceCount; i++) {
      const depth = i / sliceCount;
      const depthScale = depth * depth;
      const segment = track[(baseSegment + sliceCount - i) % trackLength];
      const nextSegment = track[(baseSegment + sliceCount - i + 1) % trackLength];
      const hill = segment.hill * (1 - segmentOffset) + nextSegment.hill * segmentOffset;
      const hillEnvelope = Math.sin(depth * Math.PI);
      const y = horizonY + depthScale * span + hill * hillEnvelope * 155;
      const minY = i === 0 ? horizonY : edges[i - 1] + minSliceHeight;
      let clamped = y > minY ? y : minY;
      if (clamped < horizonY) {
        clamped = horizonY;
      } else if (clamped > bottomY) {
        clamped = bottomY;
      }
      edges[i] = clamped;
    }
    edges[sliceCount] = bottomY;
    return edges;
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
  }

  private toDisplayMph(speed: number): number {
    // Uncapped past MAX_SPEED so a nitro boost reads above 130 (up to the top
    // stack level); normal driving still clamps to MAX_SPEED at the speed step.
    return Math.round(this.clamp(speed, 0, TURBO_TOP_SPEED) / MAX_SPEED * DISPLAY_MAX_MPH);
  }

  private fromDisplayMph(mph: number): number {
    return this.clamp(mph, 0, DISPLAY_MAX_MPH) / DISPLAY_MAX_MPH * MAX_SPEED;
  }

  /** Internal top speed for the active nitro stack level (level 1..TURBO_MAX_LEVEL). */
  private turboTargetSpeed(): number {
    let level = this.turboLevel;
    if (level < 1) {
      level = 1;
    } else if (level > TURBO_MAX_LEVEL) {
      level = TURBO_MAX_LEVEL;
    }
    return MAX_SPEED * TURBO_LEVEL_MULTIPLIERS[level - 1];
  }

  private approachZero(value: number, amount: number): number {
    if (value > 0) {
      return Math.max(0, value - amount);
    }
    if (value < 0) {
      return Math.min(0, value + amount);
    }
    return 0;
  }
}
