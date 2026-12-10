/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '@hs-src/hosanna-game/audio';
import { GameBitmapCache, type GameBitmapLoader } from '@hs-src/hosanna-game/assets/GameBitmapCache';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameBitmapSource, GameScreen, GameSpriteHandle } from '@hs-src/hosanna-game/core/types';
import type { HosanaptorGameContext } from './HosanaptorGameContext';
import { HosanaptorLevelScene } from './HosanaptorLevelScene';

/**
 * HR3 run-loop + per-level rebuild behavior. Complements the source-structural
 * gate (HosanaptorLevelScene.test.ts) and the pool-stability covenant
 * (HosanaptorPoolStability.test.ts) with live behavior checks: input routing per
 * run state and the per-level art rebuild (world tear-down + texture flush) at a
 * level boundary.
 */

function fakeBitmap(width: number, height: number): GameBitmapSource {
  return {
    GetWidth: () => width,
    GetHeight: () => height,
    Clear: vi.fn(),
    Finish: vi.fn(),
    DrawObject: vi.fn(() => true),
    DrawScaledObject: vi.fn(() => true),
    DrawRotatedObject: vi.fn(() => true),
    DrawText: vi.fn(() => true),
    DrawRect: vi.fn(() => true),
    getDrawSource: () => undefined,
  } as unknown as GameBitmapSource;
}

function fakeSprite(): GameSpriteHandle {
  return {
    MoveTo: vi.fn(), MoveOffset: vi.fn(), GetX: vi.fn(() => 0), GetY: vi.fn(() => 0),
    SetZ: vi.fn(), GetZ: vi.fn(() => 0), SetDrawableFlag: vi.fn(), GetDrawableFlag: vi.fn(() => true),
    SetMemberFlags: vi.fn(), GetMemberFlags: vi.fn(() => 0), SetCollidableFlags: vi.fn(), GetCollidableFlags: vi.fn(() => 0),
    SetRegion: vi.fn(), GetRegion: vi.fn(), OffsetRegion: vi.fn(), SetData: vi.fn(), GetData: vi.fn(),
    CheckCollision: vi.fn(() => undefined), CheckMultipleCollisions: vi.fn(() => []), Remove: vi.fn(),
  };
}

class LoopBitmapLoader implements GameBitmapLoader {
  getOrCreate(_uri: string): GameBitmapSource | undefined {
    return fakeBitmap(128, 128);
  }
  preload(uri: string): HsPromise<GameBitmapSource> {
    return new HsPromise<GameBitmapSource>(resolve => resolve(this.getOrCreate(uri) as GameBitmapSource));
  }
}

function screen(): GameScreen {
  return {
    Clear: vi.fn(), DrawObject: vi.fn(() => true), DrawScaledObject: vi.fn(() => true),
    DrawRotatedObject: vi.fn(() => true), DrawText: vi.fn(() => true), DrawRect: vi.fn(() => true),
  };
}

function press(button: 'up' | 'down' | 'left' | 'right' | 'ok' | 'back'): GameInput {
  return new GameInput({ buttonCode: -1, button, press: true });
}

function remotePress(button: 'up' | 'down' | 'left' | 'right'): GameInput {
  return new GameInput({ buttonCode: -1, button, press: true, deviceType: 'remote' });
}

function remoteRelease(button: 'up' | 'down' | 'left' | 'right'): GameInput {
  return new GameInput({ buttonCode: -1, button, release: true, deviceType: 'remote' });
}

function makeContext(): HosanaptorGameContext {
  return {
    screenWidth: 1280,
    screenHeight: 720,
    assetBundles: [{ bundleId: 'hosanaptor', state: 'ready', manifest: { assets: [] } }],
    audioManager: new AudioManager({}),
    navigateToMenu: vi.fn(),
    updateSetting: vi.fn(),
  } as unknown as HosanaptorGameContext;
}

describe('Hosanaptor run loop (HR3)', () => {
  beforeEach(() => {
    GameBitmapCache.setDefaultLoader(new LoopBitmapLoader());
    vi.stubGlobal('hs_native_roku', vi.fn());
    vi.stubGlobal('CreateObject', vi.fn((kind: string, options: { width?: number; height?: number }) => {
      if (kind === 'roBitmap') return fakeBitmap(options?.width ?? 64, options?.height ?? 64);
      if (kind === 'roCompositor') {
        return {
          SetDrawTo: vi.fn(), Draw: vi.fn(), DrawAll: vi.fn(),
          NewSprite: vi.fn(() => fakeSprite()), NewAnimatedSprite: vi.fn(), AnimationTick: vi.fn(),
          ChangeMatchingRegions: vi.fn(),
        };
      }
      if (kind === 'roRegion') {
        return { GetWidth: (): number => 128, GetHeight: (): number => 128, SetCollisionRectangle: vi.fn(), SetCollisionCircle: vi.fn(), SetPretranslation: vi.fn(), Offset: vi.fn() };
      }
      if (kind === 'roTimespan') {
        let marked = 0;
        return { Mark: vi.fn(() => { marked++; }), TotalMilliseconds: vi.fn(() => marked % 3) };
      }
      throw new Error('no platform object in tests: ' + kind);
    }));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function buildReadyScene(settleStartupInput = true): { scene: HosanaptorLevelScene; target: GameScreen } {
    const scene = new HosanaptorLevelScene(makeContext());
    const target = screen();
    for (let i = 0; i < 5 && !scene.isReady; i++) {
      scene.update(16, []);
      scene.render(target);
    }
    expect(scene.isReady).toBe(true);
    if (settleStartupInput) {
      for (let i = 0; i < 15; i++) scene.update(16, []);
    }
    return { scene, target };
  }

  it('drops an orphaned Right press during gameplay startup instead of flying to the margin', () => {
    const { scene } = buildReadyScene(false);
    const startX = (scene as any).snapshot.player.x;

    // This models a Roku press queued during menu -> gameplay replacement whose
    // matching release was consumed by the old scene.
    scene.update(16, [remotePress('right')]);
    for (let i = 0; i < 14; i++) scene.update(16, []);

    expect((scene as any).input.right).toBe(false);
    expect((scene as any).snapshot.player.x).toBeCloseTo(startX, 5);

    // Once the short transition guard expires, intentional movement works normally.
    scene.update(16, [remotePress('right')]);
    expect((scene as any).input.right).toBe(true);
  });

  it('starts a fresh playing run (level 1) and routes movement to the sim', () => {
    const { scene } = buildReadyScene();
    const sim = (scene as any).sim;
    expect(sim.getState()).toBe('playing');
    expect((scene as any).snapshot.level).toBe(1);
    // A right press sets the held input flag the sim integrates.
    scene.update(16, [press('right')]);
    expect((scene as any).input.right).toBe(true);
  });

  it('remote tap: half speed for the whole tap, direction held for the min-tap window, clears on release', () => {
    const { scene } = buildReadyScene();
    const input = (scene as any).input;
    // A REMOTE directional press runs at half speed (the small-precise-step fix) and holds
    // the direction for the min-tap window.
    scene.update(16, [remotePress('left')]);
    expect(input.left).toBe(true);
    expect(input.movementScale).toBe(0.5);

    // An immediate release (well within the 96ms remote min-tap) is DEFERRED — the press
    // is still held so the tap steps a visible, deterministic amount (no instant stop).
    scene.update(1, [remoteRelease('left')]);
    expect(input.left).toBe(true);
    // The half-speed scale lasts the whole tap (it only expires for sustained holds).
    expect(input.movementScale).toBe(0.5);

    // Once the min-tap window (96ms) has elapsed, the deferred release takes effect and
    // the remote half-speed scale clears with the last active direction.
    for (let i = 0; i < 7; i++) {
      scene.update(16, []);
    }
    expect(input.left).toBe(false);
    expect(input.movementScale).toBeUndefined();
  });

  it('remote HOLD: IR repeat presses do NOT re-arm the half-speed window — a sustained hold flies continuously at full speed', () => {
    const { scene } = buildReadyScene();
    const input = (scene as any).input;
    scene.update(16, [remotePress('right')]);
    expect(input.movementScale).toBe(0.5);
    // An IR remote delivers a HOLD as the same press repeated ~every 100ms (no release
    // between). Those repeats must not re-arm the half-speed tap window — re-arming made
    // the ship surge 0.5x->1x->0.5x in phases. Past remoteTapFullSpeedAfterMs (280ms) the
    // scale expires for good and the hold runs at full speed, direction held throughout.
    for (let i = 1; i <= 24; i++) {
      const repeats = i % 6 === 0 ? [remotePress('right')] : []; // repeat ~every 96ms
      scene.update(16, repeats);
      expect(input.right).toBe(true); // never drops mid-hold
    }
    // 384ms in (> 280ms), with repeats still arriving: full speed.
    expect(input.movementScale).toBeUndefined();
  });

  it('rebuilds the world + flushes decoded textures when the sim advances a level', () => {
    const { scene, target } = buildReadyScene();
    const sim = (scene as any).sim;
    const cacheBefore = (scene as any).bitmapCache;
    const worldBefore = (scene as any).world;
    expect((scene as any).builtLevel).toBe(1);

    // Jump the sim to level 2 (dev path: level=2, state='playing'); the scene must
    // detect the level change and rebuild the world for level-2 art, flushing the
    // prior level's decoded bitmaps (new bitmap cache instance).
    sim.startDevLevel(2);
    scene.update(16, []);

    expect((scene as any).builtLevel).toBe(2);
    expect((scene as any).bitmapCache).not.toBe(cacheBefore);
    expect((scene as any).world).not.toBe(worldBefore);

    // The world rebuilds on the next ready poll and combat resumes on level-2 art.
    for (let i = 0; i < 5 && !scene.isReady; i++) {
      scene.update(16, []);
      scene.render(target);
    }
    expect(scene.isReady).toBe(true);
    expect((scene as any).snapshot.level).toBe(2);
    // Level-2 enemy art (gunship) is now in the enemy region map.
    expect((scene as any).enemyRegionIndex['gunship']).toBeGreaterThanOrEqual(0);
  });

  it('drops a nuke on a double-tap of OK (two presses within the window)', () => {
    const { scene } = buildReadyScene();
    const sim = (scene as any).sim;
    const nukeSpy = vi.spyOn(sim, 'triggerNuke');
    // A single OK press does NOT nuke (it arms the charge-hold gesture instead).
    scene.update(16, [press('ok')]);
    expect(nukeSpy).not.toHaveBeenCalled();
    // A second OK press on the next frame (16ms < DOUBLE_TAP_NUKE_MS) IS a double-tap.
    scene.update(16, [press('ok')]);
    expect(nukeSpy).toHaveBeenCalledTimes(1);
  });

  it('does NOT nuke when the two OK presses are too far apart (charge hold, not double-tap)', () => {
    const { scene } = buildReadyScene();
    const sim = (scene as any).sim;
    const nukeSpy = vi.spyOn(sim, 'triggerNuke');
    scene.update(16, [press('ok')]);
    // ~600ms of empty frames pass before the second press — well past the double-tap
    // window — so the second press is a fresh tap (a charge hold gesture), not a nuke.
    for (let i = 0; i < 40; i++) {
      scene.update(16, []);
    }
    scene.update(16, [press('ok')]);
    expect(nukeSpy).not.toHaveBeenCalled();
  });

  it('Back while playing quits to the Hosanaptor menu (sim flipped to a real menu state), never the launcher', () => {
    const { scene } = buildReadyScene();
    const sim = (scene as any).sim;
    const fakeGame = { pushScene: vi.fn(), replaceScene: vi.fn() };
    scene.onEnter(fakeGame as any);

    scene.update(16, [press('back')]);

    expect(sim.getState()).toBe('menu');
    expect(sim.getSnapshot().menu?.options.length).toBeGreaterThan(0);
    expect(fakeGame.replaceScene).toHaveBeenCalledTimes(1);
    expect(fakeGame.pushScene).not.toHaveBeenCalled();
  });

  it('Play opens the pause overlay; its Quit returns the shared sim to a real menu state for the next launch', () => {
    const { scene } = buildReadyScene();
    const sim = (scene as any).sim;
    const fakeGame = { pushScene: vi.fn(), replaceScene: vi.fn() };
    scene.onEnter(fakeGame as any);

    scene.update(16, [press('play')]);
    expect(sim.getState()).toBe('playing');
    expect(fakeGame.pushScene).toHaveBeenCalledTimes(1);
    const pauseScene = fakeGame.pushScene.mock.calls[0][0] as any;
    pauseScene.options.onQuit();

    expect(sim.getState()).toBe('menu');
    expect(sim.getSnapshot().menu?.options.length).toBeGreaterThan(0);
    expect(fakeGame.replaceScene).toHaveBeenCalledTimes(1);
  });

  it('returns to the main menu when the death continue window expires', () => {
    const { scene } = buildReadyScene();
    const sim = (scene as any).sim;
    const fakeGame = { pushScene: vi.fn(), replaceScene: vi.fn() };
    scene.onEnter(fakeGame as any);

    sim.state = 'dead';
    sim.runOutcome = 'dead';
    sim.continueOfferMs = 0;
    sim.endPauseMs = 1;
    scene.update(16, []);

    expect(sim.getState()).toBe('menu');
    expect(sim.getSnapshot().menu?.options.length).toBeGreaterThan(0);
    expect(fakeGame.replaceScene).toHaveBeenCalledTimes(1);
  });

  it('returns directly to the main menu when OK is pressed after a death with no continue available', () => {
    const { scene } = buildReadyScene();
    const sim = (scene as any).sim;
    const fakeGame = { pushScene: vi.fn(), replaceScene: vi.fn() };
    scene.onEnter(fakeGame as any);

    sim.state = 'dead';
    sim.runOutcome = 'dead';
    sim.continueOfferMs = 0;
    sim.endPauseMs = 1000;
    sim.credits = 0;
    (scene as any).snapshot = sim.getSnapshot();
    scene.update(16, [press('ok')]);

    expect(sim.getState()).toBe('menu');
    expect(sim.getSnapshot().menu?.options.length).toBeGreaterThan(0);
    expect(fakeGame.replaceScene).toHaveBeenCalledTimes(1);
  });

  it('routes shop cursor + buy/launch input to the sim while in the shop', () => {
    const { scene } = buildReadyScene();
    const sim = (scene as any).sim;
    // Force the shop state via the sim's internal flow: clear -> shop.
    sim.state = 'shop';
    sim.shopSelection = 0;
    scene.update(16, []);
    const moveSpy = vi.spyOn(sim, 'moveShopCursor');
    const confirmSpy = vi.spyOn(sim, 'confirmShopSelection');
    scene.update(16, [press('down')]);
    scene.update(16, [press('ok')]);
    expect(moveSpy).toHaveBeenCalledWith(1);
    expect(confirmSpy).toHaveBeenCalled();
  });
});
