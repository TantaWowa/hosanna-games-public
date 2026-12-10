/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import type { SwingTennisPlayerSnapshot, SwingTennisShot } from './SwingTennisGame';
import type { SpriteFrame } from '@hs-src/hosanna-game/sprite/Sprite';
import type { SpriteSheetDrawHelper } from '../SpriteSheetDrawHelper';
import type { TennisCameraRig } from './TennisCameraRig';
import type { TennisCourtView } from './TennisCourtView';

// Sheet layout from scripts/repack-swing-tennis.mjs: 17 frames of 120x128 in
// 6 columns. easyTennis frame semantics (1-based): 1-2 idle, 3-4 slow move,
// 5-8 fast move (ping-pong), 9-11/12-14/15-17 the three hit swings.
const FRAME_WIDTH = 120;
const FRAME_HEIGHT = 128;
const SHEET_COLUMNS = 6;

function frameAt(oneBasedIndex: number): SpriteFrame {
  const i = oneBasedIndex - 1;
  return {
    x: (i % SHEET_COLUMNS) * FRAME_WIDTH,
    y: Math.floor(i / SHEET_COLUMNS) * FRAME_HEIGHT,
    width: FRAME_WIDTH,
    height: FRAME_HEIGHT,
  };
}

// Frame tables are built once at module load; the render path only indexes.
const IDLE_FRAMES = [frameAt(1), frameAt(2)];
const SLOW_FRAMES = [frameAt(3), frameAt(4)];
const FAST_FRAMES = [frameAt(5), frameAt(6), frameAt(7), frameAt(8), frameAt(7), frameAt(6)];
const HIT_FLAT_FRAMES = [frameAt(9), frameAt(10), frameAt(11)];
const HIT_SLICE_FRAMES = [frameAt(12), frameAt(13), frameAt(14)];
const HIT_LOB_FRAMES = [frameAt(15), frameAt(16), frameAt(17)];

/** Mirrors SWING_VISIBLE_MS in SwingTennisGame (swingMs counts down from it). */
const SWING_TOTAL_MS = 210;
/** Sprite height in world units at near-baseline depth (world player is 88). */
const SPRITE_WORLD_HEIGHT = 108;
const SPRITE_ASPECT = FRAME_WIDTH / FRAME_HEIGHT;
/** World px/s thresholds picking the run cycle. */
const FAST_SPEED = 180;
const SLOW_SPEED = 16;
const IDLE_FRAME_MS = 420;
const SLOW_FRAME_MS = 170;
const FAST_FRAME_MS = 90;
const SHADOW_COLOR = 0x11111155;
const SERVER_MARKER_COLOR = 0xfff7adcc;
const FALLBACK_BODY_COLOR = 0xef4444ff;

/**
 * Owns one athlete's presentation: run/idle/swing animation state driven by
 * the sim snapshot, and the depth-scaled 2.5D sprite draw. The sim keeps
 * authority over position; this class never feeds anything back.
 */
export class TennisPlayerRig {
  private prevX = -1;
  private animMs = 0;
  private moveSpeed = 0;
  private facingLeft = false;

  constructor(private readonly uri: string) {
  }

  /** @hotPath — advances animation clocks; no allocation (C2). */
  update(deltaMs: number, snap: SwingTennisPlayerSnapshot): void {
    if (this.prevX < 0) {
      this.prevX = snap.x;
    }
    if (deltaMs > 0) {
      const instantSpeed = Math.abs(snap.x - this.prevX) / (deltaMs / 1000);
      this.moveSpeed = this.moveSpeed * 0.8 + instantSpeed * 0.2;
    }
    if (snap.x < this.prevX - 0.5) {
      this.facingLeft = true;
    } else if (snap.x > this.prevX + 0.5) {
      this.facingLeft = false;
    }
    this.prevX = snap.x;
    this.animMs += deltaMs;
  }

  /** @hotPath — one frame lookup + one sprite draw; no allocation (C2). */
  draw(
    screen: GameScreen,
    sprites: SpriteSheetDrawHelper,
    view: TennisCourtView,
    camera: TennisCameraRig,
    snap: SwingTennisPlayerSnapshot,
    lastShot: SwingTennisShot,
  ): void {
    const frame = this.pickFrame(snap, lastShot);
    const zoom = camera.zoom;
    const feetY = snap.y + snap.height;
    const depthScale = view.scaleAt(feetY);
    const drawHeight = SPRITE_WORLD_HEIGHT * depthScale * zoom;
    const drawWidth = drawHeight * SPRITE_ASPECT;
    const centerX = (view.projectX(snap.x + snap.width / 2, feetY) - camera.x) * zoom;
    const groundY = (feetY - camera.y) * zoom;

    const shadowWidth = drawWidth * 0.4;
    screen.DrawRect(
      Math.round(centerX - shadowWidth / 2),
      Math.round(groundY - drawHeight * 0.045),
      Math.round(shadowWidth),
      Math.round(Math.max(3, drawHeight * 0.07)),
      SHADOW_COLOR,
    );

    const drawX = centerX - drawWidth / 2;
    const drawY = groundY - drawHeight;
    const drewSprite = this.facingLeft
      ? sprites.drawFrameFlipped(screen, this.uri, frame, drawX, drawY, drawWidth, drawHeight)
      : sprites.drawFrame(screen, this.uri, frame, drawX, drawY, drawWidth, drawHeight);
    if (!drewSprite) {
      screen.DrawRect(Math.round(centerX - drawWidth * 0.2), Math.round(drawY + drawHeight * 0.2), Math.round(drawWidth * 0.4), Math.round(drawHeight * 0.8), FALLBACK_BODY_COLOR);
    }

    if (snap.isServer) {
      screen.DrawRect(
        Math.round(centerX - drawWidth * 0.12),
        Math.round(drawY - drawHeight * 0.09),
        Math.round(drawWidth * 0.24),
        Math.round(Math.max(2, drawHeight * 0.045)),
        SERVER_MARKER_COLOR,
      );
    }
  }

  private pickFrame(snap: SwingTennisPlayerSnapshot, lastShot: SwingTennisShot): SpriteFrame {
    if (snap.swingMs > 0) {
      const table = lastShot === 'lob' ? HIT_LOB_FRAMES : lastShot === 'slice' || lastShot === 'drop' ? HIT_SLICE_FRAMES : HIT_FLAT_FRAMES;
      const progress = 1 - snap.swingMs / SWING_TOTAL_MS;
      const index = Math.min(table.length - 1, Math.max(0, Math.floor(progress * table.length)));
      return table[index];
    }
    if (this.moveSpeed > FAST_SPEED) {
      return FAST_FRAMES[Math.floor(this.animMs / FAST_FRAME_MS) % FAST_FRAMES.length];
    }
    if (this.moveSpeed > SLOW_SPEED) {
      return SLOW_FRAMES[Math.floor(this.animMs / SLOW_FRAME_MS) % SLOW_FRAMES.length];
    }
    return IDLE_FRAMES[Math.floor(this.animMs / IDLE_FRAME_MS) % IDLE_FRAMES.length];
  }
}
