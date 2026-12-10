import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameInput } from '../../hosanna-game/core/GameInput';
import type { Hs2dRingTileLayerStats } from '../../hosanna-game/hosanna2d';
import type { GameExampleContext } from '../types';
import { H2dTilemapModeDemoController } from './H2dTilemapModeDemoController';

const sceneSurfaces: ReturnType<typeof createSurface>[] = [];

function context(): GameExampleContext {
  return {
    screenWidth: 1920,
    screenHeight: 1080,
    targetProfile: 'roku',
    assetBundles: [],
    navigateToMenu: vi.fn(),
  } as unknown as GameExampleContext;
}

function input(button: ConstructorParameters<typeof GameInput>[0]['button'], options: { held?: boolean; release?: boolean } = {}): GameInput {
  return new GameInput({
    buttonCode: 0,
    button,
    press: !options.held && !options.release,
    held: options.held,
    release: options.release,
  });
}

function createSurface(width: number, height: number) {
  return {
    GetWidth: vi.fn(() => width),
    GetHeight: vi.fn(() => height),
    Clear: vi.fn(),
    Finish: vi.fn(),
    DrawText: vi.fn(() => true),
    DrawRect: vi.fn(() => true),
    DrawObject: vi.fn(() => true),
    DrawScaledObject: vi.fn(() => true),
    DrawRotatedObject: vi.fn(() => true),
  };
}

function createSprite() {
  return {
    MoveTo: vi.fn(),
    SetDrawableFlag: vi.fn(),
    SetRegion: vi.fn(),
    Remove: vi.fn(),
  };
}

function stubRokuObjects(): void {
  vi.stubGlobal('hs_native_roku', vi.fn());
  vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
    if (type === 'roFontRegistry') {
      return { GetDefaultFont: vi.fn(() => ({})) };
    }
    if (type === 'roBitmap') {
      const source = args[0];
      if (typeof source === 'object' && source !== null) {
        const dimensions = source as { width: number; height: number };
        const surface = createSurface(dimensions.width, dimensions.height);
        sceneSurfaces.push(surface);
        return surface;
      }
      return createSurface(48, 48);
    }
    if (type === 'roRegion') {
      const width = Number(args[3]);
      const height = Number(args[4]);
      return {
        GetWidth: vi.fn(() => width),
        GetHeight: vi.fn(() => height),
        Offset: vi.fn(),
      };
    }
    if (type === 'roCompositor') {
      return {
        SetDrawTo: vi.fn(),
        Draw: vi.fn(),
        DrawAll: vi.fn(),
        NewSprite: vi.fn(() => createSprite()),
        NewAnimatedSprite: vi.fn(() => createSprite()),
        AnimationTick: vi.fn(),
        ChangeMatchingRegions: vi.fn(),
      };
    }
    throw new Error('Unexpected CreateObject type: ' + type);
  }));
}

describe('H2dTilemapModeDemoController', () => {
  beforeEach(() => {
    sceneSurfaces.length = 0;
    stubRokuObjects();
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('uses a native-tile-sized 3840x2160 stress map with four times a 1080p viewport area', () => {
    const controller = new H2dTilemapModeDemoController(context(), 'dynamic');

    const snapshot = controller.getDiagnosticSnapshot();

    expect(snapshot).toMatchObject({
      mode: 'dynamic',
      mapColumns: 80,
      mapRows: 45,
      tileSize: 48,
      tileCount: 3600,
      worldWidth: 3840,
      worldHeight: 2160,
      scrollSpeed: 600,
      zoom: 1,
      isAutoScrolling: true,
    });
    expect(snapshot.worldWidth * snapshot.worldHeight).toBe(1920 * 1080 * 4);
  });

  it('cycles explicit screen-pixel scroll speeds and applies them consistently', () => {
    const controller = new H2dTilemapModeDemoController(context(), 'dynamic');

    controller.update(0, [input('replay')]);
    controller.update(0, [input('play')]);
    expect(controller.getDiagnosticSnapshot().scrollSpeed).toBe(1200);

    controller.update(80, [input('right')]);
    controller.update(0, [input('right', { release: true })]);
    expect(controller.getDiagnosticSnapshot().cameraX).toBeCloseTo(96);

    controller.update(0, [input('play')]);
    expect(controller.getDiagnosticSnapshot().scrollSpeed).toBe(120);
    controller.update(80, [input('right')]);
    expect(controller.getDiagnosticSnapshot().cameraX).toBeCloseTo(105.6);
  });

  it('starts a repeatable 60Hz-calibrated auto-scroll tour and restarts it with OK', () => {
    const controller = new H2dTilemapModeDemoController(context(), 'dynamic');

    controller.update(1000 / 60, []);

    const scrolling = controller.getDiagnosticSnapshot();
    expect(scrolling.isAutoScrolling).toBe(true);
    expect(scrolling.cameraX).toBeCloseTo(10);
    expect(scrolling.cameraY).toBeCloseTo(5);
    expect(scrolling.cameraStepScreenX).toBeCloseTo(10);
    expect(scrolling.cameraStepScreenY).toBeCloseTo(5);

    controller.update(0, [input('replay')]);
    controller.update(1000 / 60, []);
    expect(controller.getDiagnosticSnapshot()).toMatchObject({
      isAutoScrolling: false,
      cameraX: scrolling.cameraX,
      cameraY: scrolling.cameraY,
    });

    controller.update(0, [input('ok')]);
    expect(controller.getDiagnosticSnapshot()).toMatchObject({
      isAutoScrolling: true,
      cameraX: 0,
      cameraY: 0,
      zoom: 1,
    });
  });

  it('supports held zoom controls and clamps travel to the expanded world bounds', () => {
    const controller = new H2dTilemapModeDemoController(context(), 'dynamic');

    controller.update(0, [input('replay')]);
    controller.update(80, [input('fastForward')]);
    controller.update(0, [input('fastForward', { release: true })]);
    expect(controller.getDiagnosticSnapshot().zoom).toBe(1.11);

    controller.update(0, [input('ok')]);
    controller.update(0, [input('replay')]);
    for (let i = 0; i < 50; i++) {
      controller.update(80, i === 0 ? [input('right'), input('down')] : []);
    }
    expect(controller.getDiagnosticSnapshot()).toMatchObject({ cameraX: 1920, cameraY: 1080 });
  });

  it('constructs an HS2D ring tile layer and composes zoom directly to screen', () => {
    const controller = new H2dTilemapModeDemoController(context(), 'dynamic');
    const target = createSurface(1920, 1080);

    controller.render(target);
    const stats = controller.getDiagnosticSnapshot().tileStats;
    expect(stats?.poolSize).toBe(41 * 24);
    expect(stats?.visibleTiles).toBeGreaterThan(800);
    expect(stats).toMatchObject({ preparationEnabled: false, preparationTileBudget: 0 });
    expect(sceneSurfaces).toHaveLength(2);
    expect(sceneSurfaces[0].GetWidth()).toBe(1968);
    expect(sceneSurfaces[0].GetHeight()).toBe(1152);
    expect(sceneSurfaces[1].GetWidth()).toBe(1852);
    expect(sceneSurfaces[1].GetHeight()).toBe(300);

    controller.update(80, [input('fastForward')]);
    controller.render(target);
    const zoomDrawCalls = target.DrawScaledObject.mock.calls;
    const zoomDraw = zoomDrawCalls[zoomDrawCalls.length - 1];
    // The toroidal overscan stays internal and persistent; the current crop is
    // scaled straight to the screen without another viewport bitmap.
    expect(Math.abs(Number(zoomDraw?.[0]))).toBe(0);
    expect(Math.abs(Number(zoomDraw?.[1]))).toBe(0);
    expect(Number(zoomDraw?.[2])).toBeGreaterThan(1);
    expect(Number(zoomDraw?.[3])).toBeGreaterThan(1);
    expect(sceneSurfaces).toHaveLength(2);
  });

  it('constructs the bounded static chunk renderer and exposes semantic static counters', () => {
    const controller = new H2dTilemapModeDemoController(context(), 'static');
    const target = createSurface(1920, 1080);

    controller.render(target);
    const snapshot = controller.getHs2dDebugSnapshot();

    expect(snapshot).toMatchObject({
      mode: 'static',
      tileCount: 3600,
      visibleTiles: 920,
      residentTiles: 3600,
      residentChunks: 12,
      frameTilePaints: 0,
      frameComposeBlits: 4,
      surfaceRedraws: 12,
      initialTilePaints: 3600,
    });
    expect(snapshot.tileStats).toMatchObject({
      renderMode: 'cached-chunks',
      poolSize: 12,
      visibleTiles: 920,
      residentTiles: 3600,
      paintedTiles: 3600,
      composedChunks: 4,
      surfaceRedraws: 12,
    });
    expect(sceneSurfaces).toHaveLength(13);
    for (let i = 0; i < 12; i++) {
      expect(sceneSurfaces[i].GetWidth()).toBe(960);
      expect(sceneSurfaces[i].GetHeight()).toBe(720);
      expect(sceneSurfaces[i].GetWidth()).toBeLessThanOrEqual(2048);
      expect(sceneSurfaces[i].GetHeight()).toBeLessThanOrEqual(2048);
    }
    expect(sceneSurfaces[12].GetWidth()).toBe(1852);
    expect(sceneSurfaces[12].GetHeight()).toBe(300);
    expect(target.DrawObject).toHaveBeenCalledWith(0, 0, expect.anything());
    expect(target.DrawScaledObject).not.toHaveBeenCalled();

    controller.update(0, [input('replay')]);
    for (let i = 0; i < 50; i++) {
      controller.update(80, i === 0 ? [input('right'), input('down')] : []);
    }
    expect(controller.getDiagnosticSnapshot()).toMatchObject({ cameraX: 1920, cameraY: 1080 });
    controller.update(0, [input('right', { release: true }), input('down', { release: true })]);
    controller.update(80, [input('fastForward')]);
    controller.update(0, [input('fastForward', { release: true })]);
    controller.render(target);
    expect(controller.getDiagnosticSnapshot().zoom).toBe(1.11);
    expect(target.DrawScaledObject).toHaveBeenCalled();
  });

  it('samples retained engine stats once per actual update while redrawing HUD at most four times per second', () => {
    const controller = new H2dTilemapModeDemoController(context(), 'dynamic');
    const target = createSurface(1920, 1080);
    controller.render(target);
    const layer = (controller as unknown as { tileLayer: { getStats(): unknown } }).tileLayer;
    const getStats = vi.spyOn(layer, 'getStats');
    const hudSurface = sceneSurfaces[1];
    expect(hudSurface.DrawText).toHaveBeenCalledTimes(8);

    controller.drawHud(target);
    controller.drawHud(target);
    controller.update(249, []);
    controller.render(target);

    expect(getStats).toHaveBeenCalledTimes(1);
    expect(target.DrawText).not.toHaveBeenCalled();
    expect(hudSurface.DrawText).toHaveBeenCalledTimes(8);

    controller.update(1, []);
    expect(getStats).toHaveBeenCalledTimes(2);
    controller.render(target);
    expect(hudSurface.DrawText).toHaveBeenCalledTimes(16);

    controller.drawHud(target);
    const firstStats = controller.getDiagnosticSnapshot().tileStats;
    expect(controller.getDiagnosticSnapshot().tileStats).toBe(firstStats);
    expect(getStats).toHaveBeenCalledTimes(2);
  });

  it('publishes every proof-critical ring counter in bounded one-second windows', () => {
    const controller = new H2dTilemapModeDemoController(context(), 'dynamic');
    const target = createSurface(1920, 1080);
    controller.render(target);
    const initialStats = controller.getDiagnosticSnapshot().tileStats as Hs2dRingTileLayerStats;
    const layer = (controller as unknown as { tileLayer: { getStats(): Hs2dRingTileLayerStats } }).tileLayer;
    const getStats = vi.spyOn(layer, 'getStats').mockImplementation(() => initialStats);

    initialStats.paintedTiles = 3;
    initialStats.preparedTiles = 2;
    initialStats.clearOperations = 1;
    initialStats.preparedStripBlits = 1;
    initialStats.fallbackStrips = 0;
    initialStats.deadlinePreparedTiles = 1;
    initialStats.preparationEnabled = true;
    initialStats.preparationTileBudget = 16;
    controller.update(17, []);

    initialStats.paintedTiles = 7;
    initialStats.preparedTiles = 4;
    initialStats.clearOperations = 2;
    initialStats.preparedStripBlits = 2;
    initialStats.fallbackStrips = 1;
    initialStats.deadlinePreparedTiles = 3;
    controller.update(17, []);

    initialStats.paintedTiles = 0;
    initialStats.preparedTiles = 0;
    initialStats.clearOperations = 0;
    initialStats.preparedStripBlits = 0;
    initialStats.fallbackStrips = 0;
    initialStats.deadlinePreparedTiles = 0;
    for (let i = 0; i < 57; i++) controller.update(17, []);

    expect(controller.getHs2dDebugSnapshot()).toMatchObject({
      maxAtlasPaints: 7,
      maxPreparedTiles: 4,
      maxClearOperations: 2,
      totalPreparedStripBlits: 3,
      totalFallbackStrips: 1,
      maxDeadlinePreparedTiles: 3,
      preparationEnabled: true,
      preparationTileBudget: 16,
    });
    expect(getStats).toHaveBeenCalledTimes(59);

    // String rasterization remains cold work, but the published proof values
    // are visible on the next retained HUD redraw.
    controller.render(target);
    const hudSurface = sceneSurfaces[1];
    const hudLines = hudSurface.DrawText.mock.calls.map((call) => String(call[0]));
    expect(hudLines).toContain('Ring slots/visible 984/920  1s max atlas/prep/clear 7/4/2  prepared/direct strips 3/1');
    expect(hudLines).toEqual(expect.arrayContaining([
      expect.stringContaining('1s max deadline prep 3  preparation ON budget 16'),
    ]));

    // The next complete window contains no renderer work and replaces, rather
    // than accumulates onto, the prior boundary event.
    for (let i = 0; i < 59; i++) controller.update(17, []);
    expect(controller.getHs2dDebugSnapshot()).toMatchObject({
      maxAtlasPaints: 0,
      maxPreparedTiles: 0,
      maxClearOperations: 0,
      totalPreparedStripBlits: 0,
      totalFallbackStrips: 0,
      maxDeadlinePreparedTiles: 0,
    });
    expect(getStats).toHaveBeenCalledTimes(118);
  });

  it('reports stable 60Hz pacing and flags a long catch-up frame', () => {
    const smooth = new H2dTilemapModeDemoController(context(), 'dynamic');
    for (let i = 0; i < 20; i++) {
      smooth.update(16, []);
      smooth.update(17, []);
      smooth.update(17, []);
    }

    expect(smooth.getDiagnosticSnapshot()).toMatchObject({
      fps: 60,
      minFrameMs: 16,
      maxFrameMs: 17,
      lateFrames: 0,
      bunchedFrames: 0,
      duplicateCameraFrames: 0,
      catchUpCameraFrames: 0,
    });
    expect(smooth.getDiagnosticSnapshot().averageFrameMs).toBeCloseTo(1000 / 60);
    expect(smooth.getDiagnosticSnapshot().frameJitterMs).toBeGreaterThan(0);

    const bunched = new H2dTilemapModeDemoController(context(), 'dynamic');
    bunched.update(33, []);
    for (let i = 0; i < 57; i++) bunched.update(17, []);
    const bunchedSnapshot = bunched.getDiagnosticSnapshot();
    expect(bunchedSnapshot).toMatchObject({
      lateFrames: 1,
      bunchedFrames: 1,
      catchUpCameraFrames: 1,
    });
    expect(bunchedSnapshot.maxFrameMs).toBe(33);
    expect(bunchedSnapshot.maxCameraStepScreen).toBeCloseTo(19.8);
  });

  it('preserves reflected auto-tour distance across long frame-time partitions', () => {
    const exactSixty = new H2dTilemapModeDemoController(context(), 'dynamic');
    const integerSixty = new H2dTilemapModeDemoController(context(), 'dynamic');
    const coarse = new H2dTilemapModeDemoController(context(), 'dynamic');

    for (let i = 0; i < 600; i++) exactSixty.update(1000 / 60, []);
    for (let i = 0; i < 200; i++) {
      integerSixty.update(16, []);
      integerSixty.update(17, []);
      integerSixty.update(17, []);
    }
    for (let i = 0; i < 125; i++) coarse.update(80, []);

    const exact = exactSixty.getDiagnosticSnapshot();
    const integer = integerSixty.getDiagnosticSnapshot();
    const partitioned = coarse.getDiagnosticSnapshot();
    expect(exact.cameraX).toBeCloseTo(1680);
    expect(exact.cameraY).toBeCloseTo(840);
    expect(integer.cameraX).toBeCloseTo(exact.cameraX);
    expect(integer.cameraY).toBeCloseTo(exact.cameraY);
    expect(partitioned.cameraX).toBeCloseTo(exact.cameraX);
    expect(partitioned.cameraY).toBeCloseTo(exact.cameraY);
  });
});
