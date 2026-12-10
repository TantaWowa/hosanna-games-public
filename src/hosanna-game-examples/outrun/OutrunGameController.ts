/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import { createGameFont } from '@hs-src/hosanna-game/core/GameFont';
import {
  bindHs2dControllerPresentation,
  createHs2dRacingControllerPresentation,
  renderHs2dRacingControllerHtml,
  type Hs2dControllerPresentation,
  type Hs2dControllerPresentationBinding,
  type Hs2dControllerStateResolver,
} from '@hs-src/hosanna-game/control';
import type { GameController, GameScreen } from '@hs-src/hosanna-game/core/types';
import { HILL_CREST, HILL_DOWNHILL, HILL_UPHILL, OutrunGame, OutrunInputState, OutrunSnapshot, OutrunSound, OUTRUN_WORLD_HEIGHT, OUTRUN_WORLD_WIDTH } from './OutrunGame';
import type { SpriteFrame } from '@hs-src/hosanna-game/sprite/Sprite';
import { resolveGameAssetBundleUri } from '../assetBundles';
import { GameDrawHelpers, wasPressed } from '../GameDrawHelpers';
import { SpriteSheetDrawHelper } from '../SpriteSheetDrawHelper';
import { DashboardHud } from './hud';
import type { GameExampleContext } from '../types';

const OUTRUN_HORIZON = 'pkg:/asset-bundles/outrun/images/outrun-horizon.png';
const OUTRUN_SCENERY = 'pkg:/asset-bundles/outrun/images/scenery-sprites.png';
const OUTRUN_COCKPIT_INTERIOR = 'pkg:/asset-bundles/outrun/images/outrun-cockpit-interior.png';
const OUTRUN_STEERING_WHEEL = 'pkg:/asset-bundles/outrun/images/outrun-steering-wheel.png';
const OUTRUN_TRAFFIC_REAR = 'pkg:/asset-bundles/outrun/images/outrun-traffic-rear.png';
const OUTRUN_CRACK_KEYS: Array<[string, string]> = [
  ['crack.1', 'pkg:/asset-bundles/outrun/images/outrun-crack-1.png'],
  ['crack.2', 'pkg:/asset-bundles/outrun/images/outrun-crack-2.png'],
  ['crack.3', 'pkg:/asset-bundles/outrun/images/outrun-crack-3.png'],
];
// Parallax backdrop (CC0 "Parallax Background Forest Pixel Art", opengameart.org).
const OUTRUN_PARALLAX_LAYER_KEYS: Array<[string, string]> = [
  ['parallax.sun', 'pkg:/asset-bundles/outrun/images/outrun-parallax-sun.png'],
  ['parallax.clouds', 'pkg:/asset-bundles/outrun/images/outrun-parallax-clouds.png'],
  ['parallax.mountains1', 'pkg:/asset-bundles/outrun/images/outrun-parallax-mountains-1.png'],
  ['parallax.mountains2', 'pkg:/asset-bundles/outrun/images/outrun-parallax-mountains-2.png'],
  ['parallax.mountains3', 'pkg:/asset-bundles/outrun/images/outrun-parallax-mountains-3.png'],
  ['parallax.trees', 'pkg:/asset-bundles/outrun/images/outrun-parallax-trees.png'],
];
// Horizontal scroll factor per layer above (sun is static, trees are nearest).
// Widened depth spread: the near tree line now sweeps ~2.4x per curve while the
// far cloud/mountain bands barely drift, so the layers clearly separate in depth
// as the road bends. Only the horizontal scroll multipliers change here — the
// per-layer vertical content bands (OUTRUN_PARALLAX_CONTENT_FRAMES) and their Y
// anchors are untouched, so the measured opaque crop bands stay pixel-valid.
const OUTRUN_PARALLAX_FACTORS = [0, 0.06, 0.22, 0.55, 1.1, 2.4];
// Layers are 1920x540 world units; anchored so tree line overlaps the horizon.
const PARALLAX_LAYER_Y = 171;
const PARALLAX_LAYER_WIDTH = 1920;
const PARALLAX_LAYER_HEIGHT = 540;
const PARALLAX_SKY_HEIGHT = 711;
// Content-tight source bands per parallax layer (opaque-pixel bounds measured
// from the PNGs, padded 2px where not at the image edge). Every layer is
// mostly transparent, but a full-layer draw still rasterizes all 1920x540
// alpha pixels — at this device's alpha fill rate the six full layers cost
// ~17ms/frame of GPU time inside Present(), which is what locked the game at
// 30fps. Drawing only the content bands is pixel-identical and cuts that
// fill by ~60%. The sun (index 0, scroll factor 0) is static and tiny, so it
// gets a tight two-axis crop and no wrap draws.
const OUTRUN_PARALLAX_CONTENT_FRAMES: SpriteFrame[] = [
  { x: 1449, y: 48, width: 103, height: 101 }, // sun
  { x: 0, y: 19, width: 1920, height: 199 },   // clouds (rows 21-215)
  { x: 0, y: 297, width: 1920, height: 243 },  // mountains-1 (rows 299-539)
  { x: 0, y: 225, width: 1920, height: 315 },  // mountains-2 (rows 227-539)
  { x: 0, y: 168, width: 1920, height: 372 },  // mountains-3 (rows 170-539)
  { x: 0, y: 318, width: 1920, height: 222 },  // trees (rows 320-539)
];
// The cockpit interior is a 1920x1080 frame whose windshield center
// (rows 184-853, cols 112-1807) is fully transparent — drawing the whole
// overlay burned ~2MP of alpha fill per frame for ~0.94MP of content. These
// four bands tile the opaque frame exactly (top band incl. mirror, dashboard
// band, left/right pillars).
const OUTRUN_COCKPIT_FRAMES: SpriteFrame[] = [
  { x: 0, y: 0, width: 1920, height: 184 },
  { x: 0, y: 854, width: 1920, height: 226 },
  { x: 0, y: 184, width: 112, height: 670 },
  { x: 1808, y: 184, width: 112, height: 670 },
];
const COCKPIT_SOURCE_WIDTH = 1920;
const COCKPIT_SOURCE_HEIGHT = 1080;
const PARALLAX_CURVE_SCROLL = 5.4;
const PARALLAX_CLOUD_DRIFT = 6;
// Tight content rects in outrun-traffic-rear.png. Row 0 (0-3) rear-view cars
// (same-direction), row 1 (4-7) front-view cars (oncoming), row 2 (8-11)
// lorry rear/front then motorbike rear/front.
const TRAFFIC_REAR_FRAMES: SpriteFrame[] = [
  { x: 12, y: 24, width: 104, height: 86 },
  { x: 140, y: 24, width: 104, height: 86 },
  { x: 268, y: 24, width: 104, height: 86 },
  { x: 396, y: 24, width: 104, height: 86 },
  { x: 12, y: 152, width: 104, height: 86 },
  { x: 140, y: 152, width: 104, height: 86 },
  { x: 268, y: 152, width: 104, height: 86 },
  { x: 396, y: 152, width: 104, height: 86 },
  { x: 8, y: 268, width: 112, height: 104 },
  { x: 136, y: 268, width: 112, height: 104 },
  { x: 300, y: 276, width: 56, height: 92 },
  { x: 428, y: 276, width: 56, height: 92 },
];
// One-shot sfx volumes (0..1), keyed by the sim's sound events.
const SOUND_VOLUME: Record<OutrunSound, number> = {
  bump: 0.42,
  skid: 0.3,
  crash: 0.52,
  turbo: 0.4,
  checkpoint: 0.46,
  gameover: 0.5,
};
// Engine noise: a 480ms synth loop per RPM band, retriggered continuously on
// its own stream; the band and volume track the displayed speed each cycle.
const ENGINE_LOOP_MS = 480;
const ENGINE_STREAM_INDEX = 2;
const ENGINE_IDLE_VOLUME = 0.14;
const ENGINE_VOLUME_SPAN = 0.2;
// Tunnel arches: an upside-down-U stone portal straddles the road every
// ARCH_SEGMENT_SPACING world-segments, anchored to slice.segmentIndex so
// arches grow smoothly toward the camera instead of sliding or flickering.
const ARCH_SEGMENT_SPACING = 6;
// Stage-complete fireworks: fixed burst centers (fractions of the view) and
// a spark palette. Bursts are staggered in TIME rather than randomly placed,
// which keeps the render loop deterministic and allocation-free.
const FIREWORK_X = [0.26, 0.68, 0.45, 0.78, 0.18];
const FIREWORK_Y = [0.3, 0.22, 0.14, 0.38, 0.42];
const FIREWORK_BURSTS = 5;
const FIREWORK_SPARKS = 12;
const FIREWORK_COLORS = [0xffd75eff, 0x63e2ffff, 0xff6a5eff, 0xf4f4f4ff];
// ~45%-alpha variants for the burn-out tail, precomputed so the spark loop
// never runs alpha() bitwise math (HS-1126 polyfill cost on Roku).
const FIREWORK_COLORS_DIM = [0xffd75e73, 0x63e2ff73, 0xff6a5e73, 0xf4f4f473];
// OUTRUN-4: numeric RGBA for the roadside curve chevrons so the per-slice
// render path never runs draw.color()'s string parse/cache lookup.
const CURVE_CHEVRON_HARD_COLOR = 0xff2f3dff;
const CURVE_CHEVRON_SOFT_COLOR = 0xfff2c7ff;
// STAGE COMPLETE banner: world-unit font size, and the bold font's rough
// per-glyph advance (em fraction) used to center the text without measuring.
const BANNER_FONT_WORLD_SIZE = 132;
const BANNER_TEXT = 'STAGE COMPLETE';
const BANNER_GLYPH_ADVANCE = 0.52;
// First-person cockpit layout, in world (1920x1080) units.
const WHEEL_WORLD_SIZE = 620;
const WHEEL_CENTER_X = 960;
const WHEEL_CENTER_Y = 1070;
const WHEEL_MAX_ANGLE_DEG = 96;
const SCENERY_FRAMES: Record<string, SpriteFrame> = {
  tree: { x: 0, y: 0, width: 96, height: 64 },
  sign: { x: 96, y: 0, width: 96, height: 64 },
  traffic0: { x: 0, y: 64, width: 96, height: 64 },
  traffic1: { x: 96, y: 64, width: 96, height: 64 },
};

export function createOutrunControllerPresentation(
  getState?: Hs2dControllerStateResolver
): Hs2dControllerPresentation {
  return createHs2dRacingControllerPresentation(getState);
}

export function renderOutrunControllerHtml(playerIndex: number): string {
  return renderHs2dRacingControllerHtml(playerIndex);
}

export class OutrunGameController implements GameController {
  private readonly controllerPresentation: Hs2dControllerPresentationBinding;
  private readonly game = new OutrunGame();
  private readonly draw = new GameDrawHelpers();
  private readonly sprites = new SpriteSheetDrawHelper();
  private readonly horizonUri: string;
  private readonly sceneryUri: string;
  private readonly cockpitUri: string;
  private readonly wheelUri: string;
  private readonly trafficRearUri: string;
  private readonly crackUris: string[] = [];
  private readonly parallaxSkyUri: string;
  private readonly parallaxLayerUris: string[] = [];
  private parallaxScroll = 0;
  private cloudScroll = 0;
  /** True once the parallax sky has drawn — from then on every pixel is
   * repainted each frame (sky + edge-to-edge road band), so render() can skip
   * the ~2MP full-screen Clear. */
  private backdropCoversScreen = false;
  private readonly input: OutrunInputState = {
    left: false,
    right: false,
    accelerate: false,
    brake: false,
    restart: false,
  };
  private latestSnapshot = this.game.getSnapshot();
  /** Cockpit instrument cluster (speed / turbo / stage), built from the view
   * scale so its plates land on the painted dashboard slots. */
  private readonly dashboard: DashboardHud;
  private readonly bannerFont;
  private readonly bannerFontPx: number;
  // Arch stone palette quantized to 4 depth bands (0 = nearest), precomputed
  // at construction so the render loop never runs mixRgba's bitwise math
  // (bitwise lowers to Hosanna polyfill calls on Roku — HS-1126).
  private readonly archStone: number[] = [];
  private readonly archStoneDark: number[] = [];
  private readonly archStoneLight: number[] = [];
  private readonly archSoffit: number[] = [];
  private fpsElapsedMs = 0;
  private frameCount = 0;
  private lastDrawCount = 0;
  // Start past the loop length so the first update() fires the engine at once.
  private engineElapsedMs = ENGINE_LOOP_MS;

  constructor(private readonly context: GameExampleContext) {
    const viewScale = Math.min(context.screenWidth / OUTRUN_WORLD_WIDTH, context.screenHeight / OUTRUN_WORLD_HEIGHT);
    this.dashboard = new DashboardHud(this.draw, viewScale);
    this.bannerFontPx = Math.max(40, Math.round(BANNER_FONT_WORLD_SIZE * viewScale));
    this.bannerFont = createGameFont(this.bannerFontPx, true);
    // Band centers at depth 0.875 / 0.625 / 0.375 / 0.125 → t = 0.075 + 0.15b.
    for (let band = 0; band < 4; band++) {
      const t = 0.075 + band * 0.15;
      this.archStone.push(this.mixRgba(0x9c9a86ff, 0x76808cff, t));
      this.archStoneDark.push(this.mixRgba(0x6d6a58ff, 0x5b6470ff, t));
      this.archStoneLight.push(this.mixRgba(0xc2c0a8ff, 0x929aa4ff, t));
      this.archSoffit.push(this.mixRgba(0x494233ff, 0x444d59ff, t));
    }
    this.horizonUri = resolveGameAssetBundleUri(context, 'outrun', 'background.horizon', OUTRUN_HORIZON);
    this.sceneryUri = resolveGameAssetBundleUri(context, 'outrun', 'sprites.scenery', OUTRUN_SCENERY);
    this.cockpitUri = resolveGameAssetBundleUri(context, 'outrun', 'cockpit.interior', OUTRUN_COCKPIT_INTERIOR);
    this.wheelUri = resolveGameAssetBundleUri(context, 'outrun', 'cockpit.wheel', OUTRUN_STEERING_WHEEL);
    this.trafficRearUri = resolveGameAssetBundleUri(context, 'outrun', 'traffic.rear', OUTRUN_TRAFFIC_REAR);
    for (const crack of OUTRUN_CRACK_KEYS) {
      this.crackUris.push(resolveGameAssetBundleUri(context, 'outrun', crack[0], crack[1]));
    }
    this.parallaxSkyUri = resolveGameAssetBundleUri(context, 'outrun', 'parallax.sky', 'pkg:/asset-bundles/outrun/images/outrun-parallax-sky.png');
    for (const layer of OUTRUN_PARALLAX_LAYER_KEYS) {
      this.parallaxLayerUris.push(resolveGameAssetBundleUri(context, 'outrun', layer[0], layer[1]));
    }
    this.controllerPresentation = bindHs2dControllerPresentation(
      this.context.controlManager,
      createOutrunControllerPresentation(() => this.getControllerState()),
      __WEB__
    );
  }

  update(deltaMs: number, inputs: GameInput[]): void {
    for (const input of inputs) {
      if (input.isButton('back') && !input.release) {
        this.context.navigateToMenu();
        return;
      }
      if ((input.control === 'steering' || input.isButton('leftStick')) && input.axis) {
        const steering = input.release ? 0 : input.axis.x ?? input.x;
        this.input.left = steering < -0.08;
        this.input.right = steering > 0.08;
        if (input.isButton('leftStick')) {
          this.input.accelerate = !input.release && (input.axis.y ?? input.y) < -0.25;
          this.input.brake = !input.release && (input.axis.y ?? input.y) > 0.25;
        }
        continue;
      }
      if (input.control === 'a') this.input.accelerate = !input.release;
      else if (input.control === 'b') this.input.brake = !input.release;
      else if (input.isButton('left')) this.input.left = !input.release;
      else if (input.isButton('right')) this.input.right = !input.release;
      else if (input.isButton('up')) this.input.accelerate = !input.release;
      else if (input.isButton('down')) this.input.brake = !input.release;
    }
    // Evaluate both presses into locals first so no function call sits inside
    // the short-circuit assignment (HS-1037); wasPressed is pure, so this is
    // behaviourally identical.
    const okPressed = wasPressed(inputs, 'ok');
    const playPressed = wasPressed(inputs, 'play');
    this.input.restart = okPressed || playPressed;
    this.latestSnapshot = this.game.tick(deltaMs, this.input);
    this.input.restart = false;
    this.playSoundEvents(this.latestSnapshot);
    this.updateEngine(deltaMs);
    this.updateParallax(deltaMs);
    this.updateStats(deltaMs);
    this.controllerPresentation.publish();
  }

  dispose(): void {
    this.controllerPresentation.dispose();
  }

  private getControllerState(): Record<string, string | number | boolean> {
    return {
      speed: Math.round(this.latestSnapshot.speed),
      score: this.latestSnapshot.score,
      stage: String(this.latestSnapshot.level) + '/5',
      turbo: this.latestSnapshot.turboLevel > 0 ? 'N2O ×' + String(this.latestSnapshot.turboLevel) : 'N2O READY',
    };
  }

  private playSoundEvents(snapshot: OutrunSnapshot): void {
    for (let i = 0; i < snapshot.soundEventCount; i++) {
      const event = snapshot.soundEvents[i];
      this.context.audioManager.playSfx(`outrun.${event}`, SOUND_VOLUME[event], i % 2);
    }
  }

  /** Continuous engine rumble: retriggers the RPM band's loop each cycle,
   * louder and higher-pitched with speed, whinier under turbo. Silent once
   * the run ends so the game-over sting stands alone. */
  private updateEngine(deltaMs: number): void {
    const snapshot = this.latestSnapshot;
    if (snapshot.isGameOver) {
      this.engineElapsedMs = ENGINE_LOOP_MS;
      return;
    }
    this.engineElapsedMs += deltaMs;
    if (this.engineElapsedMs < ENGINE_LOOP_MS) {
      return;
    }
    this.engineElapsedMs = 0;
    const mph = snapshot.speed;
    const key = snapshot.isTurbo
      ? 'outrun.engine-turbo'
      : mph < 50 ? 'outrun.engine-low' : mph < 95 ? 'outrun.engine-mid' : 'outrun.engine-high';
    const volume = ENGINE_IDLE_VOLUME + (mph / 130) * ENGINE_VOLUME_SPAN;
    this.context.audioManager.playSfx(key, volume, ENGINE_STREAM_INDEX);
  }

  render(screen: GameScreen): void {
    const scale = Math.min(this.context.screenWidth / OUTRUN_WORLD_WIDTH, this.context.screenHeight / OUTRUN_WORLD_HEIGHT);
    const snapshot = this.latestSnapshot;
    let drawCount = 0;
    // Full-screen Clear costs ~2MP of fill per frame, but once the parallax
    // sky bitmap is cached the frame is fully repainted every time: the sky
    // covers rows 0..711 and the road band (grass strips + road, ROAD_BOTTOM_Y
    // 1088 > 1080) covers rows 671+ edge to edge. Clear is only needed while
    // the sky asset hasn't drawn yet (fallback backdrop doesn't cover the top).
    // The color matches the parallax sky art's top band so pre-load overdraw
    // is seamless.
    if (!this.backdropCoversScreen) {
      screen.Clear(0x495588ff);
    }
    drawCount += this.drawBackdrop(screen, scale);
    drawCount += this.drawRoadSlices(screen, snapshot.road, scale);
    for (const prop of snapshot.props) {
      if (prop.kind === 'column') {
        this.drawColumn(screen, prop.x * scale, prop.y * scale, prop.width * scale, prop.height * scale, prop.color, prop.accentColor);
      } else {
        const frame = prop.depth > 0.72 && prop.side > 0 ? SCENERY_FRAMES.sign : SCENERY_FRAMES.tree;
        if (!this.sprites.drawFrame(screen, this.sceneryUri, frame, prop.x * scale, prop.y * scale, prop.width * scale, prop.height * scale)) {
          this.draw.rect(screen, prop.x * scale, prop.y * scale, prop.width * scale, prop.height * scale, prop.color);
          this.draw.rect(screen, (prop.x + prop.width * 0.35) * scale, (prop.y + prop.height * 0.48) * scale, prop.width * 0.3 * scale, prop.height * 0.52 * scale, prop.accentColor);
        }
      }
      drawCount++;
    }
    if (snapshot.checkpointGate.visible) {
      this.drawCheckpointGate(screen, snapshot.checkpointGate, scale);
      drawCount++;
    }
    for (const pickup of snapshot.pickups) {
      this.drawTurboPickup(screen, pickup.x * scale, pickup.y * scale, pickup.width * scale, pickup.height * scale, snapshot.elapsedMs);
      drawCount++;
    }
    for (const car of snapshot.traffic) {
      this.draw.rect(screen, (car.x - car.width * 0.03) * scale, (car.y + car.height * 0.82) * scale, car.width * 1.06 * scale, Math.max(3, car.height * 0.16 * scale), 0x11111166);
      const frame = TRAFFIC_REAR_FRAMES[car.variant % TRAFFIC_REAR_FRAMES.length];
      if (!this.sprites.drawFrame(screen, this.trafficRearUri, frame, car.x * scale, car.y * scale, car.width * scale, car.height * scale)) {
        this.draw.rect(screen, car.x * scale, car.y * scale, car.width * scale, car.height * scale, car.color);
        this.draw.rect(screen, (car.x + car.width * 0.18) * scale, (car.y + car.height * 0.18) * scale, car.width * 0.64 * scale, car.height * 0.25 * scale, 0xd7f3ffff);
      }
      drawCount++;
    }
    // Aqueduct tunnel: stone arches straddling the road, visible from far
    // ahead and enclosing the view as the car passes under them.
    drawCount += this.drawTunnelArches(screen, scale, snapshot);
    // Stage-complete celebration: fireworks + banner in the sky, drawn under
    // the cockpit so they read as outside the windshield.
    if (snapshot.stageCelebration > 0) {
      drawCount += this.drawStageCelebration(screen, scale, snapshot.stageCelebration, snapshot.elapsedMs);
    }
    // Head-on crash: windshield fracture overlay, drawn under the cockpit so
    // the A-pillars occlude its edges. Fades as crashEffect decays.
    if (snapshot.crashEffect > 0) {
      const crackIdx = snapshot.crashEffect > 0.66 ? 0 : snapshot.crashEffect > 0.33 ? 1 : 2;
      this.sprites.drawBitmapCached(screen, this.crackUris[crackIdx], 0, 0, this.context.screenWidth, this.context.screenHeight);
      drawCount++;
    }
    // First-person cockpit: static interior overlay (transparent windshield
    // cut-through) with the steering wheel rotated by the smoothed wheel
    // angle from the sim. Crash invulnerability flashes the windshield edge.
    const player = snapshot.player;
    // The cockpit's windshield center is fully transparent; draw only the
    // four opaque bands (see OUTRUN_COCKPIT_FRAMES) instead of one full-screen
    // alpha bitmap — halves the overlay's GPU fill. Band edges are computed
    // from shared rounded boundaries so they tile exactly at any scale.
    const cockpitScaleX = this.context.screenWidth / COCKPIT_SOURCE_WIDTH;
    const cockpitScaleY = this.context.screenHeight / COCKPIT_SOURCE_HEIGHT;
    let cockpitDrawn = true;
    for (let i = 0; i < OUTRUN_COCKPIT_FRAMES.length; i++) {
      const band = OUTRUN_COCKPIT_FRAMES[i];
      const bx = Math.round(band.x * cockpitScaleX);
      const by = Math.round(band.y * cockpitScaleY);
      const bw = Math.round((band.x + band.width) * cockpitScaleX) - bx;
      const bh = Math.round((band.y + band.height) * cockpitScaleY) - by;
      if (!this.sprites.drawFrameCached(screen, this.cockpitUri, band, bx, by, bw, bh)) {
        cockpitDrawn = false;
        break;
      }
    }
    if (!cockpitDrawn) {
      this.draw.rect(screen, 0, this.context.screenHeight * 0.8, this.context.screenWidth, this.context.screenHeight * 0.2, 0x23262eff);
    }
    drawCount++;
    const wheelSize = WHEEL_WORLD_SIZE * scale;
    const wheelX = WHEEL_CENTER_X * scale - wheelSize / 2;
    const wheelY = WHEEL_CENTER_Y * scale - wheelSize / 2;
    const wheelAngle = player.wheelAngle * WHEEL_MAX_ANGLE_DEG;
    if (!this.sprites.drawBitmapRotatedCached(screen, this.wheelUri, wheelX, wheelY, wheelSize, wheelSize, wheelAngle)) {
      this.draw.rect(screen, wheelX, WHEEL_CENTER_Y * scale - 14 * scale, wheelSize, 28 * scale, 0x1a1c22ff);
      this.draw.rect(screen, WHEEL_CENTER_X * scale - 48 * scale, WHEEL_CENTER_Y * scale - 48 * scale, 96 * scale, 96 * scale, 0x181a20ff);
    }
    drawCount++;
    if (player.isInvulnerable && Math.floor(snapshot.elapsedMs / 90) % 2 === 0) {
      this.draw.rect(screen, 0, 0, this.context.screenWidth, 10 * scale, 0xe64b4bcc);
      drawCount++;
    }
    drawCount += this.drawHud(screen, scale, snapshot);
    this.lastDrawCount = drawCount;
  }

  /** Bright cyan "boost up-arrow" turbo pickup with a pulsing glow. */
  private drawTurboPickup(screen: GameScreen, x: number, y: number, w: number, h: number, elapsedMs: number): void {
    const pulse = Math.floor(elapsedMs / 120) % 2 === 0;
    this.draw.rect(screen, x - w * 0.18, y - h * 0.18, w * 1.36, h * 1.36, pulse ? 0x22d3ee66 : 0x22d3ee33);
    this.draw.rect(screen, x, y, w, h, 0x0e7f92ff);
    this.draw.rect(screen, x + w * 0.12, y + h * 0.12, w * 0.76, h * 0.76, 0x22d3eeff);
    // Up-chevron reads as "speed boost".
    this.draw.rect(screen, x + w * 0.28, y + h * 0.5, w * 0.2, h * 0.28, 0xffffffff);
    this.draw.rect(screen, x + w * 0.52, y + h * 0.5, w * 0.2, h * 0.28, 0xffffffff);
    this.draw.rect(screen, x + w * 0.4, y + h * 0.24, w * 0.2, h * 0.34, 0xffffffff);
  }

  private drawHud(screen: GameScreen, scale: number, snapshot: ReturnType<OutrunGame['getSnapshot']>): number {
    // Top bar: title + running score on the left. Speed, turbo, and stage now
    // live on the cockpit dashboard (see DashboardHud), so the top center is
    // clear and the title no longer has to duck under a progress bar.
    this.draw.text(screen, 'Hosanna Run', 34, 44, 0xffffffff, this.draw.titleFont);
    this.draw.text(screen, `Score ${snapshot.score}`, 34, 86, 0xffd75eff, this.draw.hudFont);

    // Speed / turbo / stage instrument cluster on the dashboard.
    const dashboardDraws = this.dashboard.render(screen, snapshot);

    // Checkpoint timer, top-right, flashing red when low.
    const seconds = Math.ceil(snapshot.timeRemainingMs / 1000);
    const low = seconds <= 10;
    const timeColor = low && Math.floor(snapshot.elapsedMs / 300) % 2 === 0 ? 0xf87171ff : 0xfff4b8ff;
    this.draw.text(screen, `TIME ${seconds}`, this.context.screenWidth - 200 * scale, 44, timeColor, this.draw.titleFont);

    this.draw.text(screen, snapshot.message || 'Left/Right steer. Up/Down set speed. Grab N2O for turbo.', 34, this.context.screenHeight - 34, 0xffffffff, this.draw.smallFont);
    return 1 + dashboardDraws;
  }

  private clamp01(value: number): number {
    return value < 0 ? 0 : value > 1 ? 1 : value;
  }

  /** Stage-complete celebration: a big STAGE COMPLETE banner over staggered
   * firework bursts. Every spark position is pure math over the celebration
   * phase and elapsed time — no particle state, no allocations, per the Roku
   * covenant. celebration runs 1→0 over the sim's celebration window. */
  private drawStageCelebration(screen: GameScreen, scale: number, celebration: number, elapsedMs: number): number {
    const phase = 1 - celebration;
    const cw = this.context.screenWidth;
    let drawn = 0;
    for (let b = 0; b < FIREWORK_BURSTS; b++) {
      // Each burst pops a little later and lives ~0.42 of the celebration.
      const local = (phase - b * 0.13) / 0.42;
      if (local <= 0 || local >= 1) {
        continue;
      }
      const cx = FIREWORK_X[b] * cw;
      const cy = FIREWORK_Y[b] * OUTRUN_WORLD_HEIGHT * scale;
      const radius = local * 250 * scale;
      const droop = local * local * 130 * scale;
      for (let s = 0; s < FIREWORK_SPARKS; s++) {
        // Twinkle: a rolling quarter of the sparks sits out each 70ms tick.
        if ((s + b + Math.floor(elapsedMs / 70)) % 4 === 0) {
          continue;
        }
        const angle = s * (Math.PI * 2 / FIREWORK_SPARKS) + b * 0.5;
        const sx = cx + Math.cos(angle) * radius;
        const sy = cy + Math.sin(angle) * radius * 0.85 + droop;
        const size = (5 + (1 - local) * 14) * scale;
        // Burn-out: swap to the precomputed dim palette for the last stretch
        // (the shrinking size carries the fade — no per-spark alpha math).
        const sparkColor = local > 0.7 ? FIREWORK_COLORS_DIM[(s + b) % 4] : FIREWORK_COLORS[(s + b) % 4];
        this.draw.rect(screen, sx - size / 2, sy - size / 2, size, size, sparkColor);
        drawn++;
      }
    }
    // Banner: drop shadow + gold/white flash, centered; skipped in the last
    // fifth of the celebration so it fades out ahead of the fireworks.
    if (phase < 0.8) {
      const textWidth = BANNER_TEXT.length * this.bannerFontPx * BANNER_GLYPH_ADVANCE;
      const textX = (cw - textWidth) / 2;
      const textY = 300 * scale;
      // Cached per color-variant: rendering this huge font per frame is slow
      // on Roku, so each variant rasterizes once and blits thereafter.
      this.draw.cachedText(screen, 'outrun.stage.shadow', BANNER_TEXT, textX + 4 * scale, textY + 4 * scale, 0x0d1117ff, this.bannerFont);
      if (Math.floor(elapsedMs / 180) % 2 === 0) {
        this.draw.cachedText(screen, 'outrun.stage.gold', BANNER_TEXT, textX, textY, 0xffd75eff, this.bannerFont);
      } else {
        this.draw.cachedText(screen, 'outrun.stage.white', BANNER_TEXT, textX, textY, 0xfff6d8ff, this.bannerFont);
      }
      drawn += 2;
    }
    return drawn;
  }

  /** Roadside stone/concrete column: shaft, capital, base with a shadow side. */
  private drawColumn(screen: GameScreen, x: number, y: number, w: number, h: number, body: number, shade: number): void {
    const shaftW = w * 0.62;
    const shaftX = x + (w - shaftW) / 2;
    this.draw.rect(screen, shaftX, y + h * 0.06, shaftW, h * 0.9, body);
    // Shaded right third for a bit of cylinder volume.
    this.draw.rect(screen, shaftX + shaftW * 0.66, y + h * 0.06, shaftW * 0.34, h * 0.9, shade);
    // Capital and base flare wider than the shaft.
    this.draw.rect(screen, x, y, w, h * 0.08, body);
    this.draw.rect(screen, x, y + h * 0.9, w, h * 0.1, body);
    this.draw.rect(screen, x, y + h * 0.97, w, h * 0.03, shade);
  }

  /** Overhead checkpoint gantry: two posts, a checkered banner, and a flag. */
  private drawCheckpointGate(screen: GameScreen, gate: ReturnType<OutrunGame['getSnapshot']>['checkpointGate'], scale: number): void {
    const x = gate.x * scale;
    const y = gate.y * scale;
    const w = gate.width * scale;
    const h = gate.height * scale;
    const postW = Math.max(3, w * 0.05);
    const bannerH = Math.max(6, h * 0.22);
    // Posts.
    this.draw.rect(screen, x, y, postW, h, 0x1f2430ff);
    this.draw.rect(screen, x + w - postW, y, postW, h, 0x1f2430ff);
    // Banner background.
    this.draw.rect(screen, x, y, w, bannerH, 0x11151cff);
    // Checkered pattern along the banner.
    const cols = 12;
    const cellW = w / cols;
    const cellH = bannerH / 2;
    for (let c = 0; c < cols; c++) {
      const top = (c % 2 === 0) ? 0xffffffff : 0x11151cff;
      this.draw.rect(screen, x + c * cellW, y, cellW, cellH, top);
      this.draw.rect(screen, x + c * cellW, y + cellH, cellW, cellH, c % 2 === 0 ? 0x11151cff : 0xffffffff);
    }
    // "CHECKPOINT" label centered on the banner when it's large enough to read.
    if (w > 260 * scale) {
      this.draw.text(screen, 'CHECKPOINT', x + w * 0.5 - 70 * scale, y + bannerH * 0.3, 0xf8d64bff, this.draw.smallFont);
    }
  }

  /** OutRun aqueduct tunnel: a run of stone arches straddling the road,
   * drawn far-to-near so nearer arches occlude farther ones and the passage
   * reads with real depth. A soft gloom shades the enclosed near view. */
  private drawTunnelArches(screen: GameScreen, scale: number, snapshot: ReturnType<OutrunGame['getSnapshot']>): number {
    let count = 0;
    // Interior gloom: a light shade over the scene so it reads as under
    // stone; kept subtle so the sunny sky through the arches stays bright.
    if (snapshot.tunnelDepth > 0) {
      // 0xRRGGBB * 256 + alphaByte builds the RGBA color with plain
      // arithmetic — draw.alpha()'s bitwise ops are polyfilled on Roku.
      const gloom = 0x0b0d12 * 256 + Math.round(this.clamp01(snapshot.tunnelDepth) * 41);
      this.draw.rect(screen, 0, 0, this.context.screenWidth, this.context.screenHeight * 0.8, gloom);
      count++;
    }
    // road[0] is the horizon, road[last] is under the bumper: iterating in
    // order draws far arches first, so nearer arches paint over them.
    const road = snapshot.road;
    for (let i = 0; i < road.length; i++) {
      const slice = road[i];
      if (slice.theme !== 2 || slice.segmentIndex % ARCH_SEGMENT_SPACING !== 0) {
        continue;
      }
      count += this.drawArch(screen, slice, scale);
    }
    return count;
  }

  /** One stone portal rib: a deck slab bridging the road plus two piers.
   * The deck's height above the horizon MIRRORS the slice's drop below it —
   * the exact perspective law the road uses — so successive ribs recede
   * like the road does: near ribs put the deck far off-screen top (you see
   * only the flanking piers, i.e. you're inside the tunnel) while far ribs
   * shrink to a low bridge silhouette at the horizon. */
  private drawArch(screen: GameScreen, slice: ReturnType<OutrunGame['getSnapshot']>['road'][number], scale: number): number {
    const rw = slice.width * scale;
    if (rw < 40) {
      return 0; // sub-pixel at the horizon — not worth the draws
    }
    const cx = slice.x * scale;
    const groundY = (slice.y + slice.height) * scale;
    const horizonPx = 671 * scale; // mirrors the sim's ROAD_HORIZON_Y
    const rise = groundY - horizonPx;
    if (rise <= 2) {
      return 0;
    }
    // Tunnel clearance ~1.5x the camera height, deck slab ~0.5x.
    const deckBottomY = horizonPx - rise * 1.5;
    const deckH = Math.max(3, rise * 0.5);
    const deckTopY = deckBottomY - deckH;
    const openHalf = rw * 0.62;              // opening a touch wider than tarmac
    const pierW = Math.max(3, rw * 0.14);    // stone jambs flanking the road
    const leftPierX = cx - openHalf - pierW;
    const rightPierX = cx + openHalf;
    if (rightPierX + pierW < 0 || leftPierX > this.context.screenWidth) {
      return 0; // fully off-screen sideways
    }

    // Atmospheric fade: far ribs wash toward a light hazy grey so they
    // still read as sunlit stone in the distance, not black shadow.
    // Quantized to 4 precomputed depth bands — no color math per frame.
    const band = slice.depth >= 0.75 ? 0 : slice.depth >= 0.5 ? 1 : slice.depth >= 0.25 ? 2 : 3;
    const stone = this.archStone[band];
    const stoneDark = this.archStoneDark[band];
    const stoneLight = this.archStoneLight[band];
    const soffit = this.archSoffit[band];

    // Piers, with a lit outer edge and a shadowed inner reveal.
    const pierTopY = Math.max(deckBottomY, -8);
    const pierH = groundY - pierTopY;
    const edgeW = Math.max(1, pierW * 0.24);
    this.draw.rect(screen, leftPierX, pierTopY, pierW, pierH, stone);
    this.draw.rect(screen, rightPierX, pierTopY, pierW, pierH, stone);
    this.draw.rect(screen, leftPierX, pierTopY, edgeW, pierH, stoneLight);
    this.draw.rect(screen, rightPierX + pierW - edgeW, pierTopY, edgeW, pierH, stoneDark);
    this.draw.rect(screen, cx - openHalf - edgeW, pierTopY, edgeW, pierH, soffit);
    this.draw.rect(screen, cx + openHalf, pierTopY, edgeW, pierH, soffit);

    // Deck slab bridging the opening (skipped once it climbs off-screen).
    if (deckBottomY > 0) {
      const deckW = rightPierX + pierW - leftPierX;
      this.draw.rect(screen, leftPierX, deckTopY, deckW, deckH, stone);
      this.draw.rect(screen, leftPierX, deckTopY, deckW, Math.max(1, deckH * 0.2), stoneLight);
      // Shadowed underside (soffit) of the span.
      this.draw.rect(screen, cx - openHalf, deckBottomY - Math.max(2, deckH * 0.2), openHalf * 2, Math.max(2, deckH * 0.2), soffit);
      // Chamfered shoulders under the deck ends hint at the arch's curve.
      const shoulderW = openHalf * 0.2;
      const shoulderH = Math.max(2, deckH * 0.75);
      this.draw.rect(screen, cx - openHalf, deckBottomY, shoulderW, shoulderH, stone);
      this.draw.rect(screen, cx + openHalf - shoulderW, deckBottomY, shoulderW, shoulderH, stone);
    }
    return 1;
  }

  /** Linear blend of two 0xRRGGBBAA colours (t=0 near, t=1 far); opaque out.
   * Constructor-only (results precomputed into the arch palette bands, never
   * per frame). Channel math is arithmetic, not bitwise: Roku polyfills JS
   * bitwise ops through slow ToInt32 helpers (HS-1126/HS-1119), and the
   * channels are non-overlapping bytes so add == OR here. */
  private mixRgba(near: number, far: number, t: number): number {
    const nr = Math.floor(near / 0x1000000) % 256;
    const ng = Math.floor(near / 0x10000) % 256;
    const nb = Math.floor(near / 0x100) % 256;
    const fr = Math.floor(far / 0x1000000) % 256;
    const fg = Math.floor(far / 0x10000) % 256;
    const fb = Math.floor(far / 0x100) % 256;
    const r = Math.trunc(nr + (fr - nr) * t);
    const g = Math.trunc(ng + (fg - ng) * t);
    const b = Math.trunc(nb + (fb - nb) * t);
    return r * 0x1000000 + g * 0x10000 + b * 0x100 + 0xff;
  }

  private updateParallax(deltaMs: number): void {
    const road = this.latestSnapshot.road;
    if (road.length === 0) {
      return;
    }
    const dt = deltaMs / 1000;
    // Curves slide the backdrop opposite the turn; clouds also drift on their own.
    const nearCurve = road[road.length - 1].curveAmount;
    this.parallaxScroll += nearCurve * this.latestSnapshot.speed * dt * PARALLAX_CURVE_SCROLL;
    this.cloudScroll += dt * PARALLAX_CLOUD_DRIFT;
  }

  /** Draws the layered parallax backdrop; falls back to the legacy single
   * horizon bitmap (then a flat rect) when the layer art is unavailable. */
  private drawBackdrop(screen: GameScreen, scale: number): number {
    const worldWidth = OUTRUN_WORLD_WIDTH * scale;
    if (this.sprites.drawBitmapCached(screen, this.parallaxSkyUri, 0, 0, worldWidth, PARALLAX_SKY_HEIGHT * scale)) {
      this.backdropCoversScreen = true;
      const layerY = PARALLAX_LAYER_Y * scale;
      const layerHeight = PARALLAX_LAYER_HEIGHT * scale;
      // Sun layer (index 0): scroll factor is 0 so it never moves — draw just
      // its tiny content rect at its fixed spot, no wrap draws needed.
      const sunFrame = OUTRUN_PARALLAX_CONTENT_FRAMES[0];
      const layerScale = layerHeight / PARALLAX_LAYER_HEIGHT;
      const sunX = Math.round(sunFrame.x * (worldWidth / PARALLAX_LAYER_WIDTH));
      const sunY = Math.round(layerY + sunFrame.y * layerScale);
      const sunW = Math.round(sunFrame.width * (worldWidth / PARALLAX_LAYER_WIDTH));
      const sunH = Math.round(sunFrame.height * layerScale);
      this.sprites.drawFrameCached(screen, this.parallaxLayerUris[0], sunFrame, sunX, sunY, sunW, sunH);
      for (let i = 1; i < this.parallaxLayerUris.length; i++) {
        let offset = this.parallaxScroll * OUTRUN_PARALLAX_FACTORS[i] * scale;
        if (i === 1) {
          offset += this.cloudScroll * scale;
        }
        this.drawParallaxLayer(screen, this.parallaxLayerUris[i], OUTRUN_PARALLAX_CONTENT_FRAMES[i], offset, layerY, worldWidth, layerHeight);
      }
      return 1 + this.parallaxLayerUris.length;
    }
    if (!this.sprites.drawBitmap(screen, this.horizonUri, 0, 216 * scale, this.context.screenWidth, 756 * scale)) {
      this.draw.rect(screen, 0, 0, this.context.screenWidth, 672 * scale, 0x74c9ffff);
    }
    return 1;
  }

  /** Draws a horizontally wrapping layer (two draws cover the seam), cropped
   * vertically to the layer's opaque content band — the transparent rows
   * above/below the art would still cost full alpha fill if drawn. */
  private drawParallaxLayer(screen: GameScreen, uri: string, frame: SpriteFrame, offset: number, y: number, width: number, height: number): void {
    const w = Math.max(1, Math.round(width));
    const x = -(((offset % w) + w) % w);
    const layerScale = height / PARALLAX_LAYER_HEIGHT;
    const bandY = Math.round(y + frame.y * layerScale);
    const bandH = Math.round(y + (frame.y + frame.height) * layerScale) - bandY;
    this.sprites.drawFrameCached(screen, uri, frame, x, bandY, w, bandH);
    if (x + w < this.context.screenWidth) {
      this.sprites.drawFrameCached(screen, uri, frame, x + w, bandY, w, bandH);
    }
  }

  /**
   * Draws all road slices in one loop. Structured for the Roku transpiler the
   * same way as OutrunGame.projectRoad: module constants and repeated `this.*`
   * reads are hoisted to locals ONCE per frame (a module-constant reference
   * inside the loop emits a module-accessor call per slice), `Math.max` is
   * replaced with if-statements (it lowers to hs_Math_max(hs_spread_array([..]))
   * — an array allocation per call), ternaries become if/else (hs_ternary
   * helper calls), and rects go straight to screen.DrawRect with explicit
   * Math.round instead of through the this.draw.rect wrapper (saves a method
   * dispatch + redundant rounding per rect, ~200 rects/frame).
   * Draw order, geometry, rounding, and colors are identical to the previous
   * per-slice method — the output frame is pixel-identical.
   */
  private drawRoadSlices(screen: GameScreen, road: ReturnType<OutrunGame['getSnapshot']>['road'], scale: number): number {
    const screenW = this.context.screenWidth;
    const hillCrest = HILL_CREST;
    const hillUphill = HILL_UPHILL;
    const hillDownhill = HILL_DOWNHILL;
    const chevronHard = CURVE_CHEVRON_HARD_COLOR;
    const chevronSoft = CURVE_CHEVRON_SOFT_COLOR;
    const dashColor = 0xe8e8e8ff;
    const sliceCount = road.length;
    for (let i = 0; i < sliceCount; i++) {
      const slice = road[i];
      // Lane-merge taper: in the ramp zone of a narrow (2->1) section the
      // removed left/oncoming lane should read as tarmac that curves away onto
      // the shoulder, not tarmac that simply vanishes. A slice is "merging"
      // when its narrow sits partway between full road (0) and single lane (1);
      // taperT peaks mid-ramp so the receding spur is widest where the lane is
      // half-gone. mergeToward < 0 (road ahead more narrow: the lane peels off
      // into the distance) vs > 0 (splitting back open) sets which way the
      // wedge points, using the neighbouring slices' narrow gradient.
      const sliceNarrow = slice.narrow;
      let taperT = 0;
      let mergeToward = 0;
      if (sliceNarrow > 0.03 && sliceNarrow < 0.97) {
        // 0 at the ends, 1 at half-merged — the spur is a wedge, widest here.
        taperT = 1 - Math.abs(sliceNarrow - 0.5) * 2;
        const farNarrow = i > 0 ? road[i - 1].narrow : sliceNarrow;
        const nearNarrow = i < sliceCount - 1 ? road[i + 1].narrow : sliceNarrow;
        mergeToward = farNarrow - nearNarrow;
      }
      const y = slice.y * scale;
      let height = slice.height * scale;
      if (height < 2) {
        height = 2;
      }
      const fullWidth = slice.width * scale;
      const fullLeft = (slice.x - slice.width * 0.5) * scale;
      // Narrow sections squeeze the LEFT (oncoming) side out: the tarmac's left
      // edge slides toward center while the right edge stays put; grass fills
      // the vacated space.
      const narrow = slice.narrow;
      const narrowShift = narrow * fullWidth * 0.5;
      const roadLeft = fullLeft + narrowShift;
      const roadWidth = fullWidth - narrowShift;
      const shoulderInset = fullWidth * 0.1;
      let edgeWidth = slice.width * 0.018 * scale;
      if (edgeWidth < 3) {
        edgeWidth = 3;
      }
      let laneWidth = slice.width * 0.012 * scale;
      if (laneWidth < 2) {
        laneWidth = 2;
      }
      let markerHeight = height * 0.42;
      if (markerHeight < 2) {
        markerHeight = 2;
      }
      const curveStrength = Math.abs(slice.curveAmount);
      const palette = slice.palette;
      const ry = Math.round(y);
      const rh = Math.round(height);

      // Overdraw elimination: grass/shoulder/road are opaque, and a full-width
      // grass + full shoulder rect would be completely overpainted in the
      // middle by the layers above, costing ~2.4x GPU fill per road pixel.
      // Draw only the visible strips. All x/width values are pre-rounded to
      // the same integers DrawRect would produce, so strip edges butt exactly
      // and the frame is pixel-identical to the layered draw.
      const sx = Math.round(roadLeft - shoulderInset);
      const sw = Math.round(roadWidth + shoulderInset * 2);
      const rx = Math.round(roadLeft);
      const rw = Math.round(roadWidth);
      if (sx > 0) {
        screen.DrawRect(0, ry, sx, rh, palette.grassColor);
      }
      if (sx + sw < screenW) {
        screen.DrawRect(sx + sw, ry, screenW - sx - sw, rh, palette.grassColor);
      }
      if (rx > sx) {
        screen.DrawRect(sx, ry, rx - sx, rh, palette.shoulderColor);
      }
      if (sx + sw > rx + rw) {
        screen.DrawRect(rx + rw, ry, sx + sw - rx - rw, rh, palette.shoulderColor);
      }
      screen.DrawRect(rx, ry, rw, rh, palette.roadColor);

      // Merge spur: paint the vacated left strip as a receding tarmac tongue
      // that peels off toward the roadside, capped with a shoulder + rumble
      // edge so the removed lane has a logical "turn-off" start/end rather than
      // a hard cut to grass. Only fires during a ramp (taperT > 0); the fully
      // narrowed hold and the full 2-lane road are untouched. The spur's outer
      // edge sits partway (spurFrac) back out toward the original full-road
      // edge, and shifts along the ramp gradient so across the slice stack the
      // outer edge traces a diagonal line — the lane curving away.
      if (taperT > 0) {
        // How far the spur reaches back out toward the full road's left edge.
        // Widest mid-ramp, and nudged by the merge direction so the tongue
        // leans "downstream" (toward where the lane disappears).
        const spurFrac = taperT * (0.62 + (mergeToward < 0 ? 0.18 : mergeToward > 0 ? -0.12 : 0));
        // fullLeft is the un-narrowed road edge; roadLeft is the current edge.
        // The spur fills part of the gap between them.
        const spurOuter = fullLeft + (roadLeft - fullLeft) * (1 - spurFrac);
        const spurLeftX = Math.round(spurOuter);
        const spurRightX = rx; // butts against the live road edge
        const spurW = spurRightX - spurLeftX;
        if (spurW > 0) {
          // Tarmac tongue (slightly darker road tone reads as an off-ramp).
          screen.DrawRect(spurLeftX, ry, spurW, rh, palette.roadColor);
          // Shoulder lip + rumble edge along the tongue's outer border so it
          // is clearly a road surface peeling onto the verge.
          let lipW = Math.round(edgeWidth * 1.4);
          if (lipW < 3) {
            lipW = 3;
          }
          screen.DrawRect(spurLeftX - lipW, ry, lipW, rh, palette.shoulderColor);
          if (slice.index % 2 === 0) {
            let rumbleW = Math.round(edgeWidth * 0.9);
            if (rumbleW < 2) {
              rumbleW = 2;
            }
            const rumbleH = Math.round(markerHeight);
            screen.DrawRect(spurLeftX, ry, rumbleW, rumbleH, palette.rumbleColor);
          }
        }
      }

      if (slice.depth > 0.58 && slice.index % 4 === 0 && (slice.hillKind === hillCrest || slice.hillKind === hillUphill)) {
        let highlightHeight = height * 0.18;
        if (highlightHeight < 1) {
          highlightHeight = 1;
        }
        screen.DrawRect(rx, ry, rw, Math.round(highlightHeight), palette.highlightColor);
      } else if (slice.depth > 0.68 && slice.index % 4 === 2 && slice.hillKind === hillDownhill) {
        let shadowHeight = height * 0.28;
        if (shadowHeight < 1) {
          shadowHeight = 1;
        }
        screen.DrawRect(rx, Math.round(y + height * 0.62), rw, Math.round(shadowHeight), palette.shadowColor);
      }

      if (slice.index % 2 === 0) {
        const rumbleWidth = Math.round(edgeWidth * 1.6);
        const rumbleHeight = Math.round(markerHeight);
        screen.DrawRect(Math.round(roadLeft - edgeWidth * 2.2), ry, rumbleWidth, rumbleHeight, palette.rumbleColor);
        screen.DrawRect(Math.round(roadLeft + roadWidth + edgeWidth * 0.6), ry, rumbleWidth, rumbleHeight, palette.rumbleColor);
      }

      // Right side (the player's) always spans the outer half of the full
      // road; the center line marks its left boundary (the median, or the
      // narrowed road edge), keeping the player's two lanes fixed regardless
      // of narrowing so markings never drift off the tarmac.
      const rightEdge = fullLeft + fullWidth;
      const centerX = rightEdge - fullWidth * 0.5;
      if (slice.depth > 0.3) {
        const laneW = Math.round(laneWidth);
        screen.DrawRect(Math.round(centerX - laneWidth * 1.7), ry, laneW, rh, palette.laneColor);
        screen.DrawRect(Math.round(centerX + laneWidth * 0.7), ry, laneW, rh, palette.laneColor);
      }
      if (slice.depth > 0.42 && slice.index % 3 === 0) {
        const dashY = Math.round(y + height * 0.12);
        let dashHeight = height * 0.5;
        if (dashHeight < 2) {
          dashHeight = 2;
        }
        const dashH = Math.round(dashHeight);
        const laneW = Math.round(laneWidth);
        // Right-side dashed divider (always visible).
        screen.DrawRect(Math.round(centerX + fullWidth * 0.25 - laneWidth * 0.5), dashY, laneW, dashH, dashColor);
        if (narrow < 0.5) {
          screen.DrawRect(Math.round(centerX - fullWidth * 0.25 - laneWidth * 0.5), dashY, laneW, dashH, dashColor);
        }
      }

      if (slice.depth > 0.55 && slice.index % 2 === 1 && curveStrength > 0.3) {
        let outsideLeft: number;
        if (slice.curveAmount < 0) {
          outsideLeft = roadLeft + roadWidth + edgeWidth * 2.6;
        } else {
          outsideLeft = roadLeft - edgeWidth * 5.2;
        }
        let outsideWidth: number;
        let chevronColor: number;
        if (curveStrength > 0.66) {
          outsideWidth = edgeWidth * 2.7;
          chevronColor = chevronHard;
        } else {
          outsideWidth = edgeWidth * 1.8;
          chevronColor = chevronSoft;
        }
        if (outsideWidth < 5) {
          outsideWidth = 5;
        }
        let chevronHeight = height * 0.68;
        if (chevronHeight < 2) {
          chevronHeight = 2;
        }
        screen.DrawRect(Math.round(outsideLeft), Math.round(y + height * 0.12), Math.round(outsideWidth), Math.round(chevronHeight), chevronColor);
      }
    }
    return sliceCount;
  }

  private updateStats(deltaMs: number): void {
    this.fpsElapsedMs += deltaMs;
    this.frameCount++;
    if (this.fpsElapsedMs < 1000) {
      return;
    }
    const fps = Math.floor(this.frameCount * 1000 / this.fpsElapsedMs);
    const near = this.latestSnapshot.road[this.latestSnapshot.road.length - 1];
    console.info(`[outrun] fps: ${fps} draws: ${this.lastDrawCount} roadX: ${this.latestSnapshot.player.roadX.toFixed(2) || '0.00'} curve: ${near ? near.curveAmount.toFixed(2) || '0.00' : '?'} mph: ${Math.round(this.latestSnapshot.speed)}`);
    this.fpsElapsedMs = 0;
    this.frameCount = 0;
  }
}
