/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { GameBitmapCache } from '@hs-src/hosanna-game/assets/GameBitmapCache';
import { GameInput, type GameButton } from '@hs-src/hosanna-game/core/GameInput';
import type { GameBitmapSource, GameController, GameRegionSource, GameScreen, GameSpriteHandle } from '@hs-src/hosanna-game/core/types';
import { Hs2dWorld } from '@hs-src/hosanna-game/hosanna2d/Hs2dWorld';
import { Hs2dFocusZoomCamera } from '@hs-src/hosanna-game/hosanna2d/Hs2dFocusZoomCamera';
import {
  POOL_BALL_COUNT,
  POOL_BALL_RADIUS,
  POOL_MAX_POWER,
  POOL_TABLE_RECT,
  POOL_WORLD_HEIGHT,
  POOL_WORLD_WIDTH,
  PoolGame,
  type PoolGameInput,
  type PoolSnapshot,
} from './PoolGame';
import type { SpriteLayer } from '@hs-src/hosanna-game/scene';
import { resolveGameAssetBundleUri } from '../assetBundles';
import { GameDrawHelpers } from '../GameDrawHelpers';
import type { GameExampleContext } from '../types';

interface PoolRegions {
  table: GameRegionSource;
  balls: GameRegionSource[];
}

interface FloatingText {
  text: string;
  x: number;
  y: number;
  ageMs: number;
  lifeMs: number;
  color: number;
  big: boolean;
}

const BALL_FRAME_SIZE = 48;
const DEFAULT_ZOOM = 2;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
/** Zoom that fits the whole 1280x720 world on a 1920x1080 screen. */
const FULL_TABLE_ZOOM = 1.5;
const FLOATING_TEXT_LIFE_MS = 1100;
const FLOATING_TEXT_BIG_LIFE_MS = 1500;
const FLOATING_TEXT_RISE = 52;
const SOUND_COOLDOWN_MS = 90;
const ZOOM_PER_SECOND = 1.6;
const AUTO_ZOOM_SMOOTH_PER_SECOND = 3;
const MANUAL_ZOOM_HOLD_MS = 1800;
const OFFSCREEN = -2000;
const TABLE_ASSET_FALLBACK = 'pkg:/asset-bundles/pool/images/table.png';
const BALLS_ASSET_FALLBACK = 'pkg:/asset-bundles/pool/images/balls.png';
/** Fixed sound-key set (matches every key PoolGame.queueSound can emit);
 * cooldowns are a parallel number[] indexed by this table — no per-frame
 * Object.keys enumeration. */
const SOUND_KEYS: string[] = ['pool.shot', 'pool.cushion', 'pool.clack', 'pool.scratch', 'pool.pocket', 'pool.clear'];
/** Buttons tracked as held state; module const so input events allocate nothing. */
const HELD_BUTTONS: GameButton[] = ['left', 'right', 'up', 'down', 'fastForward', 'rewind'];
/** Pooled floating-text records; comfortably above the worst realistic
 * burst (multi-ball pots + clear bonus stacked within ~1.5s of lifetime). */
const FLOATING_TEXT_CAPACITY = 16;
/** BrightScript has no Infinity; MAXINT is what it transpiles to. Used as
 * "no cushion reachable this way" — always beaten by the finite axis in
 * Math.min, and cos/sin of one angle can never both be zero. */
const MAX_INT = 2147483647;

export class PoolGameController implements GameController {
  readonly game = new PoolGame();
  private readonly bitmapCache = new GameBitmapCache();
  private readonly tableUri: string;
  private readonly ballsUri: string;
  private readonly heldButtons: Partial<Record<GameButton, boolean>> = {};
  private shootQueued = false;
  private manualZoomHoldMs = 0;
  /** Fixed pool of floating-text records; floatingTextCount is the live prefix. */
  private readonly floatingTexts: FloatingText[] = [];
  private floatingTextCount = 0;
  /** Parallel to SOUND_KEYS; ms remaining before that key may play again. */
  private readonly soundCooldowns: number[] = [];
  private sfxStream = 0;
  private readonly hud = new GameDrawHelpers();
  private readonly focusZoom: Hs2dFocusZoomCamera;
  /** Reused per-frame input record; buildGameInput mutates it in place. */
  private readonly gameInput: PoolGameInput;
  /** Reused camera-update options; mutated in place each render frame. */
  private readonly cameraUpdate: { x: number; y: number; scale: number; viewportWidth: number; viewportHeight: number };
  // Rebuild-on-change HUD string caches (drawn via hud.cachedText).
  private lastHudScore = -1;
  private lastHudPocketed = -1;
  private lastHudShots = -1;
  private hudStatusText = '';
  private lastAimTenths = 2147483647;
  private hudAimText = '';
  private scene?: Hs2dWorld;
  private tableLayer?: SpriteLayer;
  private ballLayer?: SpriteLayer;
  private regions?: PoolRegions;
  private tableSprite?: GameSpriteHandle;
  private ballSprites: GameSpriteHandle[] = [];

  constructor(private readonly context: GameExampleContext) {
    for (let i = 0; i < FLOATING_TEXT_CAPACITY; i++) {
      this.floatingTexts.push({ text: '', x: 0, y: 0, ageMs: 0, lifeMs: 1, color: 0xffffffff, big: false });
    }
    for (let i = 0; i < SOUND_KEYS.length; i++) {
      this.soundCooldowns.push(0);
    }
    this.gameInput = { aimDirection: 0, powerDelta: 0, shoot: false };
    this.cameraUpdate = {
      x: 0,
      y: 0,
      scale: DEFAULT_ZOOM,
      viewportWidth: context.screenWidth,
      viewportHeight: context.screenHeight,
    };
    this.focusZoom = new Hs2dFocusZoomCamera({
      screenWidth: context.screenWidth,
      screenHeight: context.screenHeight,
      worldWidth: POOL_WORLD_WIDTH,
      worldHeight: POOL_WORLD_HEIGHT,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
      zoom: DEFAULT_ZOOM,
      zoomPerSecond: ZOOM_PER_SECOND,
    });
    this.tableUri = resolveGameAssetBundleUri(context, 'pool', 'pool.table', TABLE_ASSET_FALLBACK);
    this.ballsUri = resolveGameAssetBundleUri(context, 'pool', 'pool.balls', BALLS_ASSET_FALLBACK);
    this.updateCamera(this.game.getSnapshot());
  }

  update(deltaMs: number, inputs: GameInput[]): void {
    for (const input of inputs) {
      if (input.isButton('back') && !input.release) {
        this.context.navigateToMenu();
        return;
      }
      if ((input.isButton('replay') || input.isButton('play')) && !input.release) {
        this.resetGame();
        continue;
      }
      this.captureHeldInput(input);
      if (input.isButton('ok') && !input.release) {
        this.shootQueued = true;
      }
    }

    const snapshot = this.game.tick(deltaMs, this.buildGameInput());
    this.shootQueued = false;
    this.playSoundEvents(snapshot, deltaMs);
    this.spawnEventTexts(snapshot);

    const seconds = Math.min(0.08, Math.max(0.001, deltaMs / 1000));
    this.updateZoomControls(seconds, snapshot);
    this.updateFloatingTexts(deltaMs);
    this.updateCamera(snapshot);
  }

  private buildGameInput(): PoolGameInput {
    const aimDirection = (this.heldButtons.right ? 1 : 0) - (this.heldButtons.left ? 1 : 0);
    const powerDelta = (this.heldButtons.up ? 1 : 0) - (this.heldButtons.down ? 1 : 0);
    const input = this.gameInput;
    input.aimDirection = aimDirection as PoolGameInput['aimDirection'];
    input.powerDelta = powerDelta as PoolGameInput['powerDelta'];
    input.shoot = this.shootQueued;
    return input;
  }

  private resetGame(): void {
    this.game.reset();
    this.floatingTextCount = 0;
    for (let i = 0; i < this.soundCooldowns.length; i++) {
      this.soundCooldowns[i] = 0;
    }
    this.focusZoom.setZoom(DEFAULT_ZOOM);
    this.updateCamera(this.game.getSnapshot());
  }

  private soundKeyIndex(key: string): number {
    for (let i = 0; i < SOUND_KEYS.length; i++) {
      if (SOUND_KEYS[i] === key) {
        return i;
      }
    }
    return -1;
  }

  /** Sound events carry the loudest volume per key; cooldowns stop spam. */
  private playSoundEvents(snapshot: PoolSnapshot, deltaMs: number): void {
    for (let i = 0; i < this.soundCooldowns.length; i++) {
      if (this.soundCooldowns[i] > 0) {
        this.soundCooldowns[i] = Math.max(0, this.soundCooldowns[i] - deltaMs);
      }
    }
    for (let i = 0; i < snapshot.soundEventCount; i++) {
      const event = snapshot.soundEvents[i];
      const keyIndex = this.soundKeyIndex(event.key);
      if (keyIndex >= 0 && this.soundCooldowns[keyIndex] > 0) continue;
      this.context.audioManager.playSfx(event.key, Math.max(0.05, Math.min(1, event.volume)), this.sfxStream);
      this.sfxStream = (this.sfxStream + 1) % 2;
      if (keyIndex >= 0) {
        this.soundCooldowns[keyIndex] = SOUND_COOLDOWN_MS;
      }
    }
  }

  private spawnEventTexts(snapshot: PoolSnapshot): void {
    for (let i = 0; i < snapshot.eventCount; i++) {
      const event = snapshot.events[i];
      if (event.kind === 'pot') {
        const big = event.combo > 1;
        this.spawnFloatingText(`+${event.points}`, event.x, event.y, big ? 0xfbbf24ff : 0xfde68aff, big);
      } else if (event.kind === 'scratch') {
        this.spawnFloatingText('SCRATCH!', event.x, event.y, 0xef4444ff, true);
      } else {
        this.spawnFloatingText(`TABLE CLEAR! +${event.points}`, event.x, event.y, 0x4ade80ff, true);
      }
    }
  }

  /** Ages the live prefix; expired entries swap-remove into the free tail
   * (records are reused, never dropped or reallocated). */
  private updateFloatingTexts(deltaMs: number): void {
    for (let i = this.floatingTextCount - 1; i >= 0; i--) {
      const text = this.floatingTexts[i];
      text.ageMs += deltaMs;
      if (text.ageMs >= text.lifeMs) {
        this.floatingTextCount--;
        const last = this.floatingTexts[this.floatingTextCount];
        this.floatingTexts[this.floatingTextCount] = text;
        this.floatingTexts[i] = last;
      }
    }
  }

  private spawnFloatingText(text: string, x: number, y: number, color: number, big: boolean): void {
    if (this.floatingTextCount >= this.floatingTexts.length) return;
    const slot = this.floatingTexts[this.floatingTextCount];
    slot.text = text;
    slot.x = x;
    slot.y = y;
    slot.ageMs = 0;
    slot.lifeMs = big ? FLOATING_TEXT_BIG_LIFE_MS : FLOATING_TEXT_LIFE_MS;
    slot.color = color;
    slot.big = big;
    this.floatingTextCount++;
  }

  render(screen: GameScreen): void {
    const scene = this.ensureScene();
    if (!scene) return;
    const snapshot = this.game.getSnapshot();
    this.syncSprites(scene, snapshot);
    scene.render(screen);
    this.renderAim(screen, snapshot);
    this.renderFloatingTexts(screen);
    this.renderHud(screen, snapshot);
  }

  /** Point popups: rise out of the pocket, then fade over the last third. */
  private renderFloatingTexts(screen: GameScreen): void {
    const zoom = this.focusZoom.zoom;
    for (let i = 0; i < this.floatingTextCount; i++) {
      const floating = this.floatingTexts[i];
      const progress = floating.ageMs / floating.lifeMs;
      const rise = FLOATING_TEXT_RISE * (1 - (1 - progress) * (1 - progress));
      const opacity = progress < 0.65 ? 1 : (1 - progress) / 0.35;
      const font = floating.big ? this.hud.titleFont : this.hud.hudFont;
      const fontSize = floating.big ? 34 : 22;
      const x = (floating.x - this.focusZoom.x) * zoom - floating.text.length * fontSize * 0.28;
      const y = (floating.y - rise - this.focusZoom.y) * zoom - fontSize / 2;
      this.hud.text(screen, floating.text, x + 2, y + 2, this.hud.alpha(0x0f172aff, opacity * 0.8), font);
      this.hud.text(screen, floating.text, x, y, this.hud.alpha(floating.color, opacity), font);
    }
  }

  private renderHud(screen: GameScreen, snapshot: PoolSnapshot): void {
    // Colors are RGBA (see micro-racer HUD), not ARGB.
    // HUD strings rebuild only when a value changes; rasterization is cached
    // per stable key (VerticalShooterLevelScene.updateHudStatusText pattern).
    if (snapshot.score !== this.lastHudScore || snapshot.pocketedCount !== this.lastHudPocketed || snapshot.shotCount !== this.lastHudShots) {
      this.lastHudScore = snapshot.score;
      this.lastHudPocketed = snapshot.pocketedCount;
      this.lastHudShots = snapshot.shotCount;
      this.hudStatusText = `Score ${snapshot.score}  Pocketed ${snapshot.pocketedCount}  Shots ${snapshot.shotCount}`;
    }
    this.hud.cachedText(screen, 'pool-status', this.hudStatusText, 34, 40, 0xcbd5e1ff, this.hud.smallFont);
    if (!snapshot.isTableSettled) {
      return;
    }
    // Power meter: bottom-left bar with a green->amber->red ramp.
    const meterX = 34;
    const meterWidth = 360;
    const meterHeight = 22;
    const meterY = this.context.screenHeight - 64;
    const fillRatio = snapshot.power / POOL_MAX_POWER;
    const fillColor = fillRatio < 0.5 ? 0x22c55eff : fillRatio < 0.8 ? 0xf59e0bff : 0xef4444ff;
    screen.DrawRect(meterX - 2, meterY - 2, meterWidth + 4, meterHeight + 4, 0x0f172acc);
    screen.DrawRect(meterX, meterY, Math.max(3, Math.round(meterWidth * fillRatio)), meterHeight, fillColor);
    this.hud.cachedText(screen, 'pool-power-label', 'POWER', meterX, meterY - 12, 0xcbd5e1ff, this.hud.smallFont);
    const aimDegrees = ((snapshot.aimAngle * 180 / Math.PI) % 360 + 540) % 360 - 180;
    // Quantize to the displayed 0.1-degree resolution so the string only
    // rebuilds when the visible value actually changes.
    const aimTenths = Math.round(aimDegrees * 10);
    if (aimTenths !== this.lastAimTenths) {
      this.lastAimTenths = aimTenths;
      this.hudAimText = `AIM ${(aimTenths / 10).toFixed(1) || '0.0'}`;
    }
    this.hud.cachedText(screen, 'pool-aim', this.hudAimText, meterX + meterWidth + 28, meterY - 12, 0xcbd5e1ff, this.hud.smallFont);
    this.hud.cachedText(screen, 'pool-help', 'Up/Down power  Left/Right aim (hold to speed up)  OK shoot  FF/RW zoom', meterX, this.context.screenHeight - 24, 0x94a3b8ff, this.hud.smallFont);
  }

  private captureHeldInput(input: GameInput): void {
    for (const button of HELD_BUTTONS) {
      if (input.isButton(button)) {
        this.heldButtons[button] = !input.release;
      }
    }
  }

  private updateZoomControls(seconds: number, snapshot: PoolSnapshot): void {
    let zoomDirection = 0;
    if (this.heldButtons.fastForward) zoomDirection += 1;
    if (this.heldButtons.rewind) zoomDirection -= 1;
    if (zoomDirection !== 0) {
      // Manual zoom wins; pause the auto camera for a moment afterwards.
      this.manualZoomHoldMs = MANUAL_ZOOM_HOLD_MS;
      this.focusZoom.adjustZoom(zoomDirection, seconds * 1000);
      return;
    }
    if (this.manualZoomHoldMs > 0) {
      this.manualZoomHoldMs = Math.max(0, this.manualZoomHoldMs - seconds * 1000);
      return;
    }
    // Auto camera: zoom out to the full table while balls are rolling, ease
    // back onto the cue ball once the table settles for aiming.
    const target = snapshot.isTableSettled ? DEFAULT_ZOOM : FULL_TABLE_ZOOM;
    const blend = Math.min(1, seconds * AUTO_ZOOM_SMOOTH_PER_SECOND);
    this.focusZoom.setZoom(this.focusZoom.zoom + (target - this.focusZoom.zoom) * blend);
  }

  private ensureScene(): Hs2dWorld | undefined {
    if (this.scene) {
      return this.scene;
    }
    const tableBitmap = this.bitmapCache.getOrCreate(this.tableUri);
    const ballsBitmap = this.bitmapCache.getOrCreate(this.ballsUri);
    if (!tableBitmap || !ballsBitmap) {
      return undefined;
    }
    this.updateCamera(this.game.getSnapshot());
    const scene = Hs2dWorld.create({
      x: this.focusZoom.x,
      y: this.focusZoom.y,
      // Hs2dCameraLike viewport is screen pixels (focusZoom.viewportWidth is world units)
      viewportWidth: this.context.screenWidth,
      viewportHeight: this.context.screenHeight,
      worldWidth: POOL_WORLD_WIDTH,
      worldHeight: POOL_WORLD_HEIGHT,
      scale: this.focusZoom.zoom,
      clearColor: 0x07130fff,
    });
    scene.addSpriteLayer({
      id: 'pool-table',
      width: this.context.screenWidth,
      height: this.context.screenHeight,
      clearColor: 0x07130fff,
      zoomScaleRatio: 1,
      minScale: MIN_ZOOM,
      maxScale: MAX_ZOOM,
    });
    scene.addSpriteLayer({
      id: 'pool-balls',
      width: this.context.screenWidth,
      height: this.context.screenHeight,
      zoomScaleRatio: 1,
      minScale: MIN_ZOOM,
      maxScale: MAX_ZOOM,
    });
    this.scene = scene;
    this.tableLayer = scene.requireSpriteLayer('pool-table');
    this.ballLayer = scene.requireSpriteLayer('pool-balls');
    this.regions = this.createRegions(scene, tableBitmap, ballsBitmap);
    this.createSprites();
    return scene;
  }

  private createRegions(scene: Hs2dWorld, tableBitmap: GameBitmapSource, ballsBitmap: GameBitmapSource): PoolRegions {
    const balls: GameRegionSource[] = [];
    for (let i = 0; i < POOL_BALL_COUNT; i++) {
      balls.push(scene.renderer.createRegion(ballsBitmap, i * BALL_FRAME_SIZE, 0, BALL_FRAME_SIZE, BALL_FRAME_SIZE));
    }
    return {
      table: scene.renderer.createRegion(tableBitmap, 0, 0, POOL_TABLE_RECT.width, POOL_TABLE_RECT.height),
      balls,
    };
  }

  private createSprites(): void {
    if (!this.tableLayer || !this.ballLayer || !this.regions) return;
    this.tableSprite = this.tableLayer.getCompositor().NewSprite(0, 0, this.regions.table, 0);
    this.ballSprites = [];
    for (let i = 0; i < POOL_BALL_COUNT; i++) {
      this.ballSprites.push(this.ballLayer.getCompositor().NewSprite(OFFSCREEN, OFFSCREEN, this.regions.balls[i], i));
    }
  }

  private syncSprites(scene: Hs2dWorld, snapshot: PoolSnapshot): void {
    if (!this.regions || !this.tableSprite) return;
    // Reused options record (the engine copies the values it needs).
    const cameraUpdate = this.cameraUpdate;
    cameraUpdate.x = this.focusZoom.x;
    cameraUpdate.y = this.focusZoom.y;
    cameraUpdate.scale = this.focusZoom.zoom;
    cameraUpdate.viewportWidth = this.context.screenWidth;
    cameraUpdate.viewportHeight = this.context.screenHeight;
    scene.update(cameraUpdate);
    this.tableSprite.MoveTo(
      Math.floor(this.toLayerX(POOL_TABLE_RECT.x)),
      Math.floor(this.toLayerY(POOL_TABLE_RECT.y)),
    );
    for (let i = 0; i < snapshot.balls.length; i++) {
      const ball = snapshot.balls[i];
      const sprite = this.ballSprites[i];
      if (!sprite) continue;
      if (ball.pocketed) {
        sprite.SetDrawableFlag(false);
        sprite.MoveTo(OFFSCREEN, OFFSCREEN);
        continue;
      }
      sprite.SetDrawableFlag(true);
      sprite.MoveTo(
        Math.floor(this.toLayerX(ball.x - BALL_FRAME_SIZE / 2)),
        Math.floor(this.toLayerY(ball.y - BALL_FRAME_SIZE / 2)),
      );
    }
  }

  /**
   * Cue stick + aim guide, drawn in screen space at the exact aim angle (the
   * old 16-frame sprite quantized the displayed angle to 22.5° steps, so shots
   * visibly left the stick line).
   */
  private renderAim(screen: GameScreen, snapshot: PoolSnapshot): void {
    const cue = snapshot.balls[0];
    if (!cue || cue.pocketed || !snapshot.isTableSettled) return;
    const zoom = this.focusZoom.zoom;
    const dirX = Math.cos(snapshot.aimAngle);
    const dirY = Math.sin(snapshot.aimAngle);

    // Guide dots from the ball edge to the cushion this shot would reach.
    // MAX_INT stands in for "no cushion this way" (axis direction is 0): the
    // other axis is always finite, so Math.min still picks the real limit.
    const play = this.game.getPlayBounds();
    const limitX = dirX > 0
      ? (play.x + play.width - POOL_BALL_RADIUS - cue.x) / dirX
      : dirX < 0 ? (play.x + POOL_BALL_RADIUS - cue.x) / dirX : MAX_INT;
    const limitY = dirY > 0
      ? (play.y + play.height - POOL_BALL_RADIUS - cue.y) / dirY
      : dirY < 0 ? (play.y + POOL_BALL_RADIUS - cue.y) / dirY : MAX_INT;
    const cushionDistance = Math.max(0, Math.min(limitX, limitY));
    const dotSize = Math.max(2, Math.round(2 * zoom));
    for (let t = POOL_BALL_RADIUS + 8; t <= cushionDistance; t += 14) {
      this.drawAimDot(screen, cue.x + dirX * t, cue.y + dirY * t, dotSize, 0xffffffb4);
    }

    // Stick behind the ball: dense squares tapering from butt to tip.
    const tipDistance = POOL_BALL_RADIUS + 10;
    const buttDistance = tipDistance + 110;
    for (let t = buttDistance; t >= tipDistance; t -= 2) {
      const taper = (t - tipDistance) / (buttDistance - tipDistance);
      const size = Math.max(2, Math.round((2.6 + 1.6 * taper) * zoom));
      const color = t < tipDistance + 7 ? 0xd8ecf4ff : t < tipDistance + 13 ? 0xf1e0c0ff : 0x9a6230ff;
      this.drawAimDot(screen, cue.x - dirX * t, cue.y - dirY * t, size, color);
    }
  }

  private toScreenX(worldX: number): number {
    return (worldX - this.focusZoom.x) * this.focusZoom.zoom;
  }

  private toScreenY(worldY: number): number {
    return (worldY - this.focusZoom.y) * this.focusZoom.zoom;
  }

  private drawAimDot(screen: GameScreen, worldX: number, worldY: number, size: number, color: number): void {
    screen.DrawRect(Math.round(this.toScreenX(worldX) - size / 2), Math.round(this.toScreenY(worldY) - size / 2), size, size, color);
  }

  private toLayerX(worldX: number): number {
    return worldX - this.focusZoom.x + this.context.screenWidth * (this.focusZoom.zoom - 1) / (2 * this.focusZoom.zoom);
  }

  private toLayerY(worldY: number): number {
    return worldY - this.focusZoom.y + this.context.screenHeight * (this.focusZoom.zoom - 1) / (2 * this.focusZoom.zoom);
  }

  private updateCamera(snapshot: PoolSnapshot): void {
    const cue = snapshot.balls[0];
    // While balls roll, frame the whole table; while aiming, follow the cue.
    const followCue = cue && !cue.pocketed && snapshot.isTableSettled;
    const focusX = followCue ? cue.x : POOL_TABLE_RECT.x + POOL_TABLE_RECT.width / 2;
    const focusY = followCue ? cue.y : POOL_TABLE_RECT.y + POOL_TABLE_RECT.height / 2;
    this.focusZoom.focus(focusX, focusY);
  }
}
