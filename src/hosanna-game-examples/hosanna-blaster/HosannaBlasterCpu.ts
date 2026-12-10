import type { HosannaBlasterDirection, HosannaBlasterGame, HosannaBlasterPlayerSnapshot } from './HosannaBlasterGame';
import type { HosannaBlasterPlayerId, HosannaBlasterPoint } from './HosannaBlasterLevel';

export interface HosannaBlasterCpuCommand {
  direction: HosannaBlasterDirection;
  placeBomb: boolean;
}

const DIRECTIONS: HosannaBlasterDirection[] = ['left', 'right', 'up', 'down'];
const DIRECTION_OFFSETS: Record<string, HosannaBlasterPoint> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
};

const DECISION_INTERVAL_MS = 250;
// A bomb fuse is 2300ms and CPU moves take ~430ms each, so ~5 moves fit before detonation.
const ESCAPE_SEARCH_LIMIT = 5;
const NO_DEPTH_LIMIT = -1;

type CpuGoalMode = 'cell' | 'adjacent-block' | 'safe';

interface CpuGoal {
  mode: CpuGoalMode;
  targetX: number;
  targetY: number;
  extraThreat: HosannaBlasterPoint[];
}

interface CpuPlanState {
  elapsedMs: number;
  direction: HosannaBlasterDirection;
}

const NO_EXTRA_THREAT: HosannaBlasterPoint[] = [];

export class HosannaBlasterCpu {
  private planByPlayer: Partial<Record<HosannaBlasterPlayerId, CpuPlanState>> = {};

  tick(game: HosannaBlasterGame, player: HosannaBlasterPlayerSnapshot, deltaMs: number): HosannaBlasterCpuCommand {
    let plan = this.planByPlayer[player.id];
    if (plan === undefined) {
      plan = { elapsedMs: DECISION_INTERVAL_MS, direction: '' };
      this.planByPlayer[player.id] = plan;
    }
    plan.elapsedMs += Math.min(Math.max(deltaMs, 0), 120);

    if (plan.elapsedMs < DECISION_INTERVAL_MS) {
      if (plan.direction !== '' && !this.isStepSafe(game, player, plan.direction)) {
        plan.direction = this.chooseDirection(game, player);
      }
      return { direction: plan.direction, placeBomb: false };
    }

    plan.elapsedMs = 0;
    if (this.shouldPlaceBomb(game, player)) {
      // Plan the retreat against the bomb we are about to drop, not the board as it is now.
      const plannedBlast = game.getPlannedBlastCells(player.cellX, player.cellY, player.blastRadius);
      const retreat = this.firstStepToSafety(game, player, plannedBlast);
      plan.direction = retreat === undefined ? '' : retreat;
      return { direction: plan.direction, placeBomb: true };
    }
    plan.direction = this.chooseDirection(game, player);
    return { direction: plan.direction, placeBomb: false };
  }

  reset(): void {
    this.planByPlayer = {};
  }

  private isStepSafe(game: HosannaBlasterGame, player: HosannaBlasterPlayerSnapshot, direction: HosannaBlasterDirection): boolean {
    const nextCell = this.getNextPoint(player, direction);
    return game.canPlayerEnter(nextCell.x, nextCell.y) && !game.isCellThreatened(nextCell.x, nextCell.y);
  }

  private chooseDirection(game: HosannaBlasterGame, player: HosannaBlasterPlayerSnapshot): HosannaBlasterDirection {
    // Priority 1: get out of any blast lane we are standing in.
    if (game.isCellThreatened(player.cellX, player.cellY)) {
      const escape = this.firstStepToSafety(game, player, NO_EXTRA_THREAT);
      if (escape !== undefined) {
        return escape;
      }
      // No safe cell reachable — at least step somewhere legal.
      for (const direction of DIRECTIONS) {
        const nextCell = this.getNextPoint(player, direction);
        if (game.canPlayerEnter(nextCell.x, nextCell.y)) {
          return direction;
        }
      }
      return '';
    }

    // Priority 2: hunt the human along open corridors; fall back to mining toward the nearest block.
    const human = game.getHumanPlayer();
    const huntGoal: CpuGoal = { mode: 'cell', targetX: human.cellX, targetY: human.cellY, extraThreat: NO_EXTRA_THREAT };
    const huntStep = this.bfsFirstStep(game, player, huntGoal, false, NO_DEPTH_LIMIT);
    if (huntStep !== undefined) {
      return huntStep;
    }
    const mineGoal: CpuGoal = { mode: 'adjacent-block', targetX: -1, targetY: -1, extraThreat: NO_EXTRA_THREAT };
    const mineStep = this.bfsFirstStep(game, player, mineGoal, false, NO_DEPTH_LIMIT);
    if (mineStep !== undefined) {
      return mineStep;
    }
    // Priority 3: nothing reachable - keep moving so we are not a sitting target.
    for (const direction of DIRECTIONS) {
      if (this.isStepSafe(game, player, direction)) {
        return direction;
      }
    }
    return '';
  }

  private shouldPlaceBomb(game: HosannaBlasterGame, player: HosannaBlasterPlayerSnapshot): boolean {
    if (player.activeBombs >= player.bombCapacity || game.isCellThreatened(player.cellX, player.cellY)) {
      return false;
    }
    const human = game.getHumanPlayer();
    const humanInRange = human.isAlive
      && game.hasClearBlastLine(player.cellX, player.cellY, human.cellX, human.cellY, player.blastRadius);
    if (!humanInRange && game.getAdjacentBlockCount(player.cellX, player.cellY) === 0) {
      return false;
    }
    // Never drop a bomb we cannot outrun.
    const plannedBlast = game.getPlannedBlastCells(player.cellX, player.cellY, player.blastRadius);
    return this.firstStepToSafety(game, player, plannedBlast) !== undefined;
  }

  /**
   * BFS to the nearest cell that is neither threatened now nor inside extraThreat.
   * Returns the first step of that path, or undefined when no safe cell is reachable in time.
   */
  private firstStepToSafety(
    game: HosannaBlasterGame,
    player: HosannaBlasterPlayerSnapshot,
    extraThreat: HosannaBlasterPoint[]
  ): HosannaBlasterDirection | undefined {
    const goal: CpuGoal = { mode: 'safe', targetX: -1, targetY: -1, extraThreat };
    return this.bfsFirstStep(game, player, goal, true, ESCAPE_SEARCH_LIMIT);
  }

  private isGoalCell(game: HosannaBlasterGame, goal: CpuGoal, x: number, y: number): boolean {
    if (goal.mode === 'cell') {
      return x === goal.targetX && y === goal.targetY;
    }
    if (goal.mode === 'adjacent-block') {
      return game.getAdjacentBlockCount(x, y) > 0;
    }
    if (game.isCellThreatened(x, y)) {
      return false;
    }
    for (const cell of goal.extraThreat) {
      if (cell.x === x && cell.y === y) {
        return false;
      }
    }
    return true;
  }

  private bfsFirstStep(
    game: HosannaBlasterGame,
    player: HosannaBlasterPlayerSnapshot,
    goal: CpuGoal,
    allowThreatenedTransit: boolean,
    depthLimit: number
  ): HosannaBlasterDirection | undefined {
    const width = game.getLevelWidth();
    const height = game.getLevelHeight();
    const visited: boolean[] = [];
    for (let i = 0; i < width * height; i++) {
      visited.push(false);
    }
    const queueX: number[] = [player.cellX];
    const queueY: number[] = [player.cellY];
    const queueFirst: HosannaBlasterDirection[] = [''];
    const queueDepth: number[] = [0];
    visited[player.cellY * width + player.cellX] = true;
    let head = 0;

    while (head < queueX.length) {
      const x = queueX[head];
      const y = queueY[head];
      const firstStep = queueFirst[head];
      const depth = queueDepth[head];
      head++;
      if (depth > 0 && this.isGoalCell(game, goal, x, y)) {
        return firstStep;
      }
      if (depthLimit >= 0 && depth >= depthLimit) {
        continue;
      }
      for (const direction of DIRECTIONS) {
        const offset = DIRECTION_OFFSETS[direction];
        const nextX = x + offset.x;
        const nextY = y + offset.y;
        if (nextX < 0 || nextY < 0 || nextX >= width || nextY >= height) {
          continue;
        }
        const index = nextY * width + nextX;
        if (visited[index] || !game.canPlayerEnter(nextX, nextY)) {
          continue;
        }
        // When hunting we refuse to path through blast lanes; when escaping we may sprint across them.
        if (!allowThreatenedTransit && game.isCellThreatened(nextX, nextY)) {
          continue;
        }
        visited[index] = true;
        queueX.push(nextX);
        queueY.push(nextY);
        queueFirst.push(firstStep === '' ? direction : firstStep);
        queueDepth.push(depth + 1);
      }
    }
    return undefined;
  }

  private getNextPoint(player: HosannaBlasterPlayerSnapshot, direction: HosannaBlasterDirection): HosannaBlasterPoint {
    if (direction === '') {
      return { x: player.cellX, y: player.cellY };
    }
    const offset = DIRECTION_OFFSETS[direction];
    return { x: player.cellX + offset.x, y: player.cellY + offset.y };
  }
}
