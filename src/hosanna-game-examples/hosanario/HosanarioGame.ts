import {
  HOSANARIO_CHECKPOINT_HEIGHT,
  HOSANARIO_CHECKPOINT_WIDTH,
  HOSANARIO_TEST_LEVEL,
  HOSANARIO_TILE_SIZE,
  HosanarioEnemyKind,
  HosanarioLevelDefinition,
  HosanarioMovingPlatformAxis,
  HosanarioRect,
  isHosanarioTileSolid,
  parseHosanarioLevel,
} from './HosanarioLevel';

export type HosanarioPlayerFrame = 'idle' | 'run1' | 'run2' | 'run3' | 'run4' | 'jump' | 'fall' | 'dead';
export type HosanarioGameSound = 'jump' | 'land' | 'stomp' | 'death' | 'coin' | 'win' | 'checkpoint' | 'gameOver';
export type HosanarioEffectKind = 'land' | 'stomp' | 'coin' | 'checkpoint';
export type HosanarioGameStatus = 'playing' | 'dying' | 'gameOver' | 'won';

export interface HosanarioInputState {
  left: boolean;
  right: boolean;
  jumpHeld: boolean;
  jumpPressed: boolean;
}

export interface HosanarioPlayerState extends HosanarioRect {
  vx: number;
  vy: number;
  frame: HosanarioPlayerFrame;
  facing: 1 | -1;
  isGrounded: boolean;
  /** Post-respawn grace; renderer blinks the sprite while > 0. */
  invulnerableMs: number;
}

export interface HosanarioCoinState extends HosanarioRect {
  id: string;
  collected: boolean;
}

export interface HosanarioEnemyState extends HosanarioRect {
  id: string;
  kind: HosanarioEnemyKind;
  defeated: boolean;
  frame: number;
}

export interface HosanarioMovingPlatformState extends HosanarioRect {
  id: string;
  axis: HosanarioMovingPlatformAxis;
}

export interface HosanarioCheckpointState {
  id: string;
  x: number;
  y: number;
  active: boolean;
}

export interface HosanarioEffectEvent {
  kind: HosanarioEffectKind;
  x: number;
  y: number;
}

/**
 * Live view of the sim, written in place every tick (C2: one snapshot object
 * for the lifetime of the game; the arrays are the sim's own state arrays).
 * Sound/effect events are fixed-capacity rings — read `soundEventCount` /
 * `effectEventCount`, never array length.
 */
export interface HosanarioSnapshot {
  levelWidth: number;
  levelHeight: number;
  player: HosanarioPlayerState;
  coins: HosanarioCoinState[];
  enemies: HosanarioEnemyState[];
  movingPlatforms: HosanarioMovingPlatformState[];
  checkpoints: HosanarioCheckpointState[];
  exit: HosanarioRect;
  score: number;
  lives: number;
  coinsCollected: number;
  status: HosanarioGameStatus;
  isPaused: boolean;
  soundEvents: HosanarioGameSound[];
  soundEventCount: number;
  effectEvents: HosanarioEffectEvent[];
  effectEventCount: number;
}

interface MutableEnemy extends HosanarioEnemyState {
  spawnX: number;
  spawnY: number;
  spawnDirection: 1 | -1;
  direction: 1 | -1;
  vy: number;
}

interface MutableMovingPlatform extends HosanarioMovingPlatformState {
  baseX: number;
  baseY: number;
  previousX: number;
  previousY: number;
  phaseMs: number;
}

export const HOSANARIO_STARTING_LIVES = 3;
/** Top ground speed; renderers use it to normalize player.vx (speed zoom). */
export const HOSANARIO_RUN_SPEED = 420;
export const HOSANARIO_COIN_SCORE = 100;
export const HOSANARIO_STOMP_SCORE = 250;
export const HOSANARIO_WIN_SCORE = 1000;

const PLAYER_WIDTH = 44;
const PLAYER_HEIGHT = 58;
const ENEMY_SIZE = 52;
const COIN_SIZE = 34;
const COIN_INSET = 15;
const MOVING_PLATFORM_WIDTH = 128;
const MOVING_PLATFORM_HEIGHT = 24;
const MOVING_PLATFORM_RANGE = HOSANARIO_TILE_SIZE * 2.25;
const MOVING_PLATFORM_VERTICAL_RANGE = HOSANARIO_TILE_SIZE * 1.25;
const MOVING_PLATFORM_PERIOD_MS = 4200;
const MAX_TICK_MS = 34;
const GRAVITY = 2200;
const JUMP_VELOCITY = -820;
// Holding jump softens gravity at the start of an ascent. A tap still gets the
// normal jump, while a deliberate hold adds height without making release
// timing affect horizontal movement or the eventual fall.
const JUMP_HOLD_MS = 180;
const JUMP_HOLD_GRAVITY_SCALE = 0.45;
// A second press is a double jump only around the first jump's apex. Velocity
// is a stable measure of "near the top" even when a jump starts from a moving
// platform: this is roughly an 80ms window on either side of the apex.
const DOUBLE_JUMP_APEX_SPEED = 180;
const MAX_FALL_SPEED = 1180;
const RUN_SPEED = 420;
// Momentum tuned for device play: a gradual ramp up to top speed (RUN_ACCEL,
// ~0.26s from a standstill) so a tap nudges instead of launching, paired with a
// firmer stop (GROUND_FRICTION, ~0.28s to halt) so you don't skid past ledges.
// Releasing run in the air still keeps momentum through a landing, so a
// hold-right -> tap-up rhythm chains multi-jumps without bleeding speed. Air
// control never adds friction, so the airborne speed you launch with is the
// speed you land with.
const RUN_ACCEL = 1600;
const GROUND_FRICTION = 1500;
// Generous buffer so a jump tapped just before (or just after) landing still
// fires, which is what makes rhythmic multi-jumps feel forgiving.
const JUMP_BUFFER_MS = 240;
// Coyote time: keep the jump available for a few frames after walking off a
// ledge so hopping across gaps at speed stays fluid.
const COYOTE_TIME_MS = 90;
const STOMP_BOUNCE = -610;
const STOMP_TOLERANCE = 18;
const WALKER_SPEED = 112;
const FLYER_SPEED = 84;
const ENEMY_PATROL_RANGE = HOSANARIO_TILE_SIZE * 3;
const DEATH_PAUSE_MS = 900;
const RESPAWN_INVULNERABLE_MS = 1500;
/**
 * Entities only tick within this distance of the player (classic NES rule):
 * BRS iteration is expensive, and a 228-tile level has ~190 entities, of
 * which only a handful are ever near the action.
 */
const ACTIVE_WINDOW = 1600;
const EVENT_CAPACITY = 8;
const RUN_FRAME_MS = 90;
const ENEMY_FRAME_MS = 160;

export class HosanarioGame {
  readonly level: HosanarioLevelDefinition;
  readonly snapshot: HosanarioSnapshot;

  private readonly player: HosanarioPlayerState;
  private readonly coins: HosanarioCoinState[] = [];
  private readonly enemies: MutableEnemy[] = [];
  private readonly movingPlatforms: MutableMovingPlatform[] = [];
  private readonly checkpoints: HosanarioCheckpointState[] = [];
  private elapsedMs = 0;
  private animationMs = 0;
  private jumpBufferMs = 0;
  private jumpHoldRemainingMs = 0;
  private canDoubleJump = false;
  private coyoteMs = 0;
  private dyingMs = 0;
  private activeCheckpointIndex = -1;
  private isPaused = false;

  constructor(levelSource: string | HosanarioLevelDefinition = HOSANARIO_TEST_LEVEL) {
    this.level = typeof levelSource === 'string' ? parseHosanarioLevel(levelSource) : levelSource;
    this.player = {
      x: 0,
      y: 0,
      width: PLAYER_WIDTH,
      height: PLAYER_HEIGHT,
      vx: 0,
      vy: 0,
      frame: 'idle',
      facing: 1,
      isGrounded: false,
      invulnerableMs: 0,
    };
    for (const coin of this.level.coins) {
      this.coins.push({
        id: coin.id,
        x: coin.x + COIN_INSET,
        y: coin.y + COIN_INSET,
        width: COIN_SIZE,
        height: COIN_SIZE,
        collected: false,
      });
    }
    for (const enemy of this.level.enemies) {
      const spawnX = enemy.x + 6;
      const spawnY = enemy.kind === 'flyer' ? enemy.y + 6 : enemy.y + 12;
      const spawnDirection: 1 | -1 = enemy.kind === 'flyer' ? -1 : 1;
      this.enemies.push({
        id: enemy.id,
        kind: enemy.kind,
        x: spawnX,
        y: spawnY,
        width: ENEMY_SIZE,
        height: ENEMY_SIZE,
        defeated: false,
        frame: 0,
        spawnX,
        spawnY,
        spawnDirection,
        direction: spawnDirection,
        vy: 0,
      });
    }
    let platformPhase = 0;
    for (const platform of this.level.movingPlatforms) {
      const y = platform.y + Math.floor((HOSANARIO_TILE_SIZE - MOVING_PLATFORM_HEIGHT) / 2);
      this.movingPlatforms.push({
        id: platform.id,
        axis: platform.axis,
        x: platform.x,
        y,
        width: MOVING_PLATFORM_WIDTH,
        height: MOVING_PLATFORM_HEIGHT,
        baseX: platform.x,
        baseY: y,
        previousX: platform.x,
        previousY: y,
        phaseMs: platformPhase,
      });
      platformPhase += 620;
    }
    for (const checkpoint of this.level.checkpoints) {
      this.checkpoints.push({ id: checkpoint.id, x: checkpoint.x, y: checkpoint.y, active: false });
    }
    const soundEvents: HosanarioGameSound[] = [];
    const effectEvents: HosanarioEffectEvent[] = [];
    for (let i = 0; i < EVENT_CAPACITY; i++) {
      soundEvents.push('jump');
      effectEvents.push({ kind: 'land', x: 0, y: 0 });
    }
    this.snapshot = {
      levelWidth: this.level.width * HOSANARIO_TILE_SIZE,
      levelHeight: this.level.height * HOSANARIO_TILE_SIZE,
      player: this.player,
      coins: this.coins,
      enemies: this.enemies,
      movingPlatforms: this.movingPlatforms,
      checkpoints: this.checkpoints,
      exit: this.level.exit,
      score: 0,
      lives: HOSANARIO_STARTING_LIVES,
      coinsCollected: 0,
      status: 'playing',
      isPaused: false,
      soundEvents,
      soundEventCount: 0,
      effectEvents,
      effectEventCount: 0,
    };
    this.reset();
  }

  /** Full restart: lives, score, coins, enemies, checkpoints. */
  reset(): void {
    const snapshot = this.snapshot;
    snapshot.score = 0;
    snapshot.lives = HOSANARIO_STARTING_LIVES;
    snapshot.coinsCollected = 0;
    snapshot.status = 'playing';
    snapshot.soundEventCount = 0;
    snapshot.effectEventCount = 0;
    this.isPaused = false;
    snapshot.isPaused = false;
    this.elapsedMs = 0;
    this.animationMs = 0;
    this.jumpBufferMs = 0;
    this.jumpHoldRemainingMs = 0;
    this.canDoubleJump = false;
    this.coyoteMs = 0;
    this.dyingMs = 0;
    this.activeCheckpointIndex = -1;
    for (const coin of this.coins) {
      coin.collected = false;
    }
    for (const enemy of this.enemies) {
      enemy.defeated = false;
      this.resetEnemyToSpawn(enemy);
    }
    for (const platform of this.movingPlatforms) {
      platform.x = platform.baseX;
      platform.y = platform.baseY;
      platform.previousX = platform.baseX;
      platform.previousY = platform.baseY;
    }
    for (const checkpoint of this.checkpoints) {
      checkpoint.active = false;
    }
    this.placePlayerAtSpawn();
    this.player.invulnerableMs = 0;
  }

  setPaused(paused: boolean): void {
    if (this.snapshot.status === 'playing' || this.snapshot.status === 'dying') {
      this.isPaused = paused;
      this.snapshot.isPaused = paused;
    }
  }

  togglePaused(): void {
    this.setPaused(!this.isPaused);
  }

  tick(deltaMs: number, input: HosanarioInputState): void {
    const snapshot = this.snapshot;
    snapshot.soundEventCount = 0;
    snapshot.effectEventCount = 0;
    if (this.isPaused) {
      return;
    }
    const clampedMs = Math.min(Math.max(deltaMs, 0), MAX_TICK_MS);
    if (snapshot.status === 'dying') {
      this.dyingMs -= clampedMs;
      if (this.dyingMs <= 0) {
        if (snapshot.lives > 0) {
          this.respawn();
        } else {
          snapshot.status = 'gameOver';
          this.pushSound('gameOver');
        }
      }
      return;
    }
    if (snapshot.status !== 'playing') {
      return;
    }

    this.elapsedMs += clampedMs;
    this.animationMs += clampedMs;
    if (this.player.invulnerableMs > 0) {
      this.player.invulnerableMs = Math.max(0, this.player.invulnerableMs - clampedMs);
    }

    this.updateMovingPlatforms();
    this.carryPlayerOnMovingPlatform();
    const previousY = this.player.y;
    this.tickPlayer(clampedMs, input);
    this.updateEnemies(clampedMs / 1000);
    this.collectCoins();
    this.resolveEnemyCollisions(previousY);
    this.resolveCheckpoints();
    this.resolveHazards();
    this.resolveExit();
    this.resolveFallDeath();
    this.updatePlayerFrame();
  }

  // --- player ---------------------------------------------------------------

  private tickPlayer(deltaMs: number, input: HosanarioInputState): void {
    const dt = deltaMs / 1000;
    const player = this.player;
    const wasGrounded = player.isGrounded;

    if (input.jumpPressed) {
      this.jumpBufferMs = JUMP_BUFFER_MS;
    } else {
      this.jumpBufferMs = Math.max(0, this.jumpBufferMs - deltaMs);
    }
    // Coyote time: full grace while grounded, counting down once airborne.
    this.coyoteMs = wasGrounded ? COYOTE_TIME_MS : Math.max(0, this.coyoteMs - deltaMs);

    const direction = input.left === input.right ? 0 : input.left ? -1 : 1;
    if (direction !== 0) {
      player.vx = Math.max(-RUN_SPEED, Math.min(RUN_SPEED, player.vx + direction * RUN_ACCEL * dt));
      player.facing = direction === -1 ? -1 : 1;
    } else if (player.isGrounded) {
      const slowdown = GROUND_FRICTION * dt;
      if (Math.abs(player.vx) <= slowdown) {
        player.vx = 0;
      } else {
        player.vx -= Math.sign(player.vx) * slowdown;
      }
    }

    let didJump = this.consumeBufferedGroundJump();
    if (!didJump) {
      didJump = this.consumeApexDoubleJump(input.jumpPressed);
    }
    this.applyPlayerGravity(deltaMs, input.jumpHeld);
    this.movePlayerX(player.vx * dt);
    this.movePlayerY(player.vy * dt);
    if (!didJump) {
      didJump = this.consumeBufferedGroundJump();
    }
    if (didJump) {
      this.pushSound('jump');
    }
    if (player.isGrounded) {
      this.canDoubleJump = false;
      this.jumpHoldRemainingMs = 0;
    }
    if (!wasGrounded && player.isGrounded) {
      this.pushSound('land');
      this.pushEffect('land', player.x + player.width / 2, player.y + player.height);
    }
  }

  private consumeBufferedGroundJump(): boolean {
    if (this.jumpBufferMs <= 0 || (!this.player.isGrounded && this.coyoteMs <= 0)) {
      return false;
    }
    this.startJump(true);
    return true;
  }

  private consumeApexDoubleJump(jumpPressed: boolean): boolean {
    const player = this.player;
    if (!jumpPressed || !this.canDoubleJump || player.isGrounded || Math.abs(player.vy) > DOUBLE_JUMP_APEX_SPEED) {
      return false;
    }
    this.startJump(false);
    return true;
  }

  private startJump(canDoubleJump: boolean): void {
    this.player.vy = JUMP_VELOCITY;
    this.player.isGrounded = false;
    this.jumpBufferMs = 0;
    this.jumpHoldRemainingMs = JUMP_HOLD_MS;
    this.canDoubleJump = canDoubleJump;
    this.coyoteMs = 0;
  }

  private applyPlayerGravity(deltaMs: number, jumpHeld: boolean): void {
    const player = this.player;
    let heldMs = 0;
    if (jumpHeld && player.vy < 0 && this.jumpHoldRemainingMs > 0) {
      heldMs = Math.min(deltaMs, this.jumpHoldRemainingMs);
      this.jumpHoldRemainingMs -= heldMs;
    } else {
      // Once released (or once the apex is reached), this jump cannot regain
      // hold lift without a new jump press.
      this.jumpHoldRemainingMs = 0;
    }
    const regularMs = deltaMs - heldMs;
    const gravitySeconds = (heldMs * JUMP_HOLD_GRAVITY_SCALE + regularMs) / 1000;
    player.vy = Math.min(MAX_FALL_SPEED, player.vy + GRAVITY * gravitySeconds);
  }

  private movePlayerX(dx: number): void {
    if (dx === 0) {
      return;
    }
    const player = this.player;
    player.x += dx;
    const topY = Math.floor((player.y + 3) / HOSANARIO_TILE_SIZE);
    const bottomY = Math.floor((player.y + player.height - 4) / HOSANARIO_TILE_SIZE);
    if (dx > 0) {
      const tileX = Math.floor((player.x + player.width) / HOSANARIO_TILE_SIZE);
      for (let y = topY; y <= bottomY; y++) {
        if (isHosanarioTileSolid(this.level, tileX, y)) {
          player.x = tileX * HOSANARIO_TILE_SIZE - player.width - 0.001;
          player.vx = 0;
          return;
        }
      }
      return;
    }
    const tileX = Math.floor(player.x / HOSANARIO_TILE_SIZE);
    for (let y = topY; y <= bottomY; y++) {
      if (isHosanarioTileSolid(this.level, tileX, y)) {
        player.x = (tileX + 1) * HOSANARIO_TILE_SIZE + 0.001;
        player.vx = 0;
        return;
      }
    }
  }

  private movePlayerY(dy: number): void {
    const player = this.player;
    if (dy === 0) {
      player.isGrounded = this.isStandingOnSolid() || this.getStandingMovingPlatform() !== undefined;
      return;
    }
    const previousBottom = player.y + player.height;
    player.y += dy;
    player.isGrounded = false;
    const leftX = Math.floor((player.x + 4) / HOSANARIO_TILE_SIZE);
    const rightX = Math.floor((player.x + player.width - 5) / HOSANARIO_TILE_SIZE);
    if (dy > 0) {
      const tileY = Math.floor((player.y + player.height) / HOSANARIO_TILE_SIZE);
      for (let x = leftX; x <= rightX; x++) {
        if (isHosanarioTileSolid(this.level, x, tileY)) {
          player.y = tileY * HOSANARIO_TILE_SIZE - player.height;
          player.vy = 0;
          player.isGrounded = true;
          return;
        }
      }
      this.landOnMovingPlatform(previousBottom);
      return;
    }
    const tileY = Math.floor(player.y / HOSANARIO_TILE_SIZE);
    for (let x = leftX; x <= rightX; x++) {
      if (isHosanarioTileSolid(this.level, x, tileY)) {
        player.y = (tileY + 1) * HOSANARIO_TILE_SIZE + 0.001;
        player.vy = 0;
        return;
      }
    }
  }

  private isStandingOnSolid(): boolean {
    const player = this.player;
    const tileY = Math.floor((player.y + player.height + 1) / HOSANARIO_TILE_SIZE);
    const leftX = Math.floor((player.x + 4) / HOSANARIO_TILE_SIZE);
    const rightX = Math.floor((player.x + player.width - 5) / HOSANARIO_TILE_SIZE);
    for (let x = leftX; x <= rightX; x++) {
      if (isHosanarioTileSolid(this.level, x, tileY)) {
        return true;
      }
    }
    return false;
  }

  private updatePlayerFrame(): void {
    const player = this.player;
    if (this.snapshot.status === 'dying' || this.snapshot.status === 'gameOver') {
      player.frame = 'dead';
    } else if (player.vy < -40) {
      player.frame = 'jump';
    } else if (player.vy > 80 && !player.isGrounded) {
      player.frame = 'fall';
    } else if (Math.abs(player.vx) > 24) {
      const runFrame = Math.floor(this.animationMs / RUN_FRAME_MS) % 4;
      player.frame = runFrame === 0 ? 'run1' : runFrame === 1 ? 'run2' : runFrame === 2 ? 'run3' : 'run4';
    } else {
      player.frame = 'idle';
    }
  }

  // --- moving platforms -----------------------------------------------------

  private updateMovingPlatforms(): void {
    const angleScale = Math.PI * 2 / MOVING_PLATFORM_PERIOD_MS;
    const playerX = this.player.x;
    for (const platform of this.movingPlatforms) {
      // Positions derive from elapsedMs, so far platforms can skip the sin()
      // entirely and snap back into phase when the player approaches.
      if (platform.baseX - playerX > ACTIVE_WINDOW || playerX - platform.baseX > ACTIVE_WINDOW) {
        continue;
      }
      platform.previousX = platform.x;
      platform.previousY = platform.y;
      const angle = (this.elapsedMs + platform.phaseMs) * angleScale;
      if (platform.axis === 'horizontal') {
        platform.x = platform.baseX + Math.sin(angle) * MOVING_PLATFORM_RANGE;
      } else {
        platform.y = platform.baseY + Math.sin(angle) * MOVING_PLATFORM_VERTICAL_RANGE;
      }
    }
  }

  private carryPlayerOnMovingPlatform(): void {
    const platform = this.getStandingMovingPlatform();
    if (!platform) {
      return;
    }
    this.player.x += platform.x - platform.previousX;
    this.player.y += platform.y - platform.previousY;
    this.player.isGrounded = true;
  }

  private getStandingMovingPlatform(): MutableMovingPlatform | undefined {
    const player = this.player;
    if (player.vy < 0) {
      return undefined;
    }
    const playerBottom = player.y + player.height;
    for (const platform of this.movingPlatforms) {
      if (platform.baseX - player.x > ACTIVE_WINDOW || player.x - platform.baseX > ACTIVE_WINDOW) {
        continue;
      }
      const isBottomAligned = Math.abs(playerBottom - platform.previousY) <= 2;
      const overlapsX = player.x + player.width > platform.previousX + 4 && player.x < platform.previousX + platform.width - 4;
      if (isBottomAligned && overlapsX) {
        return platform;
      }
    }
    return undefined;
  }

  private landOnMovingPlatform(previousBottom: number): void {
    const player = this.player;
    const currentBottom = player.y + player.height;
    for (const platform of this.movingPlatforms) {
      if (player.x + player.width <= platform.x + 4 || player.x >= platform.x + platform.width - 4) {
        continue;
      }
      const slop = Math.max(4, Math.abs(platform.y - platform.previousY) + 2);
      if (previousBottom <= platform.y + slop && currentBottom >= platform.y) {
        player.y = platform.y - player.height;
        player.vy = 0;
        player.isGrounded = true;
        return;
      }
    }
  }

  // --- enemies ----------------------------------------------------------------

  private updateEnemies(dt: number): void {
    const playerX = this.player.x;
    for (const enemy of this.enemies) {
      if (enemy.defeated) {
        continue;
      }
      if (enemy.spawnX - playerX > ACTIVE_WINDOW || playerX - enemy.spawnX > ACTIVE_WINDOW) {
        continue;
      }
      enemy.frame = Math.floor(this.animationMs / ENEMY_FRAME_MS) % 2;
      if (enemy.kind === 'flyer') {
        enemy.x += enemy.direction * FLYER_SPEED * dt;
        enemy.y = enemy.spawnY + Math.sin((this.elapsedMs + enemy.spawnX) / 360) * 22;
        if (Math.abs(enemy.x - enemy.spawnX) > ENEMY_PATROL_RANGE) {
          enemy.direction = enemy.direction === 1 ? -1 : 1;
        }
      } else {
        this.updateWalker(enemy, dt);
      }
    }
  }

  private updateWalker(enemy: MutableEnemy, dt: number): void {
    let nextX = enemy.x + enemy.direction * WALKER_SPEED * dt;
    // Bounded patrol (like flyers): turn when straying past the patrol range
    // while moving away from spawn — distant walkers stay local threats
    // instead of converging on the player's lane over time.
    if ((nextX - enemy.spawnX) * enemy.direction > ENEMY_PATROL_RANGE) {
      enemy.direction = enemy.direction === 1 ? -1 : 1;
      nextX = enemy.x + enemy.direction * WALKER_SPEED * dt;
    }
    const wallTileX = enemy.direction > 0
      ? Math.floor((nextX + enemy.width) / HOSANARIO_TILE_SIZE)
      : Math.floor(nextX / HOSANARIO_TILE_SIZE);
    const topTileY = Math.floor((enemy.y + 4) / HOSANARIO_TILE_SIZE);
    const bottomTileY = Math.floor((enemy.y + enemy.height - 4) / HOSANARIO_TILE_SIZE);
    for (let y = topTileY; y <= bottomTileY; y++) {
      if (isHosanarioTileSolid(this.level, wallTileX, y)) {
        enemy.direction = enemy.direction === 1 ? -1 : 1;
        nextX = enemy.x + enemy.direction * WALKER_SPEED * dt;
        break;
      }
    }

    const footX = enemy.direction > 0 ? nextX + enemy.width + 2 : nextX - 2;
    const footY = enemy.y + enemy.height + 4;
    if (!this.isSolidAtWorld(footX, footY)) {
      enemy.direction = enemy.direction === 1 ? -1 : 1;
      nextX = enemy.x + enemy.direction * WALKER_SPEED * dt;
    }

    enemy.x = nextX;
    enemy.vy = Math.min(MAX_FALL_SPEED, enemy.vy + GRAVITY * dt);
    enemy.y += enemy.vy * dt;
    const floorTileY = Math.floor((enemy.y + enemy.height) / HOSANARIO_TILE_SIZE);
    const leftX = Math.floor((enemy.x + 4) / HOSANARIO_TILE_SIZE);
    const rightX = Math.floor((enemy.x + enemy.width - 5) / HOSANARIO_TILE_SIZE);
    for (let x = leftX; x <= rightX; x++) {
      if (isHosanarioTileSolid(this.level, x, floorTileY) && enemy.vy >= 0) {
        enemy.y = floorTileY * HOSANARIO_TILE_SIZE - enemy.height;
        enemy.vy = 0;
        break;
      }
    }
  }

  private resetEnemyToSpawn(enemy: MutableEnemy): void {
    enemy.x = enemy.spawnX;
    enemy.y = enemy.spawnY;
    enemy.direction = enemy.spawnDirection;
    enemy.vy = 0;
    enemy.frame = 0;
  }

  // --- pickups, hazards, goals ----------------------------------------------

  private collectCoins(): void {
    const player = this.player;
    const playerRight = player.x + player.width;
    const playerBottom = player.y + player.height;
    for (const coin of this.coins) {
      // Cheap inline X reject first — only a couple of the level's ~112 coins
      // ever overlap the player's column.
      if (coin.collected || coin.x >= playerRight || coin.x + COIN_SIZE <= player.x) {
        continue;
      }
      if (coin.y < playerBottom && coin.y + COIN_SIZE > player.y) {
        coin.collected = true;
        this.snapshot.score += HOSANARIO_COIN_SCORE;
        this.snapshot.coinsCollected++;
        this.pushSound('coin');
        this.pushEffect('coin', coin.x + coin.width / 2, coin.y + coin.height / 2);
      }
    }
  }

  private resolveEnemyCollisions(previousPlayerY: number): void {
    const player = this.player;
    const playerRight = player.x + player.width;
    for (const enemy of this.enemies) {
      if (enemy.defeated || enemy.x >= playerRight || enemy.x + enemy.width <= player.x) {
        continue;
      }
      if (!this.intersects(player, enemy)) {
        continue;
      }
      const previousBottom = previousPlayerY + player.height;
      const isStomp = player.vy > 0 && previousBottom <= enemy.y + STOMP_TOLERANCE;
      if (isStomp) {
        enemy.defeated = true;
        player.vy = STOMP_BOUNCE;
        player.isGrounded = false;
        this.snapshot.score += HOSANARIO_STOMP_SCORE;
        this.pushSound('stomp');
        this.pushEffect('stomp', enemy.x + enemy.width / 2, enemy.y + enemy.height / 2);
      } else if (player.invulnerableMs <= 0) {
        this.killPlayer();
        return;
      }
    }
  }

  private resolveCheckpoints(): void {
    if (this.snapshot.status !== 'playing') {
      return;
    }
    for (let i = this.checkpoints.length - 1; i > this.activeCheckpointIndex; i--) {
      const checkpoint = this.checkpoints[i];
      if (this.intersectsCheckpoint(checkpoint)) {
        for (let j = 0; j <= i; j++) {
          this.checkpoints[j].active = true;
        }
        this.activeCheckpointIndex = i;
        this.pushSound('checkpoint');
        this.pushEffect('checkpoint', checkpoint.x + HOSANARIO_CHECKPOINT_WIDTH / 2, checkpoint.y + 24);
        return;
      }
    }
  }

  private intersectsCheckpoint(checkpoint: HosanarioCheckpointState): boolean {
    const player = this.player;
    return player.x < checkpoint.x + HOSANARIO_CHECKPOINT_WIDTH
      && player.x + player.width > checkpoint.x
      && player.y < checkpoint.y + HOSANARIO_CHECKPOINT_HEIGHT
      && player.y + player.height > checkpoint.y;
  }

  private resolveHazards(): void {
    if (this.snapshot.status !== 'playing') {
      return;
    }
    for (const hazard of this.level.hazards) {
      if (this.intersects(this.player, hazard)) {
        this.killPlayer();
        return;
      }
    }
  }

  private resolveExit(): void {
    if (this.snapshot.status !== 'playing') {
      return;
    }
    if (this.intersects(this.player, this.level.exit)) {
      this.snapshot.status = 'won';
      this.snapshot.score += HOSANARIO_WIN_SCORE;
      this.pushSound('win');
    }
  }

  private resolveFallDeath(): void {
    if (this.snapshot.status === 'playing' && this.player.y > this.snapshot.levelHeight + HOSANARIO_TILE_SIZE) {
      this.killPlayer();
    }
  }

  // --- death & respawn --------------------------------------------------------

  private killPlayer(): void {
    const snapshot = this.snapshot;
    if (snapshot.status !== 'playing') {
      return;
    }
    snapshot.lives--;
    snapshot.status = 'dying';
    this.dyingMs = DEATH_PAUSE_MS;
    this.player.frame = 'dead';
    this.player.vx = 0;
    this.player.vy = 0;
    this.pushSound('death');
  }

  private respawn(): void {
    this.snapshot.status = 'playing';
    this.placePlayerAtSpawn();
    this.player.invulnerableMs = RESPAWN_INVULNERABLE_MS;
    this.jumpBufferMs = 0;
    this.jumpHoldRemainingMs = 0;
    this.canDoubleJump = false;
    this.coyoteMs = 0;
    for (const enemy of this.enemies) {
      if (!enemy.defeated) {
        this.resetEnemyToSpawn(enemy);
      }
    }
  }

  private placePlayerAtSpawn(): void {
    const player = this.player;
    const checkpoint = this.activeCheckpointIndex >= 0 ? this.checkpoints[this.activeCheckpointIndex] : undefined;
    if (checkpoint) {
      player.x = checkpoint.x + 10;
      player.y = checkpoint.y + HOSANARIO_CHECKPOINT_HEIGHT - PLAYER_HEIGHT;
    } else {
      player.x = this.level.playerSpawn.x + 10;
      player.y = this.level.playerSpawn.y + HOSANARIO_TILE_SIZE - PLAYER_HEIGHT;
    }
    player.vx = 0;
    player.vy = 0;
    player.frame = 'idle';
    player.facing = 1;
    player.isGrounded = false;
  }

  // --- helpers ----------------------------------------------------------------

  private isSolidAtWorld(x: number, y: number): boolean {
    return isHosanarioTileSolid(this.level, Math.floor(x / HOSANARIO_TILE_SIZE), Math.floor(y / HOSANARIO_TILE_SIZE));
  }

  private intersects(a: HosanarioRect, b: HosanarioRect): boolean {
    return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
  }

  private pushSound(sound: HosanarioGameSound): void {
    const snapshot = this.snapshot;
    if (snapshot.soundEventCount >= EVENT_CAPACITY) {
      return;
    }
    snapshot.soundEvents[snapshot.soundEventCount] = sound;
    snapshot.soundEventCount++;
  }

  private pushEffect(kind: HosanarioEffectKind, x: number, y: number): void {
    const snapshot = this.snapshot;
    if (snapshot.effectEventCount >= EVENT_CAPACITY) {
      return;
    }
    const event = snapshot.effectEvents[snapshot.effectEventCount];
    event.kind = kind;
    event.x = x;
    event.y = y;
    snapshot.effectEventCount++;
  }
}
