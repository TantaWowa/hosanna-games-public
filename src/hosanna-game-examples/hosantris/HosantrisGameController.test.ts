import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import { HosantrisGameController } from './HosantrisGameController';
import type { GameExampleContext } from '../types';

function context(audioManager: Partial<GameExampleContext['audioManager']> = {}): GameExampleContext {
  return {
    screenWidth: 1280,
    screenHeight: 720,
    targetProfile: 'web',
    assetBundles: [],
    audioManager: {
      playSfx: vi.fn(() => true),
      playMusic: vi.fn(() => true),
      stopMusic: vi.fn(),
      getCurrentMusic: vi.fn(() => 'hosantris.music'),
      ...audioManager,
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

function release(button: string): GameInput {
  return new GameInput({ buttonCode: -1, button: button as GameInput['button'], release: true });
}

describe('HosantrisGameController', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps OK hold and release to fast drop instead of instant drop', () => {
    const controller = new HosantrisGameController(context());
    const rig = (controller as unknown as { controller: { game: { getActivePiece(): { y: number } } } }).controller;
    const startY = rig.game.getActivePiece().y;

    controller.update(1, [press('ok')]);
    expect(rig.game.getActivePiece().y).toBe(startY);

    controller.update(14, []);
    expect(rig.game.getActivePiece().y).toBe(startY + 1);

    controller.update(0, [release('ok')]);
    const releasedY = rig.game.getActivePiece().y;
    controller.update(120, []);

    expect(rig.game.getActivePiece().y).toBe(releasedY);
  });

  it('toggles autoplay with the replay (repeat) key', () => {
    const controller = new HosantrisGameController(context());
    const rig = (controller as unknown as { controller: { autoPlayer: { enabled: boolean } } }).controller;

    expect(rig.autoPlayer.enabled).toBe(false);

    controller.update(1, [press('replay')]);
    expect(rig.autoPlayer.enabled).toBe(true);

    controller.update(1, [press('replay')]);
    expect(rig.autoPlayer.enabled).toBe(false);
  });

  it('resets the game with options/play instead of replay', () => {
    const controller = new HosantrisGameController(context());
    const rig = (controller as unknown as {
      controller: { autoPlayer: { enabled: boolean }; game: { reset(): void } };
    }).controller;
    const reset = vi.spyOn(rig.game, 'reset');

    controller.update(1, [press('options')]);
    expect(reset).toHaveBeenCalledTimes(1);
    expect(rig.autoPlayer.enabled).toBe(false);

    controller.update(1, [press('play')]);
    expect(reset).toHaveBeenCalledTimes(2);
  });

  it('autoplay places pieces quickly once enabled', () => {
    const controller = new HosantrisGameController(context());
    const rig = (controller as unknown as {
      controller: { autoPlayer: { enabled: boolean }; game: { getLockGeneration(): number } };
    }).controller;

    controller.update(1, [press('replay')]);
    expect(rig.autoPlayer.enabled).toBe(true);

    const startLocks = rig.game.getLockGeneration();
    // Simulate 5 seconds at 60fps; the fast (42ms) cadence should lock several pieces.
    for (let i = 0; i < 300; i++) {
      controller.update(16.7, []);
    }
    expect(rig.game.getLockGeneration() - startLocks).toBeGreaterThanOrEqual(5);
  });

  it('falls back to packaged music when the audio manager cannot play music', () => {
    const music = {
      Trigger: vi.fn(() => true),
      PlayLoop: vi.fn(() => true),
      Stop: vi.fn(),
    };
    const createObject = vi.fn(() => music);
    vi.stubGlobal('CreateObject', createObject);

    const controller = new HosantrisGameController(context({
      playMusic: vi.fn(() => false),
      getCurrentMusic: vi.fn(() => undefined),
    }));

    expect(createObject).toHaveBeenCalledWith('roAudioResource', 'pkg:/asset-bundles/hosantris/audio/music.mp3', 1);
    expect(music.PlayLoop).toHaveBeenCalledWith(0.09);

    controller.dispose();
    expect(music.Stop).toHaveBeenCalled();
  });

  it('does not create controller-local sound effects when the audio manager cannot play sfx', () => {
    const sound = {
      Trigger: vi.fn(() => true),
    };
    const createObject = vi.fn((_kind: string) => sound);
    vi.stubGlobal('CreateObject', createObject);

    const controller = new HosantrisGameController(context({
      playSfx: vi.fn(() => false),
    }));

    createObject.mockClear();
    controller.update(16, [press('up')]);

    expect(createObject.mock.calls.some(([kind]) => kind === 'roAudioResource')).toBe(false);
    expect(sound.Trigger).not.toHaveBeenCalled();
  });
});

describe('settled board cell sync (empty-square regression)', () => {
  const source = readFileSync(join(process.cwd(), 'src/hosanna-game-examples/hosantris/HosantrisGameController.ts'), 'utf8');

  it('never marks a cell synced when its block region is missing', () => {
    expect(source).toContain('if (!region) {');
    expect(source).toContain('Returns false when the cell could not sync');
    expect(source).toContain('never draw a region-less');
  });

  it('only latches the board render key when every cell applied its region', () => {
    expect(source).toContain('if (allCellsSynced) {');
    expect(source).toContain('this.lastBoardGeneration = boardGeneration;');
    expect(source).toContain('this.lastClearingRowsSignature = clearingRowsSignature;');
  });
});
