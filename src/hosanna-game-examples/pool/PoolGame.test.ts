import { describe, expect, it } from 'vitest';
import {
  POOL_BALL_RADIUS,
  POOL_SHOT_SPEED,
  PoolBallSnapshot,
  PoolGame,
  PoolGameInput,
} from './PoolGame';

/**
 * Physics regression tests: balls must stay on the green felt (the table art
 * has a 46px rail/cushion border the balls may never enter), full power must
 * launch the cue ball at POOL_SHOT_SPEED, and pockets must remain reachable
 * from the cushion-clamped play area.
 */

const idle: PoolGameInput = { aimDirection: 0, powerDelta: 0, shoot: false };

/** Snapshot balls are the live simulation state; tests may position them. */
function mutableBalls(game: PoolGame): PoolBallSnapshot[] {
  return game.getSnapshot().balls as PoolBallSnapshot[];
}

function expectBallsOnFelt(game: PoolGame): void {
  const play = game.getPlayBounds();
  for (const ball of game.getSnapshot().balls) {
    if (ball.pocketed) continue;
    expect(ball.x).toBeGreaterThanOrEqual(play.x + POOL_BALL_RADIUS - 0.001);
    expect(ball.x).toBeLessThanOrEqual(play.x + play.width - POOL_BALL_RADIUS + 0.001);
    expect(ball.y).toBeGreaterThanOrEqual(play.y + POOL_BALL_RADIUS - 0.001);
    expect(ball.y).toBeLessThanOrEqual(play.y + play.height - POOL_BALL_RADIUS + 0.001);
  }
}

describe('PoolGame physics', () => {
  it('launches the cue ball at full shot speed on max power', () => {
    const game = new PoolGame();
    game.setPower(100);
    game.setAimAngle(0);
    game.shoot();
    const cue = game.getSnapshot().balls[0];
    expect(Math.hypot(cue.vx, cue.vy)).toBeCloseTo(POOL_SHOT_SPEED, 5);
  });

  it('keeps every ball on the felt through full-power shots in all directions', () => {
    for (const angle of [0, Math.PI / 4, Math.PI / 2, Math.PI, -Math.PI / 3, 2.6]) {
      const game = new PoolGame();
      expectBallsOnFelt(game);
      game.setPower(100);
      game.setAimAngle(angle);
      game.shoot();
      for (let frame = 0; frame < 1200 && !game.isTableSettled(); frame++) {
        game.stepPhysics(16.67);
        expectBallsOnFelt(game);
      }
      expect(game.isTableSettled()).toBe(true);
    }
  });

  it('still pockets a ball rolled into a corner', () => {
    const game = new PoolGame();
    const play = game.getPlayBounds();
    const target = mutableBalls(game)[1];
    target.x = play.x + POOL_BALL_RADIUS + 40;
    target.y = play.y + POOL_BALL_RADIUS + 40;
    target.vx = -8;
    target.vy = -8;
    for (let frame = 0; frame < 300 && !target.pocketed; frame++) {
      game.stepPhysics(16.67);
    }
    expect(target.pocketed).toBe(true);
  });

  it('scores points and emits pot + sound events when a ball is potted', () => {
    const game = new PoolGame();
    const play = game.getPlayBounds();
    const target = mutableBalls(game)[1];
    target.x = play.x + POOL_BALL_RADIUS + 40;
    target.y = play.y + POOL_BALL_RADIUS + 40;
    target.vx = -8;
    target.vy = -8;
    let potted = false;
    for (let frame = 0; frame < 300 && !potted; frame++) {
      const snapshot = game.tick(16.67, idle);
      for (let i = 0; i < snapshot.eventCount; i++) {
        const event = snapshot.events[i];
        if (event.kind === 'pot') {
          potted = true;
          expect(event.points).toBe(100);
          expect(event.combo).toBe(1);
        }
      }
      if (potted) {
        let heardPocket = false;
        for (let i = 0; i < snapshot.soundEventCount; i++) {
          if (snapshot.soundEvents[i].key === 'pool.pocket') {
            heardPocket = true;
            expect(snapshot.soundEvents[i].volume).toBeCloseTo(0.55, 5);
          }
        }
        expect(heardPocket).toBe(true);
      }
    }
    expect(potted).toBe(true);
    expect(game.getSnapshot().score).toBe(100);
    expect(game.getSnapshot().pocketedCount).toBe(1);
  });

  it('penalizes a scratch, emits the scratch event, and respawns the cue', () => {
    const game = new PoolGame();
    const play = game.getPlayBounds();

    // Bank 100 points first so the penalty is visible above the 0 floor.
    const target = mutableBalls(game)[1];
    target.x = play.x + POOL_BALL_RADIUS + 40;
    target.y = play.y + POOL_BALL_RADIUS + 40;
    target.vx = -8;
    target.vy = -8;
    for (let frame = 0; frame < 300 && !target.pocketed; frame++) {
      game.stepPhysics(16.67);
    }
    expect(game.getSnapshot().score).toBe(100);

    const cue = mutableBalls(game)[0];
    cue.x = play.x + POOL_BALL_RADIUS + 30;
    cue.y = play.y + POOL_BALL_RADIUS + 30;
    cue.vx = -8;
    cue.vy = -8;
    let scratched = false;
    for (let frame = 0; frame < 300 && !scratched; frame++) {
      const snapshot = game.tick(16.67, idle);
      for (let i = 0; i < snapshot.eventCount; i++) {
        if (snapshot.events[i].kind === 'scratch') {
          scratched = true;
          expect(snapshot.events[i].points).toBe(100);
        }
      }
    }
    expect(scratched).toBe(true);
    expect(game.getSnapshot().score).toBe(0);
    expect(cue.pocketed).toBe(false);
  });
});
