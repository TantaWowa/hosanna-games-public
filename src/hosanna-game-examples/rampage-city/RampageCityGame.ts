import {
  RampageCityEnemyFireIntensity,
  RampageCityEnemySpawnPressure,
  RampageCityLevelConfig,
  createRampageCityLevelBuildings,
  getRampageCityLevelConfig,
  getRampageCityLevelCount,
} from './RampageCityLevels';

export type RampageCityDirection = '' | 'left' | 'right' | 'up' | 'down';
export type RampageCitySound = 'punch' | 'crumble' | 'eat' | 'hurt' | 'win';

export interface RampageCityInputState {
  direction: RampageCityDirection;
  action: boolean;
}

export interface RampageCityRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RampageCityPlayerSnapshot extends RampageCityRect {
  health: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  isClimbing: boolean;
  isGrounded: boolean;
  isDucking: boolean;
  isGroundPounding: boolean;
  punchMs: number;
}

export interface RampageCityBuildingSnapshot extends RampageCityRect {
  id: string;
  floors: number;
  columns: number;
  damage: number;
  maxDamage: number;
  collapseProgress: number;
  isCollapsed: boolean;
}

export interface RampageCityWindowSnapshot extends RampageCityRect {
  id: string;
  buildingId: string;
  kind: 'empty' | 'person' | 'food' | 'soldier';
  damage: number;
  isBroken: boolean;
}

export interface RampageCityProjectileSnapshot extends RampageCityRect {
  id: string;
}

export interface RampageCityHelicopterSnapshot extends RampageCityRect {
  id: string;
  facing: 1 | -1;
}

export interface RampageCityGroundEnemySnapshot extends RampageCityRect {
  id: string;
  kind: 'soldier' | 'tank';
  facing: 1 | -1;
  isStunned: boolean;
}

export interface RampageCityDebrisSnapshot extends RampageCityRect {
  id: string;
  opacity: number;
}

export interface RampageCitySnapshot {
  worldWidth: number;
  worldHeight: number;
  cameraX: number;
  viewportWidth: number;
  player: RampageCityPlayerSnapshot;
  buildings: RampageCityBuildingSnapshot[];
  windows: RampageCityWindowSnapshot[];
  helicopters: RampageCityHelicopterSnapshot[];
  groundEnemies: RampageCityGroundEnemySnapshot[];
  projectiles: RampageCityProjectileSnapshot[];
  debris: RampageCityDebrisSnapshot[];
  score: number;
  city: number;
  elapsedMs: number;
  isGameOver: boolean;
  isWon: boolean;
  message: string;
  soundEvents: RampageCitySound[];
}

interface MutableBuilding extends RampageCityBuildingSnapshot {
  floorHeight: number;
  columnWidth: number;
  collapseMs: number;
}

interface MutableWindow extends RampageCityWindowSnapshot {
  cellX: number;
  cellY: number;
}

interface MutableProjectile extends RampageCityProjectileSnapshot {
  vx: number;
  vy: number;
  active: boolean;
}

interface MutableHelicopter extends RampageCityHelicopterSnapshot {
  baseY: number;
  speed: number;
  shootCooldownMs: number;
  active: boolean;
}

interface MutableGroundEnemy extends RampageCityGroundEnemySnapshot {
  speed: number;
  shootCooldownMs: number;
  stunnedMs: number;
  active: boolean;
}

interface MutableDebris extends RampageCityDebrisSnapshot {
  vy: number;
  remainingMs: number;
}

const WORLD_WIDTH = 1680;
const WORLD_HEIGHT = 760;
const VIEWPORT_WIDTH = 1120;
const GROUND_Y = 650;
const PLAYER_WIDTH = 70;
const PLAYER_HEIGHT = 112;
const PLAYER_SPEED = 265;
const CLIMB_SPEED = 210;
const GRAVITY = 1650;
const JUMP_VELOCITY = -620;
const JUMP_X_VELOCITY = 285;
const GROUND_POUND_VELOCITY = 1100;
const GROUND_POUND_STUN_RADIUS = 180;
const GROUND_POUND_BUILDING_RADIUS = 120;
const GROUND_POUND_STUN_MS = 1300;
const CLIMB_LATCH_COOLDOWN_MS = 900;
const PUNCH_MS = 180;
const PUNCH_COOLDOWN_MS = 250;
const COLLAPSE_MS = 900;
const PROJECTILE_SPEED = 320;
const PROJECTILE_SIZE = 10;
const WINDOW_SOLDIER_PROJECTILE_SIZE = PROJECTILE_SIZE + 5;
const MAX_ACTIVE_PROJECTILES = 6;
const HIGH_PROJECTILE_Y = GROUND_Y - 96;
const LOW_PROJECTILE_Y = GROUND_Y - 40;
const HELICOPTER_PROJECTILE_Y_OFFSET = 28;
const SOLDIER_PROJECTILE_Y_OFFSET = 24;
const TANK_PROJECTILE_Y_OFFSET = 18;
const SOLDIER_WIDTH = 42;
const SOLDIER_HEIGHT = 56;
const TANK_WIDTH = 96;
const TANK_HEIGHT = 46;
const MAX_GROUND_ENEMIES = 5;
const STEP_MS = 16;
const MAX_FRAME_STEPS = 5;

type ProjectileSourceKind = 'windowSoldier' | 'soldier' | 'tank' | 'helicopter';

interface ProjectileSourceConfig {
  fireIntervalMs: number;
  speed: number;
  angles: number[];
}

const PROJECTILE_SOURCE_CONFIG: Record<ProjectileSourceKind, ProjectileSourceConfig> = {
  windowSoldier: { fireIntervalMs: 5200, speed: PROJECTILE_SPEED * 0.82, angles: [0] },
  soldier: { fireIntervalMs: 1900, speed: PROJECTILE_SPEED, angles: [0, 45] },
  tank: { fireIntervalMs: 2450, speed: PROJECTILE_SPEED * 0.82, angles: [0, 30, 45, 60] },
  helicopter: { fireIntervalMs: 2600, speed: PROJECTILE_SPEED * 0.92, angles: [0, 30, 45, 60] },
};

const PROJECTILE_INTENSITY_INTERVAL_MULTIPLIER: Record<RampageCityEnemyFireIntensity, number> = {
  1: 2.7,
  2: 1.65,
  3: 1,
};

/** Construction-time copy of a projectile source config; the (read-only)
 * angles array is shared with the base table. */
function copyProjectileSourceConfig(base: ProjectileSourceConfig): ProjectileSourceConfig {
  return { fireIntervalMs: base.fireIntervalMs, speed: base.speed, angles: base.angles };
}

const GROUND_ENEMY_SPAWN_CONFIG: Record<RampageCityEnemySpawnPressure, { firstSpawnMs: number; intervalMs: number; maxEnemies: number }> = {
  low: { firstSpawnMs: 1900, intervalMs: 4200, maxEnemies: 3 },
  medium: { firstSpawnMs: 1400, intervalMs: 3200, maxEnemies: 4 },
  high: { firstSpawnMs: 900, intervalMs: 2200, maxEnemies: MAX_GROUND_ENEMIES },
};

export class RampageCityGame {
  private player: RampageCityPlayerSnapshot = this.createPlayer();
  private buildings: MutableBuilding[] = [];
  private windows: MutableWindow[] = [];
  private helicopters: MutableHelicopter[] = [];
  private groundEnemies: MutableGroundEnemy[] = [];
  private projectiles: MutableProjectile[] = [];
  private debris: MutableDebris[] = [];
  private scoreValue = 0;
  private cityValue = 1;
  private elapsedMs = 0;
  private accumulatedMs = 0;
  private actionCooldownMs = 0;
  private climbLatchCooldownMs = 0;
  private nextWindowSoldierProjectileMs = 1400;
  private nextGroundEnemySpawnMs = 900;
  private climbingBuildingId = '';
  private previousDirection: RampageCityDirection = '';
  private projectileGeneration = 0;
  private volleyGeneration = 0;
  private helicopterVolleyGeneration = 0;
  private groundEnemyGeneration = 0;
  private debrisGeneration = 0;
  private isGameOverValue = false;
  private isWonValue = false;
  private readonly soundEvents: RampageCitySound[] = [];
  /** Reused snapshot plumbing (zero per-frame allocation): tick()/
   * getRenderSnapshot() expose live state and refilled active-entity views;
   * getSnapshot() deep-copies for tests. */
  private readonly helicoptersView: MutableHelicopter[] = [];
  private readonly groundEnemiesView: MutableGroundEnemy[] = [];
  private readonly projectilesView: MutableProjectile[] = [];
  private liveSnapshot?: RampageCitySnapshot;
  /** Hoisted scratch state (initialized at construction so the object shape
   * stays stable): reused rects/vectors/arrays keep the 16ms sim loop free of
   * per-step allocations (RAMPAGE-1/2/6/7/8/9). */
  private readonly _moveRect: RampageCityRect = { x: 0, y: 0, width: 0, height: 0 };
  private readonly _punchRect: RampageCityRect = { x: 0, y: 0, width: 0, height: 0 };
  private readonly _altPunchRect: RampageCityRect = { x: 0, y: 0, width: 0, height: 0 };
  private readonly _duckHitbox: RampageCityRect = { x: 0, y: 0, width: 0, height: 0 };
  private readonly _velocityScratch = { vx: 0, vy: 0 };
  private readonly _groundPoundBuildings: MutableBuilding[] = [];
  private readonly _groundPoundWindows: MutableWindow[] = [];
  private readonly _groundPoundRoofWindows: MutableWindow[] = [];
  /** Per-level projectile source configs, rescaled once in startCurrentLevel
   * (RAMPAGE-4) so the per-step lookup is a plain field read. */
  private readonly _levelSourceConfigs: Record<ProjectileSourceKind, ProjectileSourceConfig> = {
    windowSoldier: copyProjectileSourceConfig(PROJECTILE_SOURCE_CONFIG.windowSoldier),
    soldier: copyProjectileSourceConfig(PROJECTILE_SOURCE_CONFIG.soldier),
    tank: copyProjectileSourceConfig(PROJECTILE_SOURCE_CONFIG.tank),
    helicopter: copyProjectileSourceConfig(PROJECTILE_SOURCE_CONFIG.helicopter),
  };

  constructor() {
    this.reset();
  }

  reset(): void {
    this.cityValue = 1;
    this.scoreValue = 0;
    this.startCurrentLevel(true);
  }

  private startCurrentLevel(clearSoundEvents: boolean): void {
    this.refreshLevelSourceConfigs();
    this.player = this.createPlayer();
    this.buildings = this.createBuildings();
    this.windows = this.createWindows();
    this.helicopters = this.createHelicopters();
    this.groundEnemies = [];
    this.projectiles = [];
    this.debris = [];
    this.elapsedMs = 0;
    this.accumulatedMs = 0;
    this.actionCooldownMs = 0;
    this.climbLatchCooldownMs = 0;
    this.nextWindowSoldierProjectileMs = this.getWindowSoldierInitialDelayMs();
    this.nextGroundEnemySpawnMs = this.getGroundEnemySpawnConfig().firstSpawnMs;
    this.climbingBuildingId = '';
    this.previousDirection = '';
    this.projectileGeneration = 0;
    this.volleyGeneration = 0;
    this.helicopterVolleyGeneration = 0;
    this.groundEnemyGeneration = 0;
    this.debrisGeneration = 0;
    this.isGameOverValue = false;
    this.isWonValue = false;
    if (clearSoundEvents) {
      this.soundEvents.length = 0;
    }
  }

  tick(deltaMs: number, input: RampageCityInputState): RampageCitySnapshot {
    this.advance(deltaMs, input);
    return this.getRenderSnapshot();
  }

  getSnapshot(): RampageCitySnapshot {
    const snapshot = this.getRenderSnapshot();
    return {
      ...snapshot,
      player: { ...snapshot.player },
      buildings: snapshot.buildings.map((building) => ({ ...building })),
      windows: snapshot.windows.map((window) => ({ ...window })),
      helicopters: snapshot.helicopters.map((helicopter) => ({ ...helicopter })),
      groundEnemies: snapshot.groundEnemies.map((enemy) => ({ ...enemy })),
      projectiles: snapshot.projectiles.map((projectile) => ({ ...projectile })),
      debris: snapshot.debris.map((item) => ({ ...item })),
      soundEvents: [...snapshot.soundEvents],
    };
  }

  getRenderSnapshot(): RampageCitySnapshot {
    this.refillActiveView(this.helicopters, this.helicoptersView);
    this.refillActiveView(this.groundEnemies, this.groundEnemiesView);
    this.refillActiveView(this.projectiles, this.projectilesView);
    let snapshot = this.liveSnapshot;
    if (!snapshot) {
      snapshot = {
        worldWidth: WORLD_WIDTH,
        worldHeight: WORLD_HEIGHT,
        cameraX: 0,
        viewportWidth: VIEWPORT_WIDTH,
        player: this.player,
        buildings: this.buildings,
        windows: this.windows,
        helicopters: this.helicoptersView,
        groundEnemies: this.groundEnemiesView,
        projectiles: this.projectilesView,
        debris: this.debris,
        score: 0,
        city: 1,
        elapsedMs: 0,
        isGameOver: false,
        isWon: false,
        message: '',
        soundEvents: this.soundEvents,
      };
      this.liveSnapshot = snapshot;
    }
    snapshot.cameraX = this.getCameraX();
    snapshot.player = this.player;
    snapshot.buildings = this.buildings;
    snapshot.windows = this.windows;
    snapshot.debris = this.debris;
    snapshot.score = this.scoreValue;
    snapshot.city = this.cityValue;
    snapshot.elapsedMs = this.elapsedMs;
    snapshot.isGameOver = this.isGameOverValue;
    snapshot.isWon = this.isWonValue;
    snapshot.message = this.getMessage();
    return snapshot;
  }

  /** Refill a reused active-entity view without allocating a filter array. */
  private refillActiveView<T extends { active: boolean }>(source: T[], view: T[]): void {
    view.length = 0;
    for (let i = 0; i < source.length; i++) {
      if (source[i].active) {
        view.push(source[i]);
      }
    }
  }

  private advance(deltaMs: number, input: RampageCityInputState): void {
    this.soundEvents.length = 0;
    if (this.isGameOverValue || this.isWonValue) {
      return;
    }
    this.accumulatedMs += Math.min(Math.max(deltaMs, 0), 80);
    let steps = 0;
    while (this.accumulatedMs >= STEP_MS && steps < MAX_FRAME_STEPS) {
      this.step(STEP_MS / 1000, input);
      this.accumulatedMs -= STEP_MS;
      steps++;
    }
  }

  private step(dt: number, input: RampageCityInputState): void {
    this.elapsedMs += STEP_MS;
    this.actionCooldownMs = Math.max(0, this.actionCooldownMs - STEP_MS);
    this.climbLatchCooldownMs = Math.max(0, this.climbLatchCooldownMs - STEP_MS);
    this.player.punchMs = Math.max(0, this.player.punchMs - STEP_MS);
    this.player.isDucking = false;

    const currentClimbBuilding = this.getCurrentClimbBuilding();
    if (!currentClimbBuilding) {
      // The climb can end without a landing (e.g. the building started
      // collapsing) — clear the stale flag so roof landings work on the way
      // down instead of the monster falling through them.
      this.player.isClimbing = false;
    }
    if (currentClimbBuilding) {
      this.player.isClimbing = true;
      this.snapPlayerToBuildingSide(currentClimbBuilding);
      this.player.vx = 0;
      this.player.vy = 0;
      this.player.isGrounded = false;
      if ((input.direction === 'right' && this.player.facing === 1) || (input.direction === 'left' && this.player.facing === -1)) {
        this.jumpOffBuilding();
        this.applyAirPhysics(dt);
      } else if (input.direction === 'right' || input.direction === 'left') {
        this.player.facing = input.direction === 'right' ? 1 : -1;
      } else if (input.direction === 'up') {
        const roofY = currentClimbBuilding.y - this.player.height;
        this.player.y = Math.max(roofY, this.player.y - CLIMB_SPEED * dt);
        if (this.player.y + this.player.height <= currentClimbBuilding.y + 24) {
          this.mountBuildingRoof(currentClimbBuilding);
        }
      } else if (input.direction === 'down') {
        this.player.y = Math.min(GROUND_Y - PLAYER_HEIGHT, this.player.y + CLIMB_SPEED * dt);
      }
    } else {
      if (input.direction === 'down' && this.player.isGrounded) {
        this.player.isDucking = true;
      } else if (input.direction === 'up' && this.player.isGrounded && this.previousDirection !== 'up') {
        this.startJump();
      } else if (input.direction === 'down' && !this.player.isGrounded && !this.player.isClimbing && !this.player.isGroundPounding) {
        this.startGroundPound();
      } else if (input.direction === 'left' && this.player.isGrounded) {
        this.player.facing = -1;
        this.movePlayer(-PLAYER_SPEED * dt);
      } else if (input.direction === 'right' && this.player.isGrounded) {
        this.player.facing = 1;
        this.movePlayer(PLAYER_SPEED * dt);
      }
      this.applyAirPhysics(dt);
    }

    if (input.action && input.direction !== 'down' && this.actionCooldownMs <= 0) {
      this.punch();
    }

    this.updateProjectiles(dt);
    this.updateHelicopters(dt);
    this.updateGroundEnemies(dt);
    this.updateDebris(dt);
    this.updateBuildingCollapse();
    this.maybeSpawnGroundEnemy();
    this.maybeSpawnWindowSoldierProjectile();
    this.checkWin();
    this.previousDirection = input.direction;
  }

  private movePlayer(dx: number): void {
    const targetX = Math.max(8, Math.min(WORLD_WIDTH - PLAYER_WIDTH - 8, this.player.x + dx));
    if (this.isPlayerOnGroundLevel()) {
      this.player.x = targetX;
      return;
    }
    const blockingBuilding = this.findBlockingBuilding(this.fillMoveRect(targetX));
    if (!blockingBuilding) {
      this.player.x = targetX;
      return;
    }
    if (dx > 0) {
      this.player.x = blockingBuilding.x - this.player.width + 2;
    } else if (dx < 0) {
      this.player.x = blockingBuilding.x + blockingBuilding.width - 2;
    }
  }

  private applyAirPhysics(dt: number): void {
    if (this.player.isGrounded) {
      const surfaceY = this.getStandingSurfaceY();
      if (surfaceY !== undefined) {
        this.landOnSurface(surfaceY);
        return;
      }
      this.player.isGrounded = false;
    }
    const previousBottom = this.player.y + this.player.height;
    this.player.vy += GRAVITY * dt;
    this.player.y += this.player.vy * dt;
    this.moveAirbornePlayer(this.player.vx * dt);
    if (this.player.isGroundPounding) {
      this.destroyGroundPoundedEnemy(previousBottom);
    }
    if (!this.player.isClimbing) {
      const landingY = this.getLandingSurfaceY(previousBottom);
      if (landingY !== undefined) {
        this.landOnSurface(landingY);
        return;
      }
    }
    this.tryLatchOntoBuilding();
    if (this.player.y >= GROUND_Y - PLAYER_HEIGHT) {
      this.landOnSurface(GROUND_Y);
    }
  }

  private moveAirbornePlayer(dx: number): void {
    if (dx === 0) {
      return;
    }
    const targetX = Math.max(8, Math.min(WORLD_WIDTH - PLAYER_WIDTH - 8, this.player.x + dx));
    if (this.climbLatchCooldownMs > 0) {
      this.player.x = targetX;
      return;
    }
    const blockingBuilding = this.findBlockingBuilding(this.fillMoveRect(targetX));
    if (!blockingBuilding) {
      this.player.x = targetX;
      return;
    }
    if (!this.canLatchOntoBuildingSide(blockingBuilding) || !this.isMovingIntoBuildingSide(blockingBuilding, dx)) {
      this.player.x = targetX;
      return;
    }
    this.player.x = dx > 0 ? blockingBuilding.x - this.player.width + 2 : blockingBuilding.x + blockingBuilding.width - 2;
    this.latchOntoBuilding(blockingBuilding);
  }

  /** Reused candidate-position rect for movement collision checks (RAMPAGE-1/2). */
  private fillMoveRect(targetX: number): RampageCityRect {
    this._moveRect.x = targetX;
    this._moveRect.y = this.player.y;
    this._moveRect.width = this.player.width;
    this._moveRect.height = this.player.height;
    return this._moveRect;
  }

  /** Indexed replacement for the previous `.find()` closure scan (RAMPAGE-1/2). */
  private findBlockingBuilding(rect: RampageCityRect): MutableBuilding | undefined {
    for (let i = 0; i < this.buildings.length; i++) {
      const building = this.buildings[i];
      if (this.isIntactBuilding(building) && this.rectsOverlap(rect, building)) {
        return building;
      }
    }
    return undefined;
  }

  private startJump(): void {
    this.player.vy = JUMP_VELOCITY;
    this.player.vx = JUMP_X_VELOCITY * this.player.facing;
    this.player.isGrounded = false;
    this.player.isGroundPounding = false;
  }

  private startGroundPound(): void {
    this.player.vx = 0;
    this.player.vy = Math.max(this.player.vy, GROUND_POUND_VELOCITY);
    this.player.isGroundPounding = true;
    this.climbLatchCooldownMs = CLIMB_LATCH_COOLDOWN_MS;
  }

  private jumpOffBuilding(): void {
    this.climbingBuildingId = '';
    this.player.isClimbing = false;
    this.player.isGrounded = false;
    this.player.isGroundPounding = false;
    this.player.vy = JUMP_VELOCITY;
    this.player.vx = JUMP_X_VELOCITY * this.player.facing;
    this.climbLatchCooldownMs = CLIMB_LATCH_COOLDOWN_MS;
  }

  private landOnSurface(surfaceY: number): void {
    const wasGroundPounding = this.player.isGroundPounding;
    this.player.y = surfaceY - this.player.height;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.isGrounded = true;
    this.player.isClimbing = false;
    this.player.isGroundPounding = false;
    this.climbingBuildingId = '';
    if (wasGroundPounding) {
      this.applyGroundPoundImpact(surfaceY);
    }
  }

  private mountBuildingRoof(building: MutableBuilding): void {
    if (this.player.x + this.player.width <= building.x + 12) {
      this.player.x = building.x + 4;
    } else if (this.player.x >= building.x + building.width - 12) {
      this.player.x = building.x + building.width - this.player.width - 4;
    }
    this.landOnSurface(building.y);
  }

  private punch(): void {
    this.player.punchMs = PUNCH_MS;
    this.actionCooldownMs = PUNCH_COOLDOWN_MS;
    this.soundEvents.push('punch');
    // RAMPAGE-7: reused scratch rects. _punchRect is the base punch box;
    // _altPunchRect is rebuilt sequentially for the enemy/air/ground-floor
    // variants (each fully overwritten before use).
    const punchRect = this._punchRect;
    punchRect.x = this.player.facing === 1 ? this.player.x + this.player.width - 6 : this.player.x - 36;
    punchRect.y = this.player.y + 28;
    punchRect.width = 40;
    punchRect.height = 36;
    const enemyPunchRect = this._altPunchRect;
    enemyPunchRect.x = punchRect.x;
    enemyPunchRect.y = this.player.y + 24;
    enemyPunchRect.width = punchRect.width;
    enemyPunchRect.height = 56;
    const targetEnemy = this.getPunchedGroundEnemy(enemyPunchRect);
    if (targetEnemy) {
      this.destroyGroundEnemy(targetEnemy);
      return;
    }
    const targetHelicopter = this.getPunchedHelicopter(punchRect);
    if (targetHelicopter) {
      this.destroyHelicopter(targetHelicopter);
      return;
    }
    const targetGroundFloorWindow = this.getPunchedGroundFloorWindow(punchRect);
    if (targetGroundFloorWindow) {
      this.breakWindow(targetGroundFloorWindow);
      return;
    }
    for (let i = 0; i < this.windows.length; i++) {
      const window = this.windows[i];
      if (!window.isBroken && this.isReachableWindow(window) && this.rectsOverlap(window, punchRect)) {
        this.breakWindow(window);
        return;
      }
    }
  }

  private destroyGroundEnemy(enemy: MutableGroundEnemy): void {
    enemy.active = false;
    this.scoreValue += enemy.kind === 'tank' ? 350 : 175;
    this.spawnDebris(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, enemy.kind === 'tank' ? 12 : 7);
    this.soundEvents.push('crumble');
  }

  private destroyHelicopter(helicopter: MutableHelicopter): void {
    helicopter.active = false;
    this.scoreValue += 500;
    this.spawnDebris(helicopter.x + helicopter.width / 2, helicopter.y + helicopter.height / 2, 12);
    this.soundEvents.push('crumble');
  }

  private getPunchedGroundEnemy(punchRect: RampageCityRect): MutableGroundEnemy | undefined {
    const punchCenter = this.centerX(punchRect);
    let target: MutableGroundEnemy | undefined;
    let targetDistance = 0;
    for (let i = 0; i < this.groundEnemies.length; i++) {
      const enemy = this.groundEnemies[i];
      if (!enemy.active || !this.rectsOverlap(enemy, punchRect)) {
        continue;
      }
      const distance = Math.abs(this.centerX(enemy) - punchCenter);
      if (!target || distance < targetDistance) {
        target = enemy;
        targetDistance = distance;
      }
    }
    return target;
  }

  private getPunchedHelicopter(punchRect: RampageCityRect): MutableHelicopter | undefined {
    if (this.player.isGrounded || this.player.isClimbing) {
      return undefined;
    }
    const airPunchRect = this._altPunchRect;
    airPunchRect.x = punchRect.x;
    airPunchRect.y = this.player.y + 8;
    airPunchRect.width = punchRect.width;
    airPunchRect.height = 78;
    const punchCenter = this.centerX(airPunchRect);
    let target: MutableHelicopter | undefined;
    let targetDistance = 0;
    for (let i = 0; i < this.helicopters.length; i++) {
      const helicopter = this.helicopters[i];
      if (!helicopter.active || !this.rectsOverlap(helicopter, airPunchRect)) {
        continue;
      }
      const distance = Math.abs(this.centerX(helicopter) - punchCenter);
      if (!target || distance < targetDistance) {
        target = helicopter;
        targetDistance = distance;
      }
    }
    return target;
  }

  private getPunchedGroundFloorWindow(punchRect: RampageCityRect): MutableWindow | undefined {
    if (!this.isPlayerOnGroundLevel() || this.player.isClimbing) {
      return undefined;
    }
    const groundFloorPunchRect = this._altPunchRect;
    groundFloorPunchRect.x = punchRect.x;
    groundFloorPunchRect.y = GROUND_Y - 48;
    groundFloorPunchRect.width = punchRect.width;
    groundFloorPunchRect.height = 48;
    const punchCenter = this.centerX(groundFloorPunchRect);
    let target: MutableWindow | undefined;
    let targetDistance = 0;
    for (let i = 0; i < this.windows.length; i++) {
      const window = this.windows[i];
      if (window.isBroken || !this.rectsOverlap(window, groundFloorPunchRect)) {
        continue;
      }
      const building = this.findBuildingById(window.buildingId);
      if (!building || window.cellY !== building.floors - 1 || !this.isReachableWindow(window)) {
        continue;
      }
      const distance = Math.abs(this.centerX(window) - punchCenter);
      if (!target || distance < targetDistance) {
        target = window;
        targetDistance = distance;
      }
    }
    return target;
  }

  private breakWindow(window: MutableWindow): void {
    window.damage += 1;
    window.isBroken = true;
    const building = this.findBuildingById(window.buildingId);
    if (building && this.doesWindowDamageBuilding(window, building)) {
      this.damageBuilding(building, window.x + window.width / 2, window.y + window.height / 2);
    }
    if (window.kind === 'person' || window.kind === 'food') {
      this.player.health = Math.min(100, this.player.health + (window.kind === 'food' ? 18 : 8));
      this.scoreValue += window.kind === 'food' ? 150 : 100;
      this.soundEvents.push('eat');
    } else {
      this.scoreValue += window.kind === 'soldier' ? 125 : 50;
    }
  }

  private damageBuilding(building: MutableBuilding, x: number, y: number): void {
    if (building.isCollapsed) {
      return;
    }
    building.damage += 1;
    this.spawnDebris(x, y, 5);
    if (building.damage >= building.maxDamage && building.collapseMs <= 0 && !building.isCollapsed) {
      building.collapseMs = COLLAPSE_MS;
      building.collapseProgress = 0.01;
      this.scoreValue += 1000;
      this.breakReachableWindowsInBuilding(building.id);
      this.spawnDebris(building.x + building.width / 2, building.y + building.height / 2, 22);
      this.soundEvents.push('crumble');
    }
  }

  private applyGroundPoundImpact(surfaceY: number): void {
    const impactX = this.centerX(this.player);
    let didHit = false;
    const roofBuilding = this.getGroundPoundRoofBuilding(impactX, surfaceY);
    if (roofBuilding) {
      const roofWindows = this.getGroundPoundRoofWindows(roofBuilding);
      for (let windowIndex = 0; windowIndex < roofWindows.length; windowIndex++) {
        const window = roofWindows[windowIndex];
        window.damage += 1;
        window.isBroken = true;
        this.spawnDebris(window.x + window.width / 2, window.y + window.height / 2, 4);
      }
      didHit = roofWindows.length > 0;
    }
    for (let i = 0; i < this.groundEnemies.length; i++) {
      const enemy = this.groundEnemies[i];
      if (!enemy.active) {
        continue;
      }
      const isNearImpact = Math.abs(this.centerX(enemy) - impactX) <= GROUND_POUND_STUN_RADIUS && Math.abs(enemy.y + enemy.height - surfaceY) <= 28;
      if (isNearImpact) {
        enemy.stunnedMs = GROUND_POUND_STUN_MS;
        enemy.isStunned = true;
        enemy.shootCooldownMs = Math.max(enemy.shootCooldownMs, GROUND_POUND_STUN_MS);
        didHit = true;
      }
    }
    const impactedBuildings = this.getGroundPoundBuildings(impactX, surfaceY);
    for (let i = 0; i < impactedBuildings.length; i++) {
      const building = impactedBuildings[i];
      const damageWindows = this.getGroundPoundWindows(building, impactX);
      for (let windowIndex = 0; windowIndex < damageWindows.length; windowIndex++) {
        const window = damageWindows[windowIndex];
        window.damage += 1;
        window.isBroken = true;
      }
      this.damageBuildingFromGroundPound(building, Math.max(building.x, Math.min(building.x + building.width, impactX)));
      didHit = true;
    }
    if (didHit) {
      this.soundEvents.push('crumble');
    }
    this.spawnDebris(impactX, surfaceY - 18, 8);
  }

  private getGroundPoundBuildings(impactX: number, surfaceY: number): MutableBuilding[] {
    const result = this._groundPoundBuildings;
    result.length = 0;
    if (Math.abs(surfaceY - GROUND_Y) > 28) {
      return result;
    }
    for (let i = 0; i < this.buildings.length; i++) {
      const building = this.buildings[i];
      if (
        this.isIntactBuilding(building) &&
        impactX >= building.x - GROUND_POUND_BUILDING_RADIUS &&
        impactX <= building.x + building.width + GROUND_POUND_BUILDING_RADIUS
      ) {
        result.push(building);
      }
    }
    return result;
  }

  private getGroundPoundRoofBuilding(impactX: number, surfaceY: number): MutableBuilding | undefined {
    for (let i = 0; i < this.buildings.length; i++) {
      const building = this.buildings[i];
      if (
        this.isIntactBuilding(building) &&
        Math.abs(surfaceY - building.y) <= 4 &&
        impactX >= building.x - 12 &&
        impactX <= building.x + building.width + 12
      ) {
        return building;
      }
    }
    return undefined;
  }

  private getGroundPoundRoofWindows(building: MutableBuilding): MutableWindow[] {
    const result = this._groundPoundRoofWindows;
    result.length = 0;
    for (let i = 0; i < this.windows.length; i++) {
      const window = this.windows[i];
      if (
        window.buildingId === building.id &&
        window.cellY === 0 &&
        (window.cellX === 0 || window.cellX === building.columns - 1) &&
        !window.isBroken
      ) {
        result.push(window);
      }
    }
    return result;
  }

  private damageBuildingFromGroundPound(building: MutableBuilding, x: number): void {
    if (building.isCollapsed) {
      return;
    }
    building.damage = Math.min(building.maxDamage - 1, building.damage + 1);
    this.spawnDebris(x, GROUND_Y - building.floorHeight / 2, 5);
  }

  private getGroundPoundWindows(building: MutableBuilding, impactX: number): MutableWindow[] {
    const bottomFloor = building.floors - 1;
    const secondFloor = building.floors - 2;
    // Damage-credit windows (side columns on the middle floors) are excluded:
    // they are the only source of collapse credit, so a pound consuming them
    // without crediting damageBuilding could leave too few intact to ever
    // reach the city's collapse threshold.
    // RAMPAGE-6: indexed two-nearest scan (by |centerX - impactX|) into a
    // reused array replaces the previous filter().sort().slice(0, 2) chain.
    let nearest: MutableWindow | undefined;
    let nearestDistance = 0;
    let runnerUp: MutableWindow | undefined;
    let runnerUpDistance = 0;
    for (let i = 0; i < this.windows.length; i++) {
      const window = this.windows[i];
      if (
        window.buildingId !== building.id ||
        (window.cellY !== bottomFloor && window.cellY !== secondFloor) ||
        window.isBroken ||
        this.doesWindowDamageBuilding(window, building)
      ) {
        continue;
      }
      const distance = Math.abs(this.centerX(window) - impactX);
      if (!nearest || distance < nearestDistance) {
        runnerUp = nearest;
        runnerUpDistance = nearestDistance;
        nearest = window;
        nearestDistance = distance;
      } else if (!runnerUp || distance < runnerUpDistance) {
        runnerUp = window;
        runnerUpDistance = distance;
      }
    }
    const result = this._groundPoundWindows;
    result.length = 0;
    if (nearest) {
      result.push(nearest);
    }
    if (runnerUp) {
      result.push(runnerUp);
    }
    return result;
  }

  private destroyGroundPoundedEnemy(previousBottom: number): void {
    const currentBottom = this.player.y + this.player.height;
    let targetEnemy: MutableGroundEnemy | undefined;
    for (let i = 0; i < this.groundEnemies.length; i++) {
      const enemy = this.groundEnemies[i];
      if (
        enemy.active &&
        this.rectsOverlapHorizontally(this.player, enemy) &&
        previousBottom <= enemy.y &&
        currentBottom >= enemy.y &&
        (!targetEnemy || enemy.y < targetEnemy.y)
      ) {
        targetEnemy = enemy;
      }
    }
    if (targetEnemy) {
      this.destroyGroundEnemy(targetEnemy);
    }
  }

  private updateBuildingCollapse(): void {
    for (let i = 0; i < this.buildings.length; i++) {
      const building = this.buildings[i];
      if (building.isCollapsed || building.collapseMs <= 0) {
        continue;
      }
      building.collapseMs = Math.max(0, building.collapseMs - STEP_MS);
      building.collapseProgress = 1 - building.collapseMs / COLLAPSE_MS;
      const crumbleX = building.x + (Math.floor(building.collapseProgress * 9) % 5) * building.columnWidth * 0.45;
      const crumbleY = building.y + building.height * building.collapseProgress;
      this.spawnDebris(crumbleX, crumbleY, 1);
      if (building.collapseMs <= 0) {
        building.isCollapsed = true;
        building.collapseProgress = 1;
        this.spawnDebris(building.x + building.width / 2, GROUND_Y - 44, 14);
      }
    }
  }

  private breakReachableWindowsInBuilding(buildingId: string): void {
    const building = this.findBuildingById(buildingId);
    if (!building) {
      return;
    }
    for (let i = 0; i < this.windows.length; i++) {
      const window = this.windows[i];
      if (window.buildingId === buildingId && this.doesWindowDamageBuilding(window, building)) {
        window.isBroken = true;
      }
    }
  }

  private isReachableWindow(window: MutableWindow): boolean {
    const building = this.findBuildingById(window.buildingId);
    return building !== undefined && (window.cellX === 0 || window.cellX === building.columns - 1);
  }

  /** Indexed replacement for the previous `.find()` id-scan closures. */
  private findBuildingById(buildingId: string): MutableBuilding | undefined {
    for (let i = 0; i < this.buildings.length; i++) {
      if (this.buildings[i].id === buildingId) {
        return this.buildings[i];
      }
    }
    return undefined;
  }

  private doesWindowDamageBuilding(window: MutableWindow, building: MutableBuilding): boolean {
    return window.cellY > 0 && window.cellY < building.floors - 1 && (window.cellX === 0 || window.cellX === building.columns - 1);
  }

  // A building stops being climbable/standable the moment its collapse starts —
  // the rendered shell shrinks during the collapse animation, so treating it as
  // solid would leave the monster hanging or standing in mid air.
  private isIntactBuilding(building: MutableBuilding): boolean {
    return !building.isCollapsed && building.collapseMs <= 0 && building.collapseProgress <= 0;
  }

  private updateProjectiles(dt: number): void {
    // RAMPAGE-9: the hitbox is invariant across the loop — resolve it once.
    const playerHitbox = this.getPlayerHitbox();
    // RAMPAGE-3: in-place write-index compaction replaces the per-step `.filter()`.
    let writeIndex = 0;
    for (let i = 0; i < this.projectiles.length; i++) {
      const projectile = this.projectiles[i];
      if (!projectile.active) {
        continue;
      }
      projectile.x += projectile.vx * dt;
      projectile.y += projectile.vy * dt;
      if (projectile.x < -40 || projectile.x > WORLD_WIDTH + 40 || projectile.y < -40 || projectile.y > GROUND_Y + 80) {
        projectile.active = false;
      } else if (this.rectsOverlap(projectile, playerHitbox)) {
        projectile.active = false;
        this.player.health = Math.max(0, this.player.health - 5);
        this.soundEvents.push('hurt');
        if (this.player.health <= 0) {
          this.isGameOverValue = true;
        }
      }
      if (projectile.active) {
        this.projectiles[writeIndex] = projectile;
        writeIndex++;
      }
    }
    this.projectiles.length = writeIndex;
  }

  private updateHelicopters(dt: number): void {
    for (let i = 0; i < this.helicopters.length; i++) {
      const helicopter = this.helicopters[i];
      if (!helicopter.active) {
        continue;
      }
      helicopter.x += helicopter.speed * dt;
      if (helicopter.x < 120 || helicopter.x > WORLD_WIDTH - 180) {
        helicopter.speed *= -1;
        helicopter.facing = helicopter.speed > 0 ? 1 : -1;
      }
      helicopter.y = helicopter.baseY + ((Math.floor(this.elapsedMs / 240) + i) % 2) * 8;
      helicopter.shootCooldownMs = Math.max(0, helicopter.shootCooldownMs - STEP_MS);
      if (helicopter.shootCooldownMs <= 0) {
        this.spawnHelicopterProjectile(helicopter);
        helicopter.shootCooldownMs = this.getProjectileSourceConfig('helicopter').fireIntervalMs;
      }
    }
  }

  private updateGroundEnemies(dt: number): void {
    // RAMPAGE-3: in-place write-index compaction replaces the per-step `.filter()`.
    let writeIndex = 0;
    for (let i = 0; i < this.groundEnemies.length; i++) {
      const enemy = this.groundEnemies[i];
      if (!enemy.active) {
        continue;
      }
      enemy.stunnedMs = Math.max(0, enemy.stunnedMs - STEP_MS);
      enemy.isStunned = enemy.stunnedMs > 0;
      if (!enemy.isStunned) {
        enemy.x += enemy.speed * dt;
        enemy.facing = enemy.speed > 0 ? 1 : -1;
        enemy.shootCooldownMs = Math.max(0, enemy.shootCooldownMs - STEP_MS);
        if (enemy.x < -120 || enemy.x > WORLD_WIDTH + 120) {
          enemy.active = false;
        } else if (enemy.shootCooldownMs <= 0) {
          this.spawnEnemyProjectile(enemy);
          enemy.shootCooldownMs = this.getProjectileSourceConfig(enemy.kind).fireIntervalMs;
        }
      }
      if (enemy.active) {
        this.groundEnemies[writeIndex] = enemy;
        writeIndex++;
      }
    }
    this.groundEnemies.length = writeIndex;
  }

  private updateDebris(dt: number): void {
    // RAMPAGE-3: in-place write-index compaction replaces the per-step `.filter()`.
    let writeIndex = 0;
    for (let i = 0; i < this.debris.length; i++) {
      const item = this.debris[i];
      item.y += item.vy * dt;
      item.vy += 900 * dt;
      item.remainingMs -= STEP_MS;
      item.opacity = Math.max(0, item.remainingMs / 640);
      if (item.remainingMs > 0) {
        this.debris[writeIndex] = item;
        writeIndex++;
      }
    }
    this.debris.length = writeIndex;
  }

  private maybeSpawnWindowSoldierProjectile(): void {
    // RAMPAGE-4: elapsed-time guard runs before any config lookup.
    if (this.elapsedMs < this.nextWindowSoldierProjectileMs) {
      return;
    }
    const config = this.getProjectileSourceConfig('windowSoldier');
    this.nextWindowSoldierProjectileMs += config.fireIntervalMs;
    if (this.projectiles.length >= MAX_ACTIVE_PROJECTILES) {
      return;
    }
    const soldiers = this.windows.filter((window) => !window.isBroken && window.kind === 'soldier');
    if (soldiers.length === 0) {
      return;
    }
    const shotNumber = this.volleyGeneration;
    this.volleyGeneration++;
    this.projectileGeneration++;
    const soldier = soldiers[shotNumber % soldiers.length];
    const muzzleX = soldier.x + soldier.width / 2;
    const laneY = shotNumber % 2 === 0 ? HIGH_PROJECTILE_Y : LOW_PROJECTILE_Y;
    const facing = this.centerX(this.player) < this.centerX(soldier) ? -1 : 1;
    this.projectiles.push({
      id: `shot-${this.projectileGeneration}`,
      x: muzzleX,
      y: laneY,
      width: WINDOW_SOLDIER_PROJECTILE_SIZE,
      height: WINDOW_SOLDIER_PROJECTILE_SIZE,
      vx: facing * config.speed,
      vy: 0,
      active: true,
    });
  }

  private spawnHelicopterProjectile(helicopter: MutableHelicopter): void {
    if (this.projectiles.length >= MAX_ACTIVE_PROJECTILES || !helicopter.active) {
      return;
    }
    this.projectileGeneration++;
    this.helicopterVolleyGeneration++;
    const muzzleX = helicopter.facing === 1 ? helicopter.x + helicopter.width - 4 : helicopter.x + 4;
    const muzzleY = helicopter.y + HELICOPTER_PROJECTILE_Y_OFFSET;
    const velocity = this.getProjectileVelocity('helicopter', muzzleX, muzzleY, helicopter.facing);
    this.projectiles.push({
      id: `heli-shot-${this.projectileGeneration}`,
      x: muzzleX,
      y: muzzleY,
      width: PROJECTILE_SIZE,
      height: PROJECTILE_SIZE,
      vx: velocity.vx,
      vy: velocity.vy,
      active: true,
    });
  }

  private maybeSpawnGroundEnemy(): void {
    const spawnConfig = this.getGroundEnemySpawnConfig();
    if (this.elapsedMs < this.nextGroundEnemySpawnMs || this.groundEnemies.length >= spawnConfig.maxEnemies) {
      return;
    }
    const spawnIndex = this.groundEnemyGeneration;
    const fromLeft = spawnIndex % 2 === 0;
    const kind: RampageCityGroundEnemySnapshot['kind'] = spawnIndex % 3 === 2 ? 'tank' : 'soldier';
    this.groundEnemyGeneration++;
    this.nextGroundEnemySpawnMs += spawnConfig.intervalMs;
    const width = kind === 'tank' ? TANK_WIDTH : SOLDIER_WIDTH;
    const height = kind === 'tank' ? TANK_HEIGHT : SOLDIER_HEIGHT;
    const facing = fromLeft ? 1 : -1;
    const cameraX = this.getCameraX();
    const spawnX = fromLeft
      ? Math.max(-width, cameraX - width - 12)
      : Math.min(WORLD_WIDTH + width, cameraX + VIEWPORT_WIDTH + 12);
    this.groundEnemies.push({
      id: `${kind}-${this.groundEnemyGeneration}`,
      kind,
      x: spawnX,
      y: GROUND_Y - height,
      width,
      height,
      facing,
      speed: facing * (kind === 'tank' ? 82 : 132),
      shootCooldownMs: this.getProjectileSourceConfig(kind).fireIntervalMs * (kind === 'tank' ? 0.75 : 0.95),
      stunnedMs: 0,
      isStunned: false,
      active: true,
    });
  }

  private spawnEnemyProjectile(enemy: MutableGroundEnemy): void {
    if (this.projectiles.length >= MAX_ACTIVE_PROJECTILES) {
      return;
    }
    this.projectileGeneration++;
    const muzzleX = enemy.facing === 1 ? enemy.x + enemy.width - 2 : enemy.x + 2;
    const muzzleY = enemy.y + (enemy.kind === 'tank' ? TANK_PROJECTILE_Y_OFFSET : SOLDIER_PROJECTILE_Y_OFFSET);
    const velocity = this.getProjectileVelocity(enemy.kind, muzzleX, muzzleY, enemy.facing);
    this.projectiles.push({
      id: `ground-shot-${this.projectileGeneration}`,
      x: muzzleX,
      y: muzzleY,
      width: enemy.kind === 'tank' ? PROJECTILE_SIZE + 3 : PROJECTILE_SIZE,
      height: enemy.kind === 'tank' ? PROJECTILE_SIZE + 3 : PROJECTILE_SIZE,
      vx: velocity.vx,
      vy: velocity.vy,
      active: true,
    });
  }

  private getProjectileVelocity(kind: ProjectileSourceKind, sourceX: number, sourceY: number, forcedFacing?: 1 | -1): { vx: number; vy: number } {
    const config = this.getProjectileSourceConfig(kind);
    const targetX = this.centerX(this.player);
    const targetY = this.player.y + this.player.height * 0.42;
    const facing = forcedFacing ?? (targetX < sourceX ? -1 : 1);
    const absDx = Math.max(1, Math.abs(targetX - sourceX));
    const absDy = Math.abs(targetY - sourceY);
    const targetAngle = Math.atan2(absDy, absDx) * 180 / Math.PI;
    // RAMPAGE-8: indexed min-|delta| scan replaces the slice().sort() chain.
    const angles = config.angles;
    let angle = angles[0];
    let bestDelta = Math.abs(angles[0] - targetAngle);
    for (let i = 1; i < angles.length; i++) {
      const delta = Math.abs(angles[i] - targetAngle);
      if (delta < bestDelta) {
        bestDelta = delta;
        angle = angles[i];
      }
    }
    const radians = angle * Math.PI / 180;
    const verticalDirection = targetY < sourceY ? -1 : targetY > sourceY ? 1 : 0;
    // Reused scratch vector — callers copy vx/vy out before the next spawn.
    this._velocityScratch.vx = facing * config.speed * Math.cos(radians);
    this._velocityScratch.vy = verticalDirection * config.speed * Math.sin(radians);
    return this._velocityScratch;
  }

  private getProjectileSourceConfig(kind: ProjectileSourceKind): ProjectileSourceConfig {
    return this._levelSourceConfigs[kind];
  }

  /** RAMPAGE-4: rescale the four projectile source intervals once per level so
   * per-step lookups are plain field reads instead of spread-clones. */
  private refreshLevelSourceConfigs(): void {
    const intervalMultiplier = PROJECTILE_INTENSITY_INTERVAL_MULTIPLIER[this.getCurrentLevelConfig().enemyFireIntensity];
    this._levelSourceConfigs.windowSoldier.fireIntervalMs = Math.round(PROJECTILE_SOURCE_CONFIG.windowSoldier.fireIntervalMs * intervalMultiplier);
    this._levelSourceConfigs.soldier.fireIntervalMs = Math.round(PROJECTILE_SOURCE_CONFIG.soldier.fireIntervalMs * intervalMultiplier);
    this._levelSourceConfigs.tank.fireIntervalMs = Math.round(PROJECTILE_SOURCE_CONFIG.tank.fireIntervalMs * intervalMultiplier);
    this._levelSourceConfigs.helicopter.fireIntervalMs = Math.round(PROJECTILE_SOURCE_CONFIG.helicopter.fireIntervalMs * intervalMultiplier);
  }

  private getGroundEnemySpawnConfig(): { firstSpawnMs: number; intervalMs: number; maxEnemies: number } {
    return GROUND_ENEMY_SPAWN_CONFIG[this.getCurrentLevelConfig().enemySpawnPressure];
  }

  private getWindowSoldierInitialDelayMs(): number {
    return Math.round(this.getProjectileSourceConfig('windowSoldier').fireIntervalMs * 0.5);
  }

  private checkWin(): void {
    for (let i = 0; i < this.buildings.length; i++) {
      if (!this.buildings[i].isCollapsed) {
        return;
      }
    }
    this.scoreValue += this.player.health * 10;
    this.soundEvents.push('win');
    if (this.cityValue >= getRampageCityLevelCount()) {
      this.isWonValue = true;
      return;
    }
    this.cityValue += 1;
    this.startCurrentLevel(false);
  }

  private getCurrentClimbBuilding(): MutableBuilding | undefined {
    if (this.climbingBuildingId === '') {
      return undefined;
    }
    let building: MutableBuilding | undefined;
    for (let i = 0; i < this.buildings.length; i++) {
      const candidate = this.buildings[i];
      if (candidate.id === this.climbingBuildingId && this.isIntactBuilding(candidate)) {
        building = candidate;
        break;
      }
    }
    if (!building || !this.isAlongsideBuilding(building)) {
      this.climbingBuildingId = '';
      return undefined;
    }
    return building;
  }

  private tryLatchOntoBuilding(): void {
    if (this.climbLatchCooldownMs > 0 || this.player.isGrounded || this.player.vx === 0) {
      return;
    }
    for (let i = 0; i < this.buildings.length; i++) {
      const building = this.buildings[i];
      if (
        this.isIntactBuilding(building) &&
        (this.isTouchingBuildingSide(building, 1) || this.isTouchingBuildingSide(building, -1)) &&
        this.canLatchOntoBuildingSide(building) &&
        this.isFacingTouchedBuildingSide(building)
      ) {
        this.latchOntoBuilding(building);
        return;
      }
    }
  }

  private latchOntoBuilding(building: MutableBuilding): void {
    this.climbingBuildingId = building.id;
    this.player.isClimbing = true;
    this.player.isGrounded = false;
    this.player.vx = 0;
    this.player.vy = 0;
    this.snapPlayerToBuildingSide(building);
    this.player.facing = this.getBuildingSideFacing(building);
  }

  private isAlongsideBuilding(building: MutableBuilding): boolean {
    return (
      this.isIntactBuilding(building) &&
      (this.isTouchingBuildingSide(building, 1) || this.isTouchingBuildingSide(building, -1)) &&
      this.player.y + this.player.height > building.y &&
      this.player.y < building.y + building.height &&
      this.player.y < GROUND_Y
    );
  }

  private canLatchOntoBuildingSide(building: MutableBuilding): boolean {
    return this.player.y + this.player.height > building.y + 24 && this.player.y + this.player.height < GROUND_Y - 8 && this.player.y < building.y + building.height;
  }

  private isPlayerOnGroundLevel(): boolean {
    return this.player.isGrounded && this.player.y + this.player.height >= GROUND_Y - 1;
  }

  private isFacingTouchedBuildingSide(building: MutableBuilding): boolean {
    return (this.isTouchingBuildingSide(building, 1) && this.player.facing === 1) || (this.isTouchingBuildingSide(building, -1) && this.player.facing === -1);
  }

  private isMovingIntoBuildingSide(building: MutableBuilding, dx: number): boolean {
    return (dx > 0 && this.player.facing === 1 && this.player.x + this.player.width <= building.x + 16) || (dx < 0 && this.player.facing === -1 && this.player.x >= building.x + building.width - 16);
  }

  private isTouchingBuildingSide(building: MutableBuilding, side: 1 | -1): boolean {
    if (side === 1) {
      return Math.abs(this.player.x + this.player.width - building.x) <= 16;
    }
    return Math.abs(this.player.x - (building.x + building.width)) <= 16;
  }

  private snapPlayerToBuildingSide(building: MutableBuilding): void {
    if (this.isTouchingBuildingSide(building, 1)) {
      this.player.x = building.x - this.player.width + 2;
    } else if (this.isTouchingBuildingSide(building, -1)) {
      this.player.x = building.x + building.width - 2;
    }
    this.player.isGrounded = this.player.y >= GROUND_Y - PLAYER_HEIGHT;
  }

  private getBuildingSideFacing(building: MutableBuilding): 1 | -1 {
    return this.isTouchingBuildingSide(building, 1) ? 1 : -1;
  }

  private getStandingSurfaceY(): number | undefined {
    const bottom = this.player.y + this.player.height;
    for (let i = 0; i < this.buildings.length; i++) {
      const building = this.buildings[i];
      if (this.isIntactBuilding(building) && Math.abs(bottom - building.y) <= 4 && this.rectsOverlapHorizontally(this.player, building)) {
        return building.y;
      }
    }
    if (bottom >= GROUND_Y - 1) {
      return GROUND_Y;
    }
    return undefined;
  }

  private getLandingSurfaceY(previousBottom: number): number | undefined {
    if (this.player.vy < 0) {
      return undefined;
    }
    const currentBottom = this.player.y + this.player.height;
    let landingY: number | undefined;
    for (let i = 0; i < this.buildings.length; i++) {
      const building = this.buildings[i];
      if (
        this.isIntactBuilding(building) &&
        this.rectsOverlapHorizontally(this.player, building) &&
        previousBottom <= building.y &&
        currentBottom >= building.y &&
        (landingY === undefined || building.y < landingY)
      ) {
        landingY = building.y;
      }
    }
    if (previousBottom <= GROUND_Y && currentBottom >= GROUND_Y && (landingY === undefined || GROUND_Y < landingY)) {
      landingY = GROUND_Y;
    }
    return landingY;
  }

  private createBuildings(): MutableBuilding[] {
    return createRampageCityLevelBuildings(this.cityValue, GROUND_Y);
  }

  private getCurrentLevelConfig(): RampageCityLevelConfig {
    return getRampageCityLevelConfig(this.cityValue);
  }

  private createWindows(): MutableWindow[] {
    const windows: MutableWindow[] = [];
    for (let i = 0; i < this.buildings.length; i++) {
      const building = this.buildings[i];
      for (let floor = 0; floor < building.floors; floor++) {
        for (let column = 0; column < building.columns; column++) {
          const selector = (floor * 3 + column * 5 + i) % 11;
          const kind = selector === 0 ? 'person' : selector === 4 ? 'food' : selector === 7 ? 'soldier' : 'empty';
          windows.push({
            id: `${building.id}-${column}-${floor}`,
            buildingId: building.id,
            cellX: column,
            cellY: floor,
            kind,
            x: building.x + column * building.columnWidth + building.columnWidth / 2 - 15,
            y: building.y + floor * building.floorHeight + 10,
            width: 30,
            height: 24,
            damage: 0,
            isBroken: false,
          });
        }
      }
    }
    return windows;
  }

  private createHelicopters(): MutableHelicopter[] {
    return [
      { id: 'heli-a', x: 520, y: 118, width: 84, height: 34, facing: 1, baseY: 118, speed: 86, shootCooldownMs: this.getProjectileSourceConfig('helicopter').fireIntervalMs * 0.8, active: true },
      { id: 'heli-b', x: 1320, y: 154, width: 84, height: 34, facing: -1, baseY: 154, speed: -74, shootCooldownMs: this.getProjectileSourceConfig('helicopter').fireIntervalMs * 1.25, active: true },
    ];
  }

  private spawnDebris(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.debrisGeneration++;
      this.debris.push({
        id: `debris-${this.debrisGeneration}`,
        x: x + (i % 5) * 8 - 16,
        y: y + Math.floor(i / 5) * 6,
        width: 12,
        height: 12,
        opacity: 1,
        vy: -160 - (i % 4) * 28,
        remainingMs: 640,
      });
    }
  }

  private createPlayer(): RampageCityPlayerSnapshot {
    return {
      x: 42,
      y: GROUND_Y - PLAYER_HEIGHT,
      width: PLAYER_WIDTH,
      height: PLAYER_HEIGHT,
      health: 100,
      vx: 0,
      vy: 0,
      facing: 1,
      isClimbing: false,
      isGrounded: true,
      isDucking: false,
      isGroundPounding: false,
      punchMs: 0,
    };
  }

  private getCameraX(): number {
    return Math.max(0, Math.min(WORLD_WIDTH - VIEWPORT_WIDTH, this.centerX(this.player) - VIEWPORT_WIDTH * 0.42));
  }

  private getMessage(): string {
    if (this.isWonValue) {
      return 'CITY FLATTENED';
    }
    if (this.isGameOverValue) {
      return 'MONSTER CAPTURED';
    }
    return '';
  }

  private rectsOverlap(a: RampageCityRect, b: RampageCityRect): boolean {
    return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
  }

  private rectsOverlapHorizontally(a: RampageCityRect, b: RampageCityRect): boolean {
    return a.x < b.x + b.width - 8 && a.x + a.width > b.x + 8;
  }

  private getPlayerHitbox(): RampageCityRect {
    if (!this.player.isDucking) {
      return this.player;
    }
    // RAMPAGE-9: reused duck hitbox instead of a per-call literal.
    this._duckHitbox.x = this.player.x + 6;
    this._duckHitbox.y = GROUND_Y - 58;
    this._duckHitbox.width = this.player.width - 12;
    this._duckHitbox.height = 58;
    return this._duckHitbox;
  }

  private centerX(rect: RampageCityRect): number {
    return rect.x + rect.width / 2;
  }
}
