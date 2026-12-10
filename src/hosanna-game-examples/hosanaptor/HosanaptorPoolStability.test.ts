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
 * Performance Covenant enforcement (pool-stability, mirrors
 * VerticalShooterPoolStability): after the world is built, a long simulated
 * combat run — flying, auto-firing, killing enemies and spawning fresh waves,
 * grabbing pickups, building score/combo — must allocate NO new platform objects
 * on the hot path. Compositor sprites, regions, and compositors stay bit-frozen
 * across hundreds of frames of entity churn (cached HUD text bitmaps may grow a
 * little as strings change; that is bounded, not per-frame).
 */

interface PlatformCounters {
  bitmaps: number;
  compositors: number;
  regions: number;
  sprites: number;
}

function fakeBitmap(width: number, height: number): GameBitmapSource {
  return {
    GetWidth: () => width,
    GetHeight: () => height,
    Clear: vi.fn(),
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
    MoveTo: vi.fn(),
    MoveOffset: vi.fn(),
    GetX: vi.fn(() => 0),
    GetY: vi.fn(() => 0),
    SetZ: vi.fn(),
    GetZ: vi.fn(() => 0),
    SetDrawableFlag: vi.fn(),
    GetDrawableFlag: vi.fn(() => true),
    SetMemberFlags: vi.fn(),
    GetMemberFlags: vi.fn(() => 0),
    SetCollidableFlags: vi.fn(),
    GetCollidableFlags: vi.fn(() => 0),
    SetRegion: vi.fn(),
    GetRegion: vi.fn(),
    OffsetRegion: vi.fn(),
    SetData: vi.fn(),
    GetData: vi.fn(),
    CheckCollision: vi.fn(() => undefined),
    CheckMultipleCollisions: vi.fn(() => []),
    Remove: vi.fn(),
  };
}

class StabilityBitmapLoader implements GameBitmapLoader {
  getOrCreate(_uri: string): GameBitmapSource | undefined {
    return fakeBitmap(128, 128);
  }

  preload(uri: string): HsPromise<GameBitmapSource> {
    return new HsPromise<GameBitmapSource>(resolve => resolve(this.getOrCreate(uri) as GameBitmapSource));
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

function press(button: 'up' | 'down' | 'left' | 'right' | 'ok'): GameInput {
  return new GameInput({ buttonCode: -1, button, press: true });
}

function release(button: 'up' | 'down' | 'left' | 'right' | 'ok'): GameInput {
  return new GameInput({ buttonCode: -1, button, press: false, release: true });
}

describe('Hosanaptor pool stability (Performance Covenant)', () => {
  const counters: PlatformCounters = { bitmaps: 0, compositors: 0, regions: 0, sprites: 0 };

  beforeEach(() => {
    counters.bitmaps = 0;
    counters.compositors = 0;
    counters.regions = 0;
    counters.sprites = 0;
    GameBitmapCache.setDefaultLoader(new StabilityBitmapLoader());
    vi.stubGlobal('hs_native_roku', vi.fn());
    vi.stubGlobal('CreateObject', vi.fn((kind: string, options: { width?: number; height?: number }) => {
      if (kind === 'roBitmap') {
        counters.bitmaps++;
        return fakeBitmap(options?.width ?? 64, options?.height ?? 64);
      }
      if (kind === 'roCompositor') {
        counters.compositors++;
        return {
          SetDrawTo: vi.fn(),
          Draw: vi.fn(),
          DrawAll: vi.fn(),
          NewSprite: vi.fn(() => {
            counters.sprites++;
            return fakeSprite();
          }),
          NewAnimatedSprite: vi.fn(),
          AnimationTick: vi.fn(),
          ChangeMatchingRegions: vi.fn(),
        };
      }
      if (kind === 'roRegion') {
        counters.regions++;
        return {
          GetWidth: (): number => 128,
          GetHeight: (): number => 128,
          SetCollisionRectangle: vi.fn(),
          SetCollisionCircle: vi.fn(),
          SetPretranslation: vi.fn(),
          Offset: vi.fn(),
        };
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

  it('allocates no platform objects across a 900-frame combat run with spawning, kills, and pickups', () => {
    const context = {
      screenWidth: 1280,
      screenHeight: 720,
      assetBundles: [{ bundleId: 'hosanaptor', state: 'ready', manifest: { assets: [] } }],
      audioManager: new AudioManager({}),
      navigateToMenu: vi.fn(),
      updateSetting: vi.fn(),
    } as unknown as HosanaptorGameContext;
    const scene = new HosanaptorLevelScene(context);
    const target = screen();

    // Fly around so the ship dodges and the wave system keeps spawning fresh
    // enemies (auto-fire is on by default, so projectiles churn constantly).
    const scripted: Record<number, GameInput[]> = {
      20: [press('left')],
      80: [release('left'), press('right')],
      140: [release('right'), press('up')],
      200: [release('up'), press('down')],
      260: [release('down'), press('left')],
      340: [release('left')],
      420: [press('right')],
      500: [release('right'), press('up')],
      560: [release('up')],
      640: [press('left')],
      720: [release('left'), press('down')],
      800: [release('down')],
    };

    const WARMUP_FRAMES = 360;
    const TOTAL_FRAMES = 900;
    let warmupCounters: PlatformCounters | undefined;
    let warmupSnapshot = '';
    let sawCombat = false;
    for (let frame = 0; frame < TOTAL_FRAMES; frame++) {
      scene.update(16, scripted[frame] ?? []);
      scene.render(target);
      const snap = (scene as any).snapshot;
      if (snap && (snap.enemies.length > 0 || snap.playerProjectiles.length > 0)) {
        sawCombat = true;
      }
      if (frame === WARMUP_FRAMES) {
        expect(scene.isReady).toBe(true);
        warmupCounters = { ...counters };
        warmupSnapshot = JSON.stringify(summarizePools(scene));
      }
    }

    expect(warmupCounters).toBeDefined();
    // Not vacuous: the world really built pools, real combat happened, and the
    // warmup window already minted the sprites/regions the run uses.
    const pools = summarizePools(scene);
    expect(pools.layerCount).toBeGreaterThan(0);
    expect(pools.spritePools.length).toBeGreaterThan(0);
    expect(sawCombat).toBe(true);
    expect(warmupCounters!.sprites).toBeGreaterThan(100);
    expect(warmupCounters!.regions).toBeGreaterThan(10);
    const allowedHudTextBitmaps = 6;
    expect(counters.sprites).toBe(warmupCounters?.sprites);
    expect(counters.regions).toBe(warmupCounters?.regions);
    expect(counters.compositors).toBe(warmupCounters?.compositors);
    expect(counters.bitmaps - (warmupCounters?.bitmaps ?? 0)).toBeLessThanOrEqual(allowedHudTextBitmaps);
    expect(JSON.stringify(summarizePools(scene))).toBe(warmupSnapshot);
  });
});

interface PoolSummary {
  layerCount: number;
  spritePools: Array<{ id: string; poolSize: number }>;
}

function summarizePools(scene: HosanaptorLevelScene): PoolSummary {
  const world = (scene as any).world;
  const snapshot = world?.getSnapshot?.() as { layerCount: number; spritePools: Array<{ id: string; poolSize: number }> } | undefined;
  return {
    layerCount: snapshot?.layerCount ?? -1,
    spritePools: (snapshot?.spritePools ?? []).map((pool: { id: string; poolSize: number }) => ({ id: pool.id, poolSize: pool.poolSize })),
  };
}
