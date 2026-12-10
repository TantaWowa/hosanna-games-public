/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { GameBitmapCache } from '@hs-src/hosanna-game/assets/GameBitmapCache';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameBitmapSource, GameRegionSource, GameScreen } from '@hs-src/hosanna-game/core/types';
import {
  Hs2dAssetGate,
  Hs2dLevelScene,
  Hs2dParticleLayer,
  Hs2dSpritePool,
  Hs2dWorld,
  type Hs2dCameraLike,
  type Hs2dSpriteLayer,
} from '@hs-src/hosanna-game/hosanna2d';
import { type NativeRigParticleEmitter } from '@hs-src/hosanna-game/particles';
import { createHosanaptorParticleRegions } from './HosanaptorFxAtlas';

// No continuous (rocket/engine) emitters in this scene — explosion/spark bursts are
// emitted on-demand in syncParticles. The frozen, allocation-free empty list is passed
// to the per-frame particle drive (update) so emitted particles age and expire.
const HOSANAPTOR_NO_EMITTERS: NativeRigParticleEmitter[] = [];
import {
  HosanaptorGame as HosanaptorSim,
  getHosanaptorBossKindForLevel,
  HOSANAPTOR_SHOP_ITEMS,
  type HosanaptorBossKind,
  type HosanaptorBossLevel,
  type HosanaptorEnemyKind,
  type HosanaptorEnemySnapshot,
  type HosanaptorGameState,
  type HosanaptorInputState,
  type HosanaptorPickupKind,
  type HosanaptorPickupSnapshot,
  type HosanaptorProjectileSnapshot,
  type HosanaptorSnapshot,
  type HosanaptorPlayerLoadoutSnapshot,
  type HosanaptorUpgradeId,
} from './game/HosanaptorGame';

/**
 * How the level scene's run begins. 'fresh' is a normal new run; 'resume' loads
 * the autosave; 'dev' applies the DEV LOADOUT screen's edited tiers + level/boss/
 * duration before starting (the secret dev screen drives this — see
 * HosanaptorMenuScene). devTiers maps an upgrade id to the tier the dev screen set.
 */
export interface HosanaptorLevelStart {
  mode: 'fresh' | 'resume' | 'dev';
  devLevel?: number;
  devBoss?: boolean;
  devMeteor?: boolean;
  devBossLevel?: HosanaptorBossLevel;
  devDurationMinutes?: number;
  devTiers?: Record<string, number>;
}
import { HOSANAPTOR_ASSETS, getHosanaptorBackdropTheme } from './game/HosanaptorAssets';
import type { HosanaptorMusicId, HosanaptorSfxId } from './game/HosanaptorAudioAssets';
import {
  getHosanaptorBundleStatus,
  resolveHosanaptorAssetUri,
  type HosanaptorGameContext,
} from './HosanaptorGameContext';
import { HosanaptorBackdropLayer } from './HosanaptorBackdropLayer';
import { HosanaptorLoadingIndicator } from './HosanaptorLoadingIndicator';
import { HosanaptorMenuScene } from './HosanaptorMenuScene';
import { HOSANAPTOR_SHOP_PREVIEW_H, HOSANAPTOR_SHOP_PREVIEW_W, HosanaptorOverlay } from './HosanaptorOverlay';
import { HosanaptorPauseScene } from './HosanaptorPauseScene';
import { hosanaptorPlayerVariantIndex } from './HosanaptorPlayerVariant';
import { createHosanaptorSession, type HosanaptorSession } from './HosanaptorSession';
import {
  createHosanaptorBodyFont,
  createHosanaptorHeadingFont,
  createHosanaptorTitleFont,
  ensureHosanaptorFonts,
} from './HosanaptorFonts';

const HOSANAPTOR_BUNDLE_ID = 'hosanaptor';
const HOSANAPTOR_BASE_RENDER_WIDTH = 1280;
const HOSANAPTOR_BASE_RENDER_HEIGHT = 720;
// PERF (device): entity compositor at 960x540 (~56% of the 1280x720 fill). An earlier
// attempt bought nothing because frames were update-phase bound at the time; after the
// engine native fast paths the render fill is the dominant slice, so the reduction is
// being re-measured. Only entity sprites ride this surface — the backdrop and HUD text
// draw at native screen resolution.
const HOSANAPTOR_ROKU_COMPOSITOR_WIDTH = 960;
const HOSANAPTOR_ROKU_COMPOSITOR_HEIGHT = 540;

// Holding OK at least this long arms the charge shot (input.chargePressed). Mirrors the
// original controller's CHARGE_HOLD_ARM_MS.
const CHARGE_HOLD_ARM_MS = 400;

// Two OK presses within this window drop a nuke (the sim's "double-tap nuke window").
// Kept well under CHARGE_HOLD_ARM_MS so a quick double-tap never reads as a charge hold
// and a sustained hold never reads as a double-tap.
const DOUBLE_TAP_NUKE_MS = 300;

// Drop directional events that were queued while the menu was replacing itself with
// the gameplay scene. Roku can occasionally deliver a press without its matching
// release across that boundary, leaving the ship flying to an edge before the player
// has touched the new scene. The guard starts only once gameplay is ready (loading uses
// onLoadingUpdate), so asset-loading time cannot consume it.
const STARTUP_DIRECTION_GUARD_MS = 240;

// Foreground sprite layer that owns every entity pool + the overlay pool. Drawn
// above the parallax nebulae; the HUD layer is added last and draws on top.
const FOREGROUND_LAYER_ID = 'hosanaptor:foreground';
// Per-pool z so player draws above enemies, projectiles above the player ship,
// pickups below shots; the overlay pool (in HosanaptorOverlay) sits above all of them.
const ENEMY_Z = 80;
const ENEMY_HEALTH_BAR_Z = 86;
const PICKUP_Z = 90;
// Engine flame sits just below the player ship so it reads as exhaust behind the tail.
const FLAME_Z = 95;
const PLAYER_Z = 100;
const ENEMY_SHOT_Z = 105;
const PLAYER_SHOT_Z = 110;
const IMPACT_FX_Z = 118;
// Max camera-shake offset (px) at full intensity (shakeMs >= 360). Entities take the
// full jolt and the backdrop rides the vertical component (see updateSceneSprites), so
// the magnitude is tuned lower than the old entity-only value (36 read as "too much
// shake" on device once the backdrop moved with it).
const SHAKE_MAX_PX = 22;
const PLAYER_HIT_VISUAL_SHAKE_MS = 360;
// Animated star specks for foreground motion. Keep this tiny: one 1px cached region,
// a bounded sprite pool, and MoveTo/visible updates only. The heavy backdrop remains
// a single cached blit; stars are not baked into it as chunky DrawRect squares.
const STAR_SPRITE_COUNT = 42;
const STAR_SPRITE_SPEED_PX_S = 520;
const STAR_SPRITE_Z = 10;
// Pool capacities, sized to the sim's worst-case live entity counts. Frozen after
// warmup (pool-stability covenant): the sim never exceeds them in practice.
const ENEMY_POOL_SIZE = 64;
const PLAYER_PROJECTILE_POOL_SIZE = 48;
const ENEMY_PROJECTILE_POOL_SIZE = 64;
const PICKUP_POOL_SIZE = 24;
const PARTICLE_POOL_SIZE = 160;
const EXPLOSION_FX_POOL_SIZE = 20;
const IMPACT_SPARK_POOL_SIZE = 36;
const IMPACT_SPARK_SIZES = [26, 32, 40, 46, 56];
const ENEMY_HEALTH_BAR_POOL_SIZE = ENEMY_POOL_SIZE;
const ENEMY_HEALTH_BAR_WIDTH = 42;
const ENEMY_HEALTH_BAR_HEIGHT = 5;
const ENEMY_HEALTH_BAR_GAP = 8;

const OFFSCREEN = -1000;

interface HosanaptorEntityGroup {
  pool: Hs2dSpritePool<unknown>;
  size: number;
  used: number;
}

// Engine-flame texture cadence. Four matched v2 frames at ~50ms read as a soft
// exhaust flutter without the hard 2-frame strobe of the original pair.
const FLAME_FRAME_MS = 50;
// Number of pre-generated flame HEIGHT variants per flicker frame, sampled across the
// sine length-wobble band. Kept small: 4 frames * 16 tiny scaled bitmaps at startup,
// zero bitmap/region allocation in the hot path.
const FLAME_HEIGHT_VARIANTS = 16;

// Canonical on-screen entity sizes (mirror the sim's fixed per-kind dimensions:
// HosanaptorGame.getEnemySize, the projectile widths in addPlayerProjectile/
// addEnemyProjectile, and the spawnPickup sizes). The pooled sprite blits a region 1:1,
// so each kind's region is pre-scaled to these at build time (see scaledRegion). Keep in
// sync with the sim if those dimensions change.
const PLAYER_SIZE: [number, number] = [96, 112];
// Player pool holds the ship (sprite 0) + the escort wingman drone (sprite 1).
const PLAYER_POOL_SIZE = 2;
// Escort drone sprite size — mirrors the sim's getWingmanRect (46% of the player,
// same aspect), so the pooled region matches the snapshot rect it is placed at.
const WINGMAN_SPRITE_SIZE: [number, number] = [
  Math.round(PLAYER_SIZE[0] * 0.46),
  Math.round(PLAYER_SIZE[0] * 0.46 * (PLAYER_SIZE[1] / PLAYER_SIZE[0])),
];
const ENEMY_SIZES: Record<string, [number, number]> = {
  scout: [94, 78],
  fighter: [112, 100],
  gunship: [132, 86],
  turret: [76, 76],
  tank: [102, 90],
  bunker: [136, 94],
  sam: [92, 106],
  kamikaze: [90, 90],
  orb: [94, 94],
  elite: [122, 110],
  splitter: [116, 96],
  mine: [78, 78],
  asteroid: [86, 76],
  meteor: [78, 70],
  hulk: [200, 144],
  // The boss atlas backs three kinds at their own prescaled sizes: boss (300x210),
  // miniboss (150x120) and the wing pods (bossTurret 64x56) — see enemyGateKinds.
  boss: [300, 210],
};
const PLAYER_SHOT_SIZE: [number, number] = [16, 34];
const PLAYER_MISSILE_SIZE: [number, number] = [22, 48];
const ENEMY_SHOT_SIZE: [number, number] = [18, 28];
const ENEMY_SHOT_HEAVY_SIZE: [number, number] = [24, 34];
const PICKUP_SIZES: Record<string, [number, number]> = {
  power: [44, 44],
  repair: [44, 44],
  nuke: [54, 54],
  laser: [52, 52],
  // Rocket gun-package: taller than wide so the missile art keeps its silhouette.
  rocket: [34, 62],
  coin: [25, 25],
};

// Backdrop scroll, PACED TO THE RUN (reference HosanaptorBackdrop parity, bug: "background
// looks static / not advancing"). The scroll is derived from the sim's snapshot.scrollY so
// the field scrolls at gameplay pace and FREEZES exactly when the sim freezes (pause/menu/
// shop) — never a constant drift. We feed the scroll-paced delta into advanceParallaxDrift,
// and set the single combined field layer's driftYPxPerSec to (ratio * 1000) so
// advanceDrift's (driftYPxPerSec * deltaMs / 1000) yields exactly (ratio * scrollDeltaPx)
// per frame.
//
// TEXTURE BUDGET (Express 4K, ~67MB usable above baseline): the prior build used FOUR
// scrolling parallax layers (base + nebula + far-stars + near-stars). Each doubled tile is
// screenWidth x (screenHeight*2) = 1920x2160x4 = ~16.6MB and each parallax layer also
// allocates a full-screen (~8.3MB) compositor surface, so the backdrop alone was ~99MB —
// which exhausts the Express pool (roBitmap returns roInvalid, the foreground compositor's
// SetDrawTo fails, the whole gameplay layer blanks). We collapse to ONE combined scrolling
// field tile (base + nebula) at FIELD_SCROLL_RATIO: 1 tile + 1 surface ~ 25MB.
// Independent multi-layer parallax depth is the correct trade for the weak device's
// memory; small animated stars are a separate pooled-sprite path.
// Shop upgrade icons (reference drawShop parity: the rebuild drew shop text + pips but no
// icons). Ids match BOTH the shop item ids and HOSANAPTOR_ASSETS.shopIcons keys.
const SHOP_UPGRADE_IDS = ['fireRate', 'weapon', 'rocketPods', 'wingman', 'laser', 'hull', 'shield', 'engine', 'nuke', 'pierce', 'magnet', 'revive', 'launch'];
const SHOP_ICON_SIZE = 30;
// A gentle idle drift (px/frame-equivalent) while the sim freezes scrollY on transitions,
// so the field never parks dead. Matches the original's menu/shop idle nudge feel.

// Boss-kind -> sprite atlas accessor. The gate adds the level's boss art under the
// fixed key 'enemy-boss'; this picks the right URI for the level.
function bossUriForKind(kind: HosanaptorBossKind): string {
  if (kind === 'mothership') return HOSANAPTOR_ASSETS.bosses.mothership;
  if (kind === 'warstation') return HOSANAPTOR_ASSETS.bosses.warstation;
  if (kind === 'dreadnought') return HOSANAPTOR_ASSETS.bosses.dreadnought;
  return HOSANAPTOR_ASSETS.bosses.carrier;
}

// Enemy kinds present at a given level (drives the per-level gate). scout/fighter are
// always present; the rest unlock by level per the sim's spawnWaves. Kinds without
// art at this level fall back to scout in enemyRegionForKind.
function enemyKindsForLevel(level: number): Array<[string, string]> {
  const kinds: Array<[string, string]> = [
    ['scout', 'enemy-scout'],
    ['fighter', 'enemy-fighter'],
    ['hulk', 'hulk'],
    ['asteroid', 'asteroid'],
  ];
  if (level >= 2) {
    kinds.push(['gunship', 'enemy-gunship']);
    kinds.push(['turret', 'enemy-turret']);
    kinds.push(['tank', 'enemy-tank']);
    kinds.push(['bunker', 'enemy-bunker']);
    kinds.push(['sam', 'enemy-sam']);
  }
  if (level >= 4) {
    kinds.push(['kamikaze', 'enemy-kamikaze']);
    kinds.push(['orb', 'enemy-orb']);
    kinds.push(['elite', 'enemy-elite']);
    kinds.push(['splitter', 'enemy-splitter']);
  }
  if (level >= 7) {
    kinds.push(['mine', 'enemy-mine']);
  }
  return kinds;
}

// Asset URI for a non-boss enemy kind (used to build the per-level gate).
function enemyUriForKind(kind: string): string {
  // Rock collidables use painted FX rock art, NOT the enemy atlas. enemyKindsForLevel
  // lists 'asteroid'/'hulk' so they get pool regions, but the generic lookup returns
  // enemies.scout for them — which overwrote the explicitly-loaded rock art and made
  // meteor-shower rocks / ambient asteroids / hulks render as (indestructible) scout
  // SHIPS. Resolve rock kinds to rock art here so every rock path is correct.
  if (kind === 'asteroid' || kind === 'meteor') return HOSANAPTOR_ASSETS.fx.rocks[0];
  if (kind === 'hulk') return HOSANAPTOR_ASSETS.fx.hulks[0];
  const map = HOSANAPTOR_ASSETS.enemies as unknown as Record<string, string>;
  return map[kind] ?? HOSANAPTOR_ASSETS.enemies.scout;
}

// Every campaign level has its own ACE-Step cue; live bosses escalate to the
// dedicated progressive-metal boss track.
function musicForLevel(level: number, bossLive: boolean): HosanaptorMusicId {
  if (bossLive) return 'boss';
  if (level <= 1) return 'level1';
  if (level === 2) return 'level2';
  if (level === 3) return 'level3';
  if (level === 4) return 'level4';
  if (level === 5) return 'level5';
  if (level === 6) return 'level6';
  if (level === 7) return 'level7';
  if (level === 8) return 'level8';
  if (level === 9) return 'level9';
  return 'boss';
}

function isHosanaptorLevelStart(value: HosanaptorSession | HosanaptorLevelStart): value is HosanaptorLevelStart {
  return (value as HosanaptorLevelStart).mode !== undefined;
}

/**
 * Hosanaptor gameplay scene (HR3: full run loop + per-level art + parity overlays).
 *
 * The pure Hosanaptor SIM owns the entire run lifecycle (playing -> levelClear ->
 * shop -> next level -> ... -> dead/won -> results); this scene RENDERS the
 * per-frame snapshot through the Hs2d scene system and ROUTES remote input to the
 * sim's public transition API based on snapshot.state:
 *
 *   - fixed full-screen sky + two drifting nebula parallax layers (per-level art),
 *   - four entity sprite pools on ONE foreground sprite layer (enemies — including
 *     the boss/miniboss/turret variants —, player shots, enemy shots, pickups) +
 *     a dedicated player pool,
 *   - an overlay sprite pool (HosanaptorOverlay) for shop/results/level-clear/dead/
 *     intro panels + boss HP bar (pooled solid-color rects, never per-frame draws),
 *   - an Hs2dParticleLayer that bursts on new explosions/sparks,
 *   - cached HUD text (score / credits / combo / HP) + overlay text.
 *
 * PER-LEVEL ART + FLUSH: Hs2dWorld has no in-place sky/parallax swap, so per-level
 * art is loaded by REBUILDING the world at the level boundary (under the
 * levelClear/shop transition, so the re-decode is invisible). The boundary flush
 * (world.dispose + bitmapCache.dispose) frees the prior level's background + nebulae
 * + enemy atlases so decoded textures never accumulate (Roku memory).
 *
 * COLLISION OWNERSHIP: the pure sim resolves ALL gameplay collision internally and
 * emits the results in the snapshot. The scene registers no engine collision manager.
 *
 * NOTHING is drawn immediate-mode in onRender; the only screen.Clear is the loading
 * fallback.
 */
export class HosanaptorLevelScene extends Hs2dLevelScene {
  private readonly session: HosanaptorSession;
  private readonly sim: HosanaptorSim;
  private bitmapCache = new GameBitmapCache();
  private hudFont: unknown;
  private smallFont: unknown;
  private statsFont: unknown;
  private statsSmallFont: unknown;
  private fontsRefreshed = false;
  private readonly audio: HosanaptorSession['audio'];
  private readonly renderWidth: number;
  private readonly renderHeight: number;
  private readonly renderScale: number;
  private readonly compositorWidth: number;
  private readonly compositorHeight: number;
  private readonly compositorToScreenScale: number;
  private readonly logicalToCompositorScale: number;
  private readonly spriteProjectionScaleRatio: number;
  private snapshot: HosanaptorSnapshot;
  private readonly input: HosanaptorInputState = { left: false, right: false, up: false, down: false, fire: true };
  // Input clock for the OK-hold charge gesture. okDownAtMs is the clock value when OK
  // went down, or -1 while OK is up.
  private inputClockMs = 0;
  private okDownAtMs = -1;
  // Clock value of the previous OK press, for double-tap nuke detection (-1 = none yet).
  private lastOkPressMs = -1;
  private startupDirectionGuardMs = STARTUP_DIRECTION_GUARD_MS;

  // Remote-tap movement handling (reference setMovementDirection parity). The sim's
  // movePlayer is velocity-based WITH INERTIA (eases to a stop over PLAYER_ACCEL_TAU),
  // so a full-speed tap COASTS and overshoots. The original controller fixed this by
  //   (a) holding a fresh directional press for a minimum tap window (so velocity has
  //       time to actually build and cross the bank threshold), DEFERRING the release
  //       until that window elapses, and
  //   (b) on REMOTE input, halving the target speed for the duration of the tap
  //       (input.movementScale = 0.5) so a discrete remote click steps a small, precise
  //       amount instead of a big coasting slide.
  // minDirectionalTapMs/minRemoteDirectionalTapMs/remoteDirectionalTapScale are the
  // original constants. minDirectionalPressUntil[dir] is the clock value until which a
  // press is held; pendingDirectionalReleaseAt[dir] is a release deferred to that clock;
  // remoteDirectionalScaleUntil is when the remote half-speed scale expires.
  private readonly minDirectionalTapMs = 48;
  // A remote tap keeps the direction held at least this long so a single click always
  // steps a visible, deterministic amount (16 was one frame — imperceptible).
  private readonly minRemoteDirectionalTapMs = 96;
  private readonly remoteDirectionalTapScale = 0.5;
  // How long after a FRESH remote press the half-speed tap scale lasts. A press held
  // past this window is clearly a fly (not a precision tap) and runs at full speed.
  // IR remotes (Express-class) auto-repeat a held button as extra press events; those
  // repeats must NOT re-arm this window or the speed surges 0.5x->1x->0.5x in phases.
  private readonly remoteTapFullSpeedAfterMs = 280;
  private remoteDirectionalScaleUntil = 0;
  private minLeftPressUntil = 0;
  private minRightPressUntil = 0;
  private minUpPressUntil = 0;
  private minDownPressUntil = 0;
  private pendingLeftReleaseAt = 0;
  private pendingRightReleaseAt = 0;
  private pendingUpReleaseAt = 0;
  private pendingDownReleaseAt = 0;
  private readonly overlay: HosanaptorOverlay;
  private readonly loadingIndicator = new HosanaptorLoadingIndicator();

  // Groups (manual: regions[] keyed by kind index; per-frame frameId picks the kind).
  private enemyGroup?: HosanaptorEntityGroup;
  private playerProjectileGroup?: HosanaptorEntityGroup;
  private enemyProjectileGroup?: HosanaptorEntityGroup;
  private pickupGroup?: HosanaptorEntityGroup;
  private explosionFxGroup?: HosanaptorEntityGroup;
  private impactSparkGroup?: HosanaptorEntityGroup;
  private enemyHealthTrackPool?: Hs2dSpritePool<unknown>;
  private enemyHealthFillPool?: Hs2dSpritePool<unknown>;
  private enemyHealthTrackRegions: GameRegionSource[] = [];
  private enemyHealthFillRegions: GameRegionSource[] = [];
  private particleLayer?: Hs2dParticleLayer;

  // Backdrop scroll bookkeeping (reference consumeScrollDelta parity): the wrapped sim
  // scrollY is differenced each frame into a px delta that paces the parallax layers, so
  // the backdrop freezes exactly when the sim does. Reset on a world rebuild.

  private enemyRegionIndex: Record<string, number> = {};
  private playerProjRegionIndex: Record<string, number> = {};
  private enemyProjRegionIndex: Record<string, number> = {};
  private pickupRegionIndex: Record<string, number> = {};
  private impactSparkRegionIndex: Record<string, number> = {};

  private enemyRegions: GameRegionSource[] = [];
  private playerProjRegions: GameRegionSource[] = [];
  private enemyProjRegions: GameRegionSource[] = [];
  private pickupRegions: GameRegionSource[] = [];
  private explosionFxRegions: GameRegionSource[] = [];
  private impactSparkRegions: GameRegionSource[] = [];
  private playerRegions: GameRegionSource[] = [];

  private assetGate?: Hs2dAssetGate;
  // The level the currently-built world's art belongs to. When the sim advances past
  // this during a transition state, the world is rebuilt for the new level.
  private builtLevel = 1;
  private currentMusic: HosanaptorMusicId | undefined = undefined;

  // FX bookkeeping: burst the particle layer only for explosions/sparks first seen
  // this frame. Tracks the highest entity id consumed; ids are monotonic per run.
  private lastExplosionId = 0;
  private lastSparkId = 0;

  // HUD cache change-detection.
  private hudScore = -1;
  private hudCredits = -1;
  private hudCombo = -1;
  private hudMultiplier = -1;
  private hudHp = -1;
  private lastPlayerHp = -1;
  private lastPlayerShield = -1;
  private playerHitVisualShakeMs = 0;

  private readonly worldUpdateOptions: { updateSpriteLayers: boolean; x?: number; y?: number } = { updateSpriteLayers: true };
  private readonly gameplayCamera: Hs2dCameraLike = { x: 0, y: 0, viewportWidth: 1, viewportHeight: 1, scale: 1 };
  private foregroundLayer?: Hs2dSpriteLayer;
  private readonly emptyNativeBatch: number[] = [];
  private readonly directPoolIndices: number[] = [];
  private readonly enemyBatchRegions: number[] = [];
  private readonly enemyBatchXs: number[] = [];
  private readonly enemyBatchYs: number[] = [];
  private readonly playerProjectileBatchRegions: number[] = [];
  private readonly playerProjectileBatchXs: number[] = [];
  private readonly playerProjectileBatchYs: number[] = [];
  private readonly enemyProjectileBatchRegions: number[] = [];
  private readonly enemyProjectileBatchXs: number[] = [];
  private readonly enemyProjectileBatchYs: number[] = [];
  private readonly pickupBatchRegions: number[] = [];
  private readonly pickupBatchXs: number[] = [];
  private readonly pickupBatchYs: number[] = [];
  private readonly explosionFxBatchRegions: number[] = [];
  private readonly explosionFxBatchXs: number[] = [];
  private readonly explosionFxBatchYs: number[] = [];
  private readonly impactSparkBatchRegions: number[] = [];
  private readonly impactSparkBatchXs: number[] = [];
  private readonly impactSparkBatchYs: number[] = [];
  private readonly enemyHealthFillRegionsBatch: number[] = [];
  private readonly enemyHealthTrackXs: number[] = [];
  private readonly enemyHealthTrackYs: number[] = [];
  // Pool caps — web defaults, overridden to the Roku budget in the constructor (PERF).
  private enemyPoolCap = ENEMY_POOL_SIZE;
  private playerProjPoolCap = PLAYER_PROJECTILE_POOL_SIZE;
  private enemyProjPoolCap = ENEMY_PROJECTILE_POOL_SIZE;
  private pickupPoolCap = PICKUP_POOL_SIZE;
  private healthBarPoolCap = ENEMY_HEALTH_BAR_POOL_SIZE;
  private starCount = STAR_SPRITE_COUNT;
  private explosionFxPoolCap = EXPLOSION_FX_POOL_SIZE;
  private impactSparkPoolCap = IMPACT_SPARK_POOL_SIZE;

  constructor(
    private readonly context: HosanaptorGameContext,
    sessionOrStart: HosanaptorSession | HosanaptorLevelStart = createHosanaptorSession(context),
    start: HosanaptorLevelStart = { mode: 'fresh' }
  ) {
    super({
      viewportWidth: context.screenWidth || HOSANAPTOR_BASE_RENDER_WIDTH,
      viewportHeight: context.screenHeight || HOSANAPTOR_BASE_RENDER_HEIGHT,
      audioManager: context.audioManager,
      bundleId: HOSANAPTOR_BUNDLE_ID,
    });
    const scaleCandidate = Math.min(this.screenWidth / HOSANAPTOR_BASE_RENDER_WIDTH, this.screenHeight / HOSANAPTOR_BASE_RENDER_HEIGHT);
    const renderScale = context.targetProfile === 'roku' && scaleCandidate > 1 ? scaleCandidate : 1;
    this.renderWidth = Math.max(1, Math.floor(this.screenWidth / renderScale));
    this.renderHeight = Math.max(1, Math.floor(this.screenHeight / renderScale));
    this.renderScale = renderScale;
    if (context.targetProfile === 'roku' && renderScale > 1) {
      this.compositorWidth = HOSANAPTOR_ROKU_COMPOSITOR_WIDTH;
      this.compositorHeight = HOSANAPTOR_ROKU_COMPOSITOR_HEIGHT;
    } else {
      this.compositorWidth = this.renderWidth;
      this.compositorHeight = this.renderHeight;
    }
    this.compositorToScreenScale = Math.min(this.screenWidth / this.compositorWidth, this.screenHeight / this.compositorHeight);
    this.logicalToCompositorScale = Math.min(this.compositorWidth / this.renderWidth, this.compositorHeight / this.renderHeight);
    this.spriteProjectionScaleRatio = 1;
    this.hudFont = createHosanaptorHeadingFont(Math.max(1, Math.round(26 * renderScale)));
    this.smallFont = createHosanaptorBodyFont(Math.max(1, Math.round(20 * renderScale)));
    this.statsFont = createHosanaptorTitleFont(Math.max(1, Math.round(21 * renderScale)));
    this.statsSmallFont = createHosanaptorTitleFont(Math.max(1, Math.round(16 * renderScale)));
    this.loadingLogTag = 'hosanaptor';
    // PERF (device): pool caps track the sim's Roku performance budget instead of the
    // web caps. Every pool slot is swept per frame (hidePoolTail / engine group update)
    // in interpreted BrightScript, so the web sizes (64 enemies / 64 enemy shots / 2x64
    // health bars / 42 stars ~= 430 slot touches per frame) were a large share of the
    // "fps under 20 when the boss arrives" bug. The sim clamps to 6 enemies + boss +
    // pods and 6 enemy shots on device, so these caps still never overflow.
    if (this.isRokuPerformanceMode()) {
      this.enemyPoolCap = 12;
      this.playerProjPoolCap = 24;
      this.enemyProjPoolCap = 8;
      this.pickupPoolCap = 16;
      this.healthBarPoolCap = 12;
      this.starCount = 16;
      this.explosionFxPoolCap = 12;
      this.impactSparkPoolCap = 16;
    }
    if (isHosanaptorLevelStart(sessionOrStart)) {
      this.session = createHosanaptorSession(context);
      start = sessionOrStart;
    } else {
      this.session = sessionOrStart;
    }
    this.sim = this.session.sim;
    this.audio = this.session.audio;
    this.session.ensureAudioResources(this.context);
    this.overlay = new HosanaptorOverlay(this.renderWidth, this.renderHeight, this.hudFont, this.smallFont, this.isRokuPerformanceMode());
    // The menu runs at the physical Roku resolution, while gameplay uses this
    // reduced logical viewport. Set it before reset/resume/dev start rebuilds the
    // player, otherwise the 1920x1080 menu spawn survives into a 1280x720 level.
    this.sim.setViewportSize(this.renderWidth, this.renderHeight);
    // Start the sim's run lifecycle per the requested mode, then the sim drives its
    // own state machine (playing -> levelClear -> shop -> ... -> results). 'fresh' is
    // a normal new run; 'resume' loads the autosave; 'dev' applies the DEV LOADOUT
    // edits (tiers + level/boss/duration) chosen on the secret dev screen.
    this.applyStart(start);
    this.snapshot = this.sim.tick(0, this.input, this.renderWidth, this.renderHeight);
    this.resetPlayerHitShakeTracking();
    this.builtLevel = this.snapshot.level;
    // The asset gate is built LAZILY in buildWorld once the bundle reports 'ready'
    // (see ensureGate). URIs are resolved at that point via resolveAsset() — a DIRECT
    // bundle-key lookup that returns the device-loadable cachefs:/ path the bundle
    // manager cached. Resolving before the bundle is ready (or via the old fuzzy
    // matcher) yields raw https/pkg uris roBitmap cannot open, so the gate would poll
    // dead uris forever (the "Loading..." stall on .215). The reference
    // VerticalShooterLevelScene resolves the same way (resolveGameAssetBundleUri).
    // (Music is started inside applyStart once the starting level is known.)
  }

  // Begin the run per the requested start mode. For 'dev', apply the dev screen's
  // edited upgrade tiers + level duration BEFORE starting the chosen level/boss so the
  // run opens with that loadout (mirrors the reference controller's dev confirm path:
  // setDevUpgradeTier -> setDevLevelDurationMinutes -> startDevLevel/startDevBoss).
  private applyStart(start: HosanaptorLevelStart): void {
    if (start.mode === 'resume' && this.sim.hasSave()) {
      this.sim.resumeFromSave();
      this.builtLevel = this.sim.getSnapshot().level;
      this.startLevelMusic(this.builtLevel);
      return;
    }
    if (start.mode === 'dev') {
      const tiers = start.devTiers;
      if (tiers) {
        for (let i = 0; i < HOSANAPTOR_SHOP_ITEMS.length; i++) {
          const id = HOSANAPTOR_SHOP_ITEMS[i].id;
          const tier = tiers[id];
          if (tier !== undefined) {
            this.sim.setDevUpgradeTier(id as HosanaptorUpgradeId, tier);
          }
        }
      }
      this.sim.setDevLevelDurationMinutes(start.devDurationMinutes ?? 0);
      if (start.devMeteor) {
        this.sim.startDevMeteorShower();
      } else if (start.devBoss) {
        this.sim.startDevBoss((start.devBossLevel ?? 3) as HosanaptorBossLevel);
      } else {
        this.sim.startDevLevel(start.devLevel ?? 1);
      }
      this.builtLevel = this.sim.getSnapshot().level;
      this.startLevelMusic(this.builtLevel);
      return;
    }
    this.sim.reset();
    this.builtLevel = this.sim.getSnapshot().level;
    this.startLevelMusic(this.builtLevel);
  }

  // Bundle download state for this game's bundle ('not-loaded' | 'loading' | 'ready'
  // | 'failed'). Asset URIs only resolve to a loadable cachefs path once 'ready'.
  private getBundleState(): string {
    return getHosanaptorBundleStatus(this.context);
  }

  // Build the gate for builtLevel once the bundle is ready; safe to retry every
  // loading frame. Returns the gate, or undefined while still waiting on the bundle.
  private ensureGate(): Hs2dAssetGate | undefined {
    if (this.assetGate) {
      return this.assetGate;
    }
    const bundleState = this.getBundleState();
    if (bundleState !== 'ready') {
      if (bundleState.indexOf('failed') === 0) {
        this.setLoadingStatus('asset bundle ' + HOSANAPTOR_BUNDLE_ID + ' ' + bundleState + ' — check the asset server');
      } else {
        this.setLoadingStatus('waiting for asset bundle ' + HOSANAPTOR_BUNDLE_ID + ' (' + bundleState + ')...');
      }
      return undefined;
    }
    this.assetGate = this.buildGateForLevel(this.builtLevel);
    return this.assetGate;
  }

  // Build a fresh asset gate for `level`: per-level background + nebula theme +
  // enemy kinds present at that level + the level's boss atlas. Common art (player,
  // projectiles, pickups, fx) is always included.
  private buildGateForLevel(level: number): Hs2dAssetGate {
    const gate = new Hs2dAssetGate({ bitmapCache: this.bitmapCache });
    const backgrounds = HOSANAPTOR_ASSETS.backgrounds;
    const bgUri = backgrounds[Math.max(0, Math.min(backgrounds.length - 1, level - 1))];
    const theme = getHosanaptorBackdropTheme(level);
    const nebulae = HOSANAPTOR_ASSETS.nebulae[theme];
    // Background + near nebula MUST go through the gate: the gate is what drives the asset
    // BUNDLE download (resolveGameAssetBundleUri only returns a loadable path once the bundle
    // has fetched the file) AND its persistent cache retries multi-poll loads. (A previous
    // throwaway-cache attempt to free ~10MB after baking broke level 5: the bundle never
    // downloaded background-5, so it hung on "loading backdrop" forever.) Texture pressure is
    // instead handled by the SINGLE-height field tile (8.3MB, not the old doubled 16.6MB).
    gate.add('background', this.resolveAsset(bgUri));
    gate.add('nebula-near', this.resolveAsset(nebulae[1]));
    // Theme haze band baked over the doubled-tile wrap joint (bug: "two backgrounds
    // combine with a visible hard seam"). Same gate/bundle path as the nebula.
    gate.add('seam-wisp', this.resolveAsset(HOSANAPTOR_ASSETS.seamWisps[theme]));
    // Player art is LOADOUT-based (reference getPlayerUri parity): the ship shows its current
    // upgrade hardware (turrets/shield/laser/heavy/engine/full), NOT a left/right bank
    // swap. The previous rebuild swapped left-bank/right-bank frames and ignored the
    // loadout — wrong assets vs the original AND upgrades never showed on the ship
    // ("banking looks weird / not the same assets as old code"). The original did not bank
    // the player; it drew the upgrade-appropriate ship upright.
    gate.add('player-base', this.resolveAsset(HOSANAPTOR_ASSETS.player));
    gate.add('player-turrets', this.resolveAsset(HOSANAPTOR_ASSETS.playerTurrets));
    gate.add('player-shield', this.resolveAsset(HOSANAPTOR_ASSETS.playerShield));
    gate.add('player-shield-turrets', this.resolveAsset(HOSANAPTOR_ASSETS.playerShieldTurrets));
    gate.add('player-heavy', this.resolveAsset(HOSANAPTOR_ASSETS.playerHeavyArmor));
    gate.add('player-engine', this.resolveAsset(HOSANAPTOR_ASSETS.playerEngineUpgrade));
    gate.add('player-laser', this.resolveAsset(HOSANAPTOR_ASSETS.playerLaserArray));
    gate.add('player-full', this.resolveAsset(HOSANAPTOR_ASSETS.playerFullUpgrade));
    // Escort drone (rendered when the sim snapshot carries a wingman rect).
    gate.add('wingman', this.resolveAsset(HOSANAPTOR_ASSETS.wingmanDrone));
    // Projectiles.
    gate.add('shot-player', this.resolveAsset(HOSANAPTOR_ASSETS.playerShot));
    gate.add('shot-missile', this.resolveAsset(HOSANAPTOR_ASSETS.missile));
    gate.add('shot-enemy', this.resolveAsset(HOSANAPTOR_ASSETS.enemyShot));
    gate.add('shot-enemy-heavy', this.resolveAsset(HOSANAPTOR_ASSETS.enemyShotHeavy));
    gate.add('shot-boss', this.resolveAsset(HOSANAPTOR_ASSETS.bossShot));
    // Pickups.
    gate.add('pickup-power', this.resolveAsset(HOSANAPTOR_ASSETS.pickups.power));
    gate.add('pickup-repair', this.resolveAsset(HOSANAPTOR_ASSETS.pickups.repair));
    gate.add('pickup-nuke', this.resolveAsset(HOSANAPTOR_ASSETS.pickups.nuke));
    gate.add('pickup-laser', this.resolveAsset(HOSANAPTOR_ASSETS.pickups.laser));
    gate.add('pickup-rocket', this.resolveAsset(HOSANAPTOR_ASSETS.pickups.rocket));
    gate.add('pickup-coin', this.resolveAsset(HOSANAPTOR_ASSETS.pickups.coin));
    // FX collidables.
    gate.add('hulk', this.resolveAsset(HOSANAPTOR_ASSETS.fx.hulks[0]));
    gate.add('asteroid', this.resolveAsset(HOSANAPTOR_ASSETS.fx.rocks[0]));
    // FX particle / engine-flame art (painted explosion frames + hit-spark glint +
    // versioned engine-exhaust frames). These feed the real-art particle atlas (bug:
    // placeholder cyan crosses) and the engine flame under the player ship.
    for (let e = 0; e < HOSANAPTOR_ASSETS.explosions.length; e++) {
      gate.add('explosion-' + e, this.resolveAsset(HOSANAPTOR_ASSETS.explosions[e]));
    }
    gate.add('fx-hit-spark', this.resolveAsset(HOSANAPTOR_ASSETS.fx.hitSpark));
    for (let f = 0; f < HOSANAPTOR_ASSETS.fx.flames.length; f++) {
      gate.add('fx-flame-' + f, this.resolveAsset(HOSANAPTOR_ASSETS.fx.flames[f]));
    }
    // Shop upgrade icons (drawn per shop row).
    const shopIcons = HOSANAPTOR_ASSETS.shopIcons as unknown as Record<string, string>;
    for (let s = 0; s < SHOP_UPGRADE_IDS.length; s++) {
      const id = SHOP_UPGRADE_IDS[s];
      const uri = shopIcons[id];
      if (uri) gate.add('shop-' + id, this.resolveAsset(uri));
    }
    // Per-level enemy kinds + boss atlas.
    const kinds = enemyKindsForLevel(level);
    for (let i = 0; i < kinds.length; i++) {
      const kind = kinds[i][0];
      gate.add(kinds[i][1], this.resolveAsset(enemyUriForKind(kind)));
    }
    gate.add('enemy-boss', this.resolveAsset(bossUriForKind(getHosanaptorBossKindForLevel(level))));
    return gate;
  }

  // Resolve a HOSANAPTOR_ASSETS pkg: uri to the device-loadable path the bundle
  // manager cached. The bundle asset KEY is the pkg: uri itself (see
  // asset-bundles/hosanaptor/asset-bundle.json), so a DIRECT key lookup returns the
  // cachefs:/ path on device (and the https url on web) — exactly how the reference
  // VerticalShooterLevelScene feeds its gate (resolveGameAssetBundleUri by asset key).
  // The previous fuzzy fileName/url matcher (resolveGameAssetUri) could yield the raw
  // https CDN url on device, which roBitmap can never open → the gate polled dead
  // uris forever ("Loading..." stall observed on .215). Falls back to the pkg: uri
  // (which is the correct path on web before the bundle reports ready).
  private resolveAsset(uri: string): string {
    return resolveHosanaptorAssetUri(this.context, uri);
  }

  private refreshFontsWhenReady(): void {
    if (this.fontsRefreshed || !ensureHosanaptorFonts(this.context)) {
      return;
    }
    this.hudFont = createHosanaptorHeadingFont(Math.max(1, Math.round(26 * this.renderScale)));
    this.smallFont = createHosanaptorBodyFont(Math.max(1, Math.round(20 * this.renderScale)));
    this.statsFont = createHosanaptorTitleFont(Math.max(1, Math.round(21 * this.renderScale)));
    this.statsSmallFont = createHosanaptorTitleFont(Math.max(1, Math.round(16 * this.renderScale)));
    this.overlay.setFonts(this.hudFont, this.smallFont);
    this.fontsRefreshed = true;
  }

  protected override buildWorld(): Hs2dWorld | undefined {
    if (this.world) return this.world;
    const gate = this.ensureGate();
    if (!gate) return undefined;
    if (!gate.poll()) {
      this.setLoadingStatus(gate.getStatusText());
      return undefined;
    }
    // Backdrop sources come from the gate (which drove their bundle download + retried the load).
    const background = gate.getBitmap('background');
    const nebulaNear = gate.getBitmap('nebula-near');
    const seamWisp = gate.getBitmap('seam-wisp');
    if (!background || !nebulaNear) {
      this.setLoadingStatus('hosanaptor backdrops missing after gate ready');
      return undefined;
    }
    this.refreshFontsWhenReady();

    const world = Hs2dWorld.create({
      viewportWidth: this.compositorWidth,
      viewportHeight: this.compositorHeight,
      worldWidth: this.renderWidth,
      worldHeight: this.renderHeight,
      x: 0,
      y: 0,
      scale: this.logicalToCompositorScale,
      clearColor: 0x05070fff,
    });
    // ONE COMBINED SCROLLING FIELD — base art + nebula + stars composited into a SINGLE
    // doubled tile (bug: "background looks static / not advancing", fixed without blowing the
    // Express texture budget). The prior 4-layer build (base/nebula/far-stars/near-stars,
    // ~99MB) exhausted the Express pool; this collapses to one tile + one surface (~25MB).
    // FIXED-SCREEN BACKDROP: bake one doubled-height tile and hand it to a custom
    // background layer that blits one cropped region at screen coordinates. The
    // foreground Hs2d compositor stays focused on small entity sprites only.
    const backdropWidth = this.screenWidth;
    const backdropHeight = this.screenHeight;
    const fieldTile = this.createScrollingFieldTile(background, nebulaNear, seamWisp, backdropWidth, backdropHeight);
    if (fieldTile) {
      this.backdropLayer = world.renderer.addLayer(new HosanaptorBackdropLayer(
        this.screenWidth,
        this.screenHeight,
        backdropWidth,
        backdropHeight,
        fieldTile,
        backdropHeight / this.renderHeight
      ));
    }
    // NOTE: tried alphaEnabled:false here (opaque surface) — it gave NO fps gain AND broke sprite
    // alpha (every entity drew with a black box), because AlphaEnable=false disables alpha
    // compositing for sprites drawn ONTO the surface, not just the surface->screen blit. So the
    // alpha blit was never the cost; the foreground must stay alpha.
    const layer = world.addHs2dSpriteLayer({
      id: FOREGROUND_LAYER_ID,
      cullPadding: 256,
      isScaleFromTopLeft: true,
      projectionScaleRatio: this.spriteProjectionScaleRatio,
    });
    // The foreground layer is a fixed logical compositor surface. Project gameplay into
    // that surface, then scale the finished surface to the physical Roku screen. Passing
    // the final screen scale into the world camera makes visibility culling think only
    // 1280 / 1.5 logical pixels are visible on 1080p devices, so the player disappears
    // near the right edge while holding Right.
    layer.setRenderScale(this.compositorToScreenScale);
    this.foregroundLayer = layer;

    this.enemyGroup = this.buildGroup(layer, 'hosanaptor:enemies', this.enemyPoolCap, ENEMY_Z, gate, this.enemyGateKinds(), this.enemyRegionIndex, this.enemyRegions);
    this.buildEnemyHealthBars(layer);
    this.playerProjectileGroup = this.buildGroup(layer, 'hosanaptor:player-shots', this.playerProjPoolCap, PLAYER_SHOT_Z, gate, [
      ['player', 'shot-player', PLAYER_SHOT_SIZE[0], PLAYER_SHOT_SIZE[1]],
      ['missile', 'shot-missile', PLAYER_MISSILE_SIZE[0], PLAYER_MISSILE_SIZE[1]],
    ], this.playerProjRegionIndex, this.playerProjRegions);
    this.enemyProjectileGroup = this.buildGroup(layer, 'hosanaptor:enemy-shots', this.enemyProjPoolCap, ENEMY_SHOT_Z, gate, [
      ['normal', 'shot-enemy', ENEMY_SHOT_SIZE[0], ENEMY_SHOT_SIZE[1]],
      ['heavy', 'shot-enemy-heavy', ENEMY_SHOT_HEAVY_SIZE[0], ENEMY_SHOT_HEAVY_SIZE[1]],
      ['boss', 'shot-boss', ENEMY_SHOT_HEAVY_SIZE[0], ENEMY_SHOT_HEAVY_SIZE[1]],
    ], this.enemyProjRegionIndex, this.enemyProjRegions);
    this.pickupGroup = this.buildGroup(layer, 'hosanaptor:pickups', this.pickupPoolCap, PICKUP_Z, gate, [
      ['power', 'pickup-power', PICKUP_SIZES.power[0], PICKUP_SIZES.power[1]],
      ['repair', 'pickup-repair', PICKUP_SIZES.repair[0], PICKUP_SIZES.repair[1]],
      ['nuke', 'pickup-nuke', PICKUP_SIZES.nuke[0], PICKUP_SIZES.nuke[1]],
      ['laser', 'pickup-laser', PICKUP_SIZES.laser[0], PICKUP_SIZES.laser[1]],
      ['rocket', 'pickup-rocket', PICKUP_SIZES.rocket[0], PICKUP_SIZES.rocket[1]],
      ['coin', 'pickup-coin', PICKUP_SIZES.coin[0], PICKUP_SIZES.coin[1]],
    ], this.pickupRegionIndex, this.pickupRegions);
    this.buildPlayerPool(layer, gate);
    this.buildStarPool(layer);

    // Particle atlas from the REAL fx art (painted explosion frames + hit-spark glint +
    // engine-flame frames), NOT the engine placeholder (colored crosses/squares). If
    // Roku refuses the optional atlas bitmap, skip the particle layer instead of
    // showing placeholder rectangles or crashing.
    const particleRegions = this.buildParticleRegions(gate);
    if (particleRegions.length > 0 && !this.isRokuPerformanceMode()) {
      this.particleLayer = world.addParticleLayer({
        id: 'hosanaptor:particles',
        layer: FOREGROUND_LAYER_ID,
        regions: particleRegions,
        poolSize: PARTICLE_POOL_SIZE,
        projectionScaleRatio: this.spriteProjectionScaleRatio,
      });
    } else {
      this.particleLayer = undefined;
    }
    if (this.isRokuPerformanceMode()) {
      this.buildDirectFxPools(layer, gate);
    } else {
      this.explosionFxGroup = undefined;
      this.impactSparkGroup = undefined;
    }

    // Overlay pool: solid-color region cells for panels/dim/highlight/boss-bar, plus the
    // real raptor-art region for the level-progress marker (the progress climber shows the
    // painted ship, not a plain rect). The raptor region is a small prescaled copy of the
    // player-center bitmap; undefined if the player art isn't loaded (marker falls back to
    // the solid rect).
    const playerCenter = gate.getBitmap('player-base');
    const raptorRegion = playerCenter ? this.scaledRegion(playerCenter, 36, 40) : undefined;
    // Shop upgrade icon regions, keyed by upgrade id, for the shop rows.
    const shopIconList: Array<[string, GameRegionSource]> = [];
    for (let s = 0; s < SHOP_UPGRADE_IDS.length; s++) {
      const id = SHOP_UPGRADE_IDS[s];
      const bmp = gate.getBitmap('shop-' + id);
      if (bmp) shopIconList.push([id, this.scaledRegion(bmp, SHOP_ICON_SIZE, SHOP_ICON_SIZE)]);
    }
    const previewRegions: GameRegionSource[] = [];
    for (let p = 0; p < HosanaptorLevelScene.PLAYER_VARIANT_KEYS.length; p++) {
      const bmp = gate.getBitmap(HosanaptorLevelScene.PLAYER_VARIANT_KEYS[p]) ?? playerCenter;
      if (bmp) {
        previewRegions.push(this.scaledRegion(bmp, HOSANAPTOR_SHOP_PREVIEW_W, HOSANAPTOR_SHOP_PREVIEW_H));
      }
    }
    this.overlay.buildPool(
      layer,
      (w, h, color) => this.createSolidBitmap(w, h, color),
      (bitmap) => this.fullRegion(bitmap),
      raptorRegion,
      shopIconList,
      previewRegions
    );

    world.addHud(this);

    this.world = world;
    this.hud.setTextRenderer(world.textRenderer);
    this.updateSceneSprites();
    return this.world;
  }

  // The enemy pool's (kind, gateKey) list for the CURRENT level: scout/fighter/hulk/
  // asteroid + the level kinds + the boss atlas under key 'boss'.
  private enemyGateKinds(): Array<[string, string, number, number]> {
    const kinds = enemyKindsForLevel(this.builtLevel);
    const result: Array<[string, string, number, number]> = [];
    for (let i = 0; i < kinds.length; i++) {
      const kind = kinds[i][0];
      const size = ENEMY_SIZES[kind] ?? ENEMY_SIZES.scout;
      result.push([kind, kinds[i][1], size[0], size[1]]);
    }
    const bossSize = ENEMY_SIZES.boss;
    result.push(['boss', 'enemy-boss', bossSize[0], bossSize[1]]);
    // Miniboss + wing pods reuse the boss atlas but at their OWN sim sizes. The old
    // single shared 300x210 region drew every pod as a full boss-sized phantom ship —
    // ~2 extra boss-sprites of alpha overdraw per frame during EVERY boss fight (a big
    // slice of the "fps under 20 when the boss arrives" bug) and visually wrong.
    result.push(['miniboss', 'enemy-boss', 150, 120]);
    result.push(['bossTurret', 'enemy-boss', 64, 56]);
    return result;
  }

  private playerPool?: Hs2dSpritePool<unknown>;
  // Index of the wingman-drone region inside playerRegions (-1 when the art is missing).
  private wingmanRegionIndex = -1;
  private starPool?: Hs2dSpritePool<unknown>;
  private starRegions: GameRegionSource[] = [];
  private readonly starX: number[] = [];
  private readonly starY: number[] = [];
  private readonly starSpeed: number[] = [];
  // Scrolling backdrop: a cached screen-space layer, intentionally outside the
  // foreground sprite compositor so entity projection/render stays bounded.
  private backdropLayer?: HosanaptorBackdropLayer;
  private lastDeltaMs = 16;

  // Engine-exhaust flame drawn under the player ship. Hs2dSprite has no per-instance
  // scale, so length wobble is precomputed as height variants for each flame frame.
  // Runtime work is only choosing an existing region and moving the two nozzle sprites.
  private flamePool?: Hs2dSpritePool<unknown>;
  private flameRegions: GameRegionSource[] = [];
  // Flame width matches the original (player.width * 0.22). Heights span the sine
  // wobble band, sampled into FLAME_HEIGHT_VARIANTS steps.
  private readonly flameWidth = Math.max(1, Math.round(PLAYER_SIZE[0] * 0.22));


  // Loadout art keys, ordered to match playerVariantIndex() below.
  private static readonly PLAYER_VARIANT_KEYS = [
    'player-base',
    'player-turrets',
    'player-shield',
    'player-shield-turrets',
    'player-heavy',
    'player-engine',
    'player-laser',
    'player-full',
  ];

  private buildPlayerPool(layer: Hs2dSpriteLayer, gate: Hs2dAssetGate): void {
    const base = gate.getBitmap('player-base');
    if (!base) {
      this.setLoadingStatus('hosanaptor player art missing');
      return;
    }
    // One region per loadout variant; a missing variant falls back to the base ship so
    // the player always renders.
    const keys = HosanaptorLevelScene.PLAYER_VARIANT_KEYS;
    this.playerRegions = [];
    for (let i = 0; i < keys.length; i++) {
      const bmp = gate.getBitmap(keys[i]) ?? base;
      this.playerRegions.push(this.scaledRegion(bmp, PLAYER_SIZE[0], PLAYER_SIZE[1]));
    }
    // Escort drone region rides in the same pool (sprite 1) so player + wingman share
    // one batch. Missing art just means the drone stays hidden — never a build failure.
    this.wingmanRegionIndex = -1;
    const wingmanBmp = gate.getBitmap('wingman');
    if (wingmanBmp) {
      this.wingmanRegionIndex = this.playerRegions.length;
      this.playerRegions.push(this.scaledRegion(wingmanBmp, WINGMAN_SPRITE_SIZE[0], WINGMAN_SPRITE_SIZE[1]));
    }
    this.playerPool = new Hs2dSpritePool<unknown>({
      id: 'hosanaptor:player',
      compositor: layer.getCompositor(),
      regions: this.playerRegions,
      size: PLAYER_POOL_SIZE,
      anchor: { x: 0, y: 0 },
      zIndex: PLAYER_Z,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    this.ensureDirectPoolIndices(PLAYER_POOL_SIZE);
    this.buildFlamePool(layer, gate);
  }

  private ensureDirectPoolIndices(size: number): void {
    for (let i = this.directPoolIndices.length; i < size; i++) {
      this.directPoolIndices[i] = i;
    }
  }

  private isRokuPerformanceMode(): boolean {
    return this.context.targetProfile === 'roku';
  }

  private buildEnemyHealthBars(layer: Hs2dSpriteLayer): void {
    const trackBitmap = this.createSolidBitmap(ENEMY_HEALTH_BAR_WIDTH, ENEMY_HEALTH_BAR_HEIGHT, 0x0f172acc);
    if (!trackBitmap) return;
    this.scaledBitmaps.push(trackBitmap);
    this.enemyHealthTrackRegions = [this.fullRegion(trackBitmap)];
    this.enemyHealthFillRegions = [];
    for (let w = 1; w <= ENEMY_HEALTH_BAR_WIDTH; w++) {
      const fillBitmap = this.createSolidBitmap(w, ENEMY_HEALTH_BAR_HEIGHT, 0x6ee7b7ff);
      if (fillBitmap) {
        this.scaledBitmaps.push(fillBitmap);
        this.enemyHealthFillRegions.push(this.fullRegion(fillBitmap));
      }
    }
    if (this.enemyHealthFillRegions.length < 1) {
      this.enemyHealthTrackRegions = [];
      return;
    }
    this.enemyHealthTrackPool = new Hs2dSpritePool<unknown>({
      id: 'hosanaptor:enemy-health-track',
      compositor: layer.getCompositor(),
      regions: this.enemyHealthTrackRegions,
      size: this.healthBarPoolCap,
      anchor: { x: 0, y: 0 },
      zIndex: ENEMY_HEALTH_BAR_Z,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    this.enemyHealthFillPool = new Hs2dSpritePool<unknown>({
      id: 'hosanaptor:enemy-health-fill',
      compositor: layer.getCompositor(),
      regions: this.enemyHealthFillRegions,
      size: this.healthBarPoolCap,
      anchor: { x: 0, y: 0 },
      zIndex: ENEMY_HEALTH_BAR_Z + 1,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    this.ensureDirectPoolIndices(this.healthBarPoolCap);
  }

  // Engine exhaust: every configured flame frame is pre-scaled into height variants.
  // The flat regions array is [frame * FLAME_HEIGHT_VARIANTS + variant]. The two-sprite
  // pool remains fixed-size; the right nozzle is phase-offset at sync time.
  private buildFlamePool(layer: Hs2dSpriteLayer, gate: Hs2dAssetGate): void {
    const frames: GameBitmapSource[] = [];
    for (let f = 0; f < HOSANAPTOR_ASSETS.fx.flames.length; f++) {
      const bitmap = gate.getBitmap('fx-flame-' + f);
      if (bitmap) frames.push(bitmap);
    }
    if (frames.length < 2) {
      return; // flame is decorative; absence must not block the world build
    }
    // Shorter exhaust so it reads as a flame, not a long icicle (was 0.62 → too long below the
    // hull). Height band ~0.42 +/- 0.07 of the ship height, sampled across the variants.
    const baseH = PLAYER_SIZE[1] * 0.42;
    const ampH = PLAYER_SIZE[1] * 0.07;
    const regions: GameRegionSource[] = [];
    for (let f = 0; f < frames.length; f++) {
      for (let v = 0; v < FLAME_HEIGHT_VARIANTS; v++) {
        // Map variant index 0..N-1 across the wobble band [-amp, +amp].
        const t = FLAME_HEIGHT_VARIANTS > 1 ? v / (FLAME_HEIGHT_VARIANTS - 1) : 0.5;
        const h = Math.max(1, Math.round(baseH + ampH * (2 * t - 1)));
        regions.push(this.scaledRegion(frames[f], this.flameWidth, h));
      }
    }
    this.flameRegions = regions;
    this.flamePool = new Hs2dSpritePool<unknown>({
      id: 'hosanaptor:flames',
      compositor: layer.getCompositor(),
      regions: this.flameRegions,
      size: 2,
      anchor: { x: 0, y: 0 },
      zIndex: FLAME_Z,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    this.ensureDirectPoolIndices(2);
  }

  private buildGroup(
    layer: Hs2dSpriteLayer,
    id: string,
    size: number,
    zIndex: number,
    gate: Hs2dAssetGate,
    kinds: Array<[string, string, number, number]>,
    indexMap: Record<string, number>,
    regions: GameRegionSource[]
  ): HosanaptorEntityGroup | undefined {
    for (let i = 0; i < kinds.length; i++) {
      const kind = kinds[i][0];
      const gateKey = kinds[i][1];
      const bitmap = gate.getBitmap(gateKey);
      if (!bitmap) {
        this.setLoadingStatus('hosanaptor missing art: ' + gateKey);
        return undefined;
      }
      indexMap[kind] = regions.length;
      // Pre-scale the source art to the snapshot's intended on-screen size for this kind
      // (see scaledRegion). Sizes are fixed per kind in the sim (getEnemySize, projectile
      // widths, pickup spawn sizes), so one scaled region per kind is exact and stable.
      regions.push(this.scaledRegion(bitmap, kinds[i][2], kinds[i][3]));
    }
    const pool = new Hs2dSpritePool<unknown>({
      id,
      compositor: layer.getCompositor(),
      regions,
      size,
      anchor: { x: 0, y: 0 },
      zIndex,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    this.ensureDirectPoolIndices(size);
    return { pool, size, used: 0 };
  }

  private fullRegion(bitmap: GameBitmapSource): GameRegionSource {
    // @ts-expect-error - roRegion accepts bitmap region args; shared overload is narrower.
    return CreateObject<GameRegionSource>('roRegion', bitmap, 0, 0, bitmap.GetWidth(), bitmap.GetHeight());
  }

  // Scaled offscreen bitmaps minted by scaledRegion(); held so a reference survives for
  // the life of the world (the regions point into them), then dropped wholesale on
  // teardown/dispose so the device texture pool releases them (records replaced, never
  // key-deleted — same rationale as the dispose() comment).
  private scaledBitmaps: GameBitmapSource[] = [];

  // Build a region sized to the snapshot's intended on-screen (w,h) for an entity kind.
  // The source art bitmaps are authored at large native resolutions; the pooled
  // compositor sprite blits a region 1:1 (no per-sprite destination size — see
  // Hs2dSprite), so without this every sprite drew at native pixels: the player ship
  // rendered ~3x oversized ("zoomed") and projectiles drew as full-size bitmaps clustered
  // at the muzzle instead of small bolts streaming up. The original immediate-mode
  // controller solved the same problem with getPrescaledBitmap (DrawScaledObject into a
  // w×h offscreen bitmap); this is the pooled equivalent, minted ONCE at build time
  // (never per-frame), so the entity-draw count stays zero and the frame budget is safe.
  private scaledRegion(bitmap: GameBitmapSource, width: number, height: number): GameRegionSource {
    const w = this.toCompositorSize(width);
    const h = this.toCompositorSize(height);
    if (bitmap.GetWidth() === w && bitmap.GetHeight() === h) {
      return this.fullRegion(bitmap);
    }
    let target: GameBitmapSource | undefined;
    try {
      // roBitmap accepts a { width, height, AlphaEnable } descriptor for a blank surface;
      // DrawScaledObject blits the source into it at the target size. Call CreateObject
      // DIRECTLY (native funcs must not go through a closure/variadic path on device).
      // @ts-expect-error - roBitmap accepts a descriptor object; shared overload is narrower.
      target = CreateObject<GameBitmapSource>('roBitmap', { width: w, height: h, AlphaEnable: true });
    } catch {
      target = undefined;
    }
    if (!target) {
      // Could not mint a surface — fall back to the native-size region (oversized, but
      // visible) rather than dropping the sprite entirely.
      return this.fullRegion(bitmap);
    }
    const scalable = target as unknown as { DrawScaledObject(x: number, y: number, sx: number, sy: number, src: GameBitmapSource): boolean };
    let drew = false;
    try {
      drew = scalable.DrawScaledObject(0, 0, w / bitmap.GetWidth(), h / bitmap.GetHeight(), bitmap) === true;
    } catch {
      drew = false;
    }
    if (!drew) {
      return this.fullRegion(bitmap);
    }
    // Flush queued draws before the region reads the surface (Finish detected by CALLING
    // inside try/catch — never probe the member as a value on a native roBitmap).
    const flushable = target as unknown as { Finish(): void };
    try {
      flushable.Finish();
    } catch {
      /* web bitmaps have no Finish — flush is a no-op there */
    }
    this.scaledBitmaps.push(target);
    return this.fullRegion(target);
  }

  // Bake the SINGLE combined scrolling field tile — base art + nebula composited together
  // into ONE tile that is screenWidth x (screenHeight*2). The content is drawn TWICE
  // stacked (oy = 0 and oy = screenHeight); the single 2x-height sprite always fully
  // covers the screen across the whole wrap range. Stacking identical copies still shows
  // a HARD JOINT at row screenHeight (image bottom meets image top — the art is not
  // vertically tileable), so the theme's seam-wisp haze band is baked centered on the
  // joint to hide it.
  //
  // This replaces the prior FOUR scrolling layers (base + nebula + far/near stars), each of
  // which minted its own ~16.6MB doubled tile + ~8.3MB compositor surface (~99MB total) and
  // exhausted the Express 4K texture pool. One tile + one surface ~ 25MB.
  //
  // Per stacked copy we draw, in order: (a) the base art (DrawObject 1:1 if already screen-
  // sized, else DrawScaledObject to screen), (b) the nebula scaled to screen on top (its
  // alpha overlays). Stars are intentionally not baked here: they became static square
  // artifacts on Roku and are handled by a small animated sprite pool. Minted ONCE at
  // build; held in scaledBitmaps so its texture survives the world's life and is dropped
  // on teardown. Returns undefined on any failure.
  private createScrollingFieldTile(background: GameBitmapSource, nebula: GameBitmapSource, seamWisp: GameBitmapSource | undefined, width?: number, height?: number): GameBitmapSource | undefined {
    const w = Math.max(1, Math.floor(width ?? this.compositorWidth));
    const h = Math.max(1, Math.floor(height ?? this.compositorHeight));
    // Doubled tile (~16.6MB) so the backdrop layer can crop one screen-height roRegion
    // each frame instead of issuing two full-screen bitmap draws.
    const tileH = h * 2;
    let bw = 0;
    let bh = 0;
    let nw = 0;
    let nh = 0;
    try {
      bw = background.GetWidth();
      bh = background.GetHeight();
      nw = nebula.GetWidth();
      nh = nebula.GetHeight();
    } catch {
      bw = 0;
    }
    if (bw <= 0 || bh <= 0 || nw <= 0 || nh <= 0) {
      return undefined;
    }
    let target: GameBitmapSource | undefined;
    try {
      // @ts-expect-error - roBitmap accepts a descriptor object; shared overload is narrower.
      target = CreateObject<GameBitmapSource>('roBitmap', { width: w, height: tileH, AlphaEnable: true });
    } catch {
      target = undefined;
    }
    if (!target) {
      return undefined;
    }
    const drawable = target as unknown as {
      DrawObject(x: number, y: number, src: GameBitmapSource): boolean;
      DrawScaledObject(x: number, y: number, sx: number, sy: number, src: GameBitmapSource): boolean;
      DrawRect(x: number, y: number, width: number, height: number, color: number): boolean;
    };
    let drew = false;
    try {
      // Two identical copies stacked. Each copy: base (1:1 if screen-sized else scaled)
      // -> nebula scaled on top. The image bottom meeting the image top at the joint is
      // a hard visible seam ("two backgrounds combining"), so the theme's seam-wisp haze
      // band is baked centered on the joint below to hide it.
      let ok = true;
      const oys = [0, h];
      for (let i = 0; i < oys.length; i++) {
        const oy = oys[i];
        if (bw === w && bh === h) {
          ok = drawable.DrawObject(0, oy, background) === true && ok;
        } else {
          ok = drawable.DrawScaledObject(0, oy, w / bw, h / bh, background) === true && ok;
        }
        ok = drawable.DrawScaledObject(0, oy, w / nw, h / nh, nebula) === true && ok;
      }
      // Seam cover: the crop window [sourceY, sourceY+h) only ever exposes the one
      // joint at tile row h, so a single band centered there hides every wrap frame.
      // Best-effort — a missing/failed wisp leaves the seam but never fails the tile.
      if (seamWisp) {
        let ww = 0;
        let wh = 0;
        try {
          ww = seamWisp.GetWidth();
          wh = seamWisp.GetHeight();
        } catch {
          ww = 0;
        }
        if (ww > 0 && wh > 0) {
          const wispScale = w / ww;
          const drawnH = wh * wispScale;
          drawable.DrawScaledObject(0, Math.floor(h - drawnH / 2), wispScale, wispScale, seamWisp);
        }
      }
      drew = ok;
    } catch {
      drew = false;
    }
    if (!drew) {
      return undefined;
    }
    const flushable = target as unknown as { Finish(): void };
    try {
      flushable.Finish();
    } catch {
      /* web bitmaps have no Finish */
    }
    this.scaledBitmaps.push(target);
    return target;
  }

  // Build the particle atlas regions from the real fx art loaded in the gate. Returns
  // empty if the optional native atlas surface cannot be minted.
  private buildParticleRegions(gate: Hs2dAssetGate): GameRegionSource[] {
    const explosions: GameBitmapSource[] = [];
    for (let e = 0; e < HOSANAPTOR_ASSETS.explosions.length; e++) {
      const bitmap = gate.getBitmap('explosion-' + e);
      if (bitmap) explosions.push(bitmap);
    }
    const hitSpark = gate.getBitmap('fx-hit-spark');
    const flames: GameBitmapSource[] = [];
    for (let f = 0; f < HOSANAPTOR_ASSETS.fx.flames.length; f++) {
      const flame = gate.getBitmap('fx-flame-' + f);
      if (flame) flames.push(flame);
    }
    return createHosanaptorParticleRegions({ explosions, hitSpark, flames }, this.logicalToCompositorScale);
  }

  // Roku performance mode skips the general particle layer, but hit feedback still
  // needs to exist. These tiny fixed pools render only the sim's bounded active
  // explosions and impact sparks with real art from the asset gate.
  private buildDirectFxPools(layer: Hs2dSpriteLayer, gate: Hs2dAssetGate): void {
    this.explosionFxRegions = [];
    for (let e = 0; e < HOSANAPTOR_ASSETS.explosions.length; e++) {
      const bitmap = gate.getBitmap('explosion-' + e);
      if (bitmap) {
        this.explosionFxRegions.push(this.scaledRegion(bitmap, 120, 120));
      }
    }
    if (this.explosionFxRegions.length > 0) {
      const pool = new Hs2dSpritePool<unknown>({
        id: 'hosanaptor:explosion-fx',
        compositor: layer.getCompositor(),
        regions: this.explosionFxRegions,
        size: this.explosionFxPoolCap,
        anchor: { x: 0, y: 0 },
        zIndex: IMPACT_FX_Z,
        offscreenX: OFFSCREEN,
        offscreenY: OFFSCREEN,
      });
      this.ensureDirectPoolIndices(this.explosionFxPoolCap);
      this.explosionFxGroup = { pool, size: this.explosionFxPoolCap, used: 0 };
    } else {
      this.explosionFxGroup = undefined;
    }

    this.impactSparkRegions = [];
    this.impactSparkRegionIndex = {};
    const hitSpark = gate.getBitmap('fx-hit-spark');
    if (hitSpark) {
      for (let i = 0; i < IMPACT_SPARK_SIZES.length; i++) {
        const size = IMPACT_SPARK_SIZES[i];
        this.impactSparkRegionIndex[String(size)] = this.impactSparkRegions.length;
        this.impactSparkRegions.push(this.scaledRegion(hitSpark, size, size));
      }
    }
    if (this.impactSparkRegions.length > 0) {
      const pool = new Hs2dSpritePool<unknown>({
        id: 'hosanaptor:impact-sparks',
        compositor: layer.getCompositor(),
        regions: this.impactSparkRegions,
        size: this.impactSparkPoolCap,
        anchor: { x: 0, y: 0 },
        zIndex: IMPACT_FX_Z + 1,
        offscreenX: OFFSCREEN,
        offscreenY: OFFSCREEN,
      });
      this.ensureDirectPoolIndices(this.impactSparkPoolCap);
      this.impactSparkGroup = { pool, size: this.impactSparkPoolCap, used: 0 };
    } else {
      this.impactSparkGroup = undefined;
    }
  }

  // Create a solid-color bitmap once for an overlay rect (panel/dim/highlight/bar).
  // Created at build time only; never minted per-frame. AlphaEnable so translucent
  // dims/panels composite over the gameplay field.
  private createSolidBitmap(width: number, height: number, color: number): GameBitmapSource | undefined {
    const w = this.toCompositorSize(width);
    const h = this.toCompositorSize(height);
    let bitmap: GameBitmapSource | undefined;
    try {
      // The shared CreateObject overload types the roBitmap arg as a uri string; the
      // platform also accepts a { width, height, AlphaEnable } descriptor for a blank
      // surface. Call CreateObject DIRECTLY (native functions must not be invoked
      // through a closure/variadic path on device).
      // @ts-expect-error - roBitmap accepts a descriptor object; shared overload is narrower.
      bitmap = CreateObject<GameBitmapSource>('roBitmap', { width: w, height: h, AlphaEnable: true });
    } catch {
      bitmap = undefined;
    }
    if (!bitmap) return undefined;
    bitmap.Clear(color);
    // Flush a freshly-painted offscreen bitmap before it is read as a region source
    // (queued draws may not appear in a region read until Finish on device).
    // Feature-detect Finish by CALLING it inside try/catch — NEVER by reading the
    // member as a value (`if (flushable.Finish)` throws runtime error &h02 on device:
    // probing an absent member on a native roBitmap crashes the interpreter; this is
    // what froze buildWorld → permanent "Loading...").
    const flushable = bitmap as unknown as { Finish(): void };
    try {
      flushable.Finish();
    } catch {
      /* web bitmaps (and any surface without Finish) — flush is a no-op there */
    }
    return bitmap;
  }

  protected override handleInputs(inputs: GameInput[]): boolean {
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (this.routeStateInput(input)) {
        return true;
      }
    }
    return false;
  }

  // Route one remote input to the sim based on the current run state. Returns true to
  // consume the frame's update (state transitions / menu nav freeze the field).
  private routeStateInput(input: GameInput): boolean {
    const state = this.snapshot.state;
    if (input.isButton('back') && !input.release) {
      // Back ALWAYS leads to the Hosanaptor menu (never the games launcher): quit the
      // run (autosaved/resumable via sim.returnToMenu) and swap to the menu scene.
      // Pausing lives on the Play button (routePlayingInput) — Back-in-pause used to
      // mean Resume, so hammering Back bounced pause<->play and a stray press could
      // fall through to the launcher instead of this game's menu.
      if (state === 'playing' || state === 'results' || state === 'dead' || state === 'won' || state === 'shop' || state === 'levelClear') {
        this.sim.returnToMenu();
      }
      this.toMenuScene();
      return true;
    }
    if (state === 'playing') {
      return this.routePlayingInput(input);
    }
    if (state === 'shop') {
      return this.routeShopInput(input);
    }
    if ((state === 'dead' || state === 'won') && input.isButton('ok') && !input.release) {
      if (state === 'dead' && this.sim.canContinue()) {
        this.sim.useContinue();
      } else if (state === 'dead') {
        this.sim.skipToResults();
        this.returnDeadResultsToMenu();
      } else {
        this.sim.skipToResults();
      }
      return true;
    }
    if (state === 'results' && input.isButton('ok') && !input.release) {
      this.sim.returnToMenu();
      this.toMenuScene();
      return true;
    }
    // Frozen states (levelClear auto-advances on the sim timer; shop handled above):
    // swallow remaining input so directional keys never leak to the field.
    return true;
  }

  private routePlayingInput(input: GameInput): boolean {
    if (this.isReady && input.isButton('play') && !input.release) {
      this.pushPauseScene();
      return true;
    }
    if (input.isButton('left') || input.isButton('right') || input.isButton('up') || input.isButton('down')) {
      // Faithful port of the original controller's setMovementDirection: a fresh press
      // is held for a minimum tap window (deferring release), and a REMOTE tap runs at
      // half speed for that window so a discrete click steps a small, precise amount
      // instead of the inertial coasting slide the naive `input.dir = !release` produced.
      this.setMovementDirection(input.button, !input.release, input.deviceType === 'remote');
    } else if (input.isButton('ok')) {
      // OK does NOT gate auto-fire — the guns fire automatically the whole run
      // (input.fire stays true). OK drives two gestures off the SAME button:
      //   - a quick DOUBLE-TAP (two presses within DOUBLE_TAP_NUKE_MS) drops a nuke, and
      //   - a sustained HOLD (past CHARGE_HOLD_ARM_MS) arms the charge shot.
      // The previous code set input.fire = !input.release, so the first OK release turned
      // auto-fire OFF — that was the "doesn't fire automatically" regression.
      if (input.release) {
        this.okDownAtMs = -1;
      } else if (!input.held) {
        // Fresh OK press. Detect a double-tap against the previous press first; the sim's
        // triggerNuke() is a no-op (returns false) when no nuke is owned or no enemy is in
        // the viewport, so a stray double-tap is harmless.
        if (this.lastOkPressMs >= 0 && this.inputClockMs - this.lastOkPressMs <= DOUBLE_TAP_NUKE_MS) {
          this.sim.triggerNuke();
          // Consume the pair so a third quick press doesn't immediately re-trigger.
          this.lastOkPressMs = -1;
        } else {
          this.lastOkPressMs = this.inputClockMs;
        }
        this.okDownAtMs = this.inputClockMs;
      }
    }
    return false;
  }

  // Faithful port of the reference controller's setMovementDirection. `direction` is one
  // of left/right/up/down. Field access is via an explicit switch (NOT computed-key
  // object access) so the transpiler emits direct member reads on device.
  private setMovementDirection(direction: string, pressed: boolean, isRemote: boolean): void {
    if (pressed) {
      // IR remotes deliver a HOLD as the same press event repeated every ~100ms. Only a
      // FRESH press (direction not already active) arms the tap window and the remote
      // half-speed scale; repeats merely keep the direction alive (cancel any pending
      // release). Re-arming on every repeat made holds surge in phases (the half-speed
      // window expired and was re-armed between repeats) instead of flying continuously.
      const wasActive = this.getInputDir(direction);
      this.setInputDir(direction, true);
      this.setPendingReleaseAt(direction, 0);
      if (!wasActive) {
        const minTapMs = isRemote ? this.minRemoteDirectionalTapMs : this.minDirectionalTapMs;
        this.setMinPressUntil(direction, this.inputClockMs + minTapMs);
        if (isRemote) {
          this.input.movementScale = this.remoteDirectionalTapScale;
          this.remoteDirectionalScaleUntil = this.inputClockMs + this.remoteTapFullSpeedAfterMs;
        }
      }
      const opposite = this.oppositeDirection(direction);
      if (opposite !== undefined) {
        this.setInputDir(opposite, false);
        this.setPendingReleaseAt(opposite, 0);
      }
      return;
    }
    // Release: if the min-tap window has not elapsed, DEFER the release so the press
    // is held long enough for velocity to build (and the bank frame to trigger).
    const releaseAt = this.getMinPressUntil(direction);
    if (releaseAt > this.inputClockMs) {
      this.setPendingReleaseAt(direction, releaseAt);
      return;
    }
    this.setInputDir(direction, false);
    this.setPendingReleaseAt(direction, 0);
    if (!this.hasDirectionalInput()) {
      this.input.movementScale = undefined;
      this.remoteDirectionalScaleUntil = 0;
    }
  }

  // Per-frame: apply any deferred directional releases whose min-tap window has elapsed.
  // Called in onUpdate BEFORE sim.tick so the release takes effect on the same tick.
  private expirePendingDirectionalReleases(): void {
    this.expirePendingDirectionalRelease('left');
    this.expirePendingDirectionalRelease('right');
    this.expirePendingDirectionalRelease('up');
    this.expirePendingDirectionalRelease('down');
  }

  private expirePendingDirectionalRelease(direction: string): void {
    const releaseAt = this.getPendingReleaseAt(direction);
    if (releaseAt > 0 && releaseAt <= this.inputClockMs) {
      this.setInputDir(direction, false);
      this.setPendingReleaseAt(direction, 0);
      if (!this.hasDirectionalInput()) {
        this.input.movementScale = undefined;
        this.remoteDirectionalScaleUntil = 0;
      }
    }
  }

  // Per-frame: clear the remote half-speed scale once its window expires — a press held
  // past remoteTapFullSpeedAfterMs is a fly, not a tap, and runs at full speed (IR
  // repeat presses do not re-arm the window; see setMovementDirection).
  private expireRemoteDirectionalScale(): void {
    if (this.remoteDirectionalScaleUntil > 0 && this.remoteDirectionalScaleUntil <= this.inputClockMs) {
      this.input.movementScale = undefined;
      this.remoteDirectionalScaleUntil = 0;
    }
  }

  private clearDirectionalInput(): void {
    this.input.left = false;
    this.input.right = false;
    this.input.up = false;
    this.input.down = false;
    this.input.movementScale = undefined;
    this.remoteDirectionalScaleUntil = 0;
    this.minLeftPressUntil = 0;
    this.minRightPressUntil = 0;
    this.minUpPressUntil = 0;
    this.minDownPressUntil = 0;
    this.pendingLeftReleaseAt = 0;
    this.pendingRightReleaseAt = 0;
    this.pendingUpReleaseAt = 0;
    this.pendingDownReleaseAt = 0;
  }

  private hasDirectionalInput(): boolean {
    return this.input.left || this.input.right || this.input.up || this.input.down;
  }

  private oppositeDirection(direction: string): string | undefined {
    if (direction === 'left') return 'right';
    if (direction === 'right') return 'left';
    if (direction === 'up') return 'down';
    if (direction === 'down') return 'up';
    return undefined;
  }

  // Explicit-switch field accessors (transpiler-safe; no computed-key object access).
  private setInputDir(direction: string, value: boolean): void {
    if (direction === 'left') this.input.left = value;
    else if (direction === 'right') this.input.right = value;
    else if (direction === 'up') this.input.up = value;
    else if (direction === 'down') this.input.down = value;
  }

  private getInputDir(direction: string): boolean {
    if (direction === 'left') return this.input.left;
    if (direction === 'right') return this.input.right;
    if (direction === 'up') return this.input.up;
    if (direction === 'down') return this.input.down;
    return false;
  }

  private setMinPressUntil(direction: string, value: number): void {
    if (direction === 'left') this.minLeftPressUntil = value;
    else if (direction === 'right') this.minRightPressUntil = value;
    else if (direction === 'up') this.minUpPressUntil = value;
    else if (direction === 'down') this.minDownPressUntil = value;
  }

  private getMinPressUntil(direction: string): number {
    if (direction === 'left') return this.minLeftPressUntil;
    if (direction === 'right') return this.minRightPressUntil;
    if (direction === 'up') return this.minUpPressUntil;
    if (direction === 'down') return this.minDownPressUntil;
    return 0;
  }

  private setPendingReleaseAt(direction: string, value: number): void {
    if (direction === 'left') this.pendingLeftReleaseAt = value;
    else if (direction === 'right') this.pendingRightReleaseAt = value;
    else if (direction === 'up') this.pendingUpReleaseAt = value;
    else if (direction === 'down') this.pendingDownReleaseAt = value;
  }

  private getPendingReleaseAt(direction: string): number {
    if (direction === 'left') return this.pendingLeftReleaseAt;
    if (direction === 'right') return this.pendingRightReleaseAt;
    if (direction === 'up') return this.pendingUpReleaseAt;
    if (direction === 'down') return this.pendingDownReleaseAt;
    return 0;
  }

  private routeShopInput(input: GameInput): boolean {
    if (input.release) return true;
    if (input.isButton('up')) {
      this.sim.moveShopCursor(-1);
    } else if (input.isButton('down')) {
      this.sim.moveShopCursor(1);
    } else if (input.isButton('ok')) {
      this.sim.confirmShopSelection();
    }
    return true;
  }

  // Advance the input clock at the TOP of the frame, BEFORE handleInputs routes input
  // (reference update order: inputClockMs += deltaMs is the first statement, so
  // setMovementDirection and expireRemoteDirectionalScale both see the SAME post-increment
  // clock — the remote half-speed scale then lasts exactly one tick, not zero). The base
  // owns the loop; we only bump the clock then delegate.
  override update(deltaMs: number, inputs: GameInput[]): void {
    this.inputClockMs += deltaMs;
    super.update(deltaMs, inputs);
  }

  protected override onUpdate(deltaMs: number, _inputs: GameInput[]): void {
    this.session.ensureAudioResources(this.context);
    // A direction press queued by the menu/scene transition must never become a
    // permanent held direction. Ignore movement during the first few ready frames and
    // reset every associated tap/release timer, then accept normal input immediately.
    if (this.startupDirectionGuardMs > 0) {
      this.clearDirectionalInput();
      this.startupDirectionGuardMs = Math.max(0, this.startupDirectionGuardMs - deltaMs);
    }
    // Apply deferred directional releases + expire the remote half-speed scale BEFORE
    // ticking the sim, so a short remote tap's release and its small movementScale take
    // effect on this frame (reference per-frame expiry; the inertia-overshoot fix).
    this.expirePendingDirectionalReleases();
    this.expireRemoteDirectionalScale();
    this.lastDeltaMs = deltaMs;
    // Drive the base fps counter (Hs2dLevelScene.updateStats divides frameCount by the
    // 1s window; the base never increments it — each game does). Fixes the HUD 'FPS 0'.
    this.frameCount++;
    // Arm the charge shot once OK has been held past the threshold while playing (mirrors
    // the original controller). input.fire stays true the whole run (auto-fire).
    this.input.chargePressed =
      this.okDownAtMs >= 0 &&
      this.inputClockMs - this.okDownAtMs >= CHARGE_HOLD_ARM_MS &&
      this.snapshot.state === 'playing';
    this.playerHitVisualShakeMs = Math.max(0, this.playerHitVisualShakeMs - deltaMs);
    this.snapshot = this.sim.tick(deltaMs, this.input, this.renderWidth, this.renderHeight);
    this.updatePlayerHitShakeTracking();
    if (this.snapshot.state === 'results' && this.snapshot.results?.outcome === 'dead') {
      this.returnDeadResultsToMenu();
      return;
    }
    if (this.snapshot.state === 'menu') {
      // Dev runs end by flipping the sim straight back to 'menu' (completeDevRunToMenu)
      // — nothing consumed takeDevRunCompleted, so the scene kept rendering a dead,
      // input-less field (bug: "stuck black screen after a run ends"). Hand control
      // back to the menu scene.
      this.sim.takeDevRunCompleted();
      this.toMenuScene();
      return;
    }
    // Backdrop scrolling is handled by syncBackdrop(snapshot.scrollY) in updateSceneSprites
    // on a fixed screen-space layer, so camera shake never shifts the field.
    // Advance the particle system every frame so emitted explosion/spark particles age,
    // move, and EXPIRE. Without this drive call the world.update() projection never
    // touches the particle layer, so emitted particles stay drawable forever and freeze
    // as a static atlas grid (cyan crosses + orange squares) at the emit point — the HR6
    // cyan-grid bug. emitForEmitter still runs in syncParticles (the emit pass); this is
    // the integrate/expire pass. No rocket emitters here, so an empty emitter list.
    if (this.particleLayer && this.world) {
      this.particleLayer.update(deltaMs, HOSANAPTOR_NO_EMITTERS, this.world.camera);
    }
    // Per-level art rebuild: when the sim has advanced past the built level AND we are
    // in a transition state (the field is frozen so the re-decode hitch is hidden),
    // tear down + flush + rebuild the world for the new level's art.
    this.maybeRebuildForLevel();
    // Drain queued sfx (capped at 2/frame inside playAll) and reconcile music.
    const sfx: HosanaptorSfxId[] = this.snapshot.sfxEvents;
    if (sfx.length > 0) {
      this.audio.playAll(sfx);
    }
    this.reconcileMusic();
    this.audio.update(deltaMs);
    this.session.persist();
  }

  // Detect a level change while frozen (shop/levelClear) and schedule a world rebuild
  // so the next playing frame opens on the new level's art. The flush frees the prior
  // level's background/nebulae/atlases (Roku texture pool).
  private maybeRebuildForLevel(): void {
    const level = this.snapshot.level;
    if (level === this.builtLevel) return;
    const state = this.snapshot.state;
    // Rebuild during the frozen transition states (or once playing resumes on the new
    // level — the gate poll covers a one-frame loading beat if needed).
    if (state === 'shop' || state === 'levelClear' || state === 'playing') {
      this.teardownWorldForRebuild();
      this.builtLevel = level;
      // Leave assetGate undefined: ensureGate() rebuilds it for the new level on the
      // next buildWorld frame (the bundle is already 'ready', so it rebuilds at once).
    }
  }

  // Dispose the world + flush decoded bitmaps, then reset every pool/region reference
  // so buildWorld re-mints them for the new level. The base update() re-enters
  // buildWorld because this.world is now undefined.
  private teardownWorldForRebuild(): void {
    this.world?.dispose();
    this.world = undefined;
    this.bitmapCache.dispose();
    // Fresh cache so the new gate decodes into a clean record (old roBitmaps freed).
    this.bitmapCache = new GameBitmapCache();
    // Drop the old gate (it referenced the disposed cache); ensureGate() rebuilds it
    // against the fresh cache for the new level.
    this.assetGate = undefined;
    this.enemyGroup = undefined;
    this.playerProjectileGroup = undefined;
    this.enemyProjectileGroup = undefined;
    this.pickupGroup = undefined;
    this.playerPool = undefined;
    this.enemyHealthTrackPool = undefined;
    this.enemyHealthFillPool = undefined;
    this.enemyHealthTrackRegions = [];
    this.enemyHealthFillRegions = [];
    this.starPool = undefined;
    this.starRegions = [];
    this.flamePool = undefined;
    this.flameRegions = [];
    this.particleLayer = undefined;
    this.enemyRegionIndex = {};
    this.playerProjRegionIndex = {};
    this.enemyProjRegionIndex = {};
    this.pickupRegionIndex = {};
    this.impactSparkRegionIndex = {};
    this.enemyRegions = [];
    this.playerProjRegions = [];
    this.enemyProjRegions = [];
    this.pickupRegions = [];
    this.explosionFxRegions = [];
    this.impactSparkRegions = [];
    this.playerRegions = [];
    this.wingmanRegionIndex = -1;
    this.foregroundLayer = undefined;
    this.explosionFxGroup = undefined;
    this.impactSparkGroup = undefined;
    // Drop pre-scaled offscreen bitmaps so the prior level's textures release (record
    // replaced wholesale, never key-deleted — see scaledRegion / dispose notes).
    this.scaledBitmaps = [];
    // The backdrop layer + source belong to the disposed world; buildWorld re-mints them.
    this.backdropLayer = undefined;
    this.overlay.dispose();
    // HUD text cache keys (boss/shop rows) are owned by the disposed world's text
    // renderer; the new world brings a fresh one. Reset change-detection so HUD
    // re-bakes after the rebuild.
    this.hudScore = -1;
    this.hudCredits = -1;
    this.hudCombo = -1;
    this.hudMultiplier = -1;
    this.hudHp = -1;
    this.resetPlayerHitShakeTracking();
  }

  // Per-frame backdrop scroll advance in px, derived from the sim's WRAPPED scrollY so the
  // parallax freezes exactly when the sim does (pause/menu/shop) — reference consumeScrollDelta.
  // A small idle nudge keeps the field alive while the sim freezes scrollY on a transition.
  private reconcileMusic(): void {
    const bossLive = this.snapshot.bossMaxHp > 0 && this.snapshot.bossHp > 0;
    const want = this.snapshot.state === 'shop' ? 'shop' : musicForLevel(this.snapshot.level, bossLive);
    if (want !== this.currentMusic) {
      this.currentMusic = want;
      this.audio.playMusic(want);
    }
  }

  private startLevelMusic(level: number): void {
    this.currentMusic = musicForLevel(level, false);
    this.audio.playMusic(this.currentMusic);
  }

  protected override updateSceneSprites(): void {
    const world = this.world;
    if (!world) return;
    const snap = this.snapshot;
    let cameraX = 0;
    let cameraY = 0;
    const shakeMs = Math.max(snap.shakeMs, this.playerHitVisualShakeMs);
    if (!snap.reduceMotion && shakeMs > 0 && snap.state === 'playing') {
      const intensity = Math.min(1, shakeMs / 360);
      const mag = intensity * SHAKE_MAX_PX;
      const phase = Math.floor(this.inputClockMs / 34);
      cameraX = (phase % 2 === 0 ? -mag : mag);
      cameraY = (phase % 4 < 2 ? mag * 0.45 : -mag * 0.45);
    }
    this.cameraX = cameraX;
    this.cameraY = cameraY;
    this.worldUpdateOptions.x = 0;
    this.worldUpdateOptions.y = 0;
    // Scroll the backdrop in fixed screen space. Entities take the full X/Y jolt; the
    // backdrop rides the VERTICAL shake through its scroll offset (the scroll wraps, so
    // no edge gap is exposed). Without this the shake read as "missing" on device — the
    // backdrop/stars/HUD dominate the frame and an entity-only jolt is easy to miss.
    this.syncBackdrop(this.snapshot.scrollY + cameraY);
    const state: HosanaptorGameState = this.snapshot.state;
    // Shop/results freeze the field: hide all entity sprites so the overlay reads
    // clean. levelClear/dead/won keep the (frozen) field visible behind the overlay.
    const showField = state === 'playing' || state === 'levelClear' || state === 'dead' || state === 'won';
    // Place the overlay's pooled rects (progress bar / boss bar / dim / panels) before
    // world.update() so the engine projects them with the current camera this frame.
    this.overlay.syncRects(this.snapshot);
    // Update the engine-owned overlay pools and camera first. Hosanaptor gameplay
    // sprites are submitted directly to fixed pools after this so they use the final
    // camera shake without going through the extra logical-group remap pass.
    world.update(this.worldUpdateOptions);
    this.refreshGameplayCamera();
    if (showField) {
      this.syncPlayer();
      this.syncEnemies();
      this.syncEnemyHealthBars();
      this.syncProjectiles(this.playerProjectileGroup, this.snapshot.playerProjectiles, this.playerProjRegionIndex, true);
      this.syncProjectiles(this.enemyProjectileGroup, this.snapshot.enemyProjectiles, this.enemyProjRegionIndex, false);
      this.syncPickups();
      this.syncDirectFx();
      this.syncParticles();
    } else {
      this.hideField();
    }
    this.syncStars(showField, state === 'playing');
    // Direct Hosanaptor pools are not registered with the sprite layer, so their MoveTo/
    // SetRegion calls must explicitly dirty the compositor surface for this frame.
    this.foregroundLayer?.markDirty();
  }


  private refreshGameplayCamera(): void {
    const world = this.world;
    if (!world) return;
    const source = world.camera;
    this.gameplayCamera.x = this.cameraX;
    this.gameplayCamera.y = this.cameraY;
    this.gameplayCamera.viewportWidth = source.viewportWidth;
    this.gameplayCamera.viewportHeight = source.viewportHeight;
    this.gameplayCamera.scale = source.scale;
  }

  private resetPlayerHitShakeTracking(): void {
    this.lastPlayerHp = this.snapshot.player.hp;
    this.lastPlayerShield = this.snapshot.player.shield;
    this.playerHitVisualShakeMs = 0;
  }

  private updatePlayerHitShakeTracking(): void {
    const player = this.snapshot.player;
    if (this.snapshot.state === 'playing' && (player.hp < this.lastPlayerHp || player.shield < this.lastPlayerShield)) {
      this.playerHitVisualShakeMs = Math.max(this.playerHitVisualShakeMs, PLAYER_HIT_VISUAL_SHAKE_MS);
    }
    this.lastPlayerHp = player.hp;
    this.lastPlayerShield = player.shield;
  }

  private hideField(): void {
    this.hideNativePool(this.playerPool);
    this.hideNativePool(this.flamePool);
    this.hideGroup(this.enemyGroup);
    this.hideGroup(this.playerProjectileGroup);
    this.hideGroup(this.enemyProjectileGroup);
    this.hideGroup(this.pickupGroup);
    this.hideGroup(this.explosionFxGroup);
    this.hideGroup(this.impactSparkGroup);
    this.hideNativePool(this.enemyHealthTrackPool);
    this.hideNativePool(this.enemyHealthFillPool);
  }

  private hideNativePool(pool: Hs2dSpritePool<unknown> | undefined): void {
    if (!pool) return;
    pool.flushNativeBatch(this.emptyNativeBatch, this.emptyNativeBatch, this.emptyNativeBatch, 0, this.gameplayCamera);
  }

  private hideGroup(group: HosanaptorEntityGroup | undefined): void {
    if (!group) return;
    this.hideNativePool(group.pool);
    group.used = 0;
  }

  private buildStarPool(layer: Hs2dSpriteLayer): void {
    // Two rasterized sparkle variants for parallax depth: a bright 4-ray star and a
    // dim round speck. Generated per-pixel at build time (see createStarSparkBitmap)
    // — no bundle asset, so the CDN gate can never stall on them.
    const bright = this.createStarSparkBitmap(9, 1);
    const speck = this.createStarSparkBitmap(5, 0.55); // ('dim' is a BRS reserved word)
    if (!bright) return;
    this.starRegions = [this.fullRegion(bright)];
    if (speck) {
      this.starRegions.push(this.fullRegion(speck));
    }
    this.starPool = new Hs2dSpritePool<unknown>({
      id: 'hosanaptor:stars',
      compositor: layer.getCompositor(),
      regions: this.starRegions,
      size: this.starCount,
      anchor: { x: 0, y: 0 },
      zIndex: STAR_SPRITE_Z,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    this.ensureDirectPoolIndices(this.starCount);
    let state = 13577;
    for (let i = 0; i < this.starCount; i++) {
      state = (state * 48271) % 2147483647;
      this.starX[i] = state % this.renderWidth;
      state = (state * 48271) % 2147483647;
      this.starY[i] = state % this.renderHeight;
      state = (state * 48271) % 2147483647;
      this.starSpeed[i] = 0.55 + (state % 60) / 100;
      // Region is assigned ONCE per slot (every 3rd star is the bright sparkle, the
      // rest are dim specks); setCurrentBatch only moves sprites so it persists.
      if (this.starRegions.length > 1) {
        this.starPool.setTo(i, i % 3 === 0 ? 0 : 1, OFFSCREEN, OFFSCREEN);
      }
    }
  }

  // Rasterize a star sparkle into a small transparent bitmap, pixel by pixel: a soft
  // radial glow plus thin horizontal/vertical rays (classic 4-point star), with the
  // intensity encoded in per-pixel alpha so it composites cleanly over any backdrop.
  // Replaces the old flat 3x3 DrawRect speck ("rectangle stars"). Build-time only.
  private createStarSparkBitmap(size: number, brightness: number): GameBitmapSource | undefined {
    let bitmap: GameBitmapSource | undefined;
    try {
      // @ts-expect-error - roBitmap accepts a descriptor object; shared overload is narrower.
      bitmap = CreateObject<GameBitmapSource>('roBitmap', { width: size, height: size, AlphaEnable: true });
    } catch {
      bitmap = undefined;
    }
    if (!bitmap) return undefined;
    const surface = bitmap as unknown as { DrawRect(x: number, y: number, width: number, height: number, color: number): boolean };
    const center = (size - 1) / 2;
    try {
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const dx = x - center;
          const dy = y - center;
          const adx = dx < 0 ? -dx : dx;
          const ady = dy < 0 ? -dy : dy;
          const radius = Math.sqrt(dx * dx + dy * dy);
          // Soft round glow, quadratic falloff to the sprite edge.
          const glowLinear = Math.max(0, 1 - radius / (center + 0.5));
          const glow = glowLinear * glowLinear;
          // Thin rays: bright along one axis, fading with distance along the other.
          const rayH = Math.max(0, 1 - ady / 0.9) * Math.max(0, 1 - adx / (center + 0.6));
          const rayV = Math.max(0, 1 - adx / 0.9) * Math.max(0, 1 - ady / (center + 0.6));
          const intensity = Math.min(1, glow * 0.9 + (rayH + rayV) * 0.85) * brightness;
          const alpha = Math.round(intensity * 255);
          if (alpha < 10) continue; // leave faint fringe pixels fully transparent
          // Cool white (232,244,255) at the computed alpha. RGBA packed without bitwise
          // ops (they overflow differently across web/BRS); wrap into signed 32-bit.
          let color = 232 * 16777216 + 244 * 65536 + 255 * 256 + alpha;
          if (color > 2147483647) color -= 4294967296;
          surface.DrawRect(x, y, 1, 1, color);
        }
      }
    } catch {
      return undefined;
    }
    const flushable = bitmap as unknown as { Finish(): void };
    try {
      flushable.Finish();
    } catch {
      /* web bitmaps have no Finish */
    }
    this.scaledBitmaps.push(bitmap);
    return bitmap;
  }

  private syncStars(show: boolean, drift: boolean): void {
    const pool = this.starPool;
    const world = this.world;
    if (!pool || !world || this.starRegions.length < 1) return;
    if (!show) {
      this.hidePoolTail(pool, 0, this.starCount);
      return;
    }
    const dy = drift ? (STAR_SPRITE_SPEED_PX_S * this.lastDeltaMs) / 1000 : 0;
    const h = this.renderHeight;
    const indices = this.directPoolIndices;
    const xs = this.playerProjectileBatchXs;
    const ys = this.playerProjectileBatchYs;
    // setCurrentBatch takes raw compositor-surface coordinates (no camera), so the
    // logical star field must be mapped through the compositor scale here — on device
    // the surface is smaller than logical space and unscaled coords push the
    // bottom/right stars off the surface.
    const toSurface = this.logicalToCompositorScale;
    for (let i = 0; i < this.starCount; i++) {
      let y = this.starY[i] + dy * this.starSpeed[i];
      if (y > h) y -= h + 2;
      this.starY[i] = y;
      indices[i] = i;
      xs[i] = this.starX[i] * toSurface;
      ys[i] = y * toSurface;
    }
    // Stars are a screen-space parallax/speed layer, not gameplay entities. Keep them
    // independent from the shake camera so hits kick ships/shots/enemies against a
    // stable moving starfield instead of moving the entire picture as one flat plate.
    pool.setCurrentBatch(indices, xs, ys, this.starCount);
    pool.setActiveSpriteCount(this.starCount);
  }

  // Scroll the cached backdrop from the sim's wrapped scrollY (freezes when the sim does).
  private syncBackdrop(scrollY: number): void {
    this.backdropLayer?.setScroll(scrollY);
  }

  private syncPlayer(): void {
    const pool = this.playerPool;
    const world = this.world;
    if (!pool || !world) return;
    const player = this.snapshot.player;
    const variant = this.playerVariantIndex(player.loadout);
    const alive = player.hp > 0;
    if (alive) {
      this.directPoolIndices[0] = 0;
      this.pickupBatchRegions[0] = variant;
      this.pickupBatchXs[0] = player.x;
      this.pickupBatchYs[0] = player.y;
      let used = 1;
      // Escort drone (sprite 1) at the sim's wingman rect while it is alive.
      const wingman = this.snapshot.wingman;
      if (wingman && this.wingmanRegionIndex >= 0) {
        this.directPoolIndices[used] = used;
        this.pickupBatchRegions[used] = this.wingmanRegionIndex;
        this.pickupBatchXs[used] = wingman.x;
        this.pickupBatchYs[used] = wingman.y;
        used = 2;
      }
      pool.flushNativeBatch(this.pickupBatchRegions, this.pickupBatchXs, this.pickupBatchYs, used, this.gameplayCamera);
    } else {
      this.hideNativePool(pool);
    }
    this.syncFlames(player, alive);
  }

  // Pick the player art variant from the upgrade loadout — a faithful port of the reference
  // getPlayerUri(). Index matches PLAYER_VARIANT_KEYS:
  // 0 base, 1 turrets, 2 shield, 3 shield-turrets, 4 heavy, 5 engine, 6 laser, 7 full.
  private playerVariantIndex(loadout: HosanaptorPlayerLoadoutSnapshot): number {
    return hosanaptorPlayerVariantIndex(loadout);
  }

  // Place the two engine-exhaust flame sprites under the ship tail. Both nozzles share
  // the same height wobble and a fixed top anchor; the right nozzle advances by one
  // texture frame so the twin exhaust reads less mechanical without adding sprites.
  private syncFlames(player: HosanaptorSnapshot['player'], alive: boolean): void {
    const pool = this.flamePool;
    const world = this.world;
    const variants = FLAME_HEIGHT_VARIANTS;
    const frameCount = Math.floor(this.flameRegions.length / variants);
    if (!pool || !world || frameCount < 2) return;
    // Blink off in lock-step with the invulnerability flicker (matches the ship blink).
    const blinkOff = player.invulnerableMs > 0 && Math.floor(this.snapshot.elapsedMs / 90) % 2 === 0;
    const show = alive && this.snapshot.state === 'playing' && !blinkOff;
    if (!show) {
      this.hideNativePool(pool);
      return;
    }
    const elapsedMs = this.snapshot.elapsedMs;
    const frame = Math.floor(elapsedMs / FLAME_FRAME_MS) % frameCount;
    const rightFrame = (frame + 1) % frameCount;
    // Smooth sine length wobble. 0.031 rad/ms breathed ~5x/sec (too fast, added to the flicker);
    // 0.013 → ~2 breaths/sec, a calm pulse.
    const wobble = Math.sin(elapsedMs * 0.013); // [-1, 1]
    let variant = Math.round(((wobble + 1) / 2) * (variants - 1));
    if (variant < 0) variant = 0;
    if (variant > variants - 1) variant = variants - 1;
    const leftRegionIndex = frame * variants + variant;
    const rightRegionIndex = rightFrame * variants + variant;
    // Anchor the flame UP inside the engine area (the ship art has transparent bottom padding,
    // so y+height-10 left the plume detached below the hull — "looks weird"). Overlapping the
    // lower hull makes the exhaust read as attached. Both nozzles share y, growing DOWN.
    const tailY = player.y + Math.round(player.height * 0.72);
    const halfW = Math.round(this.flameWidth / 2);
    const leftX = player.x + Math.round(player.width * 0.36) - halfW;
    const rightX = player.x + Math.round(player.width * 0.64) - halfW;
    this.directPoolIndices[0] = 0;
    this.directPoolIndices[1] = 1;
    this.enemyProjectileBatchRegions[0] = leftRegionIndex;
    this.enemyProjectileBatchRegions[1] = rightRegionIndex;
    this.enemyProjectileBatchXs[0] = leftX;
    this.enemyProjectileBatchXs[1] = rightX;
    this.enemyProjectileBatchYs[0] = tailY;
    this.enemyProjectileBatchYs[1] = tailY;
    pool.flushNativeBatch(this.enemyProjectileBatchRegions, this.enemyProjectileBatchXs, this.enemyProjectileBatchYs, 2, this.gameplayCamera);
  }

  private syncEnemies(): void {
    const group = this.enemyGroup;
    if (!group) return;
    const enemies = this.snapshot.enemies;
    const cap = this.enemyPoolCap;
    let used = 0;
    for (let i = 0; i < enemies.length && used < cap; i++) {
      const enemy = enemies[i];
      if (!this.isRectVisible(enemy.x, enemy.y, enemy.width, enemy.height, 128)) continue;
      const regionIndex = this.enemyRegionForKind(enemy);
      if (regionIndex < 0) continue;
      this.enemyBatchRegions[used] = regionIndex;
      this.enemyBatchXs[used] = enemy.x;
      this.enemyBatchYs[used] = enemy.y;
      used++;
    }
    this.submitGroup(group, this.enemyBatchRegions, this.enemyBatchXs, this.enemyBatchYs, used);
  }

  private syncEnemyHealthBars(): void {
    const trackPool = this.enemyHealthTrackPool;
    const fillPool = this.enemyHealthFillPool;
    if (!trackPool || !fillPool || this.enemyHealthFillRegions.length < 1) return;
    const enemies = this.snapshot.enemies;
    let used = 0;
    const maxFillRegion = this.enemyHealthFillRegions.length - 1;
    for (let i = 0; i < enemies.length && used < this.healthBarPoolCap; i++) {
      const enemy = enemies[i];
      if (enemy.hp <= 0 || enemy.maxHp <= 1) continue;
      if (enemy.kind === 'meteor' || enemy.kind === 'hulk') continue;
      if (!this.isRectVisible(enemy.x, enemy.y, enemy.width, enemy.height, 128)) continue;
      const ratio = enemy.maxHp > 0 ? Math.max(0, Math.min(1, enemy.hp / enemy.maxHp)) : 0;
      let fillWidth = Math.round(ratio * ENEMY_HEALTH_BAR_WIDTH);
      if (fillWidth < 1) fillWidth = 1;
      if (fillWidth > ENEMY_HEALTH_BAR_WIDTH) fillWidth = ENEMY_HEALTH_BAR_WIDTH;
      const barX = enemy.x + Math.floor((enemy.width - ENEMY_HEALTH_BAR_WIDTH) / 2);
      const barY = enemy.y - ENEMY_HEALTH_BAR_GAP;
      this.directPoolIndices[used] = used;
      this.enemyBatchRegions[used] = 0;
      this.enemyHealthFillRegionsBatch[used] = Math.min(maxFillRegion, fillWidth - 1);
      this.enemyHealthTrackXs[used] = barX;
      this.enemyHealthTrackYs[used] = barY;
      used++;
    }
    // Escort drone HP bar: rides above the drone like the enemy bars ("show wingman
    // life remaining"). Drawn while the drone is alive; gone when it is destroyed.
    const wingman = this.snapshot.wingman;
    const wingmanMaxHp = this.snapshot.player.wingmanMaxHp;
    if (wingman && wingmanMaxHp > 0 && used < this.healthBarPoolCap) {
      const wingRatio = Math.max(0, Math.min(1, this.snapshot.player.wingmanHp / wingmanMaxHp));
      let wingFill = Math.round(wingRatio * ENEMY_HEALTH_BAR_WIDTH);
      if (wingFill < 1) wingFill = 1;
      if (wingFill > ENEMY_HEALTH_BAR_WIDTH) wingFill = ENEMY_HEALTH_BAR_WIDTH;
      this.directPoolIndices[used] = used;
      this.enemyBatchRegions[used] = 0;
      this.enemyHealthFillRegionsBatch[used] = Math.min(maxFillRegion, wingFill - 1);
      this.enemyHealthTrackXs[used] = wingman.x + Math.floor((wingman.width - ENEMY_HEALTH_BAR_WIDTH) / 2);
      this.enemyHealthTrackYs[used] = wingman.y - ENEMY_HEALTH_BAR_GAP;
      used++;
    }
    trackPool.flushNativeBatch(this.enemyBatchRegions, this.enemyHealthTrackXs, this.enemyHealthTrackYs, used, this.gameplayCamera);
    fillPool.flushNativeBatch(this.enemyHealthFillRegionsBatch, this.enemyHealthTrackXs, this.enemyHealthTrackYs, used, this.gameplayCamera);
  }

  // Maps a sim enemy kind to a loaded region index. Boss/miniboss/turret use the
  // level's boss atlas (each at its OWN prescaled size — see enemyGateKinds); kinds
  // without dedicated art at this level fall back to scout.
  private enemyRegionForKind(enemy: HosanaptorEnemySnapshot): number {
    const map = this.enemyRegionIndex;
    const kind: HosanaptorEnemyKind = enemy.kind;
    if (kind === 'boss' || kind === 'miniboss' || kind === 'bossTurret') {
      return map[kind] ?? map['boss'] ?? map['scout'] ?? -1;
    }
    if (kind === 'hulk') return map['hulk'] ?? map['scout'] ?? -1;
    // Meteors reuse the loaded rock art (the 'asteroid' region) — no new bitmap, so the
    // texture budget is unchanged. They render as tumbling rocks raining down.
    if (kind === 'asteroid' || kind === 'meteor') return map['asteroid'] ?? map['scout'] ?? -1;
    const direct = map[kind];
    if (direct !== undefined) return direct;
    return map['scout'] ?? -1;
  }

  private syncProjectiles(
    group: HosanaptorEntityGroup | undefined,
    projectiles: HosanaptorProjectileSnapshot[],
    indexMap: Record<string, number>,
    isPlayer: boolean
  ): void {
    if (!group) return;
    const cap = isPlayer ? this.playerProjPoolCap : this.enemyProjPoolCap;
    const regionBatch = isPlayer ? this.playerProjectileBatchRegions : this.enemyProjectileBatchRegions;
    const xBatch = isPlayer ? this.playerProjectileBatchXs : this.enemyProjectileBatchXs;
    const yBatch = isPlayer ? this.playerProjectileBatchYs : this.enemyProjectileBatchYs;
    let used = 0;
    for (let i = 0; i < projectiles.length && used < cap; i++) {
      const projectile = projectiles[i];
      if (!this.isRectVisible(projectile.x, projectile.y, projectile.width, projectile.height, 96)) continue;
      const regionIndex = this.projectileRegionIndex(projectile, indexMap, isPlayer);
      if (regionIndex < 0) continue;
      regionBatch[used] = regionIndex;
      xBatch[used] = projectile.x;
      yBatch[used] = projectile.y;
      used++;
    }
    this.submitGroup(group, regionBatch, xBatch, yBatch, used);
  }

  private projectileRegionIndex(
    projectile: HosanaptorProjectileSnapshot,
    indexMap: Record<string, number>,
    isPlayer: boolean
  ): number {
    if (isPlayer) {
      if (projectile.kind === 'missile') return indexMap['missile'] ?? indexMap['player'] ?? -1;
      return indexMap['player'] ?? -1;
    }
    const style = projectile.style ?? 'normal';
    const direct = indexMap[style];
    if (direct !== undefined) return direct;
    return indexMap['normal'] ?? -1;
  }

  private syncPickups(): void {
    const group = this.pickupGroup;
    if (!group) return;
    const pickups = this.snapshot.pickups;
    const cap = this.pickupPoolCap;
    let used = 0;
    for (let i = 0; i < pickups.length && used < cap; i++) {
      const pickup = pickups[i];
      if (!this.isRectVisible(pickup.x, pickup.y, pickup.width, pickup.height, 96)) continue;
      const regionIndex = this.pickupRegionForKind(pickup);
      if (regionIndex < 0) continue;
      this.pickupBatchRegions[used] = regionIndex;
      this.pickupBatchXs[used] = pickup.x;
      this.pickupBatchYs[used] = pickup.y;
      used++;
    }
    this.submitGroup(group, this.pickupBatchRegions, this.pickupBatchXs, this.pickupBatchYs, used);
  }

  private submitGroup(group: HosanaptorEntityGroup, regions: number[], xs: number[], ys: number[], used: number): void {
    let limit = used;
    if (limit > group.size) limit = group.size;
    if (limit > regions.length) limit = regions.length;
    if (limit > xs.length) limit = xs.length;
    if (limit > ys.length) limit = ys.length;
    const world = this.world;
    if (world) {
      group.pool.flushNativeBatch(regions, xs, ys, limit, this.gameplayCamera);
    }
    group.used = limit;
  }

  private isRectVisible(x: number, y: number, width: number, height: number, padding: number): boolean {
    return x + width >= -padding
      && x <= this.renderWidth + padding
      && y + height >= -padding
      && y <= this.renderHeight + padding;
  }

  private pickupRegionForKind(pickup: HosanaptorPickupSnapshot): number {
    const kind: HosanaptorPickupKind = pickup.kind;
    const direct = this.pickupRegionIndex[kind];
    if (direct !== undefined) return direct;
    return this.pickupRegionIndex['power'] ?? -1;
  }

  private hidePoolTail(pool: Hs2dSpritePool<unknown>, used: number, cap: number): void {
    // Keep this compatible with the official Hs2dSpritePool API. Limit the
    // sweep to the previously used tail supplied by each caller.
    for (let i = used; i < cap; i++) {
      pool.hide(i);
    }
    pool.setActiveSpriteCount(used);
  }

  private syncDirectFx(): void {
    this.syncExplosionFx();
    this.syncImpactSparks();
  }

  private syncExplosionFx(): void {
    const group = this.explosionFxGroup;
    if (!group || this.explosionFxRegions.length < 1) return;
    const explosions = this.snapshot.explosions;
    let used = 0;
    const maxRegion = this.explosionFxRegions.length - 1;
    for (let i = 0; i < explosions.length && used < group.size; i++) {
      const explosion = explosions[i];
      if (!this.isRectVisible(explosion.x, explosion.y, explosion.width, explosion.height, 96)) {
        continue;
      }
      let region = Math.floor(explosion.frame);
      if (region < 0) region = 0;
      if (region > maxRegion) region = maxRegion;
      this.explosionFxBatchRegions[used] = region;
      this.explosionFxBatchXs[used] = explosion.x;
      this.explosionFxBatchYs[used] = explosion.y;
      used++;
    }
    this.submitGroup(group, this.explosionFxBatchRegions, this.explosionFxBatchXs, this.explosionFxBatchYs, used);
  }

  private syncImpactSparks(): void {
    const group = this.impactSparkGroup;
    if (!group || this.impactSparkRegions.length < 1) return;
    const sparks = this.snapshot.sparks;
    let used = 0;
    for (let i = 0; i < sparks.length && used < group.size; i++) {
      const spark = sparks[i];
      if (spark.kind !== 'impact') {
        continue;
      }
      if (!this.isRectVisible(spark.x, spark.y, spark.width, spark.height, 64)) {
        continue;
      }
      this.impactSparkBatchRegions[used] = this.impactSparkRegionForSize(spark.width);
      this.impactSparkBatchXs[used] = spark.x;
      this.impactSparkBatchYs[used] = spark.y;
      used++;
    }
    this.submitGroup(group, this.impactSparkBatchRegions, this.impactSparkBatchXs, this.impactSparkBatchYs, used);
  }

  private impactSparkRegionForSize(width: number): number {
    let bestSize = IMPACT_SPARK_SIZES[0];
    let bestDelta = Math.abs(width - bestSize);
    for (let i = 1; i < IMPACT_SPARK_SIZES.length; i++) {
      const size = IMPACT_SPARK_SIZES[i];
      const delta = Math.abs(width - size);
      if (delta < bestDelta) {
        bestDelta = delta;
        bestSize = size;
      }
    }
    return this.impactSparkRegionIndex[String(bestSize)] ?? 0;
  }

  private syncParticles(): void {
    const layer = this.particleLayer;
    const world = this.world;
    if (!layer || !world) return;
    const camera = world.camera;
    const explosions = this.snapshot.explosions;
    const explosionBurst = this.context.targetProfile === 'roku' ? 4 : 8;
    const fireBurst = this.context.targetProfile === 'roku' ? 2 : 4;
    const sparkBurst = this.context.targetProfile === 'roku' ? 1 : 2;
    let maxExplosion = this.lastExplosionId;
    for (let i = 0; i < explosions.length; i++) {
      const explosion = explosions[i];
      if (explosion.id > maxExplosion) maxExplosion = explosion.id;
      if (explosion.id <= this.lastExplosionId) continue;
      const cx = explosion.x + explosion.width / 2;
      const cy = explosion.y + explosion.height / 2;
      layer.emitForEmitter({ kind: 'explosion', x: cx, y: cy, rateMs: 1, burstSize: explosionBurst, accumulatorMs: 1 }, camera);
      layer.emitForEmitter({ kind: 'fire', x: cx, y: cy, rateMs: 1, burstSize: fireBurst, accumulatorMs: 1 }, camera);
    }
    this.lastExplosionId = maxExplosion;

    const sparks = this.snapshot.sparks;
    let maxSpark = this.lastSparkId;
    for (let i = 0; i < sparks.length; i++) {
      const spark = sparks[i];
      if (spark.id > maxSpark) maxSpark = spark.id;
      if (spark.id <= this.lastSparkId) continue;
      // Only HIT sparks ('impact') get a particle burst. 'muzzle' sparks spawn on every
      // shot at the cannon mouth (above the ship) and 'trail' sparks follow each rocket;
      // bursting on those produced a constant glint cluster above the raptor (the
      // "muzzle glints above the ship" bug). The id cursor still advances over every
      // spark kind so the change-detection stays correct.
      if (spark.kind !== 'impact') continue;
      const sx = spark.x + spark.width / 2;
      const sy = spark.y + spark.height / 2;
      layer.emitForEmitter({ kind: 'sparkle', x: sx, y: sy, rateMs: 1, burstSize: sparkBurst, accumulatorMs: 1 }, camera);
    }
    this.lastSparkId = maxSpark;
  }

  private toScreenX(logicalX: number): number {
    return Math.floor(logicalX * this.renderScale);
  }

  private toScreenY(logicalY: number): number {
    return Math.floor(logicalY * this.renderScale);
  }

  private toCompositorSize(logicalSize: number): number {
    return Math.max(1, Math.round(logicalSize * this.logicalToCompositorScale));
  }

  private drawCachedTextLogical(target: GameScreen, key: string, text: string, x: number, y: number, color: number, font: unknown): boolean {
    return this.drawCachedText(target, key, text, this.toScreenX(x), this.toScreenY(y), color, font);
  }

  private drawCenteredLogical(target: GameScreen, text: string, cx: number, y: number, color: number, font: unknown): void {
    this.hud.drawTextCentered(target, text, this.toScreenX(cx), this.toScreenY(y), color, font);
  }

  override drawHud(screen: GameScreen): void {
    const snap = this.snapshot;
    if (snap.score !== this.hudScore) this.hudScore = snap.score;
    if (snap.credits !== this.hudCredits) this.hudCredits = snap.credits;
    if (snap.combo !== this.hudCombo) this.hudCombo = snap.combo;
    if (snap.multiplier !== this.hudMultiplier) this.hudMultiplier = snap.multiplier;
    if (snap.player.hp !== this.hudHp) this.hudHp = snap.player.hp;

    // fps_display: live framerate + entity counts (E enemies, P projectiles) in the
    // top-right, so device performance is visible on screen. this.fps is computed once
    // per second by Hs2dLevelScene; the cached text only re-rasters when the string
    // changes, so it is cheap.
    const projCount = snap.playerProjectiles.length + snap.enemyProjectiles.length;
    this.drawCachedTextLogical(screen, 'fps', 'FPS ' + this.fps + '  L' + snap.level + ' ' + snap.state + '  E ' + snap.enemies.length + '  P ' + projCount, this.renderWidth - 430, 6, 0x86efacff, this.statsSmallFont);

    // Combat HUD only while playing (and during the frozen end/clear beats where the
    // field is still visible). Shop/results draw their own panels and no combat HUD.
    const state = snap.state;
    if (state === 'playing' || state === 'levelClear' || state === 'dead' || state === 'won') {
      this.drawCachedTextLogical(screen, 'score', 'SCORE ' + snap.score, 36, 28, 0xfef08aff, this.statsFont);
      this.drawCachedTextLogical(screen, 'credits', 'CR ' + snap.credits, 36, 58, 0x67e8f9ff, this.statsFont);
      const comboText = snap.multiplier > 1 ? 'COMBO ' + snap.combo + '  x' + snap.multiplier : 'COMBO ' + snap.combo;
      this.drawCachedTextLogical(screen, 'combo', comboText, 36, 88, 0xfbbf24ff, this.statsFont);
      // Always show the inventory count, including zero. Previously the only nuke HUD
      // feedback was a pickup toast, so the player could not tell how many remained.
      this.drawCachedTextLogical(screen, 'nukes', 'NUKES x' + snap.player.nukes, 36, 116, 0xfde68aff, this.statsSmallFont);
      // HULL label sits to the RIGHT of the overlay hull bar (drawn at x=28,y=138,w=280).
      this.drawCachedTextLogical(screen, 'hp', 'HULL ' + snap.player.hp + '/' + snap.player.maxHp, 28 + 280 + 14, 134, 0xa7f3d0ff, this.statsSmallFont);
      // Pickup/event toast ("WEAPON BOOST - 10s", "DOUBLE OK TO DROP NUKE", "LASER
      // ONLINE - 5s"): centered, prominent feedback. The sim clears toastMessage to ''
      // when the toast timer expires, so an empty string means "no toast this frame".
      // Without this the weapon boost applied silently and read as "nothing happened".
      if (snap.toastMessage !== '') {
        this.drawCenteredLogical(screen, snap.toastMessage, this.renderWidth / 2, 210, 0xfde68aff, this.hudFont);
      }
    }

    // Overlay TEXT pass (render phase). The overlay's pooled RECTS were already placed
    // in updateSceneSprites() and projected by world.update(); here we only draw the
    // cached HUD text bound to the scene's cached-text path (never re-rasterized).
    this.overlay.drawTextLayer(
      snap,
      (key, text, x, y, color, font) => { this.drawCachedTextLogical(screen, key, text, x, y, color, font); },
      (target, text, cx, y, color, font) => { this.drawCenteredLogical(target, text, cx, y, color, font); },
      screen
    );
  }

  override restartLevel(): void {
    // Pause offers Continue/Quit; the run loop (clear -> shop -> next level, dead ->
    // continue/results) is driven by the sim + state input routing above.
  }

  override dispose(): void {
    this.audio.stopMusic();
    this.audio.update(0);
    this.world?.dispose();
    // replaceScene() disposes this scene while its update() is STILL on the stack
    // (returnDeadResultsToMenu / toMenuScene fire from inside onUpdate/handleInputs).
    // The base update() then still calls updateSceneSprites() this same frame, so the
    // world and pool refs MUST be nulled here — their !world guards turn the rest of
    // the frame into a no-op instead of touching disposed compositor state (bug:
    // crash / frozen input when restarting after death).
    this.world = undefined;
    this.particleLayer = undefined;
    this.foregroundLayer = undefined;
    this.backdropLayer = undefined;
    this.playerPool = undefined;
    this.enemyGroup = undefined;
    this.playerProjectileGroup = undefined;
    this.enemyProjectileGroup = undefined;
    this.pickupGroup = undefined;
    this.explosionFxGroup = undefined;
    this.impactSparkGroup = undefined;
    this.enemyHealthTrackPool = undefined;
    this.enemyHealthFillPool = undefined;
    this.starPool = undefined;
    this.flamePool = undefined;
    this.assetGate = undefined;
    this.bitmapCache.dispose();
    this.overlay.dispose();
    this.enemyRegionIndex = {};
    this.playerProjRegionIndex = {};
    this.enemyProjRegionIndex = {};
    this.pickupRegionIndex = {};
    this.enemyRegions = [];
    this.playerProjRegions = [];
    this.enemyProjRegions = [];
    this.pickupRegions = [];
    this.enemyHealthTrackRegions = [];
    this.enemyHealthFillRegions = [];
    this.playerRegions = [];
    this.wingmanRegionIndex = -1;
    this.flameRegions = [];
    this.scaledBitmaps = [];
  }

  private toMenuScene(): void {
    this.sim.returnToMenu();
    this.session.persist();
    this.game?.replaceScene(new HosanaptorMenuScene(this.context, this.session));
  }

  private returnDeadResultsToMenu(): void {
    this.sim.returnToMenu();
    this.snapshot = this.sim.getSnapshot();
    this.session.persist();
    this.game?.replaceScene(new HosanaptorMenuScene(this.context, this.session));
  }

  private pushPauseScene(): void {
    this.game?.pushScene(new HosanaptorPauseScene({
      screenWidth: this.screenWidth,
      screenHeight: this.screenHeight,
      audioManager: this.context.audioManager,
      onQuit: () => {
        // Same contract as Back: flip the sim to 'menu' (run autosaved) BEFORE the
        // menu scene mounts, so it never renders over a still-'playing' sim.
        this.sim.returnToMenu();
        this.toMenuScene();
      },
    }));
  }

  protected override onLoadingUpdate(deltaMs: number, inputs: GameInput[]): void {
    this.loadingIndicator.update(deltaMs);
    super.onLoadingUpdate(deltaMs, inputs);
  }

  protected override drawLoadingStatus(screen: GameScreen): void {
    this.loadingIndicator.draw(
      screen,
      this.hud,
      'HOSANAPTOR',
      this.statusText || 'Loading Hosanaptor assets...',
      this.screenWidth,
      this.screenHeight,
      this.hudFont,
      this.smallFont
    );
  }
}
