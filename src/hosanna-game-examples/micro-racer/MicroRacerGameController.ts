/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { GameBitmapCache } from '@hs-src/hosanna-game/assets/GameBitmapCache';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameBitmapSource, GameController, GameRegionSource, GameScreen, GameSpriteHandle } from '@hs-src/hosanna-game/core/types';
import {
  MICRO_RACER_TILE_SIZE,
  MICRO_RACER_LEVEL_HEIGHT,
  MICRO_RACER_LEVEL_WIDTH,
  MicroRacerGame,
  MicroRacerInputState,
  MicroRacerSound,
  MicroRacerTileSnapshot,
  MicroRacerTile,
} from './MicroRacerGame';
import type { SpriteFrame } from '@hs-src/hosanna-game/sprite/Sprite';
import { resolveGameAssetUri } from '../assetBundles';
import { GameDrawHelpers, wasPressed } from '../GameDrawHelpers';
import { SpriteSheetDrawHelper } from '../SpriteSheetDrawHelper';
import type { GameExampleContext } from '../types';

const TILE_COLORS: Record<MicroRacerTile, number> = {
  grass: 0x3f9b48ff,
  road: 0x545b66ff,
  curb: 0xd7dde8ff,
  wall: 0x1f2937ff,
  tunnel: 0x1a1f2eff,
  ramp: 0xff8a1fff,
  start: 0xf8fafcff,
};

const SOUND_VOLUME: Record<MicroRacerSound, number> = {
  missile: 0.28,
  hit: 0.42,
  bump: 0.34,
  ramp: 0.36,
  lap: 0.48,
};

const CAR_SPRITE_URI = 'pkg:/asset-bundles/micro-racer/images/cars-15deg.png';
const TILE_SPRITE_URI = 'pkg:/asset-bundles/micro-racer/images/track-tiles.png';
// Pre-baked track art (scripts/generate-micro-racer-track-art.mjs) — the full
// world image split into a grid of chunks, composed into the offscreen track
// surface instead of per-kind tile stamps. The tile strip remains the fallback.
const BAKED_CHUNK_COLS = 4;
const BAKED_CHUNK_ROWS = 3;
// ~10s at 60fps: how long to wait for chunk bitmaps before locking in the
// tile-strip surface instead (also bounds per-frame file-open retries).
const BAKED_CHUNK_ATTEMPT_LIMIT = 600;
const BAKED_TRACK_URIS: string[] = [];
for (let chunkRow = 0; chunkRow < BAKED_CHUNK_ROWS; chunkRow++) {
  for (let chunkCol = 0; chunkCol < BAKED_CHUNK_COLS; chunkCol++) {
    BAKED_TRACK_URIS.push(`pkg:/asset-bundles/micro-racer/images/track-baked-r${chunkRow}c${chunkCol}.png`);
  }
}
const CAR_FRAME_SIZE = 64;
const CAR_FRAME_COUNT = 24;
const CAR_VARIANT_ROW: Record<string, number> = {
  '#ef4444': 0,
  '#facc15': 1,
  '#38bdf8': 2,
  '#a78bfa': 3,
};
const TILE_FRAME_INDEX: Record<MicroRacerTile, number> = {
  grass: 0,
  road: 1,
  curb: 2,
  wall: 3,
  tunnel: 4,
  ramp: 5,
  start: 6,
};
const OFFSCREEN = -10000;
const DRAW_HUD = true;
const DRAW_TRACK = true;

export class MicroRacerGameController implements GameController {
  private zoom = 1;
  private userZoom = 1;
  private zoomHeld = 0;
  private readonly worldWidth = MICRO_RACER_LEVEL_WIDTH * MICRO_RACER_TILE_SIZE;
  private readonly worldHeight = MICRO_RACER_LEVEL_HEIGHT * MICRO_RACER_TILE_SIZE;
  private backdropTile?: ReturnType<MicroRacerGameController['createSurface']>;
  private cloudSmall?: ReturnType<MicroRacerGameController['createSurface']>;
  private cloudLarge?: ReturnType<MicroRacerGameController['createSurface']>;
  private birdFrameA?: ReturnType<MicroRacerGameController['createSurface']>;
  private birdFrameB?: ReturnType<MicroRacerGameController['createSurface']>;
  private readonly skyThings: Array<{ x: number; y: number; vx: number; kind: 'cloudS' | 'cloudL' | 'bird' }> = [];
  private birdFlapElapsed = 0;
  private birdFlapFrame = 0;
  private readonly game = new MicroRacerGame();
  private readonly draw = new GameDrawHelpers();
  private readonly sprites = new SpriteSheetDrawHelper();
  private readonly trackBitmap: MicroRacerTrackBitmapRenderer;
  private readonly trackTiles = new MicroRacerTrackTileSpritePool();
  private readonly carSpriteUri: string;
  private readonly tileSpriteUri: string;
  private readonly input: MicroRacerInputState = {
    left: false,
    right: false,
    speedUp: false,
    speedDown: false,
    fire: false,
    restart: false,
  };
  private latestSnapshot: ReturnType<MicroRacerGame['getRenderSnapshot']>;
  private readonly carFrames: SpriteFrame[][] = [];
  private readonly tileFrames: Partial<Record<MicroRacerTile, SpriteFrame>> = {};
  private fpsElapsedMs = 0;
  private frameCount = 0;
  private lastRenderedTiles = 0;

  constructor(private readonly context: GameExampleContext) {
    this.carSpriteUri = resolveGameAssetUri(context, CAR_SPRITE_URI);
    this.tileSpriteUri = resolveGameAssetUri(context, TILE_SPRITE_URI);
    this.trackBitmap = new MicroRacerTrackBitmapRenderer(
      this.game.getStaticTrackTiles(),
      BAKED_TRACK_URIS.map((uri) => resolveGameAssetUri(context, uri)),
    );
    this.latestSnapshot = this.game.getRenderSnapshot(context.targetProfile, !this.trackBitmap.isReady());
  }

  update(deltaMs: number, inputs: GameInput[]): void {
    for (const input of inputs) {
      if (input.isButton('back') && !input.release) {
        this.context.navigateToMenu();
        return;
      }
      if (input.isButton('left')) this.input.left = !input.release;
      if (input.isButton('right')) this.input.right = !input.release;
    }
    this.input.speedUp = wasPressed(inputs, 'up');
    this.input.speedDown = wasPressed(inputs, 'down');
    this.input.fire = wasPressed(inputs, 'ok');
    this.input.restart = wasPressed(inputs, 'play');
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (input.isButton('fastForward')) {
        this.zoomHeld = input.release ? 0 : 1;
      } else if (input.isButton('rewind')) {
        this.zoomHeld = input.release ? 0 : -1;
      }
    }
    if (this.zoomHeld !== 0) {
      // Smooth held zoom adjusts the user's base preference (collider-rig idiom).
      this.userZoom = this.userZoom * (1 + this.zoomHeld * 0.9 * (deltaMs / 1000));
      this.userZoom = Math.min(2, Math.max(0.5, this.userZoom));
    }
    // Speed-coupled zoom: widen the view as the car goes faster (0..440),
    // easing toward the target so gear changes feel smooth.
    const speedFactor = 1.12 - 0.4 * Math.min(1, this.latestSnapshot.player.speed / 440);
    const zoomTarget = this.userZoom * speedFactor;
    this.zoom += (zoomTarget - this.zoom) * Math.min(1, deltaMs * 0.004);
    // sky layer motion (fixed pool, mutation only)
    this.birdFlapElapsed += deltaMs;
    if (this.birdFlapElapsed >= 160) {
      this.birdFlapElapsed = 0;
      this.birdFlapFrame = this.birdFlapFrame === 0 ? 1 : 0;
    }
    for (let i = 0; i < this.skyThings.length; i++) {
      const thing = this.skyThings[i];
      thing.x += thing.vx * (deltaMs / 1000);
      if (this.worldWidth > 0 && thing.x > this.worldWidth + 200) {
        thing.x = -200;
      }
    }
    // Tiles are only materialized while the baked track surface is still
    // composing (chunk-loading window): the per-tile fallback paths in
    // render() need them then, and stop costing anything once it's ready.
    this.latestSnapshot = this.game.tick(deltaMs, this.input, this.context.targetProfile, !this.trackBitmap.isReady());
    this.playSoundEvents(this.latestSnapshot.soundEvents);
    this.input.speedUp = false;
    this.input.speedDown = false;
    this.input.fire = false;
    this.input.restart = false;
    this.updateStats(deltaMs);
  }

  render(screen: GameScreen): void {
    const snapshot = this.latestSnapshot;
    const fitScale = Math.min(this.context.screenWidth / snapshot.viewportWidth, this.context.screenHeight / snapshot.viewportHeight);
    // Zooming out farther than the world extent would force the cached track
    // viewport to clamp while entities use the unclamped camera — the layers
    // desync (cars 'collide' with walls that are elsewhere) and past the
    // bitmap size the region fails entirely. worldWidth/Height are the full
    // level grid (incl. grass), so the visible area always fits the same
    // bounds the camera and cached track use; guard the divide against a
    // degenerate zero-size world.
    let minZoom = 0.4;
    if (this.worldWidth > 0 && this.worldHeight > 0) {
      minZoom = Math.max(
        this.context.screenWidth / (fitScale * this.worldWidth),
        this.context.screenHeight / (fitScale * this.worldHeight),
        0.4
      );
    }
    if (this.zoom < minZoom) this.zoom = minZoom;
    const scale = fitScale * this.zoom;
    const visibleWidth = this.context.screenWidth / scale;
    const visibleHeight = this.context.screenHeight / scale;
    let cameraX = snapshot.cameraX + (snapshot.viewportWidth - visibleWidth) / 2;
    let cameraY = snapshot.cameraY + (snapshot.viewportHeight - visibleHeight) / 2;
    cameraX = Math.max(0, Math.min(cameraX, this.worldWidth - visibleWidth));
    cameraY = Math.max(0, Math.min(cameraY, this.worldHeight - visibleHeight));
    screen.Clear(0x2f7d39ff);
    this.drawBackdrop(screen, cameraX, cameraY, scale);

    const didDrawTrackBitmap = DRAW_TRACK && this.trackBitmap.draw(
      screen,
      this.tileSpriteUri,
      cameraX,
      cameraY,
      visibleWidth,
      visibleHeight,
      scale,
    );
    const didDrawTrackSprites = didDrawTrackBitmap || (DRAW_TRACK && this.drawTrackLayer(screen, snapshot.tiles, cameraX, cameraY, scale));
    this.lastRenderedTiles = 0;
    if (didDrawTrackBitmap) {
      this.lastRenderedTiles = this.trackBitmap.getLastRenderedTiles();
    } else if (DRAW_TRACK && !didDrawTrackSprites) {
      for (const tile of snapshot.tiles) {
        if (tile.kind !== 'grass') {
          this.drawTrackTile(screen, tile, (tile.x - cameraX) * scale, (tile.y - cameraY) * scale, MICRO_RACER_TILE_SIZE * scale);
          this.lastRenderedTiles++;
        }
      }
    } else {
      this.lastRenderedTiles = this.trackTiles.getLastRenderedTiles();
    }

    for (const rival of snapshot.rivals) {
      if (rival.isActive && !rival.isInTunnel && this.isVisible(rival.x, rival.y, rival.width, rival.height, cameraX, cameraY, visibleWidth, visibleHeight)) {
        this.drawCarSprite(screen, rival.x, rival.y, rival.width, rival.height, rival.angleDeg, rival.color, cameraX, cameraY, scale);
      }
    }

    for (const missile of snapshot.missiles) {
      if (missile.isActive && this.isVisible(missile.x, missile.y, missile.width, missile.height, cameraX, cameraY, visibleWidth, visibleHeight)) {
        this.drawMissile(screen, missile.x, missile.y, missile.width, missile.height, missile.angleDeg, cameraX, cameraY, scale);
      }
    }

    if (!snapshot.player.isInTunnel) {
      const lift = snapshot.player.isAirborne ? Math.sin(snapshot.player.jumpProgress * Math.PI) * 32 : 0;
      this.drawCarSprite(
        screen,
        snapshot.player.x,
        snapshot.player.y - lift,
        snapshot.player.width,
        snapshot.player.height,
        snapshot.player.angleDeg,
        '#ef4444',
        cameraX,
        cameraY,
        scale,
      );
      if (snapshot.player.isAirborne) {
        this.draw.rect(screen, (snapshot.player.x - cameraX + 8) * scale, (snapshot.player.y - cameraY + snapshot.player.height + 8) * scale, (snapshot.player.width - 16) * scale, 5 * scale, 0x11111166);
      }
    }

    this.drawSkyLayer(screen, cameraX, cameraY, scale);

    if (DRAW_HUD) {
      this.drawHud(screen, snapshot.player.speed, snapshot.player.speedLevel, snapshot.score, snapshot.lap, snapshot.message);
    }
  }

  private drawTrackTile(screen: GameScreen, tile: MicroRacerTileSnapshot, x: number, y: number, size: number): void {
    const kind = tile.kind;
    const frame = this.getTileFrame(kind);
    if (!this.sprites.drawFrame(screen, this.tileSpriteUri, frame, x, y, size + 1, size + 1)) {
      this.drawFallbackTrackTile(screen, kind, x, y, size);
    }
    if (kind === 'road' || kind === 'start') {
      this.drawRoadMarkings(screen, tile, x, y, size);
    } else if (kind === 'tunnel') {
      this.drawTunnelMouth(screen, tile, x, y, size);
    } else if (kind === 'ramp') {
      this.drawRampDirection(screen, tile, x, y, size);
    }
  }

  private drawFallbackTrackTile(screen: GameScreen, kind: MicroRacerTile, x: number, y: number, size: number): void {
    this.draw.rect(screen, x, y, size + 1, size + 1, TILE_COLORS[kind]);
    if (kind === 'road') {
      this.draw.rect(screen, x + size * 0.42, y, size * 0.16, size, 0xf8fafc22);
    } else if (kind === 'curb') {
      this.draw.rect(screen, x, y, size, size * 0.5, 0xdc2626ff);
    } else if (kind === 'tunnel') {
      this.draw.rect(screen, x, y, size, size * 0.2, 0x0f172aff);
      this.draw.rect(screen, x, y + size * 0.8, size, size * 0.2, 0x0f172aff);
    } else if (kind === 'ramp') {
      this.draw.rect(screen, x + size * 0.12, y + size * 0.18, size * 0.76, size * 0.18, 0xffd166ff);
      this.draw.rect(screen, x + size * 0.22, y + size * 0.58, size * 0.56, size * 0.14, 0x7c2d12ff);
    } else if (kind === 'start') {
      this.draw.rect(screen, x, y, size * 0.25, size * 0.25, 0x111827ff);
      this.draw.rect(screen, x + size * 0.5, y, size * 0.25, size * 0.25, 0x111827ff);
      this.draw.rect(screen, x + size * 0.25, y + size * 0.25, size * 0.25, size * 0.25, 0x111827ff);
      this.draw.rect(screen, x + size * 0.75, y + size * 0.25, size * 0.25, size * 0.25, 0x111827ff);
    } else if (kind === 'wall') {
      this.draw.rect(screen, x + size * 0.1, y + size * 0.1, size * 0.8, size * 0.8, 0x111827ff);
    }
  }

  private drawRoadMarkings(screen: GameScreen, tile: MicroRacerTileSnapshot, x: number, y: number, size: number): void {
    const center = size * 0.5;
    const stripe = size * 0.08;
    if (tile.connectsLeft) {
      this.draw.rect(screen, x, y + center - stripe / 2, size * 0.42, stripe, 0xf8fafc66);
    }
    if (tile.connectsRight) {
      this.draw.rect(screen, x + size * 0.58, y + center - stripe / 2, size * 0.42, stripe, 0xf8fafc66);
    }
    if (tile.connectsUp) {
      this.draw.rect(screen, x + center - stripe / 2, y, stripe, size * 0.42, 0xf8fafc66);
    }
    if (tile.connectsDown) {
      this.draw.rect(screen, x + center - stripe / 2, y + size * 0.58, stripe, size * 0.42, 0xf8fafc66);
    }
  }

  private drawTunnelMouth(screen: GameScreen, tile: MicroRacerTileSnapshot, x: number, y: number, size: number): void {
    if (!tile.connectsLeft) {
      this.draw.rect(screen, x, y, size * 0.1, size, 0x0f172aff);
    }
    if (!tile.connectsRight) {
      this.draw.rect(screen, x + size * 0.9, y, size * 0.1, size, 0x0f172aff);
    }
    if (!tile.connectsUp) {
      this.draw.rect(screen, x, y, size, size * 0.1, 0x0f172aff);
    }
    if (!tile.connectsDown) {
      this.draw.rect(screen, x, y + size * 0.9, size, size * 0.1, 0x0f172aff);
    }
  }

  private drawRampDirection(screen: GameScreen, tile: MicroRacerTileSnapshot, x: number, y: number, size: number): void {
    if (tile.connectsLeft || tile.connectsRight) {
      this.draw.rect(screen, x + size * 0.2, y + size * 0.46, size * 0.6, size * 0.08, 0xfff7adff);
    } else if (tile.connectsUp || tile.connectsDown) {
      this.draw.rect(screen, x + size * 0.46, y + size * 0.2, size * 0.08, size * 0.6, 0xfff7adff);
    }
  }

  private drawCarSprite(
    screen: GameScreen,
    worldX: number,
    worldY: number,
    width: number,
    height: number,
    angleDeg: number,
    color: string,
    cameraX: number,
    cameraY: number,
    scale: number,
  ): void {
    const frame = this.getCarFrame(angleDeg, color);
    const drawSize = Math.max(width, height) * 1.42;
    const x = (worldX + width / 2 - cameraX) * scale - drawSize * scale / 2;
    const y = (worldY + height / 2 - cameraY) * scale - drawSize * scale / 2;
    if (!this.sprites.drawFrame(screen, this.carSpriteUri, frame, x, y, drawSize * scale, drawSize * scale)) {
      this.draw.rect(screen, (worldX - cameraX) * scale, (worldY - cameraY) * scale, width * scale, height * scale, this.draw.color(color));
    }
  }

  private drawMissile(screen: GameScreen, worldX: number, worldY: number, width: number, height: number, angleDeg: number, cameraX: number, cameraY: number, scale: number): void {
    const x = (worldX - cameraX) * scale;
    const y = (worldY - cameraY) * scale;
    const horizontal = angleDeg < 45 || angleDeg > 315 || (angleDeg > 135 && angleDeg < 225);
    this.draw.rect(screen, x, y, (horizontal ? width : height) * scale, (horizontal ? height : width) * scale, 0xfff7adff);
  }

  private createSurface(width: number, height: number) {
    return CreateObject<GameBitmapSource & {
      Clear(color?: number): void;
      DrawRect(x: number, y: number, width: number, height: number, color: number): boolean;
    }>('roBitmap', { width, height, AlphaEnable: true } as unknown as string);
  }

  /** Build-once 256px meadow tile: darker green field with bush/flower dots. */
  private ensureBackdrop() {
    if (this.backdropTile) {
      return this.backdropTile;
    }
    const tile = this.createSurface(256, 256);
    if (!tile) {
      return undefined;
    }
    tile.Clear(0x2e6e3aff);
    // inline LCG (no closure: bare-local captures are transpiler-fragile)
    let seed = 7;
    for (let i = 0; i < 26; i++) {
      seed = (seed * 16807 + 12345) % 2147483647;
      const bx = seed % 244;
      seed = (seed * 16807 + 12345) % 2147483647;
      const by = seed % 244;
      seed = (seed * 16807 + 12345) % 2147483647;
      const size = 6 + (seed % 14);
      tile.DrawRect(bx, by, size, size, 0x256330ff);
      tile.DrawRect(bx + 2, by + 2, Math.max(2, size - 6), Math.max(2, size - 6), 0x2f7d39ff);
    }
    for (let i = 0; i < 8; i++) {
      seed = (seed * 16807 + 12345) % 2147483647;
      const fx = seed % 252;
      seed = (seed * 16807 + 12345) % 2147483647;
      tile.DrawRect(fx, seed % 252, 3, 3, 0xfacc15aa);
    }
    this.backdropTile = tile;
    return tile;
  }

  /** @hotPath — tiled parallax backdrop blit; must not allocate. */
  private drawBackdrop(screen: GameScreen, cameraX: number, cameraY: number, scale: number): void {
    const tile = this.ensureBackdrop();
    if (!tile) {
      this.draw.rect(screen, 0, 0, this.context.screenWidth, this.context.screenHeight, 0x348640ff);
      return;
    }
    const tileSize = 256;
    let offsetX = -((cameraX * 0.5 * scale) % tileSize);
    let offsetY = -((cameraY * 0.5 * scale) % tileSize);
    if (offsetX > 0) offsetX -= tileSize;
    if (offsetY > 0) offsetY -= tileSize;
    for (let y = offsetY; y < this.context.screenHeight; y += tileSize) {
      for (let x = offsetX; x < this.context.screenWidth; x += tileSize) {
        screen.DrawObject(x, y, tile);
      }
    }
  }

  private ensureSkyLayer(): boolean {
    if (this.cloudSmall && this.cloudLarge && this.birdFrameA && this.birdFrameB) {
      return true;
    }
    const small = this.createSurface(96, 40);
    const large = this.createSurface(160, 56);
    const flapA = this.createSurface(26, 12);
    const flapB = this.createSurface(26, 12);
    if (!small || !large || !flapA || !flapB) {
      return false;
    }
    small.Clear(0x00000000);
    small.DrawRect(12, 14, 72, 16, 0xffffffd0);
    small.DrawRect(24, 6, 40, 14, 0xffffffd9);
    small.DrawRect(4, 20, 88, 10, 0xffffffb8);
    large.Clear(0x00000000);
    large.DrawRect(18, 20, 124, 22, 0xffffffd0);
    large.DrawRect(40, 8, 64, 18, 0xffffffd9);
    large.DrawRect(6, 30, 148, 14, 0xffffffb8);
    flapA.Clear(0x00000000);
    flapA.DrawRect(0, 0, 10, 3, 0x1f2937ff);
    flapA.DrawRect(16, 0, 10, 3, 0x1f2937ff);
    flapA.DrawRect(10, 3, 6, 3, 0x1f2937ff);
    flapB.Clear(0x00000000);
    flapB.DrawRect(2, 5, 9, 3, 0x1f2937ff);
    flapB.DrawRect(15, 5, 9, 3, 0x1f2937ff);
    flapB.DrawRect(10, 3, 6, 3, 0x1f2937ff);
    this.cloudSmall = small;
    this.cloudLarge = large;
    this.birdFrameA = flapA;
    this.birdFrameB = flapB;
    if (this.skyThings.length === 0 && this.worldWidth > 0) {
      let seed = 21;
      for (let i = 0; i < 13; i++) {
        seed = (seed * 16807 + 12345) % 2147483647;
        const px = (seed % 1000) / 1000 * this.worldWidth;
        seed = (seed * 16807 + 12345) % 2147483647;
        const py = (seed % 1000) / 1000 * this.worldHeight;
        seed = (seed * 16807 + 12345) % 2147483647;
        if (i < 7) {
          this.skyThings.push({ x: px, y: py, vx: 6 + (seed % 8), kind: i % 3 === 0 ? 'cloudL' : 'cloudS' });
        } else {
          this.skyThings.push({ x: px, y: py, vx: 26 + (seed % 22), kind: 'bird' });
        }
      }
    }
    return true;
  }

  /** @hotPath — clouds and birds above the track; must not allocate. */
  private drawSkyLayer(screen: GameScreen, cameraX: number, cameraY: number, scale: number): void {
    if (!this.ensureSkyLayer()) {
      return;
    }
    for (let i = 0; i < this.skyThings.length; i++) {
      const thing = this.skyThings[i];
      const sx = (thing.x - cameraX) * scale;
      const sy = (thing.y - cameraY) * scale;
      if (sx < -200 || sy < -100 || sx > this.context.screenWidth + 200 || sy > this.context.screenHeight + 100) {
        continue;
      }
      let source = this.cloudSmall;
      if (thing.kind === 'cloudL') {
        source = this.cloudLarge;
      } else if (thing.kind === 'bird') {
        source = this.birdFlapFrame === 0 ? this.birdFrameA : this.birdFrameB;
      }
      if (source) {
        screen.DrawScaledObject(sx, sy, scale, scale, source);
      }
    }
  }

  private drawHud(screen: GameScreen, speed: number, speedLevel: number, score: number, lap: number, message: string): void {
    this.draw.rect(screen, 0, 0, this.context.screenWidth, 112, 0x11182799);
    this.draw.text(screen, 'Micro Racer', 32, 34, 0xffffffff, this.draw.titleFont);
    this.draw.text(screen, `Speed ${Math.round(speed)}  Gear ${speedLevel}  Lap ${lap}  Score ${score}`, 32, 76, 0xdbeafeff);
    this.draw.text(screen, message || 'Up/down set speed. Left/right rotate. OK fires missile.', 32, this.context.screenHeight - 34, 0xffffffff, this.draw.smallFont);
  }

  private playSoundEvents(events: MicroRacerSound[]): void {
    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      this.context.audioManager.playSfx(`micro-racer.${event}`, SOUND_VOLUME[event], i % 2);
    }
  }

  /** Frame rects are interned per row/column — no per-car per-frame objects. */
  private getCarFrame(angleDeg: number, color: string): SpriteFrame {
    const normalized = ((angleDeg % 360) + 360) % 360;
    const column = Math.round(normalized / 15) % CAR_FRAME_COUNT;
    const row = CAR_VARIANT_ROW[color] ?? 0;
    let rowFrames = this.carFrames[row];
    if (!rowFrames) {
      rowFrames = [];
      this.carFrames[row] = rowFrames;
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

  private getTileFrame(kind: MicroRacerTile): SpriteFrame {
    let frame = this.tileFrames[kind];
    if (!frame) {
      frame = {
        x: TILE_FRAME_INDEX[kind] * MICRO_RACER_TILE_SIZE,
        y: 0,
        width: MICRO_RACER_TILE_SIZE,
        height: MICRO_RACER_TILE_SIZE,
      };
      this.tileFrames[kind] = frame;
    }
    return frame;
  }

  private isVisible(x: number, y: number, width: number, height: number, cameraX: number, cameraY: number, viewportWidth: number, viewportHeight: number): boolean {
    const pad = 96;
    return x + width >= cameraX - pad
      && x <= cameraX + viewportWidth + pad
      && y + height >= cameraY - pad
      && y <= cameraY + viewportHeight + pad;
  }

  private updateStats(deltaMs: number): void {
    this.fpsElapsedMs += deltaMs;
    this.frameCount++;
    if (this.fpsElapsedMs < 1000) {
      return;
    }
    const fps = Math.floor(this.frameCount * 1000 / this.fpsElapsedMs);
    console.info(`[micro-racer] fps: ${fps} tiles: ${this.lastRenderedTiles}/${this.latestSnapshot.tiles.length} sprites: ${this.trackTiles.getPoolSize()} trackBitmap: ${this.trackBitmap.isReady() ? 'on' : 'off'}`);
    this.fpsElapsedMs = 0;
    this.frameCount = 0;
  }

  private drawTrackLayer(screen: GameScreen, tiles: MicroRacerTileSnapshot[], cameraX: number, cameraY: number, scale: number): boolean {
    return this.trackTiles.update(screen, this.tileSpriteUri, tiles, cameraX, cameraY, scale);
  }
}

class MicroRacerTrackBitmapRenderer {
  private readonly bitmapCache = new GameBitmapCache();
  private readonly tiles: MicroRacerTileSnapshot[];
  private readonly chunkUris: string[];
  private chunkAttempts = 0;
  private surface?: GameBitmapSource & {
    Clear(color?: number): void;
    DrawObject(x: number, y: number, source: unknown): boolean;
    DrawRect(x: number, y: number, width: number, height: number, color: number): boolean;
  };
  private lastRenderedTiles = 0;

  constructor(tiles: MicroRacerTileSnapshot[], chunkUris: string[] = []) {
    this.tiles = tiles;
    this.chunkUris = chunkUris;
  }

  draw(
    screen: GameScreen,
    spriteUri: string,
    cameraX: number,
    cameraY: number,
    viewportWidth: number,
    viewportHeight: number,
    scale: number,
  ): boolean {
    if (!this.ensureSurface(spriteUri)) {
      return false;
    }
    if (!this.surface) {
      return false;
    }
    const regionX = Math.max(0, Math.min(Math.floor(cameraX), MICRO_RACER_LEVEL_WIDTH * MICRO_RACER_TILE_SIZE - viewportWidth));
    const regionY = Math.max(0, Math.min(Math.floor(cameraY), MICRO_RACER_LEVEL_HEIGHT * MICRO_RACER_TILE_SIZE - viewportHeight));
    const viewportRegion = createRegion(this.surface, regionX, regionY, Math.ceil(viewportWidth), Math.ceil(viewportHeight));
    screen.DrawScaledObject(0, 0, scale, scale, viewportRegion);
    return true;
  }

  isReady(): boolean {
    return this.surface !== undefined;
  }

  getLastRenderedTiles(): number {
    return this.lastRenderedTiles;
  }

  private ensureSurface(spriteUri: string): boolean {
    if (this.surface) {
      return true;
    }
    if (this.buildFromChunks()) {
      return true;
    }
    if (this.chunkUris.length > 0 && this.chunkAttempts < BAKED_CHUNK_ATTEMPT_LIMIT) {
      // Baked chunks are still loading. Hold off composing the tile-strip
      // surface — it is built exactly once, so building it now would lock in
      // the low-fi look for the session. The per-tile path renders meanwhile.
      return false;
    }
    const sheet = this.bitmapCache.getOrCreate(spriteUri);
    if (!sheet) {
      return false;
    }
    try {
      const worldWidth = MICRO_RACER_LEVEL_WIDTH * MICRO_RACER_TILE_SIZE;
      const worldHeight = MICRO_RACER_LEVEL_HEIGHT * MICRO_RACER_TILE_SIZE;
      const surface = createBitmapSurface(worldWidth, worldHeight, false);
      surface.Clear(0x348640ff);
      surface.DrawRect(0, 0, worldWidth, worldHeight, 0x348640ff);
      for (const tile of this.tiles) {
        const frame = frameForTile(tile.kind);
        const region = createRegion(sheet, frame.x, frame.y, frame.width, frame.height);
        surface.DrawObject(tile.x, tile.y, region);
      }
      this.surface = surface;
      this.lastRenderedTiles = this.tiles.length;
      return true;
    } catch (_error) {
      return false;
    }
  }

  private buildFromChunks(): boolean {
    if (this.chunkUris.length === 0 || this.chunkAttempts >= BAKED_CHUNK_ATTEMPT_LIMIT) {
      return false;
    }
    this.chunkAttempts++;
    const chunks: GameBitmapSource[] = [];
    for (const uri of this.chunkUris) {
      const bitmap = this.bitmapCache.getOrCreate(uri);
      if (!bitmap) {
        return false;
      }
      chunks.push(bitmap);
    }
    try {
      const worldWidth = MICRO_RACER_LEVEL_WIDTH * MICRO_RACER_TILE_SIZE;
      const worldHeight = MICRO_RACER_LEVEL_HEIGHT * MICRO_RACER_TILE_SIZE;
      const chunkWidth = worldWidth / BAKED_CHUNK_COLS;
      const chunkHeight = worldHeight / BAKED_CHUNK_ROWS;
      const surface = createBitmapSurface(worldWidth, worldHeight, false);
      surface.Clear(0x348640ff);
      for (let i = 0; i < chunks.length; i++) {
        const col = i % BAKED_CHUNK_COLS;
        const row = Math.floor(i / BAKED_CHUNK_COLS);
        surface.DrawObject(col * chunkWidth, row * chunkHeight, createRegion(chunks[i], 0, 0, chunkWidth, chunkHeight));
      }
      this.surface = surface;
      this.lastRenderedTiles = this.tiles.length;
      return true;
    } catch (_error) {
      return false;
    }
  }
}

class MicroRacerTrackTileSpritePool {
  private readonly bitmapCache = new GameBitmapCache();
  private readonly regions: Record<string, GameRegionSource> = {};
  /** Pool entries key their region by kind + tileSize as separate scalar
   * fields; string keys only exist in the cold getRegion miss branch. */
  private readonly sprites: Array<{ sprite: GameSpriteHandle; kind: MicroRacerTile; tileSize: number }> = [];
  private lastRenderedTiles = 0;

  update(
    screen: GameScreen,
    spriteUri: string,
    tiles: MicroRacerTileSnapshot[],
    cameraX: number,
    cameraY: number,
    scale: number,
  ): boolean {
    const compositor = screen.GetCompositor?.();
    const sheet = this.bitmapCache.getOrCreate(spriteUri);
    if (!compositor || screen.Present || !sheet) {
      this.hideUnused(0);
      this.lastRenderedTiles = 0;
      return false;
    }
    const tileSize = Math.max(1, Math.ceil(MICRO_RACER_TILE_SIZE * scale));
    let used = 0;
    for (const tile of tiles) {
      if (tile.kind === 'grass') {
        continue;
      }
      const x = Math.round((tile.x - cameraX) * scale);
      const y = Math.round((tile.y - cameraY) * scale);
      let entry = this.sprites[used];
      if (!entry) {
        const region = this.getRegion(sheet, tile.kind, tileSize);
        entry = { sprite: compositor.NewSprite(x, y, region, 0), kind: tile.kind, tileSize };
        this.sprites[used] = entry;
      } else {
        entry.sprite.MoveTo(x, y);
        if (entry.kind !== tile.kind || entry.tileSize !== tileSize) {
          entry.sprite.SetRegion(this.getRegion(sheet, tile.kind, tileSize));
          entry.kind = tile.kind;
          entry.tileSize = tileSize;
        }
        entry.sprite.SetDrawableFlag(true);
      }
      used++;
    }
    this.hideUnused(used);
    this.lastRenderedTiles = used;
    return true;
  }

  getLastRenderedTiles(): number {
    return this.lastRenderedTiles;
  }

  getPoolSize(): number {
    return this.sprites.length;
  }

  private hideUnused(used: number): void {
    for (let i = used; i < this.sprites.length; i++) {
      this.sprites[i].sprite.SetDrawableFlag(false);
      this.sprites[i].sprite.MoveTo(OFFSCREEN, OFFSCREEN);
    }
  }

  private getRegion(sheet: GameBitmapSource, kind: MicroRacerTile, tileSize: number): GameRegionSource {
    const key = `${kind}:${tileSize}`;
    if (!this.regions[key]) {
      const frame = frameForTile(kind);
      const surface = createBitmapSurface(tileSize, tileSize);
      surface.Clear(0x00000000);
      const sourceRegion = createRegion(sheet, frame.x, frame.y, frame.width, frame.height);
      surface.DrawScaledObject(0, 0, tileSize / frame.width, tileSize / frame.height, sourceRegion);
      this.regions[key] = createRegion(surface, 0, 0, tileSize, tileSize);
    }
    return this.regions[key];
  }
}

function frameForTile(kind: MicroRacerTile): SpriteFrame {
  return {
    x: TILE_FRAME_INDEX[kind] * MICRO_RACER_TILE_SIZE,
    y: 0,
    width: MICRO_RACER_TILE_SIZE,
    height: MICRO_RACER_TILE_SIZE,
  };
}

function createBitmapSurface(width: number, height: number, alphaEnabled = true): GameBitmapSource & {
  Clear(color?: number): void;
  DrawObject(x: number, y: number, source: unknown): boolean;
  DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: unknown): boolean;
  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean;
} {
  return CreateObject<GameBitmapSource & {
    Clear(color?: number): void;
    DrawObject(x: number, y: number, source: unknown): boolean;
    DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: unknown): boolean;
    DrawRect(x: number, y: number, width: number, height: number, color: number): boolean;
  }>('roBitmap', { width, height, AlphaEnable: alphaEnabled } as unknown as string);
}

function createRegion(source: GameBitmapSource, x: number, y: number, width: number, height: number): GameRegionSource {
  // @ts-expect-error - Roku accepts roRegion bitmap region args, but the shared global overload is narrower.
  return CreateObject<GameRegionSource>('roRegion', source, x, y, width, height);
}
