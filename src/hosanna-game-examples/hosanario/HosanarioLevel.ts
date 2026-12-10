import type { Hs2dLevel } from '@hs-src/hosanna-game/hosanna2d/level/Hs2dLevel';

export const HOSANARIO_TILE_SIZE = 64;
export const HOSANARIO_CHECKPOINT_WIDTH = 64;
export const HOSANARIO_CHECKPOINT_HEIGHT = 96;
export const HOSANARIO_EXIT_WIDTH = 64;
export const HOSANARIO_EXIT_HEIGHT = 128;

export type HosanarioEnemyKind = 'walker' | 'flyer';
export type HosanarioMovingPlatformAxis = 'horizontal' | 'vertical';

export interface HosanarioPoint {
  x: number;
  y: number;
}

export interface HosanarioRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HosanarioCoinDefinition extends HosanarioPoint {
  id: string;
}

export interface HosanarioEnemyDefinition extends HosanarioPoint {
  id: string;
  kind: HosanarioEnemyKind;
}

export interface HosanarioMovingPlatformDefinition extends HosanarioPoint {
  id: string;
  axis: HosanarioMovingPlatformAxis;
}

export interface HosanarioCheckpointDefinition extends HosanarioPoint {
  id: string;
}

export interface HosanarioLevelDefinition {
  width: number;
  height: number;
  /** Row-major solidity grid (width * height). */
  solid: boolean[];
  playerSpawn: HosanarioPoint;
  coins: HosanarioCoinDefinition[];
  enemies: HosanarioEnemyDefinition[];
  movingPlatforms: HosanarioMovingPlatformDefinition[];
  /** Ordered left-to-right; activating one activates all before it. */
  checkpoints: HosanarioCheckpointDefinition[];
  /** Kill rects (water pits etc.); touching one is instant death. */
  hazards: HosanarioRect[];
  /** Exit gate rect; reaching it wins the level. */
  exit: HosanarioRect;
}

/**
 * Solidity query with platformer edge semantics: the level's left/right edges
 * are walls, but above and below are open so high jumps clear the top and
 * holes in the floor drop the player out of the world (fall death).
 */
export function isHosanarioTileSolid(level: HosanarioLevelDefinition, x: number, y: number): boolean {
  if (x < 0 || x >= level.width) {
    return true;
  }
  if (y < 0 || y >= level.height) {
    return false;
  }
  return level.solid[y * level.width + x] === true;
}

/**
 * Builds the sim level from a parsed Tiled level (the shipped path). Solidity
 * comes from the `terrain` tile layer's per-tile `solid` flags; entities and
 * zones come from the `entities` / `zones` object groups written by
 * asset-bundles/hosanario/levels/build_levels.py.
 */
export function createHosanarioLevelDefinition(level: Hs2dLevel): HosanarioLevelDefinition {
  const solid: boolean[] = [];
  const tileKinds = level.getTileKinds('terrain');
  for (let i = 0; i < tileKinds.length; i++) {
    solid.push(level.isTileKindSolid(tileKinds[i]));
  }

  const coins: HosanarioCoinDefinition[] = [];
  const enemies: HosanarioEnemyDefinition[] = [];
  const movingPlatforms: HosanarioMovingPlatformDefinition[] = [];
  const checkpoints: HosanarioCheckpointDefinition[] = [];
  const hazards: HosanarioRect[] = [];
  let playerSpawn: HosanarioPoint = { x: HOSANARIO_TILE_SIZE, y: 0 };
  let exitRect: HosanarioRect = {
    x: (level.width - 2) * HOSANARIO_TILE_SIZE,
    y: (level.height - 4) * HOSANARIO_TILE_SIZE,
    width: HOSANARIO_EXIT_WIDTH,
    height: HOSANARIO_EXIT_HEIGHT,
  };

  const entityObjects = level.getObjects('entities');
  for (let i = 0; i < entityObjects.length; i++) {
    const object = entityObjects[i];
    if (object.type === 'coin') {
      coins.push({ id: object.name, x: object.x, y: object.y });
    } else if (object.type === 'enemy') {
      const variant = level.getStringProperty(object, 'variant', 'walker');
      enemies.push({ id: object.name, kind: variant === 'flyer' ? 'flyer' : 'walker', x: object.x, y: object.y });
    } else if (object.type === 'platform') {
      const axis = level.getStringProperty(object, 'axis', 'horizontal');
      movingPlatforms.push({ id: object.name, axis: axis === 'vertical' ? 'vertical' : 'horizontal', x: object.x, y: object.y });
    } else if (object.type === 'checkpoint') {
      checkpoints.push({ id: object.name, x: object.x, y: object.y });
    } else if (object.type === 'exit-gate') {
      exitRect = { x: object.x, y: object.y, width: object.width || HOSANARIO_EXIT_WIDTH, height: object.height || HOSANARIO_EXIT_HEIGHT };
    }
  }

  const zoneObjects = level.getObjects('zones');
  for (let i = 0; i < zoneObjects.length; i++) {
    const object = zoneObjects[i];
    if (object.type === 'player-spawn') {
      playerSpawn = { x: object.x, y: object.y };
    } else if (object.type === 'hazard') {
      hazards.push({ x: object.x, y: object.y, width: object.width, height: object.height });
    }
  }

  checkpoints.sort((a, b) => a.x - b.x);

  return {
    width: level.width,
    height: level.height,
    solid,
    playerSpawn,
    coins,
    enemies,
    movingPlatforms,
    checkpoints,
    hazards,
    exit: exitRect,
  };
}

/**
 * ASCII level parser, kept for unit tests and the headless rig. One char per
 * tile: `#`/`B` solid, `P` spawn, `C` coin, `W` walker, `F` flyer, `M`/`V`
 * moving platform, `K` checkpoint (planted on the tile below), `G` exit gate
 * (bottom flush with the row below), `~` hazard tile.
 */
export function parseHosanarioLevel(source: string): HosanarioLevelDefinition {
  const rows = source
    .split('\n')
    .map(row => row.trimEnd())
    .filter(row => row.length > 0);
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const height = rows.length;
  const solid: boolean[] = [];
  const coins: HosanarioCoinDefinition[] = [];
  const enemies: HosanarioEnemyDefinition[] = [];
  const movingPlatforms: HosanarioMovingPlatformDefinition[] = [];
  const checkpoints: HosanarioCheckpointDefinition[] = [];
  const hazards: HosanarioRect[] = [];
  let playerSpawn: HosanarioPoint = { x: HOSANARIO_TILE_SIZE, y: Math.max(0, (height - 3) * HOSANARIO_TILE_SIZE) };
  // Default exit lives beyond the right wall (unreachable) so fixtures
  // without a G token can never accidentally win.
  let exitRect: HosanarioRect = {
    x: (width + 2) * HOSANARIO_TILE_SIZE,
    y: 0,
    width: HOSANARIO_EXIT_WIDTH,
    height: HOSANARIO_EXIT_HEIGHT,
  };

  for (let y = 0; y < height; y++) {
    const row = rows[y];
    for (let x = 0; x < width; x++) {
      const token = row[x] ?? '.';
      const worldX = x * HOSANARIO_TILE_SIZE;
      const worldY = y * HOSANARIO_TILE_SIZE;
      solid.push(token === '#' || token === 'B');
      if (token === 'P') {
        playerSpawn = { x: worldX, y: worldY };
      } else if (token === 'C') {
        coins.push({ id: `coin-${x}-${y}`, x: worldX, y: worldY });
      } else if (token === 'W') {
        enemies.push({ id: `walker-${x}-${y}`, kind: 'walker', x: worldX, y: worldY });
      } else if (token === 'F') {
        enemies.push({ id: `flyer-${x}-${y}`, kind: 'flyer', x: worldX, y: worldY });
      } else if (token === 'M') {
        movingPlatforms.push({ id: `moving-platform-${x}-${y}`, axis: 'horizontal', x: worldX, y: worldY });
      } else if (token === 'V') {
        movingPlatforms.push({ id: `moving-platform-${x}-${y}`, axis: 'vertical', x: worldX, y: worldY });
      } else if (token === 'K') {
        checkpoints.push({ id: `checkpoint-${x}-${y}`, x: worldX, y: worldY + HOSANARIO_TILE_SIZE - HOSANARIO_CHECKPOINT_HEIGHT });
      } else if (token === 'G') {
        exitRect = { x: worldX, y: worldY + HOSANARIO_TILE_SIZE - HOSANARIO_EXIT_HEIGHT, width: HOSANARIO_EXIT_WIDTH, height: HOSANARIO_EXIT_HEIGHT };
      } else if (token === '~') {
        hazards.push({ x: worldX, y: worldY, width: HOSANARIO_TILE_SIZE, height: HOSANARIO_TILE_SIZE });
      }
    }
  }

  checkpoints.sort((a, b) => a.x - b.x);

  return {
    width,
    height,
    solid,
    playerSpawn,
    coins,
    enemies,
    movingPlatforms,
    checkpoints,
    hazards,
    exit: exitRect,
  };
}

/** Small playable fixture for tests and the headless rig. */
export const HOSANARIO_TEST_LEVEL = [
  '....................',
  '....................',
  '......C.C...........',
  '....BBBB............',
  '..............F.....',
  '...C................',
  'P.......K....W.~..G.',
  '####.####..#########',
  '####.####..#########',
].join('\n');
