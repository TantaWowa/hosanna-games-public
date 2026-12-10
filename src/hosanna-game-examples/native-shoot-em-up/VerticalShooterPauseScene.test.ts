import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '@hs-src/hosanna-game/audio';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import { Hs2dGame, Hs2dScene } from '@hs-src/hosanna-game/hosanna2d';
import { VerticalShooterPauseScene, type VerticalShooterPauseSceneOptions } from './VerticalShooterPauseScene';

const levelSceneSourcePath = join(process.cwd(), 'src/hosanna-game-examples/native-shoot-em-up/VerticalShooterLevelScene.ts');

class TraceLevelScene extends Hs2dScene {
  updates = 0;
  renders = 0;

  override update(_deltaMs: number, _inputs: GameInput[]): void {
    this.updates++;
  }

  override render(_screen: GameScreen): void {
    this.renders++;
  }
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

function press(button: 'up' | 'down' | 'ok' | 'play' | 'back'): GameInput {
  return new GameInput({ buttonCode: -1, button, press: true });
}

interface PauseHarness {
  game: Hs2dGame;
  level: TraceLevelScene;
  audio: AudioManager;
  musicResource: { Pause: ReturnType<typeof vi.fn>; Resume: ReturnType<typeof vi.fn> };
  restarts: number[];
  quits: number[];
}

function pauseGame(overrides: Partial<VerticalShooterPauseSceneOptions> = {}): PauseHarness {
  const musicResource = {
    Trigger: vi.fn(),
    PlayLoop: vi.fn().mockReturnValue(true),
    Pause: vi.fn().mockReturnValue(true),
    Resume: vi.fn().mockReturnValue(true),
    Stop: vi.fn(),
  };
  const audio = new AudioManager({ music: musicResource });
  audio.playMusic('music', 0.5);
  const harness: PauseHarness = { game: new Hs2dGame(), level: new TraceLevelScene(), audio, musicResource, restarts: [], quits: [] };
  harness.game.replaceScene(harness.level);
  harness.game.pushScene(new VerticalShooterPauseScene({
    screenWidth: 1280,
    screenHeight: 720,
    audioManager: audio,
    onRestart: () => harness.restarts.push(1),
    onQuit: () => harness.quits.push(1),
    ...overrides,
  }));
  return harness;
}

describe('VerticalShooterPauseScene', () => {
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
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('freezes the level scene below, draws the menu, and backgrounds music', () => {
    const harness = pauseGame();
    const target = screen();

    harness.game.update(16, []);
    harness.game.render(target);

    expect(harness.level.updates).toBe(0);
    expect(harness.level.renders).toBe(1);
    expect(harness.musicResource.Pause).toHaveBeenCalledTimes(1);
    // panel backdrop + cached menu surfaces (static sheet + focused button)
    expect(target.DrawRect).toHaveBeenCalledWith(expect.any(Number), expect.any(Number), 360, expect.any(Number), 0x111827dd);
    expect((target.DrawObject as ReturnType<typeof vi.fn>).mock.calls.length).toBe(2);
  });

  it('continue (ok on first item) resumes the level and music', () => {
    const harness = pauseGame();

    harness.game.update(16, [press('ok')]);
    harness.game.update(16, []);

    expect(harness.game.getCurrentScene()).toBe(harness.level);
    expect(harness.level.updates).toBe(1);
    expect(harness.musicResource.Resume).toHaveBeenCalledTimes(1);
    expect(harness.restarts).toHaveLength(0);
  });

  it('play and back are continue shortcuts', () => {
    const playHarness = pauseGame();
    playHarness.game.update(16, [press('play')]);
    expect(playHarness.game.getCurrentScene()).toBe(playHarness.level);

    const backHarness = pauseGame();
    backHarness.game.update(16, [press('back')]);
    expect(backHarness.game.getCurrentScene()).toBe(backHarness.level);
  });

  it('selects with up/down (wrapping) and restarts via the second item', () => {
    const harness = pauseGame();

    harness.game.update(16, [press('down')]);
    harness.game.update(16, [press('ok')]);

    expect(harness.restarts).toHaveLength(1);
    expect(harness.quits).toHaveLength(0);
    expect(harness.game.getCurrentScene()).toBe(harness.level);
    expect(harness.musicResource.Resume).toHaveBeenCalledTimes(1);
  });

  it('quits via the third item (up wraps to it) without popping first', () => {
    const harness = pauseGame();

    harness.game.update(16, [press('up')]);
    harness.game.update(16, [press('ok')]);

    expect(harness.quits).toHaveLength(1);
    expect(harness.restarts).toHaveLength(0);
  });

  it('is pushed by the level scene with restart and quit wiring', () => {
    const source = readFileSync(levelSceneSourcePath, 'utf8');

    expect(source).toContain("if (this.isReady && isHs2dInputButton(input, 'play') && !input.release)");
    expect(source).toContain('this.game?.pushScene(new VerticalShooterPauseScene({');
    expect(source).toContain('audioManager: this.context.audioManager');
    expect(source).toContain('controlManager: this.context.controlManager');
    expect(source).toContain('onRestart: () => this.restartLevel()');
    expect(source).toContain('onQuit: () => this.context.navigateToMenu()');
  });
});
