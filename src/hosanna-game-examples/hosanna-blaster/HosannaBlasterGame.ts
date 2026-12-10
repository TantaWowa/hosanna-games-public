import { HosannaBlasterCpu } from './HosannaBlasterCpu';
import {
  getDefaultHosannaBlasterLevel,
  getHosannaBlasterTile,
  HOSANNA_BLASTER_CELL_SIZE,
  HOSANNA_BLASTER_LEVEL_SOURCES,
  HosannaBlasterLevelDefinition,
  HosannaBlasterPlayerId,
  HosannaBlasterPoint,
  HosannaBlasterPowerupDefinition,
  HosannaBlasterPowerupKind,
  parseHosannaBlasterLevel,
  scatterHosannaBlasterBlocks,
  setHosannaBlasterTile,
} from './HosannaBlasterLevel';
import { getHosannaBlasterPowerupDef } from './HosannaBlasterPowerups';

export type HosannaBlasterDirection = '' | 'left' | 'right' | 'up' | 'down';
export type HosannaBlasterSound = 'bomb' | 'blast' | 'powerup' | 'defeat' | 'win';

export interface HosannaBlasterInputState {
  direction: HosannaBlasterDirection;
  placeBomb: boolean;
}

export type HosannaBlasterInputByPlayer = Partial<Record<HosannaBlasterPlayerId, HosannaBlasterInputState>>;

export interface HosannaBlasterPlayerConfig {
  id: HosannaBlasterPlayerId;
  control: 'human' | 'cpu';
  controllerPlayerIndex?: number;
  label?: string;
}

export interface HosannaBlasterRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HosannaBlasterTileSnapshot extends HosannaBlasterRect {
  id: string;
  cellX: number;
  cellY: number;
  kind: 'wall' | 'block' | 'floor';
}

export interface HosannaBlasterPlayerSnapshot extends HosannaBlasterRect {
  id: HosannaBlasterPlayerId;
  label: string;
  cellX: number;
  cellY: number;
  isHuman: boolean;
  isAlive: boolean;
  bombCapacity: number;
  blastRadius: number;
  activeBombs: number;
}

export interface HosannaBlasterBombSnapshot extends HosannaBlasterRect {
  id: string;
  ownerId: HosannaBlasterPlayerId;
  cellX: number;
  cellY: number;
  fuseProgress: number;
}

export interface HosannaBlasterExplosionSnapshot extends HosannaBlasterRect {
  id: string;
  cellX: number;
  cellY: number;
  opacity: number;
}

export interface HosannaBlasterPowerupSnapshot extends HosannaBlasterRect {
  id: string;
  cellX: number;
  cellY: number;
  kind: HosannaBlasterPowerupKind;
}

export interface HosannaBlasterSnapshot {
  levelIndex: number;
  levelName: string;
  width: number;
  height: number;
  worldWidth: number;
  worldHeight: number;
  tiles: HosannaBlasterTileSnapshot[];
  /** Increments whenever a tile changes (block destroyed, level loaded) — renderers re-sync block sprites on change. */
  tilesVersion: number;
  players: HosannaBlasterPlayerSnapshot[];
  bombs: HosannaBlasterBombSnapshot[];
  explosions: HosannaBlasterExplosionSnapshot[];
  powerups: HosannaBlasterPowerupSnapshot[];
  score: number;
  elapsedMs: number;
  isPaused: boolean;
  isGameOver: boolean;
  isLevelClear: boolean;
  isWon: boolean;
  message: string;
  soundEvents: HosannaBlasterSound[];
  playerConfigs: HosannaBlasterPlayerConfig[];
}

interface MutablePlayer extends HosannaBlasterPlayerSnapshot {
  moveCooldownMs: number;
  targetX: number;
  targetY: number;
  moveStartX: number;
  moveStartY: number;
  moveAnimationElapsedMs: number;
  moveAnimationDurationMs: number;
}

interface MutableBomb extends HosannaBlasterBombSnapshot {
  fuseMs: number;
}

interface MutableExplosion extends HosannaBlasterExplosionSnapshot {
  remainingMs: number;
}

interface MutablePowerup extends HosannaBlasterPowerupSnapshot {
  collected: boolean;
}

const STEP_MS = 16;
const MAX_FRAME_STEPS = 5;
const MOVE_COOLDOWN_MS = 275;
const CPU_MOVE_COOLDOWN_MS = 430;
const BOMB_FUSE_MS = 2300;
const EXPLOSION_MS = 520;
const PLAYER_MOVE_ANIMATION_MS = 235;
const CPU_MOVE_ANIMATION_MS = 340;
const PLAYER_SIZE = 44;
const BOMB_SIZE = 42;
const POWERUP_SIZE = 34;

const PLAYER_LABELS: Record<HosannaBlasterPlayerId, string> = {
  player: 'P',
  cpu1: '1',
  cpu2: '2',
  cpu3: '3',
};

const PLAYER_IDS: HosannaBlasterPlayerId[] = ['player', 'cpu1', 'cpu2', 'cpu3'];
export const DEFAULT_HOSANNA_BLASTER_PLAYER_CONFIGS: HosannaBlasterPlayerConfig[] = [
  { id: 'player', control: 'human', controllerPlayerIndex: 0, label: 'P1' },
  { id: 'cpu1', control: 'cpu', controllerPlayerIndex: 1, label: 'CPU 1' },
  { id: 'cpu2', control: 'cpu', controllerPlayerIndex: 2, label: 'CPU 2' },
  { id: 'cpu3', control: 'cpu', controllerPlayerIndex: 3, label: 'CPU 3' },
];
const BLAST_DIRECTIONS = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];
/** A bomb whose fuse is at or below this counts as "dangerous" (about to blow). */
const DANGER_FUSE_MS = 520;
/** Shared idle input — callers only read it, never mutate. */
const NO_INPUT: HosannaBlasterInputState = { direction: '', placeBomb: false };
const MAX_BLAST_SCRATCH_DEPTH = 4;

/** Per-recursion-depth scratch for explodeBomb so chained detonations keep
 * depth-first order without allocating cell/chain arrays per explosion. */
interface HosannaBlasterBlastScratch {
  cells: HosannaBlasterPoint[];
  chained: MutableBomb[];
}

export class HosannaBlasterGame {
  private levelIndex = 0;
  private level: HosannaBlasterLevelDefinition = getDefaultHosannaBlasterLevel(0);
  private players: MutablePlayer[] = [];
  private bombs: MutableBomb[] = [];
  private explosions: MutableExplosion[] = [];
  private powerups: MutablePowerup[] = [];
  private cpu = new HosannaBlasterCpu();
  private playerConfigs: HosannaBlasterPlayerConfig[] = DEFAULT_HOSANNA_BLASTER_PLAYER_CONFIGS.map(config => ({ ...config }));
  private levelSources = HOSANNA_BLASTER_LEVEL_SOURCES;
  private isCpuEnabled = true;
  private isBlockScatterEnabled = true;
  private tilesVersionValue = 0;
  private cachedTileSnapshots: HosannaBlasterTileSnapshot[] = [];
  private areTileSnapshotsDirty = true;
  private elapsedMs = 0;
  private accumulatedMs = 0;
  private scoreValue = 0;
  private bombGeneration = 0;
  private isPausedValue = false;
  private isGameOverValue = false;
  private isLevelClearValue = false;
  private isWonValue = false;
  private readonly soundEvents: HosannaBlasterSound[] = [];
  /** Reused snapshot workspace (BLASTER-1) — field-patched per getRenderSnapshot call. */
  private readonly liveSnapshot: HosannaBlasterSnapshot;
  /** Reused active-powerup view (BLASTER-2) — refilled per getRenderSnapshot call. */
  private readonly powerupsView: MutablePowerup[] = [];
  /** Flat width*height 0/1 grids (BLASTER-8): threatGrid marks explosions plus every
   * bomb blast lane; dangerGrid marks explosions plus lanes of bombs with a short fuse. */
  private readonly threatGrid: number[] = [];
  private readonly dangerGrid: number[] = [];
  private areThreatGridsDirty = true;
  /** Reused per-step explosion worklist (BLASTER-6). */
  private readonly bombsToExplode: MutableBomb[] = [];
  /** Reused point view of active explosion cells for applyBlastDamage. */
  private readonly explosionCellsScratch: HosannaBlasterPoint[] = [];
  private readonly blastScratchByDepth: HosannaBlasterBlastScratch[] = [];
  private blastDepth = 0;
  /** Reused planned-blast point pool + view returned by getPlannedBlastCells. */
  private readonly plannedBlastPool: HosannaBlasterPoint[] = [];
  private readonly plannedBlastView: HosannaBlasterPoint[] = [];

  constructor(levelIndex = 0, levelSources = HOSANNA_BLASTER_LEVEL_SOURCES, isCpuEnabled = true, isBlockScatterEnabled = true, playerConfigs?: HosannaBlasterPlayerConfig[]) {
    this.levelSources = levelSources;
    this.isCpuEnabled = isCpuEnabled;
    this.isBlockScatterEnabled = isBlockScatterEnabled;
    if (playerConfigs) {
      this.playerConfigs = this.normalizePlayerConfigs(playerConfigs);
    }
    for (let i = 0; i < MAX_BLAST_SCRATCH_DEPTH; i++) {
      this.blastScratchByDepth.push({ cells: [], chained: [] });
    }
    this.loadLevel(levelIndex);
    this.liveSnapshot = {
      levelIndex: this.levelIndex,
      levelName: this.level.name,
      width: this.level.width,
      height: this.level.height,
      worldWidth: this.level.width * HOSANNA_BLASTER_CELL_SIZE,
      worldHeight: this.level.height * HOSANNA_BLASTER_CELL_SIZE,
      tiles: this.getTileSnapshots(),
      tilesVersion: this.tilesVersionValue,
      players: this.players,
      bombs: this.bombs,
      explosions: this.explosions,
      powerups: this.powerupsView,
      score: 0,
      elapsedMs: 0,
      isPaused: false,
      isGameOver: false,
      isLevelClear: false,
      isWon: false,
      message: '',
      soundEvents: this.soundEvents,
      playerConfigs: this.playerConfigs,
    };
  }

  reset(): void {
    this.scoreValue = 0;
    this.loadLevel(0);
  }

  restartLevel(): void {
    this.loadLevel(this.levelIndex);
  }

  nextLevel(): void {
    if (this.levelIndex >= this.levelSources.length - 1) {
      this.isWonValue = true;
      return;
    }
    this.loadLevel(this.levelIndex + 1);
  }

  togglePaused(): void {
    if (!this.isGameOverValue && !this.isLevelClearValue && !this.isWonValue) {
      this.isPausedValue = !this.isPausedValue;
    }
  }

  tick(deltaMs: number, input: HosannaBlasterInputState | HosannaBlasterInputByPlayer): HosannaBlasterSnapshot {
    this.advance(deltaMs, input);
    return this.getRenderSnapshot();
  }

  setPlayerConfigs(configs: HosannaBlasterPlayerConfig[]): void {
    this.playerConfigs = this.normalizePlayerConfigs(configs);
    for (let i = 0; i < this.players.length; i++) {
      const config = this.getPlayerConfig(this.players[i].id);
      this.players[i].isHuman = config.control === 'human';
      this.players[i].label = config.label ?? PLAYER_LABELS[this.players[i].id];
    }
  }

  getPlayerConfigs(): HosannaBlasterPlayerConfig[] {
    return this.playerConfigs.map(config => ({ ...config }));
  }

  getSnapshot(): HosannaBlasterSnapshot {
    const snapshot = this.getRenderSnapshot();
    return {
      ...snapshot,
      tiles: snapshot.tiles.map((tile) => ({ ...tile })),
      players: snapshot.players.map((player) => ({ ...player })),
      bombs: snapshot.bombs.map((bomb) => ({ ...bomb })),
      explosions: snapshot.explosions.map((explosion) => ({ ...explosion })),
      powerups: snapshot.powerups.map((powerup) => ({ ...powerup })),
      soundEvents: [...snapshot.soundEvents],
      playerConfigs: snapshot.playerConfigs.map((config) => ({ ...config })),
    };
  }

  getRenderSnapshot(): HosannaBlasterSnapshot {
    this.powerupsView.length = 0;
    for (let i = 0; i < this.powerups.length; i++) {
      if (!this.powerups[i].collected) {
        this.powerupsView.push(this.powerups[i]);
      }
    }
    const snapshot = this.liveSnapshot;
    snapshot.levelIndex = this.levelIndex;
    snapshot.levelName = this.level.name;
    snapshot.width = this.level.width;
    snapshot.height = this.level.height;
    snapshot.worldWidth = this.level.width * HOSANNA_BLASTER_CELL_SIZE;
    snapshot.worldHeight = this.level.height * HOSANNA_BLASTER_CELL_SIZE;
    snapshot.tiles = this.getTileSnapshots();
    snapshot.tilesVersion = this.tilesVersionValue;
    snapshot.players = this.players;
    snapshot.bombs = this.bombs;
    snapshot.explosions = this.explosions;
    snapshot.powerups = this.powerupsView;
    snapshot.score = this.scoreValue;
    snapshot.elapsedMs = this.elapsedMs;
    snapshot.isPaused = this.isPausedValue;
    snapshot.isGameOver = this.isGameOverValue;
    snapshot.isLevelClear = this.isLevelClearValue;
    snapshot.isWon = this.isWonValue;
    snapshot.message = this.getMessage();
    snapshot.soundEvents = this.soundEvents;
    snapshot.playerConfigs = this.playerConfigs;
    return snapshot;
  }

  getHumanPlayer(): HosannaBlasterPlayerSnapshot {
    let firstHuman: MutablePlayer | undefined;
    for (let i = 0; i < this.players.length; i++) {
      const player = this.players[i];
      if (!player.isHuman) {
        continue;
      }
      if (player.isAlive) {
        return player;
      }
      if (firstHuman === undefined) {
        firstHuman = player;
      }
    }
    return firstHuman ?? this.players[0];
  }

  canPlayerEnter(cellX: number, cellY: number): boolean {
    if (getHosannaBlasterTile(this.level, cellX, cellY) !== 'empty') {
      return false;
    }
    for (let i = 0; i < this.bombs.length; i++) {
      if (this.bombs[i].cellX === cellX && this.bombs[i].cellY === cellY) {
        return false;
      }
    }
    return true;
  }

  /** True when the cell sits in an active explosion or in the blast lane of a bomb about to blow. */
  isCellDangerous(cellX: number, cellY: number): boolean {
    if (cellX < 0 || cellY < 0 || cellX >= this.level.width || cellY >= this.level.height) {
      return false;
    }
    this.ensureThreatGrids();
    return this.dangerGrid[cellY * this.level.width + cellX] === 1;
  }

  /** True when the cell sits in an active explosion or in ANY bomb's blast lane, regardless of fuse time. */
  isCellThreatened(cellX: number, cellY: number): boolean {
    if (cellX < 0 || cellY < 0 || cellX >= this.level.width || cellY >= this.level.height) {
      return false;
    }
    this.ensureThreatGrids();
    return this.threatGrid[cellY * this.level.width + cellX] === 1;
  }

  private markThreatGridsDirty(): void {
    this.areThreatGridsDirty = true;
  }

  private ensureThreatGrids(): void {
    if (!this.areThreatGridsDirty) {
      return;
    }
    const width = this.level.width;
    const size = width * this.level.height;
    while (this.threatGrid.length < size) {
      this.threatGrid.push(0);
      this.dangerGrid.push(0);
    }
    for (let i = 0; i < size; i++) {
      this.threatGrid[i] = 0;
      this.dangerGrid[i] = 0;
    }
    for (let i = 0; i < this.explosions.length; i++) {
      const explosion = this.explosions[i];
      const index = explosion.cellY * width + explosion.cellX;
      this.threatGrid[index] = 1;
      this.dangerGrid[index] = 1;
    }
    for (let i = 0; i < this.bombs.length; i++) {
      const bomb = this.bombs[i];
      const owner = this.findPlayer(bomb.ownerId);
      const radius = owner ? owner.blastRadius : 2;
      const isDangerous = bomb.fuseMs <= DANGER_FUSE_MS;
      this.markThreatCell(bomb.cellX, bomb.cellY, width, isDangerous);
      for (let d = 0; d < BLAST_DIRECTIONS.length; d++) {
        const direction = BLAST_DIRECTIONS[d];
        for (let distance = 1; distance <= radius; distance++) {
          const x = bomb.cellX + direction.x * distance;
          const y = bomb.cellY + direction.y * distance;
          const tile = getHosannaBlasterTile(this.level, x, y);
          if (tile === 'wall') {
            break;
          }
          this.markThreatCell(x, y, width, isDangerous);
          if (tile === 'block') {
            break;
          }
        }
      }
    }
    this.areThreatGridsDirty = false;
  }

  private markThreatCell(cellX: number, cellY: number, width: number, isDangerous: boolean): void {
    const index = cellY * width + cellX;
    this.threatGrid[index] = 1;
    if (isDangerous) {
      this.dangerGrid[index] = 1;
    }
  }

  getLevelWidth(): number {
    return this.level.width;
  }

  getLevelHeight(): number {
    return this.level.height;
  }

  /** Blast cells a bomb would cover if placed at the given cell — lets the CPU plan an escape before committing.
   * Returns a reused view: read it immediately, do not retain across calls. */
  getPlannedBlastCells(cellX: number, cellY: number, radius: number): HosannaBlasterPoint[] {
    const count = this.computeBlastCellsInto(cellX, cellY, radius, this.plannedBlastPool);
    this.plannedBlastView.length = 0;
    for (let i = 0; i < count; i++) {
      this.plannedBlastView.push(this.plannedBlastPool[i]);
    }
    return this.plannedBlastView;
  }

  /** True when the cells are aligned with an unobstructed lane (no wall/block between) within the given range. */
  hasClearBlastLine(fromX: number, fromY: number, toX: number, toY: number, radius: number): boolean {
    if (fromX !== toX && fromY !== toY) {
      return false;
    }
    const distance = Math.abs(fromX - toX) + Math.abs(fromY - toY);
    if (distance === 0 || distance > radius) {
      return false;
    }
    const stepX = toX > fromX ? 1 : toX < fromX ? -1 : 0;
    const stepY = toY > fromY ? 1 : toY < fromY ? -1 : 0;
    for (let i = 1; i <= distance; i++) {
      const tile = getHosannaBlasterTile(this.level, fromX + stepX * i, fromY + stepY * i);
      if (tile !== 'empty') {
        return false;
      }
    }
    return true;
  }

  getAdjacentBlockCount(cellX: number, cellY: number): number {
    let count = 0;
    for (let i = 0; i < BLAST_DIRECTIONS.length; i++) {
      const direction = BLAST_DIRECTIONS[i];
      if (getHosannaBlasterTile(this.level, cellX + direction.x, cellY + direction.y) === 'block') {
        count++;
      }
    }
    return count;
  }

  private loadLevel(index: number): void {
    this.levelIndex = Math.max(0, Math.min(this.levelSources.length - 1, index));
    const source = this.levelSources[this.levelIndex];
    this.level = source ? parseHosannaBlasterLevel(source.source, source.id, source.name) : getDefaultHosannaBlasterLevel(this.levelIndex);
    if (this.isBlockScatterEnabled) {
      scatterHosannaBlasterBlocks(this.level, 0.42, () => Math.random());
    }
    this.markTilesDirty();
    this.players = PLAYER_IDS.map((id) => this.createPlayer(id));
    this.bombs = [];
    this.explosions = [];
    this.powerups = this.level.powerups.map((powerup) => this.createPowerup(powerup));
    this.cpu.reset();
    this.elapsedMs = 0;
    this.accumulatedMs = 0;
    this.bombGeneration = 0;
    this.isPausedValue = false;
    this.isGameOverValue = false;
    this.isLevelClearValue = false;
    this.isWonValue = false;
    this.soundEvents.length = 0;
  }

  private advance(deltaMs: number, input: HosannaBlasterInputState | HosannaBlasterInputByPlayer): void {
    this.soundEvents.length = 0;
    if (this.isPausedValue || this.isGameOverValue || this.isLevelClearValue || this.isWonValue) {
      return;
    }
    this.accumulatedMs += Math.min(Math.max(deltaMs, 0), 80);
    let steps = 0;
    while (this.accumulatedMs >= STEP_MS && steps < MAX_FRAME_STEPS) {
      this.step(input, STEP_MS);
      this.accumulatedMs -= STEP_MS;
      steps++;
    }
  }

  private step(input: HosannaBlasterInputState | HosannaBlasterInputByPlayer, stepMs: number): void {
    this.elapsedMs += stepMs;
    this.updatePlayers(input, stepMs);
    this.updatePlayerVisuals(stepMs);
    this.updateBombs(stepMs);
    this.updateExplosions(stepMs);
    this.collectPowerups();
    this.checkWinState();
  }

  private updatePlayers(input: HosannaBlasterInputState | HosannaBlasterInputByPlayer, stepMs: number): void {
    for (let i = 0; i < this.players.length; i++) {
      const player = this.players[i];
      if (!player.isAlive) {
        continue;
      }
      player.moveCooldownMs = Math.max(0, player.moveCooldownMs - stepMs);
      const frameInput: HosannaBlasterInputState = player.isHuman
        ? this.getInputForPlayer(input, player.id)
        : this.isCpuEnabled
          ? this.cpu.tick(this, player, stepMs)
          : NO_INPUT;
      if (frameInput.placeBomb) {
        this.placeBomb(player);
      }
      if (frameInput.direction !== '') {
        this.tryMove(player, frameInput.direction, player.isHuman ? MOVE_COOLDOWN_MS : CPU_MOVE_COOLDOWN_MS);
      }
    }
  }

  private tryMove(player: MutablePlayer, direction: HosannaBlasterDirection, cooldownMs: number): boolean {
    if (player.moveCooldownMs > 0) {
      return false;
    }
    const nextCell = this.getNextCell(player.cellX, player.cellY, direction);
    if (!this.canPlayerEnter(nextCell.x, nextCell.y)) {
      return false;
    }
    player.cellX = nextCell.x;
    player.cellY = nextCell.y;
    player.moveStartX = player.x;
    player.moveStartY = player.y;
    player.targetX = nextCell.x * HOSANNA_BLASTER_CELL_SIZE + (HOSANNA_BLASTER_CELL_SIZE - PLAYER_SIZE) / 2;
    player.targetY = nextCell.y * HOSANNA_BLASTER_CELL_SIZE + (HOSANNA_BLASTER_CELL_SIZE - PLAYER_SIZE) / 2;
    player.moveAnimationElapsedMs = 0;
    player.moveAnimationDurationMs = player.isHuman ? PLAYER_MOVE_ANIMATION_MS : CPU_MOVE_ANIMATION_MS;
    player.moveCooldownMs = cooldownMs;
    return true;
  }

  private updatePlayerVisuals(stepMs: number): void {
    for (let i = 0; i < this.players.length; i++) {
      const player = this.players[i];
      if (player.x === player.targetX && player.y === player.targetY) {
        continue;
      }
      player.moveAnimationElapsedMs = Math.min(player.moveAnimationDurationMs, player.moveAnimationElapsedMs + stepMs);
      const progress = player.moveAnimationDurationMs <= 0 ? 1 : player.moveAnimationElapsedMs / player.moveAnimationDurationMs;
      const eased = progress * progress * (3 - 2 * progress);
      player.x = player.moveStartX + (player.targetX - player.moveStartX) * eased;
      player.y = player.moveStartY + (player.targetY - player.moveStartY) * eased;
      if (progress >= 1) {
        player.x = player.targetX;
        player.y = player.targetY;
      }
    }
  }

  private placeBomb(player: MutablePlayer): boolean {
    if (player.activeBombs >= player.bombCapacity || this.bombs.some((bomb) => bomb.cellX === player.cellX && bomb.cellY === player.cellY)) {
      return false;
    }
    player.activeBombs++;
    this.bombGeneration++;
    this.bombs.push({
      id: `bomb-${this.bombGeneration}`,
      ownerId: player.id,
      cellX: player.cellX,
      cellY: player.cellY,
      x: player.cellX * HOSANNA_BLASTER_CELL_SIZE + (HOSANNA_BLASTER_CELL_SIZE - BOMB_SIZE) / 2,
      y: player.cellY * HOSANNA_BLASTER_CELL_SIZE + (HOSANNA_BLASTER_CELL_SIZE - BOMB_SIZE) / 2,
      width: BOMB_SIZE,
      height: BOMB_SIZE,
      fuseMs: BOMB_FUSE_MS,
      fuseProgress: 0,
    });
    this.soundEvents.push('bomb');
    return true;
  }

  private updateBombs(stepMs: number): void {
    const bombsToExplode: MutableBomb[] = [];
    for (let i = 0; i < this.bombs.length; i++) {
      const bomb = this.bombs[i];
      bomb.fuseMs -= stepMs;
      bomb.fuseProgress = 1 - Math.max(0, bomb.fuseMs) / BOMB_FUSE_MS;
      let shouldExplode = bomb.fuseMs <= 0;
      if (!shouldExplode) {
        for (let e = 0; e < this.explosions.length; e++) {
          const explosion = this.explosions[e];
          if (explosion.cellX === bomb.cellX && explosion.cellY === bomb.cellY) {
            shouldExplode = true;
            break;
          }
        }
      }
      if (shouldExplode) {
        bombsToExplode.push(bomb);
      }
    }
    for (let i = 0; i < bombsToExplode.length; i++) {
      this.explodeBomb(bombsToExplode[i]);
    }
  }

  private explodeBomb(bomb: MutableBomb): void {
    const index = this.bombs.indexOf(bomb);
    if (index < 0) {
      return;
    }
    this.bombs.splice(index, 1);
    this.markThreatGridsDirty();
    const owner = this.findPlayer(bomb.ownerId);
    if (owner) {
      owner.activeBombs = Math.max(0, owner.activeBombs - 1);
    }
    const radius = owner ? owner.blastRadius : 2;
    // Depth-indexed scratch keeps chained detonations depth-first (matching the
    // previous recursive order) without per-explosion array allocations.
    const scratch = this.getBlastScratch(this.blastDepth);
    this.blastDepth++;
    const cellCount = this.computeBlastCellsInto(bomb.cellX, bomb.cellY, radius, scratch.cells);
    for (let i = 0; i < cellCount; i++) {
      const cell = scratch.cells[i];
      this.addExplosion(cell.x, cell.y);
      if (getHosannaBlasterTile(this.level, cell.x, cell.y) === 'block') {
        setHosannaBlasterTile(this.level, cell.x, cell.y, 'empty');
        this.markTilesDirty();
        this.scoreValue += 25;
      }
    }
    this.soundEvents.push('blast');
    this.applyBlastDamage(scratch.cells, cellCount);
    scratch.chained.length = 0;
    for (let b = 0; b < this.bombs.length; b++) {
      const nextBomb = this.bombs[b];
      for (let i = 0; i < cellCount; i++) {
        if (scratch.cells[i].x === nextBomb.cellX && scratch.cells[i].y === nextBomb.cellY) {
          scratch.chained.push(nextBomb);
          break;
        }
      }
    }
    for (let i = 0; i < scratch.chained.length; i++) {
      this.explodeBomb(scratch.chained[i]);
    }
    this.blastDepth--;
  }

  private getBlastScratch(depth: number): HosannaBlasterBlastScratch {
    while (this.blastScratchByDepth.length <= depth) {
      this.blastScratchByDepth.push({ cells: [], chained: [] });
    }
    return this.blastScratchByDepth[depth];
  }

  private findPlayer(id: HosannaBlasterPlayerId): MutablePlayer | undefined {
    for (let i = 0; i < this.players.length; i++) {
      if (this.players[i].id === id) {
        return this.players[i];
      }
    }
    return undefined;
  }

  /** Writes the blast lane (center + four wall/block-blocked arms) into `out`,
   * reusing its point records, and returns the number of valid cells. */
  private computeBlastCellsInto(cellX: number, cellY: number, radius: number, out: HosannaBlasterPoint[]): number {
    let count = this.appendBlastCell(out, 0, cellX, cellY);
    for (let d = 0; d < BLAST_DIRECTIONS.length; d++) {
      const direction = BLAST_DIRECTIONS[d];
      for (let distance = 1; distance <= radius; distance++) {
        const x = cellX + direction.x * distance;
        const y = cellY + direction.y * distance;
        const tile = getHosannaBlasterTile(this.level, x, y);
        if (tile === 'wall') {
          break;
        }
        count = this.appendBlastCell(out, count, x, y);
        if (tile === 'block') {
          break;
        }
      }
    }
    return count;
  }

  private appendBlastCell(out: HosannaBlasterPoint[], count: number, x: number, y: number): number {
    if (count < out.length) {
      out[count].x = x;
      out[count].y = y;
    } else {
      out.push({ x, y });
    }
    return count + 1;
  }

  private addExplosion(cellX: number, cellY: number): void {
    for (let i = 0; i < this.explosions.length; i++) {
      const existing = this.explosions[i];
      if (existing.cellX === cellX && existing.cellY === cellY) {
        existing.remainingMs = EXPLOSION_MS;
        existing.opacity = 1;
        return;
      }
    }
    this.explosions.push({
      id: `explosion-${this.elapsedMs}-${cellX}-${cellY}-${this.explosions.length}`,
      cellX,
      cellY,
      x: cellX * HOSANNA_BLASTER_CELL_SIZE,
      y: cellY * HOSANNA_BLASTER_CELL_SIZE,
      width: HOSANNA_BLASTER_CELL_SIZE,
      height: HOSANNA_BLASTER_CELL_SIZE,
      remainingMs: EXPLOSION_MS,
      opacity: 1,
    });
  }

  private updateExplosions(stepMs: number): void {
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const explosion = this.explosions[i];
      explosion.remainingMs -= stepMs;
      explosion.opacity = Math.max(0, explosion.remainingMs / EXPLOSION_MS);
      if (explosion.remainingMs <= 0) {
        this.explosions.splice(i, 1);
      }
    }
    const cellCount = this.fillExplosionCells(this.explosionCellsScratch);
    this.applyBlastDamage(this.explosionCellsScratch, cellCount);
  }

  /** Refills `target` with the cells of all active explosions, reusing its
   *  point records (grown on demand, never shrunk). Returns the live count. */
  private fillExplosionCells(target: HosannaBlasterPoint[]): number {
    while (target.length < this.explosions.length) {
      target.push({ x: 0, y: 0 });
    }
    for (let i = 0; i < this.explosions.length; i++) {
      target[i].x = this.explosions[i].cellX;
      target[i].y = this.explosions[i].cellY;
    }
    return this.explosions.length;
  }

  private applyBlastDamage(cells: HosannaBlasterPoint[], cellCount: number): void {
    for (let i = 0; i < this.players.length; i++) {
      const player = this.players[i];
      if (!player.isAlive) {
        continue;
      }
      let isHit = false;
      for (let j = 0; j < cellCount; j++) {
        if (cells[j].x === player.cellX && cells[j].y === player.cellY) {
          isHit = true;
          break;
        }
      }
      if (isHit) {
        player.isAlive = false;
        this.soundEvents.push('defeat');
        if (player.isHuman) {
          let anyHumanAlive = false;
          for (let p = 0; p < this.players.length; p++) {
            const candidate = this.players[p];
            if (candidate.isHuman && candidate.isAlive) {
              anyHumanAlive = true;
              break;
            }
          }
          if (!anyHumanAlive) {
            this.isGameOverValue = true;
          }
        } else {
          this.scoreValue += 250;
        }
      }
    }
  }

  private collectPowerups(): void {
    for (let i = 0; i < this.powerups.length; i++) {
      const powerup = this.powerups[i];
      if (powerup.collected || getHosannaBlasterTile(this.level, powerup.cellX, powerup.cellY) !== 'empty') {
        continue;
      }
      let player: MutablePlayer | undefined;
      for (let p = 0; p < this.players.length; p++) {
        const candidate = this.players[p];
        if (candidate.isAlive && candidate.cellX === powerup.cellX && candidate.cellY === powerup.cellY) {
          player = candidate;
          break;
        }
      }
      if (!player) {
        continue;
      }
      powerup.collected = true;
      // Data-driven effect: the def names the stat/delta/cap; the switch on
      // the stat key is the whole dispatch (no closure tables).
      const def = getHosannaBlasterPowerupDef(powerup.kind);
      if (def.stat === 'bombCapacity') {
        player.bombCapacity = Math.min(def.max, player.bombCapacity + def.delta);
      } else {
        player.blastRadius = Math.min(def.max, player.blastRadius + def.delta);
      }
      this.scoreValue += player.isHuman ? 100 : 0;
      this.soundEvents.push('powerup');
    }
  }

  private checkWinState(): void {
    if (this.isGameOverValue || this.isLevelClearValue) {
      return;
    }
    const cpuPlayers = this.players.filter(player => !player.isHuman);
    const hasAliveHuman = this.players.some(player => player.isHuman && player.isAlive);
    if (hasAliveHuman && cpuPlayers.length > 0 && cpuPlayers.every((player) => !player.isAlive)) {
      this.isLevelClearValue = true;
      this.scoreValue += 1000;
      this.soundEvents.push('win');
      if (this.levelIndex >= this.levelSources.length - 1) {
        this.isWonValue = true;
      }
    }
  }

  private createPlayer(id: HosannaBlasterPlayerId): MutablePlayer {
    const spawn = this.level.spawns[id];
    const x = spawn.x * HOSANNA_BLASTER_CELL_SIZE + (HOSANNA_BLASTER_CELL_SIZE - PLAYER_SIZE) / 2;
    const y = spawn.y * HOSANNA_BLASTER_CELL_SIZE + (HOSANNA_BLASTER_CELL_SIZE - PLAYER_SIZE) / 2;
    return {
      id,
      label: this.getPlayerConfig(id).label ?? PLAYER_LABELS[id],
      cellX: spawn.x,
      cellY: spawn.y,
      x,
      y,
      width: PLAYER_SIZE,
      height: PLAYER_SIZE,
      isHuman: this.getPlayerConfig(id).control === 'human',
      isAlive: true,
      bombCapacity: 1,
      blastRadius: 2,
      activeBombs: 0,
      moveCooldownMs: 0,
      targetX: x,
      targetY: y,
      moveStartX: x,
      moveStartY: y,
      moveAnimationElapsedMs: 0,
      moveAnimationDurationMs: 0,
    };
  }

  private getInputForPlayer(input: HosannaBlasterInputState | HosannaBlasterInputByPlayer, playerId: HosannaBlasterPlayerId): HosannaBlasterInputState {
    if ('direction' in input) {
      return input;
    }
    return input[playerId] ?? NO_INPUT;
  }

  private getPlayerConfig(id: HosannaBlasterPlayerId): HosannaBlasterPlayerConfig {
    return this.playerConfigs.find(config => config.id === id) ?? DEFAULT_HOSANNA_BLASTER_PLAYER_CONFIGS[PLAYER_IDS.indexOf(id)];
  }

  private normalizePlayerConfigs(configs: HosannaBlasterPlayerConfig[]): HosannaBlasterPlayerConfig[] {
    const normalized: HosannaBlasterPlayerConfig[] = [];
    for (let i = 0; i < PLAYER_IDS.length; i++) {
      const id = PLAYER_IDS[i];
      let config: HosannaBlasterPlayerConfig | undefined;
      for (let c = 0; c < configs.length; c++) {
        if (configs[c].id === id) {
          config = configs[c];
          break;
        }
      }
      const fallback = DEFAULT_HOSANNA_BLASTER_PLAYER_CONFIGS[i];
      normalized.push({
        id,
        control: config?.control ?? fallback.control,
        controllerPlayerIndex: config?.controllerPlayerIndex ?? fallback.controllerPlayerIndex,
        label: config?.label ?? fallback.label,
      });
    }
    return normalized;
  }

  private createPowerup(powerup: HosannaBlasterPowerupDefinition): MutablePowerup {
    return {
      id: powerup.id,
      cellX: powerup.x,
      cellY: powerup.y,
      kind: powerup.kind,
      x: powerup.x * HOSANNA_BLASTER_CELL_SIZE + (HOSANNA_BLASTER_CELL_SIZE - POWERUP_SIZE) / 2,
      y: powerup.y * HOSANNA_BLASTER_CELL_SIZE + (HOSANNA_BLASTER_CELL_SIZE - POWERUP_SIZE) / 2,
      width: POWERUP_SIZE,
      height: POWERUP_SIZE,
      collected: false,
    };
  }

  private markTilesDirty(): void {
    this.areTileSnapshotsDirty = true;
    this.tilesVersionValue++;
  }

  private getTileSnapshots(): HosannaBlasterTileSnapshot[] {
    // Rebuilt only when a tile actually changes — renderers read this every frame.
    if (!this.areTileSnapshotsDirty) {
      return this.cachedTileSnapshots;
    }
    const tiles: HosannaBlasterTileSnapshot[] = [];
    for (let y = 0; y < this.level.height; y++) {
      for (let x = 0; x < this.level.width; x++) {
        const tile = getHosannaBlasterTile(this.level, x, y);
        tiles.push({
          id: `tile-${x}-${y}`,
          cellX: x,
          cellY: y,
          kind: tile === 'empty' ? 'floor' : tile,
          x: x * HOSANNA_BLASTER_CELL_SIZE,
          y: y * HOSANNA_BLASTER_CELL_SIZE,
          width: HOSANNA_BLASTER_CELL_SIZE,
          height: HOSANNA_BLASTER_CELL_SIZE,
        });
      }
    }
    this.cachedTileSnapshots = tiles;
    this.areTileSnapshotsDirty = false;
    return tiles;
  }

  private getNextCell(cellX: number, cellY: number, direction: HosannaBlasterDirection): { x: number; y: number } {
    if (direction === 'left') {
      return { x: cellX - 1, y: cellY };
    }
    if (direction === 'right') {
      return { x: cellX + 1, y: cellY };
    }
    if (direction === 'up') {
      return { x: cellX, y: cellY - 1 };
    }
    if (direction === 'down') {
      return { x: cellX, y: cellY + 1 };
    }
    return { x: cellX, y: cellY };
  }

  private getMessage(): string {
    if (this.isWonValue) {
      return 'VICTORY - OK TO RESTART';
    }
    if (this.isGameOverValue) {
      return 'BLASTED - OK TO RESTART';
    }
    if (this.isLevelClearValue) {
      return 'LEVEL CLEAR - OK FOR NEXT';
    }
    if (this.isPausedValue) {
      return 'PAUSED - OK TO RESUME';
    }
    return '';
  }
}
