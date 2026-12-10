import { describe, expect, it, vi } from 'vitest';
import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import { CityChunkRenderer } from './PoliceChaseGameController';

interface ChunkDrawProbe {
  drawCroppedSurface(
    screen: GameScreen,
    surface: unknown,
    regions: unknown[],
    regionIndex: number,
    surfW: number,
    surfH: number,
    screenX: number,
    screenY: number,
    scale: number,
    screenWidth: number,
    screenHeight: number,
  ): void;
}

interface ChunkReadinessProbe {
  builtCount: number;
  wallSurfaces: unknown[];
  cityTileRegions: unknown[];
  cityTileRegionsReady: boolean;
  isReady(): boolean;
  enableProceduralAtlasFallback(): void;
}

describe('CityChunkRenderer', () => {
  it('reports retained-chunk readiness and can unblock a missing optional atlas', () => {
    const renderer = Object.create(CityChunkRenderer.prototype) as unknown as ChunkReadinessProbe;
    renderer.wallSurfaces = new Array(30);
    renderer.builtCount = 29;
    renderer.cityTileRegions = [{}];
    renderer.cityTileRegionsReady = false;

    expect(renderer.isReady()).toBe(false);
    renderer.builtCount = 30;
    expect(renderer.isReady()).toBe(true);

    renderer.enableProceduralAtlasFallback();
    expect(renderer.cityTileRegionsReady).toBe(true);
    expect(renderer.cityTileRegions).toEqual([]);
  });

  it('derives fractional-zoom scales from shared snapped chunk edges', () => {
    const drawScaledObject = vi.fn(() => true);
    const screen = { DrawScaledObject: drawScaledObject } as unknown as GameScreen;
    const renderer = Object.create(CityChunkRenderer.prototype) as unknown as ChunkDrawProbe;
    const surface = {};
    const chunkWidth = 100;
    const scale = 1.005;

    // Exercise several fractional camera offsets. The right edge of the first
    // chunk must exactly equal the left edge of its neighbour every time.
    for (const screenX of [0.1, 0.4, -0.6]) {
      drawScaledObject.mockClear();
      renderer.drawCroppedSurface(screen, surface, [], 0, chunkWidth, 80, screenX, 10.25, scale, 1920, 1080);
      renderer.drawCroppedSurface(screen, surface, [], 1, chunkWidth, 80, screenX + chunkWidth * scale, 10.25, scale, 1920, 1080);

      expect(drawScaledObject).toHaveBeenCalledTimes(2);
      const first = drawScaledObject.mock.calls[0];
      const second = drawScaledObject.mock.calls[1];
      const firstRightEdge = first[0] + first[2] * chunkWidth;
      expect(firstRightEdge).toBe(second[0]);
    }
  });
});
