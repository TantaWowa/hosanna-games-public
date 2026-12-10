import { TileMap, TileMapLayerContext, TileMapLayerOptions, TileMapSize, TileMapTile, TileMapVisibleWindow } from '@hs-src/hosanna-game/tile-map/TileMap';

const TILE_SIZE = 64;
const LEVEL_WIDTH = 64;
const LEVEL_HEIGHT = 45;
const VIEWPORT_WIDTH = 914;
const VIEWPORT_HEIGHT = 514;

export const MICRO_RACER_TILE_SIZE = TILE_SIZE;
export const MICRO_RACER_LEVEL_WIDTH = LEVEL_WIDTH;
export const MICRO_RACER_LEVEL_HEIGHT = LEVEL_HEIGHT;
export const MICRO_RACER_VIEWPORT_WIDTH = VIEWPORT_WIDTH;
export const MICRO_RACER_VIEWPORT_HEIGHT = VIEWPORT_HEIGHT;

export type MicroRacerTile = 'grass' | 'road' | 'curb' | 'wall' | 'tunnel' | 'ramp' | 'start';
export type MicroRacerSound = 'missile' | 'hit' | 'bump' | 'ramp' | 'lap';

export interface MicroRacerInputState {
  left: boolean;
  right: boolean;
  speedUp: boolean;
  speedDown: boolean;
  fire: boolean;
  restart: boolean;
}

export interface MicroRacerRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MicroRacerCarSnapshot extends MicroRacerRect {
  angleDeg: number;
  speed: number;
  speedLevel: number;
  isAirborne: boolean;
  isInTunnel: boolean;
  jumpProgress: number;
}

export interface MicroRacerRivalSnapshot extends MicroRacerRect {
  id: string;
  angleDeg: number;
  color: string;
  isActive: boolean;
  isInTunnel: boolean;
  respawnMs: number;
}

export interface MicroRacerMissileSnapshot extends MicroRacerRect {
  id: string;
  angleDeg: number;
  isActive: boolean;
}

export interface MicroRacerTileSnapshot extends TileMapTile<MicroRacerTile> {
  connectsUp: boolean;
  connectsDown: boolean;
  connectsLeft: boolean;
  connectsRight: boolean;
}

export interface MicroRacerSnapshot {
  width: number;
  height: number;
  worldWidth: number;
  worldHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  cameraX: number;
  cameraY: number;
  tileWindowKey: string;
  tileWindow: TileMapVisibleWindow<MicroRacerTile>;
  tiles: MicroRacerTileSnapshot[];
  player: MicroRacerCarSnapshot;
  rivals: MicroRacerRivalSnapshot[];
  missiles: MicroRacerMissileSnapshot[];
  score: number;
  lap: number;
  elapsedMs: number;
  message: string;
  soundEvents: MicroRacerSound[];
}

interface MutableRival extends MicroRacerRivalSnapshot {
  waypointIndex: number;
  respawnX: number;
  respawnY: number;
}

interface MutableMissile extends MicroRacerMissileSnapshot {
  vx: number;
  vy: number;
  remainingMs: number;
}

interface MicroRacerPoint {
  x: number;
  y: number;
}

const STEP_MS = 16;
const MAX_FRAME_STEPS = 5;
const PLAYER_SIZE = 42;
const RIVAL_WIDTH = 44;
const RIVAL_HEIGHT = 34;
const MISSILE_WIDTH = 18;
const MISSILE_HEIGHT = 8;
const MISSILE_SPEED = 720;
const MISSILE_LIFETIME_MS = 850;
const FIRE_COOLDOWN_MS = 320;
const TURN_DEGREES_PER_SECOND = 190;
const RAMP_AIRBORNE_MS = 620;
const BUMP_MESSAGE_MS = 520;
const BOUNCE_IMPULSE = 360;
const BOUNCE_DECAY_PER_SECOND = 3.8;
const BOUNCE_MIN_SPEED = 12;
const BOUNCE_COLLISION_COOLDOWN_MS = 320;
const BOUNCE_CLEARANCE_PIXELS = 8;
const HIT_MESSAGE_MS = 760;
const LAP_MESSAGE_MS = 900;
const TUNNEL_MESSAGE_MS = 280;
const MAX_MISSILES = 4;
const SPEED_LEVELS = [0, 150, 245, 340, 440];
const PIXEL_URI = 'pkg:/asset-bundles/micro-racer/images/pixel.png';

const EMPTY_TILES: MicroRacerTileSnapshot[] = [];

const NO_INPUT: MicroRacerInputState = {
  left: false,
  right: false,
  speedUp: false,
  speedDown: false,
  fire: false,
  restart: false,
};

// isEnabled remains a function-typed property (union with boolean), so it is
// still wrapped in a closure by the compiler and can safely take the single
// argument it needs.
function isWebOnlyLayerEnabled(context: TileMapLayerContext): boolean {
  return context.targetProfile !== 'roku';
}

// TileMap layer definitions as small classes: getTileUri/getTileKind are now
// interface METHOD signatures, so the compiler emits them raw and the engine
// invokes them directly with the call's full arity (gid, context). Each method
// therefore declares the complete (gid, context) parameter list even when it
// ignores both — a narrower arity would crash &hf1 under method dispatch
// (HS-1138). The grass and track layers are the per-frame-hot render path, so a
// class (direct method dispatch, no per-field hs_function_create wrapper) is
// preferred over an object literal here.
class MicroRacerGrassLayer implements TileMapLayerOptions<MicroRacerTile> {
  readonly id = 'grass';
  readonly zIndex = 0;
  readonly mapSize: TileMapSize = { width: MICRO_RACER_LEVEL_WIDTH, height: MICRO_RACER_LEVEL_HEIGHT };
  readonly tileSize: TileMapSize = { width: MICRO_RACER_TILE_SIZE, height: MICRO_RACER_TILE_SIZE };
  readonly data: readonly number[];
  readonly isEnabled = isWebOnlyLayerEnabled;

  constructor(terrain: readonly MicroRacerTile[]) {
    this.data = terrain.map((tile) => tile === 'grass' ? 1 : 0);
  }

  getTileUri(_gid: number, _context: TileMapLayerContext): string {
    return PIXEL_URI;
  }

  getTileKind(_gid: number, _context: TileMapLayerContext): MicroRacerTile {
    return 'grass';
  }
}

class MicroRacerTrackLayer implements TileMapLayerOptions<MicroRacerTile> {
  readonly id = 'track';
  readonly zIndex = 10;
  readonly mapSize: TileMapSize = { width: MICRO_RACER_LEVEL_WIDTH, height: MICRO_RACER_LEVEL_HEIGHT };
  readonly tileSize: TileMapSize = { width: MICRO_RACER_TILE_SIZE, height: MICRO_RACER_TILE_SIZE };
  readonly data: readonly number[];
  readonly poolSizeByGid: Record<number, number> = { 2: 180, 3: 96, 4: 48, 5: 28, 6: 20, 7: 8 };

  constructor(terrain: readonly MicroRacerTile[]) {
    this.data = terrain.map((tile) => tileToGid(tile));
  }

  getTileUri(_gid: number, _context: TileMapLayerContext): string {
    return PIXEL_URI;
  }

  getTileKind(gid: number, _context: TileMapLayerContext): MicroRacerTile {
    return gidToTile(gid);
  }
}

const RIVAL_WAYPOINTS: MicroRacerPoint[] = [
  cellCenter(18, 35),
  cellCenter(9, 28),
  cellCenter(12, 14),
  cellCenter(30, 6),
  cellCenter(42, 6),
  cellCenter(35, 14),
  cellCenter(35, 21),
  cellCenter(46, 12),
  cellCenter(55, 15),
  cellCenter(55, 33),
  cellCenter(42, 40),
  cellCenter(34, 31),
];

export class MicroRacerGame {
  private readonly terrain: MicroRacerTile[] = createMicroRacerTerrain();
  private readonly tileMap = new TileMap<MicroRacerTile>({
    layers: [
      new MicroRacerGrassLayer(this.terrain),
      new MicroRacerTrackLayer(this.terrain),
    ],
  });
  private player: MicroRacerCarSnapshot = this.createPlayer();
  private rivals: MutableRival[] = [];
  /** Fixed pool of MAX_MISSILES pre-allocated slots with pre-generated ids
   * (police-chase projectiles pattern): the snapshot exposes the whole pool
   * and consumers skip entries with isActive === false. */
  private readonly missiles: MutableMissile[] = [];
  private scoreValue = 0;
  private lapValue = 1;
  private elapsedMs = 0;
  private accumulatedMs = 0;
  private fireCooldownMs = 0;
  private airborneMs = 0;
  private bounceCollisionCooldownMs = 0;
  private bounceVx = 0;
  private bounceVy = 0;
  private lastStartPassMs = 0;
  private message = 'UP/DOWN SET SPEED - LEFT/RIGHT TURN - OK MISSILE';
  private messageUntilMs = 1700;
  private readonly soundEvents: MicroRacerSound[] = [];
  /** Reused across ticks (zero per-frame allocation): the snapshot exposes
   * live player/rival/missile state; consumers must not hold entries across
   * frames or mutate them. Tiles are re-derived only when the visible window
   * key changes. */
  private readonly cameraPoint: MicroRacerPoint = { x: 0, y: 0 };
  /** Tile snapshot records live for the game's lifetime and are refilled in
   * place (indexed copy, no .map()/spread) whenever the window key changes. */
  private readonly tileSnapshotPool: MicroRacerTileSnapshot[] = [];
  private readonly cachedTiles: MicroRacerTileSnapshot[] = [];
  private cachedTilesKey = '';
  private readonly snapshot: MicroRacerSnapshot = {
    width: MICRO_RACER_LEVEL_WIDTH,
    height: MICRO_RACER_LEVEL_HEIGHT,
    worldWidth: 0,
    worldHeight: 0,
    viewportWidth: MICRO_RACER_VIEWPORT_WIDTH,
    viewportHeight: MICRO_RACER_VIEWPORT_HEIGHT,
    cameraX: 0,
    cameraY: 0,
    tileWindowKey: '',
    tileWindow: undefined as unknown as MicroRacerSnapshot['tileWindow'],
    tiles: [],
    player: undefined as unknown as MicroRacerCarSnapshot,
    rivals: [],
    missiles: [],
    score: 0,
    lap: 1,
    elapsedMs: 0,
    message: '',
    soundEvents: this.soundEvents,
  };

  constructor() {
    for (let i = 0; i < MAX_MISSILES; i++) {
      this.missiles.push({
        id: `missile-${i + 1}`,
        x: 0,
        y: 0,
        width: MISSILE_WIDTH,
        height: MISSILE_HEIGHT,
        angleDeg: 0,
        isActive: false,
        vx: 0,
        vy: 0,
        remainingMs: 0,
      });
    }
    this.reset();
  }

  reset(): void {
    this.player = this.createPlayer();
    this.rivals = [
      this.createRival('rival-1', 9, 29, '#facc15', 1),
      this.createRival('rival-2', 43, 6, '#38bdf8', 4),
      this.createRival('rival-3', 55, 34, '#a78bfa', 9),
    ];
    for (let i = 0; i < this.missiles.length; i++) {
      this.missiles[i].isActive = false;
    }
    this.scoreValue = 0;
    this.lapValue = 1;
    this.elapsedMs = 0;
    this.accumulatedMs = 0;
    this.fireCooldownMs = 0;
    this.airborneMs = 0;
    this.bounceCollisionCooldownMs = 0;
    this.bounceVx = 0;
    this.bounceVy = 0;
    this.lastStartPassMs = 0;
    this.message = 'UP/DOWN SET SPEED - LEFT/RIGHT TURN - OK MISSILE';
    this.messageUntilMs = 1700;
    this.soundEvents.length = 0;
  }

  tick(deltaMs: number, input: MicroRacerInputState = NO_INPUT, targetProfile = 'default', includeTiles = true): MicroRacerSnapshot {
    this.soundEvents.length = 0;
    if (input.restart) {
      this.reset();
      return this.createSnapshot(targetProfile, includeTiles);
    }
    this.accumulatedMs += Math.min(Math.max(deltaMs, 0), 80);
    let steps = 0;
    while (this.accumulatedMs >= STEP_MS && steps < MAX_FRAME_STEPS) {
      this.step(STEP_MS / 1000, input, STEP_MS);
      this.accumulatedMs -= STEP_MS;
      steps++;
    }
    return this.createSnapshot(targetProfile, includeTiles);
  }

  /** Deep-copied view for tests/serialization; the render path uses the
   * reused snapshot from tick()/getRenderSnapshot() instead. */
  getSnapshot(targetProfile = 'default'): MicroRacerSnapshot {
    const live = this.createSnapshot(targetProfile, true);
    return {
      ...live,
      player: { ...live.player },
      rivals: live.rivals.map((rival) => ({ ...rival })),
      missiles: live.missiles.map((missile) => ({ ...missile })),
      tiles: live.tiles.slice(),
      soundEvents: live.soundEvents.slice(),
    };
  }

  getRenderSnapshot(targetProfile = 'default', includeTiles = true): MicroRacerSnapshot {
    return this.createSnapshot(targetProfile, includeTiles);
  }

  private createSnapshot(targetProfile: string, includeTiles: boolean): MicroRacerSnapshot {
    const camera = this.getCamera();
    const tileWindow = this.tileMap.getVisibleWindow({
      x: camera.x,
      y: camera.y,
      width: MICRO_RACER_VIEWPORT_WIDTH,
      height: MICRO_RACER_VIEWPORT_HEIGHT,
    }, targetProfile);
    const snapshot = this.snapshot;
    snapshot.worldWidth = this.tileMap.worldWidth;
    snapshot.worldHeight = this.tileMap.worldHeight;
    snapshot.cameraX = camera.x;
    snapshot.cameraY = camera.y;
    snapshot.tileWindowKey = tileWindow.key;
    snapshot.tileWindow = tileWindow;
    if (includeTiles) {
      // Tile snapshots (with connectivity) only rebuild when the camera
      // crosses into a new visible window; steady-state frames reuse them.
      if (this.cachedTilesKey !== tileWindow.key) {
        this.refillCachedTiles(tileWindow);
        this.cachedTilesKey = tileWindow.key;
      }
      snapshot.tiles = this.cachedTiles;
    } else {
      snapshot.tiles = EMPTY_TILES;
    }
    snapshot.player = this.player;
    snapshot.rivals = this.rivals;
    snapshot.missiles = this.missiles;
    snapshot.score = this.scoreValue;
    snapshot.lap = this.lapValue;
    snapshot.elapsedMs = this.elapsedMs;
    snapshot.message = this.getMessage();
    snapshot.soundEvents = this.soundEvents;
    return snapshot;
  }

  /** Window-key change only (cold): refill the preallocated tile-snapshot
   * pool with an indexed loop — no .map(), no spread, no per-tile literals. */
  private refillCachedTiles(tileWindow: TileMapVisibleWindow<MicroRacerTile>): void {
    const tiles = this.tileMap.getTiles(tileWindow);
    this.cachedTiles.length = tiles.length;
    for (let i = 0; i < tiles.length; i++) {
      let entry = this.tileSnapshotPool[i];
      if (!entry) {
        entry = createEmptyTileSnapshot();
        this.tileSnapshotPool[i] = entry;
      }
      this.fillTileSnapshot(entry, tiles[i]);
      this.cachedTiles[i] = entry;
    }
  }

  getStaticTrackTiles(): MicroRacerTileSnapshot[] {
    const tiles: MicroRacerTileSnapshot[] = [];
    for (let y = 0; y < MICRO_RACER_LEVEL_HEIGHT; y++) {
      for (let x = 0; x < MICRO_RACER_LEVEL_WIDTH; x++) {
        const index = y * MICRO_RACER_LEVEL_WIDTH + x;
        const kind = this.terrain[index];
        if (kind === 'grass') {
          continue;
        }
        tiles.push(this.createTileSnapshot({
          id: `track:${index}`,
          layerId: 'track',
          cellX: x,
          cellY: y,
          x: x * MICRO_RACER_TILE_SIZE,
          y: y * MICRO_RACER_TILE_SIZE,
          width: MICRO_RACER_TILE_SIZE,
          height: MICRO_RACER_TILE_SIZE,
          kind,
          uri: PIXEL_URI,
          gid: tileToGid(kind),
        }));
      }
    }
    return tiles;
  }

  private step(dt: number, input: MicroRacerInputState, stepMs: number): void {
    this.elapsedMs += stepMs;
    this.fireCooldownMs = Math.max(0, this.fireCooldownMs - stepMs);
    this.airborneMs = Math.max(0, this.airborneMs - stepMs);
    this.bounceCollisionCooldownMs = Math.max(0, this.bounceCollisionCooldownMs - stepMs);

    if (input.speedUp) {
      this.player.speedLevel = Math.min(SPEED_LEVELS.length - 1, this.player.speedLevel + 1);
    }
    if (input.speedDown) {
      this.player.speedLevel = Math.max(0, this.player.speedLevel - 1);
    }
    if (input.left) {
      this.player.angleDeg = normalizeAngle(this.player.angleDeg - TURN_DEGREES_PER_SECOND * dt);
    }
    if (input.right) {
      this.player.angleDeg = normalizeAngle(this.player.angleDeg + TURN_DEGREES_PER_SECOND * dt);
    }
    if (input.fire) {
      this.fireMissile();
    }

    this.movePlayer(dt);
    this.updateRivals(dt, stepMs);
    this.updateMissiles(dt, stepMs);
    this.updateLapState();
  }

  private movePlayer(dt: number): void {
    const speed = SPEED_LEVELS[this.player.speedLevel] * this.getTerrainSpeedMultiplier();
    const radians = degreesToRadians(this.player.angleDeg);
    const driveControl = this.bounceCollisionCooldownMs > 0 ? 0 : 1;
    const driveVx = Math.cos(radians) * speed * driveControl;
    const driveVy = Math.sin(radians) * speed * driveControl;
    const totalVx = driveVx + this.bounceVx;
    const totalVy = driveVy + this.bounceVy;
    const nextX = this.player.x + totalVx * dt;
    const nextY = this.player.y + totalVy * dt;
    const centerX = nextX + this.player.width / 2;
    const centerY = nextY + this.player.height / 2;
    if (!this.player.isAirborne && isBlockingTile(this.getTileAtWorld(centerX, centerY))) {
      if (this.bounceCollisionCooldownMs > 0 || this.isBounceActive()) {
        this.decayBounce(dt);
        return;
      }

      this.applyBounceImpulse(totalVx, totalVy, centerX, centerY);
      this.showMessage('BUMP', BUMP_MESSAGE_MS);
      this.soundEvents.push('bump');
      this.decayBounce(dt);
      return;
    }

    this.player.x = this.clamp(nextX, 0, this.tileMap.worldWidth - this.player.width);
    this.player.y = this.clamp(nextY, 0, this.tileMap.worldHeight - this.player.height);
    this.player.speed = SPEED_LEVELS[this.player.speedLevel];
    this.player.isAirborne = this.airborneMs > 0;
    this.player.isInTunnel = this.getTileUnderPlayer() === 'tunnel';
    this.player.jumpProgress = this.player.isAirborne ? 1 - this.airborneMs / RAMP_AIRBORNE_MS : 0;

    const tile = this.getTileUnderPlayer();
    if (tile === 'ramp' && this.airborneMs <= 0) {
      this.airborneMs = RAMP_AIRBORNE_MS;
      this.player.isAirborne = true;
      this.player.jumpProgress = 0;
      this.showMessage('RAMP JUMP', RAMP_AIRBORNE_MS);
      this.soundEvents.push('ramp');
    } else if (tile === 'tunnel') {
      this.showMessage('TUNNEL', TUNNEL_MESSAGE_MS);
    }
    this.decayBounce(dt);
  }

  private updateRivals(dt: number, stepMs: number): void {
    for (let i = 0; i < this.rivals.length; i++) {
      const rival = this.rivals[i];
      if (!rival.isActive) {
        rival.respawnMs = Math.max(0, rival.respawnMs - stepMs);
        if (rival.respawnMs === 0) {
          rival.x = rival.respawnX;
          rival.y = rival.respawnY;
          rival.isActive = true;
        }
        continue;
      }
      const target = RIVAL_WAYPOINTS[rival.waypointIndex % RIVAL_WAYPOINTS.length];
      const centerX = rival.x + rival.width / 2;
      const centerY = rival.y + rival.height / 2;
      const dx = target.x - centerX;
      const dy = target.y - centerY;
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance < 22) {
        rival.waypointIndex = (rival.waypointIndex + 1) % RIVAL_WAYPOINTS.length;
        continue;
      }
      const angle = Math.atan2(dy, dx);
      rival.angleDeg = normalizeAngle(angle * 180 / Math.PI);
      rival.x += Math.cos(angle) * 175 * dt;
      rival.y += Math.sin(angle) * 175 * dt;
      rival.isInTunnel = this.getTileAtWorld(rival.x + rival.width / 2, rival.y + rival.height / 2) === 'tunnel';
    }
  }

  private updateMissiles(dt: number, stepMs: number): void {
    for (let i = 0; i < this.missiles.length; i++) {
      const missile = this.missiles[i];
      if (!missile.isActive) {
        continue;
      }
      missile.x += missile.vx * dt;
      missile.y += missile.vy * dt;
      missile.remainingMs -= stepMs;
      if (missile.remainingMs <= 0 || this.isMissileOutOfBounds(missile) || isBlockingTile(this.getTileAtWorld(missile.x + missile.width / 2, missile.y + missile.height / 2))) {
        missile.isActive = false;
        continue;
      }
      this.checkMissileHits(missile);
    }
  }

  private checkMissileHits(missile: MutableMissile): void {
    for (let i = 0; i < this.rivals.length; i++) {
      const rival = this.rivals[i];
      if (rival.isActive && rectsOverlap(missile, rival)) {
        rival.isActive = false;
        rival.respawnMs = 1800;
        missile.isActive = false;
        this.scoreValue += 250;
        this.showMessage('MISSILE HIT', HIT_MESSAGE_MS);
        this.soundEvents.push('hit');
        return;
      }
    }
  }

  private fireMissile(): void {
    if (this.fireCooldownMs > 0) {
      return;
    }
    // Claim an inactive pool slot; all MAX_MISSILES in flight means no shot
    // (same cap as before, without the push/filter churn).
    let missile: MutableMissile | undefined;
    for (let i = 0; i < this.missiles.length; i++) {
      if (!this.missiles[i].isActive) {
        missile = this.missiles[i];
        break;
      }
    }
    if (!missile) {
      return;
    }
    const radians = degreesToRadians(this.player.angleDeg);
    const noseX = this.player.x + this.player.width / 2 + Math.cos(radians) * this.player.width * 0.58;
    const noseY = this.player.y + this.player.height / 2 + Math.sin(radians) * this.player.height * 0.58;
    missile.x = noseX - MISSILE_WIDTH / 2;
    missile.y = noseY - MISSILE_HEIGHT / 2;
    missile.angleDeg = this.player.angleDeg;
    missile.vx = Math.cos(radians) * MISSILE_SPEED;
    missile.vy = Math.sin(radians) * MISSILE_SPEED;
    missile.remainingMs = MISSILE_LIFETIME_MS;
    missile.isActive = true;
    this.fireCooldownMs = FIRE_COOLDOWN_MS;
    this.soundEvents.push('missile');
  }

  private updateLapState(): void {
    if (this.getTileUnderPlayer() !== 'start' || this.elapsedMs - this.lastStartPassMs < 1800) {
      return;
    }
    const headingRight = this.player.angleDeg < 65 || this.player.angleDeg > 295;
    if (!headingRight || this.elapsedMs < 1800) {
      return;
    }
    this.lastStartPassMs = this.elapsedMs;
    this.lapValue += 1;
    this.scoreValue += 1000;
    this.showMessage(`LAP ${this.lapValue}`, LAP_MESSAGE_MS);
    this.soundEvents.push('lap');
  }

  private createPlayer(): MicroRacerCarSnapshot {
    return {
      x: MICRO_RACER_TILE_SIZE * 18,
      y: MICRO_RACER_TILE_SIZE * 34,
      width: PLAYER_SIZE,
      height: PLAYER_SIZE,
      angleDeg: 0,
      speed: SPEED_LEVELS[2],
      speedLevel: 2,
      isAirborne: false,
      isInTunnel: false,
      jumpProgress: 0,
    };
  }

  /** Cold path only (getStaticTrackTiles); the per-window path reuses pool
   * entries via fillTileSnapshot instead of allocating. */
  private createTileSnapshot(tile: TileMapTile<MicroRacerTile>): MicroRacerTileSnapshot {
    const snapshot = createEmptyTileSnapshot();
    this.fillTileSnapshot(snapshot, tile);
    return snapshot;
  }

  private fillTileSnapshot(target: MicroRacerTileSnapshot, tile: TileMapTile<MicroRacerTile>): void {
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
    const isTrack = isTrackTile(tile.kind);
    target.connectsUp = isTrack && isTrackTile(this.getTileAtCell(tile.cellX, tile.cellY - 1));
    target.connectsDown = isTrack && isTrackTile(this.getTileAtCell(tile.cellX, tile.cellY + 1));
    target.connectsLeft = isTrack && isTrackTile(this.getTileAtCell(tile.cellX - 1, tile.cellY));
    target.connectsRight = isTrack && isTrackTile(this.getTileAtCell(tile.cellX + 1, tile.cellY));
  }

  private createRival(id: string, cellX: number, cellY: number, color: string, waypointIndex: number): MutableRival {
    const center = cellCenter(cellX, cellY);
    return {
      id,
      x: center.x - RIVAL_WIDTH / 2,
      y: center.y - RIVAL_HEIGHT / 2,
      width: RIVAL_WIDTH,
      height: RIVAL_HEIGHT,
      angleDeg: 0,
      color,
      isActive: true,
      isInTunnel: false,
      respawnMs: 0,
      waypointIndex,
      respawnX: center.x - RIVAL_WIDTH / 2,
      respawnY: center.y - RIVAL_HEIGHT / 2,
    };
  }

  private applyBounceImpulse(impactVx: number, impactVy: number, blockedCenterX: number, blockedCenterY: number): void {
    const impactLength = Math.sqrt(impactVx * impactVx + impactVy * impactVy);
    if (impactLength <= 0) {
      this.bounceVx = 0;
      this.bounceVy = 0;
      return;
    }
    const wallAway = this.getBlockingTileAwayNormal(blockedCenterX, blockedCenterY, impactVx, impactVy);
    const headingRadians = degreesToRadians(this.player.angleDeg);
    const forwardX = Math.cos(headingRadians);
    const forwardY = Math.sin(headingRadians);
    const rightX = -forwardY;
    const rightY = forwardX;
    let lateralSign = Math.sign(wallAway.x * rightX + wallAway.y * rightY);
    if (lateralSign === 0) {
      lateralSign = Math.sign((-impactVx / impactLength) * rightX + (-impactVy / impactLength) * rightY);
    }

    let reboundX = forwardX;
    let reboundY = forwardY;
    if (lateralSign !== 0) {
      reboundX += rightX * lateralSign;
      reboundY += rightY * lateralSign;
    } else if (wallAway.x * forwardX + wallAway.y * forwardY < 0) {
      reboundX = wallAway.x;
      reboundY = wallAway.y;
    }

    const reboundLength = Math.sqrt(reboundX * reboundX + reboundY * reboundY);
    reboundX /= reboundLength;
    reboundY /= reboundLength;

    const clearedX = this.player.x + wallAway.x * BOUNCE_CLEARANCE_PIXELS;
    const clearedY = this.player.y + wallAway.y * BOUNCE_CLEARANCE_PIXELS;
    const clearedCenterX = clearedX + this.player.width / 2;
    const clearedCenterY = clearedY + this.player.height / 2;
    if (!isBlockingTile(this.getTileAtWorld(clearedCenterX, clearedCenterY))) {
      this.player.x = this.clamp(clearedX, 0, this.tileMap.worldWidth - this.player.width);
      this.player.y = this.clamp(clearedY, 0, this.tileMap.worldHeight - this.player.height);
    }
    this.bounceVx = reboundX * BOUNCE_IMPULSE;
    this.bounceVy = reboundY * BOUNCE_IMPULSE;
    this.bounceCollisionCooldownMs = BOUNCE_COLLISION_COOLDOWN_MS;
    this.player.speed = SPEED_LEVELS[this.player.speedLevel];
  }

  private getBlockingTileAwayNormal(blockedCenterX: number, blockedCenterY: number, fallbackVx: number, fallbackVy: number): MicroRacerPoint {
    const blockedCellX = Math.floor(blockedCenterX / MICRO_RACER_TILE_SIZE);
    const blockedCellY = Math.floor(blockedCenterY / MICRO_RACER_TILE_SIZE);
    const tileCenterX = blockedCellX * MICRO_RACER_TILE_SIZE + MICRO_RACER_TILE_SIZE / 2;
    const tileCenterY = blockedCellY * MICRO_RACER_TILE_SIZE + MICRO_RACER_TILE_SIZE / 2;
    const playerCenterX = this.player.x + this.player.width / 2;
    const playerCenterY = this.player.y + this.player.height / 2;
    const awayX = playerCenterX - tileCenterX;
    const awayY = playerCenterY - tileCenterY;
    const awayLength = Math.sqrt(awayX * awayX + awayY * awayY);
    if (awayLength > 0) {
      return {
        x: awayX / awayLength,
        y: awayY / awayLength,
      };
    }

    const fallbackLength = Math.sqrt(fallbackVx * fallbackVx + fallbackVy * fallbackVy);
    if (fallbackLength > 0) {
      return {
        x: -fallbackVx / fallbackLength,
        y: -fallbackVy / fallbackLength,
      };
    }
    return { x: 0, y: 0 };
  }

  private decayBounce(dt: number): void {
    this.bounceVx = this.decayVelocity(this.bounceVx, dt);
    this.bounceVy = this.decayVelocity(this.bounceVy, dt);
  }

  private isBounceActive(): boolean {
    return Math.abs(this.bounceVx) >= BOUNCE_MIN_SPEED || Math.abs(this.bounceVy) >= BOUNCE_MIN_SPEED;
  }

  private decayVelocity(value: number, dt: number): number {
    const decayedVelocity = value * Math.max(0, 1 - BOUNCE_DECAY_PER_SECOND * dt);
    return Math.abs(decayedVelocity) < BOUNCE_MIN_SPEED ? 0 : decayedVelocity;
  }

  private getTerrainSpeedMultiplier(): number {
    const tile = this.getTileUnderPlayer();
    if (tile === 'ramp') {
      return 1.12;
    }
    return 1;
  }

  private getTileUnderPlayer(): MicroRacerTile {
    return this.getTileAtWorld(this.player.x + this.player.width / 2, this.player.y + this.player.height / 2);
  }

  private getTileAtWorld(x: number, y: number): MicroRacerTile {
    const cellX = Math.floor(x / MICRO_RACER_TILE_SIZE);
    const cellY = Math.floor(y / MICRO_RACER_TILE_SIZE);
    return this.getTileAtCell(cellX, cellY);
  }

  private getTileAtCell(cellX: number, cellY: number): MicroRacerTile {
    if (cellX < 0 || cellY < 0 || cellX >= MICRO_RACER_LEVEL_WIDTH || cellY >= MICRO_RACER_LEVEL_HEIGHT) {
      return 'wall';
    }
    return this.terrain[cellY * MICRO_RACER_LEVEL_WIDTH + cellX] ?? 'wall';
  }

  private getCamera(): MicroRacerPoint {
    this.cameraPoint.x = this.clamp(this.player.x + this.player.width / 2 - MICRO_RACER_VIEWPORT_WIDTH / 2, 0, this.tileMap.worldWidth - MICRO_RACER_VIEWPORT_WIDTH);
    this.cameraPoint.y = this.clamp(this.player.y + this.player.height / 2 - MICRO_RACER_VIEWPORT_HEIGHT / 2, 0, this.tileMap.worldHeight - MICRO_RACER_VIEWPORT_HEIGHT);
    return this.cameraPoint;
  }

  private isMissileOutOfBounds(missile: MutableMissile): boolean {
    return missile.x < -missile.width || missile.y < -missile.height || missile.x > this.tileMap.worldWidth || missile.y > this.tileMap.worldHeight;
  }

  private showMessage(message: string, durationMs: number): void {
    this.message = message;
    this.messageUntilMs = this.elapsedMs + durationMs;
  }

  private getMessage(): string {
    if (this.elapsedMs < this.messageUntilMs) {
      return this.message;
    }
    if (this.player.isInTunnel) {
      return 'TUNNEL';
    }
    if (this.player.isAirborne) {
      return 'AIRBORNE';
    }
    return '';
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
  }
}

function createMicroRacerTerrain(): MicroRacerTile[] {
  const tiles: MicroRacerTile[] = [];
  for (let i = 0; i < MICRO_RACER_LEVEL_WIDTH * MICRO_RACER_LEVEL_HEIGHT; i++) {
    tiles.push('grass');
  }

  drawThickLine(tiles, 18, 35, 9, 30, 5, 'road');
  drawThickLine(tiles, 9, 30, 7, 24, 5, 'road');
  drawThickLine(tiles, 7, 24, 10, 15, 5, 'road');
  drawThickLine(tiles, 10, 15, 20, 9, 5, 'road');
  drawThickLine(tiles, 20, 9, 32, 6, 5, 'road');
  drawThickLine(tiles, 32, 6, 43, 6, 5, 'road');
  drawThickLine(tiles, 43, 6, 37, 13, 5, 'road');
  drawThickLine(tiles, 37, 13, 35, 22, 5, 'road');
  drawThickLine(tiles, 35, 22, 24, 22, 5, 'road');
  drawThickLine(tiles, 24, 22, 13, 28, 5, 'road');
  drawThickLine(tiles, 13, 28, 23, 34, 5, 'road');
  drawThickLine(tiles, 23, 34, 31, 30, 5, 'road');
  drawThickLine(tiles, 31, 30, 35, 20, 5, 'road');
  drawThickLine(tiles, 35, 20, 46, 10, 5, 'road');
  drawThickLine(tiles, 46, 10, 55, 14, 5, 'road');
  drawThickLine(tiles, 55, 14, 56, 31, 5, 'road');
  drawThickLine(tiles, 56, 31, 51, 39, 5, 'road');
  drawThickLine(tiles, 51, 39, 40, 41, 5, 'road');
  drawThickLine(tiles, 40, 41, 33, 34, 5, 'road');
  drawThickLine(tiles, 33, 34, 18, 35, 5, 'road');

  drawThickLine(tiles, 33, 33, 35, 23, 4, 'road');
  drawThickLine(tiles, 35, 23, 35, 13, 4, 'road');
  drawThickLine(tiles, 35, 13, 31, 7, 4, 'road');

  fillRect(tiles, 5, 8, 4, 5, 'wall');
  fillRect(tiles, 15, 17, 5, 5, 'wall');
  fillRect(tiles, 43, 19, 6, 11, 'wall');
  fillRect(tiles, 42, 33, 7, 4, 'wall');
  fillRect(tiles, 24, 12, 5, 5, 'wall');

  fillRect(tiles, 10, 26, 7, 4, 'tunnel');
  fillRect(tiles, 23, 33, 6, 3, 'tunnel');
  fillRect(tiles, 33, 13, 5, 9, 'tunnel');
  fillRect(tiles, 31, 33, 7, 3, 'ramp');
  fillRect(tiles, 31, 21, 8, 3, 'ramp');
  fillRect(tiles, 17, 33, 4, 3, 'start');

  addCurbs(tiles);
  fillRect(tiles, 10, 26, 7, 4, 'tunnel');
  fillRect(tiles, 23, 33, 6, 3, 'tunnel');
  fillRect(tiles, 33, 13, 5, 9, 'tunnel');
  fillRect(tiles, 31, 33, 7, 3, 'ramp');
  fillRect(tiles, 31, 21, 8, 3, 'ramp');
  fillRect(tiles, 17, 33, 4, 3, 'start');
  return tiles;
}

function drawThickLine(
  tiles: MicroRacerTile[],
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  thickness: number,
  tile: MicroRacerTile,
): void {
  const dx = endX - startX;
  const dy = endY - startY;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(startX + dx * i / steps);
    const y = Math.round(startY + dy * i / steps);
    fillRect(tiles, x - Math.floor(thickness / 2), y - Math.floor(thickness / 2), thickness, thickness, tile);
  }
}

function addCurbs(tiles: MicroRacerTile[]): void {
  const copy = tiles.slice();
  for (let y = 1; y < MICRO_RACER_LEVEL_HEIGHT - 1; y++) {
    for (let x = 1; x < MICRO_RACER_LEVEL_WIDTH - 1; x++) {
      const index = y * MICRO_RACER_LEVEL_WIDTH + x;
      if (copy[index] !== 'grass') {
        continue;
      }
      if (
        isTrackTile(copy[index - 1]) ||
        isTrackTile(copy[index + 1]) ||
        isTrackTile(copy[index - MICRO_RACER_LEVEL_WIDTH]) ||
        isTrackTile(copy[index + MICRO_RACER_LEVEL_WIDTH])
      ) {
        tiles[index] = 'curb';
      }
    }
  }
}

function fillRect(tiles: MicroRacerTile[], x: number, y: number, width: number, height: number, tile: MicroRacerTile): void {
  for (let row = y; row < y + height; row++) {
    for (let column = x; column < x + width; column++) {
      if (row >= 0 && row < MICRO_RACER_LEVEL_HEIGHT && column >= 0 && column < MICRO_RACER_LEVEL_WIDTH) {
        tiles[row * MICRO_RACER_LEVEL_WIDTH + column] = tile;
      }
    }
  }
}

function createEmptyTileSnapshot(): MicroRacerTileSnapshot {
  return {
    id: '',
    layerId: '',
    cellX: 0,
    cellY: 0,
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    kind: 'grass',
    uri: '',
    gid: 0,
    connectsUp: false,
    connectsDown: false,
    connectsLeft: false,
    connectsRight: false,
  };
}

function isTrackTile(tile: MicroRacerTile): boolean {
  return tile === 'road' || tile === 'tunnel' || tile === 'ramp' || tile === 'start';
}

function isBlockingTile(tile: MicroRacerTile): boolean {
  return !isTrackTile(tile);
}

function tileToGid(tile: MicroRacerTile): number {
  if (tile === 'grass') return 0;
  if (tile === 'road') return 2;
  if (tile === 'curb') return 3;
  if (tile === 'wall') return 4;
  if (tile === 'tunnel') return 5;
  if (tile === 'ramp') return 6;
  return 7;
}

function gidToTile(gid: number): MicroRacerTile {
  if (gid === 2) return 'road';
  if (gid === 3) return 'curb';
  if (gid === 4) return 'wall';
  if (gid === 5) return 'tunnel';
  if (gid === 6) return 'ramp';
  if (gid === 7) return 'start';
  return 'grass';
}

function normalizeAngle(angle: number): number {
  let normalized = angle % 360;
  if (normalized < 0) {
    normalized += 360;
  }
  return normalized;
}

function degreesToRadians(degrees: number): number {
  return degrees * Math.PI / 180;
}

function cellCenter(x: number, y: number): MicroRacerPoint {
  return {
    x: x * TILE_SIZE + TILE_SIZE / 2,
    y: y * TILE_SIZE + TILE_SIZE / 2,
  };
}

function rectsOverlap(left: MicroRacerRect, right: MicroRacerRect): boolean {
  return left.x < right.x + right.width &&
    left.x + left.width > right.x &&
    left.y < right.y + right.height &&
    left.y + left.height > right.y;
}
