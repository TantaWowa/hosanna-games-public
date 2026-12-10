export const TETRIS_BOARD_WIDTH = 10;
export const TETRIS_BOARD_HEIGHT = 20;

export type TetrisBlockColor = 'cyan' | 'blue' | 'orange' | 'yellow' | 'green' | 'purple' | 'red';
export type TetrisPieceType = 'I' | 'J' | 'L' | 'O' | 'S' | 'T' | 'Z';

export interface TetrisCell {
  x: number;
  y: number;
  color: TetrisBlockColor;
}

export interface TetrisLockedCell {
  x: number;
  y: number;
}

export interface TetrisPiece {
  type: TetrisPieceType;
  color: TetrisBlockColor;
  x: number;
  y: number;
  rotation: number;
}

export interface TetrisPlacementPlan {
  x: number;
  y: number;
  rotation: number;
}

export type TetrisPlacementStrategy = 'steady' | 'max';

/** Cursor for advancePlacementPlan's incremental candidate search. */
export interface TetrisPlacementSearchState {
  index: number;
  bestScore: number;
  bestPlan?: TetrisPlacementPlan;
}

export interface TetrisSnapshot {
  board: Array<TetrisBlockColor | undefined>;
  boardCellOpacities: number[];
  boardCellYOffset: number[];
  activePiece: TetrisPiece;
  ghostPiece: TetrisPiece;
  activeCells: TetrisCell[];
  ghostCells: TetrisCell[];
  nextCells: TetrisCell[];
  clearingRows: number[];
  comboMultiplier: number;
  comboTextOpacity: number;
  comboTextScale: number;
  lineFlashOpacity: number;
  bucketShakeX: number;
  bucketShakeY: number;
  score: number;
  level: number;
  lines: number;
  topScore: number;
  isGameOver: boolean;
}

/**
 * Numbers-only render fingerprint (HOSANTRIS-2). Compared field-wise by
 * `HosantrisRigController.captureFrame` — no template-literal keys on the
 * per-frame path. `clearingRowsSignature` is an integer bit-flag set
 * (one flag per clearing row). Ghost type/color always match the active
 * piece, so `activeType` covers both.
 */
export interface TetrisRenderState {
  activeType: number;
  activeX: number;
  activeY: number;
  activeRotation: number;
  ghostX: number;
  ghostY: number;
  ghostRotation: number;
  nextType: number;
  nextRotation: number;
  boardGeneration: number;
  clearingRowsSignature: number;
  clearFrame: number;
  score: number;
  level: number;
  lines: number;
  topScore: number;
  isGameOver: number;
  comboMultiplier: number;
  comboFrame: number;
}

export function createTetrisRenderState(): TetrisRenderState {
  return {
    activeType: -1,
    activeX: 0,
    activeY: 0,
    activeRotation: 0,
    ghostX: 0,
    ghostY: 0,
    ghostRotation: 0,
    nextType: -1,
    nextRotation: 0,
    boardGeneration: -1,
    clearingRowsSignature: 0,
    clearFrame: 0,
    score: -1,
    level: -1,
    lines: -1,
    topScore: -1,
    isGameOver: 0,
    comboMultiplier: 0,
    comboFrame: 0,
  };
}

export function copyTetrisRenderState(source: TetrisRenderState, target: TetrisRenderState): void {
  target.activeType = source.activeType;
  target.activeX = source.activeX;
  target.activeY = source.activeY;
  target.activeRotation = source.activeRotation;
  target.ghostX = source.ghostX;
  target.ghostY = source.ghostY;
  target.ghostRotation = source.ghostRotation;
  target.nextType = source.nextType;
  target.nextRotation = source.nextRotation;
  target.boardGeneration = source.boardGeneration;
  target.clearingRowsSignature = source.clearingRowsSignature;
  target.clearFrame = source.clearFrame;
  target.score = source.score;
  target.level = source.level;
  target.lines = source.lines;
  target.topScore = source.topScore;
  target.isGameOver = source.isGameOver;
  target.comboMultiplier = source.comboMultiplier;
  target.comboFrame = source.comboFrame;
}

const PIECE_COLORS: Record<TetrisPieceType, TetrisBlockColor> = {
  I: 'cyan',
  J: 'blue',
  L: 'orange',
  O: 'yellow',
  S: 'green',
  T: 'purple',
  Z: 'red',
};

const PIECE_ORDER: TetrisPieceType[] = ['I', 'J', 'L', 'O', 'S', 'T', 'Z'];

/** Numeric piece-type index for the numbers-only render state (HOSANTRIS-2). */
const PIECE_TYPE_INDEX: Record<TetrisPieceType, number> = {
  I: 0,
  J: 1,
  L: 2,
  O: 3,
  S: 4,
  T: 5,
  Z: 6,
};

const BOARD_CELL_COUNT = TETRIS_BOARD_WIDTH * TETRIS_BOARD_HEIGHT;
const PIECE_CELL_COUNT = 4;

// Power-of-two flag per board row (avoids `1 << row` bitwise ops, which the
// Roku transpiler lowers through slow ToInt32 polyfills).
const ROW_FLAGS: number[] = [];
{
  let flag = 1;
  for (let row = 0; row < TETRIS_BOARD_HEIGHT; row++) {
    ROW_FLAGS.push(flag);
    flag *= 2;
  }
}

/** Preallocated 4-record cell buffer for cellsForPieceInto (HOSANTRIS-4). */
function createCellBuffer(): TetrisCell[] {
  return [
    { x: 0, y: 0, color: 'cyan' },
    { x: 0, y: 0, color: 'cyan' },
    { x: 0, y: 0, color: 'cyan' },
    { x: 0, y: 0, color: 'cyan' },
  ];
}

const SHAPES: Record<TetrisPieceType, number[][][]> = {
  I: [
    [[0, 1], [1, 1], [2, 1], [3, 1]],
    [[2, 0], [2, 1], [2, 2], [2, 3]],
    [[0, 2], [1, 2], [2, 2], [3, 2]],
    [[1, 0], [1, 1], [1, 2], [1, 3]],
  ],
  J: [
    [[0, 0], [0, 1], [1, 1], [2, 1]],
    [[1, 0], [2, 0], [1, 1], [1, 2]],
    [[0, 1], [1, 1], [2, 1], [2, 2]],
    [[1, 0], [1, 1], [0, 2], [1, 2]],
  ],
  L: [
    [[2, 0], [0, 1], [1, 1], [2, 1]],
    [[1, 0], [1, 1], [1, 2], [2, 2]],
    [[0, 1], [1, 1], [2, 1], [0, 2]],
    [[0, 0], [1, 0], [1, 1], [1, 2]],
  ],
  O: [
    [[1, 0], [2, 0], [1, 1], [2, 1]],
    [[1, 0], [2, 0], [1, 1], [2, 1]],
    [[1, 0], [2, 0], [1, 1], [2, 1]],
    [[1, 0], [2, 0], [1, 1], [2, 1]],
  ],
  S: [
    [[1, 0], [2, 0], [0, 1], [1, 1]],
    [[1, 0], [1, 1], [2, 1], [2, 2]],
    [[1, 1], [2, 1], [0, 2], [1, 2]],
    [[0, 0], [0, 1], [1, 1], [1, 2]],
  ],
  T: [
    [[1, 0], [0, 1], [1, 1], [2, 1]],
    [[1, 0], [1, 1], [2, 1], [1, 2]],
    [[0, 1], [1, 1], [2, 1], [1, 2]],
    [[1, 0], [0, 1], [1, 1], [1, 2]],
  ],
  Z: [
    [[0, 0], [1, 0], [1, 1], [2, 1]],
    [[2, 0], [1, 1], [2, 1], [1, 2]],
    [[0, 1], [1, 1], [1, 2], [2, 2]],
    [[1, 0], [0, 1], [1, 1], [0, 2]],
  ],
};

const NORMAL_DROP_MS = 650;
const SOFT_DROP_MS = 18;
const CLEAR_FLASH_MS = 220;
const CLEAR_COLLAPSE_ROW_MS = 0;
const COMBO_TEXT_MS = 1000;

export class TetrisGame {
  private board: Array<TetrisBlockColor | undefined> = [];
  private active!: TetrisPiece;
  private next!: TetrisPiece;
  private dropElapsed = 0;
  private clearElapsed = 0;
  private clearingRows: number[] = [];
  private lockGeneration = 0;
  /** Reused records for the last locked piece's cells (max 4). */
  private readonly lastLockedCells: TetrisLockedCell[] = [
    { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 },
  ];
  private lastLockedCellCount = 0;
  private boardGeneration = 0;
  /** Bumped whenever autoplay planning inputs change (HOSANTRIS-8):
   *  lockPiece / finishLineClear / reset / spawnNext. */
  private planningGeneration = 0;
  private comboMultiplier = 0;
  private comboElapsed = 0;
  /** Reused ghost workspace (HOSANTRIS-3) — mutated in place, never copied. */
  private readonly ghostPiece: TetrisPiece = { type: 'I', color: 'cyan', x: 0, y: 0, rotation: 0 };
  private hasCachedGhost = false;
  private cachedGhostLockGeneration = -1;
  private cachedGhostX = 0;
  private cachedGhostY = 0;
  private cachedGhostRotation = 0;
  /** Reused render-state workspace (HOSANTRIS-2) — getRenderState mutates and
   *  returns this single object; callers copy fields they need to keep. */
  private readonly renderState: TetrisRenderState = createTetrisRenderState();
  /**
   * Persistent snapshot workspace (HOSANTRIS-1): getSnapshot mutates and
   * returns this single object every call. Consumers must read it live —
   * it is NOT a historical copy and its arrays are reused between frames.
   */
  private readonly liveSnapshot: TetrisSnapshot = {
    board: new Array<TetrisBlockColor | undefined>(BOARD_CELL_COUNT).fill(undefined),
    boardCellOpacities: [],
    boardCellYOffset: [],
    activePiece: { type: 'I', color: 'cyan', x: 0, y: 0, rotation: 0 },
    ghostPiece: { type: 'I', color: 'cyan', x: 0, y: 0, rotation: 0 },
    activeCells: createCellBuffer(),
    ghostCells: createCellBuffer(),
    nextCells: createCellBuffer(),
    clearingRows: [],
    comboMultiplier: 0,
    comboTextOpacity: 0,
    comboTextScale: 1,
    lineFlashOpacity: 0,
    bucketShakeX: 0,
    bucketShakeY: 0,
    score: 0,
    level: 1,
    lines: 0,
    topScore: 0,
    isGameOver: false,
  };
  // Dedicated scratch cell buffers, one per purpose (HOSANTRIS-4) so no two
  // in-flight uses can stomp each other.
  private readonly planCells: TetrisCell[] = createCellBuffer();
  private readonly lockCells: TetrisCell[] = createCellBuffer();
  private readonly scoreCells: TetrisCell[] = createCellBuffer();
  private readonly pieceCellsScratch: TetrisCell[] = createCellBuffer();

  score = 0;
  level = 1;
  lines = 0;
  topScore = 220;
  isGameOver = false;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.board = [];
    for (let i = 0; i < TETRIS_BOARD_WIDTH * TETRIS_BOARD_HEIGHT; i++) {
      this.board.push(undefined);
    }
    this.score = 0;
    this.level = 1;
    this.lines = 0;
    this.isGameOver = false;
    this.clearingRows = [];
    this.clearElapsed = 0;
    this.dropElapsed = 0;
    this.lockGeneration = 0;
    this.boardGeneration = 0;
    this.planningGeneration++;
    this.comboMultiplier = 0;
    this.comboElapsed = 0;
    this.clearGhostCache();
    this.active = this.createPiece(this.randomPieceType());
    this.next = this.createPiece(this.randomPieceType());
    if (!this.canPlace(this.active, this.active.x, this.active.y, this.active.rotation)) {
      this.isGameOver = true;
    }
  }

  tick(deltaMs: number, softDrop = false): void {
    const delta = Math.min(Math.max(deltaMs, 0), 80);
    if (this.isGameOver) {
      return;
    }

    this.advanceComboText(delta);

    if (this.clearingRows.length > 0) {
      this.clearElapsed += delta;
      if (this.clearElapsed >= this.getClearDurationMs()) {
        this.finishLineClear();
      }
      return;
    }

    this.dropElapsed += delta;
    const interval = softDrop ? SOFT_DROP_MS : this.getDropIntervalMs();
    while (this.dropElapsed >= interval && this.clearingRows.length === 0 && !this.isGameOver) {
      this.dropElapsed -= interval;
      this.stepDown();
    }
  }

  /** Advance an incremental best-placement search by up to `budget` scored
   *  candidates. Autoplay uses this instead of getBestPlacementPlan to spread
   *  the 72-candidate board simulation across frames — running it in one shot
   *  stalls a Roku frame for 100ms+ every piece spawn. Returns true when the
   *  search space is exhausted (state.bestPlan holds the winner, if any). */
  advancePlacementPlan(state: TetrisPlacementSearchState, budget: number, strategy: TetrisPlacementStrategy = 'steady'): boolean {
    if (!this.canControl()) {
      return false;
    }
    if (state.index === 0) {
      this.refreshPlanScratchBoard();
    }
    const xSpan = TETRIS_BOARD_WIDTH + 8;
    const total = 4 * xSpan;
    let evaluated = 0;
    while (state.index < total && evaluated < budget) {
      const rotation = Math.floor(state.index / xSpan);
      const x = -4 + (state.index % xSpan);
      state.index++;
      const y = this.getLandingY(this.active, x, rotation);
      if (y === undefined) {
        continue;
      }
      evaluated++;
      const score = this.scorePlacementForPlan(x, y, rotation, strategy);
      if (score > state.bestScore) {
        state.bestScore = score;
        state.bestPlan = { x, y, rotation };
      }
    }
    return state.index >= total;
  }

  private planBoard: Array<TetrisBlockColor | undefined> = [];
  private planHeights: number[] = [];
  private planRowFill: number[] = [];
  private planApplied: number[] = [];

  private refreshPlanScratchBoard(): void {
    const size = TETRIS_BOARD_WIDTH * TETRIS_BOARD_HEIGHT;
    for (let i = 0; i < size; i++) {
      this.planBoard[i] = this.board[i];
    }
  }

  /** Allocation-free scorer for the amortized plan search. Applies the piece
   *  to a reused scratch board, computes heights/holes/bumpiness in a single
   *  pass, then undoes the cells. Line-clearing candidates and the 'max'
   *  strategy fall back to the exact scorePlacement (compaction semantics). */
  private scorePlacementForPlan(x: number, y: number, rotation: number, strategy: TetrisPlacementStrategy): number {
    if (strategy !== 'steady') {
      return this.scorePlacement(this.active, this.board, x, y, rotation, strategy, true);
    }
    const board = this.planBoard;
    const cells = this.cellsForPiece(this.active, x, y, rotation);
    let appliedCount = 0;
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      if (cell.y >= 0 && cell.y < TETRIS_BOARD_HEIGHT && cell.x >= 0 && cell.x < TETRIS_BOARD_WIDTH) {
        const index = this.index(cell.x, cell.y);
        board[index] = cell.color;
        this.planApplied[appliedCount] = index;
        appliedCount++;
      }
    }

    for (let row = 0; row < TETRIS_BOARD_HEIGHT; row++) {
      this.planRowFill[row] = 0;
    }
    let aggregateHeight = 0;
    let holes = 0;
    for (let column = 0; column < TETRIS_BOARD_WIDTH; column++) {
      let height = 0;
      let seenFilled = false;
      for (let row = 0; row < TETRIS_BOARD_HEIGHT; row++) {
        if (board[this.index(column, row)]) {
          if (!seenFilled) {
            seenFilled = true;
            height = TETRIS_BOARD_HEIGHT - row;
          }
          this.planRowFill[row]++;
        } else if (seenFilled) {
          holes++;
        }
      }
      this.planHeights[column] = height;
      aggregateHeight += height;
    }
    let clearedLines = 0;
    for (let row = 0; row < TETRIS_BOARD_HEIGHT; row++) {
      if (this.planRowFill[row] === TETRIS_BOARD_WIDTH) {
        clearedLines++;
      }
    }

    for (let i = 0; i < appliedCount; i++) {
      board[this.planApplied[i]] = undefined;
    }

    if (clearedLines > 0) {
      // Rare: exact scoring (with row compaction) for clearing placements.
      return this.scorePlacement(this.active, this.board, x, y, rotation, strategy, true);
    }

    let bumpiness = 0;
    for (let i = 1; i < TETRIS_BOARD_WIDTH; i++) {
      bumpiness += Math.abs(this.planHeights[i] - this.planHeights[i - 1]);
    }
    return 0 - aggregateHeight * 0.42 - holes * 2.4 - bumpiness * 0.55 + y * 0.08;
  }

  /** Finish any in-flight line clear immediately. Autoplay uses this to skip
   *  the flash/collapse animation, whose per-frame lineClearKey churn forces a
   *  full settled-board resync and surface redraw on every animation frame. */
  skipClearAnimation(): void {
    if (this.clearingRows.length > 0 && !this.isGameOver) {
      this.finishLineClear();
    }
    // Also drop the combo "BONUS!" animation: its comboTextKey changes every
    // frame for a full second after each clear, forcing per-frame snapshot
    // rebuilds — and autoplay clears lines near-continuously.
    this.comboMultiplier = 0;
    this.comboElapsed = 0;
  }

  move(dx: number): boolean {
    if (!this.canControl()) {
      return false;
    }
    const nextX = this.active.x + dx;
    if (!this.canPlace(this.active, nextX, this.active.y, this.active.rotation)) {
      return false;
    }
    this.active.x = nextX;
    return true;
  }

  rotateClockwise(): boolean {
    if (!this.canControl()) {
      if (this.isGameOver) {
        this.reset();
        return true;
      }
      return false;
    }

    const rotation = (this.active.rotation + 1) % 4;
    const kicks = [0, -1, 1, -2, 2];
    for (let i = 0; i < kicks.length; i++) {
      const x = this.active.x + kicks[i];
      if (this.canPlace(this.active, x, this.active.y, rotation)) {
        this.active.x = x;
        this.active.rotation = rotation;
        return true;
      }
    }
    return false;
  }

  softDropStep(): boolean {
    if (!this.canControl()) {
      return false;
    }
    return this.stepDown();
  }

  softDropRows(rowCount: number): boolean {
    let moved = false;
    for (let i = 0; i < rowCount; i++) {
      if (!this.softDropStep()) {
        break;
      }
      moved = true;
    }
    return moved;
  }

  getLockGeneration(): number {
    return this.lockGeneration;
  }

  /**
   * Cells filled by the most recent lock (reused records — read before the
   * next lock). Lets the renderer emit lock particles for exactly the piece's
   * cells instead of diffing all 200 board cells against a prior snapshot.
   */
  getLastLockedCells(): readonly TetrisLockedCell[] {
    return this.lastLockedCells;
  }

  getLastLockedCellCount(): number {
    return this.lastLockedCellCount;
  }

  /** Returns a COPY of the active piece — safe to hold across frames
   *  (used for historical captures like the rotation animation). Hot-path
   *  callers that only need scalars should use getActiveX/getActiveRotation. */
  getActivePiece(): TetrisPiece {
    return { ...this.active };
  }

  getActiveX(): number {
    return this.active.x;
  }

  getActiveRotation(): number {
    return this.active.rotation;
  }

  /** Reused scratch buffer (HOSANTRIS-4) — read immediately, do not hold;
   *  the same 4 records are rewritten on the next call. */
  getPieceCells(piece: TetrisPiece): TetrisCell[] {
    this.cellsForPieceInto(piece, piece.x, piece.y, piece.rotation, this.pieceCellsScratch);
    return this.pieceCellsScratch;
  }

  getActiveFallOffsetRows(softDrop = false): number {
    if (!this.canControl() || !this.canPlace(this.active, this.active.x, this.active.y + 1, this.active.rotation)) {
      return 0;
    }
    const interval = softDrop ? SOFT_DROP_MS : this.getDropIntervalMs();
    return Math.min(1, Math.max(0, this.dropElapsed / interval));
  }

  /** Numeric generation covering everything the autoplay planner keys on
   *  (HOSANTRIS-8): piece spawn, lock, line-clear completion, and reset. */
  getPlanningGeneration(): number {
    return this.planningGeneration;
  }

  /** Reused workspace (HOSANTRIS-2) — mutated and returned every call.
   *  Callers that need the previous frame's values must copy fields
   *  (see copyTetrisRenderState). */
  getRenderState(): TetrisRenderState {
    const ghost = this.getGhostPiece();
    const state = this.renderState;
    state.activeType = PIECE_TYPE_INDEX[this.active.type];
    state.activeX = this.active.x;
    state.activeY = this.active.y;
    state.activeRotation = this.active.rotation;
    state.ghostX = ghost.x;
    state.ghostY = ghost.y;
    state.ghostRotation = ghost.rotation;
    state.nextType = PIECE_TYPE_INDEX[this.next.type];
    state.nextRotation = this.next.rotation;
    state.boardGeneration = this.boardGeneration;
    state.clearingRowsSignature = this.getClearingRowsSignature();
    state.clearFrame = this.clearingRows.length > 0 ? Math.floor(this.clearElapsed) : 0;
    state.score = this.score;
    state.level = this.level;
    state.lines = this.lines;
    state.topScore = this.topScore;
    state.isGameOver = this.isGameOver ? 1 : 0;
    state.comboMultiplier = this.comboMultiplier;
    state.comboFrame = this.comboMultiplier > 0 ? Math.floor(this.comboElapsed) : 0;
    return state;
  }

  /** Integer bit-flag signature of the clearing-row set (HOSANTRIS-2). */
  private getClearingRowsSignature(): number {
    let signature = 0;
    for (let i = 0; i < this.clearingRows.length; i++) {
      signature += ROW_FLAGS[this.clearingRows[i]];
    }
    return signature;
  }

  getBestPlacementPlan(strategy: TetrisPlacementStrategy = 'steady'): TetrisPlacementPlan | undefined {
    if (!this.canControl()) {
      return undefined;
    }
    let bestPlan: TetrisPlacementPlan | undefined;
    let bestScore = -2147483647;
    for (let rotation = 0; rotation < 4; rotation++) {
      for (let x = -4; x < TETRIS_BOARD_WIDTH + 4; x++) {
        const y = this.getLandingY(this.active, x, rotation);
        if (y === undefined) {
          continue;
        }
        const score = this.scorePlacement(this.active, this.board, x, y, rotation, strategy, true);
        if (score > bestScore) {
          bestScore = score;
          bestPlan = { x, y, rotation };
        }
      }
    }
    return bestPlan;
  }

  getSnapshot(): TetrisSnapshot {
    const activeCells = this.cellsForPiece(this.active, this.active.x, this.active.y, this.active.rotation);
    const ghost = this.getGhostPiece();
    const flashProgress = this.clearingRows.length > 0 ? Math.min(1, this.clearElapsed / CLEAR_FLASH_MS) : 0;
    const isFlashing = this.clearingRows.length > 0 && this.clearElapsed < CLEAR_FLASH_MS;
    const flash = isFlashing ? Math.max(0, 1 - flashProgress * 0.35) : 0;
    const comboMultiplier = this.comboMultiplier;
    const comboProgress = comboMultiplier > 0 ? Math.min(1, this.comboElapsed / COMBO_TEXT_MS) : 0;
    const comboTextOpacity = comboMultiplier > 0 ? Math.max(0, 1 - comboProgress) : 0;
    const comboTextScale = comboMultiplier > 0 ? 1 + comboProgress * 1.05 : 1;
    const shakeMagnitude = this.clearingRows.length * (1 + comboMultiplier);
    const shake = isFlashing ? Math.sin(flashProgress * Math.PI * 6) * shakeMagnitude : 0;

    return {
      board: this.board.slice(),
      boardCellOpacities: this.getBoardCellOpacities(),
      boardCellYOffset: this.getBoardCellYOffset(),
      activePiece: { ...this.active },
      ghostPiece: { ...ghost },
      activeCells,
      ghostCells: this.cellsForPiece(ghost, ghost.x, ghost.y, ghost.rotation),
      nextCells: this.cellsForPiece(this.next, 0, 0, this.next.rotation),
      clearingRows: this.clearingRows.slice(),
      comboMultiplier,
      comboTextOpacity,
      comboTextScale,
      lineFlashOpacity: flash,
      bucketShakeX: shake,
      bucketShakeY: Math.abs(shake) * 0.35,
      score: this.score,
      level: this.level,
      lines: this.lines,
      topScore: this.topScore,
      isGameOver: this.isGameOver,
    };
  }

  private canControl(): boolean {
    return !this.isGameOver && this.clearingRows.length === 0;
  }

  private getDropIntervalMs(): number {
    return Math.max(120, NORMAL_DROP_MS - (this.level - 1) * 45);
  }

  private stepDown(): boolean {
    const y = this.active.y + 1;
    if (this.canPlace(this.active, this.active.x, y, this.active.rotation)) {
      this.active.y = y;
      return true;
    }
    this.lockPiece();
    return false;
  }

  private lockPiece(): void {
    this.lockGeneration++;
    this.boardGeneration++;
    this.clearGhostCache();
    const cells = this.cellsForPiece(this.active, this.active.x, this.active.y, this.active.rotation);
    this.lastLockedCellCount = 0;
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      if (cell.y >= 0 && cell.y < TETRIS_BOARD_HEIGHT && cell.x >= 0 && cell.x < TETRIS_BOARD_WIDTH) {
        this.board[this.index(cell.x, cell.y)] = cell.color;
        const locked = this.lastLockedCells[this.lastLockedCellCount];
        locked.x = cell.x;
        locked.y = cell.y;
        this.lastLockedCellCount++;
      }
    }

    this.clearingRows = this.findFullRows();
    if (this.clearingRows.length > 0) {
      this.clearElapsed = 0;
      const count = this.clearingRows.length;
      this.comboMultiplier = Math.max(0, count - 1);
      this.comboElapsed = 0;
      this.lines += count;
      this.level = Math.floor(this.lines / 10) + 1;
      this.score += [0, 100, 300, 500, 800][count] * this.level;
      if (this.score > this.topScore) {
        this.topScore = this.score;
      }
      return;
    }

    this.spawnNext();
  }

  private finishLineClear(): void {
    this.clearGhostCache();
    const rows: Array<Array<TetrisBlockColor | undefined>> = [];
    for (let y = TETRIS_BOARD_HEIGHT - 1; y >= 0; y--) {
      if (!this.isClearingRow(y)) {
        const row: Array<TetrisBlockColor | undefined> = [];
        for (let x = 0; x < TETRIS_BOARD_WIDTH; x++) {
          row.push(this.board[this.index(x, y)]);
        }
        rows.unshift(row);
      }
    }
    while (rows.length < TETRIS_BOARD_HEIGHT) {
      rows.unshift(new Array<TetrisBlockColor | undefined>(TETRIS_BOARD_WIDTH).fill(undefined));
    }
    this.board = rows.flat();
    this.boardGeneration++;
    this.clearingRows = [];
    this.clearElapsed = 0;
    this.spawnNext();
  }

  private spawnNext(): void {
    this.clearGhostCache();
    // HOSANTRIS-8: a new active piece (and the board change that preceded it)
    // invalidates the autoplayer's cached placement plan. lockPiece and
    // finishLineClear both route through here, so this is the single point that
    // re-keys planningGeneration for every piece; without it the planner reuses
    // one stale plan for the whole game.
    this.planningGeneration++;
    this.active = this.next;
    this.next = this.createPiece(this.randomPieceType());
    this.dropElapsed = 0;
    if (!this.canPlace(this.active, this.active.x, this.active.y, this.active.rotation)) {
      this.isGameOver = true;
    }
  }

  private getGhostPiece(): TetrisPiece {
    if (
      this.cachedGhostLockGeneration === this.lockGeneration &&
      this.cachedGhostX === this.active.x &&
      this.cachedGhostRotation === this.active.rotation
    ) {
      return {
        type: this.active.type,
        color: this.active.color,
        x: this.cachedGhostX,
        y: this.cachedGhostY,
        rotation: this.cachedGhostRotation,
      };
    }
    const ghost: TetrisPiece = {
      type: this.active.type,
      color: this.active.color,
      x: this.active.x,
      y: this.active.y,
      rotation: this.active.rotation,
    };
    while (this.canPlace(ghost, ghost.x, ghost.y + 1, ghost.rotation)) {
      ghost.y++;
    }
    this.cachedGhostLockGeneration = this.lockGeneration;
    this.cachedGhostX = ghost.x;
    this.cachedGhostY = ghost.y;
    this.cachedGhostRotation = ghost.rotation;
    return { ...ghost };
  }

  private clearGhostCache(): void {
    this.cachedGhostLockGeneration = -1;
  }

  private getLandingY(
    piece: TetrisPiece,
    x: number,
    rotation: number,
    sourceBoard: Array<TetrisBlockColor | undefined> = this.board
  ): number | undefined {
    let y = -4;
    while (!this.canPlace(piece, x, y, rotation, sourceBoard)) {
      y++;
      if (y > TETRIS_BOARD_HEIGHT) {
        return undefined;
      }
    }
    while (this.canPlace(piece, x, y + 1, rotation, sourceBoard)) {
      y++;
    }
    return y;
  }

  private scorePlacement(
    piece: TetrisPiece,
    sourceBoard: Array<TetrisBlockColor | undefined>,
    x: number,
    y: number,
    rotation: number,
    strategy: TetrisPlacementStrategy,
    includeNextPiece: boolean
  ): number {
    const board = sourceBoard.slice();
    const cells = this.cellsForPiece(piece, x, y, rotation);
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      if (cell.y >= 0 && cell.y < TETRIS_BOARD_HEIGHT && cell.x >= 0 && cell.x < TETRIS_BOARD_WIDTH) {
        board[this.index(cell.x, cell.y)] = cell.color;
      }
    }
    const clearedLines = this.countFullRows(board);
    const compactedBoard = clearedLines > 0 ? this.getCompactedBoard(board) : board;
    const evaluatedBoard = compactedBoard;
    const heights = this.getColumnHeights(evaluatedBoard);
    const aggregateHeight = heights.reduce((sum, height) => sum + height, 0);
    const holes = this.countHoles(evaluatedBoard, heights);
    const bumpiness = this.getBumpiness(heights);
    const wells = this.getWellDepths(heights);
    const deepestWell = Math.max(...wells);
    const lineScore = strategy === 'max'
      ? [0, 20, 48, 94, 180][clearedLines]
      : clearedLines * 7;

    let score = strategy === 'max'
      ? lineScore - aggregateHeight * 0.28 - holes * 1.75 - bumpiness * 0.34 + deepestWell * 1.8 + y * 0.05
      : lineScore - aggregateHeight * 0.42 - holes * 2.4 - bumpiness * 0.55 + y * 0.08;

    if (strategy === 'max' && includeNextPiece) {
      score += this.scoreBestNextPlacement(compactedBoard) * 0.32;
    }

    return score;
  }

  private scoreBestNextPlacement(board: Array<TetrisBlockColor | undefined>): number {
    let bestScore = -2147483647;
    for (let rotation = 0; rotation < 4; rotation++) {
      for (let x = -4; x < TETRIS_BOARD_WIDTH + 4; x++) {
        const y = this.getLandingY(this.next, x, rotation, board);
        if (y === undefined) {
          continue;
        }
        bestScore = Math.max(bestScore, this.scorePlacement(this.next, board, x, y, rotation, 'max', false));
      }
    }
    return bestScore === -2147483647 ? -120 : bestScore;
  }

  private getCompactedBoard(board: Array<TetrisBlockColor | undefined>): Array<TetrisBlockColor | undefined> {
    const rows: Array<Array<TetrisBlockColor | undefined>> = [];
    for (let y = TETRIS_BOARD_HEIGHT - 1; y >= 0; y--) {
      let isFull = true;
      const row: Array<TetrisBlockColor | undefined> = [];
      for (let x = 0; x < TETRIS_BOARD_WIDTH; x++) {
        const value = board[this.index(x, y)];
        row.push(value);
        if (!value) {
          isFull = false;
        }
      }
      if (!isFull) {
        rows.unshift(row);
      }
    }
    while (rows.length < TETRIS_BOARD_HEIGHT) {
      rows.unshift(new Array<TetrisBlockColor | undefined>(TETRIS_BOARD_WIDTH).fill(undefined));
    }
    return rows.flat();
  }

  private getWellDepths(heights: number[]): number[] {
    const wells: number[] = [];
    for (let x = 0; x < TETRIS_BOARD_WIDTH; x++) {
      const left = x === 0 ? TETRIS_BOARD_HEIGHT : heights[x - 1];
      const right = x === TETRIS_BOARD_WIDTH - 1 ? TETRIS_BOARD_HEIGHT : heights[x + 1];
      wells.push(Math.max(0, Math.min(left, right) - heights[x]));
    }
    return wells;
  }

  private countFullRows(board: Array<TetrisBlockColor | undefined>): number {
    let count = 0;
    for (let y = 0; y < TETRIS_BOARD_HEIGHT; y++) {
      let full = true;
      for (let x = 0; x < TETRIS_BOARD_WIDTH; x++) {
        if (!board[this.index(x, y)]) {
          full = false;
          break;
        }
      }
      if (full) {
        count++;
      }
    }
    return count;
  }

  private getColumnHeights(board: Array<TetrisBlockColor | undefined>): number[] {
    const heights: number[] = [];
    for (let x = 0; x < TETRIS_BOARD_WIDTH; x++) {
      let height = 0;
      for (let y = 0; y < TETRIS_BOARD_HEIGHT; y++) {
        if (board[this.index(x, y)]) {
          height = TETRIS_BOARD_HEIGHT - y;
          break;
        }
      }
      heights.push(height);
    }
    return heights;
  }

  private countHoles(board: Array<TetrisBlockColor | undefined>, heights: number[]): number {
    let holes = 0;
    for (let x = 0; x < TETRIS_BOARD_WIDTH; x++) {
      const firstOccupiedY = TETRIS_BOARD_HEIGHT - heights[x];
      for (let y = firstOccupiedY + 1; y < TETRIS_BOARD_HEIGHT; y++) {
        if (!board[this.index(x, y)]) {
          holes++;
        }
      }
    }
    return holes;
  }

  private getBumpiness(heights: number[]): number {
    let bumpiness = 0;
    for (let i = 1; i < heights.length; i++) {
      bumpiness += Math.abs(heights[i] - heights[i - 1]);
    }
    return bumpiness;
  }

  private findFullRows(): number[] {
    const rows: number[] = [];
    for (let y = 0; y < TETRIS_BOARD_HEIGHT; y++) {
      let full = true;
      for (let x = 0; x < TETRIS_BOARD_WIDTH; x++) {
        if (!this.board[this.index(x, y)]) {
          full = false;
          break;
        }
      }
      if (full) {
        rows.push(y);
      }
    }
    return rows;
  }

  private isClearingRow(row: number): boolean {
    for (let i = 0; i < this.clearingRows.length; i++) {
      if (this.clearingRows[i] === row) {
        return true;
      }
    }
    return false;
  }

  private getClearDurationMs(): number {
    return CLEAR_FLASH_MS + this.clearingRows.length * CLEAR_COLLAPSE_ROW_MS;
  }

  private advanceComboText(delta: number): void {
    if (this.comboMultiplier <= 0) {
      return;
    }
    this.comboElapsed = Math.min(COMBO_TEXT_MS, this.comboElapsed + delta);
    if (this.comboElapsed >= COMBO_TEXT_MS) {
      this.comboMultiplier = 0;
      this.comboElapsed = 0;
    }
  }

  // Snapshot helpers run every frame; outside a clear collapse the values are
  // constant, so reuse cached arrays instead of allocating 200 elements each.
  private staticCellOpacities: number[] = [];
  private staticCellYOffsets: number[] = [];

  private getBoardCellOpacities(): number[] {
    const isCollapsing = this.clearingRows.length > 0 && this.clearElapsed >= CLEAR_FLASH_MS;
    if (!isCollapsing) {
      if (this.staticCellOpacities.length === 0) {
        for (let i = 0; i < TETRIS_BOARD_WIDTH * TETRIS_BOARD_HEIGHT; i++) {
          this.staticCellOpacities.push(1);
        }
      }
      return this.staticCellOpacities;
    }
    const opacities: number[] = [];
    for (let y = 0; y < TETRIS_BOARD_HEIGHT; y++) {
      for (let x = 0; x < TETRIS_BOARD_WIDTH; x++) {
        opacities.push(this.isClearingRow(y) ? 0 : 1);
      }
    }
    return opacities;
  }

  private getBoardCellYOffset(): number[] {
    if (this.staticCellYOffsets.length === 0) {
      for (let i = 0; i < TETRIS_BOARD_WIDTH * TETRIS_BOARD_HEIGHT; i++) {
        this.staticCellYOffsets.push(0);
      }
    }
    return this.staticCellYOffsets;
  }

  private getClearedRowCountBelow(row: number): number {
    let count = 0;
    for (let i = 0; i < this.clearingRows.length; i++) {
      if (this.clearingRows[i] > row) {
        count++;
      }
    }
    return count;
  }

  private canPlace(
    piece: TetrisPiece,
    x: number,
    y: number,
    rotation: number,
    sourceBoard: Array<TetrisBlockColor | undefined> = this.board
  ): boolean {
    const cells = this.cellsForPiece(piece, x, y, rotation);
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      if (cell.x < 0 || cell.x >= TETRIS_BOARD_WIDTH || cell.y >= TETRIS_BOARD_HEIGHT) {
        return false;
      }
      if (cell.y >= 0 && sourceBoard[this.index(cell.x, cell.y)]) {
        return false;
      }
    }
    return true;
  }

  private cellsForPiece(piece: TetrisPiece, x: number, y: number, rotation: number): TetrisCell[] {
    const shape = SHAPES[piece.type][rotation % 4];
    const cells: TetrisCell[] = [];
    for (let i = 0; i < shape.length; i++) {
      cells.push({
        x: x + shape[i][0],
        y: y + shape[i][1],
        color: piece.color,
      });
    }
    return cells;
  }

  /** Zero-alloc variant of cellsForPiece (HOSANTRIS-4): rewrites the four
   *  records in `target` in place. */
  private cellsForPieceInto(piece: TetrisPiece, x: number, y: number, rotation: number, target: TetrisCell[]): void {
    const shape = SHAPES[piece.type][rotation % 4];
    for (let i = 0; i < PIECE_CELL_COUNT; i++) {
      const cell = target[i];
      cell.x = x + shape[i][0];
      cell.y = y + shape[i][1];
      cell.color = piece.color;
    }
  }

  private createPiece(pieceType: TetrisPieceType): TetrisPiece {
    return {
      type: pieceType,
      color: PIECE_COLORS[pieceType],
      x: 3,
      y: -1,
      rotation: 0,
    };
  }

  private randomPieceType(): TetrisPieceType {
    return PIECE_ORDER[Math.floor(Math.random() * PIECE_ORDER.length)];
  }

  private index(x: number, y: number): number {
    return y * TETRIS_BOARD_WIDTH + x;
  }
}
