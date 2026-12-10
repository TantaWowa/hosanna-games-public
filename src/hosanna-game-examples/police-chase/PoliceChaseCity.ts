import { TileMap, TileMapLayerContext, TileMapLayerOptions, TileMapSize } from '@hs-src/hosanna-game/tile-map/TileMap';

const TILE_SIZE = 64;
const CITY_WIDTH = 96;
const CITY_HEIGHT = 72;
const VIEWPORT_WIDTH = 914;
const VIEWPORT_HEIGHT = 514;

export const POLICE_CHASE_TILE_SIZE = TILE_SIZE;
export const POLICE_CHASE_CITY_WIDTH = CITY_WIDTH;
export const POLICE_CHASE_CITY_HEIGHT = CITY_HEIGHT;
export const POLICE_CHASE_VIEWPORT_WIDTH = VIEWPORT_WIDTH;
export const POLICE_CHASE_VIEWPORT_HEIGHT = VIEWPORT_HEIGHT;

export type PoliceChaseTile = 'road' | 'alley' | 'sidewalk' | 'building' | 'grass' | 'water' | 'ramp' | 'garage';

export interface PoliceChasePoint {
  x: number;
  y: number;
}

const PIXEL_URI = 'pkg:/asset-bundles/police-chase/images/pixel.png';

// Manhattan grid: 3-wide avenues on fixed pitches. Center column of each
// avenue is the lane traffic/waypoints follow.
const AVENUE_XS = [2, 14, 26, 38, 50, 62, 74, 86];
const STREET_YS = [2, 12, 22, 32, 42, 52, 62, 68];
const AVENUE_WIDTH = 3;
// River runs vertically between the x=50 and x=62 avenues. Streets bridge it
// only at these rows; the ramp row jumps it instead.
const RIVER_X = 56;
const RIVER_WIDTH = 4;
const BRIDGE_YS = [12, 52];
const RAMP_STREET_Y = 32;
// Secret garages: 1-wide tunnel mouths carved into the outer lane of a few
// avenues (AVENUE_X + 2), dotted across the map. Rolling through one hides you
// from the cops and cools heat fast. Kept off the reserved spawn/objective/
// pickup lanes so the terrain assertions still hold.
const GARAGE_CELLS: PoliceChasePoint[] = [
  { x: 4, y: 27 },
  { x: 16, y: 47 },
  { x: 28, y: 6 },
  { x: 40, y: 18 },
  { x: 52, y: 58 },
  { x: 64, y: 18 },
  { x: 76, y: 58 },
];
const GARAGE_LENGTH = 3;

// TileMap layer as a class: getTileUri / getTileKind / isTileVisible are
// interface METHOD signatures now (HS-1138), so the compiler emits them raw (no
// hs_function_create wrapper) and the engine calls them directly with the full
// (gid, context) arity. A class is required rather than an object literal:
// method-shorthand on an anonymous literal is rejected by HS-1024, and an arrow
// assigned to a method-signature slot is rejected by HS-1135.
class PoliceChaseCityLayer implements TileMapLayerOptions<PoliceChaseTile> {
  readonly id = 'city';
  readonly zIndex = 0;
  readonly mapSize: TileMapSize = { width: CITY_WIDTH, height: CITY_HEIGHT };
  readonly tileSize: TileMapSize = { width: TILE_SIZE, height: TILE_SIZE };
  readonly data: readonly number[];

  constructor(kinds: readonly PoliceChaseTile[]) {
    this.data = kinds.map((kind) => tileToGid(kind));
  }

  getTileUri(_gid: number, _context: TileMapLayerContext): string {
    return PIXEL_URI;
  }

  getTileKind(gid: number, _context: TileMapLayerContext): PoliceChaseTile {
    return gidToTile(gid);
  }

  isTileVisible(gid: number, _context: TileMapLayerContext): boolean {
    return gid !== 0;
  }
}

/**
 * The static city: tile kinds plus the spawn/route data the sim systems are
 * seeded from. Built once per game; every query is allocation-free.
 */
export class PoliceChaseCity {
  readonly width = CITY_WIDTH;
  readonly height = CITY_HEIGHT;
  readonly tileSize = TILE_SIZE;
  readonly kinds: PoliceChaseTile[];
  readonly tileMap: TileMap<PoliceChaseTile>;
  // Start in the outer eastbound lane, not the centre lane used by the
  // civilian traffic loop. This keeps a fresh run genuinely cold instead of
  // putting the coasting player on a near-immediate collision course.
  readonly playerSpawnCell: PoliceChasePoint = { x: 27, y: 32 };
  /** Ordered nearest-to-downtown first: the pool activates units in order,
   * so the opening wave comes from close by and reinforcements from the
   * edges as heat rises. */
  readonly policeSpawnCells: PoliceChasePoint[] = [
    { x: 51, y: 33 },
    { x: 15, y: 53 },
    { x: 39, y: 69 },
    { x: 75, y: 13 },
    { x: 27, y: 13 },
    { x: 63, y: 63 },
    { x: 3, y: 3 },
    { x: 87, y: 3 },
    { x: 3, y: 69 },
    { x: 87, y: 69 },
    { x: 75, y: 53 },
    { x: 27, y: 69 },
  ];
  /** Drop-off objective cells, spread so every run criss-crosses the city. */
  readonly objectiveCells: PoliceChasePoint[] = [
    { x: 87, y: 13 },
    { x: 3, y: 53 },
    { x: 63, y: 69 },
    { x: 15, y: 3 },
    { x: 75, y: 33 },
    { x: 27, y: 63 },
    { x: 51, y: 13 },
    { x: 39, y: 43 },
  ];
  readonly patrolLoopCells: PoliceChasePoint[] = [
    { x: 3, y: 3 },
    { x: 87, y: 3 },
    { x: 87, y: 69 },
    { x: 3, y: 69 },
  ];
  /** Rectangular block circuits (cell coords); traffic follows lane centers. */
  readonly trafficLoopCells: PoliceChasePoint[][] = [
    [{ x: 15, y: 13 }, { x: 39, y: 13 }, { x: 39, y: 33 }, { x: 15, y: 33 }],
    [{ x: 3, y: 43 }, { x: 27, y: 43 }, { x: 27, y: 63 }, { x: 3, y: 63 }],
    [{ x: 63, y: 3 }, { x: 87, y: 3 }, { x: 87, y: 23 }, { x: 63, y: 23 }],
    [{ x: 63, y: 33 }, { x: 87, y: 33 }, { x: 87, y: 53 }, { x: 63, y: 53 }],
    [{ x: 3, y: 3 }, { x: 27, y: 3 }, { x: 27, y: 23 }, { x: 3, y: 23 }],
    [{ x: 39, y: 43 }, { x: 51, y: 43 }, { x: 51, y: 63 }, { x: 39, y: 63 }],
  ];
  readonly pickupCells: PoliceChasePoint[] = [];

  constructor() {
    this.kinds = buildCityTerrain();
    this.collectPickupCells();
    this.tileMap = new TileMap<PoliceChaseTile>({
      layers: [
        new PoliceChaseCityLayer(this.kinds),
      ],
    });
  }

  get worldWidth(): number {
    return this.tileMap.worldWidth;
  }

  get worldHeight(): number {
    return this.tileMap.worldHeight;
  }

  kindAtCell(cellX: number, cellY: number): PoliceChaseTile {
    if (cellX < 0 || cellY < 0 || cellX >= CITY_WIDTH || cellY >= CITY_HEIGHT) {
      return 'building';
    }
    return this.kinds[cellY * CITY_WIDTH + cellX] ?? 'building';
  }

  kindAtWorld(x: number, y: number): PoliceChaseTile {
    return this.kindAtCell(Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE));
  }

  isBlockingAtWorld(x: number, y: number): boolean {
    return isBlockingTile(this.kindAtWorld(x, y));
  }

  /** Terrain drag on drive speed; 0 means the tile cannot be driven at all. */
  speedFactorAtWorld(x: number, y: number): number {
    const kind = this.kindAtWorld(x, y);
    if (kind === 'sidewalk') {
      return 0.55;
    }
    if (kind === 'grass') {
      return 0.5;
    }
    if (kind === 'ramp') {
      return 1.12;
    }
    if (isBlockingTile(kind)) {
      return 0;
    }
    return 1;
  }

  /** A secret garage the player can duck into to shake pursuit. */
  isGarageAtWorld(x: number, y: number): boolean {
    return this.kindAtWorld(x, y) === 'garage';
  }

  /** Cell-walk between two world points; buildings block sight lines. */
  hasLineOfSight(fromX: number, fromY: number, toX: number, toY: number): boolean {
    let cellX = Math.floor(fromX / TILE_SIZE);
    let cellY = Math.floor(fromY / TILE_SIZE);
    const endX = Math.floor(toX / TILE_SIZE);
    const endY = Math.floor(toY / TILE_SIZE);
    const deltaX = Math.abs(endX - cellX);
    const deltaY = Math.abs(endY - cellY);
    const stepX = cellX < endX ? 1 : -1;
    const stepY = cellY < endY ? 1 : -1;
    let error = deltaX - deltaY;
    // Worst-case walk is bounded by the grid diagonal; guard regardless.
    let remaining = deltaX + deltaY + 1;
    while (remaining > 0) {
      if (this.kindAtCell(cellX, cellY) === 'building') {
        return false;
      }
      if (cellX === endX && cellY === endY) {
        return true;
      }
      const doubled = error * 2;
      if (doubled > -deltaY) {
        error -= deltaY;
        cellX += stepX;
      }
      if (doubled < deltaX) {
        error += deltaX;
        cellY += stepY;
      }
      remaining--;
    }
    return true;
  }

  cellCenter(cell: PoliceChasePoint): PoliceChasePoint {
    return {
      x: cell.x * TILE_SIZE + TILE_SIZE / 2,
      y: cell.y * TILE_SIZE + TILE_SIZE / 2,
    };
  }

  private collectPickupCells(): void {
    // Mid-block lane spots: between intersections on avenue and street
    // centers, skipping cells the river or park generator repurposed.
    const midYs = [8, 18, 28, 38, 48, 58, 66];
    let take = 0;
    for (let column = 0; column < AVENUE_XS.length; column++) {
      const cellX = AVENUE_XS[column] + 1;
      for (let row = 0; row < midYs.length; row++) {
        take++;
        if (take % 3 !== 0 && this.kinds[midYs[row] * CITY_WIDTH + cellX] === 'road') {
          this.pickupCells.push({ x: cellX, y: midYs[row] });
        }
      }
    }
    const midXs = [8, 20, 32, 44, 68, 80];
    for (let row = 0; row < STREET_YS.length; row++) {
      const cellY = STREET_YS[row] + 1;
      for (let column = 0; column < midXs.length; column++) {
        take++;
        if (take % 3 !== 0 && this.kinds[cellY * CITY_WIDTH + midXs[column]] === 'road') {
          this.pickupCells.push({ x: midXs[column], y: cellY });
        }
      }
    }
  }
}

export function isBlockingTile(kind: PoliceChaseTile): boolean {
  return kind === 'building' || kind === 'water';
}

export function tileToGid(kind: PoliceChaseTile): number {
  if (kind === 'road') return 1;
  if (kind === 'alley') return 2;
  if (kind === 'sidewalk') return 3;
  if (kind === 'building') return 4;
  if (kind === 'grass') return 5;
  if (kind === 'water') return 6;
  if (kind === 'garage') return 8;
  return 7;
}

export function gidToTile(gid: number): PoliceChaseTile {
  if (gid === 1) return 'road';
  if (gid === 2) return 'alley';
  if (gid === 3) return 'sidewalk';
  if (gid === 5) return 'grass';
  if (gid === 6) return 'water';
  if (gid === 7) return 'ramp';
  if (gid === 8) return 'garage';
  return 'building';
}

function buildCityTerrain(): PoliceChaseTile[] {
  const tiles: PoliceChaseTile[] = [];
  for (let i = 0; i < CITY_WIDTH * CITY_HEIGHT; i++) {
    tiles.push('building');
  }

  // Central park (roads cut through it below).
  fillRect(tiles, 28, 24, 19, 17, 'grass');

  // Avenue grid.
  for (let i = 0; i < AVENUE_XS.length; i++) {
    fillRect(tiles, AVENUE_XS[i], 1, AVENUE_WIDTH, CITY_HEIGHT - 2, 'road');
  }
  for (let i = 0; i < STREET_YS.length; i++) {
    fillRect(tiles, 1, STREET_YS[i], CITY_WIDTH - 2, AVENUE_WIDTH, 'road');
  }

  // River after roads so it severs streets; bridges are re-cut, and the ramp
  // street gets jump ramps on both banks instead of a bridge.
  fillRect(tiles, RIVER_X, 1, RIVER_WIDTH, CITY_HEIGHT - 2, 'water');
  for (let i = 0; i < BRIDGE_YS.length; i++) {
    fillRect(tiles, RIVER_X, BRIDGE_YS[i], RIVER_WIDTH, AVENUE_WIDTH, 'road');
  }
  fillRect(tiles, RIVER_X - 2, RAMP_STREET_Y, 2, AVENUE_WIDTH, 'ramp');
  fillRect(tiles, RIVER_X + RIVER_WIDTH, RAMP_STREET_Y, 2, AVENUE_WIDTH, 'ramp');

  // Warehouse-district alleys (1-wide shortcuts) and one uptown alley.
  fillRect(tiles, 8, 43, 1, 22, 'alley');
  fillRect(tiles, 20, 43, 1, 22, 'alley');
  fillRect(tiles, 3, 47, 23, 1, 'alley');
  fillRect(tiles, 3, 57, 23, 1, 'alley');
  fillRect(tiles, 80, 5, 1, 17, 'alley');

  // Garages carved into the outer avenue lanes — only where that lane is
  // already road, so we never punch a drivable pocket into a building or the
  // river by accident.
  for (let i = 0; i < GARAGE_CELLS.length; i++) {
    const cell = GARAGE_CELLS[i];
    for (let row = cell.y; row < cell.y + GARAGE_LENGTH; row++) {
      if (row >= 0 && row < CITY_HEIGHT && tiles[row * CITY_WIDTH + cell.x] === 'road') {
        tiles[row * CITY_WIDTH + cell.x] = 'garage';
      }
    }
  }

  addSidewalks(tiles);
  return tiles;
}

function addSidewalks(tiles: PoliceChaseTile[]): void {
  const copy = tiles.slice();
  for (let y = 0; y < CITY_HEIGHT; y++) {
    for (let x = 0; x < CITY_WIDTH; x++) {
      const index = y * CITY_WIDTH + x;
      if (copy[index] !== 'building') {
        continue;
      }
      if (
        isDrivingLane(copy, x - 1, y) ||
        isDrivingLane(copy, x + 1, y) ||
        isDrivingLane(copy, x, y - 1) ||
        isDrivingLane(copy, x, y + 1)
      ) {
        tiles[index] = 'sidewalk';
      }
    }
  }
}

function isDrivingLane(tiles: PoliceChaseTile[], x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= CITY_WIDTH || y >= CITY_HEIGHT) {
    return false;
  }
  const kind = tiles[y * CITY_WIDTH + x];
  return kind === 'road' || kind === 'alley' || kind === 'ramp' || kind === 'garage';
}

function fillRect(tiles: PoliceChaseTile[], x: number, y: number, width: number, height: number, tile: PoliceChaseTile): void {
  for (let row = y; row < y + height; row++) {
    for (let column = x; column < x + width; column++) {
      if (row >= 0 && row < CITY_HEIGHT && column >= 0 && column < CITY_WIDTH) {
        tiles[row * CITY_WIDTH + column] = tile;
      }
    }
  }
}
