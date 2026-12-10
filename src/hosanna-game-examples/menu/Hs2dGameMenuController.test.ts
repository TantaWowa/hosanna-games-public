import { describe, expect, it, vi } from 'vitest';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import { AudioManager } from '@hs-src/hosanna-game/audio/AudioManager';
import type { Hs2dGame } from '@hs-src/hosanna-game/hosanna2d/game';
import { GameUiNode } from '@hs-src/hosanna-game/ui';
import { Hs2dGameMenuController } from './Hs2dGameMenuController';
import type { GameExampleContext, GameExampleDefinition } from '../types';

function definitions(count: number): GameExampleDefinition[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `game-${index + 1}`,
    label: `Game ${index + 1}`,
    description: '',
    createController: vi.fn(),
    createGame: vi.fn(() => undefined as unknown as Hs2dGame),
  }));
}

function audioManager() {
  const menuFocus = { Trigger: vi.fn().mockReturnValue(true) };
  const menuClick = { Trigger: vi.fn().mockReturnValue(true) };
  const ok = { Trigger: vi.fn().mockReturnValue(true) };
  return {
    bank: new AudioManager({ menuFocus, menuClick, ok }),
    menuFocus,
    menuClick,
    ok,
  };
}

function context(bank: AudioManager): GameExampleContext {
  const ctx: GameExampleContext = {
    screenWidth: 1280,
    screenHeight: 720,
    targetProfile: 'web',
    assetBundles: [],
    audioManager: bank,
    settings: { musicVolume: 0.7, sfxVolume: 1, fps: 60 },
    navigateToGame: vi.fn(),
    navigateToMenu: vi.fn(),
    updateSetting: () => undefined,
  navigateToSettings: vi.fn(),
  };
  ctx.setMenuPageIndex = vi.fn((pageIndex: number) => {
    ctx.menuPageIndex = pageIndex;
  });
  return ctx;
}

function input(buttonCode: number): GameInput {
  return new GameInput({ buttonCode, press: true });
}

function screen() {
  return {
    Clear: vi.fn(),
    DrawObject: vi.fn(() => true),
    DrawScaledObject: vi.fn(() => true),
    DrawRotatedObject: vi.fn(() => true),
    DrawText: vi.fn(() => true),
    DrawRect: vi.fn(() => true),
  };
}

function focusableTexts(controller: Hs2dGameMenuController): string[] {
  const root = (controller as unknown as { root: GameUiNode }).root;
  return root.getFocusableNodes().map((node) => {
    return (node.props as { text?: string }).text ?? '';
  });
}

describe('Hs2dGameMenuController', () => {
  it('pages game buttons and moves between pages with page controls', () => {
    const sounds = audioManager();
    const ctx = context(sounds.bank);
    const controller = new Hs2dGameMenuController(definitions(8), ctx);

    expect(focusableTexts(controller)).toEqual([
      'Game 1',
      'Game 2',
      'Game 3',
      'Game 4',
      'Game 5',
      'Game 6',
      'Settings',
      'Next',
    ]);

    for (let i = 0; i < 7; i += 1) {
      controller.update(16, [input(3)]);
    }
    controller.update(16, [input(6)]);

    expect(focusableTexts(controller)).toEqual(['Game 7', 'Game 8', 'Settings', 'Previous']);
    expect(sounds.menuClick.Trigger).toHaveBeenCalledWith(0.75, 0);
  });

  it('plays focus and click sounds in the game menu', () => {
    const sounds = audioManager();
    const ctx = context(sounds.bank);
    const controller = new Hs2dGameMenuController(definitions(2), ctx);

    controller.update(16, [input(3)]);
    controller.update(16, [input(6)]);

    expect(sounds.menuFocus.Trigger).toHaveBeenCalledWith(0.35, 1);
    expect(sounds.menuClick.Trigger).toHaveBeenCalledWith(0.75, 0);
    expect(ctx.navigateToGame).toHaveBeenCalledWith('game-2');
  });

  it('remembers the last menu page and pages left or right from game buttons', () => {
    const sounds = audioManager();
    const ctx = context(sounds.bank);
    const controller = new Hs2dGameMenuController(definitions(13), ctx);

    controller.update(16, [input(5)]);

    expect(focusableTexts(controller)).toEqual([
      'Game 7',
      'Game 8',
      'Game 9',
      'Game 10',
      'Game 11',
      'Game 12',
      'Settings',
      'Previous',
      'Next',
    ]);
    expect(ctx.menuPageIndex).toBe(1);

    const restored = new Hs2dGameMenuController(definitions(13), ctx);
    expect(focusableTexts(restored)[0]).toBe('Game 7');

    restored.update(16, [input(4)]);
    expect(focusableTexts(restored)[0]).toBe('Game 1');
    expect(ctx.menuPageIndex).toBe(0);
  });

  it('lets boundary page arrows fall through to focus handling', () => {
    const sounds = audioManager();
    const ctx = context(sounds.bank);
    const controller = new Hs2dGameMenuController(definitions(8), ctx);

    controller.update(16, [input(4)]);
    expect(focusableTexts(controller)[0]).toBe('Game 1');
    expect(ctx.menuPageIndex).toBeUndefined();
    expect(sounds.menuFocus.Trigger).toHaveBeenCalledTimes(1);

    controller.update(16, [input(5)]);
    sounds.menuFocus.Trigger.mockClear();
    controller.update(16, [input(5)]);
    expect(focusableTexts(controller)[0]).toBe('Game 7');
    expect(ctx.menuPageIndex).toBe(1);
    expect(sounds.menuClick.Trigger).toHaveBeenCalledTimes(1);
  });

  it('does not use optional function calls in the Roku-transpiled menu controller', () => {
    // Optional calls on function-typed object properties can transpile to a BrightScript
    // call on a non-function. The menu is shared by web and Roku, so keep this explicit.
    expect(Hs2dGameMenuController.toString()).not.toContain('?.(');
  });

  it('does not pass synthetic screen wrappers into Roku-transpiled UI drawing', () => {
    // Roku component methods are callable through roBitmap/roScreen objects, but a plain
    // object with function-valued DrawText/DrawRect fields can transpile to a non-callable AA.
    expect(Hs2dGameMenuController.toString()).not.toContain('createTranslatedSurface');
  });

  it('renders a preview fallback when menu artwork is missing', () => {
    const sounds = audioManager();
    const ctx = context(sounds.bank);
    const controller = new Hs2dGameMenuController(definitions(1), ctx);
    const target = screen();
    vi.stubGlobal('CreateObject', vi.fn(() => ({
      GetWidth: vi.fn(() => 120),
      GetHeight: vi.fn(() => 32),
      Clear: vi.fn(),
      DrawText: vi.fn(() => true),
      DrawRect: vi.fn(() => true),
      DrawObject: vi.fn(() => true),
      DrawScaledObject: vi.fn(() => true),
      DrawRotatedObject: vi.fn(() => true),
    })));

    controller.render(target);

    expect(target.DrawObject).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('caches shell, page, and preview surfaces across stable renders', () => {
    const sounds = audioManager();
    const ctx = context(sounds.bank);
    const controller = new Hs2dGameMenuController(definitions(1), ctx);
    const target = screen();
    const createObject = vi.fn(() => ({
      GetWidth: vi.fn(() => 120),
      GetHeight: vi.fn(() => 32),
      Clear: vi.fn(),
      DrawText: vi.fn(() => true),
      DrawRect: vi.fn(() => true),
      DrawObject: vi.fn(() => true),
      DrawScaledObject: vi.fn(() => true),
      DrawRotatedObject: vi.fn(() => true),
    }));
    vi.stubGlobal('CreateObject', createObject);

    controller.render(target);
    const createCountAfterWarmup = createObject.mock.calls.length;
    target.DrawObject.mockClear();
    target.DrawRect.mockClear();

    controller.render(target);

    expect(createObject).toHaveBeenCalledTimes(createCountAfterWarmup);
    expect(target.DrawObject).toHaveBeenCalledTimes(3);
    expect(target.DrawRect).toHaveBeenCalledTimes(5);
    vi.unstubAllGlobals();
  });

  it('navigates to settings from the menu Settings button', () => {
    const sounds = audioManager();
    const ctx = context(sounds.bank);
    const controller = new Hs2dGameMenuController(definitions(1), ctx);

    controller.update(16, [input(3)]);
    controller.update(16, [input(6)]);

    expect(ctx.navigateToSettings).toHaveBeenCalled();
  });
});
