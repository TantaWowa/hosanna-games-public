/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { GameBitmapCache } from '@hs-src/hosanna-game/assets/GameBitmapCache';
import { getHs2dInputAxisDirection, isHs2dInputButton, isHs2dSinglePlayerInput } from '@hs-src/hosanna-game/control';
import type { GameCamera } from '@hs-src/hosanna-game/camera/GameCamera';
import { createGameFont } from '@hs-src/hosanna-game/core/GameFont';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameAudioResource } from '@hs-src/hosanna-game/audio/AudioManager';
import type { GameBitmapSource, GameCompositor, GameController, GameRegionSource, GameScreen, GameSpriteHandle } from '@hs-src/hosanna-game/core/types';
import { HOSANTRIS_ASSETS, HOSANTRIS_AUDIO } from './HosantrisAssets';
import { HosantrisRigController, KeyState, type HosantrisSoundName } from './HosantrisRigController';
import { TETRIS_BOARD_HEIGHT, TETRIS_BOARD_WIDTH, TetrisBlockColor, TetrisCell, TetrisSnapshot } from './TetrisGame';
import { Hs2dWorld } from '@hs-src/hosanna-game/hosanna2d';
import { CompositorParticleSystem, createDefaultCompositorParticleRegions, type NativeRigParticleEmitterKind } from '@hs-src/hosanna-game/particles';
import { CompositorSurfaceLayer, GameSceneRenderer } from '@hs-src/hosanna-game/scene';
import { resolveGameAssetUri } from '../assetBundles';
import type { GameExampleContext } from '../types';

type HosantrisBlockRegionKey = TetrisBlockColor | 'ghost';

interface PooledSprite {
  sprite: GameSpriteHandle;
  isUsed: boolean;
  region?: GameRegionSource;
  regionKey?: string;
  x: number;
  y: number;
  isDrawable: boolean;
}

interface BoardCellSprite {
  sprite: GameSpriteHandle;
  color?: HosantrisBlockRegionKey;
  x: number;
  y: number;
  isDrawable: boolean;
}

interface HosantrisSurface extends GameBitmapSource {
  Clear(color?: number): void;
  DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: unknown): boolean;
  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean;
}

interface HosantrisParticleBurst {
  kind: NativeRigParticleEmitterKind;
  x: number;
  y: number;
  count: number;
}

interface HosantrisBackgroundSpriteOptions {
  source: GameBitmapSource;
  x: number;
  y: number;
  parallaxX: number;
  z: number;
}

interface HosantrisBackgroundSprite {
  source: GameBitmapSource;
  x: number;
  y: number;
  parallaxX: number;
  z: number;
  lastX: number;
  sprite?: GameSpriteHandle;
  repeatSprite?: GameSpriteHandle;
}

const CELL = 28;
const BOARD_X = 470;
const BOARD_Y = 76;
const BOARD_WIDTH = TETRIS_BOARD_WIDTH * CELL;
const BOARD_HEIGHT = TETRIS_BOARD_HEIGHT * CELL;
const OFFSCREEN = -1000;
const DYNAMIC_BLOCK_POOL_SIZE = 32;
const PREVIEW_BLOCK_POOL_SIZE = 8;
const FLASH_POOL_SIZE = 4;
const PARTICLE_CAMERA = { x: 0, y: 0, viewportWidth: 1280, viewportHeight: 720 };
const BASE_SCREEN_WIDTH = 1280;
const BASE_SCREEN_HEIGHT = 720;
const PARALLAX_PIXELS_PER_MS = 1000 / 60000;
const PARALLAX_PERIOD_MS = 120000;
const STATIC_LOGO_X = 756;
const STATIC_LOGO_Y = 120;
const STATIC_SCORE_X = 836;
const STATIC_SCORE_Y = 52;
const STATIC_NEXT_X = 836;
const STATIC_NEXT_Y = 488;
const DYNAMIC_LAYER_X = 360;
const LINE_FLASH_WIDTH = BOARD_WIDTH + 32;
const LINE_FLASH_HEIGHT = CELL + 6;

const BLOCK_URIS: Record<HosantrisBlockRegionKey, string> = {
  cyan: HOSANTRIS_ASSETS.blocks.cyan,
  blue: HOSANTRIS_ASSETS.blocks.blue,
  orange: HOSANTRIS_ASSETS.blocks.orange,
  yellow: HOSANTRIS_ASSETS.blocks.yellow,
  green: HOSANTRIS_ASSETS.blocks.green,
  purple: HOSANTRIS_ASSETS.blocks.purple,
  red: HOSANTRIS_ASSETS.blocks.red,
  ghost: HOSANTRIS_ASSETS.blocks.ghost,
};

class HosantrisBackgroundLayer extends CompositorSurfaceLayer {
  private readonly sprites: HosantrisBackgroundSprite[] = [];
  private readonly screenWidth: number;

  constructor(width: number, height: number, background: GameBitmapSource, layers: HosantrisBackgroundSpriteOptions[]) {
    super('hosantris-background', width, height, true, 0x050816ff);
    this.screenWidth = width;
    this.sprites.push({
      source: background,
      x: 0,
      y: 0,
      parallaxX: 0,
      z: 0,
      lastX: -999999,
    });
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      this.sprites.push({
        source: layer.source,
        x: layer.x,
        y: layer.y,
        parallaxX: layer.parallaxX,
        z: layer.z,
        lastX: -999999,
      });
    }
  }

  override attach(scene: GameSceneRenderer): void {
    super.attach(scene);
    for (let i = 0; i < this.sprites.length; i++) {
      const entry = this.sprites[i];
      const region = scene.createRegion(entry.source, 0, 0, entry.source.GetWidth(), entry.source.GetHeight());
      entry.sprite = this.compositor.NewSprite(Math.round(entry.x), Math.round(entry.y), region, entry.z);
      if (entry.parallaxX > 0) {
        entry.repeatSprite = this.compositor.NewSprite(Math.round(entry.x + entry.source.GetWidth()), Math.round(entry.y), region, entry.z);
      }
      entry.lastX = Math.round(entry.x);
    }
    this.markDirty();
  }

  override update(camera: GameCamera): void {
    let didMove = false;
    for (let i = 1; i < this.sprites.length; i++) {
      const entry = this.sprites[i];
      if (!entry.sprite) {
        continue;
      }
      const nextX = entry.parallaxX > 0
        ? this.wrapX(Math.floor(entry.x - camera.x * entry.parallaxX), entry.source.GetWidth())
        : Math.round(entry.x);
      if (entry.lastX === nextX) {
        continue;
      }
      entry.sprite.MoveTo(nextX, Math.round(entry.y));
      if (entry.repeatSprite) {
        entry.repeatSprite.MoveTo(nextX + entry.source.GetWidth(), Math.round(entry.y));
        entry.repeatSprite.SetDrawableFlag(nextX + entry.source.GetWidth() < this.screenWidth);
      }
      entry.lastX = nextX;
      didMove = true;
    }
    if (didMove) {
      this.markDirty();
    }
  }

  private wrapX(x: number, sourceWidth: number): number {
    if (sourceWidth <= 0) {
      return x;
    }
    let nextX = x;
    while (nextX > 0) {
      nextX -= sourceWidth;
    }
    while (nextX <= -sourceWidth) {
      nextX += sourceWidth;
    }
    return nextX;
  }
}

class HosantrisCachedSpriteLayer extends CompositorSurfaceLayer {
  constructor(id: string, width: number, height: number) {
    super(id, width, height, true, 0x00000000);
  }

  getCompositor(): GameCompositor {
    return this.compositor;
  }

  invalidate(): void {
    this.markDirty();
  }

  setDrawPosition(x: number, y: number): void {
    this.drawX = Math.round(x);
    this.drawY = Math.round(y);
  }

  override update(_camera: GameCamera): void {}
}

export class HosantrisGameController implements GameController {
  private readonly bitmapCache = new GameBitmapCache();
  private readonly controller = new HosantrisRigController((name, volume) => this.playSfx(name, volume));
  private readonly renderScale: number;
  private readonly screenWidth: number;
  private readonly screenHeight: number;
  private readonly titleFont: unknown;
  private readonly hudFont: unknown;
  private readonly blockRegions: Partial<Record<HosantrisBlockRegionKey, GameRegionSource>> = {};
  private readonly regions: Record<string, GameRegionSource> = {};
  private readonly settledBlockSprites: BoardCellSprite[] = [];
  private readonly blockSprites: PooledSprite[] = [];
  private readonly previewBlockSprites: PooledSprite[] = [];
  private readonly flashSprites: PooledSprite[] = [];
  private hs2dScene?: Hs2dWorld;
  private scene?: GameSceneRenderer;
  private boardLayer?: HosantrisCachedSpriteLayer;
  private dynamicLayer?: HosantrisCachedSpriteLayer;
  private boardFrameLayer?: HosantrisCachedSpriteLayer;
  private particles?: CompositorParticleSystem;
  private fallbackMusic?: GameAudioResource;
  private latestSnapshot: TetrisSnapshot = this.controller.game.getSnapshot();
  private lastLockGeneration = this.controller.game.getLockGeneration();
  private lastBoardGeneration = -1;
  private lastClearingRowsSignature = -1;
  private wasClearingRows = false;
  private boardOffsetX = 0;
  private boardOffsetY = 0;
  private elapsedMs = 0;
  private frameCount = 0;
  private fpsElapsedMs = 0;

  constructor(private readonly context: GameExampleContext) {
    this.screenWidth = context.screenWidth || BASE_SCREEN_WIDTH;
    this.screenHeight = context.screenHeight || BASE_SCREEN_HEIGHT;
    this.renderScale = Math.min(this.screenWidth / BASE_SCREEN_WIDTH, this.screenHeight / BASE_SCREEN_HEIGHT);
    this.titleFont = createGameFont(this.toSize(36), true);
    this.hudFont = createGameFont(this.toSize(24), true);
    PARTICLE_CAMERA.viewportWidth = Math.max(1, this.screenWidth - this.sx(DYNAMIC_LAYER_X));
    PARTICLE_CAMERA.viewportHeight = this.screenHeight;
    this.playMusic();
  }

  dispose(): void {
    if (this.context.audioManager.getCurrentMusic() === 'hosantris.music') {
      this.context.audioManager.stopMusic();
    }
    if (this.fallbackMusic) {
      this.fallbackMusic.Stop?.();
      this.fallbackMusic = undefined;
    }
  }

  update(deltaMs: number, inputs: GameInput[]): void {
    for (const input of inputs) {
      if (!isHs2dSinglePlayerInput(input)) {
        continue;
      }
      if (isHs2dInputButton(input, 'back') && !input.release) {
        this.context.navigateToMenu();
        return;
      }
      if (isHs2dInputButton(input, 'ok')) {
        if (this.latestSnapshot.isGameOver && !input.release) {
          this.controller.game.reset();
          this.lastLockGeneration = this.controller.game.getLockGeneration();
          this.resetRenderCache();
          continue;
        }
        this.controller.handleDownKeyState(input.release ? KeyState.LongPressEnd : KeyState.LongPress);
        continue;
      }
      if (input.release || input.held) continue;

      if (input.axis && input.axis.name === 'leftStick') {
        const axis = getHs2dInputAxisDirection(input);
        if (axis.x < 0) {
          this.controller.executeAutoCommand('left');
        } else if (axis.x > 0) {
          this.controller.executeAutoCommand('right');
        } else if (axis.y !== 0) {
          this.controller.rotateActivePiece();
        }
      } else if (isHs2dInputButton(input, 'left')) {
        this.controller.executeAutoCommand('left');
      } else if (isHs2dInputButton(input, 'right')) {
        this.controller.executeAutoCommand('right');
      } else if (isHs2dInputButton(input, 'up') || isHs2dInputButton(input, 'down')) {
        this.controller.rotateActivePiece();
      } else if (isHs2dInputButton(input, 'replay')) {
        this.controller.toggleAutoPlayer();
        this.particles?.clear();
        this.dynamicLayer?.invalidate();
      } else if (isHs2dInputButton(input, 'options') || isHs2dInputButton(input, 'play')) {
        this.controller.game.reset();
        this.lastLockGeneration = this.controller.game.getLockGeneration();
        this.resetRenderCache();
      }
    }

    const wasGameOver = this.latestSnapshot.isGameOver;
    const previousSnapshot = this.latestSnapshot;
    this.elapsedMs += Math.min(Math.max(deltaMs, 0), 80);
    // HOSANTRIS-1: the dirty-gated `tickFrame` path exists and is unit-tested,
    // but wiring it here regresses autoplay — the amortized placement planner
    // relies on getSnapshot() running every frame (planningGeneration only
    // bumps on reset today). Keep `tick` until HOSANTRIS-8 hardens the planner.
    this.latestSnapshot = this.controller.tick(deltaMs);
    if (wasGameOver && !this.latestSnapshot.isGameOver) {
      this.resetRenderCache();
      this.lastLockGeneration = this.controller.game.getLockGeneration();
    }
    this.emitParticlesForSnapshot(this.latestSnapshot, previousSnapshot);
    if (this.particles && this.particles.getActiveCount() > 0) {
      const activeParticleCount = this.particles.getActiveCount();
      this.particles.update(deltaMs, PARTICLE_CAMERA);
      if (activeParticleCount > 0) {
        this.dynamicLayer?.invalidate();
      }
    }
    this.updateStats(deltaMs);
  }

  render(screen: GameScreen): void {
    const scene = this.ensureScene();
    if (!scene) {
      screen.Clear(0x08111fff);
      return;
    }
    const snapshot = this.latestSnapshot;
    this.boardOffsetX = snapshot.bucketShakeX;
    this.boardOffsetY = snapshot.bucketShakeY;
    scene.setPosition(this.getParallaxCameraX(snapshot), 0);
    this.drawForeground(snapshot);
    scene.renderFrame(screen);
  }

  drawHud(screen: GameScreen): void {
    const snapshot = this.latestSnapshot;
    this.drawText(screen, String(snapshot.topScore), this.sx(864), this.sy(128), 0xffffffff, this.hudFont);
    this.drawText(screen, String(snapshot.score), this.sx(864), this.sy(228), 0xffffffff, this.hudFont);
    this.drawText(screen, String(snapshot.level), this.sx(864), this.sy(328), 0xffffffff, this.hudFont);
    this.drawText(screen, String(snapshot.lines), this.sx(864), this.sy(428), 0xffffffff, this.hudFont);
    if (snapshot.comboMultiplier > 0 && snapshot.comboTextOpacity > 0) {
      const alpha = Math.max(0, Math.min(255, Math.round(255 * snapshot.comboTextOpacity)));
      // 0xRRGGBBAA built arithmetically (0xfacc15 << 8 | alpha): the RGB and
      // alpha bytes don't overlap, so this avoids Roku's bitwise ToInt32 polyfill.
      this.drawText(screen, `BONUS! x ${snapshot.comboMultiplier + 1}`, this.sx(385), this.sy(320), 0xfacc1500 + alpha, this.titleFont);
    }
    if (snapshot.isGameOver) {
      screen.DrawRect(this.sx(BOARD_X + 36), this.sy(BOARD_Y + 230), this.toSize(208), this.toSize(88), 0x020617ee);
      this.drawText(screen, 'Game over', this.sx(BOARD_X + 68), this.sy(BOARD_Y + 284), 0xffffffff, this.hudFont);
    }
  }

  getHs2dDebugSnapshot(): unknown {
    return {
      source: 'HosantrisGameController',
      snapshot: {
        score: this.latestSnapshot.score,
        level: this.latestSnapshot.level,
        lines: this.latestSnapshot.lines,
        isGameOver: this.latestSnapshot.isGameOver,
        activePiece: this.latestSnapshot.activePiece.type,
        autoPlayer: this.controller.autoPlayer.enabled,
      },
      controllerPairing: this.context.controlManager?.getPairingState(),
    };
  }

  private ensureScene(): GameSceneRenderer | undefined {
    if (this.scene) {
      return this.scene;
    }
    const background = this.bitmapCache.getOrCreate(this.resolveAssetUri(HOSANTRIS_ASSETS.background));
    const stars = this.bitmapCache.getOrCreate(this.resolveAssetUri(HOSANTRIS_ASSETS.parallaxStars));
    const planet = this.bitmapCache.getOrCreate(this.resolveAssetUri(HOSANTRIS_ASSETS.parallaxPlanet));
    const far = this.bitmapCache.getOrCreate(this.resolveAssetUri(HOSANTRIS_ASSETS.parallaxFar));
    const near = this.bitmapCache.getOrCreate(this.resolveAssetUri(HOSANTRIS_ASSETS.parallaxNear));
    const logo = this.bitmapCache.getOrCreate(this.resolveAssetUri(HOSANTRIS_ASSETS.logo));
    const scorePanel = this.bitmapCache.getOrCreate(this.resolveAssetUri(HOSANTRIS_ASSETS.scorePanel));
    const nextPanel = this.bitmapCache.getOrCreate(this.resolveAssetUri(HOSANTRIS_ASSETS.nextPanel));
    // The board fill/frame and line flash are only drawn by the one-shot sprite
    // creators below, so they must be part of this readiness gate: on web,
    // getOrCreate returns undefined for a not-yet-preloaded uri, and a miss here
    // would leave the bucket and settled blocks permanently invisible.
    const boardFill = this.bitmapCache.getOrCreate(this.resolveAssetUri(HOSANTRIS_ASSETS.boardFill));
    const boardFrame = this.bitmapCache.getOrCreate(this.resolveAssetUri(HOSANTRIS_ASSETS.boardFrame));
    const lineFlash = this.bitmapCache.getOrCreate(this.resolveAssetUri(HOSANTRIS_ASSETS.lineFlash));
    if (!background || !stars || !planet || !far || !near || !logo || !scorePanel || !nextPanel || !boardFill || !boardFrame || !lineFlash || !this.ensureBlockRegions()) {
      return undefined;
    }
    const hs2dScene = Hs2dWorld.create({
      x: 0,
      y: 0,
      viewportWidth: this.screenWidth,
      viewportHeight: this.screenHeight,
      worldWidth: this.screenWidth,
      worldHeight: this.screenHeight,
      clearColor: 0x050816ff,
    });
    hs2dScene.addSceneLayer(new HosantrisBackgroundLayer(this.screenWidth, this.screenHeight, this.createScaledSource(background, this.screenWidth, this.screenHeight, false), [
      { source: stars, x: this.sx(-120), y: 0, parallaxX: 0.08, z: 1 },
      { source: planet, x: this.sx(-500), y: this.sy(76), parallaxX: 0.18, z: 2 },
      { source: far, x: this.sx(-210), y: this.sy(230), parallaxX: 0.36, z: 3 },
      { source: near, x: this.sx(-320), y: this.sy(370), parallaxX: 1, z: 4 },
      { source: this.createScaledSource(logo, this.toSize(64), this.toSize(320), true), x: this.sx(STATIC_LOGO_X), y: this.sy(STATIC_LOGO_Y), parallaxX: 0, z: 10 },
      { source: this.createScaledSource(scorePanel, this.toSize(360), this.toSize(420), true), x: this.sx(STATIC_SCORE_X), y: this.sy(STATIC_SCORE_Y), parallaxX: 0, z: 11 },
      { source: this.createScaledSource(nextPanel, this.toSize(360), this.toSize(160), true), x: this.sx(STATIC_NEXT_X), y: this.sy(STATIC_NEXT_Y), parallaxX: 0, z: 11 },
    ]));
    this.boardLayer = hs2dScene.addSceneLayer(new HosantrisCachedSpriteLayer('hosantris-board-static', this.toSize(BOARD_WIDTH + 28), this.toSize(BOARD_HEIGHT + 28)));
    this.dynamicLayer = hs2dScene.addSceneLayer(new HosantrisCachedSpriteLayer(
      'hosantris-dynamic',
      Math.max(1, this.screenWidth - this.sx(DYNAMIC_LAYER_X)),
      this.screenHeight
    ));
    this.dynamicLayer.setDrawPosition(this.sx(DYNAMIC_LAYER_X), 0);
    this.boardFrameLayer = hs2dScene.addSceneLayer(new HosantrisCachedSpriteLayer('hosantris-board-frame', this.toSize(BOARD_WIDTH + 28), this.toSize(BOARD_HEIGHT + 28)));
    this.createBoardSprites();
    this.createBlockPool();
    this.createPreviewBlockPool();
    this.createFlashPool();
    this.createBoardFrameSprite();
    this.createParticleSystem();
    hs2dScene.addHud(this);
    this.hs2dScene = hs2dScene;
    this.scene = hs2dScene.renderer;
    return this.scene;
  }

  private drawForeground(snapshot: TetrisSnapshot): void {
    if (!this.dynamicLayer) {
      return;
    }
    this.updateBoardLayer(snapshot);
    this.beginBlockPoolFrame();
    this.beginPreviewBlockPoolFrame();
    for (const cell of snapshot.ghostCells) {
      this.useBoardBlockSprite('ghost', cell.x, cell.y);
    }
    const rotateProgress = this.controller.getRotateBlockAnimationProgress();
    const activeFallOffset = this.controller.getActiveFallOffsetRows();
    const activeCells = this.controller.getRotationAnimationCells(snapshot.activePiece, rotateProgress);
    for (let i = 0; i < activeCells.length; i++) {
      const cell = activeCells[i];
      this.useBoardBlockSprite(cell.color, cell.x, cell.y + activeFallOffset);
    }
    this.updateNextSprites(snapshot.nextCells);
    this.updateLineFlashSprites(snapshot);
    this.finishBlockPoolFrame();
    this.finishPreviewBlockPoolFrame();
  }

  private updateBoardLayer(snapshot: TetrisSnapshot): void {
    const layer = this.boardLayer;
    if (!layer) {
      return;
    }
    layer.setDrawPosition(this.boardX(-14), this.boardY(-14));
    this.boardFrameLayer?.setDrawPosition(this.boardX(-14), this.boardY(-14));
    const renderState = this.controller.game.getRenderState();
    // Key on the board generation + the clearing-row SET only (not clearFrame:
    // that embeds a per-millisecond animation frame, which forced a 200-cell
    // resync + surface redraw every frame of the flash even though settled
    // cells never move during it — cell Y offsets are static zeros).
    const boardGeneration = renderState.boardGeneration;
    const clearingRowsSignature = renderState.clearingRowsSignature;
    if (
      this.lastBoardGeneration === boardGeneration &&
      this.lastClearingRowsSignature === clearingRowsSignature &&
      snapshot.bucketShakeX === this.boardOffsetX &&
      snapshot.bucketShakeY === this.boardOffsetY
    ) {
      return;
    }
    let allCellsSynced = true;
    for (let y = 0; y < TETRIS_BOARD_HEIGHT; y++) {
      for (let x = 0; x < TETRIS_BOARD_WIDTH; x++) {
        if (!this.updateSettledBoardCell(snapshot, x, y)) {
          allCellsSynced = false;
        }
      }
    }
    // Only latch the render key when every cell applied its region — a block
    // atlas that wasn't loaded yet must be retried, not frozen as an empty cell.
    if (allCellsSynced) {
      this.lastBoardGeneration = boardGeneration;
      this.lastClearingRowsSignature = clearingRowsSignature;
    }
    layer.invalidate();
  }

  private updateNextSprites(cells: TetrisCell[]): void {
    for (const cell of cells) {
      this.usePreviewBlockSprite(cell.color, this.sx(890 + cell.x * 24), this.sy(570 + cell.y * 24), this.toSize(22));
    }
  }

  private updateLineFlashSprites(snapshot: TetrisSnapshot): void {
    for (let i = 0; i < this.flashSprites.length; i++) {
      this.flashSprites[i].isUsed = false;
    }
    if (snapshot.lineFlashOpacity <= 0) {
      this.hideUnusedFlashSprites();
      return;
    }
    const regionKey = 'line.flash';
    const region = this.getRegion(regionKey, HOSANTRIS_ASSETS.lineFlash, this.toSize(LINE_FLASH_WIDTH), this.toSize(LINE_FLASH_HEIGHT));
    if (!region) {
      this.hideUnusedFlashSprites();
      return;
    }
    for (let i = 0; i < snapshot.clearingRows.length && i < this.flashSprites.length; i++) {
      const entry = this.flashSprites[i];
      const x = Math.round(this.boardX(-16) - this.sx(DYNAMIC_LAYER_X));
      const y = Math.round(this.boardY(snapshot.clearingRows[i] * CELL - 3));
      let didChange = false;
      if (entry.regionKey !== regionKey) {
        entry.sprite.SetRegion(region);
        entry.region = region;
        entry.regionKey = regionKey;
        didChange = true;
      }
      if (entry.x !== x || entry.y !== y) {
        entry.sprite.MoveTo(x, y);
        entry.x = x;
        entry.y = y;
        didChange = true;
      }
      if (!entry.isDrawable) {
        entry.sprite.SetDrawableFlag(true);
        entry.isDrawable = true;
        didChange = true;
      }
      entry.isUsed = true;
      if (didChange) {
        this.dynamicLayer?.invalidate();
      }
    }
    this.hideUnusedFlashSprites();
  }

  private hideUnusedFlashSprites(): void {
    for (let i = 0; i < this.flashSprites.length; i++) {
      const entry = this.flashSprites[i];
      if (entry.isUsed || !entry.isDrawable) {
        continue;
      }
      entry.sprite.SetDrawableFlag(false);
      entry.sprite.MoveTo(OFFSCREEN, OFFSCREEN);
      entry.x = OFFSCREEN;
      entry.y = OFFSCREEN;
      entry.isDrawable = false;
      this.dynamicLayer?.invalidate();
    }
  }

  private createBoardSprites(): void {
    if (this.settledBlockSprites.length > 0) {
      return;
    }
    const layer = this.boardLayer;
    if (!layer) {
      return;
    }
    const compositor = layer.getCompositor();
    const fillRegion = this.getRegion('board.fill', HOSANTRIS_ASSETS.boardFill, this.toSize(BOARD_WIDTH), this.toSize(BOARD_HEIGHT));
    const blockRegion = this.blockRegions.cyan;
    if (!fillRegion || !blockRegion) {
      return;
    }
    compositor.NewSprite(this.toSize(14), this.toSize(14), fillRegion, 1).SetDrawableFlag(true);
    for (let y = 0; y < TETRIS_BOARD_HEIGHT; y++) {
      for (let x = 0; x < TETRIS_BOARD_WIDTH; x++) {
        const sprite = compositor.NewSprite(OFFSCREEN, OFFSCREEN, blockRegion, 20);
        sprite.SetDrawableFlag(false);
        this.settledBlockSprites.push({ sprite, x: OFFSCREEN, y: OFFSCREEN, isDrawable: false });
      }
    }
    layer.invalidate();
  }

  private createBoardFrameSprite(): void {
    const layer = this.boardFrameLayer;
    if (!layer) {
      return;
    }
    const compositor = layer.getCompositor();
    const frameRegion = this.getRegion('board.frame', HOSANTRIS_ASSETS.boardFrame, this.toSize(BOARD_WIDTH + 28), this.toSize(BOARD_HEIGHT + 28));
    if (!frameRegion) {
      return;
    }
    compositor.NewSprite(0, 0, frameRegion, 1).SetDrawableFlag(true);
    layer.invalidate();
  }

  private createBlockPool(): void {
    if (this.blockSprites.length > 0) {
      return;
    }
    const layer = this.dynamicLayer;
    if (!layer) {
      return;
    }
    const compositor = layer.getCompositor();
    const region = this.blockRegions.cyan;
    if (!compositor || !region) {
      return;
    }
    for (let i = 0; i < DYNAMIC_BLOCK_POOL_SIZE; i++) {
      const sprite = compositor.NewSprite(OFFSCREEN, OFFSCREEN, region, 20);
      sprite.SetDrawableFlag(false);
      this.blockSprites.push({ sprite, isUsed: false, x: OFFSCREEN, y: OFFSCREEN, isDrawable: false });
    }
  }

  private createPreviewBlockPool(): void {
    if (this.previewBlockSprites.length > 0) {
      return;
    }
    const layer = this.dynamicLayer;
    if (!layer) {
      return;
    }
    const compositor = layer.getCompositor();
    const size = this.toSize(22);
    const region = this.getRegion(`cyan.${size}`, BLOCK_URIS.cyan, size, size);
    if (!compositor || !region) {
      return;
    }
    for (let i = 0; i < PREVIEW_BLOCK_POOL_SIZE; i++) {
      const sprite = compositor.NewSprite(OFFSCREEN, OFFSCREEN, region, 20);
      sprite.SetDrawableFlag(false);
      this.previewBlockSprites.push({ sprite, isUsed: false, x: OFFSCREEN, y: OFFSCREEN, isDrawable: false });
    }
  }

  private createFlashPool(): void {
    if (this.flashSprites.length > 0) {
      return;
    }
    const layer = this.dynamicLayer;
    if (!layer) {
      return;
    }
    const compositor = layer.getCompositor();
    const region = this.getRegion('line.flash', HOSANTRIS_ASSETS.lineFlash, this.toSize(LINE_FLASH_WIDTH), this.toSize(LINE_FLASH_HEIGHT));
    if (!compositor || !region) {
      return;
    }
    for (let i = 0; i < FLASH_POOL_SIZE; i++) {
      const sprite = compositor.NewSprite(OFFSCREEN, OFFSCREEN, region, 30);
      sprite.SetDrawableFlag(false);
      this.flashSprites.push({ sprite, isUsed: false, region, regionKey: 'line.flash', x: OFFSCREEN, y: OFFSCREEN, isDrawable: false });
    }
  }

  private beginBlockPoolFrame(): void {
    for (let i = 0; i < this.blockSprites.length; i++) {
      this.blockSprites[i].isUsed = false;
    }
  }

  private beginPreviewBlockPoolFrame(): void {
    for (let i = 0; i < this.previewBlockSprites.length; i++) {
      this.previewBlockSprites[i].isUsed = false;
    }
  }

  private finishBlockPoolFrame(): void {
    this.hideUnusedBlockSprites(this.blockSprites);
  }

  private finishPreviewBlockPoolFrame(): void {
    this.hideUnusedBlockSprites(this.previewBlockSprites);
  }

  private hideUnusedBlockSprites(pool: PooledSprite[]): void {
    const layer = this.dynamicLayer;
    for (let i = 0; i < pool.length; i++) {
      const entry = pool[i];
      if (entry.isUsed || !entry.isDrawable) {
        continue;
      }
      entry.sprite.SetDrawableFlag(false);
      entry.sprite.MoveTo(OFFSCREEN, OFFSCREEN);
      entry.x = OFFSCREEN;
      entry.y = OFFSCREEN;
      entry.isDrawable = false;
      layer?.invalidate();
    }
  }

  private useBoardBlockSprite(color: HosantrisBlockRegionKey, cellX: number, cellY: number): void {
    if (!this.isBoardCellVisible(cellX, cellY)) {
      return;
    }
    const size = this.toSize(CELL - 1);
    this.usePooledBlockSprite(this.blockSprites, color, this.boardX(cellX * CELL + 1), this.boardY(cellY * CELL + 1), size, `block.${color}`, this.blockRegions[color]);
  }

  private isBoardCellVisible(cellX: number, cellY: number): boolean {
    return cellX >= 0 && cellX < TETRIS_BOARD_WIDTH && cellY >= 0 && cellY < TETRIS_BOARD_HEIGHT;
  }

  private usePreviewBlockSprite(color: HosantrisBlockRegionKey, x: number, y: number, size: number): void {
    const regionKey = `preview.${color}.${size}`;
    const region = this.getRegion(regionKey, BLOCK_URIS[color], size, size);
    this.usePooledBlockSprite(this.previewBlockSprites, color, x, y, size, regionKey, region);
  }

  private usePooledBlockSprite(
    pool: PooledSprite[],
    _color: HosantrisBlockRegionKey,
    x: number,
    y: number,
    _size: number,
    regionKey: string,
    region: GameRegionSource | undefined
  ): void {
    if (!region) {
      return;
    }
    for (let i = 0; i < pool.length; i++) {
      const entry = pool[i];
      if (entry.isUsed) {
        continue;
      }
      entry.isUsed = true;
      const localX = Math.round(x - this.sx(DYNAMIC_LAYER_X));
      const localY = Math.round(y);
      let didChange = false;
      if (entry.regionKey !== regionKey) {
        entry.sprite.SetRegion(region);
        entry.region = region;
        entry.regionKey = regionKey;
        didChange = true;
      }
      if (entry.x !== localX || entry.y !== localY) {
        entry.sprite.MoveTo(localX, localY);
        entry.x = localX;
        entry.y = localY;
        didChange = true;
      }
      if (!entry.isDrawable) {
        entry.sprite.SetDrawableFlag(true);
        entry.isDrawable = true;
        didChange = true;
      }
      if (didChange) {
        this.dynamicLayer?.invalidate();
      }
      return;
    }
  }

  private emitParticlesForSnapshot(snapshot: TetrisSnapshot, previousSnapshot: TetrisSnapshot): void {
    const currentLockGeneration = this.controller.game.getLockGeneration();
    if (currentLockGeneration !== this.lastLockGeneration) {
      // The game records the just-locked piece's cells, so bursts cover
      // exactly those (≤4) instead of diffing all 200 board cells.
      const lockedCells = this.controller.game.getLastLockedCells();
      const lockedCount = this.controller.game.getLastLockedCellCount();
      for (let i = 0; i < lockedCount; i++) {
        this.emitParticleBurst({
          kind: 'sparkle',
          x: this.boardX(lockedCells[i].x * CELL + CELL / 2),
          y: this.boardY(lockedCells[i].y * CELL + CELL / 2),
          count: 2,
        });
      }
      this.lastLockGeneration = currentLockGeneration;
    }
    const isClearing = snapshot.clearingRows.length > 0;
    const wasClearing = previousSnapshot.clearingRows.length > 0;
    if (isClearing && !wasClearing) {
      for (let i = 0; i < snapshot.clearingRows.length; i++) {
        const row = snapshot.clearingRows[i];
        if (row < 0 || row >= TETRIS_BOARD_HEIGHT) {
          continue;
        }
        this.emitParticleBurst({
          kind: 'firework',
          x: this.boardX(BOARD_WIDTH / 2),
          y: this.boardY(row * CELL + CELL / 2),
          count: 8,
        });
      }
    }
    this.wasClearingRows = isClearing;
  }

  private resetRenderCache(): void {
    this.lastBoardGeneration = -1;
    this.lastClearingRowsSignature = -1;
    this.wasClearingRows = false;
    if (this.particles) {
      this.particles.clear();
    }
    for (let i = 0; i < this.settledBlockSprites.length; i++) {
      const entry = this.settledBlockSprites[i];
      entry.color = undefined;
      entry.x = OFFSCREEN;
      entry.y = OFFSCREEN;
      entry.isDrawable = false;
      entry.sprite.SetDrawableFlag(false);
      entry.sprite.MoveTo(OFFSCREEN, OFFSCREEN);
    }
    if (this.boardLayer) {
      this.boardLayer.invalidate();
    }
  }

  private createParticleSystem(): void {
    if (this.particles || !this.dynamicLayer) {
      return;
    }
    const compositor = this.dynamicLayer.getCompositor();
    this.particles = new CompositorParticleSystem({
      compositor,
      regions: createDefaultCompositorParticleRegions(compositor),
      poolSize: 64,
    });
  }

  private emitParticleBurst(options: HosantrisParticleBurst): void {
    if (!this.particles) {
      return;
    }
    if (this.controller.autoPlayer.enabled) {
      return;
    }
    this.particles.emitForEmitter({
      kind: options.kind,
      x: options.x - this.sx(DYNAMIC_LAYER_X),
      y: options.y,
      rateMs: 1,
      burstSize: options.count,
      accumulatorMs: 0,
    }, PARTICLE_CAMERA);
  }

  private ensureBlockRegions(): boolean {
    const keys: HosantrisBlockRegionKey[] = ['cyan', 'blue', 'orange', 'yellow', 'green', 'purple', 'red', 'ghost'];
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      if (!this.blockRegions[key]) {
        const boardBlockSize = this.toSize(CELL - 1);
        const region = this.getRegion(`block.${key}`, BLOCK_URIS[key], boardBlockSize, boardBlockSize);
        if (!region) {
          return false;
        }
        this.blockRegions[key] = region;
      }
    }
    return true;
  }

  /** Returns false when the cell could not sync (block region not loaded yet). */
  private updateSettledBoardCell(snapshot: TetrisSnapshot, cellX: number, cellY: number): boolean {
    const index = cellY * TETRIS_BOARD_WIDTH + cellX;
    const entry = this.settledBlockSprites[index];
    if (!entry) {
      return false;
    }
    const color = snapshot.board[index];
    if (!color) {
      if (entry.isDrawable) {
        entry.sprite.SetDrawableFlag(false);
        entry.sprite.MoveTo(OFFSCREEN, OFFSCREEN);
        entry.isDrawable = false;
      }
      entry.color = undefined;
      return true;
    }
    const x = Math.round(this.toSize(cellX * CELL + 15));
    const y = Math.round(this.toSize(cellY * CELL + 15 + snapshot.boardCellYOffset[index]));
    if (entry.color !== color) {
      const region = this.blockRegions[color];
      if (!region) {
        // Atlas frame not ready: hide the sprite (never draw a region-less
        // sprite — that is the empty-square bug) and retry on the next sync.
        if (entry.isDrawable) {
          entry.sprite.SetDrawableFlag(false);
          entry.sprite.MoveTo(OFFSCREEN, OFFSCREEN);
          entry.isDrawable = false;
        }
        entry.color = undefined;
        return false;
      }
      entry.sprite.SetRegion(region);
      entry.color = color;
    }
    if (entry.x !== x || entry.y !== y) {
      entry.sprite.MoveTo(x, y);
      entry.x = x;
      entry.y = y;
    }
    if (!entry.isDrawable) {
      entry.sprite.SetDrawableFlag(true);
      entry.isDrawable = true;
    }
    return true;
  }

  private getRegion(key: string, uri: string, width: number, height: number): GameRegionSource | undefined {
    const existing = this.regions[key];
    if (existing) {
      return existing;
    }
    const source = this.bitmapCache.getOrCreate(this.resolveAssetUri(uri));
    if (!source) {
      return undefined;
    }
    const bitmap = this.createBitmapSurface(width, height, true);
    bitmap.Clear(0x00000000);
    // The ghost/landing preview art is a near-black fill; over the dark board it
    // reads as an empty (or "blacked-out settled") cell, so players think their
    // settled blocks vanished. Skip the art and draw a bright translucent outline
    // instead, so the landing hint is unmistakably a preview, never a missing block.
    if (key === `block.${'ghost' as HosantrisBlockRegionKey}`) {
      this.paintGhostOverlay(bitmap, width, height);
    } else {
      bitmap.DrawScaledObject(0, 0, width / source.GetWidth(), height / source.GetHeight(), source);
    }
    const region = this.createRegion(bitmap, 0, 0, width, height);
    this.regions[key] = region;
    return region;
  }

  /**
   * Draws the ghost/landing hint as a legible neon frame with a faint interior
   * wash instead of a near-black fill. Uses only DrawRect (roBitmap on device /
   * canvas on web both support RGBA fills), so it stays Roku-safe.
   */
  private paintGhostOverlay(bitmap: HosantrisSurface, width: number, height: number): void {
    // Interior lift: a translucent cyan wash so the cell no longer reads as void.
    bitmap.DrawRect(0, 0, width, height, 0x38bdf826);
    const t = Math.max(1, Math.round(width / 12));
    // Bright cyan frame (RGBA end-to-end, matches the board's neon accent).
    bitmap.DrawRect(0, 0, width, t, 0x7dd3fccc);
    bitmap.DrawRect(0, height - t, width, t, 0x7dd3fccc);
    bitmap.DrawRect(0, 0, t, height, 0x7dd3fccc);
    bitmap.DrawRect(width - t, 0, t, height, 0x7dd3fccc);
  }

  private createScaledSource(source: GameBitmapSource, width: number, height: number, alphaEnabled: boolean): GameBitmapSource {
    const bitmap = this.createBitmapSurface(width, height, alphaEnabled);
    bitmap.Clear(alphaEnabled ? 0x00000000 : 0x050816ff);
    bitmap.DrawScaledObject(0, 0, width / source.GetWidth(), height / source.GetHeight(), source);
    return bitmap;
  }

  private createRegion(source: GameBitmapSource, x: number, y: number, width: number, height: number): GameRegionSource {
    // @ts-expect-error - Roku accepts roRegion bitmap region args, but the shared global overload is narrower.
    return CreateObject<GameRegionSource>('roRegion', source, x, y, width, height);
  }

  private createBitmapSurface(width: number, height: number, alphaEnabled: boolean): HosantrisSurface {
    return CreateObject<HosantrisSurface>('roBitmap', { width, height, AlphaEnable: alphaEnabled } as unknown as string);
  }

  private resolveAssetUri(uri: string): string {
    return resolveGameAssetUri(this.context, uri);
  }

  private playMusic(): void {
    if (this.context.audioManager.playMusic('hosantris.music', 0.09)) {
      return;
    }
    try {
      if (!this.fallbackMusic) {
        this.fallbackMusic = CreateObject<GameAudioResource>('roAudioResource', HOSANTRIS_AUDIO.music, 1);
      }
      if (!this.fallbackMusic.PlayLoop?.(0.09)) {
        this.fallbackMusic.Trigger(0.09, 0);
      }
    } catch (error) {
      console.warn('[hosantris] Could not play fallback music', error);
    }
  }

  private playSfx(name: HosantrisSoundName, volume: number): void {
    if (this.controller.autoPlayer.enabled) {
      return;
    }
    this.context.audioManager.playSfx(`hosantris.${name}`, volume / 100, 0);
  }

  private drawText(screen: GameScreen, text: string, x: number, y: number, color: number, font: unknown): void {
    screen.DrawText(text, Math.round(x), Math.round(y), color, font);
  }

  private boardX(localX: number): number {
    return this.sx(BOARD_X + this.boardOffsetX + localX);
  }

  private boardY(localY: number): number {
    return this.sy(BOARD_Y + this.boardOffsetY + localY);
  }

  private sx(value: number): number {
    return value * this.renderScale;
  }

  private sy(value: number): number {
    return value * this.renderScale;
  }

  private toSize(value: number): number {
    return Math.max(1, Math.round(value * this.renderScale));
  }

  private getParallaxCameraX(snapshot: TetrisSnapshot): number {
    const phaseMs = this.elapsedMs % PARALLAX_PERIOD_MS;
    const travelMs = phaseMs <= 60000 ? phaseMs : PARALLAX_PERIOD_MS - phaseMs;
    return Math.floor(snapshot.score * 0.02 + snapshot.lines * 8 + travelMs * PARALLAX_PIXELS_PER_MS);
  }

  private updateStats(deltaMs: number): void {
    this.frameCount++;
    this.fpsElapsedMs += deltaMs;
    if (this.fpsElapsedMs < 1000) {
      return;
    }
    const fps = Math.floor(this.frameCount * 1000 / this.fpsElapsedMs);
    const particleCount = this.particles ? this.particles.getActiveCount() : 0;
    console.info(`[hosantris] fps: ${fps} renderer: fast-compositor particles: ${particleCount}`);
    this.frameCount = 0;
    this.fpsElapsedMs = 0;
  }
}
