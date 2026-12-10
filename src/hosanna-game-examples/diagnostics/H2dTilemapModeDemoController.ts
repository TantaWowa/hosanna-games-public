/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { GameBitmapCache } from '../../hosanna-game/assets/GameBitmapCache';
import { GameInput } from '../../hosanna-game/core/GameInput';
import type { GameBitmapSource, GameController, GameRegionSource, GameScreen } from '../../hosanna-game/core/types';
import { Hs2dWorld, type Hs2dChunkedTileLayerStats, type Hs2dRingTileLayerStats, type Hs2dTileLayerStats, type Hs2dWorldTileLayer, type Hs2dWorldUpdateOptions } from '../../hosanna-game/hosanna2d';
import { CompositorSurfaceLayer, type SceneRenderSurface } from '../../hosanna-game/scene';
import { resolveGameAssetUri } from '../assetBundles';
import type { GameExampleContext } from '../types';
import { createDiagnosticFonts, drawText } from './DiagnosticLabDraw';

export type H2dTilemapMode = 'static' | 'dynamic';

// The previous 32x18 map was exactly one 1080p viewport, so the default device
// view did not exercise tile recycling at all. These dimensions produce a
// 3840x2160 world: twice the width and height, and four times the map area.
// The diagnostic art is natively 48x48, so matching the grid to it also avoids
// gaps in dynamic mode (static mode had hidden the mismatch by scaling art).
const MAP_WIDTH = 80;
const MAP_HEIGHT = 45;
const TILE_SIZE = 48;
const MIN_ZOOM = 1;
const MAX_ZOOM = 2.5;
const ZOOM_PER_SECOND = 1.4;
// The ring already retains one trailing slot for sub-tile panning. Extra
// horizontal padding would push a 1080p/48px surface past Roku's 2048px cap.
const TILE_POOL_PADDING = 0;
// Twelve bounded 960x720 surfaces cover the 3840x2160 static map. Every
// dimension stays comfortably below Roku's 2048px bitmap guard while a 1080p
// camera composes only four to nine chunks as it moves between boundaries.
const STATIC_CHUNK_WIDTH = 960;
const STATIC_CHUNK_HEIGHT = 720;
// Exact multiples of 60 make a healthy 60 Hz run advance by a stable number of
// screen pixels per frame. That makes a repeated frame followed by a double
// step visible instead of hiding it inside an authored 9/9/10px cadence.
const SCROLL_SPEEDS = [120, 240, 600, 1200];
const DEFAULT_SCROLL_SPEED_INDEX = 2;
// Combined with the calibrated speeds, this yields integral x/y screen steps
// at 60 Hz (2/1, 4/2, 10/5, and 20/10 pixels respectively).
const AUTO_SCROLL_Y_RATIO = 0.5;
const TARGET_FPS = 60;
const TARGET_FRAME_MS = 1000 / TARGET_FPS;
const LATE_FRAME_MS = TARGET_FRAME_MS * 1.25;
const BUNCHED_FRAME_MS = TARGET_FRAME_MS * 1.5;
const HUD_REFRESH_MS = 250;
const FPS_SAMPLE_MS = 1000;
// RGBA (roScreen convention), like MAP_CLEAR_COLOR below — layer surface
// clears read RGBA, so an ARGB value here paints red fringes at world edges.
const SCREEN_CLEAR_COLOR = 0x020617ff;
const MAP_CLEAR_COLOR = 0x4cbc5eff;

const FAIRWAY_URI = 'pkg:/asset-bundles/diagnostic-tilemap/images/fairway.png';
const ROUGH_URI = 'pkg:/asset-bundles/diagnostic-tilemap/images/rough.png';
const WATER_URI = 'pkg:/asset-bundles/diagnostic-tilemap/images/water.png';
const WALL_URI = 'pkg:/asset-bundles/diagnostic-tilemap/images/wall.png';
const FLOWER_URI = 'pkg:/asset-bundles/diagnostic-tilemap/images/flower.png';
const TEE_URI = 'pkg:/asset-bundles/diagnostic-tilemap/images/tee.png';

const TILE_URIS = [FAIRWAY_URI, ROUGH_URI, WATER_URI, WALL_URI, FLOWER_URI, TEE_URI];

export interface H2dTilemapDiagnosticSnapshot {
  mode: H2dTilemapMode;
  mapColumns: number;
  mapRows: number;
  tileSize: number;
  tileCount: number;
  worldWidth: number;
  worldHeight: number;
  cameraX: number;
  cameraY: number;
  zoom: number;
  scrollSpeed: number;
  scrollSpeedIndex: number;
  isAutoScrolling: boolean;
  fps: number;
  lastFrameMs: number;
  averageFrameMs: number;
  minFrameMs: number;
  maxFrameMs: number;
  frameJitterMs: number;
  lateFrames: number;
  bunchedFrames: number;
  duplicateCameraFrames: number;
  catchUpCameraFrames: number;
  cameraStepScreenX: number;
  cameraStepScreenY: number;
  maxCameraStepScreen: number;
  visibleTiles: number;
  residentTiles: number;
  residentChunks: number;
  frameTilePaints: number;
  frameComposeBlits: number;
  surfaceRedraws: number;
  initialTilePaints: number;
  frameRegionDraws: number;
  frameSlotChanges: number;
  /** Largest atlas-draw count in one update of the last published 1s window. */
  maxAtlasPaints: number;
  /** Largest incremental preparation count in one update of that window. */
  maxPreparedTiles: number;
  /** Largest clear-command count in one update of that window. */
  maxClearOperations: number;
  /** Prepared strip copies completed across the last published 1s window. */
  totalPreparedStripBlits: number;
  /** Synchronous strip fallbacks across the last published 1s window. */
  totalFallbackStrips: number;
  /** Largest boundary-deadline preparation count in one update of that window. */
  maxDeadlinePreparedTiles: number;
  preparationEnabled: boolean;
  preparationTileBudget: number;
  tileStats?: Hs2dTileLayerStats;
}

export class H2dTilemapModeDemoController implements GameController {
  private readonly fonts = createDiagnosticFonts();
  private readonly bitmapCache = new GameBitmapCache();
  private readonly heldButtons: Record<string, boolean> = {};
  private readonly tileKinds = createTileKinds();
  private hs2dScene?: Hs2dWorld;
  private tileLayer?: Hs2dWorldTileLayer;
  private hudLayer?: H2dTilemapHudLayer;
  private tileRegions: GameRegionSource[] = [];
  private cameraX = 0;
  private cameraY = 0;
  private zoom = 1;
  private scrollSpeedIndex = DEFAULT_SCROLL_SPEED_INDEX;
  private isAutoScrolling = true;
  private autoDirectionX = 1;
  private autoDirectionY = 1;
  private frameCount = 0;
  private fpsElapsedMs = 0;
  private lastFps = 0;
  private lastFrameMs = 0;
  private averageFrameMs = 0;
  private minFrameMs = 0;
  private maxFrameMs = 0;
  private frameJitterMs = 0;
  private sampleMinFrameMs = 0;
  private sampleMaxFrameMs = 0;
  private sampleJitterMs = 0;
  private sampleJitterCount = 0;
  private previousFrameMs = 0;
  private lateFrames = 0;
  private bunchedFrames = 0;
  private duplicateCameraFrames = 0;
  private catchUpCameraFrames = 0;
  private sampleLateFrames = 0;
  private sampleBunchedFrames = 0;
  private sampleDuplicateCameraFrames = 0;
  private sampleCatchUpCameraFrames = 0;
  private cameraStepScreenX = 0;
  private cameraStepScreenY = 0;
  private maxCameraStepScreen = 0;
  private sampleMaxCameraStepScreen = 0;
  private hudElapsedMs = 0;
  private visibleTiles = 0;
  private residentTiles = 0;
  private residentChunks = 0;
  private frameTilePaints = 0;
  private frameComposeBlits = 0;
  private surfaceRedraws = 0;
  private initialTilePaints = 0;
  private frameRegionDraws = 0;
  private frameSlotChanges = 0;
  private maxAtlasPaints = 0;
  private maxPreparedTiles = 0;
  private maxClearOperations = 0;
  private totalPreparedStripBlits = 0;
  private totalFallbackStrips = 0;
  private maxDeadlinePreparedTiles = 0;
  private sampleMaxAtlasPaints = 0;
  private sampleMaxPreparedTiles = 0;
  private sampleMaxClearOperations = 0;
  private samplePreparedStripBlits = 0;
  private sampleFallbackStrips = 0;
  private sampleMaxDeadlinePreparedTiles = 0;
  private preparationEnabled = false;
  private preparationTileBudget = 0;
  // HS2D owns and reuses this stats object. Keeping the reference lets reads
  // and debug snapshots remain allocation-free between actual layer updates.
  private lastTileStats?: Hs2dTileLayerStats;
  private readonly titleText: string;
  private readonly modeDescriptionText: string;
  private readonly instructionsText = '80x45 / 3600 tiles / 3840x2160. Arrows scroll, Play changes speed, FF/RW zoom, Replay toggles auto, OK restarts.';
  private performanceText = 'FPS warming up';
  private pacingText = 'Frame pacing warming up';
  private cameraText = 'Camera 0, 0  Zoom 1x  Step 0, 0 screen px';
  private tileText = 'Tile counters warming up';
  private tileDetailText = 'Renderer counters warming up';
  // Reused per-frame camera update options (no object literal in the frame loop).
  private readonly cameraUpdate: Hs2dWorldUpdateOptions = { x: 0, y: 0, scale: 1, viewportWidth: 0, viewportHeight: 0 };

  constructor(private readonly context: GameExampleContext, private readonly mode: H2dTilemapMode) {
    this.titleText = mode === 'static' ? 'H2D TileLayer: static mode' : 'H2D TileLayer: dynamic mode';
    this.modeDescriptionText = mode === 'static'
      ? 'Static: bounded cached chunks; immutable tiles paint once and visible chunks compose directly.'
      : 'Dynamic: toroidal surface; only rows/columns entering the camera repaint.';
    this.refreshHudText();
  }

  update(deltaMs: number, inputs: GameInput[]): void {
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (input.isButton('back') && !input.release) {
        this.context.navigateToMenu();
        return;
      }
      if (input.release) {
        this.heldButtons[input.button] = false;
        continue;
      }
      this.heldButtons[input.button] = true;
      if (input.isButton('ok')) {
        this.resetCamera();
      } else if (input.isButton('play') && !input.held) {
        this.cycleScrollSpeed();
      } else if (input.isButton('replay') && !input.held) {
        this.isAutoScrolling = !this.isAutoScrolling;
      }
    }

    const previousCameraX = this.cameraX;
    const previousCameraY = this.cameraY;
    const safeDeltaMs = atLeastZero(deltaMs);
    const dt = safeDeltaMs / 1000;
    const move = this.getScrollSpeed() * dt / this.zoom;
    if (this.isAutoScrolling) this.updateAutoScroll(move);
    if (this.isHeld('left')) this.cameraX = this.cameraX - move;
    if (this.isHeld('right')) this.cameraX = this.cameraX + move;
    if (this.isHeld('up')) this.cameraY = this.cameraY - move;
    if (this.isHeld('down')) this.cameraY = this.cameraY + move;
    if (this.isHeld('fastForward')) this.setZoom(this.zoom + ZOOM_PER_SECOND * dt);
    if (this.isHeld('rewind')) this.setZoom(this.zoom - ZOOM_PER_SECOND * dt);
    this.clampCamera();
    this.cameraUpdate.x = this.cameraX;
    this.cameraUpdate.y = this.cameraY;
    this.cameraUpdate.scale = this.zoom;
    this.cameraUpdate.viewportWidth = this.context.screenWidth;
    this.cameraUpdate.viewportHeight = this.context.screenHeight;
    const scene = this.hs2dScene;
    if (scene) {
      scene.update(this.cameraUpdate);
      const tileLayer = this.tileLayer;
      this.sampleTileStats(tileLayer ? tileLayer.getStats() : undefined, true);
    }
    // Publish after sampling the current HS2D update so boundary work on the
    // closing frame cannot fall between telemetry windows.
    this.updateFramePacing(safeDeltaMs, previousCameraX, previousCameraY);
    this.updateHud(safeDeltaMs);
  }

  dispose(): void {
    const scene = this.hs2dScene;
    if (scene) {
      scene.dispose();
    }
    this.hs2dScene = undefined;
    this.tileLayer = undefined;
    this.lastTileStats = undefined;
    this.hudLayer = undefined;
    this.tileRegions = [];
    this.bitmapCache.dispose();
  }

  render(screen: GameScreen): void {
    const scene = this.ensureScene();
    if (!scene) {
      screen.Clear(SCREEN_CLEAR_COLOR);
      drawText(screen, 'Loading H2D tilemap demo...', 64, 90, -1, this.fonts.title);
      return;
    }
    scene.render(screen);
  }

  drawHud(screen: GameScreen): void {
    // Compatibility hook for direct tests/users. The scene normally composes
    // this retained panel itself; this path is one cached bitmap blit.
    const hudLayer = this.hudLayer;
    if (hudLayer) {
      hudLayer.compose(screen);
    }
  }

  paintHudSurface(surface: SceneRenderSurface): void {
    // Called only when the retained HUD layer is dirty (initially and at the
    // bounded telemetry cadence), never by the steady-state compose path.
    surface.DrawRect(0, 0, surface.GetWidth(), surface.GetHeight(), 0x0f172aff);
    surface.DrawRect(0, 0, surface.GetWidth(), 4, this.mode === 'static' ? 0x22c55eff : 0x38bdf8ff);
    drawText(surface, this.titleText, 30, 44, -1, this.fonts.title);
    drawText(surface, this.instructionsText, 30, 80, -1076101377, this.fonts.small);
    drawText(surface, this.modeDescriptionText, 30, 108, -1815749121, this.fonts.small);
    drawText(surface, this.performanceText, 30, 146, -605356289, this.fonts.body);
    drawText(surface, this.pacingText, 30, 176, -1815749121, this.fonts.small);
    drawText(surface, this.cameraText, 30, 208, -605356289, this.fonts.body);
    drawText(surface, this.tileText, 30, 238, -1815749121, this.fonts.small);
    drawText(surface, this.tileDetailText, 30, 266, -1815749121, this.fonts.small);
  }

  getDiagnosticSnapshot(): H2dTilemapDiagnosticSnapshot {
    // Static composition counters change during render, so cold debug reads
    // refresh them on demand. Dynamic counters are captured exactly once per
    // actual scene update to avoid double-counting a boundary event.
    if (this.mode === 'static') {
      const tileLayer = this.tileLayer;
      this.sampleTileStats(tileLayer ? tileLayer.getStats() : undefined, false);
    }
    return {
      mode: this.mode,
      mapColumns: MAP_WIDTH,
      mapRows: MAP_HEIGHT,
      tileSize: TILE_SIZE,
      tileCount: this.tileKinds.length,
      worldWidth: getWorldWidth(),
      worldHeight: getWorldHeight(),
      cameraX: this.cameraX,
      cameraY: this.cameraY,
      zoom: this.zoom,
      scrollSpeed: this.getScrollSpeed(),
      scrollSpeedIndex: this.scrollSpeedIndex,
      isAutoScrolling: this.isAutoScrolling,
      fps: this.lastFps,
      lastFrameMs: this.lastFrameMs,
      averageFrameMs: this.averageFrameMs,
      minFrameMs: this.minFrameMs,
      maxFrameMs: this.maxFrameMs,
      frameJitterMs: this.frameJitterMs,
      lateFrames: this.lateFrames,
      bunchedFrames: this.bunchedFrames,
      duplicateCameraFrames: this.duplicateCameraFrames,
      catchUpCameraFrames: this.catchUpCameraFrames,
      cameraStepScreenX: this.cameraStepScreenX,
      cameraStepScreenY: this.cameraStepScreenY,
      maxCameraStepScreen: this.maxCameraStepScreen,
      visibleTiles: this.visibleTiles,
      residentTiles: this.residentTiles,
      residentChunks: this.residentChunks,
      frameTilePaints: this.frameTilePaints,
      frameComposeBlits: this.frameComposeBlits,
      surfaceRedraws: this.surfaceRedraws,
      initialTilePaints: this.initialTilePaints,
      frameRegionDraws: this.frameRegionDraws,
      frameSlotChanges: this.frameSlotChanges,
      maxAtlasPaints: this.maxAtlasPaints,
      maxPreparedTiles: this.maxPreparedTiles,
      maxClearOperations: this.maxClearOperations,
      totalPreparedStripBlits: this.totalPreparedStripBlits,
      totalFallbackStrips: this.totalFallbackStrips,
      maxDeadlinePreparedTiles: this.maxDeadlinePreparedTiles,
      preparationEnabled: this.preparationEnabled,
      preparationTileBudget: this.preparationTileBudget,
      tileStats: this.lastTileStats,
    };
  }

  getHs2dDebugSnapshot(): H2dTilemapDiagnosticSnapshot {
    return this.getDiagnosticSnapshot();
  }

  private ensureScene(): Hs2dWorld | undefined {
    if (this.hs2dScene) {
      return this.hs2dScene;
    }
    if (!this.ensureTileRegions()) {
      return undefined;
    }
    const scene = Hs2dWorld.create({
      x: this.cameraX,
      y: this.cameraY,
      viewportWidth: this.context.screenWidth,
      viewportHeight: this.context.screenHeight,
      worldWidth: getWorldWidth(),
      worldHeight: getWorldHeight(),
      scale: this.zoom,
      clearColor: SCREEN_CLEAR_COLOR,
    });
    if (this.mode === 'static') {
      this.tileLayer = scene.addTileLayer({
        id: 'h2d-tilemap-static',
        mode: 'cached',
        tileWidth: TILE_SIZE,
        tileHeight: TILE_SIZE,
        worldColumns: MAP_WIDTH,
        worldRows: MAP_HEIGHT,
        tileKinds: this.tileKinds,
        regions: this.tileRegions,
        chunkWidth: STATIC_CHUNK_WIDTH,
        chunkHeight: STATIC_CHUNK_HEIGHT,
        surfaceClearColor: MAP_CLEAR_COLOR,
        alphaEnable: false,
      });
    } else {
      this.tileLayer = scene.addTileLayer({
        id: 'h2d-tilemap-dynamic',
        mode: 'dynamic',
        renderMode: 'ring-surface',
        tileWidth: TILE_SIZE,
        tileHeight: TILE_SIZE,
        worldColumns: MAP_WIDTH,
        worldRows: MAP_HEIGHT,
        tileKinds: this.tileKinds,
        regions: this.tileRegions,
        minScale: MIN_ZOOM,
        poolPadding: TILE_POOL_PADDING,
        preparationTileBudget: 0,
        clearColor: MAP_CLEAR_COLOR,
      });
    }
    this.hudLayer = scene.addSceneLayer(new H2dTilemapHudLayer(this, this.context.screenWidth - 68));
    this.cameraUpdate.x = this.cameraX;
    this.cameraUpdate.y = this.cameraY;
    this.cameraUpdate.scale = this.zoom;
    this.cameraUpdate.viewportWidth = this.context.screenWidth;
    this.cameraUpdate.viewportHeight = this.context.screenHeight;
    scene.update(this.cameraUpdate);
    // The setup update initializes retained surfaces. Expose its current
    // configuration, but leave one-time full-ring construction outside the
    // first scrolling performance window.
    const tileLayer = this.tileLayer;
    this.sampleTileStats(tileLayer ? tileLayer.getStats() : undefined, false);
    this.hs2dScene = scene;
    this.refreshHudText();
    return scene;
  }

  private ensureTileRegions(): boolean {
    if (this.tileRegions.length === TILE_URIS.length) {
      return true;
    }
    const regions: GameRegionSource[] = [];
    for (let i = 0; i < TILE_URIS.length; i++) {
      const source = this.bitmapCache.getOrCreate(resolveGameAssetUri(this.context, TILE_URIS[i]));
      if (!source) {
        return false;
      }
      regions.push(createRegion(source, 0, 0, source.GetWidth(), source.GetHeight()));
    }
    this.tileRegions = regions;
    return true;
  }

  private isHeld(button: string): boolean {
    return this.heldButtons[button] === true;
  }

  /** @hotPath — scalar-only pacing telemetry; no arrays or result objects. */
  private updateFramePacing(deltaMs: number, previousCameraX: number, previousCameraY: number): void {
    if (deltaMs <= 0) {
      this.cameraStepScreenX = 0;
      this.cameraStepScreenY = 0;
      return;
    }

    this.lastFrameMs = deltaMs;
    this.fpsElapsedMs += deltaMs;
    this.frameCount++;
    if (this.sampleMinFrameMs === 0 || deltaMs < this.sampleMinFrameMs) {
      this.sampleMinFrameMs = deltaMs;
    }
    if (deltaMs > this.sampleMaxFrameMs) {
      this.sampleMaxFrameMs = deltaMs;
    }
    if (this.previousFrameMs > 0) {
      this.sampleJitterMs += Math.abs(deltaMs - this.previousFrameMs);
      this.sampleJitterCount++;
    }
    this.previousFrameMs = deltaMs;
    if (deltaMs > LATE_FRAME_MS) {
      this.sampleLateFrames++;
    }
    if (deltaMs >= BUNCHED_FRAME_MS) {
      this.sampleBunchedFrames++;
    }

    this.cameraStepScreenX = (this.cameraX - previousCameraX) * this.zoom;
    this.cameraStepScreenY = (this.cameraY - previousCameraY) * this.zoom;
    const absoluteStepX = Math.abs(this.cameraStepScreenX);
    const absoluteStepY = Math.abs(this.cameraStepScreenY);
    const largestStep = absoluteStepX > absoluteStepY ? absoluteStepX : absoluteStepY;
    if (largestStep > this.sampleMaxCameraStepScreen) {
      this.sampleMaxCameraStepScreen = largestStep;
    }
    if (this.isAutoScrolling) {
      if (absoluteStepX < 0.5 && absoluteStepY < 0.5) {
        this.sampleDuplicateCameraFrames++;
      }
      const idealStep = this.getScrollSpeed() / TARGET_FPS;
      if (largestStep > idealStep * 1.5) {
        this.sampleCatchUpCameraFrames++;
      }
    }

    if (this.fpsElapsedMs >= FPS_SAMPLE_MS) {
      this.lastFps = Math.floor(this.frameCount * 1000 / this.fpsElapsedMs);
      this.averageFrameMs = this.fpsElapsedMs / this.frameCount;
      this.minFrameMs = this.sampleMinFrameMs;
      this.maxFrameMs = this.sampleMaxFrameMs;
      this.frameJitterMs = this.sampleJitterCount > 0 ? this.sampleJitterMs / this.sampleJitterCount : 0;
      this.lateFrames = this.sampleLateFrames;
      this.bunchedFrames = this.sampleBunchedFrames;
      this.duplicateCameraFrames = this.sampleDuplicateCameraFrames;
      this.catchUpCameraFrames = this.sampleCatchUpCameraFrames;
      this.maxCameraStepScreen = this.sampleMaxCameraStepScreen;
      this.maxAtlasPaints = this.sampleMaxAtlasPaints;
      this.maxPreparedTiles = this.sampleMaxPreparedTiles;
      this.maxClearOperations = this.sampleMaxClearOperations;
      this.totalPreparedStripBlits = this.samplePreparedStripBlits;
      this.totalFallbackStrips = this.sampleFallbackStrips;
      this.maxDeadlinePreparedTiles = this.sampleMaxDeadlinePreparedTiles;
      this.fpsElapsedMs = 0;
      this.frameCount = 0;
      this.sampleMinFrameMs = 0;
      this.sampleMaxFrameMs = 0;
      this.sampleJitterMs = 0;
      this.sampleJitterCount = 0;
      this.sampleLateFrames = 0;
      this.sampleBunchedFrames = 0;
      this.sampleDuplicateCameraFrames = 0;
      this.sampleCatchUpCameraFrames = 0;
      this.sampleMaxCameraStepScreen = 0;
      this.resetRingStatsSampleWindow();
    }
  }

  private updateHud(deltaMs: number): void {
    this.hudElapsedMs += deltaMs;
    if (this.hudElapsedMs < HUD_REFRESH_MS) {
      return;
    }
    this.hudElapsedMs = this.hudElapsedMs % HUD_REFRESH_MS;
    this.refreshHudText();
  }

  /** Cold telemetry refresh (at most 4 Hz); the cached panel reads these strings. */
  private refreshHudText(): void {
    if (this.mode === 'static') {
      const tileLayer = this.tileLayer;
      this.sampleTileStats(tileLayer ? tileLayer.getStats() : undefined, false);
    }
    this.performanceText = 'FPS ' + String(this.lastFps) + '/' + String(TARGET_FPS) + ' target'
      + '  Last/avg ' + formatOneDecimal(this.lastFrameMs) + '/' + formatOneDecimal(this.averageFrameMs) + 'ms'
      + '  Speed ' + String(this.getScrollSpeed()) + ' screen px/s (' + String(this.scrollSpeedIndex + 1) + '/4)'
      + '  Auto ' + (this.isAutoScrolling ? 'ON' : 'off');
    this.pacingText = '1s window min/max ' + formatOneDecimal(this.minFrameMs) + '/' + formatOneDecimal(this.maxFrameMs)
      + 'ms  jitter ' + formatOneDecimal(this.frameJitterMs)
      + 'ms  late ' + String(this.lateFrames)
      + '  bunched ' + String(this.bunchedFrames)
      + '  duplicate/catch-up camera ' + String(this.duplicateCameraFrames) + '/' + String(this.catchUpCameraFrames);
    this.cameraText = 'Camera ' + String(Math.round(this.cameraX)) + ', ' + String(Math.round(this.cameraY))
      + '  Zoom ' + this.getZoomText() + 'x'
      + '  Step ' + formatOneDecimal(this.cameraStepScreenX) + ', ' + formatOneDecimal(this.cameraStepScreenY)
      + ' screen px  Max ' + formatOneDecimal(this.maxCameraStepScreen);
    if (this.mode === 'static') {
      this.tileText = 'Tiles visible/resident ' + String(this.visibleTiles) + '/' + String(this.residentTiles)
        + '  Initial paints ' + String(this.initialTilePaints)
        + '  Chunk builds ' + String(this.surfaceRedraws);
      this.tileDetailText = 'Cached chunks composed this frame/resident ' + String(this.frameComposeBlits)
        + '/' + String(this.residentChunks)
        + '; steady-state tile paints/redraws 0/0.';
    } else {
      this.tileText = 'Ring slots/visible ' + String(this.residentTiles) + '/' + String(this.visibleTiles)
        + '  1s max atlas/prep/clear ' + String(this.maxAtlasPaints) + '/' + String(this.maxPreparedTiles)
        + '/' + String(this.maxClearOperations)
        + '  prepared/direct strips ' + String(this.totalPreparedStripBlits) + '/' + String(this.totalFallbackStrips);
      this.tileDetailText = '1s max deadline prep ' + String(this.maxDeadlinePreparedTiles)
        + '  preparation ' + (this.preparationEnabled ? 'ON' : 'off')
        + ' budget ' + String(this.preparationTileBudget)
        + '  latest atlas/crops/slots ' + String(this.frameRegionDraws) + '/' + String(this.frameComposeBlits)
        + '/' + String(this.frameSlotChanges);
    }
    const hudLayer = this.hudLayer;
    if (hudLayer) {
      hudLayer.requestRedraw();
    }
  }

  /** @hotPath — copies retained HS2D counters into scalar rig telemetry. */
  private sampleTileStats(stats: Hs2dTileLayerStats | undefined, includeWindow: boolean): void {
    this.lastTileStats = stats;
    this.visibleTiles = stats?.visibleTiles ?? 0;
    if (this.mode === 'static') {
      const cachedStats = asChunkedStats(stats);
      this.residentTiles = cachedStats?.residentTiles ?? 0;
      this.residentChunks = cachedStats?.poolSize ?? 0;
      this.frameTilePaints = 0;
      this.frameComposeBlits = cachedStats?.composedChunks ?? 0;
      this.surfaceRedraws = cachedStats?.surfaceRedraws ?? 0;
      this.initialTilePaints = cachedStats?.paintedTiles ?? 0;
      this.frameRegionDraws = 0;
      this.frameSlotChanges = 0;
      return;
    }
    this.residentTiles = stats?.poolSize ?? 0;
    this.residentChunks = 0;
    this.frameTilePaints = stats?.recycledTiles ?? 0;
    this.frameComposeBlits = stats?.movedTiles ?? 0;
    this.surfaceRedraws = 0;
    this.initialTilePaints = 0;
    const ringStats = asRingStats(stats);
    this.frameRegionDraws = ringStats?.paintedTiles ?? 0;
    this.frameSlotChanges = stats?.drawableChanges ?? 0;
    this.preparationEnabled = ringStats?.preparationEnabled ?? false;
    this.preparationTileBudget = ringStats?.preparationTileBudget ?? 0;
    if (!includeWindow || !ringStats) {
      return;
    }
    if (ringStats.paintedTiles > this.sampleMaxAtlasPaints) {
      this.sampleMaxAtlasPaints = ringStats.paintedTiles;
    }
    if (ringStats.preparedTiles > this.sampleMaxPreparedTiles) {
      this.sampleMaxPreparedTiles = ringStats.preparedTiles;
    }
    if (ringStats.clearOperations > this.sampleMaxClearOperations) {
      this.sampleMaxClearOperations = ringStats.clearOperations;
    }
    this.samplePreparedStripBlits += ringStats.preparedStripBlits;
    this.sampleFallbackStrips += ringStats.fallbackStrips;
    if (ringStats.deadlinePreparedTiles > this.sampleMaxDeadlinePreparedTiles) {
      this.sampleMaxDeadlinePreparedTiles = ringStats.deadlinePreparedTiles;
    }
  }

  private resetRingStatsSampleWindow(): void {
    this.sampleMaxAtlasPaints = 0;
    this.sampleMaxPreparedTiles = 0;
    this.sampleMaxClearOperations = 0;
    this.samplePreparedStripBlits = 0;
    this.sampleFallbackStrips = 0;
    this.sampleMaxDeadlinePreparedTiles = 0;
  }

  private setZoom(zoom: number): void {
    this.zoom = Math.round(clamp(zoom, MIN_ZOOM, MAX_ZOOM) * 100) / 100;
    this.clampCamera();
  }

  private getZoomText(): string {
    return String(this.zoom);
  }

  private getScrollSpeed(): number {
    return SCROLL_SPEEDS[this.scrollSpeedIndex];
  }

  private cycleScrollSpeed(): void {
    this.scrollSpeedIndex++;
    if (this.scrollSpeedIndex >= SCROLL_SPEEDS.length) {
      this.scrollSpeedIndex = 0;
    }
  }

  private resetCamera(): void {
    this.cameraX = 0;
    this.cameraY = 0;
    this.isAutoScrolling = true;
    this.autoDirectionX = 1;
    this.autoDirectionY = 1;
    this.setZoom(1);
    this.resetFramePacing();
    this.refreshHudText();
  }

  /** @hotPath — allocation-free diagonal camera tour for repeatable device runs. */
  private updateAutoScroll(move: number): void {
    const maxX = this.getMaxCameraX();
    const maxY = this.getMaxCameraY();
    if (maxX <= 0) {
      this.cameraX = 0;
      this.autoDirectionX = 1;
    } else {
      this.cameraX += move * this.autoDirectionX;
      while (this.cameraX < 0 || this.cameraX > maxX) {
        if (this.cameraX > maxX) {
          this.cameraX = maxX - (this.cameraX - maxX);
          this.autoDirectionX = -1;
        } else {
          this.cameraX = -this.cameraX;
          this.autoDirectionX = 1;
        }
      }
      if (this.cameraX === 0) this.autoDirectionX = 1;
      if (this.cameraX === maxX) this.autoDirectionX = -1;
    }

    if (maxY <= 0) {
      this.cameraY = 0;
      this.autoDirectionY = 1;
    } else {
      this.cameraY += move * AUTO_SCROLL_Y_RATIO * this.autoDirectionY;
      while (this.cameraY < 0 || this.cameraY > maxY) {
        if (this.cameraY > maxY) {
          this.cameraY = maxY - (this.cameraY - maxY);
          this.autoDirectionY = -1;
        } else {
          this.cameraY = -this.cameraY;
          this.autoDirectionY = 1;
        }
      }
      if (this.cameraY === 0) this.autoDirectionY = 1;
      if (this.cameraY === maxY) this.autoDirectionY = -1;
    }
  }

  private resetFramePacing(): void {
    this.frameCount = 0;
    this.fpsElapsedMs = 0;
    this.lastFps = 0;
    this.lastFrameMs = 0;
    this.averageFrameMs = 0;
    this.minFrameMs = 0;
    this.maxFrameMs = 0;
    this.frameJitterMs = 0;
    this.sampleMinFrameMs = 0;
    this.sampleMaxFrameMs = 0;
    this.sampleJitterMs = 0;
    this.sampleJitterCount = 0;
    this.previousFrameMs = 0;
    this.lateFrames = 0;
    this.bunchedFrames = 0;
    this.duplicateCameraFrames = 0;
    this.catchUpCameraFrames = 0;
    this.sampleLateFrames = 0;
    this.sampleBunchedFrames = 0;
    this.sampleDuplicateCameraFrames = 0;
    this.sampleCatchUpCameraFrames = 0;
    this.cameraStepScreenX = 0;
    this.cameraStepScreenY = 0;
    this.maxCameraStepScreen = 0;
    this.sampleMaxCameraStepScreen = 0;
    this.maxAtlasPaints = 0;
    this.maxPreparedTiles = 0;
    this.maxClearOperations = 0;
    this.totalPreparedStripBlits = 0;
    this.totalFallbackStrips = 0;
    this.maxDeadlinePreparedTiles = 0;
    this.resetRingStatsSampleWindow();
    this.hudElapsedMs = 0;
  }

  private clampCamera(): void {
    this.cameraX = clamp(this.cameraX, 0, this.getMaxCameraX());
    this.cameraY = clamp(this.cameraY, 0, this.getMaxCameraY());
  }

  private getMaxCameraX(): number {
    return atLeastZero(getWorldWidth() - this.getViewportWorldWidth());
  }

  private getMaxCameraY(): number {
    return atLeastZero(getWorldHeight() - this.getViewportWorldHeight());
  }

  private getViewportWorldWidth(): number {
    return atLeastOne(Math.ceil(this.context.screenWidth / this.zoom));
  }

  private getViewportWorldHeight(): number {
    return atLeastOne(Math.ceil(this.context.screenHeight / this.zoom));
  }
}

/**
 * One retained alpha panel for all rig telemetry. Raw text is rasterized into
 * this bitmap only when requestRedraw() marks it dirty; ordinary frames compose
 * one cached DrawObject instead of eight DrawText calls.
 */
class H2dTilemapHudLayer extends CompositorSurfaceLayer {
  override readonly isHudLayer = true;

  constructor(private readonly target: H2dTilemapModeDemoController, width: number) {
    super('h2d-tilemap-hud', width, 300, true, 0x00000000);
    this.drawX = 34;
    this.drawY = 34;
  }

  requestRedraw(): void {
    this.markDirty();
  }

  override render(): void {
    if (!this.isDirty) {
      return;
    }
    this.surface.Clear(0x00000000);
    this.target.paintHudSurface(this.surface);
    this.isDirty = false;
  }
}

function createTileKinds(): number[] {
  const data: number[] = [];
  for (let y = 0; y < MAP_HEIGHT; y++) {
    for (let x = 0; x < MAP_WIDTH; x++) {
      data.push(getTileKind(x, y));
    }
  }
  return data;
}

function getTileKind(x: number, y: number): number {
  if (x === 0 || y === 0 || x === MAP_WIDTH - 1 || y === MAP_HEIGHT - 1) {
    return 3;
  }
  if ((x * 5 + y * 3) % 31 === 0) {
    return 5;
  }
  if ((x * 3 + y * 5) % 47 === 0) {
    return 4;
  }
  if ((x + y * 2) % 19 === 0) {
    return 2;
  }
  if ((x * 5 + y) % 13 === 0) {
    return 1;
  }
  return 0;
}

function getWorldWidth(): number {
  return MAP_WIDTH * TILE_SIZE;
}

function getWorldHeight(): number {
  return MAP_HEIGHT * TILE_SIZE;
}

function atLeastZero(value: number): number {
  if (value < 0) return 0;
  return value;
}

function atLeastOne(value: number): number {
  if (value < 1) return 1;
  return value;
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function formatOneDecimal(value: number): string {
  return String(Math.round(value * 10) / 10);
}

function asChunkedStats(stats: Hs2dTileLayerStats | undefined): Hs2dChunkedTileLayerStats | undefined {
  const cachedStats = stats as Hs2dChunkedTileLayerStats | undefined;
  if (cachedStats?.renderMode !== 'cached-chunks') {
    return undefined;
  }
  return cachedStats;
}

function asRingStats(stats: Hs2dTileLayerStats | undefined): Hs2dRingTileLayerStats | undefined {
  const ringStats = stats as Hs2dRingTileLayerStats | undefined;
  if (ringStats?.renderMode !== 'ring-surface') {
    return undefined;
  }
  return ringStats;
}

function createRegion(source: GameBitmapSource, x: number, y: number, width: number, height: number): GameRegionSource {
  // @ts-expect-error - Roku accepts roRegion bitmap region args, but the shared global overload is narrower.
  return CreateObject<GameRegionSource>('roRegion', source, x, y, width, height);
}
