/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { GameBitmapCache } from '@hs-src/hosanna-game/assets/GameBitmapCache';
import { drawTiledParallaxLayer } from '@hs-src/hosanna-game/camera/GameCamera';
import type { GameCamera } from '@hs-src/hosanna-game/camera/GameCamera';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameBitmapSource, GameController, GameScreen } from '@hs-src/hosanna-game/core/types';
import {
  RampageCityDirection,
  RampageCityGame,
  RampageCityInputState,
  RampageCitySnapshot,
  RampageCitySound,
} from './RampageCityGame';
import { Hs2dWorld } from '@hs-src/hosanna-game/hosanna2d';
import type { SpriteFrame } from '@hs-src/hosanna-game/sprite/Sprite';
import { CompositorSurfaceLayer, GameSceneRenderer } from '@hs-src/hosanna-game/scene';
import { resolveGameAssetBundleUri } from '../assetBundles';
import { ButtonPressBuffer, directionFromInputs, GameDrawHelpers, wasPressed } from '../GameDrawHelpers';
import { SpriteSheetDrawHelper } from '../SpriteSheetDrawHelper';
import type { GameExampleContext } from '../types';

const DIRECTIONS: Record<string, RampageCityDirection> = {
  left: 'left',
  right: 'right',
  up: 'up',
  down: 'down',
};

const SOUND_VOLUME: Record<RampageCitySound, number> = {
  punch: 0.34,
  crumble: 0.48,
  eat: 0.34,
  hurt: 0.38,
  win: 0.54,
};

const RAMPAGE_CITY_PARALLAX_FAR_KEY = 'parallax.skylineFar';
const RAMPAGE_CITY_PARALLAX_NEAR_KEY = 'parallax.skylineNear';
const RAMPAGE_CITY_SPRITE_SHEET_KEY = 'sprites.city';
const RAMPAGE_CITY_PLAYER_SPRITE_SHEET_KEY = 'sprites.monster';
const RAMPAGE_CITY_PARALLAX_FAR_URI_FALLBACK = 'pkg:/asset-bundles/rampage-city/images/parallax-skyline-far.png';
const RAMPAGE_CITY_PARALLAX_NEAR_URI_FALLBACK = 'pkg:/asset-bundles/rampage-city/images/parallax-skyline-near.png';
const RAMPAGE_CITY_SPRITE_SHEET_URI_FALLBACK = 'pkg:/asset-bundles/rampage-city/images/rampage-city-sprites.png';
const RAMPAGE_CITY_PLAYER_SPRITE_SHEET_URI_FALLBACK = 'pkg:/asset-bundles/rampage-city/images/rampage-city-monster.png';
const PLAYER_FRAME_WIDTH = 80;
const PLAYER_FRAME_HEIGHT = 112;
const PLAYER_MAX_HEALTH = 100;
const HEALTH_BAR_X = 338;
const HEALTH_BAR_Y = 88;
const HEALTH_BAR_WIDTH = 210;
const HEALTH_BAR_HEIGHT = 18;
const PLAYER_FRAMES: Record<string, SpriteFrame> = {
  idle: { x: 0, y: 0, width: 80, height: 112 },
  walkA: { x: 80, y: 0, width: 80, height: 112 },
  walkB: { x: 160, y: 0, width: 80, height: 112 },
  jump: { x: 240, y: 0, width: 80, height: 112 },
  duck: { x: 320, y: 0, width: 80, height: 112 },
  climb: { x: 400, y: 0, width: 80, height: 112 },
  punch: { x: 480, y: 0, width: 80, height: 112 },
  hurt: { x: 560, y: 0, width: 80, height: 112 },
};
const WINDOW_FRAMES: Record<string, SpriteFrame> = {
  lit: { x: 0, y: 128, width: 40, height: 32 },
  dark: { x: 40, y: 128, width: 40, height: 32 },
  cracked: { x: 80, y: 128, width: 40, height: 32 },
  broken: { x: 120, y: 128, width: 40, height: 32 },
  soldier: { x: 160, y: 128, width: 40, height: 32 },
  food: { x: 200, y: 128, width: 40, height: 32 },
  person: { x: 240, y: 128, width: 40, height: 32 },
  rubble: { x: 280, y: 128, width: 40, height: 32 },
};
const HELICOPTER_FRAME = { x: 320, y: 128, width: 80, height: 40 };
const ENEMY_FRAMES: Record<string, SpriteFrame> = {
  soldierA: { x: 0, y: 176, width: 42, height: 56 },
  soldierB: { x: 48, y: 176, width: 42, height: 56 },
  tank: { x: 104, y: 176, width: 96, height: 48 },
};
const RENDER_PAD = 96;
const CAMERA_ZOOM_MIN = 0.8;
const CAMERA_ZOOM_MAX = 1.35;
const CAMERA_ZOOM_STEP = 0.06;
// Backdrop depth stack (world ground line is y=650; the road fills 650..760).
const PARALLAX_FAR_FACTOR = 0.04;
const PARALLAX_MID_FACTOR = 0.085;
const PARALLAX_NEAR_FACTOR = 0.16;
// The mid band reuses the near-skyline art at half size, bottom-anchored to
// the horizon, so two bitmaps give three skyline depths.
const PARALLAX_MID_SCALE = 0.5;
const PARALLAX_HORIZON_Y = 655;
const CLOUD_DRIFT_PX_PER_SEC = 9;
const CLOUD_BAND_PERIOD_PX = 920;
const ROAD_STRIP_TOP_Y = 728;
const ROAD_STRIP_PARALLAX = 1.3;
const ROAD_JOINT_PERIOD = 64;
const ROAD_DASH_PERIOD = 84;
const ROAD_MANHOLE_PERIOD = 320;

type RampageCitySceneSurface = GameBitmapSource & {
  Clear(color?: number): void;
  DrawObject(x: number, y: number, source: unknown): boolean;
  DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: unknown): boolean;
  DrawRotatedObject(x: number, y: number, angle: number, source: unknown): boolean;
  DrawText(text: string, x: number, y: number, color: number, font: unknown): boolean;
  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean;
};

/**
 * Typed host the scene layers pull camera/drift state and draw calls from.
 * Interface-method dispatch replaces the previous getter/draw lambdas passed
 * into layer constructors — closure invocation is the slow path on Roku,
 * plain method calls are cheap.
 */
interface RampageCitySceneHost {
  getSceneCameraX(): number;
  getRenderScale(): number;
  getCloudDriftPx(): number;
  getRoadStripScrollPx(): number;
  drawBackdrop(screen: GameScreen, scale: number, cameraX: number, cloudDriftPx: number): void;
  drawForeground(screen: GameScreen): void;
  drawRoadStrip(screen: GameScreen): void;
}

class RampageCityParallaxSceneLayer extends CompositorSurfaceLayer {
  private lastCameraX = -999999;
  private lastScale = -1;
  private lastDriftPx = -999999;

  constructor(width: number, height: number, private readonly host: RampageCitySceneHost) {
    super('rampage-city-parallax', width, height, false, 0x7dd3fcff);
  }

  override update(_camera: GameCamera): void {
    const cameraX = floorToInt(this.host.getSceneCameraX());
    const scale = this.host.getRenderScale();
    const driftPx = this.host.getCloudDriftPx();
    if (cameraX !== this.lastCameraX || scale !== this.lastScale || driftPx !== this.lastDriftPx) {
      this.lastCameraX = cameraX;
      this.lastScale = scale;
      this.lastDriftPx = driftPx;
      this.markDirty();
    }
  }

  override render(): void {
    if (!this.isDirty || !this.surface) return;
    const screen = new RampageCitySurfaceScreen(this.surface);
    this.host.drawBackdrop(screen, this.host.getRenderScale(), this.host.getSceneCameraX(), this.host.getCloudDriftPx());
    this.isDirty = false;
  }
}

// Road-edge strip composed in front of the gameplay layer. It scrolls faster
// than the world (parallax > 1) so the street reads as passing close to the
// camera. Kept to a short band at the very bottom of the screen so it never
// covers the player or ground enemies.
class RampageCityRoadStripSceneLayer extends CompositorSurfaceLayer {
  private lastOffset = -999999;

  constructor(width: number, height: number, drawYPx: number, private readonly host: RampageCitySceneHost) {
    super('rampage-city-road-strip', width, height, false, 0x232b37ff);
    this.drawY = drawYPx;
  }

  override update(_camera: GameCamera): void {
    const offset = this.host.getRoadStripScrollPx();
    if (offset !== this.lastOffset) {
      this.lastOffset = offset;
      this.markDirty();
    }
  }

  override render(): void {
    if (!this.isDirty || !this.surface) return;
    this.host.drawRoadStrip(new RampageCitySurfaceScreen(this.surface));
    this.isDirty = false;
  }
}

class RampageCityForegroundSceneLayer extends CompositorSurfaceLayer {
  constructor(width: number, height: number, private readonly host: RampageCitySceneHost) {
    super('rampage-city-foreground', width, height, true, 0x00000000);
  }

  override update(_camera: GameCamera): void {
    this.markDirty();
  }

  override render(): void {
    if (!this.surface) return;
    const screen = new RampageCitySurfaceScreen(this.surface);
    screen.Clear(0x00000000);
    this.host.drawForeground(screen);
    this.isDirty = false;
  }
}

function floorToInt(value: number): number {
  const result = Math.trunc(value);
  return value < 0 && value !== result ? result - 1 : result;
}

function positiveModulo(value: number, divisor: number): number {
  if (divisor <= 0) {
    return 0;
  }
  const result = value % divisor;
  return result < 0 ? result + divisor : result;
}

// Colors throughout this controller are RGBA (0xRRGGBBAA) — the same format
// roScreen/WebRoScreen and Roku draw2d surfaces take natively, so no per-call
// conversion happens here.
class RampageCitySurfaceScreen implements GameScreen {
  constructor(private readonly surface: RampageCitySceneSurface) {}

  Clear(color?: number): void {
    this.surface.Clear(color);
  }

  DrawObject(x: number, y: number, source: GameBitmapSource): boolean {
    return this.surface.DrawObject(x, y, source);
  }

  DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: GameBitmapSource): boolean {
    return this.surface.DrawScaledObject(x, y, scaleX, scaleY, source);
  }

  DrawRotatedObject(x: number, y: number, angle: number, source: GameBitmapSource): boolean {
    return this.surface.DrawRotatedObject(x, y, angle, source);
  }

  DrawText(text: string, x: number, y: number, color: number, font: unknown): boolean {
    return this.surface.DrawText(text, x, y, color, font);
  }

  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean {
    return this.surface.DrawRect(x, y, width, height, color);
  }
}

export class RampageCityGameController implements GameController, RampageCitySceneHost {
  private readonly game = new RampageCityGame();
  private readonly draw = new GameDrawHelpers();
  private readonly sprites = new SpriteSheetDrawHelper();
  private readonly bitmapCache = new GameBitmapCache();
  private readonly actionBuffer = new ButtonPressBuffer(240);
  private readonly parallaxFarUri: string;
  private readonly parallaxNearUri: string;
  private readonly spriteSheetUri: string;
  private readonly playerSpriteSheetUri: string;
  private readonly input: RampageCityInputState = {
    direction: '',
    action: false,
  };
  private latestSnapshot = this.game.getRenderSnapshot();
  private hs2dScene: Hs2dWorld | undefined;
  private scene: GameSceneRenderer | undefined;
  private lastPlayerX = this.latestSnapshot.player.x;
  private fpsElapsedMs = 0;
  private frameCount = 0;
  private cameraZoom = 1;

  constructor(private readonly context: GameExampleContext) {
    this.parallaxFarUri = resolveGameAssetBundleUri(context, 'rampage-city', RAMPAGE_CITY_PARALLAX_FAR_KEY, RAMPAGE_CITY_PARALLAX_FAR_URI_FALLBACK);
    this.parallaxNearUri = resolveGameAssetBundleUri(context, 'rampage-city', RAMPAGE_CITY_PARALLAX_NEAR_KEY, RAMPAGE_CITY_PARALLAX_NEAR_URI_FALLBACK);
    this.spriteSheetUri = resolveGameAssetBundleUri(context, 'rampage-city', RAMPAGE_CITY_SPRITE_SHEET_KEY, RAMPAGE_CITY_SPRITE_SHEET_URI_FALLBACK);
    this.playerSpriteSheetUri = resolveGameAssetBundleUri(context, 'rampage-city', RAMPAGE_CITY_PLAYER_SPRITE_SHEET_KEY, RAMPAGE_CITY_PLAYER_SPRITE_SHEET_URI_FALLBACK);
  }

  update(deltaMs: number, inputs: GameInput[]): void {
    if (wasPressed(inputs, 'back')) {
      this.context.navigateToMenu();
      return;
    }
    this.input.direction = directionFromInputs(inputs, this.input.direction, DIRECTIONS);
    this.actionBuffer.update(deltaMs, wasPressed(inputs, 'ok'));
    if (this.actionBuffer.isActive) {
      const snapshot = this.game.getRenderSnapshot();
      if (snapshot.isGameOver || snapshot.isWon) {
        this.game.reset();
        this.actionBuffer.consume();
      } else {
        this.input.action = true;
      }
    }
    this.latestSnapshot = this.game.tick(deltaMs, this.input);
    if (this.input.action && this.latestSnapshot.player.punchMs > 0) {
      this.actionBuffer.consume();
    }
    this.playSoundEvents(this.latestSnapshot.soundEvents);
    this.input.action = false;
    this.updateStats(deltaMs);
  }

  render(screen: GameScreen): void {
    const scene = this.ensureScene();
    scene.renderFrame(screen);
    this.lastPlayerX = this.latestSnapshot.player.x;
  }

  drawHud(screen: GameScreen): void {
    const snapshot = this.latestSnapshot;
    this.draw.text(screen, 'Rampage City', 34, 48, 0x0f172aff, this.draw.titleFont);
    this.draw.text(screen, `Score ${snapshot.score}  City ${snapshot.city}`, 34, 86, 0x0f172aff);
    this.drawHealthBar(screen, snapshot);
    this.draw.text(screen, snapshot.message || 'Arrows move/climb. OK punches or jumps.', 34, this.context.screenHeight - 34, 0x0f172aff, this.draw.smallFont);
  }

  /** RampageCitySceneHost */
  drawForeground(screen: GameScreen): void {
    const snapshot = this.latestSnapshot;
    const scale = this.getRenderScale();
    const cameraX = snapshot.cameraX;
    this.drawRoad(screen, scale, cameraX);
    for (const building of snapshot.buildings) {
      if (!this.isHorizontallyVisible(building.x, building.width, cameraX, snapshot.viewportWidth, RENDER_PAD)) {
        continue;
      }
      const color = building.isCollapsed ? 0x3f3f46ff : 0x334155ff;
      const height = building.height * (1 - building.collapseProgress * 0.82);
      const buildingX = (building.x - cameraX) * scale;
      const buildingTopY = (building.y + building.height - height) * scale;
      this.draw.rect(screen, (building.x - 8 - cameraX) * scale, 650 * scale, (building.width + 16) * scale, 8 * scale, 0x0f172a30);
      this.draw.rect(screen, buildingX, buildingTopY, building.width * scale, height * scale, color);
      if (!building.isCollapsed) {
        this.draw.rect(screen, buildingX, buildingTopY, building.width * scale, 5 * scale, 0x232d3cff);
        this.draw.rect(screen, buildingX, buildingTopY, 4 * scale, height * scale, 0x42526bff);
        this.draw.rect(screen, buildingX + (building.width - 4) * scale, buildingTopY, 4 * scale, height * scale, 0x283243ff);
        this.draw.rect(screen, buildingX, buildingTopY, building.width * scale, Math.max(8, height * building.damage / building.maxDamage) * scale, this.withOpacity(0x171717ff, 0.2 + building.collapseProgress * 0.4));
      }
    }
    for (const window of snapshot.windows) {
      if (!this.isHorizontallyVisible(window.x, window.width, cameraX, snapshot.viewportWidth, RENDER_PAD)) {
        continue;
      }
      const building = this.findBuilding(snapshot, window.buildingId);
      if (!building || building.isCollapsed || building.collapseProgress >= 1) {
        continue;
      }
      const collapseOffset = building.height * building.collapseProgress;
      const frame = this.getWindowFrame(window, building);
      const opacity = 1 - building.collapseProgress * 0.75;
      if (opacity <= 0.05) {
        continue;
      }
      if (!this.sprites.drawFrame(screen, this.spriteSheetUri, frame, (window.x - cameraX) * scale, (window.y + collapseOffset) * scale, window.width * scale, window.height * scale)) {
        if (window.isBroken) continue;
        const color = window.kind === 'person' ? 0xffd166ff : window.kind === 'food' ? 0x22c55eff : window.kind === 'soldier' ? 0xef4444ff : 0xbae6fdff;
        this.draw.rect(screen, (window.x - cameraX) * scale, (window.y + collapseOffset) * scale, window.width * scale, window.height * scale, this.withOpacity(color, opacity));
      }
      if (window.kind === 'soldier' && !window.isBroken) {
        this.drawWindowSoldierGun(screen, snapshot, window, collapseOffset, scale, cameraX, opacity);
      }
    }
    for (const helicopter of snapshot.helicopters) {
      if (!this.isHorizontallyVisible(helicopter.x, helicopter.width, cameraX, snapshot.viewportWidth, RENDER_PAD)) {
        continue;
      }
      const x = (helicopter.x - cameraX) * scale;
      const y = helicopter.y * scale;
      const didDraw = helicopter.facing < 0
        ? this.sprites.drawFrameFlipped(screen, this.spriteSheetUri, HELICOPTER_FRAME, x, y, helicopter.width * scale, helicopter.height * scale)
        : this.sprites.drawFrame(screen, this.spriteSheetUri, HELICOPTER_FRAME, x, y, helicopter.width * scale, helicopter.height * scale);
      if (!didDraw) {
        this.draw.rect(screen, x, y, helicopter.width * scale, helicopter.height * scale, 0x64748bff);
      }
    }
    for (const enemy of snapshot.groundEnemies) {
      if (!this.isHorizontallyVisible(enemy.x, enemy.width, cameraX, snapshot.viewportWidth, RENDER_PAD)) {
        continue;
      }
      const frame = enemy.kind === 'tank' ? ENEMY_FRAMES.tank : Math.floor(snapshot.elapsedMs / 160) % 2 === 0 ? ENEMY_FRAMES.soldierA : ENEMY_FRAMES.soldierB;
      const x = (enemy.x - cameraX) * scale;
      const y = enemy.y * scale;
      const didDraw = enemy.facing < 0
        ? this.sprites.drawFrameFlipped(screen, this.spriteSheetUri, frame, x, y, enemy.width * scale, enemy.height * scale)
        : this.sprites.drawFrame(screen, this.spriteSheetUri, frame, x, y, enemy.width * scale, enemy.height * scale);
      if (!didDraw) {
        this.draw.rect(screen, x, y, enemy.width * scale, enemy.height * scale, enemy.kind === 'tank' ? 0x166534ff : 0x991b1bff);
      }
    }
    for (const projectile of snapshot.projectiles) {
      if (!this.isHorizontallyVisible(projectile.x, projectile.width, cameraX, snapshot.viewportWidth, RENDER_PAD)) {
        continue;
      }
      this.draw.rect(screen, (projectile.x - cameraX) * scale, projectile.y * scale, projectile.width * scale, projectile.height * scale, 0xfff7adff);
    }
    for (const debris of snapshot.debris) {
      if (!this.isHorizontallyVisible(debris.x, debris.width, cameraX, snapshot.viewportWidth, RENDER_PAD)) {
        continue;
      }
      this.draw.rect(screen, (debris.x - cameraX) * scale, debris.y * scale, debris.width * scale, debris.height * scale, this.withOpacity(0x94a3b8ff, debris.opacity));
    }
    const player = snapshot.player;
    const frame = this.getPlayerFrame(snapshot);
    const playerX = (player.x - cameraX - 5) * scale;
    const playerY = player.y * scale;
    const didDrawPlayer = player.facing < 0
      ? this.sprites.drawFrameFlipped(screen, this.playerSpriteSheetUri, frame, playerX, playerY, PLAYER_FRAME_WIDTH * scale, PLAYER_FRAME_HEIGHT * scale)
      : this.sprites.drawFrame(screen, this.playerSpriteSheetUri, frame, playerX, playerY, PLAYER_FRAME_WIDTH * scale, PLAYER_FRAME_HEIGHT * scale);
    if (!didDrawPlayer) {
      this.draw.rect(screen, (player.x - cameraX) * scale, player.y * scale, player.width * scale, player.height * scale, player.isGroundPounding ? 0xf97316ff : 0x22c55eff);
    }
    if (player.punchMs > 0) {
      const punchX = player.facing > 0 ? player.x + player.width : player.x - 28;
      this.draw.rect(screen, (punchX - cameraX) * scale, (player.y + 30) * scale, 28 * scale, 26 * scale, 0xffd166ff);
    }
  }

  private ensureScene(): GameSceneRenderer {
    if (this.scene) return this.scene;
    const hs2dScene = Hs2dWorld.create({
      x: 0,
      y: 0,
      viewportWidth: this.context.screenWidth,
      viewportHeight: this.context.screenHeight,
      worldWidth: this.context.screenWidth,
      worldHeight: this.context.screenHeight,
      clearColor: 0x7dd3fcff,
    });
    hs2dScene.addSceneLayer(new RampageCityParallaxSceneLayer(this.context.screenWidth, this.context.screenHeight, this));
    hs2dScene.addSceneLayer(new RampageCityForegroundSceneLayer(this.context.screenWidth, this.context.screenHeight, this));
    const roadStripTopPx = floorToInt(ROAD_STRIP_TOP_Y * this.getRenderScale());
    hs2dScene.addSceneLayer(new RampageCityRoadStripSceneLayer(
      this.context.screenWidth,
      Math.max(1, this.context.screenHeight - roadStripTopPx),
      roadStripTopPx,
      this,
    ));
    hs2dScene.addHud(this);
    this.hs2dScene = hs2dScene;
    this.scene = hs2dScene.renderer;
    return this.scene;
  }

  /** RampageCitySceneHost */
  getSceneCameraX(): number {
    return this.latestSnapshot.cameraX;
  }

  /** RampageCitySceneHost */
  getRenderScale(): number {
    const snapshot = this.latestSnapshot;
    return Math.min(this.context.screenWidth / snapshot.viewportWidth, this.context.screenHeight / snapshot.worldHeight) * this.cameraZoom;
  }

  // Quantized to 2px steps so the parallax surface only re-renders a few times
  // a second while the camera is idle (matters on Roku).
  /** RampageCitySceneHost */
  getCloudDriftPx(): number {
    return floorToInt(this.latestSnapshot.elapsedMs * (CLOUD_DRIFT_PX_PER_SEC / 1000) / 2) * 2;
  }

  /** RampageCitySceneHost */
  getRoadStripScrollPx(): number {
    return floorToInt(this.latestSnapshot.cameraX * ROAD_STRIP_PARALLAX * this.getRenderScale());
  }

  /** RampageCitySceneHost */
  drawBackdrop(screen: GameScreen, scale: number, cameraX: number, cloudDriftPx: number): void {
    const width = this.context.screenWidth;
    const height = this.context.screenHeight;
    screen.Clear(0x7dd3fcff);
    const far = this.bitmapCache.getOrCreate(this.parallaxFarUri);
    const near = this.bitmapCache.getOrCreate(this.parallaxNearUri);
    if (!far && !near) {
      this.drawFallbackScenery(screen, scale, cameraX);
    }
    drawTiledParallaxLayer(screen, {
      bitmap: far,
      cameraX,
      screenWidth: width,
      screenHeight: height,
      scrollFactorX: PARALLAX_FAR_FACTOR,
      renderScale: scale,
    });
    this.drawSun(screen, scale, cameraX);
    this.drawClouds(screen, scale, cameraX, cloudDriftPx);
    // Stepped haze bands push the far skyline back before the mid band draws
    // over it (multiple low-alpha steps so no band edge reads as a line).
    this.draw.rect(screen, 0, 320 * scale, width, 60 * scale, 0xe0f2fe12);
    this.draw.rect(screen, 0, 380 * scale, width, 60 * scale, 0xe0f2fe1c);
    this.draw.rect(screen, 0, 440 * scale, width, (PARALLAX_HORIZON_Y - 440) * scale, 0xe0f2fe26);
    if (near) {
      const midScale = scale * PARALLAX_MID_SCALE;
      const midHeight = near.GetHeight() * midScale;
      drawTiledParallaxLayer(screen, {
        bitmap: near,
        cameraX,
        screenY: PARALLAX_HORIZON_Y * scale - midHeight,
        screenWidth: width,
        screenHeight: midHeight,
        scrollFactorX: PARALLAX_MID_FACTOR,
        renderScale: midScale,
      });
      this.draw.rect(screen, 0, 470 * scale, width, 90 * scale, 0xe0f2fe16);
      this.draw.rect(screen, 0, 560 * scale, width, (PARALLAX_HORIZON_Y - 560) * scale, 0xe0f2fe22);
    }
    drawTiledParallaxLayer(screen, {
      bitmap: near,
      cameraX,
      screenWidth: width,
      screenHeight: height,
      scrollFactorX: PARALLAX_NEAR_FACTOR,
      renderScale: scale,
    });
  }

  private drawSun(screen: GameScreen, scale: number, cameraX: number): void {
    const x = this.context.screenWidth - 420 - cameraX * 0.02 * scale;
    const y = 110 * scale;
    this.draw.rect(screen, x - 12, y - 12, 104, 104, 0xfde68a55);
    this.draw.rect(screen, x, y, 80, 80, 0xfcd34dcc);
    this.draw.rect(screen, x + 10, y + 10, 60, 60, 0xfef08aff);
  }

  private drawClouds(screen: GameScreen, scale: number, cameraX: number, driftPx: number): void {
    const width = this.context.screenWidth;
    const offset = positiveModulo(cameraX * 0.08 * scale + driftPx, CLOUD_BAND_PERIOD_PX);
    let x = -offset - CLOUD_BAND_PERIOD_PX;
    while (x < width + 160) {
      this.drawCloud(screen, x + 60, 64, 1.25);
      this.drawCloud(screen, x + 360, 172, 0.8);
      this.drawCloud(screen, x + 660, 104, 1.0);
      x += CLOUD_BAND_PERIOD_PX;
    }
  }

  private drawCloud(screen: GameScreen, x: number, y: number, size: number): void {
    this.draw.rect(screen, x + 26 * size, y, 70 * size, 14 * size, 0xffffffe6);
    this.draw.rect(screen, x + 10 * size, y + 12 * size, 102 * size, 16 * size, 0xffffffe6);
    this.draw.rect(screen, x, y + 26 * size, 122 * size, 16 * size, 0xffffffe6);
    this.draw.rect(screen, x + 12 * size, y + 40 * size, 98 * size, 8 * size, 0xdbeafecc);
  }

  private drawRoad(screen: GameScreen, scale: number, cameraX: number): void {
    const width = this.context.screenWidth;
    const visibleWorldWidth = width / scale;
    // Sidewalk with curb face and expansion joints.
    this.draw.rect(screen, 0, 650 * scale, width, 22 * scale, 0x97a3b4ff);
    this.draw.rect(screen, 0, 650 * scale, width, 3 * scale, 0xc3cdd9ff);
    this.draw.rect(screen, 0, 668 * scale, width, 4 * scale, 0x5b6675ff);
    let jointX = Math.floor((cameraX - ROAD_JOINT_PERIOD) / ROAD_JOINT_PERIOD) * ROAD_JOINT_PERIOD;
    while (jointX < cameraX + visibleWorldWidth + ROAD_JOINT_PERIOD) {
      this.draw.rect(screen, (jointX - cameraX) * scale, 653 * scale, 2 * scale, 15 * scale, 0x6e7a8acc);
      jointX += ROAD_JOINT_PERIOD;
    }
    // Asphalt with a subtle two-band shade and a white edge line.
    this.draw.rect(screen, 0, 672 * scale, width, 44 * scale, 0x3d4654ff);
    this.draw.rect(screen, 0, 716 * scale, width, 44 * scale, 0x333b48ff);
    this.draw.rect(screen, 0, 676 * scale, width, 2 * scale, 0xd8dee9a6);
    // Centre lane dashes.
    let dashX = Math.floor((cameraX - ROAD_DASH_PERIOD) / ROAD_DASH_PERIOD) * ROAD_DASH_PERIOD;
    while (dashX < cameraX + visibleWorldWidth + ROAD_DASH_PERIOD) {
      this.draw.rect(screen, (dashX - cameraX) * scale, 711 * scale, 38 * scale, 7 * scale, 0xfacc15e0);
      dashX += ROAD_DASH_PERIOD;
    }
    // Manhole covers.
    let manholeX = Math.floor((cameraX - ROAD_MANHOLE_PERIOD) / ROAD_MANHOLE_PERIOD) * ROAD_MANHOLE_PERIOD + 150;
    while (manholeX < cameraX + visibleWorldWidth + ROAD_MANHOLE_PERIOD) {
      this.draw.rect(screen, (manholeX - cameraX) * scale, 692 * scale, 30 * scale, 8 * scale, 0x272f3aff);
      this.draw.rect(screen, (manholeX + 4 - cameraX) * scale, 694 * scale, 22 * scale, 2 * scale, 0x4a5568ff);
      manholeX += ROAD_MANHOLE_PERIOD;
    }
  }

  // Draws into the road-strip layer's own short surface (local y starts at the
  // strip top, which sits at world ROAD_STRIP_TOP_Y).
  /** RampageCitySceneHost */
  drawRoadStrip(screen: GameScreen): void {
    const scale = this.getRenderScale();
    const width = this.context.screenWidth;
    const height = Math.max(1, this.context.screenHeight - floorToInt(ROAD_STRIP_TOP_Y * scale));
    screen.Clear(0x2a3342ff);
    this.draw.rect(screen, 0, 0, width, 3, 0x4b5563ff);
    this.draw.rect(screen, 0, Math.floor(height * 0.55), width, height, 0x222a36ff);
    const scrollPx = this.latestSnapshot.cameraX * ROAD_STRIP_PARALLAX * scale;
    let dashX = -positiveModulo(scrollPx, 130);
    while (dashX < width + 130) {
      this.draw.rect(screen, dashX, 10, 64, 6, 0xcbd5e1a0);
      dashX += 130;
    }
    let studX = -positiveModulo(scrollPx, 96);
    while (studX < width + 96) {
      this.draw.rect(screen, studX, Math.floor(height * 0.62), 7, 4, 0xfacc15b3);
      studX += 96;
    }
  }

  // Scales the low-byte alpha channel of a 0xRRGGBBAA color. Arithmetic, not
  // bitwise (Roku lowers JS bitwise through slow ToInt32 helpers, HS-1126) —
  // same idiom as GameDrawHelpers.alpha.
  private withOpacity(color: number, opacity: number): number {
    const currentAlpha = color % 256;
    const alpha = Math.max(0, Math.min(255, Math.round(currentAlpha * opacity)));
    return color - currentAlpha + alpha;
  }

  private updateCameraZoom(inputs: GameInput[]): void {
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (input.release) continue;
      if (input.isButton('fastForward')) {
        this.cameraZoom = Math.min(CAMERA_ZOOM_MAX, this.cameraZoom + CAMERA_ZOOM_STEP);
      } else if (input.isButton('rewind')) {
        this.cameraZoom = Math.max(CAMERA_ZOOM_MIN, this.cameraZoom - CAMERA_ZOOM_STEP);
      }
    }
  }

  private drawHealthBar(screen: GameScreen, snapshot: RampageCitySnapshot): void {
    const health = Math.max(0, Math.min(PLAYER_MAX_HEALTH, snapshot.player.health));
    const healthRatio = health / PLAYER_MAX_HEALTH;
    this.draw.text(screen, 'Health', HEALTH_BAR_X, HEALTH_BAR_Y - 24, 0x0f172aff);
    this.draw.rect(screen, HEALTH_BAR_X - 3, HEALTH_BAR_Y - 3, HEALTH_BAR_WIDTH + 6, HEALTH_BAR_HEIGHT + 6, 0x0f172aff);
    this.draw.rect(screen, HEALTH_BAR_X, HEALTH_BAR_Y, HEALTH_BAR_WIDTH, HEALTH_BAR_HEIGHT, 0x1f2937ff);
    if (health > 0) {
      const fillColor = this.getHealthBarColor(healthRatio, snapshot.elapsedMs);
      this.draw.rect(screen, HEALTH_BAR_X, HEALTH_BAR_Y, HEALTH_BAR_WIDTH * healthRatio, HEALTH_BAR_HEIGHT, fillColor);
      this.draw.rect(screen, HEALTH_BAR_X, HEALTH_BAR_Y, HEALTH_BAR_WIDTH * healthRatio, 5, this.withOpacity(0xffffffff, 0.3));
    }
    this.draw.text(screen, `${health}`, HEALTH_BAR_X + HEALTH_BAR_WIDTH + 12, HEALTH_BAR_Y - 4, 0x0f172aff);
  }

  private getHealthBarColor(healthRatio: number, elapsedMs: number): number {
    if (healthRatio < 0.2) {
      return Math.floor(elapsedMs / 180) % 2 === 0 ? 0xff2d2dff : 0x7f1d1dff;
    }
    if (healthRatio <= 0.3) {
      return 0xef4444ff;
    }
    if (healthRatio <= 0.5) {
      return 0xfacc15ff;
    }
    return 0x22c55eff;
  }

  private playSoundEvents(events: RampageCitySound[]): void {
    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      this.context.audioManager.playSfx(`rampage-city.${event}`, SOUND_VOLUME[event], i % 2);
    }
  }

  private drawFallbackScenery(screen: GameScreen, scale: number, cameraX: number): void {
    const parallax = cameraX * 0.18;
    this.draw.rect(screen, -parallax * scale, 420 * scale, 2800 * scale, 170 * scale, 0x3e8aa3ff);
    this.draw.rect(screen, (240 - parallax) * scale, 390 * scale, 260 * scale, 210 * scale, 0x2d6073ff);
    this.draw.rect(screen, (880 - parallax) * scale, 380 * scale, 340 * scale, 220 * scale, 0x2d6073ff);
    this.draw.rect(screen, (1480 - parallax) * scale, 400 * scale, 300 * scale, 200 * scale, 0x2d6073ff);
  }

  private drawWindowSoldierGun(
    screen: GameScreen,
    snapshot: RampageCitySnapshot,
    window: RampageCitySnapshot['windows'][number],
    collapseOffset: number,
    scale: number,
    cameraX: number,
    opacity: number
  ): void {
    const facing = snapshot.player.x + snapshot.player.width / 2 < window.x + window.width / 2 ? -1 : 1;
    const barrelX = facing > 0 ? window.x + window.width - 4 : window.x - 14;
    const barrelY = window.y + collapseOffset + 12;
    const handX = facing > 0 ? window.x + window.width - 10 : window.x + 2;
    const flashOpacity = opacity * (0.55 + 0.35 * (Math.floor(snapshot.elapsedMs / 180) % 2));
    this.draw.rect(screen, (handX - cameraX) * scale, (barrelY + 2) * scale, 8 * scale, 7 * scale, this.withOpacity(0xffd166ff, opacity));
    this.draw.rect(screen, (barrelX - cameraX) * scale, barrelY * scale, 18 * scale, 5 * scale, this.withOpacity(0x111827ff, opacity));
    this.draw.rect(screen, (barrelX + (facing > 0 ? 15 : -3) - cameraX) * scale, (barrelY - 1) * scale, 5 * scale, 7 * scale, this.withOpacity(0xfacc15ff, flashOpacity));
  }

  private getWindowFrame(window: RampageCitySnapshot['windows'][number], building: RampageCitySnapshot['buildings'][number]): SpriteFrame {
    if (window.isBroken) {
      return building.collapseProgress > 0 ? WINDOW_FRAMES.rubble : WINDOW_FRAMES.broken;
    }
    if (window.kind === 'soldier') return WINDOW_FRAMES.soldier;
    if (window.kind === 'food') return WINDOW_FRAMES.food;
    if (window.kind === 'person') return WINDOW_FRAMES.person;
    if (building.damage > 0 && (window.id.charCodeAt(window.id.length - 1) + building.damage) % 5 === 0) {
      return WINDOW_FRAMES.cracked;
    }
    return window.kind === 'empty' ? WINDOW_FRAMES.dark : WINDOW_FRAMES.lit;
  }

  private findBuilding(snapshot: RampageCitySnapshot, buildingId: string): RampageCitySnapshot['buildings'][number] | undefined {
    for (const building of snapshot.buildings) {
      if (building.id === buildingId) {
        return building;
      }
    }
    return undefined;
  }

  private isHorizontallyVisible(x: number, width: number, cameraX: number, viewportWidth: number, pad: number): boolean {
    return x + width >= cameraX - pad && x <= cameraX + viewportWidth + pad;
  }

  private updateStats(deltaMs: number): void {
    this.fpsElapsedMs += deltaMs;
    this.frameCount++;
    if (this.fpsElapsedMs < 1000) {
      return;
    }
    const fps = Math.floor(this.frameCount * 1000 / this.fpsElapsedMs);
    console.info(
      `[rampage-city] fps: ${fps}`
      + ` buildings: ${this.latestSnapshot.buildings.length}`
      + ` windows: ${this.latestSnapshot.windows.length}`
      + ` enemies: ${this.latestSnapshot.groundEnemies.length}`
      + ` debris: ${this.latestSnapshot.debris.length}`
    );
    this.fpsElapsedMs = 0;
    this.frameCount = 0;
  }

  private getPlayerFrame(snapshot: RampageCitySnapshot): SpriteFrame {
    const player = snapshot.player;
    if (player.punchMs > 0) return PLAYER_FRAMES.punch;
    if (player.isDucking) return PLAYER_FRAMES.duck;
    if (player.isClimbing) return PLAYER_FRAMES.climb;
    if (!player.isGrounded) return PLAYER_FRAMES.jump;
    if (Math.abs(player.x - this.lastPlayerX) > 0.5) {
      return Math.floor(snapshot.elapsedMs / 160) % 2 === 0 ? PLAYER_FRAMES.walkA : PLAYER_FRAMES.walkB;
    }
    return PLAYER_FRAMES.idle;
  }
}
