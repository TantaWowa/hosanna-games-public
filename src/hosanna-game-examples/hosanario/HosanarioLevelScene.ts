/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import type { ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';
import { GameBitmapCache } from '@hs-src/hosanna-game/assets/GameBitmapCache';
import { getHs2dInputAxisDirection, isHs2dInputButton, isHs2dSinglePlayerInput } from '@hs-src/hosanna-game/control';
import { createGameFont } from '@hs-src/hosanna-game/core/GameFont';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { Hs2dFloatingTextSystem } from '@hs-src/hosanna-game/core';
import type { GameBitmapSource, GameScreen } from '@hs-src/hosanna-game/core/types';
import {
  FollowCameraController,
  Hs2dAssetGate,
  Hs2dCamera,
  Hs2dLevelManager,
  Hs2dLevelScene,
  Hs2dTelemetry,
  Hs2dWorld,
  Hs2dWorldBuilder,
  createHs2dRegion,
  updateHs2dSpriteRenderVisibilityForCamera,
  type Hs2dLayerSprite,
  type Hs2dLevel,
  type Hs2dParticleLayer,
  type Hs2dSpriteFrame,
  type Hs2dSpriteGroup,
  type Hs2dSpritePool,
  type Hs2dChunkedTileLayer,
  type Hs2dTileLayer,
} from '@hs-src/hosanna-game/hosanna2d';
import { HOSANARIO_ASSETS, HOSANARIO_LEVELS } from './HosanarioAssets';
import { HosanarioPauseScene, HosanarioTitleScene, type HosanarioPauseHost } from './HosanarioScenes';
import {
  HOSANARIO_RUN_SPEED,
  HosanarioGame,
  type HosanarioGameSound,
  type HosanarioGameStatus,
  type HosanarioInputState,
  type HosanarioPlayerFrame,
  type HosanarioSnapshot,
} from './HosanarioGame';
import { HosanarioCameraTarget } from './HosanarioCameraTarget';
import { createHosanarioDustRegions } from './HosanarioDust';
import { createHosanarioLevelDefinition } from './HosanarioLevel';
import { createDefaultCompositorParticleRegions, type NativeRigParticleEmitter } from '@hs-src/hosanna-game/particles';
import { resolveGameAssetBundleUri } from '../assetBundles';
import type { GameExampleContext } from '../types';

const OFFSCREEN = -1000;
const GATE_Z = 44;
const PLATFORM_Z = 46;
const COIN_Z = 48;
const CHECKPOINT_Z = 50;
const ENEMY_Z = 55;
const PLAYER_Z = 70;
const PLAYER_FRAME_WIDTH = 64;
const PLAYER_FRAME_HEIGHT = 80;
const PLAYER_DRAW_OFFSET_X = -10;
const PLAYER_DRAW_OFFSET_Y = -16;
const ENEMY_FRAME_SIZE = 64;
const ENEMY_DRAW_OFFSET_X = -6;
const ENEMY_DRAW_OFFSET_Y = -12;
const COIN_FRAME_SIZE = 48;
const COIN_DRAW_OFFSET = 8;
// Entity pool FLOORS: getEntityCapacity grows each pool to the number of
// placed objects in the loaded level so no visible entity is ever capped
// (the debug zoom-out can put the whole level on screen at once).
const COIN_POOL_SIZE = 24;
const ENEMY_POOL_SIZE = 12;
const PLATFORM_POOL_SIZE = 12;
const CHECKPOINT_POOL_SIZE = 4;
const PARTICLE_POOL_SIZE = 96;
const DUST_POOL_SIZE = 32;
const LAND_DUST_BURST = 10;
const FLOATING_TEXT_POOL_SIZE = 16;
const ACTOR_CULL_PADDING = 384;
const ACTOR_VISIBILITY_REFRESH_PIXELS = 96;
// Resting zoom: heavily zoomed in so the character reads big and chunky (a
// close, arcade platformer framing) rather than a tiny sprite in a wide field.
const DEFAULT_RENDER_SCALE = 2.2;
// Extra magnification snapped in on spawn/respawn; the blend below eases it back
// out to the resting scale, giving a satisfying "punch-in" on (re)start.
const SPAWN_ZOOM_BOOST = 0.7;
// Declared zoom envelope: the builder's 'auto' tile mode sizes the worst-case
// dynamic pool from MIN_RENDER_SCALE — at 0.1 it selects cached chunk terrain.
const MIN_RENDER_SCALE = 0.1;
const ZOOM_PER_SECOND = 0.82;
const ZOOM_SMOOTH_PER_SECOND = 4.8;
// Camera pulls back as the player approaches full run speed so upcoming
// platforms/enemies are visible sooner; eases back in when slowing down. Sized
// so full-speed running relaxes the close resting framing to a comfortable
// mid-zoom (2.2 -> ~1.6) without ever fully zooming out.
const SPEED_ZOOM_OUT = 0.28;
const HOSANARIO_DEBUG_ZOOM_CEILING = 32;
const INVULNERABLE_BLINK_MS = 100;
const SCORE_TEXT_COLOR = 0xfde047ff;
const MUSIC_VOLUME = 0.3;
const ENABLE_STATUS_TEXT = true;

const SOUND_KEYS: Record<HosanarioGameSound, string> = {
  jump: 'hosanario.jump',
  land: 'hosanario.land',
  stomp: 'hosanario.stomp',
  death: 'hosanario.death',
  coin: 'hosanario.coin',
  win: 'hosanario.win',
  checkpoint: 'hosanario.checkpoint',
  gameOver: 'hosanario.game-over',
};

const SOUND_VOLUMES: Record<HosanarioGameSound, number> = {
  jump: 0.42,
  land: 0.26,
  stomp: 0.52,
  death: 0.58,
  coin: 0.4,
  win: 0.62,
  checkpoint: 0.55,
  gameOver: 0.6,
};

const PLAYER_POSE_ORDER: HosanarioPlayerFrame[] = ['idle', 'run1', 'run2', 'run3', 'run4', 'jump', 'fall', 'dead'];

/** Resolved sprite frame ids by pose, keyed on facing — avoids per-frame string concat in `syncPlayer`. */
const FRAME_IDS_RIGHT: Record<HosanarioPlayerFrame, string> = {
  idle: 'idle-r',
  run1: 'run1-r',
  run2: 'run2-r',
  run3: 'run3-r',
  run4: 'run4-r',
  jump: 'jump-r',
  fall: 'fall-r',
  dead: 'dead-r',
};
const FRAME_IDS_LEFT: Record<HosanarioPlayerFrame, string> = {
  idle: 'idle-l',
  run1: 'run1-l',
  run2: 'run2-l',
  run3: 'run3-l',
  run4: 'run4-l',
  jump: 'jump-l',
  fall: 'fall-l',
  dead: 'dead-l',
};

const NO_DUST_EMITTERS: NativeRigParticleEmitter[] = [];

function buildPlayerFrames(): Hs2dSpriteFrame[] {
  const frames: Hs2dSpriteFrame[] = [];
  for (let facing = 0; facing < 2; facing++) {
    for (let pose = 0; pose < PLAYER_POSE_ORDER.length; pose++) {
      frames.push({
        id: PLAYER_POSE_ORDER[pose] + (facing === 0 ? '-r' : '-l'),
        x: (facing * PLAYER_POSE_ORDER.length + pose) * PLAYER_FRAME_WIDTH,
        y: 0,
        width: PLAYER_FRAME_WIDTH,
        height: PLAYER_FRAME_HEIGHT,
      });
    }
  }
  return frames;
}

/**
 * Hosanario as a Tier-1 Hs2d platformer: the Tiled level is the world
 * definition (terrain, parallax sky/hills/drifting clouds, entity placements,
 * checkpoints, hazards, exit gate); `HosanarioGame` is the snapshot-driven sim;
 * this scene binds the two — entity sprite groups, follow camera with
 * compose-time zoom, particles, floating score text, and the HUD.
 */
export class HosanarioLevelScene extends Hs2dLevelScene implements HosanarioPauseHost {
  private readonly bitmapCache = new GameBitmapCache();
  private readonly titleFont = createGameFont(34, true);
  private readonly hudFont = createGameFont(20, true);
  private readonly levelManager: Hs2dLevelManager;
  private loadedLevel?: Hs2dLevel;
  private sim?: HosanarioGame;
  private assetGate?: Hs2dAssetGate;
  override readonly telemetry = new Hs2dTelemetry(__TELEMETRY__ ? CreateObject<ISGROTimespan>('roTimespan') : undefined);
  protected override bootstrapCamera!: Hs2dCamera;
  private readonly cameraTarget = new HosanarioCameraTarget();
  private readonly input: HosanarioInputState = { left: false, right: false, jumpHeld: false, jumpPressed: false };
  private renderScale = DEFAULT_RENDER_SCALE;
  private targetRenderScale = DEFAULT_RENDER_SCALE;
  private zoomDirection = 0;
  private terrainLayer?: Hs2dTileLayer | Hs2dChunkedTileLayer;
  private playerSpritePool?: Hs2dSpritePool<unknown>;
  private playerFrameId = 'idle-r';
  private coinGroup?: Hs2dSpriteGroup;
  private coinSprites: Hs2dLayerSprite[] = [];
  private enemySprites: Hs2dLayerSprite[] = [];
  private platformSprites: Hs2dLayerSprite[] = [];
  private checkpointSprites: Hs2dLayerSprite[] = [];
  private readonly spritesByName: Record<string, Hs2dLayerSprite> = {};
  private readonly cullableSprites: Hs2dLayerSprite[] = [];
  private lastCullCameraX = 999999999;
  private lastCullCameraY = 999999999;
  private lastCullCameraScale = -1;
  private dustParticles?: Hs2dParticleLayer;
  /** Reused per landing (Roku covenant: no per-event allocation). */
  private readonly dustEmitter: NativeRigParticleEmitter = {
    kind: 'dust',
    x: 0,
    y: 0,
    rateMs: 1,
    burstSize: 0,
    accumulatorMs: 0,
  };
  private floatingText?: Hs2dFloatingTextSystem;
  private lifeIcon?: GameBitmapSource;
  private scoreText = 'SCORE 000000';
  private lastScore = -1;
  private coinsText = '';
  private lastCoinsCollected = -1;
  private overlayText = '';
  private overlaySubText = '';
  private lastOverlayStatus: HosanarioGameStatus | '' = '';
  private lastOverlayPaused = false;
  private lastOverlayLives = -1;
  private visibleTiles = 0;

  /** 0-based index into HOSANARIO_LEVELS; the chooser passes this in. */
  private readonly levelIndex: number;

  constructor(private readonly context: GameExampleContext, levelIndex = 0) {
    super({
      viewportWidth: context.screenWidth || 1280,
      viewportHeight: context.screenHeight || 720,
      audioManager: context.audioManager,
      bundleId: HOSANARIO_ASSETS.bundleId,
      resolveAssetUri: (bundleId, assetKey, fallbackUri) => resolveGameAssetBundleUri(context, bundleId, assetKey, fallbackUri),
    });
    this.levelIndex = Math.max(0, Math.min(levelIndex, HOSANARIO_LEVELS.length - 1));
    this.loadingLogTag = 'hosanario';
    // Register every level so the chosen one (and any future Choose Level jump)
    // resolves through the same manager/cache.
    const levels: Record<number, { assetKey: string; fallbackUri: string }> = {};
    for (let i = 0; i < HOSANARIO_LEVELS.length; i++) {
      const entry = HOSANARIO_LEVELS[i];
      levels[entry.levelNumber] = { assetKey: entry.assetKey, fallbackUri: entry.fallbackUri };
    }
    this.levelManager = new Hs2dLevelManager({
      bundleId: HOSANARIO_ASSETS.bundleId,
      levels,
      resolveAssetUri: (_bundleId, assetKey, fallbackUri) => this.resolveBundleUri(assetKey, fallbackUri),
    });
    this.tryInitializeAssets();
    this.context.audioManager.playMusic(HOSANARIO_ASSETS.musicSoundKey, MUSIC_VOLUME);
  }

  override dispose(): void {
    if (this.context.audioManager.getCurrentMusic() === HOSANARIO_ASSETS.musicSoundKey) {
      this.context.audioManager.stopMusic();
    }
    // Free compositor surfaces + decoded bitmaps (Roku pink-screen guard).
    this.world?.dispose();
    this.world = undefined;
    this.bitmapCache.dispose();
  }

  override shouldPlayDefaultMusic(): boolean {
    return false;
  }

  // --- build -----------------------------------------------------------------

  private getBundleState(): string {
    const bundles = this.context.assetBundles;
    for (let i = 0; i < bundles.length; i++) {
      const bundle = bundles[i];
      if (bundle.bundleId === HOSANARIO_ASSETS.bundleId) {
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
        this.setLoadingStatus('asset bundle ' + HOSANARIO_ASSETS.bundleId + ' ' + bundleState + ' — check the asset server');
      } else {
        this.setLoadingStatus('waiting for asset bundle ' + HOSANARIO_ASSETS.bundleId + ' (' + bundleState + ')...');
      }
      return false;
    }
    const level = this.levelManager.loadLevel(HOSANARIO_LEVELS[this.levelIndex].levelNumber);
    this.loadedLevel = level;
    this.sim = new HosanarioGame(createHosanarioLevelDefinition(level));
    const snapshot = this.sim.snapshot;
    this.bootstrapCamera = new Hs2dCamera({
      x: this.getCameraStartX(snapshot),
      y: this.getCameraStartY(snapshot),
      viewportWidth: this.screenWidth,
      viewportHeight: this.screenHeight,
      scale: this.renderScale,
    });
    this.cameraTarget.snapTo(
      snapshot.player.x + snapshot.player.width / 2,
      snapshot.player.y + snapshot.player.height / 2
    );
    this.cameraController = new FollowCameraController({
      target: this.cameraTarget,
      deadzone: {
        left: Math.floor(this.screenWidth * 0.38),
        right: Math.floor(this.screenWidth * 0.55),
        top: Math.floor(this.screenHeight * 0.40),
        bottom: Math.floor(this.screenHeight * 0.68),
      },
      bounds: { width: snapshot.levelWidth, height: snapshot.levelHeight },
    });
    const assetGate = new Hs2dAssetGate({ bitmapCache: this.bitmapCache });
    assetGate.add('tile-atlas', this.resolveBundleUri(HOSANARIO_ASSETS.tileAtlasBundleKey, HOSANARIO_ASSETS.tileAtlas));
    assetGate.add('player-atlas', this.resolveBundleUri(HOSANARIO_ASSETS.playerAtlasBundleKey, HOSANARIO_ASSETS.playerAtlas));
    assetGate.add('enemy-atlas', this.resolveBundleUri(HOSANARIO_ASSETS.enemyAtlasBundleKey, HOSANARIO_ASSETS.enemyAtlas));
    assetGate.add('coin', this.resolveBundleUri(HOSANARIO_ASSETS.coinBundleKey, HOSANARIO_ASSETS.coin));
    assetGate.add('platform', this.resolveBundleUri(HOSANARIO_ASSETS.platformBundleKey, HOSANARIO_ASSETS.platform));
    assetGate.add('checkpoint', this.resolveBundleUri(HOSANARIO_ASSETS.checkpointBundleKey, HOSANARIO_ASSETS.checkpoint));
    assetGate.add('goal', this.resolveBundleUri(HOSANARIO_ASSETS.goalBundleKey, HOSANARIO_ASSETS.goal));
    assetGate.add('sky', this.resolveBundleUri(HOSANARIO_ASSETS.skyBundleKey, HOSANARIO_ASSETS.sky));
    assetGate.add('clouds-strip', this.resolveBundleUri(HOSANARIO_ASSETS.cloudsStripBundleKey, HOSANARIO_ASSETS.cloudsStrip));
    assetGate.add('water-strip', this.resolveBundleUri(HOSANARIO_ASSETS.waterStripBundleKey, HOSANARIO_ASSETS.waterStrip));
    this.assetGate = assetGate;
    return true;
  }

  /** Pool capacity = every placed object of the type (floor = tuning minimum). */
  private getEntityCapacity(objectType: string, minimum: number): number {
    const level = this.loadedLevel;
    if (!level) return minimum;
    let count = 0;
    for (const ref of level.layerOrder) {
      if (ref.kind === 'object') {
        count += level.getObjectsByType(ref.id, objectType).length;
      }
    }
    return Math.max(minimum, count);
  }

  // Camera position is world-space; the visible world window is screenSize/scale,
  // so the start offset must divide by the live zoom or the player lands off
  // screen at high zoom (the follow deadzone would then jerk it back in).
  private getCameraStartX(snapshot: HosanarioSnapshot): number {
    return Math.max(0, Math.floor(snapshot.player.x - (this.screenWidth / this.renderScale) * 0.42));
  }

  private getCameraStartY(snapshot: HosanarioSnapshot): number {
    return Math.max(0, Math.floor(snapshot.player.y - (this.screenHeight / this.renderScale) * 0.58));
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
    const sim = this.sim as HosanarioGame;
    const built = Hs2dWorldBuilder.fromLevel({
      level: this.loadedLevel as Hs2dLevel,
      assets: assetGate,
      viewportWidth: this.screenWidth,
      viewportHeight: this.screenHeight,
      cameraX: this.bootstrapCamera.x,
      cameraY: this.bootstrapCamera.y,
      parallaxOriginX: 0,
      parallaxOriginY: 0,
      scale: this.renderScale,
      clearColor: 0x7dd3fcff,
      spriteLayerId: 'hosanario-foreground',
      cullPadding: 128,
      // Same whole-foreground-layer zoom path as the shooter; minScale 0.1
      // makes 'auto' pick cached chunk terrain (worst-case dynamic pool is
      // ~200k tiles at that zoom), with chunk size tuned for high-zoom fill.
      zoomScaleRatio: 1,
      projectionScaleRatio: 0,
      isScaleFromTopLeft: true,
      minScale: MIN_RENDER_SCALE,
      maxScale: HOSANARIO_DEBUG_ZOOM_CEILING,
      tileLayerChunkSizes: { terrain: { width: 256, height: 256 } },
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
      entities: {
        'coin': {
          capacity: this.getEntityCapacity('coin', COIN_POOL_SIZE),
          asset: 'coin',
          frames: [{ id: 'coin', x: 0, y: 0, width: COIN_FRAME_SIZE, height: COIN_FRAME_SIZE }],
          initialFrameId: 'coin',
          zIndex: COIN_Z,
          spawn: (object, sprite) => {
            sprite.setWorldPosition(object.x + COIN_DRAW_OFFSET, object.y + COIN_DRAW_OFFSET);
            this.registerSprite(object.name, sprite, true);
          },
        },
        'enemy': {
          capacity: this.getEntityCapacity('enemy', ENEMY_POOL_SIZE),
          asset: 'enemy-atlas',
          frames: [
            { id: 'walker', x: 0, y: 0, width: ENEMY_FRAME_SIZE, height: ENEMY_FRAME_SIZE },
            { id: 'flyer', x: ENEMY_FRAME_SIZE, y: 0, width: ENEMY_FRAME_SIZE, height: ENEMY_FRAME_SIZE },
          ],
          initialFrameId: 'walker',
          zIndex: ENEMY_Z,
          spawn: (object, sprite, _index, level) => {
            sprite.setFrame(level.getStringProperty(object, 'variant', 'walker') === 'flyer' ? 'flyer' : 'walker');
            this.registerSprite(object.name, sprite, false);
          },
        },
        'platform': {
          capacity: this.getEntityCapacity('platform', PLATFORM_POOL_SIZE),
          asset: 'platform',
          frames: [{ id: 'platform', x: 0, y: 0, width: 128, height: 24 }],
          initialFrameId: 'platform',
          zIndex: PLATFORM_Z,
          spawn: (object, sprite) => this.registerSprite(object.name, sprite, false),
        },
        'checkpoint': {
          capacity: this.getEntityCapacity('checkpoint', CHECKPOINT_POOL_SIZE),
          asset: 'checkpoint',
          frames: [
            { id: 'down', x: 0, y: 0, width: 64, height: 96 },
            { id: 'up', x: 64, y: 0, width: 64, height: 96 },
          ],
          initialFrameId: 'down',
          zIndex: CHECKPOINT_Z,
          spawn: (object, sprite) => this.registerSprite(object.name, sprite, true),
        },
        'exit-gate': {
          capacity: 1,
          asset: 'goal',
          frames: [{ id: 'gate', x: 0, y: 0, width: 64, height: 128 }],
          initialFrameId: 'gate',
          zIndex: GATE_Z,
          spawn: (object, sprite) => this.registerSprite(object.name, sprite, true),
        },
      },
      hud: this,
    });
    const world = built.world;
    world.setCameraController(this.cameraController);
    this.terrainLayer = built.tileLayers['terrain'] as Hs2dTileLayer | Hs2dChunkedTileLayer;
    this.coinGroup = built.entityGroups['coin'];
    this.alignEntitySprites(sim.snapshot);
    const spriteLayer = built.spriteLayer;
    if (spriteLayer) {
      this.playerSpritePool = spriteLayer.addSpritePool({
        id: 'hosanario:player',
        capacity: 1,
        definition: {
          source: assetGate.requireBitmap('player-atlas'),
          frames: buildPlayerFrames(),
        },
        initialFrameId: 'idle-r',
        zIndex: PLAYER_Z,
        offscreenX: OFFSCREEN,
        offscreenY: OFFSCREEN,
      });
      this.particles = world.addParticleLayer({
        id: 'hosanario:particles',
        layer: 'hosanario-foreground',
        regions: createDefaultCompositorParticleRegions(),
        poolSize: PARTICLE_POOL_SIZE,
        projectionScaleRatio: 0,
      });
      this.dustParticles = world.addParticleLayer({
        id: 'hosanario:dust',
        layer: 'hosanario-foreground',
        regions: createHosanarioDustRegions(),
        poolSize: DUST_POOL_SIZE,
        projectionScaleRatio: 0,
      });
    }
    this.floatingText = world.textRenderer.createFloatingTextSystem({
      id: 'hosanario:score-text',
      capacity: FLOATING_TEXT_POOL_SIZE,
      font: this.titleFont,
      cacheKeyPrefix: 'hosanario-score',
      coordinateSpace: 'world',
      cullBounds: { width: this.screenWidth, height: this.screenHeight, paddingX: 160, paddingY: 120 },
    });
    this.createLifeIcon(assetGate);
    this.world = world;
    this.snapCameraToPlayer();
    this.updateSceneSprites();
    return world;
  }

  private registerSprite(name: string, sprite: Hs2dLayerSprite, cullable: boolean): void {
    this.spritesByName[name] = sprite;
    if (cullable) {
      this.cullableSprites.push(sprite);
    }
  }

  /** Index-aligns sim entities with their placed sprites (matched by name). */
  private alignEntitySprites(snapshot: HosanarioSnapshot): void {
    this.coinSprites = [];
    for (const coin of snapshot.coins) {
      this.coinSprites.push(this.spritesByName[coin.id]);
    }
    this.enemySprites = [];
    for (const enemy of snapshot.enemies) {
      this.enemySprites.push(this.spritesByName[enemy.id]);
    }
    this.platformSprites = [];
    for (const platform of snapshot.movingPlatforms) {
      this.platformSprites.push(this.spritesByName[platform.id]);
    }
    this.checkpointSprites = [];
    for (const checkpoint of snapshot.checkpoints) {
      this.checkpointSprites.push(this.spritesByName[checkpoint.id]);
    }
  }

  private createLifeIcon(assetGate: Hs2dAssetGate): void {
    if (this.lifeIcon) return;
    const atlas = assetGate.requireBitmap('player-atlas');
    const bitmap = CreateObject<GameBitmapSource & {
      Clear(color?: number): void;
      DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: unknown): boolean;
    }>('roBitmap', { width: 26, height: 33, AlphaEnable: true } as unknown as string);
    bitmap.Clear(0x00000000);
    const idleRegion = createHs2dRegion(atlas, 0, 0, PLAYER_FRAME_WIDTH, PLAYER_FRAME_HEIGHT);
    bitmap.DrawScaledObject(0, 0, 26 / PLAYER_FRAME_WIDTH, 33 / PLAYER_FRAME_HEIGHT, idleRegion);
    this.lifeIcon = bitmap;
  }

  // --- input -----------------------------------------------------------------

  protected override handleInputs(inputs: GameInput[]): boolean {
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (!isHs2dSinglePlayerInput(input)) {
        continue;
      }
      if (isHs2dInputButton(input, 'back') && !input.release) {
        this.context.navigateToMenu();
        return true;
      }
      if (!this.isReady) {
        continue;
      }
      const axis = getHs2dInputAxisDirection(input);
      if (input.axis && input.axis.name === 'leftStick') {
        this.input.left = axis.x < 0;
        this.input.right = axis.x > 0;
        continue;
      }
      if (isHs2dInputButton(input, 'left')) {
        this.input.left = axis.x < 0;
        if (axis.x < 0) this.input.right = false;
      } else if (isHs2dInputButton(input, 'right')) {
        this.input.right = axis.x > 0;
        if (axis.x > 0) this.input.left = false;
      } else if (isHs2dInputButton(input, 'up') || isHs2dInputButton(input, 'ok')) {
        this.input.jumpHeld = !input.release;
        if (!input.release && !input.held) {
          this.input.jumpPressed = true;
        }
      } else if (isHs2dInputButton(input, 'play') && !input.release) {
        this.handlePlayButton();
      } else if (isHs2dInputButton(input, 'options') && !input.release) {
        this.toggleMusic(HOSANARIO_ASSETS.musicSoundKey, MUSIC_VOLUME);
      } else if (isHs2dInputButton(input, 'fastForward')) {
        // FF zooms OUT (see more), RW zooms back in.
        this.zoomDirection = input.release ? 0 : -1;
      } else if (isHs2dInputButton(input, 'rewind')) {
        this.zoomDirection = input.release ? 0 : 1;
      }
    }
    return false;
  }

  private handlePlayButton(): void {
    const sim = this.sim;
    if (!sim) return;
    const status = sim.snapshot.status;
    if (status === 'gameOver' || status === 'won') {
      // The end-of-run overlay keeps its "press Play to go again" shortcut.
      this.restartLevel();
    } else {
      this.pushPauseScene();
    }
  }

  // Stepwise construction: an inline options-object-with-closures blows the
  // BrightScript expression complexity limit (compile error &hae).
  private pushPauseScene(): void {
    const pauseOptions = {
      screenWidth: this.context.screenWidth || 1280,
      screenHeight: this.context.screenHeight || 720,
      host: this as HosanarioPauseHost,
    };
    this.game?.pushScene(new HosanarioPauseScene(pauseOptions));
  }

  // --- pause host -------------------------------------------------------------

  pauseRestart(): void {
    this.restartLevel();
  }

  pauseChooseLevel(): void {
    this.game?.replaceScene(new HosanarioTitleScene(this.context));
  }

  pauseQuit(): void {
    this.context.navigateToMenu();
  }

  override restartLevel(): void {
    const sim = this.sim;
    if (!sim) return;
    sim.reset();
    this.input.left = false;
    this.input.right = false;
    this.input.jumpHeld = false;
    this.input.jumpPressed = false;
    this.particles?.clear();
    this.dustParticles?.clear();
    this.floatingText?.clearAllText();
    this.snapCameraToPlayer();
  }

  /** Recenter on the player at max zoom-in — every caller is a (re)spawn beat. */
  private snapCameraToPlayer(): void {
    const sim = this.sim;
    if (!sim) return;
    this.punchZoomIn();
    const snapshot = sim.snapshot;
    // Reset the controller target before its zero-delta tick. Otherwise a
    // restart/respawn can re-apply the previous location for one visible frame.
    this.cameraTarget.snapTo(
      snapshot.player.x + snapshot.player.width / 2,
      snapshot.player.y + snapshot.player.height / 2
    );
    const camera = this.activeCamera;
    if (camera) {
      camera.x = this.getCameraStartX(snapshot);
      camera.y = this.getCameraStartY(snapshot);
      camera.setScale(this.renderScale);
      camera.clampToWorld({ width: snapshot.levelWidth, height: snapshot.levelHeight });
    }
    this.tickSceneCamera(0, this.renderScale);
    this.refreshActorVisibility(true);
  }

  // --- frame loop -------------------------------------------------------------

  protected override onUpdate(deltaMs: number, _inputs: GameInput[]): void {
    const sim = this.sim;
    if (!sim) return;
    this.updateZoom(deltaMs);
    const wasPlaying = sim.snapshot.status === 'playing';
    this.markPhaseTimer();
    sim.tick(deltaMs, this.input);
    if (__TELEMETRY__) this.telemetry.accumulatePhase('simTick');
    this.input.jumpPressed = false;
    const snapshot = sim.snapshot;
    this.playSoundEvents(snapshot);
    this.spawnEffectEvents(snapshot);
    if (!wasPlaying && snapshot.status === 'playing') {
      // Respawned this frame — the camera may be far from the checkpoint.
      this.snapCameraToPlayer();
    }
    this.cameraTarget.followTo(
      snapshot.player.x + snapshot.player.width / 2,
      snapshot.player.y + snapshot.player.height / 2,
      deltaMs
    );
    this.tickSceneCamera(deltaMs, this.renderScale);
    this.world?.advanceParallaxDrift(deltaMs);
    this.floatingText?.update(deltaMs);
  }

  /**
   * Snap the live zoom to maximum magnification (resting target + boost); the
   * per-frame blend in updateZoom then eases it back to the resting scale. Used
   * on level start and after every respawn for a "punch-in" that settles as the
   * player gets moving.
   */
  private punchZoomIn(): void {
    this.renderScale = Math.min(HOSANARIO_DEBUG_ZOOM_CEILING, this.targetRenderScale + SPAWN_ZOOM_BOOST);
  }

  private updateZoom(deltaMs: number): void {
    const dt = Math.min(Math.max(deltaMs, 0), 80) / 1000;
    if (this.zoomDirection !== 0) {
      this.targetRenderScale = Math.min(HOSANARIO_DEBUG_ZOOM_CEILING, Math.max(MIN_RENDER_SCALE, this.targetRenderScale + this.zoomDirection * ZOOM_PER_SECOND * dt));
    }
    // Speed zoom: scale the (debug-adjustable) base target down by up to
    // SPEED_ZOOM_OUT at full run speed; the existing blend eases it.
    const player = this.sim?.snapshot.player;
    const speedRatio = player ? Math.min(1, Math.abs(player.vx) / HOSANARIO_RUN_SPEED) : 0;
    const target = this.targetRenderScale * (1 - SPEED_ZOOM_OUT * speedRatio);
    const blend = Math.min(1, ZOOM_SMOOTH_PER_SECOND * dt);
    this.renderScale = this.renderScale + (target - this.renderScale) * blend;
  }

  protected override updateSceneSprites(): void {
    const sim = this.sim;
    const world = this.world;
    if (!sim || !world) return;
    const snapshot = sim.snapshot;
    this.refreshActorVisibility(false);
    this.syncCoins(snapshot);
    this.syncEnemies(snapshot);
    this.syncPlatforms(snapshot);
    this.syncCheckpoints(snapshot);
    this.syncPlayer(snapshot);
    this.visibleTiles = this.terrainLayer?.getStats().visibleTiles ?? 0;
  }

  /** Amortized native culling for placed (static) sprites — coins, flags, gate. */
  private refreshActorVisibility(force: boolean): void {
    const camera = this.activeCamera;
    if (!camera || this.cullableSprites.length === 0) return;
    // Zoom widens the visible world window, so a scale change must refresh
    // even when the camera origin has not translated the threshold distance.
    if (
      !force
      && camera.scale === this.lastCullCameraScale
      && Math.abs(camera.x - this.lastCullCameraX) < ACTOR_VISIBILITY_REFRESH_PIXELS
      && Math.abs(camera.y - this.lastCullCameraY) < ACTOR_VISIBILITY_REFRESH_PIXELS
    ) {
      return;
    }
    updateHs2dSpriteRenderVisibilityForCamera(this.cullableSprites, camera, {
      boundsWidth: 128,
      boundsHeight: 128,
      padding: ACTOR_CULL_PADDING,
    });
    this.lastCullCameraX = camera.x;
    this.lastCullCameraY = camera.y;
    this.lastCullCameraScale = camera.scale;
  }

  private syncCoins(snapshot: HosanarioSnapshot): void {
    for (let i = 0; i < snapshot.coins.length; i++) {
      const sprite = this.coinSprites[i];
      if (sprite && sprite.isVisible === snapshot.coins[i].collected) {
        sprite.setVisible(!snapshot.coins[i].collected);
      }
    }
  }

  private syncEnemies(snapshot: HosanarioSnapshot): void {
    for (let i = 0; i < snapshot.enemies.length; i++) {
      const enemy = snapshot.enemies[i];
      const sprite = this.enemySprites[i];
      if (!sprite) continue;
      if (enemy.defeated) {
        if (sprite.isVisible) sprite.setVisible(false);
        continue;
      }
      if (!sprite.isVisible) sprite.setVisible(true);
      sprite.setWorldPosition(enemy.x + ENEMY_DRAW_OFFSET_X, enemy.y + ENEMY_DRAW_OFFSET_Y);
    }
  }

  private syncPlatforms(snapshot: HosanarioSnapshot): void {
    for (let i = 0; i < snapshot.movingPlatforms.length; i++) {
      const platform = snapshot.movingPlatforms[i];
      const sprite = this.platformSprites[i];
      if (!sprite) continue;
      if (!sprite.isVisible) sprite.setVisible(true);
      sprite.setWorldPosition(platform.x, platform.y);
    }
  }

  private syncCheckpoints(snapshot: HosanarioSnapshot): void {
    for (let i = 0; i < snapshot.checkpoints.length; i++) {
      const sprite = this.checkpointSprites[i];
      if (!sprite) continue;
      const frameId = snapshot.checkpoints[i].active ? 'up' : 'down';
      if (sprite.frameId !== frameId) {
        sprite.setFrame(frameId);
      }
    }
  }

  private syncPlayer(snapshot: HosanarioSnapshot): void {
    const pool = this.playerSpritePool;
    if (!pool) return;
    const player = snapshot.player;
    const sprite = pool.getSprite(0);
    const frameId = player.facing === 1 ? FRAME_IDS_RIGHT[player.frame] : FRAME_IDS_LEFT[player.frame];
    if (frameId !== this.playerFrameId) {
      sprite.setFrame(frameId);
      this.playerFrameId = frameId;
    }
    const blinkHidden = player.invulnerableMs > 0 && Math.floor(player.invulnerableMs / INVULNERABLE_BLINK_MS) % 2 === 1;
    sprite.setWorldPosition(player.x + PLAYER_DRAW_OFFSET_X, player.y + PLAYER_DRAW_OFFSET_Y);
    sprite.setVisible(!blinkHidden);
  }

  // --- feedback ----------------------------------------------------------------

  private playSoundEvents(snapshot: HosanarioSnapshot): void {
    for (let i = 0; i < snapshot.soundEventCount; i++) {
      const sound = snapshot.soundEvents[i];
      this.context.audioManager.playSfx(SOUND_KEYS[sound], SOUND_VOLUMES[sound], i % 2);
    }
  }

  private spawnEffectEvents(snapshot: HosanarioSnapshot): void {
    for (let i = 0; i < snapshot.effectEventCount; i++) {
      const event = snapshot.effectEvents[i];
      if (event.kind === 'land') {
        this.emitLandDust(event.x, event.y - 2);
      } else if (event.kind === 'stomp') {
        this.emitBurst('firework', event.x, event.y, 18);
        this.emitBurst('fire', event.x, event.y, 10);
        this.emitScoreText('+250', event.x, event.y);
      } else if (event.kind === 'coin') {
        this.emitBurst('sparkle', event.x, event.y, 8);
        this.emitScoreText('+100', event.x, event.y - 12);
      } else if (event.kind === 'checkpoint') {
        this.emitBurst('sparkle', event.x, event.y, 14);
        this.emitBurst('firework', event.x, event.y - 16, 8);
      }
    }
  }

  private emitBurst(kind: 'explosion' | 'sparkle' | 'firework' | 'fire', x: number, y: number, burstSize: number): void {
    const camera = this.activeCamera;
    if (!this.particles || !camera) return;
    this.particles.emitForEmitter({ kind, x, y, rateMs: 1, burstSize, accumulatorMs: 1 }, camera);
  }

  /** Landing puffs on the dedicated dust layer (see HosanarioDust). */
  private emitLandDust(x: number, y: number): void {
    const camera = this.activeCamera;
    if (!this.dustParticles || !camera) return;
    const emitter = this.dustEmitter;
    emitter.x = x;
    emitter.y = y;
    emitter.burstSize = LAND_DUST_BURST;
    this.dustParticles.emitForEmitter(emitter, camera);
  }

  /** The base class ticks `particles`; the dust layer needs its own advance. */
  protected override updateParticles(deltaMs: number): void {
    super.updateParticles(deltaMs);
    const camera = this.activeCamera;
    if (this.dustParticles && camera) {
      this.dustParticles.update(deltaMs, NO_DUST_EMITTERS, camera);
    }
  }

  private emitScoreText(text: string, x: number, y: number): void {
    this.floatingText?.emitText({
      text,
      x,
      y,
      color: SCORE_TEXT_COLOR,
      velocityY: -120,
      lifetimeMs: 900,
      fadeAfterMs: 600,
      fadeColor: 0xfde04766,
    });
  }

  // --- HUD -----------------------------------------------------------------------

  override drawHud(screen: GameScreen): void {
    const sim = this.sim;
    if (!sim) return;
    const snapshot = sim.snapshot;
    this.updateHudText(snapshot);
    this.drawCachedText(screen, 'score', this.scoreText, 34, 30, 0xffffffff, this.titleFont);
    this.drawCachedText(screen, 'coins', this.coinsText, 34, 76, 0xfde047ff, this.hudFont);
    this.drawLives(screen, snapshot);
    if (ENABLE_STATUS_TEXT && this.statusText.length > 0) {
      this.drawCachedText(screen, 'status', this.statusText, 34, this.screenHeight - 34, 0x0f172aff, this.hudFont);
    }
    this.drawOverlay(screen, snapshot);
    this.floatingText?.draw(screen, this.activeCamera);
  }

  private drawLives(screen: GameScreen, snapshot: HosanarioSnapshot): void {
    const icon = this.lifeIcon;
    if (!icon) {
      this.drawCachedText(screen, 'lives', 'LIVES ' + snapshot.lives, this.screenWidth - 170, 30, 0xffffffff, this.titleFont);
      return;
    }
    for (let i = 0; i < snapshot.lives; i++) {
      screen.DrawObject(this.screenWidth - 44 - i * 36, 28, icon);
    }
  }

  private updateHudText(snapshot: HosanarioSnapshot): void {
    if (snapshot.score !== this.lastScore) {
      this.lastScore = snapshot.score;
      this.scoreText = 'SCORE ' + this.padScore(snapshot.score);
    }
    if (snapshot.coinsCollected !== this.lastCoinsCollected) {
      this.lastCoinsCollected = snapshot.coinsCollected;
      this.coinsText = 'COINS ' + snapshot.coinsCollected + '/' + snapshot.coins.length;
    }
  }

  private padScore(score: number): string {
    let text = '' + score;
    while (text.length < 6) {
      text = '0' + text;
    }
    return text;
  }

  private drawOverlay(screen: GameScreen, snapshot: HosanarioSnapshot): void {
    if (
      snapshot.status !== this.lastOverlayStatus
      || snapshot.isPaused !== this.lastOverlayPaused
      || snapshot.lives !== this.lastOverlayLives
    ) {
      this.lastOverlayStatus = snapshot.status;
      this.lastOverlayPaused = snapshot.isPaused;
      this.lastOverlayLives = snapshot.lives;
      if (snapshot.status === 'won') {
        this.overlayText = 'LEVEL CLEAR!';
        this.overlaySubText = 'Score ' + snapshot.score + ' — press Play to go again';
      } else if (snapshot.status === 'gameOver') {
        this.overlayText = 'GAME OVER';
        this.overlaySubText = 'Press Play to try again';
      } else if (snapshot.status === 'dying') {
        this.overlayText = snapshot.lives > 0 ? 'OUCH!' : '';
        this.overlaySubText = snapshot.lives > 0 ? (snapshot.lives + (snapshot.lives === 1 ? ' life left' : ' lives left')) : '';
      } else if (snapshot.isPaused) {
        this.overlayText = 'PAUSED';
        this.overlaySubText = 'Press Play to resume';
      } else {
        this.overlayText = '';
        this.overlaySubText = '';
      }
    }
    if (this.overlayText.length === 0) {
      return;
    }
    const cx = Math.floor(this.screenWidth / 2);
    const cy = Math.floor(this.screenHeight / 2);
    screen.DrawRect(cx - 240, cy - 70, 480, 130, 0x111827cc);
    this.hud.drawTextCentered(screen, this.overlayText, cx, cy - 40, 0xffffffff, this.titleFont);
    if (this.overlaySubText.length > 0) {
      this.hud.drawTextCentered(screen, this.overlaySubText, cx, cy + 12, 0xfde047ff, this.hudFont);
    }
  }

  // --- stats / debug ----------------------------------------------------------

  protected override onStatsWindow(): void {
    if (!ENABLE_STATUS_TEXT) return;
    const particles = this.particles?.getStats().activeParticles ?? 0;
    const cameraScale = this.activeCamera?.scale ?? this.renderScale;
    let perfText = '';
    if (__TELEMETRY__) {
      perfText = '  sim ' + this.formatPerfMs(this.telemetry.getAccumulatedMs('simTick'))
        + 'ms  sprites ' + this.formatPerfMs(this.telemetry.getAccumulatedMs('sceneSprite'))
        + 'ms  render ' + this.formatPerfMs(this.telemetry.getAccumulatedMs('render'))
        + 'ms';
    }
    this.statusText = 'fps ' + this.fps
      + '  zoom ' + this.formatZoomScale(this.renderScale)
      + '  cam ' + this.formatZoomScale(cameraScale)
      + '  target ' + this.formatZoomScale(this.targetRenderScale)
      + '  tiles ' + this.visibleTiles
      + '  chunks ' + (this.terrainLayer?.getStats().movedTiles ?? 0)
      + '  coins ' + (this.coinGroup?.getActiveSprites() ?? 0)
      + '  particles ' + particles
      + perfText;
  }

  private formatZoomScale(scale: number): number {
    return Math.floor(scale * 100) / 100;
  }

  protected override onRender(screen: GameScreen, world: Hs2dWorld): void {
    this.markPhaseTimer();
    world.render(screen);
    if (__TELEMETRY__) this.telemetry.accumulatePhase('render');
    this.frameCount++;
  }

  override getHs2dDebugSnapshot(): unknown {
    const worldSnapshot = this.world?.getSnapshot();
    const sim = this.sim;
    return {
      source: 'HosanarioLevelScene',
      sim: sim ? {
        status: sim.snapshot.status,
        score: sim.snapshot.score,
        lives: sim.snapshot.lives,
        coins: sim.snapshot.coinsCollected,
        playerX: sim.snapshot.player.x,
        playerY: sim.snapshot.player.y,
      } : undefined,
      scene: {
        camera: {
          x: this.cameraX,
          y: this.cameraY,
          viewportWidth: this.screenWidth,
          viewportHeight: this.screenHeight,
          scale: this.renderScale,
        },
        layerCount: worldSnapshot?.layerCount ?? 0,
        tileLayers: worldSnapshot?.tileLayers ?? [],
        spritePools: worldSnapshot?.spritePools ?? [],
        particleLayers: worldSnapshot?.particleLayers ?? [],
      },
      controllerPairing: this.context.controlManager?.getPairingState(),
    };
  }

  protected override drawLoadingStatus(screen: GameScreen): void {
    screen.Clear(0x7dd3fcff);
    const cx = Math.floor(this.screenWidth / 2);
    const cy = Math.floor(this.screenHeight / 2);
    this.hud.drawTextCentered(screen, 'HOSANARIO', cx, cy - 48, 0x0f172aff, this.titleFont);
    this.hud.drawTextCentered(screen, 'Loading...', cx, cy + 4, 0x1e3a8aff, this.titleFont);
    this.hud.drawTextCentered(screen, this.statusText || 'warming up the meadows', cx, cy + 44, 0x334155ff, this.hudFont);
  }
}
