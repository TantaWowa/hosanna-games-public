import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { ExampleGamesController } from './ExampleGamesController';
import type { AudioManager } from '@hs-src/hosanna-game/audio/AudioManager';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameController } from '@hs-src/hosanna-game/core/types';
import type { GameRuntime } from '@hs-src/hosanna-game/runtime/GameRuntime';
import { Hs2dSettingsManager } from '@hs-src/hosanna-game/settings/Hs2dSettingsManager';
import type { GameExampleAssetBundleState } from './types';

class FakeController implements GameController {
  constructor(readonly name: string) {}

  update(): void {}

  render(): void {}
}

function createController(standaloneGameId?: string): ExampleGamesController {
  const runtime = {
    setController: vi.fn(),
    setAudioManager: vi.fn(),
  } as unknown as GameRuntime;
  return new ExampleGamesController({
    runtime,
    screenSize: { width: 1280, height: 720 },
    targetProfile: 'roku',
    loadAssetBundles: () => HsPromise.resolve<GameExampleAssetBundleState[]>([]),
    audioManager: ({
      clear: vi.fn(),
      playMusic: vi.fn(() => false),
      setMusicVolumeMultiplier: vi.fn(),
      setSfxVolumeMultiplier: vi.fn(),
    }) as unknown as AudioManager,
    registerAudioResources: vi.fn(),
    settingsManager: new Hs2dSettingsManager({
      initialSettings: { musicVolume: 0.7, sfxVolume: 1, fps: 60 },
      save: vi.fn(),
    }),
    createLoadingController: (message) => new FakeController(message),
    standaloneGameId,
  });
}

describe('ExampleGamesController', () => {
  beforeEach(() => {
    vi.stubGlobal('hs_native_roku', vi.fn());
    vi.stubGlobal('ReadAsciiFile', vi.fn(() => '[]'));
    console.transpileError = vi.fn();
  });

  it('keeps game route active while launching a game', () => {
    const controller = createController();

    controller.openGame('mini-golf-2');

    expect(controller.getDebugState().route).toBe('game');
    expect(controller.getDebugState().currentGameId).toBe('mini-golf-2');
  });

  it('routes back from game to menu', () => {
    const controller = createController();
    controller.openGame('mini-golf-2');

    expect(controller.handleRuntimeInputs([new GameInput({ buttonCode: 0, press: true })])).toBe(true);

    expect(controller.getDebugState().route).toBe('menu');
    expect(controller.getDebugState().currentGameId).toBeUndefined();
  });

  it('boots and returns to its own game when running standalone', () => {
    const controller = createController('mini-golf-2');

    controller.start();
    expect(controller.getDebugState().currentGameId).toBe('mini-golf-2');

    controller.handleRuntimeInputs([new GameInput({ buttonCode: 0, press: true })]);
    expect(controller.getDebugState().route).toBe('game');
    expect(controller.getDebugState().currentGameId).toBe('mini-golf-2');
  });
});
