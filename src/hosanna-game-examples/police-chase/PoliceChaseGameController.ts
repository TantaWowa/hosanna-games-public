/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { GameBitmapCache } from '@hs-src/hosanna-game/assets/GameBitmapCache';
import { isHs2dGameplayInputForPlayer } from '@hs-src/hosanna-game/control';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { Hs2dFloatingTextSystem } from '@hs-src/hosanna-game/core/Hs2dFloatingTextSystem';
import { Hs2dMiniMap } from '@hs-src/hosanna-game/core/Hs2dMiniMap';
import { Hs2dTextRenderer } from '@hs-src/hosanna-game/core/Hs2dTextRenderer';
import type { Hs2dTextSpriteCamera } from '@hs-src/hosanna-game/core/Hs2dTextSprite';
import type { GameBitmapSource, GameController, GameRegionSource, GameScreen } from '@hs-src/hosanna-game/core/types';
import type { SpriteFrame } from '@hs-src/hosanna-game/sprite/Sprite';
import { resolveGameAssetUri } from '../assetBundles';
import { GameDrawHelpers, wasPressed } from '../GameDrawHelpers';
import { SpriteSheetDrawHelper } from '../SpriteSheetDrawHelper';
import type { GameExampleContext } from '../types';
import { PoliceChaseCity, PoliceChaseTile } from './PoliceChaseCity';
import {
  PoliceChaseGame,
  PoliceChaseInputState,
  PoliceChasePopupKind,
  PoliceChaseSnapshot,
  PoliceChaseSound,
} from './PoliceChaseGame';
import { POLICE_STATE_RAM } from './PoliceChasePolice';
import { PoliceChaseTerrainRenderer } from './PoliceChaseTerrainRenderer';
import { POLICE_CHASE_TOP_SPEED } from './PoliceChaseTransmission';

const CAR_SPRITE_URI = 'pkg:/asset-bundles/police-chase/images/cars-15deg.png';
const CITY_TILE_SPRITE_URI = 'pkg:/asset-bundles/police-chase/images/city-tiles-v1.png';
const PICKUP_SPRITE_URI = 'pkg:/asset-bundles/police-chase/images/pickups-v1.png';
const HELICOPTER_SPRITE_URI = 'pkg:/asset-bundles/police-chase/images/helicopter-15deg.png';
const CAR_FRAME_SIZE = 64;
const CAR_FRAME_COUNT = 24;
const ART_FRAME_SIZE = 64;
const PLAYER_ROW = 0;
const POLICE_RED_ROW = 1;
const POLICE_BLUE_ROW = 2;
const SIREN_FLASH_MS = 170;
const CHUNK_TILES = 16;
/** Per-update wall-clock budget for row painting during the loading gate.
 * Synchronous Roku bitmap allocation itself is not pre-emptible, which is why
 * all chunk creation finishes before camera motion/gameplay begins. */
const CHUNK_BAKE_BUDGET_MS = 5;
/** Hard cap on bake rows per frame — belt-and-braces bound on the budget loop
 * (also terminates it if the roTimespan clock ever failed to create). */
const CHUNK_BAKE_MAX_ROWS_PER_FRAME = 64;
/** Avoid a permanent loading gate if an optional roof atlas cannot decode. */
const CITY_WARMUP_ATLAS_FALLBACK_MS = 2000;
const OFF_DUTY_FALLBACK_COLORS = [0xef4444ff, 0xf8fafcff, 0x60a5faff, 0xfacc15ff, 0x4ade80ff, 0x334155ff];
const FLOATING_TEXT_POOL_SIZE = 12;
// GTA-style fake 3D: building layers drawn scaled up around the screen
// center so towers lean away from the camera. Walls shift a little, roofs
// more — the exposed band in between reads as the building's side.
const WALL_PARALLAX = 0.06;
const ROOF_PARALLAX = 0.13;
/** Building layers bake at half resolution — flat colours upscale fine and
 * it quarters the extra surface memory. */
const BUILDING_LAYER_RES = 0.5;
const GEAR_REPEAT_INITIAL_MS = 420;
const GEAR_REPEAT_INTERVAL_MS = 300;
const MINIMAP_PIXELS_PER_CELL = 2;
const MINIMAP_MARGIN = 24;
/** Bottom-left minimap, blown up 2.5x and drawn at half opacity so it reads as
 * a HUD overlay rather than a solid panel. */
const MINIMAP_SCALE = 2.5;
const MINIMAP_OPACITY = 0.5;
const DEG_TO_RAD = Math.PI / 180;

const PICKUP_ART_FRAMES: Record<string, SpriteFrame> = {
  cash: { x: 0, y: 0, width: ART_FRAME_SIZE, height: ART_FRAME_SIZE },
  loot: { x: ART_FRAME_SIZE, y: 0, width: ART_FRAME_SIZE, height: ART_FRAME_SIZE },
  gun: { x: ART_FRAME_SIZE * 2, y: 0, width: ART_FRAME_SIZE, height: ART_FRAME_SIZE },
  missile: { x: ART_FRAME_SIZE * 3, y: 0, width: ART_FRAME_SIZE, height: ART_FRAME_SIZE },
  oil: { x: ART_FRAME_SIZE * 4, y: 0, width: ART_FRAME_SIZE, height: ART_FRAME_SIZE },
  smoke: { x: ART_FRAME_SIZE * 5, y: 0, width: ART_FRAME_SIZE, height: ART_FRAME_SIZE },
  wrench: { x: ART_FRAME_SIZE * 6, y: 0, width: ART_FRAME_SIZE, height: ART_FRAME_SIZE },
  objective: { x: ART_FRAME_SIZE * 7, y: 0, width: ART_FRAME_SIZE, height: ART_FRAME_SIZE },
};

const CITY_ROOF_FIRST_FRAME = 7;
const CITY_ROOF_FRAME_COUNT = 4;

const SOUND_VOLUME: Record<PoliceChaseSound, number> = {
  gun: 0.2,
  missile: 0.3,
  objective: 0.46,
  hit: 0.32,
  wreck: 0.44,
  bump: 0.34,
  crash: 0.4,
  pickup: 0.34,
  oil: 0.3,
  smoke: 0.3,
  skid: 0.34,
  jump: 0.36,
  heat: 0.4,
  escape: 0.42,
  siren: 0.18,
  busted: 0.5,
  wrecked: 0.5,
  shift: 0.16,
  garage: 0.4,
};

/**
 * Getaway City renderer/input shell. Opaque terrain and camera composition run
 * through the shared HS2D ring layer; only the transparent fake-3D building
 * walls/roofs remain lazily baked into visible chunks.
 */
export class PoliceChaseGameController implements GameController {
  private readonly game = new PoliceChaseGame();
  private readonly draw = new GameDrawHelpers();
  private readonly sprites = new SpriteSheetDrawHelper();
  private readonly carSheet: CarRotationSheetRenderer;
  private readonly terrain: PoliceChaseTerrainRenderer;
  private readonly copTerrain?: PoliceChaseTerrainRenderer;
  private readonly splitLeft?: SplitScreenSurface;
  private readonly splitRight?: SplitScreenSurface;
  private readonly city: CityChunkRenderer;
  private readonly hud = new PoliceChaseHudRenderer();
  private readonly helicopterLayer: HelicopterLayerRenderer;
  private readonly pickupSpriteUri: string;
  private readonly minimap: Hs2dMiniMap;
  private readonly minimapStylePolice: number;
  private readonly minimapStyleHeli: number;
  private readonly minimapStyleObjective: number;
  private readonly minimapStylePlayer: number;
  private isMinimapBaked = false;
  private readonly gearUpRepeater = new GearHoldRepeater();
  private readonly gearDownRepeater = new GearHoldRepeater();
  private readonly textRenderer = new Hs2dTextRenderer();
  private readonly floatingText: Hs2dFloatingTextSystem;
  private readonly floatingTextCamera = new PoliceChaseFloatingTextCamera();
  private readonly input: PoliceChaseInputState = {
    left: false,
    right: false,
    speedUp: false,
    speedDown: false,
    fire: false,
    weaponNext: false,
    weaponPrev: false,
    restart: false,
  };
  private readonly copInput = { left: false, right: false, accelerate: false, brake: false };
  private fireHeld = false;
  private zoom = 2;
  private sirenFlashMs = 0;
  private sirenFlashPhase = 0;
  private latestSnapshot: PoliceChaseSnapshot;
  private fpsElapsedMs = 0;
  private frameCount = 0;
  // Roku roBitmap creation is synchronous and cannot be pre-empted by the
  // row-bake timer. Keep simulation/camera motion frozen until every retained
  // building chunk and first-render cache has warmed under a loading cover.
  private isCityWarming = true;
  private cityWarmupElapsedMs = 0;
  private readonly multiplayer: boolean;
  private readonly badGuyPlayerIndex: number;
  private readonly copPlayerIndex: number;
  private readonly remotePlayerIndex: number;

  constructor(private readonly context: GameExampleContext, multiplayer = false) {
    this.multiplayer = multiplayer;
    const assignments = context.controlManager?.getPlayerAssignments() ?? [];
    const selectedBadGuy = findRolePlayerIndex(assignments, 'bad-guy', -1);
    const selectedCop = findRolePlayerIndex(assignments, 'cop', -1);
    this.badGuyPlayerIndex = selectedBadGuy >= 0 ? selectedBadGuy : (selectedCop === 0 ? 1 : 0);
    this.copPlayerIndex = selectedCop >= 0 ? selectedCop : (this.badGuyPlayerIndex === 0 ? 1 : 0);
    this.remotePlayerIndex = findRemotePlayerIndex(assignments);
    const carUri = resolveGameAssetUri(context, CAR_SPRITE_URI);
    const cityTileUri = resolveGameAssetUri(context, CITY_TILE_SPRITE_URI);
    this.pickupSpriteUri = resolveGameAssetUri(context, PICKUP_SPRITE_URI);
    const helicopterUri = resolveGameAssetUri(context, HELICOPTER_SPRITE_URI);
    this.carSheet = new CarRotationSheetRenderer(this.sprites, this.draw, carUri);
    const viewportWidth = multiplayer ? Math.floor(context.screenWidth / 2) : context.screenWidth;
    this.terrain = new PoliceChaseTerrainRenderer(
      this.game.city,
      cityTileUri,
      viewportWidth,
      context.screenHeight,
    );
    if (multiplayer) {
      this.copTerrain = new PoliceChaseTerrainRenderer(this.game.city, cityTileUri, context.screenWidth - viewportWidth, context.screenHeight);
      this.splitLeft = createSplitScreenSurface(viewportWidth, context.screenHeight);
      this.splitRight = createSplitScreenSurface(context.screenWidth - viewportWidth, context.screenHeight);
    }
    this.city = new CityChunkRenderer(this.game.city, cityTileUri);
    this.helicopterLayer = new HelicopterLayerRenderer(this.sprites, this.draw, helicopterUri);
    // Bottom-left minimap: the whole city at 2px per cell, scaled up 2.5x and
    // drawn at half opacity. Terrain bakes once on first render; per-frame work
    // is a blit plus a handful of dots.
    const minimapWidth = Math.round(this.game.city.width * MINIMAP_PIXELS_PER_CELL * MINIMAP_SCALE);
    const minimapHeight = Math.round(this.game.city.height * MINIMAP_PIXELS_PER_CELL * MINIMAP_SCALE);
    this.minimap = new Hs2dMiniMap({
      x: MINIMAP_MARGIN,
      y: context.screenHeight - minimapHeight - MINIMAP_MARGIN,
      width: minimapWidth,
      height: minimapHeight,
      worldWidth: this.game.city.worldWidth,
      worldHeight: this.game.city.worldHeight,
      backgroundColor: 0x1c212bff,
      borderColor: 0x0f172acc,
      opacity: MINIMAP_OPACITY,
    });
    this.minimapStylePolice = this.minimap.defineMarkerStyle({ color: 0xef4444ff, size: 7 });
    this.minimapStyleHeli = this.minimap.defineMarkerStyle({ color: 0xfb923cff, size: 9 });
    this.minimapStyleObjective = this.minimap.defineMarkerStyle({ color: 0xfacc15ff, size: 11, blinkPeriodMs: 700 });
    this.minimapStylePlayer = this.minimap.defineMarkerStyle({ color: 0xffffffff, size: 10 });
    this.floatingText = this.textRenderer.createFloatingTextSystem({
      id: 'police-chase:floating-text',
      capacity: FLOATING_TEXT_POOL_SIZE,
      font: this.draw.hudFont,
      cacheKeyPrefix: 'police-chase',
      coordinateSpace: 'world',
      cullBounds: { width: context.screenWidth, height: context.screenHeight, paddingX: 80, paddingY: 60 },
    });
    this.latestSnapshot = this.game.getRenderSnapshot(context.targetProfile);
  }

  reset(): void {
    this.game.reset();
    this.fireHeld = false;
    this.floatingText.clearAllText();
  }

  dispose(): void {
    this.terrain.dispose();
    this.copTerrain?.dispose();
    this.city.dispose();
  }

  update(deltaMs: number, inputs: GameInput[]): void {
    if (this.isCityWarming) {
      // Back remains responsive, but gameplay input must not queue behind a
      // loading frame and burst into the first live simulation update.
      for (const input of inputs) {
        if (input.isButton('back') && !input.release) {
          this.context.navigateToMenu();
          return;
        }
      }
      if (this.city.isReady()) {
        // The update that allocated/baked the final chunk already returned.
        // Use one allocation-free transition update before live simulation.
        this.isCityWarming = false;
        this.fpsElapsedMs = 0;
        this.frameCount = 0;
        return;
      }
      this.cityWarmupElapsedMs += Math.max(0, deltaMs);
      if (this.cityWarmupElapsedMs >= CITY_WARMUP_ATLAS_FALLBACK_MS) {
        this.city.enableProceduralAtlasFallback();
      }
      const bakePlayer = this.latestSnapshot.player;
      const bakeFocusX = bakePlayer.x + bakePlayer.width / 2;
      const bakeFocusY = bakePlayer.y + bakePlayer.height / 2;
      const bakeRad = bakePlayer.angleDeg * DEG_TO_RAD;
      this.city.buildChunks(CHUNK_BAKE_BUDGET_MS, bakeFocusX, bakeFocusY, Math.cos(bakeRad), Math.sin(bakeRad));
      this.updateStats(deltaMs);
      return;
    }

    const isDriving = this.latestSnapshot.phase === 'driving';
    const badGuyInputs = this.inputsForPlayer(inputs, this.badGuyPlayerIndex);
    const copInputs = this.multiplayer ? this.inputsForPlayer(inputs, this.copPlayerIndex) : [];
    for (const input of inputs) {
      if (input.isButton('back') && !input.release) {
        this.context.navigateToMenu();
        return;
      }
    }
    for (const input of badGuyInputs) {
      if (input.isButton('left')) this.input.left = !input.release;
      if (input.isButton('right')) this.input.right = !input.release;
      if (input.isButton('ok')) this.fireHeld = !input.release;
      if (input.isButton('up') && !input.held) this.gearUpRepeater.noteButton(!input.release);
      if (input.isButton('down') && !input.held) this.gearDownRepeater.noteButton(!input.release);
    }
    for (const input of copInputs) {
      if (input.isButton('left')) this.copInput.left = !input.release;
      if (input.isButton('right')) this.copInput.right = !input.release;
      if (input.isButton('up')) this.copInput.accelerate = !input.release;
      if (input.isButton('down')) this.copInput.brake = !input.release;
    }
    // Tap steps one gear; holding keeps stepping through the gears over time.
    // Tick both repeaters unconditionally so held timing never stalls.
    const gearUpRepeat = this.gearUpRepeater.tick(deltaMs);
    const gearDownRepeat = this.gearDownRepeater.tick(deltaMs);
    this.input.speedUp = wasPressed(badGuyInputs, 'up') || gearUpRepeat;
    this.input.speedDown = wasPressed(badGuyInputs, 'down') || gearDownRepeat;
    this.input.weaponNext = wasPressed(badGuyInputs, 'fastForward');
    this.input.weaponPrev = wasPressed(badGuyInputs, 'rewind');
    // Held OK autofires (the machine gun's cadence comes from its cooldown);
    // after a bust/wreck the same button restarts the run instead.
    this.input.fire = isDriving && this.fireHeld;
    this.input.restart = !isDriving && wasPressed(badGuyInputs, 'ok');

    this.sirenFlashMs += deltaMs;
    if (this.sirenFlashMs >= SIREN_FLASH_MS) {
      this.sirenFlashMs = 0;
      this.sirenFlashPhase = this.sirenFlashPhase === 0 ? 1 : 0;
    }
    // Speed-coupled zoom: parked it sits at a 2.24x close-up; at top speed it
    // pulls all the way out to 0.72 — roughly 2x further out than before — so
    // you can read the traffic ahead when you're really moving.
    const speedRatio = Math.min(1, this.latestSnapshot.player.speed / POLICE_CHASE_TOP_SPEED);
    const speedFactor = 2.24 - 1.52 * speedRatio;
    this.zoom += (speedFactor - this.zoom) * Math.min(1, deltaMs * 0.004);

    this.minimap.update(deltaMs);
    this.floatingText.update(deltaMs);
    const simulationSnapshot = this.game.tick(
      deltaMs,
      this.input,
      this.context.targetProfile,
      this.multiplayer ? this.copInput : undefined,
    );
    this.playSoundEvents(simulationSnapshot.soundEvents);
    this.emitPopupTexts(simulationSnapshot);
    // Physics stays on the deterministic 16 ms step, while the render camera
    // uses the accumulator remainder. This removes 50/60 Hz map-scroll judder
    // without smoothing inputs, collisions, or other gameplay state.
    this.latestSnapshot = this.game.getRenderSnapshot(this.context.targetProfile);
    this.input.speedUp = false;
    this.input.speedDown = false;
    this.input.weaponNext = false;
    this.input.weaponPrev = false;
    this.input.restart = false;
    this.updateStats(deltaMs);
  }

  render(screen: GameScreen): void {
    if (this.multiplayer && this.splitLeft && this.splitRight && this.copTerrain) {
      const snapshot = this.latestSnapshot;
      this.renderViewport(this.splitLeft, snapshot, snapshot.player, this.terrain, this.splitLeft.GetWidth(), this.context.screenHeight, true);
      this.renderViewport(this.splitRight, snapshot, this.game.getPlayerCop(), this.copTerrain, this.splitRight.GetWidth(), this.context.screenHeight, false);
      screen.Clear(0x020617ff);
      screen.DrawObject(0, 0, this.splitLeft);
      screen.DrawObject(this.splitLeft.GetWidth(), 0, this.splitRight);
      this.draw.rect(screen, this.splitLeft.GetWidth() - 3, 0, 6, this.context.screenHeight, 0xf8fafcff);
      this.draw.text(screen, 'BAD GUY', 18, 18, 0xfbbf24ff, this.draw.hudFont);
      this.draw.text(screen, 'COP', this.splitLeft.GetWidth() + 18, 18, 0x60a5faff, this.draw.hudFont);
      if (this.isCityWarming) this.drawCityWarmup(screen);
      return;
    }
    const snapshot = this.latestSnapshot;
    this.renderViewport(screen, snapshot, snapshot.player, this.terrain, this.context.screenWidth, this.context.screenHeight, true);
    if (this.isCityWarming) {
      this.drawCityWarmup(screen);
    }
  }

  private renderViewport(
    screen: GameScreen,
    snapshot: PoliceChaseSnapshot,
    focus: { x: number; y: number; width: number; height: number },
    terrain: PoliceChaseTerrainRenderer,
    viewportWidth: number,
    viewportHeight: number,
    drawHud: boolean,
  ): void {
    const fitScale = Math.min(viewportWidth / snapshot.viewportWidth, viewportHeight / snapshot.viewportHeight);
    let minZoom = 0.4;
    if (snapshot.worldWidth > 0 && snapshot.worldHeight > 0) {
      minZoom = Math.max(
        viewportWidth / (fitScale * snapshot.worldWidth),
        viewportHeight / (fitScale * snapshot.worldHeight),
        0.4,
      );
    }
    if (this.zoom < minZoom) this.zoom = minZoom;
    const scale = fitScale * this.zoom;
    const visibleWidth = viewportWidth / scale;
    const visibleHeight = viewportHeight / scale;
    const targetCameraX = focus.x + focus.width / 2 - visibleWidth / 2;
    const targetCameraY = focus.y + focus.height / 2 - visibleHeight / 2;
    const terrainReady = terrain.update(targetCameraX, targetCameraY, scale);
    // The HS2D camera owns world-bound clamping. Every remaining hand-drawn
    // gameplay/building layer reads the same retained camera so there is no
    // second projection path that can drift or quantize differently.
    const cameraX = terrainReady ? terrain.getCameraX() : targetCameraX;
    const cameraY = terrainReady ? terrain.getCameraY() : targetCameraY;
    const renderScale = terrainReady ? terrain.getScale() : scale;
    // Mutate the camera in place so the floating-text projection tracks the
    // frame's camera without rebuilding the object.
    this.floatingTextCamera.setViewport(cameraX, cameraY, renderScale);

    if (!terrainReady || !terrain.render(screen)) {
      screen.Clear(0x161b24ff);
    }
    this.drawDecals(screen, snapshot, cameraX, cameraY, renderScale, 'oil');
    this.drawObjectiveBeacon(screen, snapshot, cameraX, cameraY, renderScale);
    this.drawPickups(screen, snapshot, cameraX, cameraY, renderScale);
    this.drawCars(screen, snapshot, cameraX, cameraY, renderScale, visibleWidth, visibleHeight);
    this.drawProjectiles(screen, snapshot, cameraX, cameraY, renderScale);
    this.drawDecals(screen, snapshot, cameraX, cameraY, renderScale, 'smoke');
    // Buildings draw over the street layer with center-anchored parallax —
    // cars vanish behind towers exactly like the original GTA.
    this.city.drawBuildingLayers(screen, cameraX, cameraY, renderScale, viewportWidth, viewportHeight);
    this.helicopterLayer.draw(screen, snapshot, cameraX, cameraY, renderScale, viewportWidth, viewportHeight);
    this.drawObjectiveArrow(screen, snapshot, cameraX, cameraY, renderScale);
    this.drawBustedRing(screen, snapshot, cameraX, cameraY, renderScale);
    this.floatingText.draw(screen, this.floatingTextCamera);
    if (drawHud && !this.multiplayer) this.drawMinimap(screen, snapshot);
    if (drawHud) this.hud.draw(screen, this.draw, snapshot, viewportWidth, viewportHeight);
  }

  private inputsForPlayer(inputs: GameInput[], playerIndex: number): GameInput[] {
    const allowUnassigned = playerIndex === this.remotePlayerIndex;
    const result: GameInput[] = [];
    for (let i = 0; i < inputs.length; i++) {
      if (isHs2dGameplayInputForPlayer(inputs[i], playerIndex, allowUnassigned)) result.push(inputs[i]);
    }
    return result;
  }

  private drawCityWarmup(screen: GameScreen): void {
    const screenWidth = this.context.screenWidth;
    const screenHeight = this.context.screenHeight;
    const built = this.city.getBuiltCount();
    const total = this.city.getChunkCount();
    const ratio = total > 0 ? Math.min(1, built / total) : 1;
    const panelWidth = 560;
    const panelX = (screenWidth - panelWidth) / 2;
    const panelY = screenHeight / 2 - 92;
    this.draw.rect(screen, 0, 0, screenWidth, screenHeight, 0x0f172aff);
    this.draw.text(screen, 'PREPARING GETAWAY CITY', panelX + 82, panelY, 0xffffffff, this.draw.titleFont);
    this.draw.rect(screen, panelX, panelY + 66, panelWidth, 22, 0x334155ff);
    this.draw.rect(screen, panelX, panelY + 66, panelWidth * ratio, 22, 0x38bdf8ff);
    this.draw.text(screen, String(built) + ' / ' + String(total) + ' CITY CHUNKS', panelX + 170, panelY + 116, 0xcbd5e1ff, this.draw.smallFont);
  }

  private drawMinimap(screen: GameScreen, snapshot: PoliceChaseSnapshot): void {
    if (!this.isMinimapBaked) {
      this.isMinimapBaked = true;
      this.bakeMinimapTerrain();
    }
    this.minimap.draw(screen);
    const police = snapshot.police;
    for (let i = 0; i < police.length; i++) {
      const unit = police[i];
      if (unit.isActive) {
        this.minimap.drawMarker(screen, this.minimapStylePolice, unit.x + unit.width / 2, unit.y + unit.height / 2);
      }
    }
    const helicopters = snapshot.helicopters;
    for (let i = 0; i < helicopters.length; i++) {
      const unit = helicopters[i];
      if (unit.isActive) {
        this.minimap.drawMarker(screen, this.minimapStyleHeli, unit.x + unit.width / 2, unit.y + unit.height / 2);
      }
    }
    this.minimap.drawMarker(screen, this.minimapStyleObjective, snapshot.objective.x, snapshot.objective.y);
    const player = snapshot.player;
    this.minimap.drawHeadingMarker(
      screen,
      this.minimapStylePlayer,
      player.x + player.width / 2,
      player.y + player.height / 2,
      player.angleDeg * DEG_TO_RAD,
    );
  }

  /** City terrain at minimap resolution; runs once, on the first rendered frame.
   * Baked into an alpha surface with half-opacity tile colours so the whole map
   * reads at ~0.5 opacity (the minimap's opacity option only scales the frame
   * and markers, not this baked surface). */
  private bakeMinimapTerrain(): void {
    if (!this.minimap.beginBackgroundPaint(0x00000000, true)) {
      return;
    }
    const city = this.game.city;
    const tileSize = city.tileSize;
    for (let cellY = 0; cellY < city.height; cellY++) {
      for (let cellX = 0; cellX < city.width; cellX++) {
        const kind = city.kindAtCell(cellX, cellY);
        if (kind === 'building') {
          continue;
        }
        this.minimap.paintBackgroundRect(cellX * tileSize, cellY * tileSize, tileSize, tileSize, minimapTileColor(kind));
      }
    }
  }

  private emitPopupTexts(snapshot: PoliceChaseSnapshot): void {
    for (let i = 0; i < snapshot.popupEvents.length; i++) {
      const popup = snapshot.popupEvents[i];
      const color = popupColor(popup.kind);
      this.floatingText.emitText({
        text: popup.text,
        x: popup.x,
        y: popup.y,
        color,
        velocityY: -38,
        lifetimeMs: 1200,
        fadeAfterMs: 700,
        fadeColor: this.draw.alpha(color, 0.4),
      });
    }
  }

  private drawObjectiveBeacon(screen: GameScreen, snapshot: PoliceChaseSnapshot, cameraX: number, cameraY: number, scale: number): void {
    const objective = snapshot.objective;
    const centerX = (objective.x - cameraX) * scale;
    const centerY = (objective.y - cameraY) * scale;
    if (centerX < -160 || centerY < -160 || centerX > this.context.screenWidth + 160 || centerY > this.context.screenHeight + 160) {
      return;
    }
    const pulse = (snapshot.elapsedMs % 900) / 900;
    const half = (34 + pulse * 30) * scale;
    const thickness = Math.max(3, 4 * scale);
    const color = this.draw.alpha(0xfacc15ff, 0.95 - pulse * 0.65);
    this.draw.rect(screen, centerX - half, centerY - half, half * 2, thickness, color);
    this.draw.rect(screen, centerX - half, centerY + half - thickness, half * 2, thickness, color);
    this.draw.rect(screen, centerX - half, centerY - half, thickness, half * 2, color);
    this.draw.rect(screen, centerX + half - thickness, centerY - half, thickness, half * 2, color);
    const artSize = 46 * scale;
    if (!this.sprites.drawFrame(
      screen,
      this.pickupSpriteUri,
      PICKUP_ART_FRAMES.objective,
      centerX - artSize / 2,
      centerY - artSize / 2,
      artSize,
      artSize,
    )) {
      this.draw.rect(screen, centerX - 6 * scale, centerY - 6 * scale, 12 * scale, 12 * scale, 0xfacc15ff);
    }
  }

  /** Dotted dart from the player toward an offscreen-ish objective. */
  private drawObjectiveArrow(screen: GameScreen, snapshot: PoliceChaseSnapshot, cameraX: number, cameraY: number, scale: number): void {
    const player = snapshot.player;
    const worldDx = snapshot.objective.x - (player.x + player.width / 2);
    const worldDy = snapshot.objective.y - (player.y + player.height / 2);
    const distance = Math.sqrt(worldDx * worldDx + worldDy * worldDy);
    if (distance < 380) {
      return;
    }
    const dirX = worldDx / distance;
    const dirY = worldDy / distance;
    const originX = (player.x + player.width / 2 - cameraX) * scale;
    const originY = (player.y + player.height / 2 - cameraY) * scale;
    for (let i = 0; i < 4; i++) {
      const size = 11 - i * 2;
      const reach = 58 + i * 13;
      this.draw.rect(
        screen,
        originX + dirX * reach - size / 2,
        originY + dirY * reach - size / 2,
        size,
        size,
        this.draw.alpha(0xfacc15ff, 1 - i * 0.18),
      );
    }
  }

  private drawCars(
    screen: GameScreen,
    snapshot: PoliceChaseSnapshot,
    cameraX: number,
    cameraY: number,
    scale: number,
    visibleWidth: number,
    visibleHeight: number,
  ): void {
    for (const unit of snapshot.traffic) {
      if (unit.isActive && this.isVisible(unit.x, unit.y, unit.width, unit.height, cameraX, cameraY, visibleWidth, visibleHeight)) {
        this.carSheet.drawCar(screen, unit.colorRow, unit.angleDeg, unit.x, unit.y, unit.width, unit.height, cameraX, cameraY, scale);
      }
    }
    for (const unit of snapshot.police) {
      if (!unit.isActive || !this.isVisible(unit.x, unit.y, unit.width, unit.height, cameraX, cameraY, visibleWidth, visibleHeight)) {
        continue;
      }
      // Light bar flash: alternate the red/blue siren rows; ramming cops
      // flash twice as fast (phase from the ram state, not extra timers).
      const fastFlash = unit.state === POLICE_STATE_RAM ? 1 : 0;
      const phase = (this.sirenFlashPhase + fastFlash) % 2;
      this.carSheet.drawCar(screen, phase === 0 ? POLICE_RED_ROW : POLICE_BLUE_ROW, unit.angleDeg, unit.x, unit.y, unit.width, unit.height, cameraX, cameraY, scale);
    }

    const player = snapshot.player;
    const lift = player.isAirborne ? Math.sin(player.jumpProgress * Math.PI) * 32 : 0;
    if (player.isAirborne) {
      this.draw.rect(screen, (player.x - cameraX + 8) * scale, (player.y - cameraY + player.height + 8) * scale, (player.width - 16) * scale, 5 * scale, 0x11111166);
    }
    this.carSheet.drawCar(screen, PLAYER_ROW, player.angleDeg, player.x, player.y - lift, player.width, player.height, cameraX, cameraY, scale);
  }

  private drawProjectiles(screen: GameScreen, snapshot: PoliceChaseSnapshot, cameraX: number, cameraY: number, scale: number): void {
    for (const projectile of snapshot.projectiles) {
      if (!projectile.isActive) {
        continue;
      }
      const x = (projectile.x - cameraX) * scale;
      const y = (projectile.y - cameraY) * scale;
      const angle = projectile.angleDeg;
      const horizontal = angle < 45 || angle > 315 || (angle > 135 && angle < 225);
      const length = horizontal ? projectile.width : projectile.height;
      const girth = horizontal ? projectile.height : projectile.width;
      this.draw.rect(screen, x, y, length * scale, girth * scale, projectile.kind === 'missile' ? 0xfff7adff : 0xfde68aff);
    }
  }

  private drawPickups(screen: GameScreen, snapshot: PoliceChaseSnapshot, cameraX: number, cameraY: number, scale: number): void {
    for (const pickup of snapshot.pickups) {
      if (!pickup.isActive) {
        continue;
      }
      const x = (pickup.x - cameraX) * scale;
      const y = (pickup.y - cameraY) * scale;
      const size = pickup.width * scale;
      const frame = PICKUP_ART_FRAMES[pickup.kind] ?? PICKUP_ART_FRAMES.wrench;
      const artSize = size * 1.28;
      if (!this.sprites.drawFrame(
        screen,
        this.pickupSpriteUri,
        frame,
        x + (size - artSize) / 2,
        y + (size - artSize) / 2,
        artSize,
        artSize,
      )) {
        this.draw.rect(screen, x, y, size, size, 0x111827dd);
        this.draw.rect(screen, x + 2, y + 2, size - 4, size - 4, pickupColor(pickup.kind));
        this.draw.text(screen, pickupGlyph(pickup.kind), x + size * 0.3, y + size * 0.68, 0x111827ff, this.draw.smallFont);
      }
    }
  }

  private drawDecals(screen: GameScreen, snapshot: PoliceChaseSnapshot, cameraX: number, cameraY: number, scale: number, kind: 'oil' | 'smoke'): void {
    for (const decal of snapshot.decals) {
      if (!decal.isActive || decal.kind !== kind) {
        continue;
      }
      const x = (decal.x - cameraX) * scale;
      const y = (decal.y - cameraY) * scale;
      if (kind === 'oil') {
        this.draw.rect(screen, x - 26 * scale, y - 14 * scale, 52 * scale, 28 * scale, 0x0b0f16cc);
        this.draw.rect(screen, x - 18 * scale, y - 20 * scale, 36 * scale, 12 * scale, 0x0b0f16aa);
      } else {
        // Smoke billows out as it ages.
        const age = 1 - decal.remainingMs / 2600;
        const radius = (26 + age * 42) * scale;
        this.draw.rect(screen, x - radius, y - radius * 0.7, radius * 2, radius * 1.4, this.draw.alpha(0xd1d5dbff, 0.5 * (1 - age)));
        this.draw.rect(screen, x - radius * 0.6, y - radius, radius * 1.2, radius * 2, this.draw.alpha(0xe5e7ebff, 0.4 * (1 - age)));
      }
    }
  }

  private drawBustedRing(screen: GameScreen, snapshot: PoliceChaseSnapshot, cameraX: number, cameraY: number, scale: number): void {
    if (snapshot.bustedProgress <= 0 || snapshot.phase !== 'driving') {
      return;
    }
    const player = snapshot.player;
    const centerX = (player.x + player.width / 2 - cameraX) * scale;
    const centerY = (player.y + player.height / 2 - cameraY) * scale;
    const half = (150 - snapshot.bustedProgress * 110) * scale;
    const thickness = Math.max(3, 4 * scale);
    const color = this.sirenFlashPhase === 0 ? 0xef4444ee : 0x3b82f6ee;
    this.draw.rect(screen, centerX - half, centerY - half, half * 2, thickness, color);
    this.draw.rect(screen, centerX - half, centerY + half - thickness, half * 2, thickness, color);
    this.draw.rect(screen, centerX - half, centerY - half, thickness, half * 2, color);
    this.draw.rect(screen, centerX + half - thickness, centerY - half, thickness, half * 2, color);
  }

  private isVisible(x: number, y: number, width: number, height: number, cameraX: number, cameraY: number, viewportWidth: number, viewportHeight: number): boolean {
    const pad = 96;
    return x + width >= cameraX - pad
      && x <= cameraX + viewportWidth + pad
      && y + height >= cameraY - pad
      && y <= cameraY + viewportHeight + pad;
  }

  private playSoundEvents(events: PoliceChaseSound[]): void {
    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      this.context.audioManager.playSfx(`police-chase.${event}`, SOUND_VOLUME[event], i % 2);
    }
  }

  private updateStats(deltaMs: number): void {
    this.fpsElapsedMs += deltaMs;
    this.frameCount++;
    if (this.fpsElapsedMs < 1000) {
      return;
    }
    const fps = Math.floor(this.frameCount * 1000 / this.fpsElapsedMs);
    const terrain = this.terrain.getStats();
    console.info(
      `[police-chase] fps: ${fps}`
      + ` terrain visible/resident: ${terrain.visibleTiles}/${terrain.residentTiles}`
      + ` repaint/paint: ${terrain.repaintedTiles}/${terrain.paintedTiles}`
      + ` clears/blits: ${terrain.clearOperations}/${terrain.composedRegions}`
      + ` building chunks: ${this.city.getBuiltCount()}/${this.city.getChunkCount()}`
      + ` warmup: ${this.isCityWarming ? 1 : 0}`
      + ` heat: ${this.latestSnapshot.heatStars} phase: ${this.latestSnapshot.phase}`,
    );
    this.fpsElapsedMs = 0;
    this.frameCount = 0;
  }
}

/**
 * World-to-screen projection for the floating-text layer. Real methods (not
 * per-frame arrow closures) so the shape stays stable; the frame's camera is
 * pushed in via setViewport rather than rebuilding the object each render.
 */
class PoliceChaseFloatingTextCamera implements Hs2dTextSpriteCamera {
  x = 0;
  y = 0;
  private scale = 1;

  setViewport(cameraX: number, cameraY: number, scale: number): void {
    this.x = cameraX;
    this.y = cameraY;
    this.scale = scale;
  }

  toScreenX(worldX: number): number {
    return (worldX - this.x) * this.scale;
  }

  toScreenY(worldY: number): number {
    return (worldY - this.y) * this.scale;
  }
}

/**
 * Interned 24x15° rotation-sheet car drawing with rect fallback while the
 * sheet bitmap streams in. Rows: player, police red-flash, police blue-flash,
 * then traffic colours.
 */
class CarRotationSheetRenderer {
  private readonly frames: SpriteFrame[][] = [];

  constructor(
    private readonly sprites: SpriteSheetDrawHelper,
    private readonly drawHelpers: GameDrawHelpers,
    private readonly uri: string,
  ) {
  }

  drawCar(
    screen: GameScreen,
    row: number,
    angleDeg: number,
    worldX: number,
    worldY: number,
    width: number,
    height: number,
    cameraX: number,
    cameraY: number,
    scale: number,
  ): void {
    const frame = this.getFrame(row, angleDeg);
    const drawSize = Math.max(width, height) * 1.42 * scale;
    const x = (worldX + width / 2 - cameraX) * scale - drawSize / 2;
    const y = (worldY + height / 2 - cameraY) * scale - drawSize / 2;
    if (!this.sprites.drawFrame(screen, this.uri, frame, x, y, drawSize, drawSize)) {
      const color = OFF_DUTY_FALLBACK_COLORS[row] ?? 0xf8fafcff;
      this.drawHelpers.rect(screen, (worldX - cameraX) * scale, (worldY - cameraY) * scale, width * scale, height * scale, color);
    }
  }

  /** Frame rects are interned per row/column — no per-car per-frame objects. */
  private getFrame(row: number, angleDeg: number): SpriteFrame {
    const normalized = ((angleDeg % 360) + 360) % 360;
    const column = Math.round(normalized / 15) % CAR_FRAME_COUNT;
    let rowFrames = this.frames[row];
    if (!rowFrames) {
      rowFrames = [];
      this.frames[row] = rowFrames;
    }
    let frame = rowFrames[column];
    if (!frame) {
      frame = {
        x: column * CAR_FRAME_SIZE,
        y: row * CAR_FRAME_SIZE,
        width: CAR_FRAME_SIZE,
        height: CAR_FRAME_SIZE,
      };
      rowFrames[column] = frame;
    }
    return frame;
  }
}

/**
 * Bakes the fake-3D building walls/roofs into retained chunk surfaces. The
 * opaque terrain is owned by PoliceChaseTerrainRenderer's shared HS2D ring
 * layer, so this class no longer allocates, paints, or composes ground chunks.
 */
export class CityChunkRenderer {
  private readonly cityTileBitmapCache = new GameBitmapCache();
  private readonly cityTileRegions: GameRegionSource[] = [];
  private cityTileRegionsReady = false;
  private readonly chunkCols: number;
  private readonly chunkRows: number;
  private readonly wallSurfaces: Array<ChunkSurface | undefined> = [];
  private readonly roofSurfaces: Array<ChunkSurface | undefined> = [];
  private builtCount = 0;

  // Resumable bake cursor. Row painting is sliced to a loading-update budget;
  // the opaque warmup cover absorbs Roku's non-preemptible bitmap allocations.
  // All cursor state is plain number fields — no per-frame closures or arrays.
  // `bakeChunk` is -1 when no chunk is in
  // progress; `bakeStage` is 0=wall, 1=roof; `bakeRow` is the next row within
  // the current stage.
  private bakeChunk = -1;
  private bakeStage = 0;
  private bakeRow = 0;
  // Cells-high of the chunk currently in progress (rows to bake per stage).
  private bakeRowsHigh = 0;
  // Chunks we've begun baking (completed or failed-to-allocate). Keeps
  // pickNextChunk from re-selecting a chunk whose surface allocation failed and
  // spinning on it forever. Allocated once, mutated in place.
  private readonly chunkAttempted: boolean[] = [];
  // Millisecond clock for the bake budget — same roTimespan primitive the game
  // runtime's frame loop uses (WebRoTimespan shim on web, native on Roku).
  private readonly bakeTimer: BakeTimer | undefined;

  // Reserved reusable region slots for the wall/roof chunks. The current Roku
  // fast path uses edge-snapped direct bitmap blits; the arrays keep the helper
  // signature stable for tests and a future safe cropped-region implementation.
  private readonly wallRegions: Array<RegionEntry | undefined> = [];
  private readonly roofRegions: Array<RegionEntry | undefined> = [];

  constructor(private readonly city: PoliceChaseCity, private readonly cityTileUri: string) {
    this.chunkCols = Math.ceil(city.width / CHUNK_TILES);
    this.chunkRows = Math.ceil(city.height / CHUNK_TILES);
    for (let i = 0; i < this.chunkCols * this.chunkRows; i++) {
      this.wallSurfaces.push(undefined);
      this.roofSurfaces.push(undefined);
      this.wallRegions.push(undefined);
      this.roofRegions.push(undefined);
      this.chunkAttempted.push(false);
    }
    this.bakeTimer = CreateObject<BakeTimer>('roTimespan');
    if (this.bakeTimer) {
      this.bakeTimer.Mark();
    }
  }

  /** Milliseconds since construction (0 if the timer failed to create — the
   * per-frame row cap still bounds the bake loop in that case). */
  private nowMs(): number {
    return this.bakeTimer ? this.bakeTimer.TotalMilliseconds() : 0;
  }

  /**
   * Blit a chunk surface at `scale`, landing at screen (screenX, screenY).
   * `surface` maps to the world rect [worldX, worldX+surfPx) so the on-screen
   * footprint is [screenX, screenX+surfW*scale). Chunks whose footprint does not
   * overlap the viewport are culled (draw nothing); any chunk that overlaps is
   * blitted in full.
   *
   * NOTE: an earlier version cropped each blit to its on-screen intersection via
   * a repositioned roRegion to bound overdraw. On device that roRegion +
   * DrawScaledObject path rendered nothing when zoomed in (the whole-surface
   * fast path never fired, since a chunk is larger than the screen while
   * driving), leaving the city as a black void and the parallax layers as
   * incoherent slices. Blitting the full surface with a viewport cull is
   * correct on device and holds 56-62fps while driving; the `regions`/
   * `regionIndex` params are retained for call-site compatibility.
   *
   * Like Hs2dChunkedTileLayer, both destination edges are snapped and the
   * effective scale is derived from those endpoints. Adjacent chunks therefore
   * share the exact same device pixel at fractional camera zooms; rounding only
   * the origin while passing the nominal scale can leave a one-pixel seam or
   * overlap that shimmers as the camera moves.
   */
  private drawCroppedSurface(
    screen: GameScreen,
    surface: ChunkSurface,
    regions: Array<RegionEntry | undefined>,
    regionIndex: number,
    surfW: number,
    surfH: number,
    screenX: number,
    screenY: number,
    scale: number,
    screenWidth: number,
    screenHeight: number,
  ): void {
    const drawX = Math.floor(screenX);
    const drawY = Math.floor(screenY);
    const drawMaxX = Math.floor(screenX + surfW * scale);
    const drawMaxY = Math.floor(screenY + surfH * scale);
    // Viewport cull: skip chunks whose snapped footprint is fully off-screen.
    if (drawMaxX <= 0 || drawMaxY <= 0 || drawX >= screenWidth || drawY >= screenHeight) {
      return;
    }
    if (drawMaxX <= drawX || drawMaxY <= drawY) {
      return;
    }
    screen.DrawScaledObject(
      drawX,
      drawY,
      (drawMaxX - drawX) / surfW,
      (drawMaxY - drawY) / surfH,
      surface,
    );
  }

  getChunkCount(): number {
    return this.wallSurfaces.length;
  }

  getBuiltCount(): number {
    return this.builtCount;
  }

  isReady(): boolean {
    return this.builtCount >= this.wallSurfaces.length;
  }

  /** Fall back to procedural roofs if the optional atlas never becomes ready. */
  enableProceduralAtlasFallback(): void {
    if (this.cityTileRegionsReady) {
      return;
    }
    this.cityTileRegions.length = 0;
    this.cityTileRegionsReady = true;
  }

  /**
   * Bake city chunks under a per-frame time budget. Baking is sliced into
   * single tile-rows: each iteration bakes one row of the in-progress chunk's
   * current layer, then checks the wall clock and yields once `budgetMs` is
   * spent — the cursor resumes mid-chunk next frame. Only the two transparent
   * building layers are baked; ground tiles are retained by HS2D.
   *
   * `focusX`/`focusY` are the player's world position and `dirX`/`dirY` a unit
   * travel vector; when a new chunk is started the nearest-unbaked chunk to a
   * point pushed slightly ahead along travel is chosen, so the road in front of
   * the player fills in first. Allocation-free: only number fields mutate.
   */
  buildChunks(budgetMs: number, focusX: number, focusY: number, dirX: number, dirY: number): void {
    // Do not permanently bake fallback rectangles while the streamed art is
    // still decoding. The loading cover remains until the atlas is ready (or
    // the bounded procedural fallback is enabled).
    if (!this.ensureCityTileRegions()) {
      return;
    }
    if (this.builtCount >= this.wallSurfaces.length) {
      return;
    }
    const startMs = this.nowMs();
    const deadline = startMs + budgetMs;
    let rowsBaked = 0;
    while (rowsBaked < CHUNK_BAKE_MAX_ROWS_PER_FRAME) {
      if (this.bakeChunk < 0) {
        // Not named `next`: that's a BrightScript reserved word and the
        // transpiler rejects it as an identifier (HS-1027).
        const upcoming = this.pickNextChunk(focusX, focusY, dirX, dirY);
        if (upcoming < 0) {
          break;
        }
        this.beginChunk(upcoming);
        if (this.bakeChunk < 0) {
          continue; // allocation failed; chunk skipped — try the next one
        }
      }
      this.bakeStageRow();
      rowsBaked++;
      if (this.builtCount >= this.wallSurfaces.length) {
        break;
      }
      if (this.nowMs() >= deadline) {
        break;
      }
    }
  }

  /** Prepare cursor + allocate the transparent building surfaces for a chunk. */
  private beginChunk(index: number): void {
    const col = index % this.chunkCols;
    const row = Math.floor(index / this.chunkCols);
    const tileSize = this.city.tileSize;
    const startX = col * CHUNK_TILES;
    const startY = row * CHUNK_TILES;
    const cellsWide = Math.min(CHUNK_TILES, this.city.width - startX);
    const cellsHigh = Math.min(CHUNK_TILES, this.city.height - startY);
    this.chunkAttempted[index] = true;
    const buildTile = tileSize * BUILDING_LAYER_RES;
    const wall = createChunkSurface(Math.ceil(cellsWide * buildTile), Math.ceil(cellsHigh * buildTile), true);
    if (wall) { wall.Clear(0x00000000); }
    this.wallSurfaces[index] = wall;
    const roof = createChunkSurface(Math.ceil(cellsWide * buildTile), Math.ceil(cellsHigh * buildTile), true);
    if (roof) { roof.Clear(0x00000000); }
    this.roofSurfaces[index] = roof;
    if (!wall && !roof) {
      this.builtCount++;
      this.bakeChunk = -1;
      return;
    }
    this.bakeChunk = index;
    this.bakeStage = 0;
    this.bakeRow = 0;
    this.bakeRowsHigh = cellsHigh;
  }

  /** Bake one tile-row of the in-progress building layer and advance. */
  private bakeStageRow(): void {
    const index = this.bakeChunk;
    this.bakeBuildingRow(index, this.bakeRow, this.bakeStage === 1);
    this.bakeRow++;
    if (this.bakeRow >= this.bakeRowsHigh) {
      this.bakeRow = 0;
      this.bakeStage++;
      if (this.bakeStage > 1) {
        this.builtCount++;
        this.bakeChunk = -1;
      }
    }
  }

  /** Nearest unbaked chunk to a focus point nudged ahead along travel. Cheap
   * linear scan over the chunk grid (≤30 chunks); runs only when starting a new
   * chunk, not per row. Returns -1 when everything is baked. */
  private pickNextChunk(focusX: number, focusY: number, dirX: number, dirY: number): number {
    const chunkPx = CHUNK_TILES * this.city.tileSize;
    // Bias the search origin ~1.5 chunks ahead so the road in front bakes first.
    const aheadX = focusX + dirX * chunkPx * 1.5;
    const aheadY = focusY + dirY * chunkPx * 1.5;
    let best = -1;
    let bestDist = 0;
    for (let i = 0; i < this.wallSurfaces.length; i++) {
      if (this.chunkAttempted[i]) {
        continue;
      }
      const col = i % this.chunkCols;
      const row = Math.floor(i / this.chunkCols);
      const cx = (col + 0.5) * chunkPx;
      const cy = (row + 0.5) * chunkPx;
      const dx = cx - aheadX;
      const dy = cy - aheadY;
      const dist = dx * dx + dy * dy;
      if (best < 0 || dist < bestDist) {
        best = i;
        bestDist = dist;
      }
    }
    return best;
  }

  /** @hotPath — parallax building blit; must not allocate. Each layer draws
   * scaled up around the screen center, so buildings lean away from the
   * camera (walls a little, roofs more) like the original GTA. */
  drawBuildingLayers(
    screen: GameScreen,
    cameraX: number,
    cameraY: number,
    scale: number,
    screenWidth: number,
    screenHeight: number,
  ): void {
    this.drawParallaxLayer(screen, this.wallSurfaces, this.wallRegions, WALL_PARALLAX, cameraX, cameraY, scale, screenWidth, screenHeight);
    this.drawParallaxLayer(screen, this.roofSurfaces, this.roofRegions, ROOF_PARALLAX, cameraX, cameraY, scale, screenWidth, screenHeight);
  }

  private drawParallaxLayer(
    screen: GameScreen,
    surfaces: Array<ChunkSurface | undefined>,
    regions: Array<RegionEntry | undefined>,
    parallax: number,
    cameraX: number,
    cameraY: number,
    scale: number,
    screenWidth: number,
    screenHeight: number,
  ): void {
    const chunkPx = CHUNK_TILES * this.city.tileSize;
    const effScale = scale * (1 + parallax);
    const centerWorldX = cameraX + screenWidth / (2 * scale);
    const centerWorldY = cameraY + screenHeight / (2 * scale);
    // Cull to the exact world span that lands on screen under the amplified
    // parallax scale. Because effScale > scale the parallax view is *narrower*
    // than the ground view, so the old "pad by one full chunk" bound drew up
    // to a full 1024px chunk of pure overdraw per edge each frame — the main
    // per-frame scaled-blit cost. One tile of slack absorbs rounding.
    const slack = this.city.tileSize;
    const halfWorldW = screenWidth / (2 * effScale) + slack;
    const halfWorldH = screenHeight / (2 * effScale) + slack;
    const firstCol = Math.max(0, Math.floor((centerWorldX - halfWorldW) / chunkPx));
    const firstRow = Math.max(0, Math.floor((centerWorldY - halfWorldH) / chunkPx));
    const lastCol = Math.min(this.chunkCols - 1, Math.floor((centerWorldX + halfWorldW) / chunkPx));
    const lastRow = Math.min(this.chunkRows - 1, Math.floor((centerWorldY + halfWorldH) / chunkPx));
    const bitmapScale = effScale / BUILDING_LAYER_RES;
    const buildTileSize = this.city.tileSize * BUILDING_LAYER_RES;
    for (let row = firstRow; row <= lastRow; row++) {
      for (let col = firstCol; col <= lastCol; col++) {
        const index = row * this.chunkCols + col;
        const surface = surfaces[index];
        if (!surface) {
          continue;
        }
        const screenX = (col * chunkPx - centerWorldX) * effScale + screenWidth / 2;
        const screenY = (row * chunkPx - centerWorldY) * effScale + screenHeight / 2;
        // Half-res building surfaces: source pixels = clamped cell span * half tile.
        const cellsWide = Math.min(CHUNK_TILES, this.city.width - col * CHUNK_TILES);
        const cellsHigh = Math.min(CHUNK_TILES, this.city.height - row * CHUNK_TILES);
        const surfW = Math.ceil(cellsWide * buildTileSize);
        const surfH = Math.ceil(cellsHigh * buildTileSize);
        this.drawCroppedSurface(screen, surface, regions, index, surfW, surfH, screenX, screenY, bitmapScale, screenWidth, screenHeight);
      }
    }
  }

  /** Paint one tile-row of a building layer (wall or roof) for chunk `index`.
   * Half-resolution alpha surface allocated/cleared by beginChunk; only
   * 'building' cells draw, everything else stays transparent. */
  private bakeBuildingRow(index: number, localRow: number, isRoof: boolean): void {
    const surface = isRoof ? this.roofSurfaces[index] : this.wallSurfaces[index];
    if (!surface) {
      return;
    }
    const col = index % this.chunkCols;
    const row = Math.floor(index / this.chunkCols);
    const tileSize = this.city.tileSize * BUILDING_LAYER_RES;
    const startX = col * CHUNK_TILES;
    const startY = row * CHUNK_TILES;
    const cellsWide = Math.min(CHUNK_TILES, this.city.width - startX);
    const worldCellY = startY + localRow;
    const y = localRow * tileSize;
    for (let cellX = 0; cellX < cellsWide; cellX++) {
      const worldCellX = startX + cellX;
      if (this.city.kindAtCell(worldCellX, worldCellY) !== 'building') {
        continue;
      }
      if (isRoof) {
        this.paintBuildingRoof(surface, cellX * tileSize, y, worldCellX, worldCellY, tileSize);
      } else {
        const palette = buildingPaletteFor(worldCellX, worldCellY);
        surface.DrawRect(cellX * tileSize, y, tileSize + 1, tileSize + 1, palette.dark);
      }
    }
  }

  /** Rooftop paint in half-resolution layer coordinates. */
  private paintBuildingRoof(surface: ChunkSurface, x: number, y: number, cellX: number, cellY: number, size: number): void {
    const palette = buildingPaletteFor(cellX, cellY);
    const roofFrame = CITY_ROOF_FIRST_FRAME + Math.abs(Math.floor(cellX / 4) * 5 + Math.floor(cellY / 4) * 3) % CITY_ROOF_FRAME_COUNT;
    const roofRegion = this.cityTileRegions[roofFrame];
    if (!roofRegion || !surface.DrawScaledObject(x, y, size / ART_FRAME_SIZE, size / ART_FRAME_SIZE, roofRegion)) {
      surface.DrawRect(x, y, size + 1, size + 1, palette.base);
    }
    // Sun from the north-west: light the exposed top/left edges, shade the
    // south/east edges that meet the street.
    if (this.city.kindAtCell(cellX, cellY - 1) !== 'building') {
      surface.DrawRect(x, y, size, 2, palette.light);
    }
    if (this.city.kindAtCell(cellX - 1, cellY) !== 'building') {
      surface.DrawRect(x, y, 2, size, palette.light);
    }
    if (this.city.kindAtCell(cellX, cellY + 1) !== 'building') {
      surface.DrawRect(x, y + size - 3, size, 3, palette.dark);
    }
    if (this.city.kindAtCell(cellX + 1, cellY) !== 'building') {
      surface.DrawRect(x + size - 3, y, 3, size, palette.dark);
    }
    // Rooftop clutter (AC units, vents, skylights) via the seeded-LCG idiom.
    let seed = cellX * 2654435 + cellY * 40503;
    for (let i = 0; i < 2; i++) {
      seed = lcg(seed);
      if (seed % 3 === 0) {
        const unitX = x + 4 + (seed % 18);
        seed = lcg(seed);
        const unitY = y + 4 + (seed % 18);
        seed = lcg(seed);
        const unitSize = 4 + (seed % 5);
        surface.DrawRect(unitX, unitY, unitSize, unitSize, palette.dark);
        surface.DrawRect(unitX + 1, unitY + 1, Math.max(1, unitSize - 2), Math.max(1, unitSize - 2), palette.roofDetail);
      }
    }
  }

  dispose(): void {
    this.wallSurfaces.length = 0;
    this.roofSurfaces.length = 0;
    this.wallRegions.length = 0;
    this.roofRegions.length = 0;
    this.cityTileRegions.length = 0;
    this.cityTileBitmapCache.dispose();
  }

  private ensureCityTileRegions(): boolean {
    if (this.cityTileRegionsReady) {
      return true;
    }
    const atlas = this.cityTileBitmapCache.getOrCreate(this.cityTileUri);
    if (!atlas || atlas.GetWidth() < ART_FRAME_SIZE * 11 || atlas.GetHeight() < ART_FRAME_SIZE) {
      return false;
    }
    for (let i = 0; i < 11; i++) {
      this.cityTileRegions.push(createChunkRegion(atlas, i * ART_FRAME_SIZE, 0, ART_FRAME_SIZE, ART_FRAME_SIZE));
    }
    this.cityTileRegionsReady = true;
    return true;
  }
}

class PoliceChaseHudRenderer {
  // Dynamic HUD lines: last-seen inputs plus the cached string per line, so the
  // string only rebuilds when a value actually changes (not every frame).
  private lastObjectiveLabel = '';
  private lastObjectiveMeters = -1;
  private objectiveText = '';
  private lastWeaponLabel = '';
  private lastWeaponAmmo = -1;
  private weaponText = '';
  private lastGear = -999;
  private lastScore = -1;
  private gearScoreText = '';

  draw(screen: GameScreen, draw: GameDrawHelpers, snapshot: PoliceChaseSnapshot, screenWidth: number, screenHeight: number): void {
    draw.rect(screen, 0, 0, screenWidth, 112, 0x11182799);
    draw.cachedText(screen, 'pc-title', 'GETAWAY CITY', 32, 34, 0xffffffff, draw.titleFont);
    const objectiveDx = snapshot.objective.x - (snapshot.player.x + snapshot.player.width / 2);
    const objectiveDy = snapshot.objective.y - (snapshot.player.y + snapshot.player.height / 2);
    const objectiveMeters = Math.round(Math.sqrt(objectiveDx * objectiveDx + objectiveDy * objectiveDy) / 100) * 10;
    if (objectiveMeters !== this.lastObjectiveMeters || snapshot.objective.label !== this.lastObjectiveLabel) {
      this.lastObjectiveMeters = objectiveMeters;
      this.lastObjectiveLabel = snapshot.objective.label;
      this.objectiveText = snapshot.objective.label + ' ' + objectiveMeters + 'm';
    }
    draw.cachedText(screen, 'pc-objective', this.objectiveText, 32, 76, 0xfacc15ff, draw.smallFont);

    // Heat stars.
    draw.cachedText(screen, 'pc-heat', 'HEAT', 380, 28, 0x9ca3afff, draw.smallFont);
    for (let i = 0; i < 5; i++) {
      const lit = i < snapshot.heatStars;
      draw.rect(screen, 380 + i * 26, 38, 18, 18, lit ? 0xef4444ff : 0x374151ff);
      if (lit) {
        draw.rect(screen, 384 + i * 26, 42, 10, 10, 0xfca5a5ff);
      }
    }
    if (snapshot.isPursued) {
      draw.cachedText(screen, 'pc-pursued', 'PURSUIT', 380, 84, 0xf87171ff, draw.smallFont);
    } else if (snapshot.heatStars === 0) {
      draw.cachedText(screen, 'pc-cold', 'COLD', 380, 84, 0x4ade80ff, draw.smallFont);
    } else {
      draw.cachedText(screen, 'pc-cool', 'LAYING LOW', 380, 84, 0x4ade80ff, draw.smallFont);
    }

    // Weapon + ammo.
    const weapon = snapshot.weapons[snapshot.weaponIndex];
    if (weapon.label !== this.lastWeaponLabel || weapon.ammo !== this.lastWeaponAmmo) {
      this.lastWeaponLabel = weapon.label;
      this.lastWeaponAmmo = weapon.ammo;
      this.weaponText = '< ' + weapon.label + ' x' + weapon.ammo + ' >';
    }
    draw.cachedText(screen, 'pc-weapon', this.weaponText, 560, 44, 0xfde68aff);
    draw.cachedText(screen, 'pc-weapon-hint', 'FF/RW SWITCH - OK FIRE', 560, 84, 0x9ca3afff, draw.smallFont);

    // Damage bar.
    draw.cachedText(screen, 'pc-damage', 'DAMAGE', 880, 28, 0x9ca3afff, draw.smallFont);
    draw.rect(screen, 880, 38, 184, 16, 0x374151ff);
    const damageRatio = Math.min(1, snapshot.player.damage / 100);
    draw.rect(screen, 880, 38, 184 * damageRatio, 16, damageRatio > 0.7 ? 0xef4444ff : 0xf59e0bff);
    if (snapshot.player.speedLevel !== this.lastGear || snapshot.score !== this.lastScore) {
      this.lastGear = snapshot.player.speedLevel;
      this.lastScore = snapshot.score;
      this.gearScoreText = 'GEAR ' + gearLabel(snapshot.player.speedLevel) + '  SCORE ' + snapshot.score;
    }
    draw.cachedText(screen, 'pc-gear-score', this.gearScoreText, 880, 84, 0xdbeafeff);

    // Bottom message / game-over overlay.
    if (snapshot.phase !== 'driving') {
      draw.rect(screen, 0, 0, screenWidth, screenHeight, 0x0f172aa8);
      const label = snapshot.phase === 'busted' ? 'BUSTED' : 'WRECKED';
      draw.text(screen, label, screenWidth / 2 - 84, screenHeight / 2 - 30, 0xef4444ff, draw.titleFont);
      draw.text(screen, `SCORE ${snapshot.score}`, screenWidth / 2 - 84, screenHeight / 2 + 16, 0xffffffff);
      draw.cachedText(screen, 'pc-restart', 'PRESS OK TO RESTART', screenWidth / 2 - 84, screenHeight / 2 + 56, 0x9ca3afff, draw.smallFont);
      return;
    }
    const message = snapshot.message || 'UP GEARS - HOLD DOWN TO REVERSE - FF/RW WEAPON - OK FIRE';
    draw.text(screen, message, 32, screenHeight - 34, 0xffffffff, draw.smallFont);
  }
}

interface BuildingPalette {
  base: number;
  light: number;
  dark: number;
  roofDetail: number;
}

const BUILDING_PALETTES: BuildingPalette[] = [
  { base: 0x8a4a36ff, light: 0xa8604aff, dark: 0x64352aff, roofDetail: 0x9c5540ff },
  { base: 0x5b6779ff, light: 0x74839aff, dark: 0x424c5cff, roofDetail: 0x67748aff },
  { base: 0x9c7a4dff, light: 0xb89262ff, dark: 0x715a3aff, roofDetail: 0xab8858ff },
  { base: 0x4b5563ff, light: 0x64708aff, dark: 0x374151ff, roofDetail: 0x556075ff },
  { base: 0x746152ff, light: 0x8d7767ff, dark: 0x574a40ff, roofDetail: 0x806b5bff },
];

/** Reverse and neutral read as letters; forward gears as their number. */
function gearLabel(gear: number): string {
  if (gear < 0) return 'R';
  if (gear === 0) return 'N';
  return `${gear}`;
}

function pickupColor(kind: string): number {
  if (kind === 'cash') return 0x4ade80ff;
  if (kind === 'loot') return 0x16a34aff;
  if (kind === 'gun') return 0xfde68aff;
  if (kind === 'missile') return 0xfca5a5ff;
  if (kind === 'oil') return 0x94a3b8ff;
  if (kind === 'smoke') return 0xe5e7ebff;
  return 0x93c5fdff;
}

function pickupGlyph(kind: string): string {
  if (kind === 'cash') return '$';
  if (kind === 'loot') return '$$';
  if (kind === 'gun') return 'G';
  if (kind === 'missile') return 'M';
  if (kind === 'oil') return 'O';
  if (kind === 'smoke') return 'S';
  return 'W';
}

function lcg(seed: number): number {
  return (Math.abs(seed) * 16807 + 12345) % 2147483647;
}

type ChunkSurface = GameBitmapSource & {
  Clear(color?: number): void;
  DrawObject(x: number, y: number, source: unknown): boolean;
  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean;
  DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: unknown): boolean;
};

type SplitScreenSurface = GameBitmapSource & GameScreen & {
  GetWidth(): number;
  GetHeight(): number;
};

function createSplitScreenSurface(width: number, height: number): SplitScreenSurface {
  return CreateObject<SplitScreenSurface>('roBitmap', { width, height, AlphaEnable: false } as unknown as string);
}

function findRolePlayerIndex(
  assignments: Array<{ playerIndex: number; characterId: string }>,
  role: string,
  fallback: number,
): number {
  for (let i = 0; i < assignments.length; i++) {
    if (assignments[i].characterId === role) return assignments[i].playerIndex;
  }
  return fallback;
}

function findRemotePlayerIndex(assignments: Array<{ playerIndex: number; controller: { kind: string } }>): number {
  for (let i = 0; i < assignments.length; i++) {
    if (assignments[i].controller.kind === 'remote') return assignments[i].playerIndex;
  }
  return 0;
}

/** roTimespan surface used for the per-frame bake budget clock. */
type BakeTimer = {
  Mark(): void;
  TotalMilliseconds(): number;
};

function createChunkSurface(width: number, height: number, alphaEnabled: boolean): ChunkSurface | undefined {
  return CreateObject<ChunkSurface>('roBitmap', { width, height, AlphaEnable: alphaEnabled } as unknown as string);
}

/** A reused roRegion plus its current (x,y) offset. roRegion.Offset is relative,
 * so we track absolute source position to apply the per-frame delta. */
interface RegionEntry {
  region: GameRegionSource & { Offset(x: number, y: number, w: number, h: number): void };
  x: number;
  y: number;
}

function createChunkRegion(source: GameBitmapSource, x: number, y: number, width: number, height: number): RegionEntry['region'] {
  // @ts-expect-error - Roku accepts roRegion bitmap region args, but the shared global overload is narrower.
  return CreateObject<RegionEntry['region']>('roRegion', source, x, y, width, height);
}

function buildingPaletteFor(cellX: number, cellY: number): BuildingPalette {
  // District colour by block so whole buildings read as one structure.
  return BUILDING_PALETTES[(Math.floor(cellX / 12) * 5 + Math.floor(cellY / 10) * 3) % BUILDING_PALETTES.length];
}

function popupColor(kind: PoliceChasePopupKind): number {
  if (kind === 'score') return 0x4ade80ff;
  if (kind === 'ammo') return 0xfde68aff;
  if (kind === 'repair') return 0x93c5fdff;
  return 0xf87171ff;
}

/** Tap = one step; keep holding and it steps again on a repeat cadence. */
class GearHoldRepeater {
  private isHeld = false;
  private heldMs = 0;
  private nextRepeatMs = 0;

  noteButton(pressed: boolean): void {
    if (pressed === this.isHeld) {
      return;
    }
    this.isHeld = pressed;
    this.heldMs = 0;
    this.nextRepeatMs = GEAR_REPEAT_INITIAL_MS;
  }

  /** @hotPath — called once per frame; must not allocate. */
  tick(deltaMs: number): boolean {
    if (!this.isHeld) {
      return false;
    }
    this.heldMs += deltaMs;
    if (this.heldMs >= this.nextRepeatMs) {
      this.nextRepeatMs += GEAR_REPEAT_INTERVAL_MS;
      return true;
    }
    return false;
  }
}

/** Police choppers fly above roof parallax with an interned 15-degree sheet. */
class HelicopterLayerRenderer {
  private readonly frames: SpriteFrame[] = [];

  constructor(
    private readonly sprites: SpriteSheetDrawHelper,
    private readonly drawHelpers: GameDrawHelpers,
    private readonly uri: string,
  ) {
  }

  draw(
    screen: GameScreen,
    snapshot: PoliceChaseSnapshot,
    cameraX: number,
    cameraY: number,
    scale: number,
    screenWidth: number,
    screenHeight: number,
  ): void {
    for (let i = 0; i < snapshot.helicopters.length; i++) {
      const heli = snapshot.helicopters[i];
      if (!heli.isActive) {
        continue;
      }
      const centerX = (heli.x + heli.width / 2 - cameraX) * scale;
      const centerY = (heli.y + heli.height / 2 - cameraY) * scale;
      if (centerX < -120 || centerY < -120 || centerX > screenWidth + 120 || centerY > screenHeight + 120) {
        continue;
      }
      // Ground shadow sells the altitude.
      this.drawHelpers.rect(screen, centerX + 18 * scale, centerY + 24 * scale, 44 * scale, 18 * scale, 0x11111155);
      const artSize = Math.max(heli.width, heli.height) * 1.5 * scale;
      const frame = this.getFrame(heli.angleDeg);
      if (!this.sprites.drawFrame(
        screen,
        this.uri,
        frame,
        centerX - artSize / 2,
        centerY - artSize / 2,
        artSize,
        artSize,
      )) {
        this.drawHelpers.rect(screen, centerX - 13 * scale, centerY - 8 * scale, 26 * scale, 16 * scale, 0x1e293bff);
        this.drawHelpers.rect(screen, centerX - 27 * scale, centerY - 2 * scale, 54 * scale, 4 * scale, 0xcbd5e1bb);
      }
    }
  }

  private getFrame(angleDeg: number): SpriteFrame {
    const normalized = ((angleDeg % 360) + 360) % 360;
    const column = Math.round(normalized / 15) % CAR_FRAME_COUNT;
    let frame = this.frames[column];
    if (!frame) {
      frame = {
        x: column * ART_FRAME_SIZE,
        y: 0,
        width: ART_FRAME_SIZE,
        height: ART_FRAME_SIZE,
      };
      this.frames[column] = frame;
    }
    return frame;
  }
}

/** Half-alpha (0x..80) so the baked minimap surface renders at ~0.5 opacity. */
function minimapTileColor(kind: PoliceChaseTile): number {
  if (kind === 'water') return 0x1d4ed880;
  if (kind === 'grass') return 0x14532d80;
  if (kind === 'sidewalk') return 0x47556980;
  if (kind === 'ramp') return 0xb4530980;
  if (kind === 'garage') return 0x14b8a680;
  return 0x33415580;
}
