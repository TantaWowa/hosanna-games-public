import { describe, expect, it, vi } from 'vitest';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import { ControllerRigController } from './ControllerRigController';
import type { GameExampleContext } from '../types';

function context(): GameExampleContext {
  return {
    screenWidth: 1280,
    screenHeight: 720,
    assetBundles: [],
    settings: {} as never,
    audioManager: {} as never,
    targetProfile: 'web',
    navigateToGame: vi.fn(),
    navigateToMenu: vi.fn(),
    navigateToSettings: vi.fn(),
    updateSetting: vi.fn(),
  };
}

function screen(): GameScreen {
  return {
    Clear: vi.fn(),
    DrawObject: vi.fn(() => true),
    DrawScaledObject: vi.fn(() => true),
    DrawRotatedObject: vi.fn(() => true),
    DrawText: vi.fn(() => true),
    DrawRect: vi.fn(() => true),
  };
}

function press(button: 'left' | 'right' | 'up' | 'down', playerIndex?: number): GameInput {
  return new GameInput({ buttonCode: -1, button, press: true, playerIndex });
}

describe('ControllerRigController', () => {
  it('moves only the square assigned to the paired player index', () => {
    const controller = new ControllerRigController(context());
    const before = controller.getHs2dDebugSnapshot() as { squares: Array<{ x: number; y: number }> };

    controller.update(100, [press('right', 2)]);

    const after = controller.getHs2dDebugSnapshot() as { squares: Array<{ x: number; y: number }> };
    expect(after.squares[2].x).toBeGreaterThan(before.squares[2].x);
    expect(after.squares[0].x).toBe(before.squares[0].x);
    expect(after.squares[1].x).toBe(before.squares[1].x);
    expect(after.squares[3].x).toBe(before.squares[3].x);
  });

  it('uses unassigned keyboard input as player 1 fallback', () => {
    const controller = new ControllerRigController(context());
    const before = controller.getHs2dDebugSnapshot() as { squares: Array<{ x: number; y: number }> };

    controller.update(100, [press('down')]);

    const after = controller.getHs2dDebugSnapshot() as { squares: Array<{ x: number; y: number }> };
    expect(after.squares[0].y).toBeGreaterThan(before.squares[0].y);
    expect(after.squares[1].y).toBe(before.squares[1].y);
  });

  it('renders all four square labels', () => {
    const controller = new ControllerRigController(context());
    const target = screen();

    controller.render(target);

    expect(target.DrawText).toHaveBeenCalledWith('P1', expect.any(Number), expect.any(Number), 0x020617ff, expect.anything());
    expect(target.DrawText).toHaveBeenCalledWith('P4', expect.any(Number), expect.any(Number), 0x020617ff, expect.anything());
  });
});
