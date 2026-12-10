/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import type { GameCameraOptions } from '@hs-src/hosanna-game/camera/GameCamera';
import { GameCollisionSystem } from '@hs-src/hosanna-game/collision';
import { Hs2dCachedTextRenderer } from '@hs-src/hosanna-game/core/Hs2dCachedTextRenderer';
import { createGameFont } from '@hs-src/hosanna-game/core/GameFont';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameBitmapSource, GameController, GameRegionSource, GameScreen, GameSpriteHandle } from '@hs-src/hosanna-game/core/types';
import { GameSceneRenderer, HudLayer, SpriteLayer } from '@hs-src/hosanna-game/scene';
import type { GameExampleContext } from '../types';

type DrawableBitmap = GameBitmapSource & {
  Clear(color?: number): void;
  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean;
};

type NativeRegion = GameRegionSource & {
  SetPretranslation(x: number, y: number): void;
};

const MIN_ZOOM = 0.55;
const MAX_ZOOM = 2.35;
const ZOOM_PER_SECOND = 1.5;
const BASE_MOVE_PIXELS_PER_SECOND = 260;
const FAST_MOVE_PIXELS_PER_SECOND = 760;
const LONG_PRESS_RAMP_MS = 900;
const PLAYER_START_X = 220;
const PLAYER_START_Y = 360;

interface ColliderActorOptions {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: number;
  debugColor: number;
  shape: 'circle' | 'rect';
  radius?: number;
  rectWidth?: number;
  rectHeight?: number;
  member: number;
  collidesWith: number;
  zIndex: number;
}

interface ColliderActor {
  id: string;
  x: number;
  y: number;
  sprite: GameSpriteHandle;
  debugSprite: GameSpriteHandle;
  debugOffsetX: number;
  debugOffsetY: number;
}

const TARGET_OPTIONS: ColliderActorOptions[] = [
  {
    id: 'small-circle',
    x: 540,
    y: 250,
    width: 44,
    height: 44,
    color: 0xa78bffff,
    debugColor: 0xc4b5fdff,
    shape: 'circle',
    radius: 18,
    member: 0x02,
    collidesWith: 0x01,
    zIndex: 20,
  },
  {
    id: 'wide-rect',
    x: 820,
    y: 330,
    width: 128,
    height: 64,
    color: 0xf97316ff,
    debugColor: 0xfb7185ff,
    shape: 'rect',
    rectWidth: 104,
    rectHeight: 42,
    member: 0x02,
    collidesWith: 0x01,
    zIndex: 20,
  },
  {
    id: 'large-circle',
    x: 1040,
    y: 500,
    width: 116,
    height: 116,
    color: 0x22c55eff,
    debugColor: 0x86efacff,
    shape: 'circle',
    radius: 48,
    member: 0x02,
    collidesWith: 0x01,
    zIndex: 20,
  },
  {
    id: 'tall-rect',
    x: 600,
    y: 560,
    width: 58,
    height: 126,
    color: 0xfacc15ff,
    debugColor: 0xfef08aff,
    shape: 'rect',
    rectWidth: 38,
    rectHeight: 96,
    member: 0x02,
    collidesWith: 0x01,
    zIndex: 20,
  },
];

export class ColliderRigController implements GameController {
  private readonly scene: GameSceneRenderer;
  private readonly collision = new GameCollisionSystem();
  private readonly text = new Hs2dCachedTextRenderer();
  private readonly titleFont = createGameFont(30, true);
  private readonly bodyFont = createGameFont(19);
  private readonly player: GameSpriteHandle;
  private readonly playerDebug: GameSpriteHandle;
  private readonly targets: ColliderActor[] = [];
  private readonly spriteLayer: SpriteLayer;
  private readonly heldButtons: Record<string, boolean> = {};
  private readonly heldMs: Record<string, number> = {};
  // Reused per-tick camera update options (no object literal in the frame loop).
  private readonly cameraUpdate: GameCameraOptions = { x: 0, y: 0, viewportWidth: 0, viewportHeight: 0, scale: 1 };
  private playerX = PLAYER_START_X;
  private playerY = PLAYER_START_Y;
  private zoom = 1;
  private hitState = 'clear';
  private hitCount = 0;
  // Rebuild-on-change HUD status string (plus a once-per-second refresh for the
  // cumulative checks counter) so no per-frame template literal is built.
  private statusText = '';
  private statusHitState = '';
  private statusHitCount = -1;
  private statusZoom = -1;
  private statusPlayerX = -1;
  private statusPlayerY = -1;
  private statusRefreshMs = 0;

  constructor(private readonly context: GameExampleContext) {
    this.scene = new GameSceneRenderer({
      x: 0,
      y: 0,
      viewportWidth: context.screenWidth,
      viewportHeight: context.screenHeight,
      clearColor: 0x07111fff,
    });
    this.spriteLayer = this.scene.addLayer(new SpriteLayer({
      id: 'colliders',
      width: context.screenWidth,
      height: context.screenHeight,
      clearColor: 0x00000000,
      minScale: MIN_ZOOM,
      maxScale: MAX_ZOOM,
    }));
    this.scene.addLayer(new HudLayer({ target: this }));
    const compositor = this.spriteLayer.getCompositor();
    const playerRegion = createActorRegion(64, 80, 0x38bdf8ff);
    this.collision.configureRegion(playerRegion, { kind: 'circle', x: 0, y: 0, radius: 28 });
    this.player = compositor.NewSprite(this.playerX, this.playerY, playerRegion, 20);
    this.collision.configureSprite(this.player, 0x01, 0x02, { id: 'player' });
    this.playerDebug = compositor.NewSprite(0, 0, createDebugRegion(56, 56, 0x22c55eff), 40);
    for (let i = 0; i < TARGET_OPTIONS.length; i++) {
      this.targets.push(this.createTarget(compositor, TARGET_OPTIONS[i]));
    }
    this.updateSprites();
  }

  update(deltaMs: number, inputs: GameInput[]): void {
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (input.release) {
        this.heldButtons[input.button] = false;
        this.heldMs[input.button] = 0;
        continue;
      }
      if (input.isButton('back')) {
        this.context.navigateToMenu();
        return;
      }
      this.heldButtons[input.button] = true;
      if (input.heldTimeMs > 0) {
        this.heldMs[input.button] = input.heldTimeMs;
      }
      if (input.isButton('ok')) {
        this.playerX = PLAYER_START_X;
        this.playerY = PLAYER_START_Y;
        this.setZoom(1);
      }
    }
    this.tickHeldInputs(deltaMs);
    this.updateSprites();
    // check() returns first hit / undefined without the per-frame [] the engine's
    // checkMultiple(... ?? []) allocates every no-hit frame; only expand to the
    // full hit list (for the count) when a hit actually exists.
    if (this.collision.check(this.player)) {
      this.hitCount = this.collision.checkMultiple(this.player).length;
      this.hitState = 'hit';
    } else {
      this.hitCount = 0;
      this.hitState = 'clear';
    }
    this.refreshStatusText(deltaMs);
  }

  // Rebuild the HUD status string only when a displayed value changed, or once
  // per second so the cumulative checks counter still advances. Keeps the
  // per-frame template literal (and its Hs2dTextCache miss) out of drawHud.
  private refreshStatusText(deltaMs: number): void {
    this.statusRefreshMs += deltaMs;
    const playerX = Math.floor(this.playerX);
    const playerY = Math.floor(this.playerY);
    if (
      this.statusText !== '' &&
      this.statusRefreshMs < 1000 &&
      this.statusHitState === this.hitState &&
      this.statusHitCount === this.hitCount &&
      this.statusZoom === this.zoom &&
      this.statusPlayerX === playerX &&
      this.statusPlayerY === playerY
    ) {
      return;
    }
    this.statusRefreshMs = 0;
    this.statusHitState = this.hitState;
    this.statusHitCount = this.hitCount;
    this.statusZoom = this.zoom;
    this.statusPlayerX = playerX;
    this.statusPlayerY = playerY;
    this.statusText = `state: ${this.hitState}  hits: ${this.hitCount}  zoom: ${this.getZoomText()}x  player: ${playerX},${playerY}  checks: ${this.collision.getCheckCount()}`;
  }

  render(screen: GameScreen): void {
    this.scene.renderFrame(screen);
  }

  drawHud(screen: GameScreen): void {
    const color = this.hitState === 'hit' ? 0xfef08aff : 0x55ff99ff;
    this.text.draw(screen, 'title', 'Collider Rig', 44, 44, 0xffffffff, this.titleFont);
    this.text.draw(screen, 'help', 'Hold arrows to move; long press accelerates. FF/RW changes camera zoom only. OK resets.', 44, 82, 0xcbd5e1ff, this.bodyFont);
    this.text.draw(screen, 'status', this.statusText, 44, 118, color, this.bodyFont);
    this.text.draw(screen, 'api', 'Centered API: MoveTo(center), SetPretranslation(-w/2,-h/2), SetCollisionCircle(0,0,r) or rect(-w/2,-h/2,w,h).', 44, 154, 0x94a3b8ff, this.bodyFont);
  }

  private updateSprites(): void {
    this.playerX = clamp(this.playerX, 96, this.context.screenWidth - 96);
    this.playerY = clamp(this.playerY, 164, this.context.screenHeight - 96);
    this.player.MoveTo(this.playerX, this.playerY);
    this.playerDebug.MoveTo(this.playerX - 28, this.playerY - 28);
    for (let i = 0; i < this.targets.length; i++) {
      const target = this.targets[i];
      target.sprite.MoveTo(target.x, target.y);
      target.debugSprite.MoveTo(target.x + target.debugOffsetX, target.y + target.debugOffsetY);
    }
  }

  private tickHeldInputs(deltaMs: number): void {
    const dt = Math.min(Math.max(deltaMs, 0), 80) / 1000;
    this.accumulateHeld('left', deltaMs);
    this.accumulateHeld('right', deltaMs);
    this.accumulateHeld('up', deltaMs);
    this.accumulateHeld('down', deltaMs);
    this.accumulateHeld('fastForward', deltaMs);
    this.accumulateHeld('rewind', deltaMs);
    const horizontal = (this.isHeld('right') ? 1 : 0) - (this.isHeld('left') ? 1 : 0);
    const vertical = (this.isHeld('down') ? 1 : 0) - (this.isHeld('up') ? 1 : 0);
    const moveSpeed = this.getMoveSpeed();
    this.playerX = this.playerX + horizontal * moveSpeed * dt;
    this.playerY = this.playerY + vertical * moveSpeed * dt;
    const zoomDirection = (this.isHeld('fastForward') ? 1 : 0) - (this.isHeld('rewind') ? 1 : 0);
    if (zoomDirection !== 0) {
      this.setZoom(this.zoom + zoomDirection * ZOOM_PER_SECOND * dt);
    }
  }

  private setZoom(zoom: number): void {
    this.zoom = Math.round(clamp(zoom, MIN_ZOOM, MAX_ZOOM) * 100) / 100;
    this.cameraUpdate.x = this.scene.camera.x;
    this.cameraUpdate.y = this.scene.camera.y;
    this.cameraUpdate.viewportWidth = this.scene.camera.viewportWidth;
    this.cameraUpdate.viewportHeight = this.scene.camera.viewportHeight;
    this.cameraUpdate.scale = this.zoom;
    this.scene.camera.update(this.cameraUpdate);
    this.spriteLayer.setRenderScale(this.zoom);
  }

  private getZoomText(): string {
    return String(this.zoom);
  }

  private createTarget(compositor: ReturnType<SpriteLayer['getCompositor']>, options: ColliderActorOptions): ColliderActor {
    const region = createActorRegion(options.width, options.height, options.color);
    let debugWidth: number;
    let debugHeight: number;
    let debugOffsetX: number;
    let debugOffsetY: number;
    if (options.shape === 'rect') {
      const width = options.rectWidth ?? options.width;
      const height = options.rectHeight ?? options.height;
      debugWidth = width;
      debugHeight = height;
      debugOffsetX = Math.floor(-width / 2);
      debugOffsetY = Math.floor(-height / 2);
      this.collision.configureRegion(region, {
        kind: 'rect',
        x: debugOffsetX,
        y: debugOffsetY,
        width,
        height,
      });
    } else {
      const radius = options.radius ?? Math.floor(Math.min(options.width, options.height) / 2);
      debugWidth = radius * 2;
      debugHeight = radius * 2;
      debugOffsetX = -radius;
      debugOffsetY = -radius;
      this.collision.configureRegion(region, {
        kind: 'circle',
        x: 0,
        y: 0,
        radius,
      });
    }
    const sprite = compositor.NewSprite(options.x, options.y, region, options.zIndex);
    const debugSprite = compositor.NewSprite(options.x + debugOffsetX, options.y + debugOffsetY, createDebugRegion(debugWidth, debugHeight, options.debugColor), 40);
    this.collision.configureSprite(sprite, options.member, options.collidesWith, { id: options.id });
    return {
      id: options.id,
      x: options.x,
      y: options.y,
      sprite,
      debugSprite,
      debugOffsetX,
      debugOffsetY,
    };
  }

  private accumulateHeld(button: string, deltaMs: number): void {
    if (this.isHeld(button)) {
      this.heldMs[button] = (this.heldMs[button] ?? 0) + deltaMs;
    }
  }

  private isHeld(button: string): boolean {
    return this.heldButtons[button] === true;
  }

  private getMoveSpeed(): number {
    const held = Math.max(this.heldMs.left ?? 0, this.heldMs.right ?? 0, this.heldMs.up ?? 0, this.heldMs.down ?? 0);
    const ramp = clamp(held / LONG_PRESS_RAMP_MS, 0, 1);
    return BASE_MOVE_PIXELS_PER_SECOND + (FAST_MOVE_PIXELS_PER_SECOND - BASE_MOVE_PIXELS_PER_SECOND) * ramp;
  }
}

function createActorRegion(width: number, height: number, color: number): GameRegionSource {
  const bitmap = createBitmap(width, height, true);
  bitmap.DrawRect(0, 0, width, height, color);
  bitmap.DrawRect(Math.floor(width * 0.25), Math.floor(height * 0.28), Math.floor(width * 0.5), Math.floor(height * 0.5), 0x020617ff);
  const region = createRegion(bitmap, 0, 0, width, height) as NativeRegion;
  const pretranslation = getCenteredPretranslation(width, height);
  region.SetPretranslation(pretranslation.x, pretranslation.y);
  return region;
}

function createDebugRegion(width: number, height: number, color: number): GameRegionSource {
  const bitmap = createBitmap(width, height, true);
  bitmap.DrawRect(0, 0, width, 3, color);
  bitmap.DrawRect(0, height - 3, width, 3, color);
  bitmap.DrawRect(0, 0, 3, height, color);
  bitmap.DrawRect(width - 3, 0, 3, height, color);
  return createRegion(bitmap, 0, 0, width, height);
}

function createBitmap(width: number, height: number, alphaEnabled: boolean): DrawableBitmap {
  // @ts-expect-error - Roku roBitmap accepts a size/options associative array, and web mirrors that BRS API.
  return CreateObject<DrawableBitmap>('roBitmap', { width, height, AlphaEnable: alphaEnabled });
}

function createRegion(bitmap: GameBitmapSource, x: number, y: number, width: number, height: number): GameRegionSource {
  // @ts-expect-error - Roku roRegion accepts bitmap, x, y, width, height; web mirrors that BRS API.
  return CreateObject<GameRegionSource>('roRegion', bitmap, x, y, width, height);
}

function getCenteredPretranslation(width: number, height: number): { x: number; y: number } {
  return {
    x: -Math.floor(width / 2),
    y: -Math.floor(height / 2),
  };
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}
