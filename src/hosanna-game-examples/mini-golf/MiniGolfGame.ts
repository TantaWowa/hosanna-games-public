import { TileMap, TileMapLayerContext, TileMapLayerOptions, TileMapSize, TileMapTile, TileMapViewport, TileMapVisibleWindow } from '@hs-src/hosanna-game/tile-map/TileMap';
import {
  MINI_GOLF_CLUB_ORDER,
  MiniGolfClubType,
  getMiniGolfClub,
  getMiniGolfShotLaunchVz,
  getMiniGolfShotSpeed,
  isMiniGolfSweetSpotPower,
} from './MiniGolfClubs';
import {
  MiniGolfBallBody,
  MiniGolfFlightEnvironment,
  MiniGolfFlightEvent,
  launchMiniGolfBall,
  stepMiniGolfBallFlight,
} from './MiniGolfBallFlight';
import {
  MINI_GOLF_TILE_GIDS,
  MINI_GOLF_TILE_URIS,
  MiniGolfTile,
  getMiniGolfRampUpDirection,
  getMiniGolfTileDefinition,
  getMiniGolfTileGroundHeight,
  isMiniGolfGroundBlockingTile,
  isMiniGolfRampTile,
  miniGolfGidToTile,
} from './MiniGolfTerrain';
import {
  MINI_GOLF_CAR_SPEED,
  MINI_GOLF_MOLE_PERIOD_MS,
  MINI_GOLF_WINDMILL_BLADE_COUNT,
  MINI_GOLF_WINDMILL_BLADE_LENGTH,
  MINI_GOLF_WINDMILL_SPEED_RAD_PER_SEC,
  applyMiniGolfCarHit,
  applyMiniGolfMoleCatch,
  applyMiniGolfWindmillDeflection,
  stepMiniGolfCar,
  stepMiniGolfMole,
  stepMiniGolfWindmill,
  type MiniGolfCarState,
  type MiniGolfMoleState,
  type MiniGolfWindmillState,
} from './MiniGolfMovingHazards';
import { MINI_GOLF_COURSES } from './MiniGolfCourseData.generated';
import type { MiniGolfCourseDefinition, MiniGolfCourseEntityDefinition, MiniGolfPoint } from './MiniGolfCourseData';

export const MINI_GOLF_TILE_SIZE = 48;
export const MINI_GOLF_VIEWPORT_WIDTH = 686;
export const MINI_GOLF_VIEWPORT_HEIGHT = 386;
export const MINI_GOLF_MIN_CAMERA_ZOOM = 0.42;

export type MiniGolfMascotFrame = 'idle1' | 'idle2' | 'swing1' | 'swing2' | 'cheer1' | 'cheer2';
export type MiniGolfSound = 'putt' | 'bounce' | 'splash' | 'hole' | 'coin' | 'powerup' | 'enemy' | 'land' | 'perfect' | 'car' | 'mole' | 'teleport' | 'cannon';
export type { MiniGolfClubType } from './MiniGolfClubs';
export type { MiniGolfTile } from './MiniGolfTerrain';

export interface MiniGolfInputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  zoomIn?: boolean;
  zoomOut?: boolean;
  shoot: boolean;
  nextCourse: boolean;
  restart: boolean;
}

export interface MiniGolfRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MiniGolfBallSnapshot extends MiniGolfRect {
  vx: number;
  vy: number;
  speed: number;
  isMoving: boolean;
  isFire: boolean;
  aimAngleDeg: number;
  power: number;
  elevation: number;
  visualScale: number;
  shadowScale: number;
}

export interface MiniGolfMascotSnapshot extends MiniGolfRect {
  frame: MiniGolfMascotFrame;
  facing: 1 | -1;
  clubAngleDeg: number;
}

export interface MiniGolfCoinSnapshot extends MiniGolfRect {
  id: string;
  collected: boolean;
  bobOffset: number;
}

export interface MiniGolfPowerUpSnapshot extends MiniGolfRect {
  id: string;
  collected: boolean;
  bobOffset: number;
}

export interface MiniGolfEnemySnapshot extends MiniGolfRect {
  id: string;
  defeated: boolean;
  wobbleOffset: number;
}

export interface MiniGolfCarSnapshot extends MiniGolfRect {
  id: string;
  facing: 1 | -1;
}

export interface MiniGolfWindmillSnapshot extends MiniGolfRect {
  id: string;
  angleDeg: number;
}

export interface MiniGolfMoleSnapshot extends MiniGolfRect {
  id: string;
  isUp: boolean;
  popRatio: number;
}

export interface MiniGolfTeleporterSnapshot extends MiniGolfRect {
  id: string;
  pairId: string;
  pulse: number;
}

export interface MiniGolfCannonSnapshot extends MiniGolfRect {
  id: string;
  isLoaded: boolean;
  aimAngleDeg: number;
}

export interface MiniGolfGateSnapshot extends MiniGolfRect {
  id: string;
  isOpen: boolean;
}

export interface MiniGolfKeySnapshot extends MiniGolfRect {
  id: string;
  collected: boolean;
  bobOffset: number;
}

export interface MiniGolfGemSnapshot extends MiniGolfRect {
  id: string;
  collected: boolean;
  bobOffset: number;
}

export interface MiniGolfHoleSnapshot extends MiniGolfRect {
  radius: number;
  flagWave: number;
}

export interface MiniGolfInventorySnapshot {
  selectedClub: MiniGolfClubType;
  fireClubs: number;
  keyClubs: number;
}

export type MiniGolfTileSnapshot = TileMapTile<MiniGolfTile>;

export interface MiniGolfSnapshot {
  courseIndex: number;
  courseName: string;
  par: number;
  width: number;
  height: number;
  worldWidth: number;
  worldHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  cameraZoom: number;
  cameraX: number;
  cameraY: number;
  tileWindowKey: string;
  tileWindow: TileMapVisibleWindow<MiniGolfTile>;
  tiles: MiniGolfTileSnapshot[];
  ball: MiniGolfBallSnapshot;
  mascot: MiniGolfMascotSnapshot;
  hole: MiniGolfHoleSnapshot;
  coins: MiniGolfCoinSnapshot[];
  powerUps: MiniGolfPowerUpSnapshot[];
  enemies: MiniGolfEnemySnapshot[];
  cars: MiniGolfCarSnapshot[];
  windmills: MiniGolfWindmillSnapshot[];
  moles: MiniGolfMoleSnapshot[];
  teleporters: MiniGolfTeleporterSnapshot[];
  cannons: MiniGolfCannonSnapshot[];
  gates: MiniGolfGateSnapshot[];
  keys: MiniGolfKeySnapshot[];
  gems: MiniGolfGemSnapshot[];
  inventory: MiniGolfInventorySnapshot;
  strokes: number;
  starsEarned: number;
  resultLabel: string;
  score: number;
  elapsedMs: number;
  message: string;
  isHoled: boolean;
  isAimingCannon: boolean;
  soundEvents: MiniGolfSound[];
}

interface MutableCoin extends MiniGolfCoinSnapshot {
  cellX: number;
  cellY: number;
}

interface MutablePowerUp extends MiniGolfPowerUpSnapshot {
  cellX: number;
  cellY: number;
}

interface MutableEnemy extends MiniGolfEnemySnapshot {
  cellX: number;
  cellY: number;
  catchCooldownUntilMs: number;
  /** Patrol direction (±1 on one axis); 0,0 = stationary enemy. */
  patrolDx: number;
  patrolDy: number;
}

interface MutableCar extends MiniGolfCarSnapshot, MiniGolfCarState {
  cellX: number;
  cellY: number;
}

interface MiniGolfCarLaneBounds {
  laneMinX: number;
  laneMaxX: number;
}

interface MutableWindmill extends MiniGolfWindmillSnapshot, MiniGolfWindmillState {
  cellX: number;
  cellY: number;
}

interface MutableMole extends MiniGolfMoleSnapshot, MiniGolfMoleState {
  cellX: number;
  cellY: number;
}

interface MutableTeleporter extends MiniGolfTeleporterSnapshot {
  cellX: number;
  cellY: number;
}

interface MutableCannon extends MiniGolfCannonSnapshot {
  cellX: number;
  cellY: number;
}

interface MutableGate extends MiniGolfGateSnapshot {
  cellX: number;
  cellY: number;
}

interface MutableKey extends MiniGolfKeySnapshot {
  cellX: number;
  cellY: number;
}

interface MutableGem extends MiniGolfGemSnapshot {
  cellX: number;
  cellY: number;
}

/** Internal ball state: the snapshot fields plus the physics body (z, vz). */
interface MutableBall extends MiniGolfBallSnapshot, MiniGolfBallBody {}

const TILE_URIS = MINI_GOLF_TILE_URIS;
const TILE_GIDS = MINI_GOLF_TILE_GIDS;

const STEP_MS = 16;
const MAX_FRAME_STEPS = 5;
const BALL_SIZE = 18;
const MASCOT_WIDTH = 40;
const MASCOT_HEIGHT = 56;
const COIN_SIZE = 20;
const POWER_UP_SIZE = 26;
const ENEMY_SIZE = 34;
const CAR_WIDTH = 56;
const CAR_HEIGHT = 36;
const WINDMILL_HUB_SIZE = 48;
const MOLE_SIZE = 40;
const TELEPORTER_SIZE = 48;
const CANNON_WIDTH = 48;
const CANNON_HEIGHT = 56;
const KEY_SIZE = 24;
const GEM_SIZE = 26;
const GEM_SCORE = 500;
const KEY_SCORE = 50;
const GATE_SCORE = 150;
const PATROL_SPEED = 54;
const HOLE_RADIUS = 17;
const MAX_BALL_SPEED = getMiniGolfClub('driver').maxSpeed;
const AIM_DEGREES_PER_SECOND = 135;
const POWER_METER_PER_SECOND = 1.28;
const HOLE_CAPTURE_SPEED = 175;
const HOLE_CAPTURE_MAX_HEIGHT = 2;
const PICKUP_MAX_HEIGHT = 30;
const ENEMY_CATCH_MAX_HEIGHT = 26;
const WATER_RESET_MS = 680;
const MESSAGE_MS = 1500;
const ENEMY_CATCH_COOLDOWN_MS = 900;
const TELEPORT_COOLDOWN_MS = 800;
const TELEPORT_MAX_HEIGHT = 6;
const TELEPORT_MIN_SPEED = 40;
const CANNON_CAPTURE_MAX_HEIGHT = 8;
const CANNON_LAUNCH_SPEED = 820;
const CANNON_LAUNCH_VZ = 344;
const TILE_MAP_PADDING = 2;
const MAX_CAMERA_ZOOM = 1.45;
const CAMERA_ZOOM_PER_SECOND = 0.82;
const CAMERA_ZOOM_SMOOTH_PER_SECOND = 4.8;
const FAST_BALL_CAMERA_ZOOM = 0.74;
const SLOW_BALL_CAMERA_ZOOM = 1.18;
const BALL_VISUAL_HEIGHT_RANGE = 110;

const EMPTY_TILES: MiniGolfTileSnapshot[] = [];

const NO_INPUT: MiniGolfInputState = {
  left: false,
  right: false,
  up: false,
  down: false,
  shoot: false,
  nextCourse: false,
  restart: false,
};

export function getMiniGolfTileUris(): string[] {
  return Object.keys(TILE_URIS).map((key) => TILE_URIS[key as MiniGolfTile]);
}

// TileMap layer as a class: getTileUri / getTileKind are interface method
// signatures, emitted raw and invoked directly with the full (gid, context)
// arity (HS-1138). Class rather than object literal because method-shorthand on
// an anonymous object literal is rejected by the compiler (HS-1024).
class MiniGolfCourseLayer implements TileMapLayerOptions<MiniGolfTile> {
  readonly id = 'course';
  readonly zIndex = 0;
  readonly mapSize: TileMapSize;
  readonly tileSize: TileMapSize = { width: MINI_GOLF_TILE_SIZE, height: MINI_GOLF_TILE_SIZE };
  readonly data: readonly number[];
  readonly poolSizeByGid: Record<number, number> = { 1: 180, 2: 96, 3: 48, 4: 36, 5: 36, 6: 96, 7: 24, 8: 4, 9: 24, 10: 12, 11: 24, 12: 48, 13: 24, 14: 8, 15: 8, 16: 8, 17: 8, 18: 24, 19: 12, 20: 48, 21: 16, 22: 16, 23: 16, 24: 16 };
  readonly padding = TILE_MAP_PADDING;

  constructor(width: number, height: number, tileGids: readonly number[]) {
    this.mapSize = { width, height };
    this.data = tileGids;
  }

  getTileUri(gid: number, _context: TileMapLayerContext): string {
    return TILE_URIS[miniGolfGidToTile(gid)];
  }

  getTileKind(gid: number, _context: TileMapLayerContext): MiniGolfTile {
    return miniGolfGidToTile(gid);
  }
}

export class MiniGolfGame implements MiniGolfFlightEnvironment {
  private courseIndexValue = 0;
  private course: MiniGolfCourseDefinition = MINI_GOLF_COURSES[0];
  private tileMap!: TileMap<MiniGolfTile>;
  private ball: MutableBall = this.createBall();
  private mascotAnchor: MiniGolfPoint = { x: 0, y: 0 };
  private coins: MutableCoin[] = [];
  private powerUps: MutablePowerUp[] = [];
  private enemies: MutableEnemy[] = [];
  private cars: MutableCar[] = [];
  private windmills: MutableWindmill[] = [];
  private moles: MutableMole[] = [];
  private teleporters: MutableTeleporter[] = [];
  private cannons: MutableCannon[] = [];
  private gates: MutableGate[] = [];
  private keys: MutableKey[] = [];
  private gems: MutableGem[] = [];
  private strokesValue = 0;
  private scoreValue = 0;
  private elapsedMs = 0;
  private accumulatedMs = 0;
  private aimAngleDeg = -18;
  private power = 0.46;
  private powerDirection = 1;
  private selectedClub: MiniGolfClubType = 'driver';
  private fireClubCount = 0;
  private keyClubCount = 0;
  private activeClub: MiniGolfClubType = 'driver';
  private manualCameraZoom = 1;
  private cameraZoom = 1;
  private wasUpPressed = false;
  private wasDownPressed = false;
  private suppressShootUntilRelease = false;
  private isHoledValue = false;
  private starsEarnedValue = 0;
  private resultLabelText = '';
  private splashResetMs = 0;
  private teleportCooldownUntilMs = 0;
  private loadedCannonIndex = -1;
  private cannonAimAngleDeg = -45;
  private mascotFrame: MiniGolfMascotFrame = 'idle1';
  private mascotFrameUntilMs = 0;
  private message = 'Aim, set power, then OK to putt';
  private messageUntilMs = 1800;
  private readonly soundEvents: MiniGolfSound[] = [];
  // Reused per step (Roku covenant: no per-frame allocation in the hot path).
  private readonly flightEvents: MiniGolfFlightEvent[] = [];
  /** Reused snapshot plumbing: tick()/getRenderSnapshot() expose live state
   * (zero per-frame allocation); getSnapshot() deep-copies for tests. Tile
   * snapshots rebuild only when the visible-window key changes. */
  private readonly cameraPoint: MiniGolfPoint = { x: 0, y: 0 };
  // Reused visible-window query (Roku covenant: no per-frame allocation).
  private readonly viewRect: TileMapViewport = { x: 0, y: 0, width: 0, height: 0 };
  private readonly mascotSnapshot: MiniGolfMascotSnapshot = {
    x: 0, y: 0, width: 0, height: 0, frame: 'idle1', facing: 1, clubAngleDeg: 0,
  };
  private readonly holeSnapshot: MiniGolfHoleSnapshot = {
    x: 0, y: 0, width: 0, height: 0, radius: 0, flagWave: 0,
  };
  private readonly inventorySnapshot: MiniGolfInventorySnapshot = {
    selectedClub: 'driver', fireClubs: 0, keyClubs: 0,
  };
  // Pooled tile snapshots: grow-only backing store, copied by index on window
  // change; the exposed array is truncated to the live count (Roku path skips
  // this entirely via includeTiles=false).
  private readonly cachedTilePool: MiniGolfTileSnapshot[] = [];
  private cachedTiles: MiniGolfTileSnapshot[] = [];
  private cachedTilesKey = '';
  private liveSnapshot?: MiniGolfSnapshot;

  constructor(courseIndex = 0) {
    this.loadCourse(courseIndex);
  }

  reset(): void {
    this.loadCourse(this.courseIndexValue);
  }

  nextCourse(): void {
    this.loadCourse((this.courseIndexValue + 1) % MINI_GOLF_COURSES.length);
  }

  tick(deltaMs: number, input: MiniGolfInputState = NO_INPUT, targetProfile = 'default', includeTiles = true): MiniGolfSnapshot {
    this.soundEvents.length = 0;
    if (input.restart) {
      this.reset();
      return this.createSnapshot(targetProfile, includeTiles);
    }
    if (input.nextCourse) {
      this.nextCourse();
      this.suppressShootUntilRelease = input.shoot;
      return this.createSnapshot(targetProfile, includeTiles);
    }
    if (!input.shoot) {
      this.suppressShootUntilRelease = false;
    }
    this.accumulatedMs += Math.min(Math.max(deltaMs, 0), 80);
    let steps = 0;
    while (this.accumulatedMs >= STEP_MS && steps < MAX_FRAME_STEPS) {
      const didResetSimulationTime = this.step(STEP_MS / 1000, input, STEP_MS);
      if (didResetSimulationTime) {
        break;
      }
      this.accumulatedMs -= STEP_MS;
      steps++;
    }
    return this.createSnapshot(targetProfile, includeTiles);
  }

  /** Deep-copied view for tests/serialization; the render path uses the
   * reused snapshot from tick()/getRenderSnapshot() instead. */
  getSnapshot(targetProfile = 'default'): MiniGolfSnapshot {
    const live = this.createSnapshot(targetProfile, true);
    return {
      ...live,
      tiles: live.tiles.slice(),
      ball: { ...live.ball },
      mascot: { ...live.mascot },
      hole: { ...live.hole },
      coins: live.coins.map((coin) => ({ ...coin })),
      powerUps: live.powerUps.map((powerUp) => ({ ...powerUp })),
      enemies: live.enemies.map((enemy) => ({ ...enemy })),
      cars: live.cars.map((car) => ({ ...car })),
      windmills: live.windmills.map((windmill) => ({ ...windmill })),
      moles: live.moles.map((mole) => ({ ...mole })),
      teleporters: live.teleporters.map((teleporter) => ({ ...teleporter })),
      cannons: live.cannons.map((cannon) => ({ ...cannon })),
      gates: live.gates.map((gate) => ({ ...gate })),
      keys: live.keys.map((key) => ({ ...key })),
      gems: live.gems.map((gem) => ({ ...gem })),
      inventory: { ...live.inventory },
      soundEvents: live.soundEvents.slice(),
    };
  }

  getRenderSnapshot(targetProfile = 'default', includeTiles = true): MiniGolfSnapshot {
    return this.createSnapshot(targetProfile, includeTiles);
  }

  getStaticCourseTiles(): MiniGolfTileSnapshot[] {
    const tiles: MiniGolfTileSnapshot[] = [];
    const width = this.course.width;
    for (let y = 0; y < this.course.height; y++) {
      for (let x = 0; x < width; x++) {
        const index = y * width + x;
        const kind = this.course.tileKinds[index];
        tiles.push({
          id: `course:${this.courseIndexValue}:${index}`,
          layerId: 'course',
          cellX: x,
          cellY: y,
          x: x * MINI_GOLF_TILE_SIZE,
          y: y * MINI_GOLF_TILE_SIZE,
          width: MINI_GOLF_TILE_SIZE,
          height: MINI_GOLF_TILE_SIZE,
          kind,
          uri: TILE_URIS[kind],
          gid: TILE_GIDS[kind],
        });
      }
    }
    return tiles;
  }

  private createSnapshot(targetProfile: string, includeTiles: boolean): MiniGolfSnapshot {
    const camera = this.getCamera();
    const cameraZoom = this.getEffectiveCameraZoom();
    const viewportWidth = MINI_GOLF_VIEWPORT_WIDTH / cameraZoom;
    const viewportHeight = MINI_GOLF_VIEWPORT_HEIGHT / cameraZoom;
    this.viewRect.x = camera.x;
    this.viewRect.y = camera.y;
    this.viewRect.width = viewportWidth;
    this.viewRect.height = viewportHeight;
    const tileWindow = this.tileMap.getVisibleWindow(this.viewRect, targetProfile);
    // Live entity state doubles as the snapshot: animation offsets are
    // written in place and the arrays/records are exposed directly.
    this.applyBallVisualState();
    this.ball.isFire = this.activeClub === 'fire';
    this.ball.aimAngleDeg = this.aimAngleDeg;
    this.ball.power = this.power;
    for (const coin of this.coins) {
      coin.bobOffset = Math.sin((this.elapsedMs + coin.x * 11) / 180) * 4;
    }
    for (const powerUp of this.powerUps) {
      powerUp.bobOffset = Math.sin((this.elapsedMs + powerUp.x * 7) / 150) * 5;
    }
    for (const enemy of this.enemies) {
      enemy.wobbleOffset = enemy.defeated ? 0 : Math.sin((this.elapsedMs + enemy.x * 5) / 130) * 4;
    }
    for (const car of this.cars) {
      car.facing = car.dirX;
    }
    for (const windmill of this.windmills) {
      windmill.angleDeg = normalizeAngle(windmill.angleRad * 180 / Math.PI);
    }
    for (let i = 0; i < this.teleporters.length; i++) {
      this.teleporters[i].pulse = Math.sin(this.elapsedMs / 160);
    }
    for (let i = 0; i < this.cannons.length; i++) {
      const cannon = this.cannons[i];
      cannon.isLoaded = i === this.loadedCannonIndex;
      cannon.aimAngleDeg = this.cannonAimAngleDeg;
    }
    for (const key of this.keys) {
      key.bobOffset = Math.sin((this.elapsedMs + key.x * 9) / 170) * 4;
    }
    for (const gem of this.gems) {
      gem.bobOffset = Math.sin((this.elapsedMs + gem.x * 13) / 200) * 5;
    }
    this.updateMascotSnapshot();
    this.updateHoleSnapshot();
    this.inventorySnapshot.selectedClub = this.selectedClub;
    this.inventorySnapshot.fireClubs = this.fireClubCount;
    this.inventorySnapshot.keyClubs = this.keyClubCount;

    let snapshot = this.liveSnapshot;
    if (!snapshot) {
      snapshot = {
        courseIndex: 0,
        courseName: '',
        par: 0,
        width: 0,
        height: 0,
        worldWidth: 0,
        worldHeight: 0,
        viewportWidth: 0,
        viewportHeight: 0,
        cameraZoom: 1,
        cameraX: 0,
        cameraY: 0,
        tileWindowKey: '',
        tileWindow,
        tiles: [],
        ball: this.ball,
        mascot: this.mascotSnapshot,
        hole: this.holeSnapshot,
        coins: this.coins,
        powerUps: this.powerUps,
        enemies: this.enemies,
        cars: this.cars,
        windmills: this.windmills,
        moles: this.moles,
        teleporters: this.teleporters,
        cannons: this.cannons,
        gates: this.gates,
        keys: this.keys,
        gems: this.gems,
        inventory: this.inventorySnapshot,
        strokes: 0,
        starsEarned: 0,
        resultLabel: '',
        score: 0,
        elapsedMs: 0,
        message: '',
        isHoled: false,
        isAimingCannon: false,
        soundEvents: this.soundEvents,
      };
      this.liveSnapshot = snapshot;
    }
    snapshot.courseIndex = this.courseIndexValue;
    snapshot.courseName = this.course.name;
    snapshot.par = this.course.par;
    snapshot.width = this.course.width;
    snapshot.height = this.course.height;
    snapshot.worldWidth = this.tileMap.worldWidth;
    snapshot.worldHeight = this.tileMap.worldHeight;
    snapshot.viewportWidth = viewportWidth;
    snapshot.viewportHeight = viewportHeight;
    snapshot.cameraZoom = cameraZoom;
    snapshot.cameraX = camera.x;
    snapshot.cameraY = camera.y;
    snapshot.tileWindowKey = tileWindow.key;
    snapshot.tileWindow = tileWindow;
    if (includeTiles) {
      if (this.cachedTilesKey !== tileWindow.key) {
        this.rebuildCachedTiles(tileWindow);
        this.cachedTilesKey = tileWindow.key;
      }
      snapshot.tiles = this.cachedTiles;
    } else {
      snapshot.tiles = EMPTY_TILES;
    }
    snapshot.ball = this.ball;
    snapshot.coins = this.coins;
    snapshot.powerUps = this.powerUps;
    snapshot.enemies = this.enemies;
    snapshot.cars = this.cars;
    snapshot.windmills = this.windmills;
    snapshot.moles = this.moles;
    snapshot.teleporters = this.teleporters;
    snapshot.cannons = this.cannons;
    snapshot.gates = this.gates;
    snapshot.keys = this.keys;
    snapshot.gems = this.gems;
    snapshot.strokes = this.strokesValue;
    snapshot.starsEarned = this.starsEarnedValue;
    snapshot.resultLabel = this.resultLabelText;
    snapshot.score = this.scoreValue;
    snapshot.elapsedMs = this.elapsedMs;
    snapshot.message = this.getMessage();
    snapshot.isHoled = this.isHoledValue;
    snapshot.isAimingCannon = this.loadedCannonIndex >= 0;
    return snapshot;
  }

  /** Refills the tile snapshot pool from the current window: grow-only pool,
   * indexed field copy (no spread/map), exposed array truncated to the live
   * count. Keeps each element's shape identical to TileMap's tiles. */
  private rebuildCachedTiles(tileWindow: TileMapVisibleWindow<MiniGolfTile>): void {
    const source = this.tileMap.getTiles(tileWindow);
    const pool = this.cachedTilePool;
    for (let i = 0; i < source.length; i++) {
      const tile = source[i];
      let target = pool[i];
      if (!target) {
        target = {
          id: '', layerId: '', cellX: 0, cellY: 0, x: 0, y: 0,
          width: 0, height: 0, kind: 'fairway', uri: '', gid: 0,
        };
        pool[i] = target;
      }
      target.id = tile.id;
      target.layerId = tile.layerId;
      target.cellX = tile.cellX;
      target.cellY = tile.cellY;
      target.x = tile.x;
      target.y = tile.y;
      target.width = tile.width;
      target.height = tile.height;
      target.kind = tile.kind;
      target.uri = tile.uri;
      target.gid = tile.gid;
    }
    pool.length = source.length;
    this.cachedTiles = pool;
  }

  private loadCourse(courseIndex: number): void {
    this.courseIndexValue = ((courseIndex % MINI_GOLF_COURSES.length) + MINI_GOLF_COURSES.length) % MINI_GOLF_COURSES.length;
    this.course = MINI_GOLF_COURSES[this.courseIndexValue];
    this.tileMap = new TileMap({
      layers: [
        new MiniGolfCourseLayer(this.course.width, this.course.height, this.course.tileGids),
      ],
    });
    this.ball = this.createBall();
    this.updateMascotAnchorToBall();
    this.coins = this.createCoins();
    this.powerUps = this.createPowerUps();
    this.enemies = this.createEnemies();
    this.cars = this.createCars();
    this.windmills = this.createWindmills();
    this.moles = this.createMoles();
    this.teleporters = this.createTeleporters();
    this.cannons = this.createCannons();
    this.gates = this.createGates();
    this.keys = this.createKeys();
    this.gems = this.createGems();
    this.strokesValue = 0;
    this.scoreValue = 0;
    this.elapsedMs = 0;
    this.accumulatedMs = 0;
    this.aimAngleDeg = this.courseIndexValue === 2 ? -4 : -18;
    this.power = 0.46;
    this.powerDirection = 1;
    this.selectedClub = 'driver';
    this.fireClubCount = 0;
    this.keyClubCount = 0;
    this.activeClub = 'driver';
    this.manualCameraZoom = 1;
    this.cameraZoom = 1;
    this.wasUpPressed = false;
    this.wasDownPressed = false;
    this.isHoledValue = false;
    this.starsEarnedValue = 0;
    this.resultLabelText = '';
    this.splashResetMs = 0;
    this.teleportCooldownUntilMs = 0;
    this.loadedCannonIndex = -1;
    this.cannonAimAngleDeg = -45;
    this.mascotFrame = 'idle1';
    this.mascotFrameUntilMs = 0;
    this.suppressShootUntilRelease = false;
    this.showMessage(this.course.name, 1900);
    this.soundEvents.length = 0;
  }

  private step(dt: number, input: MiniGolfInputState, stepMs: number): boolean {
    this.elapsedMs += stepMs;
    this.updatePatrollers(dt);
    this.updateMovingHazards(dt);
    const didPressUp = input.up && !this.wasUpPressed;
    const didPressDown = input.down && !this.wasDownPressed;
    this.wasUpPressed = input.up;
    this.wasDownPressed = input.down;
    if (this.splashResetMs > 0) {
      this.splashResetMs = Math.max(0, this.splashResetMs - stepMs);
      if (this.splashResetMs === 0) {
        this.ball = this.createBall();
        this.updateMascotAnchorToBall();
        this.activeClub = 'driver';
        this.showMessage('Splash! Back to the tee', MESSAGE_MS);
      }
      return false;
    }
    if (this.isHoledValue) {
      if (input.shoot) {
        this.nextCourse();
        this.suppressShootUntilRelease = true;
        return true;
      }
      return false;
    }
    if (this.ball.isMoving) {
      this.updateCameraZoom(dt, input);
      this.moveBall(dt);
      this.handleTeleporters();
      this.handleCannonCapture(dt);
      if (!this.ball.isMoving) {
        return false;
      }
      this.handleMovingHazardCollisions();
      this.collectCoins();
      this.collectPowerUps();
      this.collectKeys();
      this.collectGems();
      this.openGatesWithKeyClub();
      this.handleEnemyCollisions();
      this.checkHole();
      return false;
    }
    if (this.loadedCannonIndex >= 0) {
      this.handleCannonAim(dt, input);
      return false;
    }
    if (input.left) {
      this.aimAngleDeg -= AIM_DEGREES_PER_SECOND * dt;
    }
    if (input.right) {
      this.aimAngleDeg += AIM_DEGREES_PER_SECOND * dt;
    }
    if (didPressUp) {
      this.cycleSelectedClub(1);
    }
    if (didPressDown) {
      this.cycleSelectedClub(-1);
    }
    this.updateCameraZoom(dt, input);
    this.power += this.powerDirection * POWER_METER_PER_SECOND * dt;
    if (this.power >= 1 || this.power <= 0.12) {
      this.powerDirection *= -1;
      this.power = clamp(this.power, 0.12, 1);
    }
    if (input.shoot && !this.suppressShootUntilRelease) {
      this.shoot();
    }
    return false;
  }

  private shoot(): void {
    this.updateMascotAnchorToBall();
    const radians = degreesToRadians(this.aimAngleDeg);
    const club = getMiniGolfClub(this.selectedClub);
    let speed = getMiniGolfShotSpeed(club, this.power);
    const launchVz = getMiniGolfShotLaunchVz(club, this.power);
    if (isMiniGolfSweetSpotPower(this.power)) {
      speed *= 1.06;
      this.scoreValue += 25;
      this.showMessage('PERFECT!', MESSAGE_MS);
      this.soundEvents.push('perfect');
    }
    this.activeClub = this.selectedClub;
    if (this.activeClub === 'fire') {
      this.fireClubCount = Math.max(0, this.fireClubCount - 1);
    }
    if (this.activeClub === 'key') {
      this.keyClubCount = Math.max(0, this.keyClubCount - 1);
    }
    if (!this.isClubAvailable(this.selectedClub)) {
      this.selectedClub = 'driver';
    }
    launchMiniGolfBall(this.ball, radians, speed, launchVz, club.landingBiteScale);
    this.strokesValue += 1;
    this.mascotFrame = 'swing1';
    this.mascotFrameUntilMs = this.elapsedMs + 260;
    this.soundEvents.push('putt');
  }

  private moveBall(dt: number): void {
    const events = this.flightEvents;
    events.length = 0;
    stepMiniGolfBallFlight(this.ball, dt, this, events);
    for (const event of events) {
      if (event === 'splash') {
        this.activeClub = 'driver';
        this.splashResetMs = WATER_RESET_MS;
        this.soundEvents.push('splash');
      } else if (event === 'bounce') {
        this.soundEvents.push('bounce');
      } else if (event === 'stop') {
        this.activeClub = 'driver';
        this.aimAngleDeg = normalizeAngle(Math.atan2(this.course.hole.y - this.ball.y, this.course.hole.x - this.ball.x) * 180 / Math.PI);
        this.updateMascotAnchorToBall();
        this.soundEvents.push('land');
      }
    }
  }

  private handleTeleporters(): void {
    if (!this.ball.isMoving || this.ball.z >= TELEPORT_MAX_HEIGHT || this.ball.speed <= TELEPORT_MIN_SPEED || this.elapsedMs < this.teleportCooldownUntilMs) {
      return;
    }
    const centerX = this.ball.x + this.ball.width / 2;
    const centerY = this.ball.y + this.ball.height / 2;
    for (let i = 0; i < this.teleporters.length; i++) {
      const teleporter = this.teleporters[i];
      if (teleporter.pairId.length === 0 || centerX < teleporter.x || centerX >= teleporter.x + teleporter.width || centerY < teleporter.y || centerY >= teleporter.y + teleporter.height) {
        continue;
      }
      const partner = this.findTeleporterPartner(i);
      if (!partner) {
        return;
      }
      this.ball.x = partner.x + partner.width / 2 - this.ball.width / 2;
      this.ball.y = partner.y + partner.height / 2 - this.ball.height / 2;
      this.teleportCooldownUntilMs = this.elapsedMs + TELEPORT_COOLDOWN_MS;
      this.showMessage('Thwoop!', MESSAGE_MS);
      this.soundEvents.push('teleport');
      return;
    }
  }

  private findTeleporterPartner(index: number): MutableTeleporter | undefined {
    const source = this.teleporters[index];
    for (let i = 0; i < this.teleporters.length; i++) {
      const candidate = this.teleporters[i];
      if (i !== index && candidate.pairId === source.pairId) {
        return candidate;
      }
    }
    return undefined;
  }

  private handleCannonCapture(dt: number): void {
    if (!this.ball.isMoving || this.ball.z >= CANNON_CAPTURE_MAX_HEIGHT || this.loadedCannonIndex >= 0) {
      return;
    }
    const centerX = this.ball.x + this.ball.width / 2;
    const centerY = this.ball.y + this.ball.height / 2;
    const cellX = Math.floor(centerX / MINI_GOLF_TILE_SIZE);
    const cellY = Math.floor(centerY / MINI_GOLF_TILE_SIZE);
    const previousCellX = Math.floor((centerX - this.ball.vx * dt) / MINI_GOLF_TILE_SIZE);
    const previousCellY = Math.floor((centerY - this.ball.vy * dt) / MINI_GOLF_TILE_SIZE);
    for (let i = 0; i < this.cannons.length; i++) {
      const cannon = this.cannons[i];
      if (cannon.cellX !== cellX || cannon.cellY !== cellY || (previousCellX === cellX && previousCellY === cellY)) {
        continue;
      }
      this.ball.x = cannon.x + cannon.width / 2 - this.ball.width / 2;
      this.ball.y = cannon.y + cannon.height / 2 - this.ball.height / 2;
      this.ball.vx = 0;
      this.ball.vy = 0;
      this.ball.z = 0;
      this.ball.vz = 0;
      this.ball.speed = 0;
      this.ball.isMoving = false;
      cannon.isLoaded = true;
      this.loadedCannonIndex = i;
      this.cannonAimAngleDeg = -45;
      this.showMessage('Cannon! Left/Right aim, OK to blast', MESSAGE_MS);
      this.soundEvents.push('powerup');
      return;
    }
  }

  private handleCannonAim(dt: number, input: MiniGolfInputState): void {
    if (input.left) {
      this.cannonAimAngleDeg -= AIM_DEGREES_PER_SECOND * dt;
    }
    if (input.right) {
      this.cannonAimAngleDeg += AIM_DEGREES_PER_SECOND * dt;
    }
    this.updateCameraZoom(dt, input);
    if (input.shoot && !this.suppressShootUntilRelease) {
      const cannon = this.cannons[this.loadedCannonIndex];
      if (cannon) {
        cannon.isLoaded = false;
      }
      this.loadedCannonIndex = -1;
      launchMiniGolfBall(this.ball, degreesToRadians(this.cannonAimAngleDeg), CANNON_LAUNCH_SPEED, CANNON_LAUNCH_VZ, 1);
      this.soundEvents.push('cannon');
    }
  }

  private cycleSelectedClub(direction: number): void {
    let currentIndex = MINI_GOLF_CLUB_ORDER.indexOf(this.selectedClub);
    if (currentIndex < 0) {
      currentIndex = 0;
    }
    for (let offset = 1; offset <= MINI_GOLF_CLUB_ORDER.length; offset++) {
      const nextIndex = (currentIndex + direction * offset + MINI_GOLF_CLUB_ORDER.length) % MINI_GOLF_CLUB_ORDER.length;
      const nextClub = MINI_GOLF_CLUB_ORDER[nextIndex];
      if (this.isClubAvailable(nextClub)) {
        this.selectedClub = nextClub;
        this.showMessage(`${this.getClubLabel(nextClub)} selected. OK uses it on this shot.`, MESSAGE_MS);
        return;
      }
    }
  }

  private collectCoins(): void {
    if (this.ball.z > PICKUP_MAX_HEIGHT) {
      return;
    }
    for (let i = 0; i < this.coins.length; i++) {
      const coin = this.coins[i];
      if (!coin.collected && rectsOverlap(this.ball, coin)) {
        coin.collected = true;
        this.scoreValue += 100;
        this.soundEvents.push('coin');
      }
    }
  }

  private collectPowerUps(): void {
    if (this.ball.z > PICKUP_MAX_HEIGHT) {
      return;
    }
    for (let i = 0; i < this.powerUps.length; i++) {
      const powerUp = this.powerUps[i];
      if (!powerUp.collected && rectsOverlap(this.ball, powerUp)) {
        powerUp.collected = true;
        this.fireClubCount += 1;
        this.selectedClub = 'fire';
        this.scoreValue += 75;
        this.showMessage('Fire club stocked! Up/down selects club.', MESSAGE_MS);
        this.soundEvents.push('powerup');
      }
    }
  }

  private collectKeys(): void {
    if (this.ball.z > PICKUP_MAX_HEIGHT) {
      return;
    }
    for (let i = 0; i < this.keys.length; i++) {
      const key = this.keys[i];
      if (!key.collected && rectsOverlap(this.ball, key)) {
        key.collected = true;
        this.keyClubCount += 1;
        this.scoreValue += KEY_SCORE;
        this.showMessage('Key Club stocked! It opens locked gates.', MESSAGE_MS);
        this.soundEvents.push('coin');
      }
    }
  }

  private collectGems(): void {
    if (this.ball.z > PICKUP_MAX_HEIGHT) {
      return;
    }
    for (let i = 0; i < this.gems.length; i++) {
      const gem = this.gems[i];
      if (!gem.collected && rectsOverlap(this.ball, gem)) {
        gem.collected = true;
        this.scoreValue += GEM_SCORE;
        this.showMessage(`Gem found! +${GEM_SCORE}`, MESSAGE_MS);
        this.soundEvents.push('powerup');
      }
    }
  }

  /** A key-club ball sails through closed gates (getTileAtCell reports them
   * open for it) and unlocks each gate it passes for the rest of the course. */
  private openGatesWithKeyClub(): void {
    if (this.activeClub !== 'key' || this.ball.z > PICKUP_MAX_HEIGHT) {
      return;
    }
    for (let i = 0; i < this.gates.length; i++) {
      const gate = this.gates[i];
      if (!gate.isOpen && rectsOverlap(this.ball, gate)) {
        gate.isOpen = true;
        this.scoreValue += GATE_SCORE;
        this.showMessage('Gate unlocked!', MESSAGE_MS);
        this.soundEvents.push('powerup');
      }
    }
  }

  /** Patrollers pace their tier and reverse at anything a walker could not
   * cross: blocking tiles, water, or a change in ground height (cliffs and
   * ramps both read as edges to them). */
  private updatePatrollers(dt: number): void {
    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i];
      if (enemy.defeated || (enemy.patrolDx === 0 && enemy.patrolDy === 0)) {
        continue;
      }
      const nextX = enemy.x + enemy.patrolDx * PATROL_SPEED * dt;
      const nextY = enemy.y + enemy.patrolDy * PATROL_SPEED * dt;
      const leadX = nextX + enemy.width / 2 + enemy.patrolDx * enemy.width / 2;
      const leadY = nextY + enemy.height / 2 + enemy.patrolDy * enemy.height / 2;
      const tile = this.getTileAtWorld(leadX, leadY);
      const heightHere = this.getGroundHeightAt(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2);
      const heightAhead = this.getGroundHeightAt(leadX, leadY);
      if (isMiniGolfGroundBlockingTile(tile) || tile === 'water' || heightAhead !== heightHere) {
        enemy.patrolDx = -enemy.patrolDx;
        enemy.patrolDy = -enemy.patrolDy;
      } else {
        enemy.x = nextX;
        enemy.y = nextY;
      }
    }
  }

  private updateMovingHazards(dt: number): void {
    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      stepMiniGolfCar(car, dt, this);
      car.facing = car.dirX;
    }
    for (let i = 0; i < this.windmills.length; i++) {
      const windmill = this.windmills[i];
      stepMiniGolfWindmill(windmill, dt);
      windmill.angleDeg = normalizeAngle(windmill.angleRad * 180 / Math.PI);
    }
    for (let i = 0; i < this.moles.length; i++) {
      stepMiniGolfMole(this.moles[i], this.elapsedMs);
    }
  }

  private handleMovingHazardCollisions(): void {
    if (!this.ball.isMoving) {
      return;
    }
    for (let i = 0; i < this.cars.length; i++) {
      if (applyMiniGolfCarHit(this.cars[i], this.ball, this.elapsedMs)) {
        this.showMessage('Roadkill! The ball got punted', MESSAGE_MS);
        this.soundEvents.push('car');
      }
    }
    if (!this.ball.isMoving) {
      return;
    }
    for (let i = 0; i < this.windmills.length; i++) {
      if (applyMiniGolfWindmillDeflection(this.windmills[i], this.ball)) {
        this.showMessage('Windmill wallop!', MESSAGE_MS);
        this.soundEvents.push('bounce');
      }
    }
    if (!this.ball.isMoving) {
      return;
    }
    for (let i = 0; i < this.moles.length; i++) {
      if (applyMiniGolfMoleCatch(this.moles[i], this.ball, this.elapsedMs)) {
        this.showMessage('A mole nabbed it!', MESSAGE_MS);
        this.soundEvents.push('mole');
      }
    }
  }

  private handleEnemyCollisions(): void {
    // A ball flying high enough sails right over the enemies.
    if (this.ball.z > ENEMY_CATCH_MAX_HEIGHT) {
      return;
    }
    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i];
      if (enemy.defeated || !rectsOverlap(this.ball, enemy)) {
        continue;
      }
      if (this.activeClub === 'fire') {
        enemy.defeated = true;
        this.scoreValue += 250;
        this.showMessage('Enemy toasted! Fire ball rolls on', MESSAGE_MS);
        this.soundEvents.push('enemy');
        continue;
      }
      if (this.elapsedMs < enemy.catchCooldownUntilMs) {
        continue;
      }
      const angle = deterministicAngle(enemy.id, this.elapsedMs);
      const radians = degreesToRadians(angle);
      const throwSpeed = Math.max(330, Math.min(MAX_BALL_SPEED * 0.82, this.ball.speed * 0.95));
      this.ball.x = enemy.x + enemy.width / 2 - this.ball.width / 2;
      this.ball.y = enemy.y + enemy.height / 2 - this.ball.height / 2;
      this.ball.vx = Math.cos(radians) * throwSpeed;
      this.ball.vy = Math.sin(radians) * throwSpeed;
      this.ball.z = 0;
      this.ball.vz = 0;
      this.ball.speed = throwSpeed;
      enemy.catchCooldownUntilMs = this.elapsedMs + ENEMY_CATCH_COOLDOWN_MS;
      this.showMessage('Enemy grabbed the ball and tossed it!', MESSAGE_MS);
      this.soundEvents.push('enemy');
    }
  }

  private checkHole(): void {
    if (this.ball.z > HOLE_CAPTURE_MAX_HEIGHT) {
      return;
    }
    const cx = this.ball.x + this.ball.width / 2;
    const cy = this.ball.y + this.ball.height / 2;
    const dx = cx - this.course.hole.x;
    const dy = cy - this.course.hole.y;
    if (dx * dx + dy * dy > HOLE_RADIUS * HOLE_RADIUS || this.ball.speed > HOLE_CAPTURE_SPEED) {
      return;
    }
    this.ball.x = this.course.hole.x - this.ball.width / 2;
    this.ball.y = this.course.hole.y - this.ball.height / 2;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.z = 0;
    this.ball.vz = 0;
    this.ball.speed = 0;
    this.ball.isMoving = false;
    this.activeClub = 'driver';
    this.isHoledValue = true;
    this.starsEarnedValue = this.computeStarsEarned();
    this.resultLabelText = this.computeResultLabel();
    this.updateMascotAnchorToBall();
    this.scoreValue += Math.max(250, 1200 - this.strokesValue * 120);
    this.mascotFrame = 'cheer1';
    this.mascotFrameUntilMs = this.elapsedMs + 2147483647;
    this.showMessage(`Holed in ${this.strokesValue}! OK for next`, 2147483647);
    this.soundEvents.push('hole');
  }

  private computeStarsEarned(): number {
    let stars = 0;
    if (this.strokesValue <= this.course.par) {
      stars += 1;
    }
    let collectedAllCoins = true;
    for (let i = 0; i < this.coins.length; i++) {
      if (!this.coins[i].collected) {
        collectedAllCoins = false;
        break;
      }
    }
    if (collectedAllCoins) {
      stars += 2;
    }
    let collectedAllGems = true;
    for (let i = 0; i < this.gems.length; i++) {
      if (!this.gems[i].collected) {
        collectedAllGems = false;
        break;
      }
    }
    if (collectedAllGems) {
      stars += 4;
    }
    return stars;
  }

  private computeResultLabel(): string {
    if (this.strokesValue === 1) {
      return 'ACE!';
    }
    const diff = this.strokesValue - this.course.par;
    if (diff <= -2) {
      return 'EAGLE!';
    }
    if (diff === -1) {
      return 'BIRDIE!';
    }
    if (diff === 0) {
      return 'PAR';
    }
    if (diff === 1) {
      return 'BOGEY';
    }
    return '+' + String(diff);
  }

  private createBall(): MutableBall {
    return {
      x: this.course.tee.x - BALL_SIZE / 2,
      y: this.course.tee.y - BALL_SIZE / 2,
      width: BALL_SIZE,
      height: BALL_SIZE,
      lastSafeX: this.course.tee.x - BALL_SIZE / 2,
      lastSafeY: this.course.tee.y - BALL_SIZE / 2,
      vx: 0,
      vy: 0,
      z: 0,
      vz: 0,
      landingBiteScale: 1,
      speed: 0,
      isMoving: false,
      isFire: false,
      aimAngleDeg: this.aimAngleDeg,
      power: this.power,
      elevation: 0,
      visualScale: 1,
      shadowScale: 1,
    };
  }

  private applyBallVisualState(): void {
    const heightRatio = clamp(this.ball.z / BALL_VISUAL_HEIGHT_RANGE, 0, 1);
    this.ball.elevation = this.ball.z;
    this.ball.visualScale = 1 + heightRatio * 1.3;
    this.ball.shadowScale = 1 - heightRatio * 0.55;
  }

  private createCoins(): MutableCoin[] {
    const coins: MutableCoin[] = [];
    for (let i = 0; i < this.course.entities.length; i++) {
      const entity = this.course.entities[i];
      if (entity.type === 'coin') {
        const center = entityCenter(entity);
        coins.push({
          id: entity.id,
          cellX: entity.cellX,
          cellY: entity.cellY,
          x: center.x - COIN_SIZE / 2,
          y: center.y - COIN_SIZE / 2,
          width: COIN_SIZE,
          height: COIN_SIZE,
          collected: false,
          bobOffset: 0,
        });
      }
    }
    return coins;
  }

  private createPowerUps(): MutablePowerUp[] {
    const powerUps: MutablePowerUp[] = [];
    for (let i = 0; i < this.course.entities.length; i++) {
      const entity = this.course.entities[i];
      if (entity.type === 'powerup' && entity.variant === 'fire') {
        const center = entityCenter(entity);
        powerUps.push({
          id: entity.id,
          cellX: entity.cellX,
          cellY: entity.cellY,
          x: center.x - POWER_UP_SIZE / 2,
          y: center.y - POWER_UP_SIZE / 2,
          width: POWER_UP_SIZE,
          height: POWER_UP_SIZE,
          collected: false,
          bobOffset: 0,
        });
      }
    }
    return powerUps;
  }

  private createEnemies(): MutableEnemy[] {
    const enemies: MutableEnemy[] = [];
    for (let i = 0; i < this.course.entities.length; i++) {
      const entity = this.course.entities[i];
      if (entity.type === 'enemy') {
        const center = entityCenter(entity);
        enemies.push({
          id: entity.id,
          cellX: entity.cellX,
          cellY: entity.cellY,
          x: center.x - ENEMY_SIZE / 2,
          y: center.y - ENEMY_SIZE / 2,
          width: ENEMY_SIZE,
          height: ENEMY_SIZE,
          defeated: false,
          wobbleOffset: 0,
          catchCooldownUntilMs: 0,
          patrolDx: entity.patrolDx,
          patrolDy: entity.patrolDy,
        });
      }
    }
    return enemies;
  }

  private createCars(): MutableCar[] {
    const cars: MutableCar[] = [];
    for (let i = 0; i < this.course.entities.length; i++) {
      const entity = this.course.entities[i];
      if (entity.type === 'car') {
        const center = entityCenter(entity);
        const dirX: 1 | -1 = entity.patrolDx < 0 ? -1 : 1;
        const lane = this.getCarLaneBounds(entity.cellX, entity.cellY);
        cars.push({
          id: entity.id,
          cellX: entity.cellX,
          cellY: entity.cellY,
          x: center.x - CAR_WIDTH / 2,
          y: center.y - CAR_HEIGHT / 2,
          width: CAR_WIDTH,
          height: CAR_HEIGHT,
          facing: dirX,
          dirX,
          speed: MINI_GOLF_CAR_SPEED,
          laneMinX: lane.laneMinX,
          laneMaxX: lane.laneMaxX,
          hitCooldownUntilMs: 0,
        });
      }
    }
    return cars;
  }

  private getCarLaneBounds(cellX: number, cellY: number): MiniGolfCarLaneBounds {
    if (this.getBaseTileAtCell(cellX, cellY) !== 'road') {
      return { laneMinX: 0, laneMaxX: 0 };
    }
    let minCellX = cellX;
    while (minCellX > 0 && this.getBaseTileAtCell(minCellX - 1, cellY) === 'road') {
      minCellX--;
    }
    let maxCellX = cellX;
    while (maxCellX + 1 < this.course.width && this.getBaseTileAtCell(maxCellX + 1, cellY) === 'road') {
      maxCellX++;
    }
    return {
      laneMinX: minCellX * MINI_GOLF_TILE_SIZE,
      laneMaxX: (maxCellX + 1) * MINI_GOLF_TILE_SIZE,
    };
  }

  private createWindmills(): MutableWindmill[] {
    const windmills: MutableWindmill[] = [];
    for (let i = 0; i < this.course.entities.length; i++) {
      const entity = this.course.entities[i];
      if (entity.type === 'windmill') {
        const center = entityCenter(entity);
        const angleRad = degreesToRadians(deterministicAngle(entity.id, 0));
        windmills.push({
          id: entity.id,
          cellX: entity.cellX,
          cellY: entity.cellY,
          x: center.x - WINDMILL_HUB_SIZE / 2,
          y: center.y - WINDMILL_HUB_SIZE / 2,
          width: WINDMILL_HUB_SIZE,
          height: WINDMILL_HUB_SIZE,
          hubX: center.x,
          hubY: center.y,
          angleRad,
          angleDeg: normalizeAngle(angleRad * 180 / Math.PI),
          speedRadPerSec: MINI_GOLF_WINDMILL_SPEED_RAD_PER_SEC,
          bladeLength: MINI_GOLF_WINDMILL_BLADE_LENGTH,
          bladeCount: MINI_GOLF_WINDMILL_BLADE_COUNT,
        });
      }
    }
    return windmills;
  }

  private createMoles(): MutableMole[] {
    const moles: MutableMole[] = [];
    for (let i = 0; i < this.course.entities.length; i++) {
      const entity = this.course.entities[i];
      if (entity.type === 'mole') {
        const center = entityCenter(entity);
        const mole: MutableMole = {
          id: entity.id,
          cellX: entity.cellX,
          cellY: entity.cellY,
          x: center.x - MOLE_SIZE / 2,
          y: center.y - MOLE_SIZE / 2,
          width: MOLE_SIZE,
          height: MOLE_SIZE,
          phaseMs: Math.floor(deterministicAngle(entity.id, 0) / 360 * MINI_GOLF_MOLE_PERIOD_MS),
          isUp: false,
          popRatio: 0,
          catchCooldownUntilMs: 0,
        };
        stepMiniGolfMole(mole, 0);
        moles.push(mole);
      }
    }
    return moles;
  }

  private createTeleporters(): MutableTeleporter[] {
    const teleporters: MutableTeleporter[] = [];
    for (let i = 0; i < this.course.entities.length; i++) {
      const entity = this.course.entities[i];
      if (entity.type === 'teleporter') {
        teleporters.push({
          id: entity.id,
          pairId: entity.pairId,
          cellX: entity.cellX,
          cellY: entity.cellY,
          x: entity.cellX * MINI_GOLF_TILE_SIZE,
          y: entity.cellY * MINI_GOLF_TILE_SIZE,
          width: TELEPORTER_SIZE,
          height: TELEPORTER_SIZE,
          pulse: 0,
        });
      }
    }
    return teleporters;
  }

  private createCannons(): MutableCannon[] {
    const cannons: MutableCannon[] = [];
    for (let i = 0; i < this.course.entities.length; i++) {
      const entity = this.course.entities[i];
      if (entity.type === 'cannon') {
        cannons.push({
          id: entity.id,
          cellX: entity.cellX,
          cellY: entity.cellY,
          x: entity.cellX * MINI_GOLF_TILE_SIZE,
          y: entity.cellY * MINI_GOLF_TILE_SIZE,
          width: CANNON_WIDTH,
          height: CANNON_HEIGHT,
          isLoaded: false,
          aimAngleDeg: this.cannonAimAngleDeg,
        });
      }
    }
    return cannons;
  }

  private createGates(): MutableGate[] {
    const gates: MutableGate[] = [];
    for (let i = 0; i < this.course.entities.length; i++) {
      const entity = this.course.entities[i];
      if (entity.type === 'gate') {
        gates.push({
          id: entity.id,
          cellX: entity.cellX,
          cellY: entity.cellY,
          x: entity.cellX * MINI_GOLF_TILE_SIZE,
          y: entity.cellY * MINI_GOLF_TILE_SIZE,
          width: MINI_GOLF_TILE_SIZE,
          height: MINI_GOLF_TILE_SIZE,
          isOpen: false,
        });
      }
    }
    return gates;
  }

  private createKeys(): MutableKey[] {
    const keys: MutableKey[] = [];
    for (let i = 0; i < this.course.entities.length; i++) {
      const entity = this.course.entities[i];
      if (entity.type === 'key') {
        const center = entityCenter(entity);
        keys.push({
          id: entity.id,
          cellX: entity.cellX,
          cellY: entity.cellY,
          x: center.x - KEY_SIZE / 2,
          y: center.y - KEY_SIZE / 2,
          width: KEY_SIZE,
          height: KEY_SIZE,
          collected: false,
          bobOffset: 0,
        });
      }
    }
    return keys;
  }

  private createGems(): MutableGem[] {
    const gems: MutableGem[] = [];
    for (let i = 0; i < this.course.entities.length; i++) {
      const entity = this.course.entities[i];
      if (entity.type === 'gem') {
        const center = entityCenter(entity);
        gems.push({
          id: entity.id,
          cellX: entity.cellX,
          cellY: entity.cellY,
          x: center.x - GEM_SIZE / 2,
          y: center.y - GEM_SIZE / 2,
          width: GEM_SIZE,
          height: GEM_SIZE,
          collected: false,
          bobOffset: 0,
        });
      }
    }
    return gems;
  }

  private isClubAvailable(clubType: MiniGolfClubType): boolean {
    if (clubType === 'fire') {
      return this.fireClubCount > 0;
    }
    if (clubType === 'key') {
      return this.keyClubCount > 0;
    }
    return true;
  }

  private getClubLabel(clubType: MiniGolfClubType): string {
    const label = getMiniGolfClub(clubType).label;
    if (clubType === 'fire') {
      return `${label} x${this.fireClubCount}`;
    }
    if (clubType === 'key') {
      return `${label} x${this.keyClubCount}`;
    }
    return label;
  }

  private updateMascotSnapshot(): void {
    const frame = this.elapsedMs < this.mascotFrameUntilMs
      ? this.getAnimatedMascotFrame()
      : (Math.floor(this.elapsedMs / 420) % 2 === 0 ? 'idle1' : 'idle2');
    const facing: 1 | -1 = Math.cos(degreesToRadians(this.aimAngleDeg)) >= 0 ? 1 : -1;
    const mascot = this.mascotSnapshot;
    mascot.x = this.mascotAnchor.x - MASCOT_WIDTH / 2 - facing * 38;
    mascot.y = this.mascotAnchor.y - MASCOT_HEIGHT - 10;
    mascot.width = MASCOT_WIDTH;
    mascot.height = MASCOT_HEIGHT;
    mascot.frame = frame;
    mascot.facing = facing;
    mascot.clubAngleDeg = this.ball.isMoving || frame.startsWith('swing') ? this.aimAngleDeg + 78 * facing : this.aimAngleDeg + 118 * facing;
  }

  private updateMascotAnchorToBall(): void {
    this.mascotAnchor = rectCenter(this.ball);
  }

  private getAnimatedMascotFrame(): MiniGolfMascotFrame {
    if (this.mascotFrame === 'cheer1') {
      return Math.floor(this.elapsedMs / 160) % 2 === 0 ? 'cheer1' : 'cheer2';
    }
    if (this.mascotFrame === 'swing1') {
      return Math.floor(this.elapsedMs / 95) % 2 === 0 ? 'swing1' : 'swing2';
    }
    return this.mascotFrame;
  }

  private updateHoleSnapshot(): void {
    const hole = this.holeSnapshot;
    hole.x = this.course.hole.x - HOLE_RADIUS;
    hole.y = this.course.hole.y - HOLE_RADIUS;
    hole.width = HOLE_RADIUS * 2;
    hole.height = HOLE_RADIUS * 2;
    hole.radius = HOLE_RADIUS;
    hole.flagWave = Math.sin(this.elapsedMs / 180);
  }

  /** MiniGolfFlightEnvironment */
  getWorldWidth(): number {
    return this.tileMap.worldWidth;
  }

  /** MiniGolfFlightEnvironment */
  getWorldHeight(): number {
    return this.tileMap.worldHeight;
  }

  /** MiniGolfFlightEnvironment */
  getTileAt(x: number, y: number): MiniGolfTile {
    return this.getTileAtWorld(x, y);
  }

  private getTileAtWorld(x: number, y: number): MiniGolfTile {
    return this.getTileAtCell(Math.floor(x / MINI_GOLF_TILE_SIZE), Math.floor(y / MINI_GOLF_TILE_SIZE));
  }

  private getTileAtCell(cellX: number, cellY: number): MiniGolfTile {
    if (this.hasGateAt(cellX, cellY) && !this.isGatePassableAt(cellX, cellY)) {
      return 'gate';
    }
    return this.getBaseTileAtCell(cellX, cellY);
  }

  private getBaseTileAtCell(cellX: number, cellY: number): MiniGolfTile {
    const width = this.course.width;
    if (cellX < 0 || cellY < 0 || cellY >= this.course.height || cellX >= width) {
      return 'wall';
    }
    return this.course.tileKinds[cellY * width + cellX] ?? 'wall';
  }

  /** Opened gates are plain fairway; a key-club ball passes closed ones too
   * (openGatesWithKeyClub flips them permanently as it rolls through). */
  private isGatePassableAt(cellX: number, cellY: number): boolean {
    if (this.activeClub === 'key' && this.ball.isMoving) {
      return true;
    }
    for (let i = 0; i < this.gates.length; i++) {
      const gate = this.gates[i];
      if (gate.cellX === cellX && gate.cellY === cellY) {
        return gate.isOpen;
      }
    }
    return false;
  }

  private hasGateAt(cellX: number, cellY: number): boolean {
    for (let i = 0; i < this.gates.length; i++) {
      const gate = this.gates[i];
      if (gate.cellX === cellX && gate.cellY === cellY) {
        return true;
      }
    }
    return false;
  }

  /** MiniGolfFlightEnvironment */
  getGroundHeightAt(x: number, y: number): number {
    const cellX = Math.floor(x / MINI_GOLF_TILE_SIZE);
    const cellY = Math.floor(y / MINI_GOLF_TILE_SIZE);
    const kind = this.getBaseTileAtCell(cellX, cellY);
    if (isMiniGolfRampTile(kind)) {
      const definition = getMiniGolfTileDefinition(kind);
      const up = getMiniGolfRampUpDirection(kind);
      const fracX = clamp((x - cellX * MINI_GOLF_TILE_SIZE) / MINI_GOLF_TILE_SIZE, 0, 1);
      const fracY = clamp((y - cellY * MINI_GOLF_TILE_SIZE) / MINI_GOLF_TILE_SIZE, 0, 1);
      const along = up.x !== 0 ? (up.x > 0 ? fracX : 1 - fracX) : (up.y > 0 ? fracY : 1 - fracY);
      return definition.targetHeight * along;
    }
    return getMiniGolfTileGroundHeight(kind);
  }

  private getCamera(): MiniGolfPoint {
    const cameraZoom = this.getEffectiveCameraZoom();
    const viewportWidth = MINI_GOLF_VIEWPORT_WIDTH / cameraZoom;
    const viewportHeight = MINI_GOLF_VIEWPORT_HEIGHT / cameraZoom;
    this.cameraPoint.x = clamp(this.ball.x + this.ball.width / 2 - viewportWidth / 2, 0, Math.max(0, this.tileMap.worldWidth - viewportWidth));
    this.cameraPoint.y = clamp(this.ball.y + this.ball.height / 2 - viewportHeight / 2, 0, Math.max(0, this.tileMap.worldHeight - viewportHeight));
    return this.cameraPoint;
  }

  private updateCameraZoom(dt: number, input: MiniGolfInputState): void {
    const minZoom = this.getMinCameraZoom();
    if (!this.ball.isMoving) {
      if (input.zoomIn) {
        this.manualCameraZoom = clamp(this.manualCameraZoom + CAMERA_ZOOM_PER_SECOND * dt, minZoom, MAX_CAMERA_ZOOM);
      }
      if (input.zoomOut) {
        this.manualCameraZoom = clamp(this.manualCameraZoom - CAMERA_ZOOM_PER_SECOND * dt, minZoom, MAX_CAMERA_ZOOM);
      }
    }
    const speedRatio = clamp(this.ball.speed / MAX_BALL_SPEED, 0, 1);
    const movingZoom = SLOW_BALL_CAMERA_ZOOM + (FAST_BALL_CAMERA_ZOOM - SLOW_BALL_CAMERA_ZOOM) * speedRatio;
    const targetZoom = this.ball.isMoving ? movingZoom : this.manualCameraZoom;
    const blend = clamp(CAMERA_ZOOM_SMOOTH_PER_SECOND * dt, 0, 1);
    this.cameraZoom += (targetZoom - this.cameraZoom) * blend;
    this.cameraZoom = clamp(this.cameraZoom, minZoom, MAX_CAMERA_ZOOM);
    this.manualCameraZoom = clamp(this.manualCameraZoom, minZoom, MAX_CAMERA_ZOOM);
  }

  private getEffectiveCameraZoom(): number {
    return clamp(this.cameraZoom, this.getMinCameraZoom(), MAX_CAMERA_ZOOM);
  }

  private getMinCameraZoom(): number {
    return Math.max(
      MINI_GOLF_MIN_CAMERA_ZOOM,
      MINI_GOLF_VIEWPORT_WIDTH / this.tileMap.worldWidth,
      MINI_GOLF_VIEWPORT_HEIGHT / this.tileMap.worldHeight
    );
  }

  private showMessage(message: string, durationMs: number): void {
    this.message = message;
    this.messageUntilMs = this.elapsedMs + durationMs;
  }

  private getMessage(): string {
    if (this.elapsedMs < this.messageUntilMs) {
      return this.message;
    }
    if (this.isHoledValue) {
      return `Holed in ${this.strokesValue}! OK for next`;
    }
    if (this.loadedCannonIndex >= 0) {
      return 'Cannon! Left/Right aim, OK to blast';
    }
    if (this.selectedClub !== 'driver') {
      return `${this.getClubLabel(this.selectedClub)} selected. OK uses it on this shot.`;
    }
    if (this.ball.isMoving) {
      return 'Rolling...';
    }
    return 'Left/right aim. Up/down selects club. OK putts. Play changes course.';
  }
}

function rectCenter(rect: MiniGolfRect): MiniGolfPoint {
  return {
    x: rect.x + rect.width / 2,
    y: rect.y + rect.height / 2,
  };
}

function entityCenter(entity: MiniGolfCourseEntityDefinition): MiniGolfPoint {
  if (entity.width > 0 || entity.height > 0) {
    return {
      x: entity.x + entity.width / 2,
      y: entity.y + entity.height / 2,
    };
  }
  return { x: entity.x, y: entity.y };
}

function rectsOverlap(left: MiniGolfRect, right: MiniGolfRect): boolean {
  return left.x < right.x + right.width &&
    left.x + left.width > right.x &&
    left.y < right.y + right.height &&
    left.y + left.height > right.y;
}

function degreesToRadians(degrees: number): number {
  return degrees * Math.PI / 180;
}

function normalizeAngle(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

function deterministicAngle(id: string, elapsedMs: number): number {
  let hash = Math.floor(elapsedMs / 97);
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) % 360;
  }
  return normalizeAngle(hash + 18);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
