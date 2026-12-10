import { MINI_GOLF_TERRAIN_TILES } from './MiniGolfCourseData.generated';
import type { MiniGolfTerrainTileDefinition } from './MiniGolfCourseData';

/**
 * Terrain vocabulary for mini golf. The values behind each tile kind are
 * generated from the Tiled maps' tileset properties, so course art, physics
 * behavior, ramps, and elevation all share the same source.
 */

export type MiniGolfTile =
  'fairway' | 'rough' | 'green' | 'sand' | 'water' | 'wall' | 'bridge' | 'tee' | 'flower' | 'bumper' | 'tunnel'
  | 'plateau' | 'plateauEdge' | 'rampN' | 'rampS' | 'rampE' | 'rampW'
  | 'ice' | 'honey' | 'road' | 'flumeN' | 'flumeS' | 'flumeE' | 'flumeW' | 'gate';

const GATE_TILE_DEFINITION: MiniGolfTerrainTileDefinition = {
  kind: 'gate',
  gid: 1,
  uri: 'pkg:/asset-bundles/mini-golf/images/fairway.png',
  rollFriction: 1.08,
  landingRestitution: 0.48,
  groundHeight: 0,
  targetHeight: 0,
  rampUpX: 0,
  rampUpY: 0,
  flowX: 0,
  flowY: 0,
  groundBlocking: true,
  airBlocking: 'always',
  clearance: 0,
  solid: false,
};

const RAMP_UP_NONE = { x: 0, y: 0 };
const FLOW_NONE = { x: 0, y: 0 };
const TILE_DEFINITION_BY_KIND = buildTileDefinitionMap();
const RAMP_UP_BY_KIND = buildRampUpMap();
const FLOW_BY_KIND = buildFlowMap();

export const MINI_GOLF_TILE_URIS: Record<MiniGolfTile, string> = buildTileUriMap();
export const MINI_GOLF_TILE_GIDS: Record<MiniGolfTile, number> = buildTileGidMap();
export const MINI_GOLF_WALL_CLEARANCE = getMiniGolfTileDefinition('wall').clearance;
export const MINI_GOLF_BUMPER_CLEARANCE = getMiniGolfTileDefinition('bumper').clearance;
export const MINI_GOLF_TIER_HEIGHT = getGeneratedTierHeight();
export const MINI_GOLF_FLUME_CARRY_SPEED = 190;
export const MINI_GOLF_FLUME_PULL = 6;

function buildTileDefinitionMap(): Record<MiniGolfTile, MiniGolfTerrainTileDefinition> {
  const map = {} as Record<MiniGolfTile, MiniGolfTerrainTileDefinition>;
  for (let i = 0; i < MINI_GOLF_TERRAIN_TILES.length; i++) {
    const tile = MINI_GOLF_TERRAIN_TILES[i];
    map[tile.kind] = tile;
  }
  map.gate = GATE_TILE_DEFINITION;
  return map;
}

function buildRampUpMap(): Record<MiniGolfTile, { x: number; y: number }> {
  const map = {} as Record<MiniGolfTile, { x: number; y: number }>;
  for (let i = 0; i < MINI_GOLF_TERRAIN_TILES.length; i++) {
    const tile = MINI_GOLF_TERRAIN_TILES[i];
    map[tile.kind] = { x: tile.rampUpX, y: tile.rampUpY };
  }
  map.gate = RAMP_UP_NONE;
  return map;
}

function buildFlowMap(): Record<MiniGolfTile, { x: number; y: number }> {
  const map = {} as Record<MiniGolfTile, { x: number; y: number }>;
  for (let i = 0; i < MINI_GOLF_TERRAIN_TILES.length; i++) {
    const tile = MINI_GOLF_TERRAIN_TILES[i];
    map[tile.kind] = { x: tile.flowX, y: tile.flowY };
  }
  map.gate = FLOW_NONE;
  return map;
}

function buildTileUriMap(): Record<MiniGolfTile, string> {
  const map = {} as Record<MiniGolfTile, string>;
  for (let i = 0; i < MINI_GOLF_TERRAIN_TILES.length; i++) {
    const tile = MINI_GOLF_TERRAIN_TILES[i];
    map[tile.kind] = tile.uri;
  }
  map.gate = GATE_TILE_DEFINITION.uri;
  return map;
}

function buildTileGidMap(): Record<MiniGolfTile, number> {
  const map = {} as Record<MiniGolfTile, number>;
  for (let i = 0; i < MINI_GOLF_TERRAIN_TILES.length; i++) {
    const tile = MINI_GOLF_TERRAIN_TILES[i];
    map[tile.kind] = tile.gid;
  }
  map.gate = GATE_TILE_DEFINITION.gid;
  return map;
}

function getGeneratedTierHeight(): number {
  let height = 0;
  for (let i = 0; i < MINI_GOLF_TERRAIN_TILES.length; i++) {
    const tile = MINI_GOLF_TERRAIN_TILES[i];
    height = Math.max(height, tile.groundHeight, tile.targetHeight);
  }
  return height;
}

export function getMiniGolfTileDefinition(tile: MiniGolfTile): MiniGolfTerrainTileDefinition {
  return TILE_DEFINITION_BY_KIND[tile] ?? MINI_GOLF_TERRAIN_TILES[0];
}

export function miniGolfGidToTile(gid: number): MiniGolfTile {
  for (let i = 0; i < MINI_GOLF_TERRAIN_TILES.length; i++) {
    const definition = MINI_GOLF_TERRAIN_TILES[i];
    if (definition.gid === gid) {
      return definition.kind;
    }
  }
  return 'fairway';
}

/** Blocks a ball rolling on the ground. Tunnels are open passages at ground
 * level; closed gates are injected from the Tiled entities layer and block
 * through the same terrain interface as tile obstacles. */
export function isMiniGolfGroundBlockingTile(tile: MiniGolfTile): boolean {
  return getMiniGolfTileDefinition(tile).groundBlocking;
}

/**
 * Blocks a ball flying at height z (z is measured above the ball's local
 * ground tier). Plateau faces are handled by ground-height deltas in
 * MiniGolfBallFlight, not here.
 */
export function isMiniGolfAirBlockingTile(tile: MiniGolfTile, z: number): boolean {
  const definition = getMiniGolfTileDefinition(tile);
  if (definition.airBlocking === 'always') {
    return true;
  }
  if (definition.airBlocking === 'clearance') {
    return z < definition.clearance;
  }
  return false;
}

/** Base ground height (world px) of a tile. Ramps return 0 here; their
 * interpolated height needs the position inside the tile. */
export function getMiniGolfTileGroundHeight(tile: MiniGolfTile): number {
  return getMiniGolfTileDefinition(tile).groundHeight;
}

export function isMiniGolfRampTile(tile: MiniGolfTile): boolean {
  const definition = getMiniGolfTileDefinition(tile);
  return definition.targetHeight > 0 && (definition.rampUpX !== 0 || definition.rampUpY !== 0);
}

/** Unit direction pointing up-slope for ramp tiles ({0,0} otherwise). */
export function getMiniGolfRampUpDirection(tile: MiniGolfTile): { x: number; y: number } {
  if (!isMiniGolfRampTile(tile)) {
    return RAMP_UP_NONE;
  }
  return RAMP_UP_BY_KIND[tile] ?? RAMP_UP_NONE;
}

export function isMiniGolfFlumeTile(tile: MiniGolfTile): boolean {
  const flow = FLOW_BY_KIND[tile] ?? FLOW_NONE;
  return flow.x !== 0 || flow.y !== 0;
}

/** Unit flow direction for flume tiles ({0,0} otherwise). */
export function getMiniGolfTileFlowDirection(tile: MiniGolfTile): { x: number; y: number } {
  if (!isMiniGolfFlumeTile(tile)) {
    return FLOW_NONE;
  }
  return FLOW_BY_KIND[tile] ?? FLOW_NONE;
}

export function getMiniGolfTileRollFriction(tile: MiniGolfTile): number {
  return getMiniGolfTileDefinition(tile).rollFriction;
}

/** Vertical bounce kept on touchdown (scaled by the club's restitution). */
export function getMiniGolfTileLandingRestitution(tile: MiniGolfTile): number {
  return getMiniGolfTileDefinition(tile).landingRestitution;
}
