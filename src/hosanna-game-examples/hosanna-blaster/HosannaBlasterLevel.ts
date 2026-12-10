import { getHosannaBlasterPowerupByToken } from './HosannaBlasterPowerups';
export const HOSANNA_BLASTER_CELL_SIZE = 64;

export type HosannaBlasterTile = 'empty' | 'wall' | 'block';
export type HosannaBlasterPowerupKind = 'bomb' | 'flame';
export type HosannaBlasterPlayerId = 'player' | 'cpu1' | 'cpu2' | 'cpu3';

export interface HosannaBlasterPoint {
  x: number;
  y: number;
}

export interface HosannaBlasterPowerupDefinition extends HosannaBlasterPoint {
  id: string;
  kind: HosannaBlasterPowerupKind;
}

export interface HosannaBlasterLevelDefinition {
  id: string;
  name: string;
  width: number;
  height: number;
  tiles: HosannaBlasterTile[];
  spawns: Record<HosannaBlasterPlayerId, HosannaBlasterPoint>;
  powerups: HosannaBlasterPowerupDefinition[];
}

const LEVEL_ONE = [
  '###############',
  '#P..*...*....1#',
  '#.#.#.#.#.#.#.#',
  '#.*B***.*B*..#',
  '#.#.#.#.#.#.#.#',
  '#..***F***...#',
  '#.#.#.#.#.#.#.#',
  '#...***B***..#',
  '#.#.#.#.#.#.#.#',
  '#..B*...*B*..#',
  '#.#.#.#.#.#.#.#',
  '#2...*...*...3#',
  '###############',
].join('\n');

const LEVEL_TWO = [
  '###############',
  '#P.*B***B*...1#',
  '#.#.#.#.#.#.#.#',
  '#**..*F*..***#',
  '#.#.#.#.#.#.#.#',
  '#.B***B***B..#',
  '#.#.#.#.#.#.#.#',
  '#..***F***B*.#',
  '#.#.#.#.#.#.#.#',
  '#***..*B..***#',
  '#.#.#.#.#.#.#.#',
  '#2..*B***B*.3#',
  '###############',
].join('\n');

export const HOSANNA_BLASTER_LEVEL_SOURCES = [
  { id: 'blaster-1', name: 'Ignition Yard', source: LEVEL_ONE },
  { id: 'blaster-2', name: 'Fuse Factory', source: LEVEL_TWO },
];

const SPAWN_TOKENS: Record<string, HosannaBlasterPlayerId> = {
  P: 'player',
  '1': 'cpu1',
  '2': 'cpu2',
  '3': 'cpu3',
};

export function parseHosannaBlasterLevel(
  source: string,
  id = 'custom',
  name = 'Custom Arena'
): HosannaBlasterLevelDefinition {
  const rows = source
    .split('\n')
    .map((row) => row.trimEnd())
    .filter((row) => row.length > 0);
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const height = rows.length;
  const tiles: HosannaBlasterTile[] = [];
  const spawns: Partial<Record<HosannaBlasterPlayerId, HosannaBlasterPoint>> = {};
  const powerups: HosannaBlasterPowerupDefinition[] = [];

  for (let y = 0; y < height; y++) {
    const row = rows[y];
    for (let x = 0; x < width; x++) {
      const token = row[x] ?? '#';
      tiles.push(token === '#' ? 'wall' : token === '*' ? 'block' : 'empty');
      const spawnId = SPAWN_TOKENS[token];
      if (spawnId) {
        spawns[spawnId] = { x, y };
      } else {
        const powerupDef = getHosannaBlasterPowerupByToken(token);
        if (powerupDef) {
          powerups.push({
            id: `${powerupDef.kind}-${x}-${y}`,
            kind: powerupDef.kind,
            x,
            y,
          });
        }
      }
    }
  }

  const requiredSpawns: HosannaBlasterPlayerId[] = ['player', 'cpu1', 'cpu2', 'cpu3'];
  for (let i = 0; i < requiredSpawns.length; i++) {
    const spawnId = requiredSpawns[i];
    if (!spawns[spawnId]) {
      throw new Error(`Hosanna Blaster level "${name}" is missing spawn "${spawnId}"`);
    }
  }

  return {
    id,
    name,
    width,
    height,
    tiles,
    spawns: spawns as Record<HosannaBlasterPlayerId, HosannaBlasterPoint>,
    powerups,
  };
}

export function getHosannaBlasterTile(
  level: HosannaBlasterLevelDefinition,
  x: number,
  y: number
): HosannaBlasterTile {
  if (x < 0 || y < 0 || x >= level.width || y >= level.height) {
    return 'wall';
  }
  return level.tiles[y * level.width + x] ?? 'wall';
}

export function setHosannaBlasterTile(
  level: HosannaBlasterLevelDefinition,
  x: number,
  y: number,
  tile: HosannaBlasterTile
): void {
  if (x < 0 || y < 0 || x >= level.width || y >= level.height) {
    return;
  }
  level.tiles[y * level.width + x] = tile;
}

export function getDefaultHosannaBlasterLevel(index: number): HosannaBlasterLevelDefinition {
  const source = HOSANNA_BLASTER_LEVEL_SOURCES[index % HOSANNA_BLASTER_LEVEL_SOURCES.length];
  return parseHosannaBlasterLevel(source.source, source.id, source.name);
}

/**
 * Scatter destructible blocks onto random empty cells, classic-bomber style, so
 * every run plays differently. Spawn pockets (the spawn cell and its orthogonal
 * neighbours) and powerup cells stay clear so nobody starts boxed in.
 */
export function scatterHosannaBlasterBlocks(
  level: HosannaBlasterLevelDefinition,
  density: number,
  random: () => number
): void {
  const reserved: boolean[] = [];
  for (let i = 0; i < level.width * level.height; i++) {
    reserved.push(false);
  }
  const spawnIds: HosannaBlasterPlayerId[] = ['player', 'cpu1', 'cpu2', 'cpu3'];
  for (const spawnId of spawnIds) {
    const spawn = level.spawns[spawnId];
    reserveHosannaBlasterCell(reserved, level, spawn.x, spawn.y);
    reserveHosannaBlasterCell(reserved, level, spawn.x - 1, spawn.y);
    reserveHosannaBlasterCell(reserved, level, spawn.x + 1, spawn.y);
    reserveHosannaBlasterCell(reserved, level, spawn.x, spawn.y - 1);
    reserveHosannaBlasterCell(reserved, level, spawn.x, spawn.y + 1);
  }
  for (const powerup of level.powerups) {
    reserveHosannaBlasterCell(reserved, level, powerup.x, powerup.y);
  }
  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      const index = y * level.width + x;
      if (reserved[index] || level.tiles[index] !== 'empty') {
        continue;
      }
      if (random() < density) {
        level.tiles[index] = 'block';
      }
    }
  }
}

function reserveHosannaBlasterCell(
  reserved: boolean[],
  level: HosannaBlasterLevelDefinition,
  x: number,
  y: number
): void {
  if (x < 0 || y < 0 || x >= level.width || y >= level.height) {
    return;
  }
  reserved[y * level.width + x] = true;
}
