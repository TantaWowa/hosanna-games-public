import { describe, expect, it, vi } from 'vitest';
import { TETRIS_BOARD_HEIGHT, TETRIS_BOARD_WIDTH, TetrisGame } from './TetrisGame';

function countBoardHoles(game: TetrisGame): number {
  const snapshot = game.getSnapshot();
  let holes = 0;
  for (let x = 0; x < TETRIS_BOARD_WIDTH; x++) {
    let hasOccupiedCellAbove = false;
    for (let y = 0; y < TETRIS_BOARD_HEIGHT; y++) {
      if (snapshot.board[y * TETRIS_BOARD_WIDTH + x]) {
        hasOccupiedCellAbove = true;
      } else if (hasOccupiedCellAbove) {
        holes++;
      }
    }
  }
  return holes;
}

function runSteadyAutoplay(game: TetrisGame, maxSteps: number): void {
  for (let step = 0; step < maxSteps && !game.getSnapshot().isGameOver; step++) {
    const plan = game.getBestPlacementPlan('steady');
    if (!plan) {
      game.tick(80);
      continue;
    }
    const active = game.getActivePiece();
    if (active.rotation !== plan.rotation) {
      game.rotateClockwise();
    } else if (active.x < plan.x) {
      game.move(1);
    } else if (active.x > plan.x) {
      game.move(-1);
    } else {
      game.softDropRows(8);
    }
    game.tick(80);
  }
}

describe('TetrisGame', () => {
  it('creates a playable snapshot with active and ghost cells', () => {
    const game = new TetrisGame();
    const snapshot = game.getSnapshot();

    expect(snapshot.activeCells).toHaveLength(4);
    expect(snapshot.ghostCells).toHaveLength(4);
    expect(snapshot.board).toHaveLength(TETRIS_BOARD_WIDTH * TETRIS_BOARD_HEIGHT);
    expect(snapshot.boardCellOpacities).toHaveLength(TETRIS_BOARD_WIDTH * TETRIS_BOARD_HEIGHT);
    expect(snapshot.boardCellYOffset).toHaveLength(TETRIS_BOARD_WIDTH * TETRIS_BOARD_HEIGHT);
    expect(snapshot.activePiece.type).toBeDefined();
    expect(snapshot.ghostPiece.type).toBe(snapshot.activePiece.type);
  });

  it('keeps pieces inside the horizontal board bounds', () => {
    const game = new TetrisGame();

    for (let i = 0; i < 20; i++) {
      game.move(-1);
    }
    expect(game.getSnapshot().activeCells.every((cell) => cell.x >= 0)).toBe(true);

    for (let i = 0; i < 30; i++) {
      game.move(1);
    }
    expect(game.getSnapshot().activeCells.every((cell) => cell.x < TETRIS_BOARD_WIDTH)).toBe(true);
  });

  it('projects the ghost piece at or below the active piece', () => {
    const game = new TetrisGame();
    const snapshot = game.getSnapshot();
    const activeMinY = Math.min(...snapshot.activeCells.map((cell) => cell.y));
    const ghostMinY = Math.min(...snapshot.ghostCells.map((cell) => cell.y));

    expect(ghostMinY).toBeGreaterThanOrEqual(activeMinY);
  });

  it('locks pieces after enough ticks and increases occupied cells', () => {
    const game = new TetrisGame();

    for (let i = 0; i < 240; i++) {
      game.tick(80);
    }

    expect(game.getSnapshot().board.filter(Boolean).length).toBeGreaterThan(0);
  });

  it('can rotate an active piece without losing its four cells', () => {
    const game = new TetrisGame();

    game.rotateClockwise();

    expect(game.getSnapshot().activeCells).toHaveLength(4);
  });

  it('soft drops multiple rows at once for held down input', () => {
    const game = new TetrisGame();
    const startY = Math.min(...game.getSnapshot().activeCells.map((cell) => cell.y));

    game.softDropRows(10);

    const endY = Math.min(...game.getSnapshot().activeCells.map((cell) => cell.y));
    expect(endY).toBeGreaterThan(startY + 1);
  });

  it('increments lock generation when a soft drop locks the active piece', () => {
    const game = new TetrisGame();
    const startGeneration = game.getLockGeneration();

    for (let i = 0; i < TETRIS_BOARD_HEIGHT; i++) {
      game.softDropRows(1);
    }

    expect(game.getLockGeneration()).toBeGreaterThan(startGeneration);
  });

  it('returns an active piece copy for controllers', () => {
    const game = new TetrisGame();
    const active = game.getActivePiece();

    expect(active.type).toBeDefined();
    expect(active.rotation).toBeGreaterThanOrEqual(0);
  });

  it('can plan a legal autoplay landing', () => {
    const game = new TetrisGame();
    const plan = game.getBestPlacementPlan();

    expect(plan).toBeDefined();
    expect(plan?.rotation).toBeGreaterThanOrEqual(0);
    expect(plan?.rotation).toBeLessThan(4);
    expect(plan?.y).toBeLessThan(TETRIS_BOARD_HEIGHT);
  });

  it('can plan a legal max-points autoplay landing', () => {
    const game = new TetrisGame();
    const plan = game.getBestPlacementPlan('max');

    expect(plan).toBeDefined();
    expect(plan?.rotation).toBeGreaterThanOrEqual(0);
    expect(plan?.rotation).toBeLessThan(4);
    expect(plan?.y).toBeLessThan(TETRIS_BOARD_HEIGHT);
  });

  it('reports fractional fall offset between grid rows', () => {
    const game = new TetrisGame();

    game.tick(80);

    expect(game.getActiveFallOffsetRows()).toBeGreaterThan(0);
    expect(game.getActiveFallOffsetRows()).toBeLessThan(1);
  });

  it('does not report fall offset when the active piece cannot move down', () => {
    const game = new TetrisGame();
    const harness = game as unknown as {
      active: { type: string; color: string; x: number; y: number; rotation: number };
      dropElapsed: number;
    };
    harness.active = { type: 'O', color: 'yellow', x: 3, y: TETRIS_BOARD_HEIGHT - 2, rotation: 0 };
    harness.dropElapsed = 80;

    expect(game.getActiveFallOffsetRows()).toBe(0);
  });

  it('reports combo text and stronger shake for multi-line clears', () => {
    const singleLineGame = new TetrisGame();
    const singleHarness = singleLineGame as unknown as {
      clearingRows: number[];
      clearElapsed: number;
      comboMultiplier: number;
      comboElapsed: number;
    };
    singleHarness.clearingRows = [TETRIS_BOARD_HEIGHT - 1];
    singleHarness.clearElapsed = 10;
    singleHarness.comboMultiplier = 0;
    singleHarness.comboElapsed = 0;

    const tripleLineGame = new TetrisGame();
    const tripleHarness = tripleLineGame as unknown as {
      clearingRows: number[];
      clearElapsed: number;
      comboMultiplier: number;
      comboElapsed: number;
    };
    tripleHarness.clearingRows = [TETRIS_BOARD_HEIGHT - 3, TETRIS_BOARD_HEIGHT - 2, TETRIS_BOARD_HEIGHT - 1];
    tripleHarness.clearElapsed = 10;
    tripleHarness.comboMultiplier = 2;
    tripleHarness.comboElapsed = 10;

    const singleSnapshot = singleLineGame.getSnapshot();
    const tripleSnapshot = tripleLineGame.getSnapshot();

    expect(singleSnapshot.comboMultiplier).toBe(0);
    expect(singleSnapshot.comboTextOpacity).toBe(0);
    expect(tripleSnapshot.comboMultiplier).toBe(2);
    expect(tripleSnapshot.comboTextOpacity).toBeGreaterThan(0);
    expect(tripleSnapshot.comboTextScale).toBeGreaterThan(1);
    expect(Math.abs(tripleSnapshot.bucketShakeX)).toBeGreaterThan(Math.abs(singleSnapshot.bucketShakeX));
  });

  it('keeps combo text visible after cleared rows finish collapsing', () => {
    const game = new TetrisGame();
    const harness = game as unknown as {
      clearingRows: number[];
      clearElapsed: number;
      comboMultiplier: number;
      comboElapsed: number;
    };
    harness.clearingRows = [TETRIS_BOARD_HEIGHT - 2, TETRIS_BOARD_HEIGHT - 1];
    harness.clearElapsed = 0;
    harness.comboMultiplier = 1;
    harness.comboElapsed = 0;

    for (let i = 0; i < 5; i++) {
      game.tick(80);
    }

    const snapshot = game.getSnapshot();
    expect(snapshot.clearingRows).toHaveLength(0);
    expect(snapshot.comboMultiplier).toBe(1);
    expect(snapshot.comboTextOpacity).toBeGreaterThan(0.4);
    expect(snapshot.comboTextScale).toBeGreaterThan(1);
  });

  it('preserves horizontal cell order when compacting cleared rows', () => {
    const game = new TetrisGame();
    const harness = game as unknown as {
      board: Array<string | undefined>;
      clearingRows: number[];
      clearElapsed: number;
      index(x: number, y: number): number;
    };

    harness.board = new Array(TETRIS_BOARD_WIDTH * TETRIS_BOARD_HEIGHT).fill(undefined);
    harness.board[harness.index(0, TETRIS_BOARD_HEIGHT - 2)] = 'cyan';
    harness.board[harness.index(TETRIS_BOARD_WIDTH - 1, TETRIS_BOARD_HEIGHT - 2)] = 'blue';
    for (let x = 0; x < TETRIS_BOARD_WIDTH; x++) {
      harness.board[harness.index(x, TETRIS_BOARD_HEIGHT - 1)] = 'red';
    }
    harness.clearingRows = [TETRIS_BOARD_HEIGHT - 1];
    harness.clearElapsed = 0;

    for (let i = 0; i < 4; i++) {
      game.tick(80);
    }

    const snapshot = game.getSnapshot();
    expect(snapshot.board[(TETRIS_BOARD_HEIGHT - 1) * TETRIS_BOARD_WIDTH]).toBe('cyan');
    expect(snapshot.board[(TETRIS_BOARD_HEIGHT * TETRIS_BOARD_WIDTH) - 1]).toBe('blue');
  });

  it('keeps deterministic steady autoplay from accumulating ugly internal holes', () => {
    const random = vi.spyOn(Math, 'random');
    const sequence = [0.01, 0.95, 0.2, 0.8, 0.42, 0.66, 0.13, 0.57];
    let index = 0;
    random.mockImplementation(() => {
      const value = sequence[index % sequence.length];
      index++;
      return value;
    });
    try {
      const game = new TetrisGame();

      runSteadyAutoplay(game, 2500);

      const snapshot = game.getSnapshot();
      expect(snapshot.isGameOver).toBe(false);
      expect(snapshot.lines).toBeGreaterThan(120);
      expect(countBoardHoles(game)).toBeLessThanOrEqual(3);
    } finally {
      random.mockRestore();
    }
  });
});
