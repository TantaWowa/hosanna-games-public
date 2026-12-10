import { describe, expect, it, vi } from 'vitest';
import { HosantrisAutoPlayer, HosantrisAutoPlayerCommand } from './HosantrisAutoPlayer';
import { TetrisGame } from './TetrisGame';

function tickUntilCommand(autoPlayer: HosantrisAutoPlayer, game: TetrisGame): HosantrisAutoPlayerCommand | undefined {
  let command: HosantrisAutoPlayerCommand | undefined;
  for (let i = 0; i < 30 && !command; i++) {
    command = autoPlayer.tick(game, 50);
  }
  return command;
}

describe('HosantrisAutoPlayer', () => {
  it('cycles from off to steady and back off', () => {
    const autoPlayer = new HosantrisAutoPlayer();

    expect(autoPlayer.enabled).toBe(false);
    expect(autoPlayer.label).toBe('');

    autoPlayer.toggle();
    expect(autoPlayer.enabled).toBe(true);
    expect(autoPlayer.mode).toBe('steady');
    expect(autoPlayer.label).toBe('AUTO');

    autoPlayer.toggle();
    expect(autoPlayer.enabled).toBe(false);
    expect(autoPlayer.mode).toBe('off');
    expect(autoPlayer.label).toBe('');
  });

  it('runs steady autoplay on the steady cadence once the plan is ready', () => {
    const autoPlayer = new HosantrisAutoPlayer();
    const game = new TetrisGame();

    autoPlayer.mode = 'steady';

    // Planning is amortized across ticks; the first command arrives within a
    // bounded number of frames.
    expect(tickUntilCommand(autoPlayer, game)).toBeDefined();

    // With the plan cached, commands follow the fast step cadence.
    expect(autoPlayer.tick(game, 20)).toBeUndefined();
    expect(autoPlayer.tick(game, 30)).toBeDefined(); // 50ms elapsed >= 42ms step
  });

  it('amortizes planning and reuses the plan while moving the same piece', () => {
    const autoPlayer = new HosantrisAutoPlayer();
    const game = new TetrisGame();
    const advancePlacementPlan = vi.spyOn(game, 'advancePlacementPlan');

    autoPlayer.mode = 'steady';

    const firstCommand = tickUntilCommand(autoPlayer, game);
    expect(firstCommand).toBeDefined();
    const planningCalls = advancePlacementPlan.mock.calls.length;
    expect(planningCalls).toBeGreaterThan(0);

    if (firstCommand === 'left') {
      game.move(-1);
    } else if (firstCommand === 'right') {
      game.move(1);
    } else if (firstCommand === 'rotate') {
      game.rotateClockwise();
    }

    autoPlayer.tick(game, 80);
    autoPlayer.tick(game, 80);
    autoPlayer.tick(game, 80);

    // Same piece, same plan: no further search work after the plan is cached.
    expect(advancePlacementPlan.mock.calls.length).toBe(planningCalls);
  });
});
