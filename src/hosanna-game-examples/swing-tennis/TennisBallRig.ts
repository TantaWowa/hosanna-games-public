/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import type { SwingTennisBallSnapshot } from './SwingTennisGame';
import type { SpriteFrame } from '@hs-src/hosanna-game/sprite/Sprite';
import type { SpriteSheetDrawHelper } from '../SpriteSheetDrawHelper';
import type { TennisCameraRig } from './TennisCameraRig';
import type { TennisCourtView } from './TennisCourtView';

// Frame rects on tennis-ball.png (built by scripts/repack-swing-tennis.mjs).
const BALL_FRAME: SpriteFrame = { x: 0, y: 0, width: 27, height: 27 };
const SHADOW_FRAME: SpriteFrame = { x: 27, y: 0, width: 27, height: 27 };

/** Ball diameter in world units at near-baseline depth. */
const BALL_WORLD_SIZE = 24;
const FALLBACK_BALL_COLOR = 0xd9f99dff;
const FALLBACK_SHADOW_COLOR = 0x11111166;

/**
 * Projects the sim's (x, y, z) ball through the 2.5D court view: shadow stays
 * on the ground plane at (x, y) while the ball lifts by the depth-scaled
 * height offset, both shrinking with distance.
 */
export class TennisBallRig {
  constructor(private readonly uri: string) {
  }

  /** @hotPath — draws shadow then ball; no allocation (C2). */
  draw(screen: GameScreen, sprites: SpriteSheetDrawHelper, view: TennisCourtView, camera: TennisCameraRig, ball: SwingTennisBallSnapshot): void {
    if (!ball.isActive) {
      return;
    }
    const zoom = camera.zoom;
    const depthScale = view.scaleAt(ball.y);
    const size = Math.max(7, BALL_WORLD_SIZE * depthScale * zoom);
    const groundX = (view.projectX(ball.x, ball.y) - camera.x) * zoom;
    const groundY = (ball.y - camera.y) * zoom;

    const shadowSize = size * ball.shadowScale;
    const shadowX = groundX - shadowSize / 2;
    const shadowY = groundY - shadowSize * 0.2;
    if (!sprites.drawFrame(screen, this.uri, SHADOW_FRAME, shadowX, shadowY, shadowSize, shadowSize * 0.42)) {
      screen.DrawRect(Math.round(shadowX), Math.round(shadowY), Math.round(shadowSize), Math.round(Math.max(2, shadowSize * 0.3)), FALLBACK_SHADOW_COLOR);
    }

    const ballX = groundX - size / 2;
    const ballY = groundY - view.heightOffset(ball.z, ball.y) * zoom - size / 2;
    if (!sprites.drawFrame(screen, this.uri, BALL_FRAME, ballX, ballY, size, size)) {
      screen.DrawRect(Math.round(ballX), Math.round(ballY + size * 0.25), Math.round(size), Math.round(size * 0.5), FALLBACK_BALL_COLOR);
      screen.DrawRect(Math.round(ballX + size * 0.25), Math.round(ballY), Math.round(size * 0.5), Math.round(size), FALLBACK_BALL_COLOR);
    }
  }
}
