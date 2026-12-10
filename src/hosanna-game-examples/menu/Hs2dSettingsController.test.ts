import { describe, expect, it, vi } from 'vitest';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import { GameUiNode } from '@hs-src/hosanna-game/ui';
import { Hs2dSettingsController } from './Hs2dSettingsController';
import { Hs2dSettingsManager } from '@hs-src/hosanna-game/settings/Hs2dSettingsManager';
import type { GameExampleContext } from '../types';

function input(buttonCode: number): GameInput {
  return new GameInput({ buttonCode, press: true });
}

function context(settingsManager: Hs2dSettingsManager): GameExampleContext {
  return {
    screenWidth: 1280,
    screenHeight: 720,
    targetProfile: 'web',
    assetBundles: [],
    audioManager: {} as GameExampleContext['audioManager'],
    settings: settingsManager.settings,
    navigateToGame: vi.fn(),
    navigateToMenu: vi.fn(),
    updateSetting: () => undefined,
  navigateToSettings: vi.fn(),
  };
}

function focusableTexts(controller: Hs2dSettingsController): string[] {
  const root = (controller as unknown as { root: GameUiNode }).root;
  return root.getFocusableNodes().map((node) => {
    return (node.props as { text?: string }).text ?? '';
  });
}

describe('Hs2dSettingsController', () => {
  it('shows settings rows and changes focused values with left and right', () => {
    const manager = new Hs2dSettingsManager({
      initialSettings: { musicVolume: 0.7, sfxVolume: 1, fps: 60 },
      save: vi.fn(),
    });
    const ctx = context(manager);
    const controller = new Hs2dSettingsController(ctx, manager);

    expect(focusableTexts(controller)).toEqual([
      'Music Volume 70%',
      'SFX Volume 100%',
      'FPS 60',
      'Back',
    ]);

    controller.update(16, [input(4)]);
    expect(manager.settings.musicVolume).toBe(0.6);

    controller.update(16, [input(3)]);
    controller.update(16, [input(4)]);
    expect(manager.settings.sfxVolume).toBe(0.9);

    controller.update(16, [input(3)]);
    controller.update(16, [input(4)]);
    expect(manager.settings.fps).toBe(30);
  });

  it('returns to the menu with ok on Back or with the remote back button', () => {
    const manager = new Hs2dSettingsManager({
      initialSettings: { musicVolume: 0.7, sfxVolume: 1, fps: 60 },
      save: vi.fn(),
    });
    const ctx = context(manager);
    const controller = new Hs2dSettingsController(ctx, manager);

    controller.update(16, [input(3), input(3), input(3), input(6)]);
    expect(ctx.navigateToMenu).toHaveBeenCalledTimes(1);

    controller.update(16, [input(0)]);
    expect(ctx.navigateToMenu).toHaveBeenCalledTimes(2);
  });
});
