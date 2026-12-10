/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import type { SwingTennisCourtSnapshot } from './SwingTennisGame';
import type { SpriteSheetDrawHelper } from '../SpriteSheetDrawHelper';
import type { TennisCameraRig } from './TennisCameraRig';

/**
 * Perspective contract shared with scripts/generate-swing-tennis-court.mjs
 * (which bakes the court background through the same mapping). The ground
 * plane compresses linearly toward the far baseline:
 *
 *   s(y)  = S_FAR + (y - farBaselineY) * (S_NEAR - S_FAR) / (nearBaselineY - farBaselineY)
 *   projX = centerX + (worldX - centerX) * s(y)
 *
 * World y is left unwarped so gameplay positions (hit windows, net, baselines)
 * stay aligned with the visuals; sprites scale by s(y) for depth.
 */
const S_FAR = 0.62;
const S_NEAR = 1.0;
/** World-z to screen-y conversion for airborne objects, before depth scale. */
const BALL_HEIGHT_TO_Y = 0.42;
/** World-z of the net tape. */
const NET_TOP_Z = 78;
/** Net posts sit just outside the doubles sidelines (court half-width 450). */
const NET_HALF_WIDTH = 466;

const NET_TAPE_COLOR = 0xf1f5f9ff;
const NET_MESH_COLOR = 0x47556999;
const NET_STRAP_COLOR = 0xf8fafc55;
const NET_POST_COLOR = 0x1f2937ff;
const FALLBACK_SURROUND = 0x1b5e40ff;
const FALLBACK_COURT = 0x2e7fc0ff;

export class TennisCourtView {
  readonly centerX: number;
  readonly netY: number;
  private readonly farY: number;
  private readonly scaleSlope: number;

  constructor(
    court: SwingTennisCourtSnapshot,
    readonly worldWidth: number,
    readonly worldHeight: number,
  ) {
    this.centerX = court.x + court.width / 2;
    this.netY = court.netY;
    this.farY = court.farBaselineY;
    this.scaleSlope = (S_NEAR - S_FAR) / (court.nearBaselineY - court.farBaselineY);
  }

  /** Depth scale of the ground plane at world y. @hotPath */
  scaleAt(y: number): number {
    return S_FAR + (y - this.farY) * this.scaleSlope;
  }

  /** Projected world x (perspective squeeze toward the center line). @hotPath */
  projectX(x: number, y: number): number {
    return this.centerX + (x - this.centerX) * this.scaleAt(y);
  }

  /** Screen-y lift for an object at height z above ground depth y. @hotPath */
  heightOffset(z: number, y: number): number {
    return z * BALL_HEIGHT_TO_Y * this.scaleAt(y);
  }

  drawBackground(screen: GameScreen, sprites: SpriteSheetDrawHelper, uri: string, camera: TennisCameraRig): void {
    const zoom = camera.zoom;
    const drewBitmap = sprites.drawBitmap(
      screen,
      uri,
      -camera.x * zoom,
      -camera.y * zoom,
      this.worldWidth * zoom,
      this.worldHeight * zoom,
    );
    if (!drewBitmap) {
      // Asset still streaming in: flat stand-in so the game stays readable.
      screen.Clear(FALLBACK_SURROUND);
      const farHalf = 450 * this.scaleAt(this.farY);
      const left = (this.centerX - farHalf - camera.x) * zoom;
      const top = (this.farY - camera.y) * zoom;
      screen.DrawRect(
        Math.round(left),
        Math.round(top),
        Math.round(farHalf * 2 * zoom),
        Math.round((this.worldHeight - this.farY - 118) * zoom),
        FALLBACK_COURT,
      );
    }
  }

  /** Net drawn as a vertical plane standing on the ground at netY. */
  drawNet(screen: GameScreen, camera: TennisCameraRig): void {
    const zoom = camera.zoom;
    const s = this.scaleAt(this.netY);
    const halfWidth = NET_HALF_WIDTH * s;
    const left = (this.centerX - halfWidth - camera.x) * zoom;
    const width = halfWidth * 2 * zoom;
    const netHeight = NET_TOP_Z * BALL_HEIGHT_TO_Y * s * zoom;
    const groundY = (this.netY - camera.y) * zoom;
    const topY = groundY - netHeight;
    const tapeHeight = Math.max(2, netHeight * 0.14);
    screen.DrawRect(Math.round(left), Math.round(topY + tapeHeight), Math.round(width), Math.round(netHeight - tapeHeight), NET_MESH_COLOR);
    screen.DrawRect(Math.round(left), Math.round(topY), Math.round(width), Math.round(tapeHeight), NET_TAPE_COLOR);
    // Vertical straps give the mesh some texture without a sprite.
    const strapCount = 22;
    const strapStep = width / strapCount;
    const strapWidth = Math.max(1, zoom * 1.6);
    for (let i = 1; i < strapCount; i++) {
      screen.DrawRect(Math.round(left + i * strapStep), Math.round(topY + tapeHeight), Math.round(strapWidth), Math.round(netHeight - tapeHeight), NET_STRAP_COLOR);
    }
    // Center strap.
    screen.DrawRect(Math.round(left + width / 2 - strapWidth), Math.round(topY), Math.round(strapWidth * 2), Math.round(netHeight), NET_TAPE_COLOR);
    // Posts.
    const postWidth = Math.max(2, 7 * s * zoom);
    const postHeight = netHeight * 1.12;
    screen.DrawRect(Math.round(left - postWidth / 2), Math.round(groundY - postHeight), Math.round(postWidth), Math.round(postHeight), NET_POST_COLOR);
    screen.DrawRect(Math.round(left + width - postWidth / 2), Math.round(groundY - postHeight), Math.round(postWidth), Math.round(postHeight), NET_POST_COLOR);
  }
}
