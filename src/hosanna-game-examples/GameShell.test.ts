import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameController, GameScreen } from '@hs-src/hosanna-game/core/types';
import type { Hs2dControlInputManager } from '@hs-src/hosanna-game/control';
import type { GameExampleContext } from './types';
import { createShellGame } from './GameShell';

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

function press(button: 'up' | 'down' | 'ok' | 'play' | 'back'): GameInput {
  return new GameInput({ buttonCode: -1, button, press: true });
}

interface Harness {
  game: ReturnType<typeof createShellGame>;
  controllers: Array<{ updates: number; disposed: boolean; resets: number }>;
  navigateToMenu: ReturnType<typeof vi.fn>;
}

function createHarness(withReset = false): Harness {
  const controllers: Array<{ updates: number; disposed: boolean; resets: number }> = [];
  const navigateToMenu = vi.fn();
  const context = { screenWidth: 1280, screenHeight: 720, navigateToMenu } as unknown as GameExampleContext;
  const game = createShellGame(context, {
    title: 'Test Game',
    createController: (): GameController => {
      const record = { updates: 0, disposed: false, resets: 0 };
      controllers.push(record);
      const controller: GameController = {
        update: () => {
          record.updates++;
        },
        render: () => undefined,
        dispose: () => {
          record.disposed = true;
        },
      };
      if (withReset) {
        controller.reset = () => {
          record.resets++;
        };
      }
      return controller;
    },
  });
  return { game, controllers, navigateToMenu };
}

describe('GameShell', () => {
  beforeEach(() => {
    vi.stubGlobal('CreateObject', vi.fn((kind: string, options: { width: number; height: number }) => {
      if (kind === 'roBitmap') {
        return {
          GetWidth: (): number => options.width,
          GetHeight: (): number => options.height,
          Clear: vi.fn(),
          DrawObject: vi.fn(() => true),
          DrawText: vi.fn(() => true),
          DrawRect: vi.fn(() => true),
        };
      }
      throw new Error('no platform objects in tests: ' + kind);
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('boots to the title menu; Start creates the controller and runs it', () => {
    const harness = createHarness();
    expect(harness.controllers).toHaveLength(0);

    harness.game.update(16, [press('ok')]); // Start
    harness.game.update(16, []);

    expect(harness.controllers).toHaveLength(1);
    expect(harness.controllers[0].updates).toBe(1);
  });

  it('Play opens the pause overlay (controller frozen) and Play resumes', () => {
    const harness = createHarness();
    harness.game.update(16, [press('ok')]);

    harness.game.update(16, [press('play')]);
    harness.game.update(16, []); // paused: controller must not update
    expect(harness.controllers[0].updates).toBe(0);

    harness.game.update(16, [press('play')]);
    harness.game.update(16, []);
    expect(harness.controllers[0].updates).toBe(1);
  });

  it('Restart recreates the controller when it has no reset() (legacy path)', () => {
    const harness = createHarness();
    harness.game.update(16, [press('ok')]);
    harness.game.update(16, [press('play')]);

    harness.game.update(16, [press('down')]); // Restart
    harness.game.update(16, [press('ok')]);
    harness.game.update(16, []);

    expect(harness.controllers).toHaveLength(2);
    expect(harness.controllers[0].disposed).toBe(true);
    expect(harness.controllers[1].updates).toBe(1);
  });

  it('Restart resets in place when the controller has reset() (no recreate, no leak)', () => {
    const harness = createHarness(true);
    harness.game.update(16, [press('ok')]);
    harness.game.update(16, [press('play')]);

    harness.game.update(16, [press('down')]); // Restart
    harness.game.update(16, [press('ok')]);
    harness.game.update(16, []);

    // same controller reused: reset called, not disposed, not recreated
    expect(harness.controllers).toHaveLength(1);
    expect(harness.controllers[0].resets).toBe(1);
    expect(harness.controllers[0].disposed).toBe(false);
    expect(harness.controllers[0].updates).toBe(1);
  });

  it('Quit from pause and Back on the title both leave to the examples menu', () => {
    const quitHarness = createHarness();
    quitHarness.game.update(16, [press('ok')]);
    quitHarness.game.update(16, [press('play')]);
    quitHarness.game.update(16, [press('down')]);
    quitHarness.game.update(16, [press('down')]); // Quit
    quitHarness.game.update(16, [press('ok')]);
    expect(quitHarness.navigateToMenu).toHaveBeenCalledTimes(1);

    const backHarness = createHarness();
    backHarness.game.update(16, [press('back')]);
    expect(backHarness.navigateToMenu).toHaveBeenCalledTimes(1);
  });

  it('renders without crashing in both menu and play states', () => {
    const harness = createHarness();
    harness.game.render(screen());
    harness.game.update(16, [press('ok')]);
    harness.game.render(screen());
  });

  it('offers Choose Players on the title menu and opens the character picker', () => {
    const target = screen();
    const controlManager = {
      setControllerPresentation: vi.fn(),
      start: vi.fn(),
      beginPlayerSelection: vi.fn(),
      getPlayers: vi.fn(() => []),
      getPlayerAssignments: vi.fn(() => []),
    } as unknown as Hs2dControlInputManager;
    const context = {
      screenWidth: 1280,
      screenHeight: 720,
      navigateToMenu: vi.fn(),
      controlManager,
    } as unknown as GameExampleContext;
    const game = createShellGame(context, {
      title: 'Test Game',
      characters: [
        { id: 'warrior', name: 'Warrior' },
        { id: 'wizard', name: 'Wizard' },
      ],
      createController: () => ({ update: vi.fn(), render: vi.fn() }),
    });

    game.update(16, [press('down')]); // Pair Controllers
    game.update(16, [press('down')]); // Choose Players
    game.update(16, [press('ok')]);
    game.render(target);

    expect(controlManager.beginPlayerSelection).toHaveBeenCalledTimes(1);
    expect(target.DrawText).toHaveBeenCalledWith('Warrior', expect.any(Number), expect.any(Number), expect.any(Number), expect.anything());
    expect(target.DrawText).toHaveBeenCalledWith('Wizard', expect.any(Number), expect.any(Number), expect.any(Number), expect.anything());
  });

  it('offers the game character picker from the pause menu', () => {
    const target = screen();
    const controlManager = {
      setControllerPresentation: vi.fn(),
      start: vi.fn(),
      beginPlayerSelection: vi.fn(),
      getPlayers: vi.fn(() => []),
      getPlayerAssignments: vi.fn(() => []),
    } as unknown as Hs2dControlInputManager;
    const context = {
      screenWidth: 1280,
      screenHeight: 720,
      navigateToMenu: vi.fn(),
      controlManager,
    } as unknown as GameExampleContext;
    const game = createShellGame(context, {
      title: 'Test Game',
      characters: [{ id: 'warrior', name: 'Warrior' }, { id: 'wizard', name: 'Wizard' }],
      createController: () => ({ update: vi.fn(), render: vi.fn() }),
    });

    game.update(16, [press('ok')]); // Start Game
    game.update(16, [press('play')]); // Pause
    game.update(16, [press('down')]); // Restart
    game.update(16, [press('down')]); // Pair Controllers
    game.update(16, [press('down')]); // Choose Players
    game.update(16, [press('ok')]);
    game.render(target);

    expect(controlManager.beginPlayerSelection).toHaveBeenCalledTimes(1);
    expect(target.DrawText).toHaveBeenCalledWith('Warrior', expect.any(Number), expect.any(Number), expect.any(Number), expect.anything());
    expect(target.DrawText).toHaveBeenCalledWith('Wizard', expect.any(Number), expect.any(Number), expect.any(Number), expect.anything());
  });
});

interface LevelHarness {
  game: ReturnType<typeof createShellGame>;
  controllers: Array<{ startId?: string; updates: number }>;
  navigateToMenu: ReturnType<typeof vi.fn>;
}

function createLevelHarness(): LevelHarness {
  const controllers: Array<{ startId?: string; updates: number }> = [];
  const navigateToMenu = vi.fn();
  const context = { screenWidth: 1280, screenHeight: 720, navigateToMenu } as unknown as GameExampleContext;
  const game = createShellGame(context, {
    title: 'Test Game',
    startItems: [
      { id: 'level-1', text: 'Level One' },
      { id: 'level-2', text: 'Level Two' },
    ],
    createController: (_shellContext, startId): GameController => {
      const record = { startId, updates: 0 };
      controllers.push(record);
      return {
        update: () => {
          record.updates++;
        },
        render: () => undefined,
      };
    },
  });
  return { game, controllers, navigateToMenu };
}

describe('GameShell level chooser', () => {
  beforeEach(() => {
    vi.stubGlobal('CreateObject', vi.fn((kind: string, options: { width: number; height: number }) => {
      if (kind === 'roBitmap') {
        return {
          GetWidth: (): number => options.width,
          GetHeight: (): number => options.height,
          Clear: vi.fn(),
          DrawObject: vi.fn(() => true),
          DrawText: vi.fn(() => true),
          DrawRect: vi.fn(() => true),
        };
      }
      throw new Error('no platform objects in tests: ' + kind);
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts the selected level, passing its id to createController', () => {
    const harness = createLevelHarness();
    harness.game.update(16, [press('down')]); // highlight Level Two
    harness.game.update(16, [press('ok')]);
    harness.game.update(16, []);

    expect(harness.controllers).toHaveLength(1);
    expect(harness.controllers[0].startId).toBe('level-2');
    expect(harness.controllers[0].updates).toBe(1);
  });

  it('Play on the title starts the first level', () => {
    const harness = createLevelHarness();
    harness.game.update(16, [press('play')]);
    harness.game.update(16, []);

    expect(harness.controllers).toHaveLength(1);
    expect(harness.controllers[0].startId).toBe('level-1');
  });

  it('pages to Quit and still leaves to the examples menu', () => {
    const harness = createLevelHarness();
    harness.game.update(16, [press('down')]);
    harness.game.update(16, [press('down')]);
    harness.game.update(16, [press('down')]); // Next Page
    harness.game.update(16, [press('ok')]);
    harness.game.update(16, [press('down')]); // Settings
    harness.game.update(16, [press('down')]); // Quit
    harness.game.update(16, [press('ok')]);

    expect(harness.controllers).toHaveLength(0);
    expect(harness.navigateToMenu).toHaveBeenCalledTimes(1);
  });

  it('pause offers Choose Level, which returns to the title menu', () => {
    const harness = createLevelHarness();
    harness.game.update(16, [press('ok')]); // start level-1
    harness.game.update(16, [press('play')]); // pause
    harness.game.update(16, [press('down')]); // Restart
    harness.game.update(16, [press('down')]); // Choose Level
    harness.game.update(16, [press('ok')]);

    // Back on the title: the play scene is gone, so no controller updates.
    harness.game.update(16, []);
    expect(harness.controllers).toHaveLength(1);
    expect(harness.controllers[0].updates).toBe(0);

    // Choosing the second level spins up a fresh controller for it.
    harness.game.update(16, [press('down')]);
    harness.game.update(16, [press('ok')]);
    harness.game.update(16, []);
    expect(harness.controllers).toHaveLength(2);
    expect(harness.controllers[1].startId).toBe('level-2');
    expect(harness.controllers[1].updates).toBe(1);
  });
});
