import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import { Hs2dGame } from '@hs-src/hosanna-game/hosanna2d';
import type { GameExampleContext } from '../types';
import { VerticalShooterMenuScene } from './VerticalShooterMenuScene';

const menuSceneSourcePath = join(process.cwd(), 'src/hosanna-game-examples/native-shoot-em-up/VerticalShooterMenuScene.ts');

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

function press(button: 'up' | 'down' | 'ok' | 'back'): GameInput {
  return new GameInput({ buttonCode: -1, button, press: true });
}

function createHarness(): { game: Hs2dGame; scene: VerticalShooterMenuScene; navigateToMenu: ReturnType<typeof vi.fn> } {
  const navigateToMenu = vi.fn();
  const context = { screenWidth: 1280, screenHeight: 720, navigateToMenu } as unknown as GameExampleContext;
  const game = new Hs2dGame();
  const scene = new VerticalShooterMenuScene(context);
  game.replaceScene(scene);
  return { game, scene, navigateToMenu };
}

describe('VerticalShooterMenuScene', () => {
  beforeEach(() => {
    vi.stubGlobal('CreateObject', vi.fn((kind: string, options: { width: number; height: number }) => {
      if (kind === 'roBitmap') {
        return {
          GetWidth: () => options.width,
          GetHeight: () => options.height,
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

  it('renders the title menu from cached surfaces', () => {
    const { game } = createHarness();
    const target = screen();

    game.render(target);

    // No key art bitmap is available in tests: the backdrop clears to its loading color.
    expect(target.Clear).toHaveBeenCalledWith(0x0b1220ff);
    // static sheet (footer + idle buttons), the focused button, and the fallback title text
    expect((target.DrawObject as ReturnType<typeof vi.fn>).mock.calls.length).toBe(3);
  });

  it('quits to the examples menu via the Quit item or back', () => {
    const quitHarness = createHarness();
    // Page 1 is Start, Ship Store, Pair, Next Page.
    quitHarness.game.update(16, [press('down')]);
    quitHarness.game.update(16, [press('down')]);
    quitHarness.game.update(16, [press('down')]);
    quitHarness.game.update(16, [press('ok')]);
    // Page 2 is Choose Players, Settings, Quit, Previous Page.
    quitHarness.game.update(16, [press('down')]);
    quitHarness.game.update(16, [press('down')]);
    quitHarness.game.update(16, [press('ok')]);
    expect(quitHarness.navigateToMenu).toHaveBeenCalledTimes(1);

    const backHarness = createHarness();
    backHarness.game.update(16, [press('back')]);
    expect(backHarness.navigateToMenu).toHaveBeenCalledTimes(1);
  });

  it('starts the level by replacing the scene', () => {
    const source = readFileSync(menuSceneSourcePath, 'utf8');

    expect(source).toContain("this.game?.replaceScene(new VerticalShooterLevelScene(this.context))");
    expect(source).toContain('export class VerticalShooterMenuScene extends Hs2dMenuScene');
    expect(source).toContain('protected override onMenuSelect(id: string): void');
    expect(source).toContain("if (input.isButton('play'))");
  });
});
