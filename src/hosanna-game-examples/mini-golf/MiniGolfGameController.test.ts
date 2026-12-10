import { describe, expect, it, vi } from 'vitest';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import { MiniGolfGameController, computeMiniGolfShakeOffset } from './MiniGolfGameController';
import type { GameExampleContext } from '../types';

function context(): GameExampleContext {
  return {
    screenWidth: 1280,
    screenHeight: 720,
    targetProfile: 'web',
    assetBundles: [],
    audioManager: {
      playSfx: vi.fn(),
    } as unknown as GameExampleContext['audioManager'],
    settings: { musicVolume: 0.7, sfxVolume: 1, fps: 60 },
    navigateToGame: vi.fn(),
    navigateToMenu: vi.fn(),
    updateSetting: () => undefined,
    navigateToSettings: vi.fn(),
  };
}

function press(button: string): GameInput {
  return new GameInput({ buttonCode: -1, button: button as GameInput['button'], press: true });
}

describe('MiniGolfGameController', () => {
  it('buffers OK presses until the next fixed simulation step can shoot', () => {
    const ctx = context();
    const controller = new MiniGolfGameController(ctx);

    controller.update(8, [press('ok')]);
    let snapshot = (controller as unknown as { latestSnapshot: { ball: { isMoving: boolean } } }).latestSnapshot;
    expect(snapshot.ball.isMoving).toBe(false);

    controller.update(8, []);
    snapshot = (controller as unknown as { latestSnapshot: { ball: { isMoving: boolean } } }).latestSnapshot;

    expect(snapshot.ball.isMoving).toBe(true);
    expect(ctx.audioManager.playSfx).toHaveBeenCalledWith('mini-golf.putt', 0.32, 0);
  });

  it('computes deterministic decaying screenshake offsets', () => {
    const full = computeMiniGolfShakeOffset(100, 260, 260, 7);
    const half = computeMiniGolfShakeOffset(100, 130, 260, 7);
    expect(full).toBeCloseTo(Math.sin(9) * 7, 6);
    expect(half).toBeCloseTo(full * 0.5, 6);
    expect(computeMiniGolfShakeOffset(100, 0, 260, 7)).toBe(0);
    expect(computeMiniGolfShakeOffset(100, 260, 0, 7)).toBe(0);
    expect(computeMiniGolfShakeOffset(100, 260, 260, 0)).toBe(0);
  });
});
