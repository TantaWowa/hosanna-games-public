import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '@hs-src/hosanna-game/audio';
import { GameBitmapCache, type GameBitmapLoader } from '@hs-src/hosanna-game/assets/GameBitmapCache';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameBitmapSource, GameScreen, GameSpriteHandle } from '@hs-src/hosanna-game/core/types';
import type { GameExampleContext } from '../types';
import { VerticalShooterLevelScene } from './VerticalShooterLevelScene';

/**
 * Performance Covenant enforcement (design doc §11): after the world is built
 * and prewarmed, a long simulated run — movement, auto-fire, hyperspace, and a
 * mid-run level restart — must allocate NO new platform objects on the hot
 * path: zero compositor sprites, zero regions, zero compositors, and pool
 * sizes bit-identical. (Cached text surfaces may reallocate when a status
 * line outgrows its surface; that is bounded, not per-frame.)
 */

const levelJson = readFileSync(join(process.cwd(), 'asset-bundles/native-shoot-em-up/levels/level-1.json'), 'utf8');

const BITMAP_SIZES: Array<[string, number, number]> = [
  ['tile-atlas', 1152, 128],
  ['enemy-atlas', 512, 128],
  ['projectile', 12, 42],
  ['ship', 96, 128],
  ['space-sky', 1920, 1080],
  ['space-parallax-far', 2240, 1232],
  ['space-parallax-near', 2080, 1232],
  ['space-moon', 397, 397],
  ['space-station', 589, 295],
  ['space-satellite', 359, 359],
  ['side-rocks', 300, 1080],
];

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
    CheckCollision: vi.fn(() => invalidish()),
    CheckMultipleCollisions: vi.fn(() => []),
    Remove: vi.fn(),
  };
}

function invalidish(): undefined {
  return undefined;
}

class StabilityBitmapLoader implements GameBitmapLoader {
  getOrCreate(uri: string): GameBitmapSource | undefined {
    for (let i = 0; i < BITMAP_SIZES.length; i++) {
      if (uri.indexOf(BITMAP_SIZES[i][0]) >= 0) {
        return fakeBitmap(BITMAP_SIZES[i][1], BITMAP_SIZES[i][2]);
      }
    }
    return fakeBitmap(64, 64);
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

function press(button: 'up' | 'down' | 'left' | 'right' | 'ok' | 'fastForward'): GameInput {
  return new GameInput({ buttonCode: -1, button, press: true });
}

function release(button: 'up' | 'down' | 'left' | 'right' | 'ok' | 'fastForward'): GameInput {
  return new GameInput({ buttonCode: -1, button, press: false, release: true });
}

describe('VerticalShooter pool stability (Performance Covenant C2/C3)', () => {
  const counters: PlatformCounters = { bitmaps: 0, compositors: 0, regions: 0, sprites: 0 };

  beforeEach(() => {
    counters.bitmaps = 0;
    counters.compositors = 0;
    counters.regions = 0;
    counters.sprites = 0;
    GameBitmapCache.setDefaultLoader(new StabilityBitmapLoader());
    vi.stubGlobal('hs_native_roku', vi.fn());
    vi.stubGlobal('ReadAsciiFile', () => levelJson);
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
          GetWidth: (): number => 16,
          GetHeight: (): number => 16,
          SetCollisionRectangle: vi.fn(),
          SetCollisionCircle: vi.fn(),
          SetPretranslation: vi.fn(),
        };
      }
      if (kind === 'roTimespan') {
        let marked = 0;
        return {
          Mark: vi.fn(() => {
            marked++;
          }),
          TotalMilliseconds: vi.fn(() => marked % 3),
        };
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

  it('allocates no platform objects across a 600-frame run with combat, hyperspace, and restart', () => {
    const context = {
      screenWidth: 1280,
      screenHeight: 720,
      assetBundles: [{ bundleId: 'native-shoot-em-up', state: 'ready', manifest: { assets: [] } }],
      audioManager: new AudioManager({}),
      navigateToMenu: vi.fn(),
      // Economy persistence rides settings; exercise it so coin banking on
      // restart/dispose is covered by the zero-allocation check too.
      settings: {},
      updateSetting: vi.fn(),
    } as unknown as GameExampleContext;
    const scene = new VerticalShooterLevelScene(context);
    const target = screen();

    const scripted: Record<number, GameInput[]> = {
      10: [press('down')],
      40: [release('down')],
      60: [press('left')],
      90: [release('left'), press('up')],
      150: [release('up')],
      170: [press('fastForward')],
      172: [release('fastForward')],
      300: [press('ok')], // restart mid-run
      302: [release('ok')],
      400: [press('right')],
      460: [release('right')],
    };

    const WARMUP_FRAMES = 140;
    const TOTAL_FRAMES = 600;
    let warmupCounters: PlatformCounters | undefined;
    let warmupSnapshot = '';
    for (let frame = 0; frame < TOTAL_FRAMES; frame++) {
      scene.update(16, scripted[frame] ?? []);
      scene.render(target);
      if (frame === WARMUP_FRAMES) {
        expect(scene.isReady).toBe(true);
        warmupCounters = { ...counters };
        warmupSnapshot = JSON.stringify(summarizePools(scene));
      }
    }

    expect(warmupCounters).toBeDefined();
    // not vacuous: the world really built pools and the run really created sprites
    const pools = summarizePools(scene);
    expect(pools.layerCount).toBeGreaterThan(0);
    expect(pools.spritePools.length).toBeGreaterThan(0);
    expect(warmupCounters!.sprites).toBeGreaterThan(30);
    expect(warmupCounters!.regions).toBeGreaterThan(9);
    const allowedStatusTextBitmaps = 4;
    expect(counters.sprites).toBe(warmupCounters?.sprites);
    expect(counters.regions).toBe(warmupCounters?.regions);
    expect(counters.compositors).toBe(warmupCounters?.compositors);
    expect(counters.bitmaps - (warmupCounters?.bitmaps ?? 0)).toBeLessThanOrEqual(allowedStatusTextBitmaps);
    expect(JSON.stringify(summarizePools(scene))).toBe(warmupSnapshot);
  });
});

interface PoolSummary {
  layerCount: number;
  tilePools: Array<{ id: string; poolSize: number }>;
  spritePools: Array<{ id: string; poolSize: number }>;
}

function summarizePools(scene: VerticalShooterLevelScene): PoolSummary {
  const snapshot = scene.getHs2dDebugSnapshot() as {
    scene?: { layerCount: number; tileLayers: Array<{ id: string; poolSize: number }>; spritePools: Array<{ id: string; poolSize: number }> };
  };
  const world = snapshot.scene;
  return {
    layerCount: world?.layerCount ?? -1,
    tilePools: (world?.tileLayers ?? []).map(layer => ({ id: layer.id, poolSize: layer.poolSize })),
    spritePools: (world?.spritePools ?? []).map(pool => ({ id: pool.id, poolSize: pool.poolSize })),
  };
}
