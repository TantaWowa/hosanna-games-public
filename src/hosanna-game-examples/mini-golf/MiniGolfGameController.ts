/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { GameBitmapCache } from '@hs-src/hosanna-game/assets/GameBitmapCache';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameController, GameRegionSource, GameScreen } from '@hs-src/hosanna-game/core/types';
import {
  MiniGolfGame,
  MINI_GOLF_MIN_CAMERA_ZOOM,
  MINI_GOLF_VIEWPORT_HEIGHT,
  MINI_GOLF_VIEWPORT_WIDTH,
  MiniGolfInputState,
  MiniGolfMascotFrame,
  MiniGolfSnapshot,
  MiniGolfSound,
} from './MiniGolfGame';
import { Hs2dAssetGate, Hs2dLevelLoader, Hs2dWorld, Hs2dWorldBuilder, Hs2dSpriteGroup, Hs2dLayerSprite, type Hs2dSpriteLayer, type Hs2dWorldUpdateOptions } from '@hs-src/hosanna-game/hosanna2d';
import type { CompositorParticleCamera } from '@hs-src/hosanna-game/particles';
import { MiniGolfParticleEffects, classifyMiniGolfSurface } from './MiniGolfParticleEffects';
import { resolveGameAssetUri } from '../assetBundles';
import { ButtonPressBuffer, wasPressed } from '../GameDrawHelpers';
import type { GameExampleContext } from '../types';
import { MiniGolfHud, createRegion } from './MiniGolfHud';
import { isMiniGolfSweetSpotPower } from './MiniGolfClubs';

const SOUND_VOLUME: Record<MiniGolfSound, number> = {
  putt: 0.32,
  bounce: 0.28,
  splash: 0.42,
  hole: 0.5,
  coin: 0.32,
  powerup: 0.4,
  enemy: 0.46,
  land: 0.18,
  perfect: 0.4,
  car: 0.5,
  mole: 0.44,
  teleport: 0.36,
  cannon: 0.5,
};

const SOUND_ASSET_KEYS: Record<MiniGolfSound, string> = {
  putt: 'mini-golf.putt',
  bounce: 'mini-golf.bounce',
  splash: 'mini-golf.splash',
  hole: 'mini-golf.hole',
  coin: 'mini-golf.coin',
  powerup: 'mini-golf.powerup',
  enemy: 'mini-golf.enemy',
  land: 'mini-golf.land',
  perfect: 'mini-golf.powerup',
  car: 'mini-golf.enemy',
  mole: 'mini-golf.enemy',
  teleport: 'mini-golf.powerup',
  cannon: 'mini-golf.splash',
};

const SPRITE_LAYER_ID = 'mini-golf:sprites';
const RENDER_PAD = 96;
const OFFSCREEN = -1000;
const ENABLE_MINI_GOLF_STATS_LOG = false;

const MINI_GOLF_SPRITES = {
  ball: 'pkg:/asset-bundles/mini-golf/images/sprites/ball.png',
  ballFire: 'pkg:/asset-bundles/mini-golf/images/sprites/ball-fire.png',
  shadow0: 'pkg:/asset-bundles/mini-golf/images/sprites/shadow-0.png',
  shadow1: 'pkg:/asset-bundles/mini-golf/images/sprites/shadow-1.png',
  shadow2: 'pkg:/asset-bundles/mini-golf/images/sprites/shadow-2.png',
  shadow3: 'pkg:/asset-bundles/mini-golf/images/sprites/shadow-3.png',
  hole: 'pkg:/asset-bundles/mini-golf/images/sprites/hole.png',
  coin: 'pkg:/asset-bundles/mini-golf/images/sprites/coin.png',
  powerupFire: 'pkg:/asset-bundles/mini-golf/images/sprites/powerup-fire.png',
  enemy: 'pkg:/asset-bundles/mini-golf/images/sprites/enemy.png',
  carLeft: 'pkg:/asset-bundles/mini-golf/images/sprites/car-left.png',
  carRight: 'pkg:/asset-bundles/mini-golf/images/sprites/car-right.png',
  windmillHub: 'pkg:/asset-bundles/mini-golf/images/sprites/windmill-hub.png',
  windmillBlade0: 'pkg:/asset-bundles/mini-golf/images/sprites/windmill-blade-0.png',
  windmillBlade1: 'pkg:/asset-bundles/mini-golf/images/sprites/windmill-blade-1.png',
  windmillBlade2: 'pkg:/asset-bundles/mini-golf/images/sprites/windmill-blade-2.png',
  windmillBlade3: 'pkg:/asset-bundles/mini-golf/images/sprites/windmill-blade-3.png',
  windmillBlade4: 'pkg:/asset-bundles/mini-golf/images/sprites/windmill-blade-4.png',
  windmillBlade5: 'pkg:/asset-bundles/mini-golf/images/sprites/windmill-blade-5.png',
  windmillBlade6: 'pkg:/asset-bundles/mini-golf/images/sprites/windmill-blade-6.png',
  windmillBlade7: 'pkg:/asset-bundles/mini-golf/images/sprites/windmill-blade-7.png',
  moleUp: 'pkg:/asset-bundles/mini-golf/images/sprites/mole-up.png',
  molePeek: 'pkg:/asset-bundles/mini-golf/images/sprites/mole-peek.png',
  teleportPad: 'pkg:/asset-bundles/mini-golf/images/sprites/teleport-pad.png',
  teleportPadPulse: 'pkg:/asset-bundles/mini-golf/images/sprites/teleport-pad-pulse.png',
  cannon: 'pkg:/asset-bundles/mini-golf/images/sprites/cannon.png',
  cannonLoaded: 'pkg:/asset-bundles/mini-golf/images/sprites/cannon-loaded.png',
  aimDot: 'pkg:/asset-bundles/mini-golf/images/sprites/aim-dot.png',
  aimDotHot: 'pkg:/asset-bundles/mini-golf/images/sprites/aim-dot-hot.png',
  mascotIdle1: 'pkg:/asset-bundles/mini-golf/images/sprites/mascot-idle1.png',
  mascotIdle2: 'pkg:/asset-bundles/mini-golf/images/sprites/mascot-idle2.png',
  mascotSwing1: 'pkg:/asset-bundles/mini-golf/images/sprites/mascot-swing1.png',
  mascotSwing2: 'pkg:/asset-bundles/mini-golf/images/sprites/mascot-swing2.png',
  mascotCheer1: 'pkg:/asset-bundles/mini-golf/images/sprites/mascot-cheer1.png',
  mascotCheer2: 'pkg:/asset-bundles/mini-golf/images/sprites/mascot-cheer2.png',
  gate: 'pkg:/asset-bundles/mini-golf/images/sprites/gate.png',
  gateOpen: 'pkg:/asset-bundles/mini-golf/images/sprites/gate-open.png',
  key: 'pkg:/asset-bundles/mini-golf/images/sprites/key.png',
  gem: 'pkg:/asset-bundles/mini-golf/images/sprites/gem.png',
};

// Mascot frames are 56x96 with the ground line at y=68 (downswing club
// reaches below the feet) — see scripts/repack-mini-golf.mjs.
const MASCOT_FRAME_WIDTH = 56;
const MASCOT_FRAME_HEIGHT = 96;
const MASCOT_GROUND_Y = 68;

const SHADOW_FRAMES = ['0', '1', '2', '3'];
const WINDMILL_BLADE_FRAMES = ['0', '1', '2', '3', '4', '5', '6', '7'];

export function computeMiniGolfShakeOffset(elapsedMs: number, remainingMs: number, durationMs: number, amplitude: number): number {
  if (remainingMs <= 0 || durationMs <= 0 || amplitude <= 0) {
    return 0;
  }
  const decay = Math.min(1, Math.max(0, remainingMs / durationMs));
  return Math.sin(elapsedMs * 0.09) * amplitude * decay;
}

interface MiniGolfSceneSprites {
  ball: Hs2dLayerSprite;
  ballShadow: Hs2dLayerSprite;
  hole: Hs2dLayerSprite;
  mascot: Hs2dLayerSprite;
  coins: Hs2dLayerSprite[];
  powerUps: Hs2dLayerSprite[];
  enemies: Hs2dLayerSprite[];
  cars: Hs2dLayerSprite[];
  windmillHubs: Hs2dLayerSprite[];
  windmillBlades: Hs2dLayerSprite[];
  moles: Hs2dLayerSprite[];
  teleporters: Hs2dLayerSprite[];
  cannons: Hs2dLayerSprite[];
  gates: Hs2dLayerSprite[];
  keys: Hs2dLayerSprite[];
  gems: Hs2dLayerSprite[];
  aimDots: Hs2dLayerSprite[];
}

interface MiniGolfSceneState {
  scene: Hs2dWorld;
  particleEffects: MiniGolfParticleEffects;
  sprites: MiniGolfSceneSprites;
}

export class MiniGolfGameController implements GameController {
  private readonly game: MiniGolfGame;
  private readonly bitmapCache = new GameBitmapCache();
  private readonly hud: MiniGolfHud;
  private readonly shootBuffer = new ButtonPressBuffer(180);
  private readonly input: MiniGolfInputState = {
    left: false,
    right: false,
    up: false,
    down: false,
    zoomIn: false,
    zoomOut: false,
    shoot: false,
    nextCourse: false,
    restart: false,
  };
  private latestSnapshot: MiniGolfSnapshot;
  private sceneState: MiniGolfSceneState | undefined;
  private sceneCourseIndex = -1;
  // Reused per frame instead of allocating a fresh camera-options literal.
  private readonly cameraUpdate: Hs2dWorldUpdateOptions = {
    x: 0,
    y: 0,
    scale: 1,
    viewportWidth: 0,
    viewportHeight: 0,
  };
  private fpsElapsedMs = 0;
  private frameCount = 0;
  private hudElapsedMs = 0;
  private shakeRemainingMs = 0;
  private shakeDurationMs = 0;
  private shakeAmplitude = 0;

  constructor(private readonly context: GameExampleContext, courseIndex = 0) {
    this.hud = new MiniGolfHud(this.context, this.bitmapCache);
    this.game = new MiniGolfGame(courseIndex);
    this.latestSnapshot = this.game.getRenderSnapshot('roku', false);
  }

  /** Fires when the ball sinks; wired by the play scene for progression. */
  onCourseCompleted?: (courseIndex: number, starsEarned: number) => void;

  restartCourse(): void {
    this.game.reset();
  }

  update(deltaMs: number, inputs: GameInput[]): void {
    for (const input of inputs) {
      if (input.isButton('back') && !input.release) {
        this.context.navigateToMenu();
        return;
      }
      if (input.isButton('left')) this.input.left = !input.release;
      if (input.isButton('right')) this.input.right = !input.release;
      if (input.isButton('up')) this.input.up = !input.release;
      if (input.isButton('down')) this.input.down = !input.release;
      if (input.isButton('fastForward')) this.input.zoomIn = !input.release;
      if (input.isButton('rewind')) this.input.zoomOut = !input.release;
    }

    this.shootBuffer.update(deltaMs, wasPressed(inputs, 'ok'));
    this.input.shoot = this.shootBuffer.isActive;
    this.input.nextCourse = false;
    this.input.restart = wasPressed(inputs, 'replay');

    const previousCourseIndex = this.latestSnapshot.courseIndex;
    this.latestSnapshot = this.game.tick(deltaMs, this.input, 'roku', false);
    if (this.latestSnapshot.courseIndex !== previousCourseIndex) {
      this.sceneState = undefined;
      this.sceneCourseIndex = -1;
    }
    if (this.latestSnapshot.soundEvents.includes('putt') || this.latestSnapshot.soundEvents.includes('cannon') || this.latestSnapshot.courseIndex !== previousCourseIndex) {
      this.shootBuffer.consume();
    }
    this.updateScreenshake(deltaMs, this.latestSnapshot);

    const state = this.ensureScene(this.latestSnapshot);
    if (state) {
      // Sprite sync + scene.update run in render() (once per frame); update()
      // only advances the deltaMs-driven particle simulation.
      this.emitParticles(state.particleEffects, this.latestSnapshot);
      state.particleEffects.update(deltaMs, this.particleCamera(this.latestSnapshot));
    }

    this.playSoundEvents(this.latestSnapshot.soundEvents);
    this.input.shoot = false;
    this.input.nextCourse = false;
    this.input.restart = false;
    this.updateStats(deltaMs);
  }

  render(screen: GameScreen): void {
    const state = this.ensureScene(this.latestSnapshot);
    if (!state) {
      return;
    }
    this.updateSceneSprites(state.sprites, this.latestSnapshot);
    state.scene.update(this.cameraUpdateFor(this.latestSnapshot));
    state.scene.render(screen);
  }

  drawHud(screen: GameScreen): void {
    const renderer = this.sceneState?.scene.textRenderer;
    if (!renderer) {
      return;
    }
    this.hud.draw(screen, renderer, this.latestSnapshot, this.getRenderScale(this.latestSnapshot));
  }

  private ensureScene(snapshot: MiniGolfSnapshot): MiniGolfSceneState | undefined {
    if (this.sceneState && this.sceneCourseIndex === snapshot.courseIndex) {
      return this.sceneState;
    }

    const spriteRegions = this.createSpriteRegions();
    if (!spriteRegions) {
      return undefined;
    }

    // Tier 1: the Tiled course map is the authoring source. The sim consumes a
    // generated TS cache from the same map, so rendering and physics stay aligned.
    const levelUri = resolveGameAssetUri(this.context, `pkg:/asset-bundles/mini-golf/levels/course-${snapshot.courseIndex + 1}.json`);
    const level = new Hs2dLevelLoader().loadFromUri(levelUri);
    const assetGate = new Hs2dAssetGate({ bitmapCache: this.bitmapCache });
    assetGate.add('mini-golf-tiles', resolveGameAssetUri(this.context, 'pkg:/asset-bundles/mini-golf/images/tile-atlas.png'));
    if (!assetGate.poll()) {
      return undefined;
    }
    const built = Hs2dWorldBuilder.fromLevel({
      level,
      assets: assetGate,
      viewportWidth: this.context.screenWidth,
      viewportHeight: this.context.screenHeight,
      cameraX: snapshot.cameraX,
      cameraY: snapshot.cameraY,
      scale: this.getRenderScale(snapshot),
      tilesetAsset: 'mini-golf-tiles',
    });
    const scene = built.world;
    const spriteLayer = scene.addHs2dSpriteLayer({
      id: SPRITE_LAYER_ID,
      width: this.getMaxViewportWidth(snapshot),
      height: this.getMaxViewportHeight(snapshot),
      clearColor: 0x00000000,
      zoomScaleRatio: 1,
      projectionScaleRatio: 0,
      isScaleFromTopLeft: true,
      minScale: 1,
      maxScale: 6,
      cullPadding: RENDER_PAD,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    const particleEffects = MiniGolfParticleEffects.create(scene, SPRITE_LAYER_ID);
    scene.addHud(this);

    const sprites = this.createSceneSprites(spriteLayer, spriteRegions, snapshot);
    this.sceneState = { scene, particleEffects, sprites };
    this.sceneCourseIndex = snapshot.courseIndex;
    this.updateSceneSprites(sprites, snapshot);
    scene.update(this.cameraUpdateFor(snapshot));
    return this.sceneState;
  }

  private createSceneSprites(spriteLayer: Hs2dSpriteLayer, regions: Record<string, GameRegionSource>, snapshot: MiniGolfSnapshot): MiniGolfSceneSprites {
    const ballGroup = spriteLayer.addSpriteGroup({
      id: 'mini-golf:ball',
      size: 1,
      regions: [regions.ball, regions.ballFire],
      anchor: { x: 14, y: 14 },
      boundsWidth: 28,
      boundsHeight: 28,
      zIndex: 30,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    const shadowGroup = spriteLayer.addSpriteGroup({
      id: 'mini-golf:ball-shadow',
      size: 1,
      regions: [regions.shadow0, regions.shadow1, regions.shadow2, regions.shadow3],
      anchor: { x: 14, y: 6 },
      boundsWidth: 28,
      boundsHeight: 12,
      zIndex: 14,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    const holeGroup = spriteLayer.addSpriteGroup({
      id: 'mini-golf:hole',
      size: 1,
      regions: [regions.hole],
      anchor: { x: 32, y: 64 },
      boundsWidth: 64,
      boundsHeight: 80,
      zIndex: 12,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    const mascotGroup = spriteLayer.addSpriteGroup({
      id: 'mini-golf:mascot',
      size: 1,
      regions: [regions.mascotIdle1, regions.mascotIdle2, regions.mascotSwing1, regions.mascotSwing2, regions.mascotCheer1, regions.mascotCheer2],
      anchor: { x: MASCOT_FRAME_WIDTH / 2, y: MASCOT_GROUND_Y },
      boundsWidth: MASCOT_FRAME_WIDTH,
      boundsHeight: MASCOT_FRAME_HEIGHT,
      zIndex: 24,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    const coinGroup = spriteLayer.addSpriteGroup({
      id: 'mini-golf:coins',
      size: Math.max(1, snapshot.coins.length),
      regions: [regions.coin],
      anchor: { x: 12, y: 12 },
      boundsWidth: 24,
      boundsHeight: 24,
      zIndex: 20,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    const powerUpGroup = spriteLayer.addSpriteGroup({
      id: 'mini-golf:powerups',
      size: Math.max(1, snapshot.powerUps.length),
      regions: [regions.powerupFire],
      anchor: { x: 16, y: 16 },
      boundsWidth: 32,
      boundsHeight: 32,
      zIndex: 21,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    const enemyGroup = spriteLayer.addSpriteGroup({
      id: 'mini-golf:enemies',
      size: Math.max(1, snapshot.enemies.length),
      regions: [regions.enemy],
      anchor: { x: 20, y: 22 },
      boundsWidth: 40,
      boundsHeight: 44,
      zIndex: 22,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    const carGroup = spriteLayer.addSpriteGroup({
      id: 'mini-golf:cars',
      size: Math.max(1, snapshot.cars.length),
      regions: [regions.carLeft, regions.carRight],
      anchor: { x: 28, y: 18 },
      boundsWidth: 56,
      boundsHeight: 36,
      zIndex: 23,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    const windmillHubGroup = spriteLayer.addSpriteGroup({
      id: 'mini-golf:windmill-hubs',
      size: Math.max(1, snapshot.windmills.length),
      regions: [regions.windmillHub],
      anchor: { x: 24, y: 24 },
      boundsWidth: 48,
      boundsHeight: 48,
      zIndex: 26,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    const windmillBladeGroup = spriteLayer.addSpriteGroup({
      id: 'mini-golf:windmill-blades',
      size: Math.max(1, snapshot.windmills.length),
      regions: [regions.windmillBlade0, regions.windmillBlade1, regions.windmillBlade2, regions.windmillBlade3, regions.windmillBlade4, regions.windmillBlade5, regions.windmillBlade6, regions.windmillBlade7],
      anchor: { x: 70, y: 70 },
      boundsWidth: 140,
      boundsHeight: 140,
      zIndex: 27,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    const moleGroup = spriteLayer.addSpriteGroup({
      id: 'mini-golf:moles',
      size: Math.max(1, snapshot.moles.length),
      regions: [regions.moleUp, regions.molePeek],
      anchor: { x: 20, y: 40 },
      boundsWidth: 40,
      boundsHeight: 40,
      zIndex: 22,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    const teleporterGroup = spriteLayer.addSpriteGroup({
      id: 'mini-golf:teleporters',
      size: Math.max(1, snapshot.teleporters.length),
      regions: [regions.teleportPad, regions.teleportPadPulse],
      anchor: { x: 24, y: 24 },
      boundsWidth: 48,
      boundsHeight: 48,
      zIndex: 18,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    const cannonGroup = spriteLayer.addSpriteGroup({
      id: 'mini-golf:cannons',
      size: Math.max(1, snapshot.cannons.length),
      regions: [regions.cannon, regions.cannonLoaded],
      anchor: { x: 24, y: 56 },
      boundsWidth: 48,
      boundsHeight: 56,
      zIndex: 25,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    const gateGroup = spriteLayer.addSpriteGroup({
      id: 'mini-golf:gates',
      size: Math.max(1, snapshot.gates.length),
      regions: [regions.gate, regions.gateOpen],
      anchor: { x: 24, y: 52 },
      boundsWidth: 48,
      boundsHeight: 56,
      zIndex: 26,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    const keyGroup = spriteLayer.addSpriteGroup({
      id: 'mini-golf:keys',
      size: Math.max(1, snapshot.keys.length),
      regions: [regions.key],
      anchor: { x: 12, y: 12 },
      boundsWidth: 24,
      boundsHeight: 24,
      zIndex: 20,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    const gemGroup = spriteLayer.addSpriteGroup({
      id: 'mini-golf:gems',
      size: Math.max(1, snapshot.gems.length),
      regions: [regions.gem],
      anchor: { x: 13, y: 13 },
      boundsWidth: 26,
      boundsHeight: 26,
      zIndex: 21,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    const aimGroup = spriteLayer.addSpriteGroup({
      id: 'mini-golf:aim',
      size: 8,
      regions: [regions.aimDot, regions.aimDotHot],
      anchor: { x: 5, y: 5 },
      boundsWidth: 10,
      boundsHeight: 10,
      zIndex: 28,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });

    return {
      ball: ballGroup.createSprite('mini-golf:ball'),
      ballShadow: shadowGroup.createSprite('mini-golf:ball-shadow'),
      hole: holeGroup.createSprite('mini-golf:hole'),
      mascot: mascotGroup.createSprite('mini-golf:mascot'),
      coins: this.createLogicalSprites(coinGroup, 'mini-golf:coin', snapshot.coins.length),
      powerUps: this.createLogicalSprites(powerUpGroup, 'mini-golf:powerup', snapshot.powerUps.length),
      enemies: this.createLogicalSprites(enemyGroup, 'mini-golf:enemy', snapshot.enemies.length),
      cars: this.createLogicalSprites(carGroup, 'mini-golf:car', snapshot.cars.length),
      windmillHubs: this.createLogicalSprites(windmillHubGroup, 'mini-golf:windmill-hub', snapshot.windmills.length),
      windmillBlades: this.createLogicalSprites(windmillBladeGroup, 'mini-golf:windmill-blade', snapshot.windmills.length),
      moles: this.createLogicalSprites(moleGroup, 'mini-golf:mole', snapshot.moles.length),
      teleporters: this.createLogicalSprites(teleporterGroup, 'mini-golf:teleporter', snapshot.teleporters.length),
      cannons: this.createLogicalSprites(cannonGroup, 'mini-golf:cannon', snapshot.cannons.length),
      gates: this.createLogicalSprites(gateGroup, 'mini-golf:gate', snapshot.gates.length),
      keys: this.createLogicalSprites(keyGroup, 'mini-golf:key', snapshot.keys.length),
      gems: this.createLogicalSprites(gemGroup, 'mini-golf:gem', snapshot.gems.length),
      aimDots: this.createLogicalSprites(aimGroup, 'mini-golf:aim', 8),
    };
  }

  private createLogicalSprites(group: Hs2dSpriteGroup, idPrefix: string, count: number): Hs2dLayerSprite[] {
    const sprites: Hs2dLayerSprite[] = [];
    const limit = Math.max(1, count);
    for (let i = 0; i < limit; i++) {
      sprites.push(group.createSprite(`${idPrefix}:${i}`));
    }
    return sprites;
  }

  private updateSceneSprites(sprites: MiniGolfSceneSprites, snapshot: MiniGolfSnapshot): void {
    const ball = snapshot.ball;
    sprites.ball.setFrame(ball.isFire ? '1' : '0');
    sprites.ball.setWorldPosition(ball.x + ball.width / 2, ball.y + ball.height / 2 - ball.elevation);
    sprites.ball.setVisible(true);

    // Shadow stays on the ground while the ball flies; the sim's shadowScale
    // (1 → 0.45 with height) picks one of the pre-baked shadow sizes.
    let shadowFrame = Math.round((1 - ball.shadowScale) / 0.55 * (SHADOW_FRAMES.length - 1));
    if (shadowFrame < 0) shadowFrame = 0;
    if (shadowFrame >= SHADOW_FRAMES.length) shadowFrame = SHADOW_FRAMES.length - 1;
    sprites.ballShadow.setFrame(SHADOW_FRAMES[shadowFrame]);
    sprites.ballShadow.setWorldPosition(ball.x + ball.width / 2, ball.y + ball.height / 2 + 6);
    sprites.ballShadow.setVisible(!snapshot.isHoled);

    sprites.hole.setFrame('0');
    sprites.hole.setWorldPosition(snapshot.hole.x + snapshot.hole.width / 2, snapshot.hole.y + snapshot.hole.height);
    sprites.hole.setVisible(true);

    sprites.mascot.setFrame(this.mascotFrameIndex(snapshot.mascot.frame));
    sprites.mascot.setWorldPosition(snapshot.mascot.x + snapshot.mascot.width / 2, snapshot.mascot.y + snapshot.mascot.height);
    sprites.mascot.setVisible(true);

    for (let i = 0; i < sprites.coins.length; i++) {
      const coin = snapshot.coins[i];
      const sprite = sprites.coins[i];
      if (!coin || coin.collected) {
        sprite.setVisible(false);
      } else {
        sprite.setFrame('0');
        sprite.setWorldPosition(coin.x + coin.width / 2, coin.y + coin.height / 2 + coin.bobOffset);
        sprite.setVisible(true);
      }
    }
    for (let i = 0; i < sprites.powerUps.length; i++) {
      const powerUp = snapshot.powerUps[i];
      const sprite = sprites.powerUps[i];
      if (!powerUp || powerUp.collected) {
        sprite.setVisible(false);
      } else {
        sprite.setFrame('0');
        sprite.setWorldPosition(powerUp.x + powerUp.width / 2, powerUp.y + powerUp.height / 2 + powerUp.bobOffset);
        sprite.setVisible(true);
      }
    }
    for (let i = 0; i < sprites.enemies.length; i++) {
      const enemy = snapshot.enemies[i];
      const sprite = sprites.enemies[i];
      if (!enemy || enemy.defeated) {
        sprite.setVisible(false);
      } else {
        sprite.setFrame('0');
        sprite.setWorldPosition(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2 + enemy.wobbleOffset);
        sprite.setVisible(true);
      }
    }
    for (let i = 0; i < sprites.cars.length; i++) {
      const car = snapshot.cars[i];
      const sprite = sprites.cars[i];
      if (!car) {
        sprite.setVisible(false);
      } else {
        sprite.setFrame(car.facing < 0 ? '0' : '1');
        sprite.setWorldPosition(car.x + car.width / 2, car.y + car.height / 2);
        sprite.setVisible(true);
      }
    }
    for (let i = 0; i < sprites.windmillHubs.length; i++) {
      const windmill = snapshot.windmills[i];
      const hubSprite = sprites.windmillHubs[i];
      const bladeSprite = sprites.windmillBlades[i];
      if (!windmill) {
        hubSprite.setVisible(false);
        bladeSprite.setVisible(false);
      } else {
        let bladeFrame = Math.round(windmill.angleDeg / 45) % WINDMILL_BLADE_FRAMES.length;
        if (bladeFrame < 0) bladeFrame += WINDMILL_BLADE_FRAMES.length;
        bladeSprite.setFrame(WINDMILL_BLADE_FRAMES[bladeFrame]);
        bladeSprite.setWorldPosition(windmill.x + windmill.width / 2, windmill.y + windmill.height / 2);
        bladeSprite.setVisible(true);
        hubSprite.setFrame('0');
        hubSprite.setWorldPosition(windmill.x + windmill.width / 2, windmill.y + windmill.height / 2);
        hubSprite.setVisible(true);
      }
    }
    for (let i = 0; i < sprites.moles.length; i++) {
      const mole = snapshot.moles[i];
      const sprite = sprites.moles[i];
      if (!mole || mole.popRatio < 0.15) {
        sprite.setVisible(false);
      } else {
        sprite.setFrame(mole.popRatio > 0.7 ? '0' : '1');
        sprite.setWorldPosition(mole.x + mole.width / 2, mole.y + mole.height);
        sprite.setVisible(true);
      }
    }
    for (let i = 0; i < sprites.teleporters.length; i++) {
      const teleporter = snapshot.teleporters[i];
      const sprite = sprites.teleporters[i];
      if (!teleporter) {
        sprite.setVisible(false);
      } else {
        sprite.setFrame(teleporter.pulse > 0 ? '1' : '0');
        sprite.setWorldPosition(teleporter.x + teleporter.width / 2, teleporter.y + teleporter.height / 2);
        sprite.setVisible(true);
      }
    }
    for (let i = 0; i < sprites.cannons.length; i++) {
      const cannon = snapshot.cannons[i];
      const sprite = sprites.cannons[i];
      if (!cannon) {
        sprite.setVisible(false);
      } else {
        sprite.setFrame(cannon.isLoaded ? '1' : '0');
        sprite.setWorldPosition(cannon.x + cannon.width / 2, cannon.y + cannon.height);
        sprite.setVisible(true);
      }
    }
    for (let i = 0; i < sprites.gates.length; i++) {
      const gate = snapshot.gates[i];
      const sprite = sprites.gates[i];
      if (!gate) {
        sprite.setVisible(false);
      } else {
        sprite.setFrame(gate.isOpen ? '1' : '0');
        sprite.setWorldPosition(gate.x + gate.width / 2, gate.y + gate.height);
        sprite.setVisible(true);
      }
    }
    for (let i = 0; i < sprites.keys.length; i++) {
      const key = snapshot.keys[i];
      const sprite = sprites.keys[i];
      if (!key || key.collected) {
        sprite.setVisible(false);
      } else {
        sprite.setFrame('0');
        sprite.setWorldPosition(key.x + key.width / 2, key.y + key.height / 2 + key.bobOffset);
        sprite.setVisible(true);
      }
    }
    for (let i = 0; i < sprites.gems.length; i++) {
      const gem = snapshot.gems[i];
      const sprite = sprites.gems[i];
      if (!gem || gem.collected) {
        sprite.setVisible(false);
      } else {
        sprite.setFrame('0');
        sprite.setWorldPosition(gem.x + gem.width / 2, gem.y + gem.height / 2 + gem.bobOffset);
        sprite.setVisible(true);
      }
    }
    this.updateAimSprites(sprites.aimDots, snapshot);
  }

  private updateAimSprites(aimDots: Hs2dLayerSprite[], snapshot: MiniGolfSnapshot): void {
    if (snapshot.isHoled) {
      for (let i = 0; i < aimDots.length; i++) {
        aimDots[i].setVisible(false);
      }
      return;
    }
    const aimFrame = isMiniGolfSweetSpotPower(snapshot.ball.power) ? '1' : '0';
    if (snapshot.isAimingCannon) {
      for (let i = 0; i < snapshot.cannons.length; i++) {
        const cannon = snapshot.cannons[i];
        if (cannon.isLoaded) {
          this.updateAimSpritesFromOrigin(aimDots, cannon.x + cannon.width / 2, cannon.y + cannon.height / 2, cannon.aimAngleDeg, 1, aimFrame);
          return;
        }
      }
      for (let i = 0; i < aimDots.length; i++) {
        aimDots[i].setVisible(false);
      }
      return;
    }
    if (snapshot.ball.isMoving) {
      for (let i = 0; i < aimDots.length; i++) {
        aimDots[i].setVisible(false);
      }
      return;
    }
    const ball = snapshot.ball;
    this.updateAimSpritesFromOrigin(aimDots, ball.x + ball.width / 2, ball.y + ball.height / 2, ball.aimAngleDeg, ball.power, aimFrame);
  }

  private updateAimSpritesFromOrigin(aimDots: Hs2dLayerSprite[], centerX: number, centerY: number, aimAngleDeg: number, power: number, frame: '0' | '1'): void {
    const radians = aimAngleDeg * Math.PI / 180;
    for (let i = 0; i < aimDots.length; i++) {
      const sprite = aimDots[i];
      const distance = 28 + (i + 1) * 19;
      sprite.setFrame(frame);
      sprite.setWorldPosition(centerX + Math.cos(radians) * distance, centerY + Math.sin(radians) * distance);
      sprite.setVisible((i + 1) / aimDots.length <= Math.max(0.18, power));
    }
  }

  private emitParticles(particleEffects: MiniGolfParticleEffects, snapshot: MiniGolfSnapshot): void {
    if (snapshot.soundEvents.length === 0) {
      return;
    }
    const ball = snapshot.ball;
    const surface = classifyMiniGolfSurface(this.game.getTileAt(ball.x + ball.width / 2, ball.y + ball.height / 2));
    particleEffects.emitForSoundEvents(snapshot, this.particleCamera(snapshot), surface);
  }



  private createSpriteRegions(): Record<string, GameRegionSource> | undefined {
    const regions: Record<string, GameRegionSource> = {};
    if (!this.addSpriteRegion(regions, 'ball', MINI_GOLF_SPRITES.ball, 28, 28)) return undefined;
    if (!this.addSpriteRegion(regions, 'ballFire', MINI_GOLF_SPRITES.ballFire, 28, 28)) return undefined;
    if (!this.addSpriteRegion(regions, 'shadow0', MINI_GOLF_SPRITES.shadow0, 28, 12)) return undefined;
    if (!this.addSpriteRegion(regions, 'shadow1', MINI_GOLF_SPRITES.shadow1, 28, 12)) return undefined;
    if (!this.addSpriteRegion(regions, 'shadow2', MINI_GOLF_SPRITES.shadow2, 28, 12)) return undefined;
    if (!this.addSpriteRegion(regions, 'shadow3', MINI_GOLF_SPRITES.shadow3, 28, 12)) return undefined;
    if (!this.addSpriteRegion(regions, 'hole', MINI_GOLF_SPRITES.hole, 64, 80)) return undefined;
    if (!this.addSpriteRegion(regions, 'coin', MINI_GOLF_SPRITES.coin, 24, 24)) return undefined;
    if (!this.addSpriteRegion(regions, 'powerupFire', MINI_GOLF_SPRITES.powerupFire, 32, 32)) return undefined;
    if (!this.addSpriteRegion(regions, 'enemy', MINI_GOLF_SPRITES.enemy, 40, 44)) return undefined;
    if (!this.addSpriteRegion(regions, 'carLeft', MINI_GOLF_SPRITES.carLeft, 56, 36)) return undefined;
    if (!this.addSpriteRegion(regions, 'carRight', MINI_GOLF_SPRITES.carRight, 56, 36)) return undefined;
    if (!this.addSpriteRegion(regions, 'windmillHub', MINI_GOLF_SPRITES.windmillHub, 48, 48)) return undefined;
    if (!this.addSpriteRegion(regions, 'windmillBlade0', MINI_GOLF_SPRITES.windmillBlade0, 140, 140)) return undefined;
    if (!this.addSpriteRegion(regions, 'windmillBlade1', MINI_GOLF_SPRITES.windmillBlade1, 140, 140)) return undefined;
    if (!this.addSpriteRegion(regions, 'windmillBlade2', MINI_GOLF_SPRITES.windmillBlade2, 140, 140)) return undefined;
    if (!this.addSpriteRegion(regions, 'windmillBlade3', MINI_GOLF_SPRITES.windmillBlade3, 140, 140)) return undefined;
    if (!this.addSpriteRegion(regions, 'windmillBlade4', MINI_GOLF_SPRITES.windmillBlade4, 140, 140)) return undefined;
    if (!this.addSpriteRegion(regions, 'windmillBlade5', MINI_GOLF_SPRITES.windmillBlade5, 140, 140)) return undefined;
    if (!this.addSpriteRegion(regions, 'windmillBlade6', MINI_GOLF_SPRITES.windmillBlade6, 140, 140)) return undefined;
    if (!this.addSpriteRegion(regions, 'windmillBlade7', MINI_GOLF_SPRITES.windmillBlade7, 140, 140)) return undefined;
    if (!this.addSpriteRegion(regions, 'moleUp', MINI_GOLF_SPRITES.moleUp, 40, 40)) return undefined;
    if (!this.addSpriteRegion(regions, 'molePeek', MINI_GOLF_SPRITES.molePeek, 40, 40)) return undefined;
    if (!this.addSpriteRegion(regions, 'teleportPad', MINI_GOLF_SPRITES.teleportPad, 48, 48)) return undefined;
    if (!this.addSpriteRegion(regions, 'teleportPadPulse', MINI_GOLF_SPRITES.teleportPadPulse, 48, 48)) return undefined;
    if (!this.addSpriteRegion(regions, 'cannon', MINI_GOLF_SPRITES.cannon, 48, 56)) return undefined;
    if (!this.addSpriteRegion(regions, 'cannonLoaded', MINI_GOLF_SPRITES.cannonLoaded, 48, 56)) return undefined;
    if (!this.addSpriteRegion(regions, 'aimDot', MINI_GOLF_SPRITES.aimDot, 10, 10)) return undefined;
    if (!this.addSpriteRegion(regions, 'aimDotHot', MINI_GOLF_SPRITES.aimDotHot, 10, 10)) return undefined;
    if (!this.addSpriteRegion(regions, 'gate', MINI_GOLF_SPRITES.gate, 48, 56)) return undefined;
    if (!this.addSpriteRegion(regions, 'gateOpen', MINI_GOLF_SPRITES.gateOpen, 48, 56)) return undefined;
    if (!this.addSpriteRegion(regions, 'key', MINI_GOLF_SPRITES.key, 24, 24)) return undefined;
    if (!this.addSpriteRegion(regions, 'gem', MINI_GOLF_SPRITES.gem, 26, 26)) return undefined;
    if (!this.addSpriteRegion(regions, 'mascotIdle1', MINI_GOLF_SPRITES.mascotIdle1, MASCOT_FRAME_WIDTH, MASCOT_FRAME_HEIGHT)) return undefined;
    if (!this.addSpriteRegion(regions, 'mascotIdle2', MINI_GOLF_SPRITES.mascotIdle2, MASCOT_FRAME_WIDTH, MASCOT_FRAME_HEIGHT)) return undefined;
    if (!this.addSpriteRegion(regions, 'mascotSwing1', MINI_GOLF_SPRITES.mascotSwing1, MASCOT_FRAME_WIDTH, MASCOT_FRAME_HEIGHT)) return undefined;
    if (!this.addSpriteRegion(regions, 'mascotSwing2', MINI_GOLF_SPRITES.mascotSwing2, MASCOT_FRAME_WIDTH, MASCOT_FRAME_HEIGHT)) return undefined;
    if (!this.addSpriteRegion(regions, 'mascotCheer1', MINI_GOLF_SPRITES.mascotCheer1, MASCOT_FRAME_WIDTH, MASCOT_FRAME_HEIGHT)) return undefined;
    if (!this.addSpriteRegion(regions, 'mascotCheer2', MINI_GOLF_SPRITES.mascotCheer2, MASCOT_FRAME_WIDTH, MASCOT_FRAME_HEIGHT)) return undefined;
    return regions;
  }

  private addSpriteRegion(regions: Record<string, GameRegionSource>, key: string, uri: string, width: number, height: number): boolean {
    const bitmap = this.bitmapCache.getOrCreate(resolveGameAssetUri(this.context, uri));
    if (!bitmap) {
      return false;
    }
    regions[key] = createRegion(bitmap, 0, 0, width, height);
    return true;
  }

  /** Reused per frame instead of allocating a fresh camera-options literal. */
  private cameraUpdateFor(snapshot: MiniGolfSnapshot): Hs2dWorldUpdateOptions {
    const camera = this.cameraUpdate;
    const shakeOffset = computeMiniGolfShakeOffset(this.hudElapsedMs, this.shakeRemainingMs, this.shakeDurationMs, this.shakeAmplitude);
    camera.x = snapshot.cameraX + shakeOffset;
    camera.y = snapshot.cameraY + shakeOffset;
    camera.scale = this.getRenderScale(snapshot);
    camera.viewportWidth = this.context.screenWidth;
    camera.viewportHeight = this.context.screenHeight;
    return camera;
  }

  private updateScreenshake(deltaMs: number, snapshot: MiniGolfSnapshot): void {
    this.hudElapsedMs += deltaMs;
    if (this.shakeRemainingMs > 0) {
      this.shakeRemainingMs = Math.max(0, this.shakeRemainingMs - deltaMs);
      if (this.shakeRemainingMs === 0) {
        this.shakeDurationMs = 0;
        this.shakeAmplitude = 0;
      }
    }
    const events = snapshot.soundEvents;
    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      if (event === 'car' || event === 'cannon') {
        this.triggerScreenshake(260, 7);
      } else if (event === 'enemy' || event === 'mole') {
        this.triggerScreenshake(180, 4);
      } else if (event === 'land' && snapshot.ball.speed > 420) {
        this.triggerScreenshake(140, 3);
      }
    }
  }

  private triggerScreenshake(durationMs: number, amplitude: number): void {
    if (this.shakeRemainingMs > 0 && amplitude < this.shakeAmplitude) {
      return;
    }
    if (this.shakeRemainingMs > 0 && amplitude === this.shakeAmplitude && durationMs <= this.shakeRemainingMs) {
      return;
    }
    this.shakeRemainingMs = durationMs;
    this.shakeDurationMs = durationMs;
    this.shakeAmplitude = amplitude;
  }

  private getRenderScale(snapshot: MiniGolfSnapshot): number {
    return Math.min(this.context.screenWidth / snapshot.viewportWidth, this.context.screenHeight / snapshot.viewportHeight);
  }

  private getMaxViewportWidth(snapshot: MiniGolfSnapshot): number {
    return Math.ceil(Math.min(snapshot.worldWidth, this.context.screenWidth / this.getMinRenderScale()));
  }

  private getMaxViewportHeight(snapshot: MiniGolfSnapshot): number {
    return Math.ceil(Math.min(snapshot.worldHeight, this.context.screenHeight / this.getMinRenderScale()));
  }

  private getMinRenderScale(): number {
    return Math.min(
      this.context.screenWidth / (MINI_GOLF_VIEWPORT_WIDTH / MINI_GOLF_MIN_CAMERA_ZOOM),
      this.context.screenHeight / (MINI_GOLF_VIEWPORT_HEIGHT / MINI_GOLF_MIN_CAMERA_ZOOM)
    );
  }

  /** Reused per frame instead of allocating a fresh camera object. */
  private readonly cachedParticleCamera: CompositorParticleCamera = {
    x: 0,
    y: 0,
    viewportWidth: 0,
    viewportHeight: 0,
    scale: 1,
  };

  private particleCamera(snapshot: MiniGolfSnapshot): CompositorParticleCamera {
    const camera = this.cachedParticleCamera;
    camera.x = snapshot.cameraX;
    camera.y = snapshot.cameraY;
    camera.viewportWidth = this.context.screenWidth;
    camera.viewportHeight = this.context.screenHeight;
    camera.scale = this.getRenderScale(snapshot);
    return camera;
  }

  private playSoundEvents(events: MiniGolfSound[]): void {
    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      if (event === 'hole' && this.onCourseCompleted) {
        this.onCourseCompleted(this.latestSnapshot.courseIndex, this.latestSnapshot.starsEarned);
      }
      this.context.audioManager.playSfx(SOUND_ASSET_KEYS[event], SOUND_VOLUME[event], i % 2);
    }
  }

  private updateStats(deltaMs: number): void {
    this.fpsElapsedMs += deltaMs;
    this.frameCount++;
    if (this.fpsElapsedMs < 1000) {
      return;
    }
    if (ENABLE_MINI_GOLF_STATS_LOG) {
      const fps = Math.floor(this.frameCount * 1000 / this.fpsElapsedMs);
      const sceneSnapshot = this.sceneState?.scene.getSnapshot();
      const tileStats = sceneSnapshot?.tileLayers[0];
      let activeSprites = 0;
      const spritePools = sceneSnapshot?.spritePools ?? [];
      for (let i = 0; i < spritePools.length; i++) {
        activeSprites += spritePools[i].activeSprites;
      }
      console.info(`[mini-golf] fps: ${fps} hs2dStaticTiles: ${tileStats?.visibleTiles ?? 0} hs2dSprites: ${activeSprites} layers: ${sceneSnapshot?.layerCount ?? 0}`);
    }
    this.fpsElapsedMs = 0;
    this.frameCount = 0;
  }

  private mascotFrameIndex(frame: MiniGolfMascotFrame): string {
    if (frame === 'idle2') return '1';
    if (frame === 'swing1') return '2';
    if (frame === 'swing2') return '3';
    if (frame === 'cheer1') return '4';
    if (frame === 'cheer2') return '5';
    return '0';
  }
}
