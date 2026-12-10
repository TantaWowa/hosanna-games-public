/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import type { ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';
import { GameBitmapCache } from '@hs-src/hosanna-game/assets/GameBitmapCache';
import { getHs2dInputAxisDirection, isHs2dInputButton, isHs2dSinglePlayerInput } from '@hs-src/hosanna-game/control';
import { createGameFont } from '@hs-src/hosanna-game/core/GameFont';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import { GameMath } from '@hs-src/hosanna-game/core/GameMath';
import { Hs2dLcg, Hs2dMiniMap, type Hs2dFloatingTextEmitOptions, type Hs2dFloatingTextSystem, type Hs2dTextPrewarmItem, type Hs2dTextRenderer } from '@hs-src/hosanna-game/core';
import type { GameScreen, GameSpriteHandle } from '@hs-src/hosanna-game/core/types';
import { CollisionLayer, GameCollisionManager, type CollisionData } from '@hs-src/hosanna-game/collision';
import { createHs2dYSortedSpriteRenderVisibilityState, FollowCameraController, Hs2dAssetGate, Hs2dAutoScrollCamera, Hs2dCamera, Hs2dCollisionBridge, Hs2dLevelManager, Hs2dLevelScene, Hs2dWorldBuilder, type Hs2dCameraUpdateResult, type Hs2dLevelObject, Hs2dParticleLayer, Hs2dTelemetry, Hs2dWorld, updateHs2dYSortedSpriteRenderVisibilityForCamera, type Hs2dCameraPushContext, type Hs2dCameraPushDecision, type Hs2dLayerSprite, type Hs2dLevel, type Hs2dSpriteGroup, type Hs2dSpriteLayer, type Hs2dSpritePool, type Hs2dTileLayer, type Hs2dYSortedSpriteRenderVisibilityState } from '@hs-src/hosanna-game/hosanna2d';
import { NATIVE_SHOOT_EM_UP_ASSETS } from './NativeShootEmUpAssets';
import { getVerticalShooterEnemyVariant } from './VerticalShooterDefs';
import { VERTICAL_SHOOTER_WAVE_ENEMY_CAPACITY } from './VerticalShooterWaveDirector';
import { VERTICAL_SHOOTER_LEVEL_1_WAVE_SCHEDULE } from './VerticalShooterWaveDefs';
import {
  VERTICAL_SHOOTER_COIN_CAPACITY,
  VERTICAL_SHOOTER_MISSILE_CAPACITY,
  VERTICAL_SHOOTER_PICKUP_CAPACITY,
  VERTICAL_SHOOTER_PROJECTILE_CAPACITY,
  VerticalShooterGameLogic,
  type VerticalShooterEnemyState,
  type VerticalShooterSnapshot,
  type VerticalShooterTickInput,
} from './VerticalShooterGameLogic';
import type { Hs2dProgressStore } from '@hs-src/hosanna-game/economy';
import { createVerticalShooterProgressStore, resolveShipLoadoutFromStore } from './VerticalShooterEconomy';
import { getVerticalShooterPickupDef, VERTICAL_SHOOTER_DEFAULT_SHIP_ID, VERTICAL_SHOOTER_PICKUP_DEFS } from './VerticalShooterUpgradeDefs';
import { createDefaultCompositorParticleRegions, type NativeRigParticleEmitter } from '@hs-src/hosanna-game/particles';
import { resolveGameAssetBundleUri } from '../assetBundles';
import { VerticalShooterPauseScene } from './VerticalShooterPauseScene';
import type { GameExampleContext } from '../types';

const TILE_SIZE = 128;
const OFFSCREEN = -1000;
const ENEMY_Z = 90;
const WAVE_ENEMY_Z = 92;
const PROJECTILE_Z = 108;
const SHIP_Z = 120;
const SHIP_WIDTH = 96;
const SHIP_HEIGHT = 128;
const ENEMY_SIZE = 128;
const PROJECTILE_WIDTH = 12;
const PROJECTILE_HEIGHT = 42;
const PROJECTILE_COLLISION_HEIGHT = 112;
const SHIP_ANCHOR = { x: SHIP_WIDTH / 2, y: SHIP_HEIGHT / 2 };
const ENEMY_ANCHOR = { x: ENEMY_SIZE / 2, y: ENEMY_SIZE / 2 };
const PROJECTILE_ANCHOR = { x: PROJECTILE_WIDTH / 2, y: PROJECTILE_HEIGHT / 2 };
const SHIP_PRETRANSLATION = { x: -SHIP_ANCHOR.x, y: -SHIP_ANCHOR.y };
const ENEMY_PRETRANSLATION = { x: -ENEMY_ANCHOR.x, y: -ENEMY_ANCHOR.y };
const PROJECTILE_PRETRANSLATION = { x: -PROJECTILE_ANCHOR.x, y: -PROJECTILE_ANCHOR.y };
const SHIP_COLLISION_SHAPE = { kind: 'circle' as const, x: 0, y: 0, radius: 30 };
// Enemy art footprint is ~76px (scripts/rescale-shooter-enemies.mjs); a
// radius-36 circle (72px) tracks the hull so hitboxes match the sprite.
const ENEMY_COLLISION_SHAPE = { kind: 'circle' as const, x: 0, y: 0, radius: 36 };
const PROJECTILE_COLLISION_SHAPE = { kind: 'rect' as const, x: -4, y: -PROJECTILE_HEIGHT / 2, width: 8, height: PROJECTILE_COLLISION_HEIGHT };
const FOREGROUND_LAYER_ID = 'vertical-shooter-foreground';
const PROJECTILE_POOL_SIZE = VERTICAL_SHOOTER_PROJECTILE_CAPACITY;
const COIN_POOL_SIZE = VERTICAL_SHOOTER_COIN_CAPACITY;
const PICKUP_POOL_SIZE = VERTICAL_SHOOTER_PICKUP_CAPACITY;
const MISSILE_POOL_SIZE = VERTICAL_SHOOTER_MISSILE_CAPACITY;
const WAVE_ENEMY_POOL_SIZE = VERTICAL_SHOOTER_WAVE_ENEMY_CAPACITY;
const ENEMY_POOL_SIZE = 24;
const PARTICLE_POOL_SIZE = 112;
const COIN_Z = 100;
const PICKUP_Z = 102;
const MISSILE_Z = 110;
// Coins, pickups, and the missile all draw from pickup-atlas.png, one 48px
// cell per frame; sprites render the whole cell (transparent margins), so a
// single size/anchor covers all three pools.
const PICKUP_ATLAS_CELL = 48;
const PICKUP_ATLAS_ANCHOR = { x: PICKUP_ATLAS_CELL / 2, y: PICKUP_ATLAS_CELL / 2 };
// Atlas frame ids (columns in pickup-atlas.png), indexed for coins by kind.
const COIN_FRAME_IDS = ['coin', 'coin-big'];
const PICKUP_ATLAS_FRAMES = ['coin', 'coin-big', 'pickup-missile', 'pickup-laser', 'pickup-rapid', 'pickup-wide', 'missile', 'pickup-speed', 'pickup-triple'];
const MISSILE_FRAME_ID = 'missile';
// Native-batch region indices: a pool's regionIndex is the position of its frame
// in the pool's frames array. Coins/pickups/missiles share PICKUP_ATLAS_FRAMES,
// so the region index is the frame's index in that array.
const COIN_REGION_INDICES = [PICKUP_ATLAS_FRAMES.indexOf('coin'), PICKUP_ATLAS_FRAMES.indexOf('coin-big')];
const MISSILE_REGION_INDEX = PICKUP_ATLAS_FRAMES.indexOf(MISSILE_FRAME_ID);
const ENABLE_ECONOMY = true;
const LASER_BEAM_HALF_WIDTH = 26;
const LASER_CORE_COLOR = 0xfef08aff;
const LASER_GLOW_COLOR = 0x22d3ee66;
const ENABLE_PROJECTILES = true;
const ENABLE_GAMEPLAY_COLLISIONS = false;
const ENABLE_PROJECTILE_ENEMY_COLLISIONS = true;
const ENABLE_DEBUG_HUD_TEXT = true;
const ENABLE_PARTICLES = true;
const ENABLE_COLLIDER_DEBUG_BY_DEFAULT = false;
const ENEMY_RENDER_VISIBILITY_PADDING = 384;
const ENEMY_RENDER_VISIBILITY_REFRESH_PIXELS = 128;
const SHIP_INPUT_RAMP_MS = 520;
const SHIP_INPUT_SPEED = 1080;
const SHIP_SCREEN_TOP_PAD = 64;
const SHIP_SCREEN_BOTTOM_FACTOR = 0.86;
const SHIP_WORLD_SIDE_PAD = 48;
// The canyon walls occupy the outer 6 tile columns each side (see
// scripts/rework-shooter-level.mjs). The navigable interior is cols 6..16, so
// keep the ship and wave anchors inside that band (left edge = 6 * 128).
const PLAY_AREA_INSET_X = 6 * TILE_SIZE;
const SCROLL_BASE_SPEED = 130;
const SCROLL_BOOST_PUSH_PER_SECOND = 0.24;
const SCROLL_BRAKE_PUSH_PER_SECOND = 0.72;
const SCROLL_COOL_PER_SECOND = 0.2;
const SCROLL_SPEED_CHANGE_PER_SECOND = 26;
const TURBO_SCROLL_SPEED_CHANGE_PER_SECOND = 520;
const SCROLL_BOOST_SPEED = 45;
const SCROLL_BRAKE_SPEED = 118;
const SCROLL_MIN_SPEED = 12;
const MEGA_BOOST_DURATION_MS = 3000;
const MEGA_BOOST_MULTIPLIER = 9;
// Warp speed: hold UP at the top of the control area for WARP_CHARGE_MS to
// engage a sustained mega-boost (super speed forward). Guns go cold while
// warping and stay cold through the WARP_DECEL_MS wind-down after UP is
// released, so it costs firepower to fly fast.
const WARP_CHARGE_MS = 3000;
const WARP_DECEL_MS = 3000;
const WARP_FADE_IN_MS = 260;
/** Screen-px band below the top clamp that still counts as "at the top". */
const WARP_TOP_TOLERANCE_PX = 56;
const WARP_STATE_IDLE = 0;
const WARP_STATE_ACTIVE = 1;
const WARP_STATE_DECEL = 2;
// Full-screen warp streaks (screen space, axis-aligned rects only). Alpha ramps
// are literal RGBA so no runtime color math overflows 2^31 on device.
const WARP_STREAK_COUNT = 46;
const WARP_STREAK_MIN_LEN = 40;
const WARP_STREAK_MAX_LEN = 220;
const WARP_STREAK_MIN_SPEED = 900;
const WARP_STREAK_MAX_SPEED = 2200;
const WARP_STREAK_MIN_WIDTH = 2;
const WARP_STREAK_MAX_WIDTH = 5;
const WARP_STREAK_COLORS = [0xcbe8ff22, 0xcbe8ff44, 0xcbe8ff66, 0xcbe8ff88, 0xcbe8ffaa, 0xcbe8ffcc, 0xcbe8ffee, 0xd8f2ffff];
const WARP_TINT_COLORS = [0x1b2a6b11, 0x1b2a6b1f, 0x24327d2b, 0x2c3a8f3a];
const MAP_ZOOM_MIN = 0.8;
const MAP_ZOOM_MAX = 1.0;
const MAP_ZOOM_CHANGE_PER_SECOND = 0.65;
const MAP_ZOOM_BASE_SPEED = SCROLL_BASE_SPEED;
// Zoom out visibly with speed: a full normal boost (base + boost speed)
// reaches MID zoom, hyperspace ramps on toward MIN. The old MID of 1.0 at
// 140 made normal boosts zoom by <1% — imperceptible.
const MAP_ZOOM_MID_SPEED = SCROLL_BASE_SPEED + SCROLL_BOOST_SPEED;
const MAP_ZOOM_MAX_SPEED = 1000;
const MAP_ZOOM_MID = 0.9;
const FLOATING_SCORE_TEXT_POOL_SIZE = 16;
const ENABLE_GAMEPLAY_SCORE_TEXT = true;
const ENABLE_ENEMY_HIT_PARTICLES = true;
const ENABLE_ENEMY_HIT_SFX = true;
const ENABLE_LIVE_SCORE_HUD = true;
const ENABLE_PROJECTILE_FIRE_SFX = true;
const ENABLE_PROJECTILE_TILE_HIT_PARTICLES = true;
const ENABLE_PROJECTILE_TILE_HIT_SFX = true;
const ENABLE_PROJECTILE_ENEMY_COLLISION_CHECKS = true;
const ENABLE_PROJECTILE_ENEMY_DAMAGE = true;
const ENABLE_HYPERSPACE_SFX = true;
const ENABLE_SHOOTER_PHASE_TIMING = true;
const ENABLE_SHOOTER_STATS_LOG = false;
const HYPERSPACE_SFX_REPEAT_MS = 360;
const ENEMY_HIT_SPARK_PARTICLES = 4;
/** Fixed floating-score labels, keyed by points, so the label string isn't rebuilt per event. */
const FLOATING_SCORE_LABELS: Record<number, string> = { 20: '+20', 100: '+100', 200: '+200', 500: '+500' };
const ENEMY_DESTROY_EXPLOSION_PARTICLES = 8;
const ENEMY_DESTROY_FIRE_PARTICLES = 4;
const ENEMY_DESTROY_SPARKLE_PARTICLES = 5;
/** Camera kick on enemy destruction: duration and world-pixel amplitude. */
const DESTROY_SHAKE_MS = 240;
const DESTROY_SHAKE_AMPLITUDE = 14;
const TILE_HIT_COOLDOWN_MS = 420;
const MINIMAP_WIDTH = 200;
const MINIMAP_MARGIN = 24;
/** Top/bottom inset: the minimap spans the screen height minus this on each edge. */
const MINIMAP_VERTICAL_MARGIN = 100;
/** Baked-terrain colors: translucent empty-space "screen" and solid tile silhouette. */
const MINIMAP_BG_COLOR = 0x0f172a99;
const MINIMAP_TERRAIN_COLOR = 0x8695b8ee;
const SHIP_COLLIDER_ID = 'vertical-shooter:ship';
const SHIP_COLLISION_DATA: CollisionData = { kind: 'player', entityId: SHIP_COLLIDER_ID };
/** Ship tile-hit probe offsets (nose, left/right flanks, tail) around the ship center. */
const SHIP_PROBE_DX = [0, -30, 30, 0];
const SHIP_PROBE_DY = [-44, 0, 0, 40];

function enemyVariantFrameId(variant: number): string {
  return 'enemy-variant-' + variant;
}

export class VerticalShooterLevelScene extends Hs2dLevelScene {
  private readonly bitmapCache = new GameBitmapCache();
  private readonly collisionManager = new GameCollisionManager();
  private readonly collisionBridge = new Hs2dCollisionBridge(this.collisionManager);
  private readonly titleFont = createGameFont(22, true);
  private readonly hudFont = createGameFont(18);
  private readonly levelManager: Hs2dLevelManager;
  private loadedLevel?: Hs2dLevel;
  private worldPixelWidth = 0;
  private worldPixelHeight = 0;
  private startCameraX = 0;
  private startCameraY = 0;
  private tileAtlasUri = '';
  private enemyAtlasUri = '';
  private shipUri = '';
  private projectileUri = '';
  private spaceSkyUri = '';
  private spaceParallaxFarUri = '';
  private spaceParallaxNearUri = '';
  private spaceMoonUri = '';
  private spaceStationUri = '';
  private spaceSatelliteUri = '';
  private spaceSideRocksLeftUri = '';
  private spaceSideRocksRightUri = '';
  /** Simulation core: enemies, weapons/power-ups, projectiles, scoring. */
  readonly logic = new VerticalShooterGameLogic();
  private logicSnapshot: VerticalShooterSnapshot = this.logic.getSnapshot();
  private readonly projectileCollisionIds: string[] = [];
  private readonly enemySprites: Hs2dLayerSprite[] = [];
  private readonly enemySpritesByWorldY: Hs2dLayerSprite[] = [];
  private readonly enemyRenderVisibilityState: Hs2dYSortedSpriteRenderVisibilityState = createHs2dYSortedSpriteRenderVisibilityState();
  protected override bootstrapCamera!: Hs2dCamera;
  private readonly cameraTarget = { x: 0, y: 0 };
  private readonly cameraAutoVelocity = { x: 0, y: 0 };
  /** Reused per burst (Roku covenant: no per-event allocation). */
  private readonly scratchEmitter: NativeRigParticleEmitter = {
    kind: 'sparkle',
    x: 0,
    y: 0,
    rateMs: 1,
    burstSize: 0,
    accumulatorMs: 1,
  };
  /** Reused per floating-score event (mutated in place, never retained by emitText). */
  private readonly scratchScoreEmit: Hs2dFloatingTextEmitOptions = {
    text: '',
    x: 0,
    y: 0,
    color: 0,
    velocityY: 0,
    lifetimeMs: 0,
    fadeAfterMs: 0,
    fadeColor: 0,
  };
  private shakeMs = 0;
  private assetGate?: Hs2dAssetGate;
  override readonly telemetry = new Hs2dTelemetry(ENABLE_SHOOTER_PHASE_TIMING ? CreateObject<ISGROTimespan>('roTimespan') : undefined);
  private terrainLayer: Hs2dTileLayer | undefined;
  private foregroundSpriteLayer: Hs2dSpriteLayer | undefined;
  private enemySpriteGroup: Hs2dSpriteGroup | undefined;
  private projectileSpritePool: Hs2dSpritePool<unknown> | undefined;
  private shipSpritePool: Hs2dSpritePool<unknown> | undefined;
  private coinSpritePool: Hs2dSpritePool<unknown> | undefined;
  private pickupSpritePool: Hs2dSpritePool<unknown> | undefined;
  private missileSpritePool: Hs2dSpritePool<unknown> | undefined;
  private waveEnemySpritePool: Hs2dSpritePool<unknown> | undefined;
  private pickupAtlasUri = '';
  /** Persistent coins + owned upgrades; the run's loadout resolves from it.
   * Assigned in the constructor (not a field initializer) so it never depends
   * on parameter-property vs field-initializer ordering across transpilers. */
  private progressStore!: Hs2dProgressStore;
  private shipSpeedScale = 1;
  /** Reused tick input (Roku covenant: no per-frame allocation). */
  private readonly scratchTickInput: VerticalShooterTickInput = {
    ships: [{ x: 0, y: 0, fire: false }],
    cameraY: 0,
    cullMinY: 0,
    cullMaxY: 0,
  };
  private shipX = 0;
  private shipY = 0;
  private inputX = 0;
  private inputY = 0;
  private inputStrengthX = 0;
  private inputStrengthY = 0;
  private readonly autoScroll = new Hs2dAutoScrollCamera({
    baseSpeed: SCROLL_BASE_SPEED,
    boostSpeed: SCROLL_BOOST_SPEED,
    brakeSpeed: SCROLL_BRAKE_SPEED,
    minSpeed: SCROLL_MIN_SPEED,
    boostPushPerSecond: SCROLL_BOOST_PUSH_PER_SECOND,
    brakePushPerSecond: SCROLL_BRAKE_PUSH_PER_SECOND,
    coolPerSecond: SCROLL_COOL_PER_SECOND,
    speedChangePerSecond: SCROLL_SPEED_CHANGE_PER_SECOND,
    turboSpeedChangePerSecond: TURBO_SCROLL_SPEED_CHANGE_PER_SECOND,
    megaBoostMultiplier: MEGA_BOOST_MULTIPLIER,
    zoom: {
      max: MAP_ZOOM_MAX,
      mid: MAP_ZOOM_MID,
      min: MAP_ZOOM_MIN,
      changePerSecond: MAP_ZOOM_CHANGE_PER_SECOND,
      baseSpeed: MAP_ZOOM_BASE_SPEED,
      midSpeed: MAP_ZOOM_MID_SPEED,
      maxSpeed: MAP_ZOOM_MAX_SPEED,
    },
  });
  private hyperspaceSfxHandle: number | undefined;
  // Warp-speed state machine (see WARP_* constants). warpIntensity drives the
  // full-screen streak overlay; the streak arrays are seeded once, reused.
  private warpState = WARP_STATE_IDLE;
  private warpChargeMs = 0;
  private warpDecelMs = 0;
  private warpIntensity = 0;
  private warpSfxRearmMs = 0;
  private warpStreaksInitialized = false;
  private readonly warpStreakX: number[] = [];
  private readonly warpStreakY: number[] = [];
  private readonly warpStreakLen: number[] = [];
  private readonly warpStreakSpeed: number[] = [];
  private readonly warpStreakWidth: number[] = [];
  private tileCollisionCooldownMs = 0;
  private visibleTiles = 0;
  private visibleEnemies = 0;
  private activeProjectiles = 0;
  private activeParticles = 0;
  private collisionsThisSecond = 0;
  private projectileCollisionChecksThisSecond = 0;
  private projectileEnemyHitsThisSecond = 0;
  private projectileEnemyDamageSkipsThisSecond = 0;
  private projectileTileHitsThisSecond = 0;
  private floatingScoreTextPool: Hs2dFloatingTextSystem | undefined;
  private hasPrewarmedGameplayTextCache = false;
  private lastEnemyRenderVisibilityCameraX = 999999999;
  private lastEnemyRenderVisibilityCameraY = 999999999;
  private hudStatusText = 'FPS 0  T 0  E 0  P 0  SFX 0/0';
  // HUD template strings are rebuilt only when their source value changes
  // (mirrors updateHudStatusText); the bitmap cache keys stay 'hp'/'score'.
  private hpText = '';
  private lastHpValue = -1;
  private scoreText = '';
  private lastScoreValue = -1;
  // Economy HUD labels, rebuilt only when their source value changes.
  private coinHudText = '';
  private lastCoinValue = -1;
  private ammoHudText = '';
  private lastAmmoValue = -1;
  private laserHudText = '';
  private lastLaserValue = -1;
  private runPowerHudText = '';
  private lastRunPowerKey = -1;
  private shipDestroyedFlashMs = 0;
  // Long-range radar strip: whole run at a glance over the baked terrain
  // silhouette (see bakeMinimapTerrain), with a per-frame ship marker.
  private minimap?: Hs2dMiniMap;
  private minimapStyleShip = 0;
  // Native-sprite-batch scratch buffers (Roku covenant: allocated once, reused
  // per frame — never per-frame allocation). Each hot pool queues its visible
  // entities into (regionIndices, worldXs, worldYs) then flushes in ONE native
  // block. Sized to pool capacity. See createNativeBatchScratch().
  private readonly coinBatchRegions: number[] = [];
  private readonly coinBatchXs: number[] = [];
  private readonly coinBatchYs: number[] = [];
  private readonly pickupBatchRegions: number[] = [];
  private readonly pickupBatchXs: number[] = [];
  private readonly pickupBatchYs: number[] = [];
  private readonly missileBatchRegions: number[] = [];
  private readonly missileBatchXs: number[] = [];
  private readonly missileBatchYs: number[] = [];
  private readonly waveEnemyBatchRegions: number[] = [];
  private readonly waveEnemyBatchXs: number[] = [];
  private readonly waveEnemyBatchYs: number[] = [];
  /** kindIndex -> pickup-atlas region index, precomputed once (pickup def order
   * differs from atlas frame order). */
  private readonly pickupKindRegionIndex: number[] = [];

  constructor(private readonly context: GameExampleContext) {
    super({
      viewportWidth: context.screenWidth || 1280,
      viewportHeight: context.screenHeight || 720,
      audioManager: context.audioManager,
      bundleId: NATIVE_SHOOT_EM_UP_ASSETS.bundleId,
      resolveAssetUri: (bundleId, assetKey, fallbackUri) => resolveGameAssetBundleUri(context, bundleId, assetKey, fallbackUri),
    });
    this.loadingLogTag = 'vertical-shooter';
    for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
      this.projectileCollisionIds.push('vertical-shooter:projectile:' + i);
    }
    GameCollisionManager.setDebugRenderingEnabled(ENABLE_COLLIDER_DEBUG_BY_DEFAULT);
    this.levelManager = new Hs2dLevelManager({
      bundleId: NATIVE_SHOOT_EM_UP_ASSETS.bundleId,
      levels: {
        1: {
          assetKey: NATIVE_SHOOT_EM_UP_ASSETS.level1BundleKey,
          fallbackUri: NATIVE_SHOOT_EM_UP_ASSETS.level1,
        },
      },
      resolveAssetUri: (_bundleId, assetKey, fallbackUri) => this.resolveBundleUri(assetKey, fallbackUri),
    });
    // Persistent economy: resolve the owned ship's loadout and apply it before
    // any run starts (health/ammo/laser/speed all come from upgrade levels).
    this.progressStore = createVerticalShooterProgressStore(this.context);
    if (ENABLE_ECONOMY) {
      const loadout = resolveShipLoadoutFromStore(this.progressStore, VERTICAL_SHOOTER_DEFAULT_SHIP_ID);
      this.logic.setShipLoadout(0, loadout);
      this.shipSpeedScale = loadout.speedScale;
    }
    // Bundle-dependent init (level, cameras, gate URIs) is deferred until the
    // asset bundle reports ready — pressing Start early must show a loading
    // status, not crash on an empty pkg:/ fallback read.
    this.tryInitializeAssets();
    this.context.audioManager.playMusic(NATIVE_SHOOT_EM_UP_ASSETS.musicSoundKey, 0.28);
  }

  private getBundleState(): string {
    const bundles = this.context.assetBundles;
    for (let i = 0; i < bundles.length; i++) {
      const bundle = bundles[i];
      if (bundle.bundleId === NATIVE_SHOOT_EM_UP_ASSETS.bundleId) {
        if (bundle.state === 'failed') {
          return 'failed: ' + (bundle.error ?? 'unknown error');
        }
        return bundle.state;
      }
    }
    return 'not-loaded';
  }

  /** One-shot bundle-dependent init; safe to retry every loading frame. */
  private tryInitializeAssets(): boolean {
    if (this.loadedLevel) {
      return true;
    }
    const bundleState = this.getBundleState();
    if (bundleState !== 'ready') {
      if (bundleState.indexOf('failed') === 0) {
        // Terminal: a failed bundle never becomes ready — say why instead of waiting.
        this.setLoadingStatus('asset bundle ' + NATIVE_SHOOT_EM_UP_ASSETS.bundleId + ' ' + bundleState + ' — check the asset server');
      } else {
        this.setLoadingStatus('waiting for asset bundle ' + NATIVE_SHOOT_EM_UP_ASSETS.bundleId + ' (' + bundleState + ')...');
      }
      return false;
    }
    this.loadedLevel = this.levelManager.loadLevel(1);
    this.worldPixelWidth = this.loadedLevel.worldWidth;
    this.worldPixelHeight = this.loadedLevel.worldHeight;
    this.startCameraX = Math.floor((this.worldPixelWidth - this.screenWidth) / 2);
    this.startCameraY = this.worldPixelHeight - this.screenHeight;
    this.bootstrapCamera = new Hs2dCamera({
      x: this.startCameraX,
      y: this.startCameraY,
      viewportWidth: this.screenWidth,
      viewportHeight: this.screenHeight,
      scale: this.mapZoom,
    });
    this.shipX = this.startCameraX + Math.floor(this.screenWidth / 2);
    this.shipY = this.startCameraY + Math.floor(this.screenHeight / 2);
    this.cameraTarget.x = this.shipX;
    this.cameraTarget.y = this.shipY;
    this.cameraController = new FollowCameraController({
      target: this.cameraTarget,
      automaticVelocity: this.cameraAutoVelocity,
      deadzone: {
        left: Math.floor(this.screenWidth * 0.30),
        right: Math.floor(this.screenWidth * 0.72),
        top: Math.floor(this.screenHeight * 0.50),
        bottom: Math.floor(this.screenHeight * 0.72),
      },
      bounds: { width: this.worldPixelWidth, height: this.worldPixelHeight },
      pushDelegate: this,
    });
    // Radar strips distort on purpose: a super-tall world at true aspect would
    // be a sliver, so use a fixed readable band on the right that spans the
    // screen height minus a top/bottom inset (scaleX/scaleY differ).
    const minimapWidth = MINIMAP_WIDTH;
    const minimapHeight = Math.max(1, this.screenHeight - MINIMAP_VERTICAL_MARGIN * 2);
    this.minimap = new Hs2dMiniMap({
      x: this.screenWidth - minimapWidth - MINIMAP_MARGIN,
      y: MINIMAP_VERTICAL_MARGIN,
      width: minimapWidth,
      height: minimapHeight,
      worldWidth: this.worldPixelWidth,
      worldHeight: this.worldPixelHeight,
      backgroundColor: 0x0f172a99,
      borderColor: 0x33415588,
      borderWidth: 2,
    });
    this.minimapStyleShip = this.minimap.defineMarkerStyle({ color: 0x67e8f9ff, size: 4 });
    this.bakeMinimapTerrain();
    this.tileAtlasUri = this.resolveBundleUri(NATIVE_SHOOT_EM_UP_ASSETS.tileAtlasBundleKey, NATIVE_SHOOT_EM_UP_ASSETS.tileAtlas);
    this.enemyAtlasUri = this.resolveBundleUri(NATIVE_SHOOT_EM_UP_ASSETS.enemyAtlasBundleKey, NATIVE_SHOOT_EM_UP_ASSETS.enemyAtlas);
    this.shipUri = this.resolveBundleUri(NATIVE_SHOOT_EM_UP_ASSETS.shipBundleKey, NATIVE_SHOOT_EM_UP_ASSETS.ship);
    this.projectileUri = this.resolveBundleUri(NATIVE_SHOOT_EM_UP_ASSETS.projectileBundleKey, NATIVE_SHOOT_EM_UP_ASSETS.projectile);
    this.pickupAtlasUri = this.resolveBundleUri(NATIVE_SHOOT_EM_UP_ASSETS.pickupAtlasBundleKey, NATIVE_SHOOT_EM_UP_ASSETS.pickupAtlas);
    this.spaceSkyUri = this.resolveBundleUri(NATIVE_SHOOT_EM_UP_ASSETS.spaceSkyBundleKey, NATIVE_SHOOT_EM_UP_ASSETS.spaceSky);
    this.spaceParallaxFarUri = this.resolveBundleUri(NATIVE_SHOOT_EM_UP_ASSETS.spaceParallaxFarBundleKey, NATIVE_SHOOT_EM_UP_ASSETS.spaceParallaxFar);
    this.spaceParallaxNearUri = this.resolveBundleUri(NATIVE_SHOOT_EM_UP_ASSETS.spaceParallaxNearBundleKey, NATIVE_SHOOT_EM_UP_ASSETS.spaceParallaxNear);
    this.spaceMoonUri = this.resolveBundleUri(NATIVE_SHOOT_EM_UP_ASSETS.spaceMoonBundleKey, NATIVE_SHOOT_EM_UP_ASSETS.spaceMoon);
    this.spaceStationUri = this.resolveBundleUri(NATIVE_SHOOT_EM_UP_ASSETS.spaceStationBundleKey, NATIVE_SHOOT_EM_UP_ASSETS.spaceStation);
    this.spaceSatelliteUri = this.resolveBundleUri(NATIVE_SHOOT_EM_UP_ASSETS.spaceSatelliteBundleKey, NATIVE_SHOOT_EM_UP_ASSETS.spaceSatellite);
    this.spaceSideRocksLeftUri = this.resolveBundleUri(NATIVE_SHOOT_EM_UP_ASSETS.spaceSideRocksLeftBundleKey, NATIVE_SHOOT_EM_UP_ASSETS.spaceSideRocksLeft);
    this.spaceSideRocksRightUri = this.resolveBundleUri(NATIVE_SHOOT_EM_UP_ASSETS.spaceSideRocksRightBundleKey, NATIVE_SHOOT_EM_UP_ASSETS.spaceSideRocksRight);
    const assetGate = new Hs2dAssetGate({ bitmapCache: this.bitmapCache });
    assetGate.add('tile-atlas', this.tileAtlasUri);
    assetGate.add('enemy-atlas', this.enemyAtlasUri);
    assetGate.add('ship', this.shipUri);
    assetGate.add('projectile', this.projectileUri);
    if (ENABLE_ECONOMY) {
      assetGate.add('pickup-atlas', this.pickupAtlasUri);
    }
    assetGate.add('space-sky', this.spaceSkyUri);
    assetGate.add('space-parallax-far', this.spaceParallaxFarUri);
    assetGate.add('space-parallax-near', this.spaceParallaxNearUri);
    assetGate.add('space-moon', this.spaceMoonUri);
    assetGate.add('space-station', this.spaceStationUri);
    assetGate.add('space-satellite', this.spaceSatelliteUri);
    assetGate.add('space-side-rocks-left', this.spaceSideRocksLeftUri);
    assetGate.add('space-side-rocks-right', this.spaceSideRocksRightUri);
    this.createEnemies();
    this.assetGate = assetGate;
    return true;
  }

  private get mapZoom(): number {
    return this.autoScroll.zoom;
  }

  protected override get activeCamera(): Hs2dCamera {
    return this.world?.camera ?? this.bootstrapCamera;
  }

  private pushPauseScene(): void {
    this.game?.pushScene(new VerticalShooterPauseScene({
      screenWidth: this.screenWidth,
      screenHeight: this.screenHeight,
      audioManager: this.context.audioManager,
      controlManager: this.context.controlManager,
      onRestart: () => this.restartLevel(),
      onQuit: () => this.context.navigateToMenu(),
    }));
  }

  protected override onUpdate(deltaMs: number, _inputs: GameInput[]): void {
    this.updateWarp(deltaMs);
    this.updateAutoScroll(deltaMs);
    this.updateShipInput(deltaMs);
    this.tickSceneCamera(deltaMs);
    this.markPhaseTimer();
    const tickInput = this.scratchTickInput;
    const shipInput = tickInput.ships[0];
    shipInput.x = this.shipX;
    shipInput.y = this.shipY;
    shipInput.fire = ENABLE_PROJECTILES && !this.isFiringSuppressedByWarp();
    tickInput.cameraY = this.cameraY;
    // Coins/pickups despawn once they fall a screen-height below the camera
    // (the world scrolls up) or drift well above it.
    const worldViewHeight = this.screenPixelsToWorld(this.screenHeight);
    tickInput.cullMinY = this.cameraY - worldViewHeight;
    tickInput.cullMaxY = this.cameraY + worldViewHeight * 2;
    this.logicSnapshot = this.logic.tick(deltaMs, tickInput);
    this.activeProjectiles = this.logicSnapshot.activeProjectileCount;
    this.telemetry.accumulatePhase('projectileUpdate');
    if (ENABLE_GAMEPLAY_COLLISIONS) {
      this.markPhaseTimer();
      this.updateCollisions(deltaMs);
      this.telemetry.accumulatePhase('projectileHit');
    } else if (ENABLE_PROJECTILE_ENEMY_COLLISIONS) {
      this.markPhaseTimer();
      this.checkProjectileHits();
      this.telemetry.accumulatePhase('projectileHit');
    }
    // Collision hits above push more events into the same tick's buffer, so
    // refresh the snapshot and process the full set exactly once per frame.
    this.logicSnapshot = this.logic.getSnapshot();
    this.processLogicEvents(this.logicSnapshot);
    this.floatingScoreTextPool?.update(deltaMs);
    this.minimap?.update(deltaMs);
  }

  protected override onRender(screen: GameScreen, world: Hs2dWorld): void {
    this.markPhaseTimer();
    world.render(screen);
    this.telemetry.accumulatePhase('render');
    this.frameCount++;
  }



  override dispose(): void {
    // Quitting mid-run still banks whatever coins were collected.
    this.bankRunCoins();
    this.stopHyperspaceSfx();
    if (this.context.audioManager.getCurrentMusic() === NATIVE_SHOOT_EM_UP_ASSETS.musicSoundKey) {
      this.context.audioManager.stopMusic();
    }
    this.collisionManager.dispose();
  }

  override shouldPlayDefaultMusic(): boolean {
    return false;
  }

  override isCollisionDebugRenderingHandled(): boolean {
    return false;
  }

  getDebugSnapshot(): {
    id: string;
    cameraX: number;
    cameraY: number;
    score: number;
    shipHealth: number;
    activeProjectiles: number;
    visibleTiles: number;
    visibleEnemies: number;
    activeParticles: number;
    isSceneReady: boolean;
  } {
    return {
      id: 'vertical-shooter',
      cameraX: this.cameraX,
      cameraY: this.cameraY,
      score: this.logicSnapshot.score,
      shipHealth: this.logicSnapshot.shipHealth,
      activeProjectiles: this.activeProjectiles,
      visibleTiles: this.visibleTiles,
      visibleEnemies: this.visibleEnemies,
      activeParticles: this.activeParticles,
      isSceneReady: this.world !== undefined,
    };
  }

  override getHs2dDebugSnapshot(): unknown {
    const sceneSnapshot = this.world?.getSnapshot();
    return {
      source: 'VerticalShooterLevelScene',
      scene: {
        camera: {
          x: this.cameraX,
          y: this.cameraY,
          viewportWidth: this.screenWidth,
          viewportHeight: this.screenHeight,
          scale: this.mapZoom,
        },
        layerCount: sceneSnapshot?.layerCount ?? 0,
        tileLayers: sceneSnapshot?.tileLayers ?? [],
        spritePools: sceneSnapshot?.spritePools ?? [],
        particleLayers: sceneSnapshot?.particleLayers ?? [],
      },
      controllerPairing: this.context.controlManager?.getPairingState(),
    };
  }

  override drawHud(screen: GameScreen): void {
    this.prewarmGameplayTextCache(screen);
    this.drawWarpOverlay(screen);
    this.drawCachedText(screen, 'title', 'Vertical Shooter', 36, 28, 0xffffffff, this.titleFont);
    this.drawScoreHudText(screen);
    this.updateHpText();
    this.drawCachedText(screen, 'hp', this.hpText, this.screenWidth - 170, 58, 0xa7f3d0ff, this.hudFont);
    this.updateRunPowerHudText();
    if (this.runPowerHudText !== '') {
      this.drawCachedText(screen, 'weapon', this.runPowerHudText, this.screenWidth - 170, 84, 0xfbbf24ff, this.hudFont);
    }
    if (ENABLE_DEBUG_HUD_TEXT) {
      this.drawCachedText(screen, 'status', this.hudStatusText, 36, 58, 0x55ff99ff, this.hudFont);
    }
    if (ENABLE_ECONOMY) {
      this.drawEconomyHud(screen);
    }
    this.drawMinimapHud(screen);
    this.floatingScoreTextPool?.draw(screen, this.activeCamera);
    this.drawWarpChargeHud(screen);
  }

  private drawEconomyHud(screen: GameScreen): void {
    // Beam is world-anchored; draw it under the HUD text.
    if (this.logicSnapshot.ships[0].laserRemainingMs > 0) {
      this.drawLaserBeam(screen);
    }
    this.updateEconomyHudText();
    this.drawCachedText(screen, 'coins', this.coinHudText, 36, 84, 0xfde047ff, this.hudFont);
    this.drawCachedText(screen, 'ammo', this.ammoHudText, 200, 84, 0xf97316ff, this.hudFont);
    this.drawCachedText(screen, 'laser', this.laserHudText, 340, 84, 0x22d3eeff, this.hudFont);
    if (!this.logicSnapshot.ships[0].alive && this.shipDestroyedFlashMs > 0) {
      this.hud.drawTextCentered(screen, 'SHIP DESTROYED', Math.floor(this.screenWidth / 2), Math.floor(this.screenHeight / 2), 0xf87171ff, this.titleFont);
    }
  }

  /** Screen-space laser column from the ship nose to the top of the screen. */
  private drawLaserBeam(screen: GameScreen): void {
    const zoom = this.mapZoom;
    const shipScreenX = (this.shipX - this.cameraX) * zoom;
    const noseScreenY = (this.shipY - this.cameraY) * zoom - SHIP_HEIGHT * 0.4 * zoom;
    const halfWidth = LASER_BEAM_HALF_WIDTH * zoom;
    // Outer glow then bright core, both from the top of the screen to the nose.
    screen.DrawRect(shipScreenX - halfWidth, 0, halfWidth * 2, Math.max(0, noseScreenY), LASER_GLOW_COLOR);
    screen.DrawRect(shipScreenX - halfWidth * 0.4, 0, halfWidth * 0.8, Math.max(0, noseScreenY), LASER_CORE_COLOR);
  }

  /** Full-screen warp streaks + tint (screen space), drawn under the HUD text. */
  private drawWarpOverlay(screen: GameScreen): void {
    const intensity = this.warpIntensity;
    if (intensity <= 0.001) return;
    this.initWarpStreaks();
    const tint = WARP_TINT_COLORS[Math.min(WARP_TINT_COLORS.length - 1, Math.floor(intensity * WARP_TINT_COLORS.length))];
    screen.DrawRect(0, 0, this.screenWidth, this.screenHeight, tint);
    const color = WARP_STREAK_COLORS[Math.min(WARP_STREAK_COLORS.length - 1, Math.floor(intensity * WARP_STREAK_COLORS.length))];
    const lenScale = 0.5 + intensity;
    for (let i = 0; i < WARP_STREAK_COUNT; i++) {
      screen.DrawRect(this.warpStreakX[i], this.warpStreakY[i], this.warpStreakWidth[i], this.warpStreakLen[i] * lenScale, color);
    }
    const cx = Math.floor(this.screenWidth / 2);
    if (this.warpState === WARP_STATE_ACTIVE) {
      this.hud.drawTextCentered(screen, 'WARP SPEED', cx, 118, 0xd8f2ffff, this.titleFont);
    } else if (this.warpState === WARP_STATE_DECEL) {
      this.hud.drawTextCentered(screen, 'DROPPING OUT OF WARP', cx, 118, 0x93c5fdff, this.hudFont);
    }
  }

  /** Charge meter while holding UP at the top, before warp engages. */
  private drawWarpChargeHud(screen: GameScreen): void {
    if (this.warpState !== WARP_STATE_IDLE || this.warpChargeMs <= 250) return;
    const progress = GameMath.clamp(this.warpChargeMs / WARP_CHARGE_MS, 0, 1);
    const barWidth = 240;
    const barHeight = 10;
    const x = Math.floor((this.screenWidth - barWidth) / 2);
    const y = 132;
    screen.DrawRect(x - 2, y - 2, barWidth + 4, barHeight + 4, 0x0f172acc);
    screen.DrawRect(x, y, Math.floor(barWidth * progress), barHeight, 0x67e8f9ff);
    this.hud.drawTextCentered(screen, 'WARP CHARGING', Math.floor(this.screenWidth / 2), y - 16, 0x67e8f9ff, this.hudFont);
  }

  private updateEconomyHudText(): void {
    const coins = this.logicSnapshot.runCoins;
    if (coins !== this.lastCoinValue) {
      this.lastCoinValue = coins;
      this.coinHudText = 'C ' + coins;
    }
    const ammo = this.logicSnapshot.ships[0].missileAmmo;
    if (ammo !== this.lastAmmoValue) {
      this.lastAmmoValue = ammo;
      this.ammoHudText = 'MSL ' + ammo;
    }
    const charges = this.logicSnapshot.ships[0].laserCharges;
    if (charges !== this.lastLaserValue) {
      this.lastLaserValue = charges;
      this.laserHudText = 'LSR ' + charges;
    }
  }

  /**
   * Bake the terrain layer once into the minimap surface so the radar shows the
   * actual tilemap silhouette instead of a flat translucent panel. Runs at level
   * load only (Roku covenant: draw() then blits the baked bitmap per frame).
   * Solid runs are coalesced per row to keep the one-time bake cheap.
   */
  private bakeMinimapTerrain(): void {
    const minimap = this.minimap;
    const level = this.loadedLevel;
    if (!minimap || !level) {
      return;
    }
    const columns = level.width;
    const rows = level.height;
    const tileW = level.tileWidth;
    const tileH = level.tileHeight;
    const kinds = level.getTileKinds('terrain');
    // false surface (platform can't allocate) → draw() falls back to a flat fill.
    if (!minimap.beginBackgroundPaint(MINIMAP_BG_COLOR, true)) {
      return;
    }
    for (let row = 0; row < rows; row++) {
      const rowBase = row * columns;
      let runStart = -1;
      for (let col = 0; col <= columns; col++) {
        const filled = col < columns && (kinds[rowBase + col] ?? -1) >= 0;
        if (filled) {
          if (runStart < 0) {
            runStart = col;
          }
        } else if (runStart >= 0) {
          minimap.paintBackgroundRect(runStart * tileW, row * tileH, (col - runStart) * tileW, tileH, MINIMAP_TERRAIN_COLOR);
          runStart = -1;
        }
      }
    }
  }

  private drawMinimapHud(screen: GameScreen): void {
    const minimap = this.minimap;
    if (!minimap) {
      return;
    }
    minimap.draw(screen);
    minimap.drawViewport(screen, this.cameraX, this.cameraY, this.screenWidth / this.mapZoom, this.screenHeight / this.mapZoom, 0x94a3b888);
    minimap.drawMarker(screen, this.minimapStyleShip, this.shipX, this.shipY);
  }

  private drawScoreHudText(screen: GameScreen): void {
    this.updateScoreText();
    const scoreText = this.scoreText;
    screen.DrawText(scoreText, this.screenWidth - 270, 28, 0xfef08aff, this.titleFont);
  }

  /** Rebuild the HP label only when ship health changes (mirrors updateHudStatusText). */
  private updateHpText(): void {
    const health = this.logicSnapshot.shipHealth;
    if (health !== this.lastHpValue) {
      this.lastHpValue = health;
      this.hpText = `HP ${health}`;
    }
  }

  private updateRunPowerHudText(): void {
    const levels = this.logicSnapshot.ships[0].runLevels;
    const l0 = levels[0];
    const l1 = levels[1];
    const l2 = levels[2];
    const l3 = levels[3];
    const l4 = levels[4];
    const key = l0 * 10000 + l1 * 1000 + l2 * 100 + l3 * 10 + l4;
    if (key === this.lastRunPowerKey) {
      return;
    }
    this.lastRunPowerKey = key;
    let text = '';
    if (l0 > 0) text = 'RF' + l0;
    if (l1 > 0) text = text === '' ? 'SP' + l1 : text + ' SP' + l1;
    if (l2 > 0) text = text === '' ? 'TS' + l2 : text + ' TS' + l2;
    if (l3 > 0) text = text === '' ? 'RK' + l3 : text + ' RK' + l3;
    if (l4 > 0) text = text === '' ? 'LZ' + l4 : text + ' LZ' + l4;
    this.runPowerHudText = text;
  }

  /** Rebuild the SCORE label only when the score changes (mirrors updateHudStatusText). */
  private updateScoreText(): void {
    if (!ENABLE_LIVE_SCORE_HUD) {
      this.scoreText = 'SCORE A/B';
      return;
    }
    const score = this.logicSnapshot.score;
    if (score !== this.lastScoreValue) {
      this.lastScoreValue = score;
      this.scoreText = `SCORE ${score}`;
    }
  }

  private prewarmGameplayTextCache(screen: GameScreen): void {
    if (this.hasPrewarmedGameplayTextCache) return;
    const renderer = this.activeTextRenderer;
    if (!renderer) return;
    this.hasPrewarmedGameplayTextCache = true;
    const texts = ['+20', '+100', '+200', '+500'];
    const colors = [0xfef08aff, 0xfbbf24ff, 0x67e8f9ff];
    const items: Hs2dTextPrewarmItem[] = [];
    for (let textIndex = 0; textIndex < texts.length; textIndex++) {
      for (let colorIndex = 0; colorIndex < colors.length; colorIndex++) {
        const color = colors[colorIndex];
        // HS-1126: one-time cache prewarm (guarded), not a per-frame path.
        // hs:disable-next-line bitwise-operator-polyfill
        const fadedColor = color & 0xffffff99;
        items.push({ cacheKey: this.getFloatingScoreCacheKey(texts[textIndex], color), text: texts[textIndex], color, font: this.titleFont });
        items.push({ cacheKey: this.getFloatingScoreCacheKey(texts[textIndex], fadedColor), text: texts[textIndex], color: fadedColor, font: this.titleFont });
      }
    }
    renderer.prewarmBitmapText(screen, items, OFFSCREEN, OFFSCREEN);
  }

  protected override handleInputs(inputs: GameInput[]): boolean {
    if (!this.isReady) {
      // Loading phase: only backing out is meaningful; gameplay actions
      // (restart, hyperspace, music) touch members that are not built yet.
      for (let i = 0; i < inputs.length; i++) {
        const input = inputs[i];
        if (!isHs2dSinglePlayerInput(input)) {
          continue;
        }
        if (isHs2dInputButton(input, 'back') && !input.release) {
          this.context.navigateToMenu();
          return true;
        }
      }
      return false;
    }
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (!isHs2dSinglePlayerInput(input)) {
        continue;
      }
      if (this.isReady && isHs2dInputButton(input, 'play') && !input.release) {
        this.pushPauseScene();
        return true;
      }
      if (isHs2dInputButton(input, 'back') && !input.release) {
        this.context.navigateToMenu();
        return true;
      }
      if (input.axis && input.axis.name === 'leftStick') {
        const axis = getHs2dInputAxisDirection(input);
        this.inputX = input.release ? 0 : axis.x;
        this.inputY = input.release ? 0 : axis.y;
        if (this.inputX === 0) this.inputStrengthX = 0;
        if (this.inputY === 0) this.inputStrengthY = 0;
        if (!input.release) this.nudgeShip(axis.x, axis.y);
      } else if (isHs2dInputButton(input, 'left')) {
        this.inputX = input.release ? 0 : -1;
        if (input.release) this.inputStrengthX = 0;
        else this.nudgeShip(-1, 0);
      } else if (isHs2dInputButton(input, 'right')) {
        this.inputX = input.release ? 0 : 1;
        if (input.release) this.inputStrengthX = 0;
        else this.nudgeShip(1, 0);
      } else if (isHs2dInputButton(input, 'up')) {
        this.inputY = input.release ? 0 : -1;
        if (input.release) this.inputStrengthY = 0;
        else this.nudgeShip(0, -1);
      } else if (isHs2dInputButton(input, 'down')) {
        this.inputY = input.release ? 0 : 1;
        if (input.release) this.inputStrengthY = 0;
        else this.nudgeShip(0, 1);
      } else if (isHs2dInputButton(input, 'ok') && !input.release) {
        this.restartLevel();
      } else if (isHs2dInputButton(input, 'options') && !input.release) {
        this.toggleMusic(NATIVE_SHOOT_EM_UP_ASSETS.musicSoundKey, 0.28);
      } else if (isHs2dInputButton(input, 'fastForward') && !input.release) {
        this.triggerFastForward();
      } else if (isHs2dInputButton(input, 'replay') && !input.release) {
        const isEnabled = GameCollisionManager.toggleDebugRendering();
        this.statusText = 'colliders: ' + (isEnabled ? 'on' : 'off');
      }
    }
    return false;
  }


  /** Bank coins collected this run into persistent storage. Transactional
   * (collectRunCoins zeroes the run tally), so calling it at every run
   * boundary — death, restart, quit — never double-counts. */
  private bankRunCoins(): void {
    if (!ENABLE_ECONOMY) return;
    this.progressStore.addCurrency(this.logic.collectRunCoins());
  }

  override restartLevel(): void {
    this.bankRunCoins();
    this.cameraX = this.startCameraX;
    this.cameraY = this.startCameraY;
    this.activeCamera.setScale(MAP_ZOOM_MAX);
    this.shipX = this.startCameraX + Math.floor(this.screenWidth / 2);
    this.shipY = this.startCameraY + Math.floor(this.screenHeight / 2);
    this.stopHyperspaceSfx();
    this.warpState = WARP_STATE_IDLE;
    this.warpChargeMs = 0;
    this.warpDecelMs = 0;
    this.warpIntensity = 0;
    this.warpSfxRearmMs = 0;
    this.autoScroll.reset();
    this.cameraAutoVelocity.y = -this.autoScroll.speed;
    this.inputStrengthX = 0;
    this.inputStrengthY = 0;
    this.inputX = 0;
    this.inputY = 0;
    this.tileCollisionCooldownMs = 0;
    this.particles?.clear();
    this.logic.reset();
    this.logicSnapshot = this.logic.getSnapshot();
    for (let i = 0; i < this.enemySprites.length; i++) {
      this.enemySprites[i]?.setVisible(true);
    }
    this.floatingScoreTextPool?.clearAllText();
    this.tickSceneCamera(0);
    this.updateEnemyRenderVisibility(true);
    this.updateSceneSprites();
  }

  /** FFWD fires the ship's banked laser. Super speed is no longer here — it is
   * the hold-UP warp (see updateWarp). */
  private triggerFastForward(): void {
    if (ENABLE_ECONOMY) {
      this.logic.activateShipLaser(0);
    }
  }

  /** Engage the sustained mega-boost + looped warp cue. Called on warp entry and
   * re-armed while UP is held (see updateWarp). */
  private startHyperspaceMode(): void {
    this.stopHyperspaceSfx();
    this.autoScroll.startMegaBoost(MEGA_BOOST_DURATION_MS);
    if (ENABLE_HYPERSPACE_SFX) {
      this.hyperspaceSfxHandle = this.context.audioManager.playLoopedSfx(NATIVE_SHOOT_EM_UP_ASSETS.hyperspaceSoundKey, 0.48, 2, MEGA_BOOST_DURATION_MS, HYPERSPACE_SFX_REPEAT_MS);
    }
  }

  /**
   * Warp-speed state machine. Hold UP while pinned at the top of the control
   * area for WARP_CHARGE_MS to engage: the mega-boost is pinned on and guns go
   * cold. Releasing UP drops out of warp into a WARP_DECEL_MS wind-down that
   * keeps guns cold until it completes.
   */
  private updateWarp(deltaMs: number): void {
    const pressingUp = this.inputY < 0;
    if (this.warpState === WARP_STATE_ACTIVE) {
      if (pressingUp) {
        this.autoScroll.startMegaBoost(MEGA_BOOST_DURATION_MS); // keep the boost pinned while held
        this.warpSfxRearmMs -= deltaMs;
        if (this.warpSfxRearmMs <= 0) {
          this.startHyperspaceMode();
          this.warpSfxRearmMs = MEGA_BOOST_DURATION_MS;
        }
        this.warpIntensity = GameMath.approach(this.warpIntensity, 1, deltaMs / WARP_FADE_IN_MS);
      } else {
        this.exitWarp();
      }
    } else if (this.warpState === WARP_STATE_DECEL) {
      this.warpDecelMs = Math.max(0, this.warpDecelMs - deltaMs);
      this.warpIntensity = GameMath.approach(this.warpIntensity, 0, deltaMs / WARP_DECEL_MS);
      if (this.warpDecelMs <= 0) {
        this.warpState = WARP_STATE_IDLE;
        this.warpIntensity = 0;
      }
    } else if (pressingUp && this.isShipAtControlTop()) {
      this.warpChargeMs += deltaMs;
      if (this.warpChargeMs >= WARP_CHARGE_MS) {
        this.enterWarp();
      }
    } else {
      this.warpChargeMs = 0;
    }
    this.updateWarpStreaks(deltaMs);
  }

  private enterWarp(): void {
    this.warpState = WARP_STATE_ACTIVE;
    this.warpChargeMs = 0;
    this.warpSfxRearmMs = MEGA_BOOST_DURATION_MS;
    this.startHyperspaceMode();
  }

  private exitWarp(): void {
    this.warpState = WARP_STATE_DECEL;
    this.warpDecelMs = WARP_DECEL_MS;
    this.autoScroll.stopMegaBoost();
    this.stopHyperspaceSfx();
  }

  /** Guns stay cold while warping and through the wind-down that follows it. */
  private isFiringSuppressedByWarp(): boolean {
    return this.warpState !== WARP_STATE_IDLE;
  }

  /** True when the ship is pinned at the top of the playable control band —
   * where the upward-push throttle saturates (updateAutoScroll's topEdge, 0.50).
   * The camera deadzone parks the ship there while UP is held, which is the warp
   * charge posture; the absolute top clamp (SHIP_SCREEN_TOP_PAD) is unreachable
   * mid-level because the camera keeps following. */
  private isShipAtControlTop(): boolean {
    const controlTop = this.screenToWorldControlY(0.50) + this.screenPixelsToWorld(WARP_TOP_TOLERANCE_PX);
    return (this.shipY - this.cameraY) <= controlTop;
  }

  private initWarpStreaks(): void {
    if (this.warpStreaksInitialized) return;
    this.warpStreaksInitialized = true;
    const rng = new Hs2dLcg(0x7a2b91c3);
    for (let i = 0; i < WARP_STREAK_COUNT; i++) {
      this.warpStreakX.push(Math.floor(rng.nextRange(0, this.screenWidth)));
      this.warpStreakY.push(Math.floor(rng.nextRange(0, this.screenHeight)));
      this.warpStreakLen.push(rng.nextRange(WARP_STREAK_MIN_LEN, WARP_STREAK_MAX_LEN));
      this.warpStreakSpeed.push(rng.nextRange(WARP_STREAK_MIN_SPEED, WARP_STREAK_MAX_SPEED));
      this.warpStreakWidth.push(Math.floor(rng.nextRange(WARP_STREAK_MIN_WIDTH, WARP_STREAK_MAX_WIDTH + 1)));
    }
  }

  /** Stream the streaks downward (ship flies up); faster/longer as warp deepens. */
  private updateWarpStreaks(deltaMs: number): void {
    if (this.warpIntensity <= 0.001) return;
    this.initWarpStreaks();
    const dt = deltaMs / 1000;
    const h = this.screenHeight;
    const speedScale = 0.35 + this.warpIntensity;
    for (let i = 0; i < WARP_STREAK_COUNT; i++) {
      let y = this.warpStreakY[i] + this.warpStreakSpeed[i] * speedScale * dt;
      if (y > h) y -= h + this.warpStreakLen[i];
      this.warpStreakY[i] = y;
    }
  }

  private stopHyperspaceSfx(): void {
    if (this.hyperspaceSfxHandle === undefined) {
      return;
    }
    this.context.audioManager.stopLoopedSfx(this.hyperspaceSfxHandle);
    this.hyperspaceSfxHandle = undefined;
  }

  private updateAutoScroll(deltaMs: number): void {
    const topEdge = this.screenToWorldControlY(0.50);
    const bottomEdge = this.screenToWorldControlY(0.72);
    const pushSpan = Math.floor(this.screenPixelsToWorld(this.screenHeight * 0.12));
    const screenY = this.shipY - this.cameraY;
    let pushDepth = 0;
    if (this.inputY < 0) {
      pushDepth = (topEdge + pushSpan - screenY) / pushSpan;
    } else if (this.inputY > 0) {
      pushDepth = (screenY - (bottomEdge - pushSpan)) / pushSpan;
    }
    this.autoScroll.update(deltaMs, { direction: this.inputY, pushDepth });
    this.cameraAutoVelocity.y = -this.autoScroll.speed;
  }

  private updateShipInput(deltaMs: number): void {
    if (this.inputX === 0 && this.inputY === 0) return;
    if (this.inputX !== 0) this.inputStrengthX = Math.min(1, this.inputStrengthX + deltaMs / SHIP_INPUT_RAMP_MS);
    if (this.inputY !== 0) this.inputStrengthY = Math.min(1, this.inputStrengthY + deltaMs / SHIP_INPUT_RAMP_MS);
    const speed = SHIP_INPUT_SPEED * Math.min(2, this.shipSpeedScale * this.logicSnapshot.ships[0].runSpeedScale);
    this.shipX += this.inputX * this.inputStrengthX * speed * deltaMs / 1000;
    this.shipY += this.inputY * this.inputStrengthY * speed * deltaMs / 1000;
    this.clampShip();
  }

  protected override tickSceneCamera(deltaMs: number): Hs2dCameraUpdateResult | undefined {
    this.cameraTarget.x = this.shipX;
    this.cameraTarget.y = this.shipY;
    if (this.shakeMs > 0) {
      this.shakeMs = Math.max(0, this.shakeMs - deltaMs);
      // Decaying sine kick; deterministic, allocation-free (C2).
      const falloff = this.shakeMs / DESTROY_SHAKE_MS;
      const kick = Math.sin(this.shakeMs * 0.11) * DESTROY_SHAKE_AMPLITUDE * falloff;
      this.cameraTarget.x += kick;
      this.cameraTarget.y += kick * 0.4;
    }
    const result = super.tickSceneCamera(deltaMs, this.mapZoom);
    if (result) {
      this.shipY += result.automaticDy;
      this.clampShip();
    }
    return result;
  }

  onCameraPush(context: Hs2dCameraPushContext): Hs2dCameraPushDecision {
    return context.direction === 'down' ? 'block' : 'allow';
  }

  private clampCamera(): void {
    this.cameraX = GameMath.clamp(this.cameraX, 0, this.worldPixelWidth - this.screenWidth);
    this.cameraY = GameMath.clamp(this.cameraY, 0, this.worldPixelHeight - this.screenHeight);
    this.clampShip();
  }

  private clampShip(): void {
    this.shipX = GameMath.clamp(this.shipX, PLAY_AREA_INSET_X + SHIP_WORLD_SIDE_PAD, this.worldPixelWidth - PLAY_AREA_INSET_X - SHIP_WORLD_SIDE_PAD);
    this.shipY = GameMath.clamp(this.shipY, this.cameraY + this.screenPixelsToWorld(SHIP_SCREEN_TOP_PAD), this.cameraY + this.screenToWorldControlY(SHIP_SCREEN_BOTTOM_FACTOR));
  }



  private nudgeShip(dx: number, dy: number): void {
    if (dx !== 0) {
      this.shipX += dx;
      if (this.inputStrengthX < 0.05) this.inputStrengthX = 0.05;
    }
    if (dy !== 0) {
      this.shipY += dy;
      if (this.inputStrengthY < 0.05) this.inputStrengthY = 0.05;
    }
    this.clampCamera();
  }

  /** Translate simulation events into particles, SFX, shake, and score text. */
  private processLogicEvents(snapshot: VerticalShooterSnapshot): void {
    let coinsCollectedThisFrame = false;
    for (let i = 0; i < snapshot.eventCount; i++) {
      const event = snapshot.events[i];
      if (event.kind === 'coinCollected') {
        coinsCollectedThisFrame = true;
        continue;
      }
      if (event.kind === 'pickupCollected') {
        this.context.audioManager.playSfx(NATIVE_SHOOT_EM_UP_ASSETS.hitSoundKey, 0.4, 0);
        this.emitBurst('sparkle', event.x, event.y, 6);
        this.emitFloatingLabel(event.token, event.x, event.y - 24, 0x67e8f9ff);
        continue;
      }
      if (event.kind === 'missileFired') {
        this.context.audioManager.playSfx(NATIVE_SHOOT_EM_UP_ASSETS.shootSoundKey, 0.4, 1);
        continue;
      }
      if (event.kind === 'laserStarted') {
        this.context.audioManager.playSfx(NATIVE_SHOOT_EM_UP_ASSETS.explosionSoundKey, 0.4, 1);
        this.emitBurst('sparkle', event.x, event.y - SHIP_HEIGHT * 0.4, 8);
        continue;
      }
      if (event.kind === 'laserEnded') {
        continue;
      }
      if (event.kind === 'shipDestroyed') {
        this.handleShipDestroyed(event.x, event.y);
        continue;
      }
      if (event.kind === 'projectileFired') {
        if (ENABLE_PROJECTILE_FIRE_SFX) {
          this.context.audioManager.playSfx(NATIVE_SHOOT_EM_UP_ASSETS.shootSoundKey, 0.32, event.index % 2);
        }
      } else if (event.kind === 'projectileTileHit') {
        if (ENABLE_PROJECTILE_TILE_HIT_PARTICLES) {
          this.emitBurst('sparkle', event.x, event.y, 4);
        }
        if (ENABLE_PROJECTILE_TILE_HIT_SFX) {
          this.context.audioManager.playSfx(NATIVE_SHOOT_EM_UP_ASSETS.hitSoundKey, 0.22, 1);
        }
        this.collisionsThisSecond++;
        this.projectileTileHitsThisSecond++;
      } else if (event.kind === 'enemyHit' || event.kind === 'waveEnemyHit') {
        if (ENABLE_ENEMY_HIT_SFX) {
          this.context.audioManager.playSfx(NATIVE_SHOOT_EM_UP_ASSETS.hitSoundKey, 0.28, 1);
        }
        if (ENABLE_ENEMY_HIT_PARTICLES) {
          this.emitBurst('sparkle', event.x, event.y, ENEMY_HIT_SPARK_PARTICLES);
        }
        if (ENABLE_GAMEPLAY_SCORE_TEXT) {
          this.emitFloatingScoreText(event.points, event.x, event.y - 24);
        }
      } else if (event.kind === 'enemyDestroyed' || event.kind === 'waveEnemyDestroyed') {
        if (ENABLE_ENEMY_HIT_SFX) {
          this.context.audioManager.playSfx(NATIVE_SHOOT_EM_UP_ASSETS.hitSoundKey, 0.28, 1);
          this.context.audioManager.playSfx(NATIVE_SHOOT_EM_UP_ASSETS.explosionSoundKey, 0.55, 0);
        }
        if (ENABLE_ENEMY_HIT_PARTICLES) {
          this.emitBurst('explosion', event.x, event.y, ENEMY_DESTROY_EXPLOSION_PARTICLES);
          this.emitBurst('fire', event.x, event.y + 8, ENEMY_DESTROY_FIRE_PARTICLES);
          this.emitBurst('sparkle', event.x, event.y - 8, ENEMY_DESTROY_SPARKLE_PARTICLES);
        }
        this.shakeMs = DESTROY_SHAKE_MS;
        if (ENABLE_GAMEPLAY_SCORE_TEXT) {
          this.emitFloatingScoreText(event.points, event.x, event.y - 48);
        }
        if (event.kind === 'enemyDestroyed') {
          this.releaseEnemySprite(event.index);
        }
      } else if (event.kind === 'enemyRespawned') {
        this.enemySprites[event.index]?.setVisible(true);
        this.updateEnemyRenderVisibility(true);
      } else if (event.kind === 'waveCleared') {
        if (ENABLE_GAMEPLAY_SCORE_TEXT) {
          this.emitFloatingScoreText(event.points, event.x, event.y);
        }
      }
    }
    // One coin ping per frame no matter how many were vacuumed up (no channel spam).
    if (coinsCollectedThisFrame) {
      this.context.audioManager.playSfx(NATIVE_SHOOT_EM_UP_ASSETS.hitSoundKey, 0.16, 0);
    }
    if (this.shipDestroyedFlashMs > 0) {
      this.shipDestroyedFlashMs = Math.max(0, this.shipDestroyedFlashMs - 16);
    }
  }

  private handleShipDestroyed(x: number, y: number): void {
    this.emitBurst('explosion', x, y, 16);
    this.emitBurst('fire', x, y, 8);
    this.context.audioManager.playSfx(NATIVE_SHOOT_EM_UP_ASSETS.explosionSoundKey, 0.7, 0);
    this.shakeMs = DESTROY_SHAKE_MS;
    this.shipDestroyedFlashMs = 1200;
    // Bank the run's coins, then reset for another attempt (restart re-banks
    // transactionally, so this is safe).
    this.bankRunCoins();
    this.restartLevel();
  }

  protected override updateParticles(deltaMs: number): void {
    if (!this.particles) return;
    Hs2dParticleLayer.updateRocketEmitters(this.particleEmitters, { x: this.shipX, y: this.shipY });
    super.updateParticles(deltaMs);
    this.activeParticles = this.particles.getStats().activeParticles;
  }

  private updateCollisions(deltaMs: number): void {
    if (this.tileCollisionCooldownMs > 0) {
      this.tileCollisionCooldownMs = Math.max(0, this.tileCollisionCooldownMs - deltaMs);
    }
    if (this.tileCollisionCooldownMs <= 0) {
      this.checkShipTileHits();
      this.checkShipEnemyHits();
    }
    this.checkProjectileHits();
  }

  private checkShipTileHits(): void {
    for (let i = 0; i < SHIP_PROBE_DX.length; i++) {
      const tileX = GameMath.floorToInt((this.shipX + SHIP_PROBE_DX[i]) / TILE_SIZE);
      const tileY = GameMath.floorToInt((this.shipY + SHIP_PROBE_DY[i]) / TILE_SIZE);
      if (this.loadedLevel?.isSolidTile(tileX, tileY)) {
        this.logic.damageShip(5);
        this.tileCollisionCooldownMs = TILE_HIT_COOLDOWN_MS;
        this.bounceShipOffTile(tileX, tileY);
        this.emitBurst('explosion', this.shipX, this.shipY, 10);
        this.context.audioManager.playSfx(NATIVE_SHOOT_EM_UP_ASSETS.explosionSoundKey, 0.45, 0);
        this.collisionsThisSecond++;
        return;
      }
    }
  }

  private checkShipEnemyHits(): void {
    const enemies = this.logicSnapshot.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const enemy = enemies[i];
      if (enemy.isDestroyed) continue;
      if (!this.isEnemyVisible(enemy)) continue;
      const dx = enemy.worldX - this.shipX;
      const dy = enemy.worldY - this.shipY;
      if (dx * dx + dy * dy <= 70 * 70) {
        this.logic.damageShip(10);
        this.logic.forceDestroyEnemy(i);
        this.releaseEnemySprite(i);
        this.tileCollisionCooldownMs = TILE_HIT_COOLDOWN_MS;
        this.emitBurst('explosion', this.shipX, this.shipY, 8);
        this.context.audioManager.playSfx(NATIVE_SHOOT_EM_UP_ASSETS.explosionSoundKey, 0.34, 1);
        this.collisionsThisSecond++;
        return;
      }
    }
  }

  private checkProjectileHits(): void {
    this.syncProjectileCollisionSprites();
    const projectiles = this.logicSnapshot.projectiles;
    for (let i = 0; i < projectiles.length; i++) {
      if (!projectiles[i].active) continue;
      if (!ENABLE_PROJECTILE_ENEMY_COLLISION_CHECKS) continue;
      this.projectileCollisionChecksThisSecond++;
      const hit = this.collisionManager.checkFirst(this.projectileCollisionIds[i]);
      if (hit && hit.other.kind === 'enemy' && typeof hit.other.enemyIndex === 'number') {
        this.projectileEnemyHitsThisSecond++;
        this.collisionsThisSecond++;
        if (ENABLE_PROJECTILE_ENEMY_DAMAGE) {
          // Damage/score/destroy resolve in the logic core; the resulting
          // events surface on the next tick's snapshot for particles/SFX.
          if (!this.logic.applyProjectileEnemyDamage(i, hit.other.enemyIndex) && hit.otherSprite) {
            this.hideCollisionSprite(hit.otherSprite);
          }
        } else {
          this.logic.deactivateProjectile(i);
          this.projectileEnemyDamageSkipsThisSecond++;
        }
        // The projectile was consumed after this frame's sprite sync ran, so
        // hide its sprite immediately (the sync only runs once per frame).
        this.hideProjectileSpriteAt(i);
      }
    }
  }

  private syncProjectileCollisionSprites(): void {
    if (!ENABLE_PROJECTILE_ENEMY_COLLISION_CHECKS) return;
    const projectileSpritePool = this.projectileSpritePool;
    if (!projectileSpritePool) return;
    const camera = this.activeCamera;
    const projectiles = this.logicSnapshot.projectiles;
    for (let i = 0; i < projectiles.length; i++) {
      const projectile = projectiles[i];
      const sprite = projectileSpritePool.getSprite(i);
      if (!projectile.active) {
        if (sprite.isVisible || sprite.isLayerVisible) {
          sprite.setVisible(false);
          sprite.hide(OFFSCREEN, OFFSCREEN);
        }
        continue;
      }
      sprite.setWorldPosition(projectile.x, projectile.y);
      sprite.setVisible(true);
      sprite.setProjectedPosition(camera);
    }
  }

  private releaseEnemySprite(enemyIndex: number): void {
    this.enemySprites[enemyIndex]?.setVisible(false);
  }

  private hideCollisionSprite(sprite: GameSpriteHandle): void {
    sprite.SetDrawableFlag(false);
    sprite.SetMemberFlags(0);
    sprite.SetCollidableFlags(0);
    sprite.MoveTo(OFFSCREEN, OFFSCREEN);
  }

  private bounceShipOffTile(tileX: number, tileY: number): void {
    const tileCenterX = tileX * TILE_SIZE + Math.floor(TILE_SIZE / 2);
    const tileCenterY = tileY * TILE_SIZE + Math.floor(TILE_SIZE / 2);
    const bounce = Math.floor(TILE_SIZE / 3);
    const dx = tileCenterX - this.shipX;
    const dy = tileCenterY - this.shipY;
    if (Math.abs(dx) > Math.abs(dy)) this.shipX += dx < 0 ? bounce : -bounce;
    else this.shipY += dy < 0 ? bounce : -bounce;
    this.clampShip();
  }

  private hideProjectileSpriteAt(index: number): void {
    const sprite = this.projectileSpritePool?.getSprite(index);
    if (!sprite) return;
    sprite.setVisible(false);
    sprite.hide(OFFSCREEN, OFFSCREEN);
  }

  protected override buildWorld(): Hs2dWorld | undefined {
    if (this.world) return this.world;
    if (!this.tryInitializeAssets()) {
      return undefined;
    }
    const assetGate = this.assetGate as Hs2dAssetGate;
    if (!assetGate.poll()) {
      this.setLoadingStatus(assetGate.getStatusText());
      return undefined;
    }
    const built = Hs2dWorldBuilder.fromLevel({
      level: this.loadedLevel as Hs2dLevel,
      assets: this.assetGate as Hs2dAssetGate,
      viewportWidth: this.screenWidth,
      viewportHeight: this.screenHeight,
      cameraX: this.cameraX,
      cameraY: this.cameraY,
      parallaxOriginX: this.startCameraX,
      parallaxOriginY: this.startCameraY,
      scale: this.bootstrapCamera.scale,
      clearColor: 0x273a64ff,
      spriteLayerId: FOREGROUND_LAYER_ID,
      cullPadding: 128,
      zoomScaleRatio: 1,
      minScale: MAP_ZOOM_MIN,
      maxScale: MAP_ZOOM_MAX,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
      decorFrames: { 'moon': 'space-moon', 'station': 'space-station', 'satellite': 'space-satellite', 'side-rocks-left': 'space-side-rocks-left', 'side-rocks-right': 'space-side-rocks-right' },
      entities: {
        enemy: {
          capacity: ENEMY_POOL_SIZE,
          asset: 'enemy-atlas',
          frames: [
            { id: 'enemy-variant-0', x: 0, y: 0, width: ENEMY_SIZE, height: ENEMY_SIZE },
            { id: 'enemy-variant-1', x: ENEMY_SIZE, y: 0, width: ENEMY_SIZE, height: ENEMY_SIZE },
            { id: 'enemy-variant-2', x: ENEMY_SIZE * 2, y: 0, width: ENEMY_SIZE, height: ENEMY_SIZE },
            { id: 'enemy-variant-3', x: ENEMY_SIZE * 3, y: 0, width: ENEMY_SIZE, height: ENEMY_SIZE },
          ],
          initialFrameId: 'enemy-variant-0',
          boundsWidth: ENEMY_SIZE,
          boundsHeight: ENEMY_SIZE,
          anchor: ENEMY_ANCHOR,
          zIndex: ENEMY_Z,
          collisionBridge: this.collisionBridge,
          spawn: (object, sprite, index) => this.spawnEnemySprite(object, sprite, index),
        },
      },
      hud: this,
    });
    const hs2dScene = built.world;
    hs2dScene.setCameraController(this.cameraController);
    this.foregroundSpriteLayer = built.spriteLayer;
    this.terrainLayer = built.tileLayers['terrain'] as Hs2dTileLayer;
    this.enemySpriteGroup = built.entityGroups['enemy'];
    this.sortEnemySpritesByWorldY();
    this.createSpritePools(hs2dScene);
    if (ENABLE_PARTICLES) {
      this.particles = hs2dScene.addParticleLayer({
        id: 'vertical-shooter:particles',
        layer: FOREGROUND_LAYER_ID,
        regions: createDefaultCompositorParticleRegions(),
        poolSize: PARTICLE_POOL_SIZE,
        projectionScaleRatio: 1,
      });
      this.particleEmitters.push(...this.createNativeParticleEmitters());
    }
    this.world = hs2dScene;
    const viewWorldHeight = this.screenPixelsToWorld(this.screenHeight);
    this.logic.registerWaveSchedule(
      VERTICAL_SHOOTER_LEVEL_1_WAVE_SCHEDULE,
      this.worldPixelWidth,
      viewWorldHeight,
      this.worldPixelHeight - viewWorldHeight,
      PLAY_AREA_INSET_X,
    );
    this.createFloatingScoreTextPool(hs2dScene.textRenderer);
    this.tickSceneCamera(0);
    this.updateEnemyRenderVisibility(true);
    this.updateSceneSprites();
    return this.world;
  }

  protected override updateSceneSprites(): void {
    const hs2dScene = this.world;
    if (!hs2dScene) return;
    this.visibleTiles = this.terrainLayer?.getStats().visibleTiles ?? 0;
    this.updateEnemyRenderVisibility(false);
    this.updateProjectileSprites();
    this.updateWaveEnemySprites();
    if (ENABLE_ECONOMY) {
      this.updateEconomySprites();
    }
    this.updateShipSprite();
    this.visibleEnemies = this.enemySpriteGroup?.getActiveSprites() ?? 0;
  }

  /** Native-batched sync of coin/pickup/missile sprites from the snapshot. Each
   * pool queues its ACTIVE entities (region index + world x/y) into its scratch
   * arrays, then flushes the whole project+position+show / hide-tail sweep in one
   * native block via flushNativeBatch. Draw order (coin 100 / pickup 102 /
   * missile 110) is unchanged — z-index lives on the pooled sprites. */
  private updateEconomySprites(): void {
    const camera = this.activeCamera;
    const coinPool = this.coinSpritePool;
    if (coinPool) {
      const coins = this.logicSnapshot.coins;
      const regions = this.coinBatchRegions;
      const xs = this.coinBatchXs;
      const ys = this.coinBatchYs;
      let used = 0;
      for (let i = 0; i < coins.length; i++) {
        const coin = coins[i];
        if (!coin.active) continue;
        regions[used] = COIN_REGION_INDICES[coin.kindIndex] ?? COIN_REGION_INDICES[0];
        xs[used] = coin.x;
        ys[used] = coin.y;
        used++;
      }
      coinPool.flushNativeBatch(regions, xs, ys, used, camera);
    }
    const pickupPool = this.pickupSpritePool;
    if (pickupPool) {
      const pickups = this.logicSnapshot.pickups;
      const regions = this.pickupBatchRegions;
      const xs = this.pickupBatchXs;
      const ys = this.pickupBatchYs;
      const kindRegionIndex = this.pickupKindRegionIndex;
      let used = 0;
      for (let i = 0; i < pickups.length; i++) {
        const pickup = pickups[i];
        if (!pickup.active) continue;
        regions[used] = kindRegionIndex[pickup.kindIndex] ?? 0;
        xs[used] = pickup.x;
        ys[used] = pickup.y;
        used++;
      }
      pickupPool.flushNativeBatch(regions, xs, ys, used, camera);
    }
    const missilePool = this.missileSpritePool;
    if (missilePool) {
      const missiles = this.logicSnapshot.missiles;
      const regions = this.missileBatchRegions;
      const xs = this.missileBatchXs;
      const ys = this.missileBatchYs;
      let used = 0;
      for (let i = 0; i < missiles.length; i++) {
        const missile = missiles[i];
        if (!missile.active) continue;
        regions[used] = MISSILE_REGION_INDEX;
        xs[used] = missile.x;
        ys[used] = missile.y;
        used++;
      }
      missilePool.flushNativeBatch(regions, xs, ys, used, camera);
    }
  }

  private updateWaveEnemySprites(): void {
    const waveEnemies = this.logicSnapshot.waveEnemies;
    const waveEnemyPool = this.waveEnemySpritePool;
    if (!waveEnemyPool) return;
    // Cull wave enemies outside the view before drawing: waves spawn/cull with
    // large offscreen margins, so a chunk of the 32-slot pool is active but not
    // on screen. Skipping their draw is a pure render-cost win. Camera reads and
    // the band edges are hoisted once per frame (not per enemy).
    const camera = this.activeCamera;
    const camX = camera.x;
    const camY = camera.y;
    const viewW = this.screenPixelsToWorld(this.screenWidth);
    const viewH = this.screenPixelsToWorld(this.screenHeight);
    const minX = camX - ENEMY_SIZE;
    const maxX = camX + viewW + ENEMY_SIZE;
    const minY = camY - ENEMY_SIZE;
    const maxY = camY + viewH + ENEMY_SIZE;
    const regions = this.waveEnemyBatchRegions;
    const xs = this.waveEnemyBatchXs;
    const ys = this.waveEnemyBatchYs;
    let used = 0;
    for (let i = 0; i < waveEnemies.length; i++) {
      const enemy = waveEnemies[i];
      if (!enemy.active) continue;
      const ex = enemy.worldX;
      const ey = enemy.worldY;
      if (ex < minX || ex > maxX || ey < minY || ey > maxY) continue;
      // regionIndex == variant (wave-enemy frames are enemy-variant-0..3 in order).
      let variant = enemy.variant;
      if (variant < 0 || variant > 3) variant = 0;
      regions[used] = variant;
      xs[used] = ex;
      ys[used] = ey;
      used++;
    }
    waveEnemyPool.flushNativeBatch(regions, xs, ys, used, camera);
  }


  private spawnEnemySprite(_object: Hs2dLevelObject, sprite: Hs2dLayerSprite, index: number): void {
    // _object (the raw level object) is unused: enemy state comes from the sim snapshot by index.
    const enemy = this.logicSnapshot.enemies[index];
    if (!enemy) return;
    sprite.setFrame(enemyVariantFrameId(enemy.variant));
    sprite.setVisible(!enemy.isDestroyed);
    sprite.setCollisionData({
      kind: 'enemy',
      entityId: 'vertical-shooter:enemy-instance:' + index,
      poolIndex: index,
      enemyIndex: index,
    });
    this.enemySprites.push(sprite);
    this.enemySpritesByWorldY.push(sprite);
  }

  private createSpritePools(_scene: Hs2dWorld): void {
    if (this.shipSpritePool) return;
    const spriteLayer = this.foregroundSpriteLayer;
    if (!spriteLayer) return;
    const ship = this.bitmapCache.getOrCreate(this.shipUri);
    const projectile = this.bitmapCache.getOrCreate(this.projectileUri);
    const enemyAtlas = this.bitmapCache.getOrCreate(this.enemyAtlasUri);
    if (!ship || !projectile || !enemyAtlas) return;
    this.projectileSpritePool = spriteLayer.addSpritePool({
      id: 'vertical-shooter:projectiles',
      capacity: PROJECTILE_POOL_SIZE,
      definition: {
        source: projectile,
        frames: [{ id: 'projectile', x: 0, y: 0, width: PROJECTILE_WIDTH, height: PROJECTILE_HEIGHT }],
      },
      initialFrameId: 'projectile',
      anchor: PROJECTILE_ANCHOR,
      zIndex: PROJECTILE_Z,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
      collisionBridge: this.collisionBridge,
    });
    this.shipSpritePool = spriteLayer.addSpritePool({
      id: 'vertical-shooter:ship',
      capacity: 1,
      definition: {
        source: ship,
        frames: [{ id: 'ship', x: 0, y: 0, width: SHIP_WIDTH, height: SHIP_HEIGHT }],
      },
      initialFrameId: 'ship',
      anchor: SHIP_ANCHOR,
      zIndex: SHIP_Z,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
      collisionBridge: this.collisionBridge,
    });
    this.waveEnemySpritePool = spriteLayer.addSpritePool({
      id: 'vertical-shooter:wave-enemies',
      capacity: WAVE_ENEMY_POOL_SIZE,
      definition: {
        source: enemyAtlas,
        frames: [
          { id: 'enemy-variant-0', x: 0, y: 0, width: ENEMY_SIZE, height: ENEMY_SIZE },
          { id: 'enemy-variant-1', x: ENEMY_SIZE, y: 0, width: ENEMY_SIZE, height: ENEMY_SIZE },
          { id: 'enemy-variant-2', x: ENEMY_SIZE * 2, y: 0, width: ENEMY_SIZE, height: ENEMY_SIZE },
          { id: 'enemy-variant-3', x: ENEMY_SIZE * 3, y: 0, width: ENEMY_SIZE, height: ENEMY_SIZE },
        ],
      },
      initialFrameId: 'enemy-variant-0',
      anchor: ENEMY_ANCHOR,
      zIndex: WAVE_ENEMY_Z,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    this.createEconomySpritePools(spriteLayer);
    // OPT-IN native sprite batch: these pools drive their own project+position
    // sweep via flushNativeBatch, so exclude them from the layer's per-sprite
    // re-projection. Their sprites keep their z-index and are still composited
    // by the layer's single Draw() (z-order preserved: coins 100 / pickups 102 /
    // wave-enemies 92 / missiles 110 / ship 120). Projectiles are NOT batched:
    // their per-slot collision handles are read by the collision manager, so the
    // pool slots must stay index-stable (the batch compacts to slots 0..used-1).
    this.waveEnemySpritePool.isExternallyBatched = true;
    this.setupNativeBatchScratch();
    const enemySpriteGroup = this.enemySpriteGroup;
    if (!enemySpriteGroup) return;
    for (let i = 0; i < ENEMY_POOL_SIZE; i++) {
      const collisionId = 'vertical-shooter:enemy:' + i;
      const sprite = enemySpriteGroup.getPhysicalSprite(i);
      sprite.setCollision({
        id: collisionId,
        member: CollisionLayer.enemy,
        // HS-1126: collision-mask OR, built once during pool setup (not per-frame).
        // hs:disable-next-line bitwise-operator-polyfill
        collidesWith: ENABLE_PROJECTILE_ENEMY_COLLISION_CHECKS ? CollisionLayer.player | CollisionLayer.projectile : CollisionLayer.player,
        shape: ENEMY_COLLISION_SHAPE,
        pretranslation: ENEMY_PRETRANSLATION,
      });
      sprite.setCollisionData({ kind: 'enemy', entityId: collisionId, poolIndex: i, enemyIndex: -1 });
    }
    for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
      const collisionId = this.projectileCollisionIds[i];
      const sprite = this.projectileSpritePool.getSprite(i);
      if (ENABLE_PROJECTILE_ENEMY_COLLISION_CHECKS) {
        sprite.setCollision({
          id: collisionId,
          member: CollisionLayer.projectile,
          collidesWith: CollisionLayer.enemy,
          shape: PROJECTILE_COLLISION_SHAPE,
          pretranslation: PROJECTILE_PRETRANSLATION,
        });
        sprite.setCollisionData({ kind: 'projectile', entityId: collisionId, ownerId: 'ship', damage: 10 });
      }
    }
    const shipSprite = this.shipSpritePool.getSprite(0);
    shipSprite.setCollision({
      id: SHIP_COLLIDER_ID,
      member: CollisionLayer.player,
      collidesWith: CollisionLayer.enemy,
      shape: SHIP_COLLISION_SHAPE,
      pretranslation: SHIP_PRETRANSLATION,
    });
    shipSprite.setCollisionData(SHIP_COLLISION_DATA);
  }

  /** Coin, pickup, and missile pools all draw from the shared pickup atlas. */
  private createEconomySpritePools(spriteLayer: Hs2dSpriteLayer): void {
    if (!ENABLE_ECONOMY || this.coinSpritePool) return;
    const atlas = this.bitmapCache.getOrCreate(this.pickupAtlasUri);
    if (!atlas) return;
    const frames = PICKUP_ATLAS_FRAMES.map((id, index) => ({ id, x: index * PICKUP_ATLAS_CELL, y: 0, width: PICKUP_ATLAS_CELL, height: PICKUP_ATLAS_CELL }));
    this.coinSpritePool = spriteLayer.addSpritePool({
      id: 'vertical-shooter:coins',
      capacity: COIN_POOL_SIZE,
      definition: { source: atlas, frames },
      initialFrameId: COIN_FRAME_IDS[0],
      anchor: PICKUP_ATLAS_ANCHOR,
      zIndex: COIN_Z,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    this.pickupSpritePool = spriteLayer.addSpritePool({
      id: 'vertical-shooter:pickups',
      capacity: PICKUP_POOL_SIZE,
      definition: { source: atlas, frames },
      initialFrameId: 'pickup-missile',
      anchor: PICKUP_ATLAS_ANCHOR,
      zIndex: PICKUP_Z,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    this.missileSpritePool = spriteLayer.addSpritePool({
      id: 'vertical-shooter:missiles',
      capacity: MISSILE_POOL_SIZE,
      definition: { source: atlas, frames },
      initialFrameId: MISSILE_FRAME_ID,
      anchor: PICKUP_ATLAS_ANCHOR,
      zIndex: MISSILE_Z,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    // OPT-IN native sprite batch for the economy pools.
    this.coinSpritePool.isExternallyBatched = true;
    this.pickupSpritePool.isExternallyBatched = true;
    this.missileSpritePool.isExternallyBatched = true;
  }

  /** Allocate the per-pool native-batch scratch buffers once (never per frame)
   * and precompute the pickup kindIndex -> atlas region index map. */
  private setupNativeBatchScratch(): void {
    this.growNumberArray(this.coinBatchRegions, COIN_POOL_SIZE);
    this.growNumberArray(this.coinBatchXs, COIN_POOL_SIZE);
    this.growNumberArray(this.coinBatchYs, COIN_POOL_SIZE);
    this.growNumberArray(this.pickupBatchRegions, PICKUP_POOL_SIZE);
    this.growNumberArray(this.pickupBatchXs, PICKUP_POOL_SIZE);
    this.growNumberArray(this.pickupBatchYs, PICKUP_POOL_SIZE);
    this.growNumberArray(this.missileBatchRegions, MISSILE_POOL_SIZE);
    this.growNumberArray(this.missileBatchXs, MISSILE_POOL_SIZE);
    this.growNumberArray(this.missileBatchYs, MISSILE_POOL_SIZE);
    this.growNumberArray(this.waveEnemyBatchRegions, WAVE_ENEMY_POOL_SIZE);
    this.growNumberArray(this.waveEnemyBatchXs, WAVE_ENEMY_POOL_SIZE);
    this.growNumberArray(this.waveEnemyBatchYs, WAVE_ENEMY_POOL_SIZE);
    if (this.pickupKindRegionIndex.length === 0) {
      for (let i = 0; i < VERTICAL_SHOOTER_PICKUP_DEFS.length; i++) {
        const frameId = getVerticalShooterPickupDef(i).frameId;
        let regionIndex = PICKUP_ATLAS_FRAMES.indexOf(frameId);
        if (regionIndex < 0) regionIndex = 0;
        this.pickupKindRegionIndex.push(regionIndex);
      }
    }
  }

  private growNumberArray(array: number[], size: number): void {
    for (let i = array.length; i < size; i++) {
      array.push(0);
    }
  }

  private updateEnemyRenderVisibility(force: boolean): void {
    if (this.enemySpritesByWorldY.length === 0) return;
    const cameraX = this.activeCamera.x;
    const cameraY = this.activeCamera.y;
    if (
      !force
      && Math.abs(cameraX - this.lastEnemyRenderVisibilityCameraX) < ENEMY_RENDER_VISIBILITY_REFRESH_PIXELS
      && Math.abs(cameraY - this.lastEnemyRenderVisibilityCameraY) < ENEMY_RENDER_VISIBILITY_REFRESH_PIXELS
    ) {
      return;
    }
    updateHs2dYSortedSpriteRenderVisibilityForCamera(this.enemySpritesByWorldY, this.activeCamera, {
      boundsWidth: ENEMY_SIZE,
      boundsHeight: ENEMY_SIZE,
      anchorX: ENEMY_ANCHOR.x,
      anchorY: ENEMY_ANCHOR.y,
      padding: ENEMY_RENDER_VISIBILITY_PADDING,
    }, this.enemyRenderVisibilityState);
    this.lastEnemyRenderVisibilityCameraX = cameraX;
    this.lastEnemyRenderVisibilityCameraY = cameraY;
  }

  private sortEnemySpritesByWorldY(): void {
    for (let i = 1; i < this.enemySpritesByWorldY.length; i++) {
      const sprite = this.enemySpritesByWorldY[i];
      let j = i - 1;
      while (j >= 0 && this.enemySpritesByWorldY[j].worldY > sprite.worldY) {
        this.enemySpritesByWorldY[j + 1] = this.enemySpritesByWorldY[j];
        j--;
      }
      this.enemySpritesByWorldY[j + 1] = sprite;
    }
  }

  private updateProjectileSprites(): void {
    const projectileSpritePool = this.projectileSpritePool;
    if (!projectileSpritePool) return;
    const projectiles = this.logicSnapshot.projectiles;
    if (!ENABLE_PROJECTILE_ENEMY_COLLISION_CHECKS) {
      // With collision checks on, syncProjectileCollisionSprites() already
      // positioned the sprites this frame; only the fallback path syncs here.
      for (let i = 0; i < projectiles.length; i++) {
        const projectile = projectiles[i];
        const sprite = projectileSpritePool.getSprite(i);
        if (!projectile.active) {
          sprite.setVisible(false);
          continue;
        }
        sprite.setWorldPosition(projectile.x, projectile.y);
        sprite.setVisible(true);
      }
    }
    this.activeProjectiles = this.logicSnapshot.activeProjectileCount;
  }

  private updateShipSprite(): void {
    const shipSpritePool = this.shipSpritePool;
    if (!shipSpritePool) return;
    const shipSprite = shipSpritePool.getSprite(0);
    shipSprite.setWorldPosition(this.shipX, this.shipY);
    shipSprite.setVisible(true);
    shipSprite.setCollisionData(SHIP_COLLISION_DATA);
  }






  private isEnemyVisible(enemy: VerticalShooterEnemyState): boolean {
    return this.activeCamera.isRectVisible(enemy.worldX - ENEMY_ANCHOR.x, enemy.worldY - ENEMY_ANCHOR.y, ENEMY_SIZE, ENEMY_SIZE, 128);
  }

  private createEnemies(): void {
    const level = this.loadedLevel as Hs2dLevel;
    this.logic.setTerrain(level);
    const enemyObjects = level.getObjectsByType('enemies', 'enemy');
    for (let i = 0; i < enemyObjects.length; i++) {
      const object = enemyObjects[i];
      const variant = level.getNumberProperty(object, 'variant', i % 4);
      const health = level.getNumberProperty(object, 'health', getVerticalShooterEnemyVariant(variant).maxHealth);
      this.logic.addEnemy(object.x, object.y, variant, health);
    }
    if (ENABLE_ECONOMY) {
      // Scatter a handful of floating pickups through the level (missile ammo,
      // laser charges, timed power-ups) on top of the ones enemies drop.
      const count = Math.max(6, Math.floor(this.worldPixelHeight / 1500));
      this.logic.scatterLevelPickups(this.worldPixelWidth, this.worldPixelHeight, count, 0x2f6b1d3);
    }
    this.logicSnapshot = this.logic.getSnapshot();
  }

  private createNativeParticleEmitters(): NativeRigParticleEmitter[] {
    return [
      { kind: 'rocketFire', x: this.shipX, y: this.shipY + 58, rateMs: 24, burstSize: 1, accumulatorMs: 0 },
    ];
  }

  private emitBurst(kind: NativeRigParticleEmitter['kind'], x: number, y: number, burstSize: number): void {
    const emitter = this.scratchEmitter;
    emitter.kind = kind;
    emitter.x = x;
    emitter.y = y;
    emitter.burstSize = burstSize;
    this.particles?.emitForEmitter(emitter, this.activeCamera);
  }

  private emitFloatingScoreText(points: number, x: number, y: number): void {
    const pool = this.floatingScoreTextPool;
    if (!pool) return;
    const text = FLOATING_SCORE_LABELS[points] ?? '+' + points;
    const color = points >= 500 ? 0x67e8f9ff : points >= 200 ? 0xfbbf24ff : 0xfef08aff;
    const lifetimeMs = points >= 500 ? 1200 : 900;
    const emit = this.scratchScoreEmit;
    emit.text = text;
    emit.x = x;
    emit.y = y;
    emit.color = color;
    emit.velocityY = points >= 500 ? -128 : -96;
    emit.lifetimeMs = lifetimeMs;
    emit.fadeAfterMs = lifetimeMs * 0.66;
    // HS-1126: runs only on score events (enemy hit/destroy), not per-frame.
    // hs:disable-next-line bitwise-operator-polyfill
    emit.fadeColor = color & 0xffffff99;
    pool.emitText(emit);
  }

  /** Floating label for pickups (arbitrary text, e.g. 'RAPID FIRE LV 1'). */
  private emitFloatingLabel(text: string, x: number, y: number, color: number): void {
    const pool = this.floatingScoreTextPool;
    if (!pool || text.length === 0) return;
    const emit = this.scratchScoreEmit;
    emit.text = text;
    emit.x = x;
    emit.y = y;
    emit.color = color;
    emit.velocityY = -110;
    emit.lifetimeMs = 1100;
    emit.fadeAfterMs = 1100 * 0.66;
    // hs:disable-next-line bitwise-operator-polyfill
    emit.fadeColor = color & 0xffffff99;
    pool.emitText(emit);
  }

  private createFloatingScoreTextPool(textRenderer: Hs2dTextRenderer): void {
    if (this.floatingScoreTextPool) return;
    this.floatingScoreTextPool = textRenderer.createFloatingTextSystem({
      id: 'vertical-shooter-floating-score',
      capacity: FLOATING_SCORE_TEXT_POOL_SIZE,
      font: this.titleFont,
      cacheKeyPrefix: 'score',
      coordinateSpace: 'world',
      cullBounds: { width: this.screenWidth, height: this.screenHeight, paddingX: 120, paddingY: 80 },
    });
  }

  private getFloatingScoreCacheKey(text: string, color: number): string {
    return 'score:' + text + ':' + color;
  }






  protected override onStatsWindow(): void {
    this.updateHudStatusText();
    this.statusText = `fps: ${this.fps}  mode: hosanna2d-pools  speed: ${Math.floor(this.autoScroll.speed)}  zoom: ${Math.floor(this.mapZoom * 100) / 100}  score: ${this.logicSnapshot.score}  ship hp: ${this.logicSnapshot.shipHealth}  tiles: ${this.visibleTiles}  enemies: ${this.visibleEnemies}  projectiles: ${this.activeProjectiles}  particles: ${this.activeParticles}  collisions: ${this.collisionsThisSecond}  projChecks: ${this.projectileCollisionChecksThisSecond}  projEnemyHits: ${this.projectileEnemyHitsThisSecond}  projDamageSkips: ${this.projectileEnemyDamageSkipsThisSecond}  projTileHits: ${this.projectileTileHitsThisSecond}  projUpdMs: ${this.formatPerfMs(this.telemetry.getAccumulatedMs('projectileUpdate'))}  projHitMs: ${this.formatPerfMs(this.telemetry.getAccumulatedMs('projectileHit'))}  spriteMs: ${this.formatPerfMs(this.telemetry.getAccumulatedMs('sceneSprite'))}  particleMs: ${this.formatPerfMs(this.telemetry.getAccumulatedMs('particleUpdate'))}  renderMs: ${this.formatPerfMs(this.telemetry.getAccumulatedMs('render'))}`;
    if (ENABLE_SHOOTER_STATS_LOG) {
      console.info(`[vertical-shooter] ${this.statusText}`);
    }
    this.collisionsThisSecond = 0;
    this.projectileCollisionChecksThisSecond = 0;
    this.projectileEnemyHitsThisSecond = 0;
    this.projectileEnemyDamageSkipsThisSecond = 0;
    this.projectileTileHitsThisSecond = 0;
    this.particles?.resetCounters();
  }

  private getHudStatusText(): string {
    const playback = this.context.audioManager.getPlaybackSnapshot();
    return `FPS ${this.fps}  T ${this.visibleTiles}  E ${this.visibleEnemies}  P ${this.activeProjectiles}  SFX ${playback.activeSfx}/${playback.maxSfx}  S ${this.formatPerfMs(this.telemetry.getAccumulatedMs('sceneSprite'))}ms`;
  }

  private updateHudStatusText(): void {
    const nextText = this.getHudStatusText();
    if (nextText !== this.hudStatusText) {
      this.hudStatusText = nextText;
    }
  }






  protected override drawLoadingStatus(screen: GameScreen): void {
    // Centered, prominent loading screen so the brief Start->world-build window
    // never reads as a broken black screen.
    screen.Clear(0x101a33ff);
    const cx = Math.floor(this.screenWidth / 2);
    const cy = Math.floor(this.screenHeight / 2);
    this.hud.drawTextCentered(screen, 'VERTICAL SHOOTER', cx, cy - 48, 0xffffffff, this.titleFont);
    this.hud.drawTextCentered(screen, 'Loading...', cx, cy + 4, 0x55ff99ff, this.titleFont);
    this.hud.drawTextCentered(screen, this.statusText || 'preparing the canyon', cx, cy + 44, 0xcbd5e1ff, this.hudFont);
  }





}
