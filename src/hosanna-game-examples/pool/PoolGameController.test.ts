import { describe, expect, it, vi } from 'vitest';
import { POOL_BALL_RADIUS, type PoolBallSnapshot } from './PoolGame';
import type { GameExampleContext } from '../types';
import { PoolGameController } from './PoolGameController';

/**
 * Integration coverage for the controller wiring: game events from the
 * PoolGame tick must reach the audio manager. Physics regression tests live
 * with the logic in hosanna-game-examples/pool/PoolGame.test.ts.
 */

function createController(): { controller: PoolGameController; playSfx: ReturnType<typeof vi.fn> } {
  const playSfx = vi.fn();
  const context = {
    screenWidth: 1920,
    screenHeight: 1080,
    assetBundles: [],
    audioManager: { playSfx },
  } as unknown as GameExampleContext;
  return { controller: new PoolGameController(context), playSfx };
}

describe('PoolGameController', () => {
  it('plays the pocket sound when the game reports a pot', () => {
    const { controller, playSfx } = createController();
    const play = controller.game.getPlayBounds();
    const target = controller.game.getSnapshot().balls[1] as PoolBallSnapshot;
    target.x = play.x + POOL_BALL_RADIUS + 40;
    target.y = play.y + POOL_BALL_RADIUS + 40;
    target.vx = -8;
    target.vy = -8;
    for (let frame = 0; frame < 300 && !target.pocketed; frame++) {
      controller.update(16.67, []);
    }
    expect(target.pocketed).toBe(true);
    expect(playSfx).toHaveBeenCalledWith('pool.pocket', 0.55, expect.any(Number));
  });
});
