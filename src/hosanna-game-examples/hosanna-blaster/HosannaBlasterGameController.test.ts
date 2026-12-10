import { describe, expect, it, vi } from 'vitest';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { Hs2dControlInputManager, Hs2dControllerPresentation, Hs2dPlayerAssignment } from '@hs-src/hosanna-game/control';
import type { GameExampleContext } from '../types';
import { HosannaBlasterGameController } from './HosannaBlasterGameController';
import type { HosannaBlasterSnapshot } from './HosannaBlasterGame';

function makeContext(): GameExampleContext {
  return {
    screenWidth: 1280,
    screenHeight: 720,
    targetProfile: 'web',
    assetBundles: [],
    audioManager: {
      playSfx: vi.fn(() => true),
      playMusic: vi.fn(() => true),
      stopMusic: vi.fn(),
      getCurrentMusic: vi.fn(() => ''),
    } as unknown as GameExampleContext['audioManager'],
    settings: { musicVolume: 0.7, sfxVolume: 1, fps: 60 },
    navigateToGame: vi.fn(),
    navigateToMenu: vi.fn(),
    navigateToSettings: vi.fn(),
    updateSetting: vi.fn(),
  };
}

function snapshot(controller: HosannaBlasterGameController): HosannaBlasterSnapshot {
  return (controller as unknown as { latestSnapshot: HosannaBlasterSnapshot }).latestSnapshot;
}

describe('Hosanna Blaster custom paired controls', () => {
  it('routes the custom bomb control through the normal player action path', () => {
    const controller = new HosannaBlasterGameController(makeContext());
    controller.update(16, [new GameInput({ buttonCode: -1, button: 'unknown', control: 'bomb', press: true })]);
    expect(snapshot(controller).bombs).toHaveLength(1);
    controller.dispose();
  });

  it('maps a phone-only character claim to exactly one human bomber', () => {
    const gameContext = makeContext();
    const assignments: Hs2dPlayerAssignment[] = [
      { playerIndex: 0, characterId: 'pink-bomber', controller: { kind: 'paired', id: 'phone-1', label: 'C1', controllerSlot: 0 } },
    ];
    gameContext.controlManager = {
      getPlayerAssignments: vi.fn(() => assignments),
      getGamePlayerIndexForControllerSlot: vi.fn(() => 0),
      setControllerPresentation: vi.fn(),
      publishControllerPresentation: vi.fn(),
    } as unknown as Hs2dControlInputManager;

    const controller = new HosannaBlasterGameController(gameContext);
    const humans = snapshot(controller).playerConfigs.filter(config => config.control === 'human');

    expect(humans).toEqual([expect.objectContaining({ id: 'cpu3', controllerPlayerIndex: 0, label: 'Pink Bomber' })]);
    controller.update(16, [new GameInput({ buttonCode: -1, button: 'ok', control: 'bomb', press: true, playerIndex: 0 })]);
    expect(snapshot(controller).bombs[0].ownerId).toBe('cpu3');
    controller.dispose();
  });

  it('publishes the selected phone bomber state when a remote also plays', () => {
    const gameContext = makeContext();
    let presentation: Hs2dControllerPresentation | undefined;
    const assignments: Hs2dPlayerAssignment[] = [
      { playerIndex: 0, characterId: 'pink-bomber', controller: { kind: 'remote', id: 'remote', label: 'R' } },
      { playerIndex: 1, characterId: 'blue-bomber', controller: { kind: 'paired', id: 'phone-1', label: 'C1', controllerSlot: 0 } },
    ];
    gameContext.controlManager = {
      getPlayerAssignments: vi.fn(() => assignments),
      getGamePlayerIndexForControllerSlot: vi.fn(() => 1),
      setControllerPresentation: vi.fn((value?: Hs2dControllerPresentation) => { presentation = value; }),
      publishControllerPresentation: vi.fn(),
    } as unknown as Hs2dControlInputManager;

    const controller = new HosannaBlasterGameController(gameContext);
    const humans = snapshot(controller).playerConfigs.filter(config => config.control === 'human');

    expect(humans).toHaveLength(2);
    expect(presentation?.getState?.(0)).toMatchObject({ bomberName: 'Blue Bomber', capacity: 1, range: 2 });
    controller.dispose();
  });
});
