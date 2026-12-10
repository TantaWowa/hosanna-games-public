/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { GameBitmapCache } from '@hs-src/hosanna-game/assets/GameBitmapCache';
import type { GameBitmapSource, GameRegionSource, GameScreen } from '@hs-src/hosanna-game/core/types';
import { Hs2dWorld, type Hs2dRingTileLayer, type Hs2dWorldUpdateOptions } from '@hs-src/hosanna-game/hosanna2d';
import {
  POLICE_CHASE_VIEWPORT_HEIGHT,
  POLICE_CHASE_VIEWPORT_WIDTH,
  type PoliceChaseCity,
  type PoliceChaseTile,
} from './PoliceChaseCity';

const TILE_FRAME_SIZE = 64;
const CITY_ATLAS_FRAME_COUNT = 11;
const ROAD_TILE_COUNT = 3;
const ROAD_PLAIN = 0;
const ROAD_VERTICAL_MARKINGS = 1;
const ROAD_HORIZONTAL_MARKINGS = 2;
const GENERATED_BUILDING_FOOTPRINT = 3;
const GENERATED_TILE_COUNT = 4;
const CITY_ATLAS_REGION_OFFSET = GENERATED_TILE_COUNT - 1;
const ROAD_ASPHALT_COLOR = 0x2f3542ff;
const ROAD_MARKING_COLOR = 0xf8fafc66;
const BUILDING_FOOTPRINT_COLOR = 0x23272eff;

/**
 * The speed zoom never intentionally drops below 0.72. Leave a little safety
 * margin so the retained ring still covers interpolation/rounding without
 * growing beyond Roku's 2048px bitmap limit.
 */
const MIN_SPEED_ZOOM = 0.68;

/** Stable renderer counters exposed to Getaway City's device diagnostics. */
export interface PoliceChaseTerrainStats {
  visibleTiles: number;
  residentTiles: number;
  repaintedTiles: number;
  paintedTiles: number;
  clearOperations: number;
  composedRegions: number;
}

const EMPTY_STATS: PoliceChaseTerrainStats = {
  visibleTiles: 0,
  residentTiles: 0,
  repaintedTiles: 0,
  paintedTiles: 0,
  clearOperations: 0,
  composedRegions: 0,
};

/**
 * Shared-HS2D terrain renderer for Getaway City.
 *
 * The old controller retained and scaled bespoke 1024px ground chunks. This
 * layer instead feeds the city grid into Hs2dRingTileLayer, so camera movement,
 * tile-boundary recycling, crop composition, clear elision, and Roku surface
 * limits all use the same framework path as the tilemap performance rigs.
 */
export class PoliceChaseTerrainRenderer {
  private readonly bitmapCache = new GameBitmapCache();
  private readonly tileKinds: number[];
  private readonly regions: GameRegionSource[] = [];
  private readonly cameraUpdate: Hs2dWorldUpdateOptions = {
    x: 0,
    y: 0,
    scale: 1,
    viewportWidth: 0,
    viewportHeight: 0,
    updateSpriteLayers: false,
  };
  private readonly retainedStats: PoliceChaseTerrainStats = {
    visibleTiles: 0,
    residentTiles: 0,
    repaintedTiles: 0,
    paintedTiles: 0,
    clearOperations: 0,
    composedRegions: 0,
  };
  private generatedTiles?: TerrainSurface;
  private world?: Hs2dWorld;
  private layer?: Hs2dRingTileLayer;

  constructor(
    private readonly city: PoliceChaseCity,
    private readonly cityTileUri: string,
    private readonly viewportWidth: number,
    private readonly viewportHeight: number,
  ) {
    this.tileKinds = buildPoliceChaseTerrainKinds(city);
    this.cameraUpdate.viewportWidth = viewportWidth;
    this.cameraUpdate.viewportHeight = viewportHeight;
  }

  /**
   * Bind the interpolated gameplay target to the HS2D camera. The returned
   * camera is the clamped framework camera and is the source of truth for all
   * remaining custom actor/building projections in the same frame.
   */
  update(cameraX: number, cameraY: number, scale: number): boolean {
    const world = this.ensureWorld();
    if (!world) {
      return false;
    }
    this.cameraUpdate.x = cameraX;
    this.cameraUpdate.y = cameraY;
    this.cameraUpdate.scale = scale;
    world.update(this.cameraUpdate);
    return true;
  }

  render(screen: GameScreen): boolean {
    const world = this.world;
    if (!world) {
      return false;
    }
    world.render(screen);
    return true;
  }

  getCameraX(): number {
    const world = this.world;
    return world ? world.camera.x : 0;
  }

  getCameraY(): number {
    const world = this.world;
    return world ? world.camera.y : 0;
  }

  getScale(): number {
    const world = this.world;
    return world ? world.camera.scale : 1;
  }

  getStats(): PoliceChaseTerrainStats {
    const layer = this.layer;
    if (!layer) {
      return EMPTY_STATS;
    }
    const stats = layer.getStats();
    this.retainedStats.visibleTiles = stats.visibleTiles;
    this.retainedStats.residentTiles = stats.poolSize;
    this.retainedStats.repaintedTiles = stats.repaintedTiles;
    this.retainedStats.paintedTiles = stats.paintedTiles;
    this.retainedStats.clearOperations = stats.clearOperations;
    this.retainedStats.composedRegions = stats.composedRegions;
    return this.retainedStats;
  }

  dispose(): void {
    const world = this.world;
    if (world) {
      world.dispose();
    }
    this.world = undefined;
    this.layer = undefined;
    this.generatedTiles = undefined;
    this.regions.length = 0;
    this.bitmapCache.dispose();
  }

  private ensureWorld(): Hs2dWorld | undefined {
    if (this.world) {
      return this.world;
    }
    if (!this.ensureRegions()) {
      return undefined;
    }
    const fitScale = Math.min(
      this.viewportWidth / POLICE_CHASE_VIEWPORT_WIDTH,
      this.viewportHeight / POLICE_CHASE_VIEWPORT_HEIGHT,
    );
    const world = Hs2dWorld.create({
      x: 0,
      y: 0,
      viewportWidth: this.viewportWidth,
      viewportHeight: this.viewportHeight,
      worldWidth: this.city.worldWidth,
      worldHeight: this.city.worldHeight,
      scale: 1,
      clearColor: 0x161b24ff,
    });
    this.layer = world.addTileLayer({
      id: 'police-chase:terrain',
      mode: 'dynamic',
      renderMode: 'ring-surface',
      tileWidth: this.city.tileSize,
      tileHeight: this.city.tileSize,
      worldColumns: this.city.width,
      worldRows: this.city.height,
      tileKinds: this.tileKinds,
      regions: this.regions,
      minScale: fitScale * MIN_SPEED_ZOOM,
      poolPadding: 0,
      preparationTileBudget: 0,
      clearColor: 0x161b24ff,
    });
    this.world = world;
    return world;
  }

  private ensureRegions(): boolean {
    if (this.regions.length > 0) {
      return true;
    }
    const atlas = this.bitmapCache.getOrCreate(this.cityTileUri);
    if (!atlas || atlas.GetWidth() < TILE_FRAME_SIZE * CITY_ATLAS_FRAME_COUNT || atlas.GetHeight() < TILE_FRAME_SIZE) {
      return false;
    }
    const generated = createTerrainSurface(TILE_FRAME_SIZE * GENERATED_TILE_COUNT, TILE_FRAME_SIZE);
    if (!generated) {
      return false;
    }
    paintCleanRoadTiles(generated);
    generated.DrawRect(
      GENERATED_BUILDING_FOOTPRINT * TILE_FRAME_SIZE,
      0,
      TILE_FRAME_SIZE,
      TILE_FRAME_SIZE,
      BUILDING_FOOTPRINT_COLOR,
    );
    this.generatedTiles = generated;
    for (let i = 0; i < GENERATED_TILE_COUNT; i++) {
      this.regions.push(createTerrainRegion(generated, i * TILE_FRAME_SIZE, 0, TILE_FRAME_SIZE, TILE_FRAME_SIZE));
    }
    // Road frame 0 is deliberately skipped. That atlas underlay replaced the
    // clean asphalt in 6f7fb65 and made every road cell visibly noisy. All
    // other authored terrain frames remain available through their old ids.
    for (let frame = 1; frame <= 7; frame++) {
      this.regions.push(createTerrainRegion(atlas, frame * TILE_FRAME_SIZE, 0, TILE_FRAME_SIZE, TILE_FRAME_SIZE));
    }
    return true;
  }
}

/**
 * Build the immutable HS2D region index grid once. Road markings are selected
 * from neighbouring cells exactly like the pre-6f7fb65 renderer, but are now
 * normal atlas tiles rather than DrawRect commands baked into custom chunks.
 */
export function buildPoliceChaseTerrainKinds(city: PoliceChaseCity): number[] {
  const kinds: number[] = [];
  for (let cellY = 0; cellY < city.height; cellY++) {
    for (let cellX = 0; cellX < city.width; cellX++) {
      kinds.push(regionIndexForCell(city, cellX, cellY));
    }
  }
  return kinds;
}

export function regionIndexForCell(city: PoliceChaseCity, cellX: number, cellY: number): number {
  const kind = city.kindAtCell(cellX, cellY);
  if (kind === 'road') {
    const verticalLane = isRoad(city, cellX - 1, cellY) && isRoad(city, cellX + 1, cellY)
      && !isRoad(city, cellX - 2, cellY) && !isRoad(city, cellX + 2, cellY);
    const horizontalLane = isRoad(city, cellX, cellY - 1) && isRoad(city, cellX, cellY + 1)
      && !isRoad(city, cellX, cellY - 2) && !isRoad(city, cellX, cellY + 2);
    if (verticalLane && !horizontalLane) {
      return ROAD_VERTICAL_MARKINGS;
    }
    if (horizontalLane && !verticalLane) {
      return ROAD_HORIZONTAL_MARKINGS;
    }
    return ROAD_PLAIN;
  }
  if (kind === 'building') {
    return GENERATED_BUILDING_FOOTPRINT;
  }
  return CITY_ATLAS_REGION_OFFSET + cityAtlasFrameFor(kind);
}

function isRoad(city: PoliceChaseCity, cellX: number, cellY: number): boolean {
  return city.kindAtCell(cellX, cellY) === 'road';
}

function cityAtlasFrameFor(kind: PoliceChaseTile): number {
  if (kind === 'alley') return 1;
  if (kind === 'sidewalk') return 2;
  if (kind === 'grass') return 3;
  if (kind === 'water') return 4;
  if (kind === 'ramp') return 5;
  if (kind === 'garage') return 6;
  return 7;
}

function paintCleanRoadTiles(surface: TerrainSurface): void {
  surface.DrawRect(0, 0, TILE_FRAME_SIZE * ROAD_TILE_COUNT, TILE_FRAME_SIZE, ROAD_ASPHALT_COLOR);
  const stripe = Math.max(3, TILE_FRAME_SIZE * 0.06);
  const verticalX = ROAD_VERTICAL_MARKINGS * TILE_FRAME_SIZE + TILE_FRAME_SIZE / 2 - stripe / 2;
  surface.DrawRect(verticalX, TILE_FRAME_SIZE * 0.08, stripe, TILE_FRAME_SIZE * 0.36, ROAD_MARKING_COLOR);
  surface.DrawRect(verticalX, TILE_FRAME_SIZE * 0.58, stripe, TILE_FRAME_SIZE * 0.36, ROAD_MARKING_COLOR);
  const horizontalX = ROAD_HORIZONTAL_MARKINGS * TILE_FRAME_SIZE;
  surface.DrawRect(horizontalX + TILE_FRAME_SIZE * 0.08, TILE_FRAME_SIZE / 2 - stripe / 2, TILE_FRAME_SIZE * 0.36, stripe, ROAD_MARKING_COLOR);
  surface.DrawRect(horizontalX + TILE_FRAME_SIZE * 0.58, TILE_FRAME_SIZE / 2 - stripe / 2, TILE_FRAME_SIZE * 0.36, stripe, ROAD_MARKING_COLOR);
}

type TerrainSurface = GameBitmapSource & {
  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean;
};

function createTerrainSurface(width: number, height: number): TerrainSurface | undefined {
  return CreateObject<TerrainSurface>('roBitmap', { width, height, AlphaEnable: false } as unknown as string);
}

function createTerrainRegion(source: GameBitmapSource, x: number, y: number, width: number, height: number): GameRegionSource {
  // @ts-expect-error - Roku accepts roRegion bitmap region args, but the shared global overload is narrower.
  return CreateObject<GameRegionSource>('roRegion', source, x, y, width, height);
}
