import { HosantrisAutoPlayer, HosantrisAutoPlayerCommand } from './HosantrisAutoPlayer';
import { HosantrisSounds } from './HosantrisSounds';
import { copyTetrisRenderState, createTetrisRenderState, TetrisCell, TetrisGame, TetrisPiece, TetrisRenderState, TetrisSnapshot } from './TetrisGame';

export enum KeyState {
  Release = 'release',
  Press = 'press',
  LongPressRequest = 'longPressRequest',
  LongPress = 'longPress',
  LongPressUpdate = 'longPressUpdate',
  LongPressEnd = 'longPressEnd',
  None = 'None',
}

export interface HosantrisInputEvent {
  key?: unknown;
  keyState: KeyState;
  isKeyPress?: boolean;
  phase?: 'start' | 'repeat' | 'finish' | 'cancel';
}

const ROTATE_BLOCK_ANIMATION_MS = 140;
const USER_FAST_DROP_INTERVAL_MS = 15;
const DOWN_TAP_FAST_DROP_MS = USER_FAST_DROP_INTERVAL_MS;
const DISCRETE_INPUT_DEDUP_MS = 90;

export interface HosantrisDirtyFlags {
  board: boolean;
  activePiece: boolean;
  ghostPiece: boolean;
  nextPiece: boolean;
  ui: boolean;
  lineClear: boolean;
  comboText: boolean;
  bucket: boolean;
  gameOver: boolean;
  rotation: boolean;
}

export interface HosantrisFrameUpdate {
  dirty: HosantrisDirtyFlags;
  needsRender: boolean;
  snapshot?: TetrisSnapshot;
}

export type HosantrisSoundName = 'move' | 'rotate' | 'lock' | 'clear' | 'down' | 'gameOver';

export class HosantrisRigController {
  readonly game = new TetrisGame();
  readonly autoPlayer = new HosantrisAutoPlayer();

  private sounds = new HosantrisSounds();
  private previousLockGeneration = 0;
  private wasClearingRows = false;
  private wasGameOver = false;
  private rotateBlockAnimationElapsed = ROTATE_BLOCK_ANIMATION_MS;
  private rotationAnimationPiece: TetrisPiece | undefined;
  private didRotateActivePiece = false;
  private previousRenderState: TetrisRenderState = createTetrisRenderState();
  private previousAutoPlayerLabel = this.autoPlayer.label;
  private isDownFastDropActive = false;
  private isDownTapBoostPending = false;
  private downTapFastDropRemainingMs = 0;
  private userFastDropElapsedMs = 0;
  private shouldCancelDownLongPressOnNextEvent = false;
  private hasLifecycleInput = false;
  // Stringified so the dedup compare is primitive-vs-primitive (HS-1118): the
  // engine's event.key is typed `unknown`, and === on unknown falls back to the
  // slow hs_equal path on Roku.
  private lastDiscreteInputKey = '';
  private lastDiscreteInputMs = 0;

  constructor(private readonly playSound?: (name: HosantrisSoundName, volume: number) => void) {
    // Start from the game's current fingerprint so a quiet first tick isn't
    // reported dirty (the initial paint is driven by the renderer, not us).
    copyTetrisRenderState(this.game.getRenderState(), this.previousRenderState);
  }

  tick(delta: number): TetrisSnapshot {
    this.advanceRotateBlockAnimation(delta);
    if (this.autoPlayer.enabled) {
      this.game.skipClearAnimation();
    }
    const lockGeneration = this.game.getLockGeneration();
    this.tickGame(delta, lockGeneration);
    this.runAutoPlayer(delta);
    this.cancelDownFastDropIfLocked(lockGeneration);
    const snapshot = this.game.getSnapshot();
    this.playSnapshotSounds(snapshot);
    return snapshot;
  }

  tickFrame(delta: number): HosantrisFrameUpdate {
    const rotationWasAnimating = this.isRotateBlockAnimationRunning();
    this.advanceRotateBlockAnimation(delta);
    if (this.autoPlayer.enabled) {
      this.game.skipClearAnimation();
    }
    const lockGeneration = this.game.getLockGeneration();
    this.tickGame(delta, lockGeneration);
    this.runAutoPlayer(delta);
    this.cancelDownFastDropIfLocked(lockGeneration);
    const frame = this.captureFrame(rotationWasAnimating || this.isRotateBlockAnimationRunning());
    if (frame.snapshot) {
      this.playSnapshotSounds(frame.snapshot);
    } else if (this.game.getLockGeneration() !== this.previousLockGeneration) {
      this.previousLockGeneration = this.game.getLockGeneration();
    }
    return frame;
  }

  captureFrame(rotationDirty = false): HosantrisFrameUpdate {
    const nextState = this.game.getRenderState();
    const previous = this.previousRenderState;
    const autoPlayerLabel = this.autoPlayer.label;
    const isAutoPlayerLabelDirty = autoPlayerLabel !== this.previousAutoPlayerLabel;
    const isActivePieceDirty =
      nextState.activeType !== previous.activeType ||
      nextState.activeX !== previous.activeX ||
      nextState.activeY !== previous.activeY ||
      nextState.activeRotation !== previous.activeRotation;
    const isLineClearDirty =
      nextState.clearingRowsSignature !== previous.clearingRowsSignature ||
      nextState.clearFrame !== previous.clearFrame;
    const dirty: HosantrisDirtyFlags = {
      board: nextState.boardGeneration !== previous.boardGeneration,
      activePiece: isActivePieceDirty,
      ghostPiece:
        nextState.activeType !== previous.activeType ||
        nextState.ghostX !== previous.ghostX ||
        nextState.ghostY !== previous.ghostY ||
        nextState.ghostRotation !== previous.ghostRotation,
      nextPiece: nextState.nextType !== previous.nextType || nextState.nextRotation !== previous.nextRotation,
      ui:
        nextState.score !== previous.score ||
        nextState.level !== previous.level ||
        nextState.lines !== previous.lines ||
        nextState.topScore !== previous.topScore ||
        isAutoPlayerLabelDirty,
      lineClear: isLineClearDirty,
      comboText:
        nextState.comboMultiplier !== previous.comboMultiplier ||
        nextState.comboFrame !== previous.comboFrame,
      bucket: isLineClearDirty,
      gameOver: nextState.isGameOver !== previous.isGameOver,
      rotation: rotationDirty || this.consumeActivePieceRotationStarted(),
    };
    const needsRender = this.hasDirtyRenderFields(dirty);
    copyTetrisRenderState(nextState, this.previousRenderState);
    this.previousAutoPlayerLabel = autoPlayerLabel;
    return {
      dirty,
      needsRender,
      snapshot: needsRender ? this.game.getSnapshot() : undefined,
    };
  }

  handleDownInputEvent(event: HosantrisInputEvent): boolean {
    if (event.phase !== undefined) {
      this.hasLifecycleInput = true;
      return this.handleDownPhase(event.phase);
    }
    if (this.hasLifecycleInput) {
      return false;
    }
    return this.handleDownKeyState(event.keyState);
  }

  shouldHandleDiscreteInput(event: HosantrisInputEvent): boolean {
    if (event.phase !== undefined) {
      this.hasLifecycleInput = true;
      if (event.phase !== 'start') {
        return false;
      }
      const now = Date.now();
      const eventKey = String(event.key);
      if (this.lastDiscreteInputKey === eventKey && now - this.lastDiscreteInputMs < DISCRETE_INPUT_DEDUP_MS) {
        return false;
      }
      this.lastDiscreteInputKey = eventKey;
      this.lastDiscreteInputMs = now;
      return true;
    }
    if (this.hasLifecycleInput) {
      return false;
    }
    return event.isKeyPress === true || event.keyState === KeyState.Press;
  }

  handleDownKeyState(keyState: KeyState): boolean {
    return this.handleDownLegacyKeyState(keyState);
  }

  private handleDownPhase(phase: NonNullable<HosantrisInputEvent['phase']>): boolean {
    if (phase === 'start') {
      this.isDownTapBoostPending = true;
      this.downTapFastDropRemainingMs = DOWN_TAP_FAST_DROP_MS;
      this.userFastDropElapsedMs = 0;
      this.isDownFastDropActive = true;
      return false;
    }
    if (phase === 'repeat') {
      return this.activateDownFastDropRepeat();
    }
    if (phase === 'finish') {
      this.finishDownFastDrop();
      return false;
    }
    this.cancelDownFastDrop();
    return false;
  }

  private handleDownLegacyKeyState(keyState: KeyState): boolean {
    if (keyState === KeyState.LongPress || keyState === KeyState.LongPressUpdate) {
      return this.activateDownFastDropRepeat();
    }
    if (keyState === KeyState.Release) {
      this.finishDownFastDrop();
      return false;
    }
    if (keyState === KeyState.LongPressEnd) {
      this.cancelDownFastDrop();
      return false;
    }
    if (keyState === KeyState.Press) {
      this.isDownTapBoostPending = true;
      this.downTapFastDropRemainingMs = DOWN_TAP_FAST_DROP_MS;
      this.userFastDropElapsedMs = 0;
      this.isDownFastDropActive = true;
      return false;
    }
    return false;
  }

  private activateDownFastDropRepeat(): boolean {
    if (this.shouldCancelDownLongPressOnNextEvent) {
      return false;
    }
    this.isDownTapBoostPending = false;
    this.downTapFastDropRemainingMs = 0;
    if (!this.isDownFastDropActive) {
      this.userFastDropElapsedMs = 0;
    }
    this.isDownFastDropActive = true;
    return false;
  }

  private finishDownFastDrop(): void {
    this.isDownFastDropActive = false;
    this.shouldCancelDownLongPressOnNextEvent = false;
    if (this.isDownTapBoostPending) {
      this.downTapFastDropRemainingMs = DOWN_TAP_FAST_DROP_MS;
    } else {
      this.userFastDropElapsedMs = 0;
    }
    this.isDownTapBoostPending = false;
  }

  private cancelDownFastDrop(): void {
    this.isDownFastDropActive = false;
    this.isDownTapBoostPending = false;
    this.userFastDropElapsedMs = 0;
    this.shouldCancelDownLongPressOnNextEvent = false;
  }

  getActiveFallOffsetRows(): number {
    if (this.isDownFastDropEnabled()) {
      return Math.min(1, Math.max(0, this.userFastDropElapsedMs / USER_FAST_DROP_INTERVAL_MS));
    }
    return this.game.getActiveFallOffsetRows(this.isDownFastDropEnabled());
  }

  shouldCancelDownLongPress(keyEvent: HosantrisInputEvent, didLock: boolean): boolean {
    if (keyEvent.phase !== undefined && keyEvent.phase !== 'repeat') {
      return false;
    }
    if (keyEvent.phase === undefined && keyEvent.keyState !== KeyState.LongPress && keyEvent.keyState !== KeyState.LongPressUpdate) {
      return false;
    }
    if (!didLock && !this.shouldCancelDownLongPressOnNextEvent) {
      return false;
    }
    this.shouldCancelDownLongPressOnNextEvent = false;
    this.isDownFastDropActive = false;
    return true;
  }

  getRotateBlockAnimationProgress(): number {
    if (this.rotateBlockAnimationElapsed >= ROTATE_BLOCK_ANIMATION_MS) {
      this.rotationAnimationPiece = undefined;
      return 1;
    }
    return Math.max(0, this.rotateBlockAnimationElapsed / ROTATE_BLOCK_ANIMATION_MS);
  }

  getRotationAnimationCells(currentPiece: TetrisPiece, rotateProgress: number): TetrisCell[] {
    if (rotateProgress < 1 && this.rotationAnimationPiece) {
      const easedProgress = rotateProgress * rotateProgress * (3 - 2 * rotateProgress);
      const framePiece = rotateProgress < 0.5 ? this.rotationAnimationPiece : currentPiece;
      return this.game.getPieceCells({
        ...framePiece,
        x: this.rotationAnimationPiece.x + (currentPiece.x - this.rotationAnimationPiece.x) * easedProgress,
        y: this.rotationAnimationPiece.y + (currentPiece.y - this.rotationAnimationPiece.y) * easedProgress,
      });
    }
    return this.game.getPieceCells(currentPiece);
  }

  getRotationAnimationPiece(currentPiece: TetrisPiece, rotateProgress: number): TetrisPiece {
    if (rotateProgress < 1 && this.rotationAnimationPiece) {
      return {
        ...this.rotationAnimationPiece,
        x: this.rotationAnimationPiece.x + (currentPiece.x - this.rotationAnimationPiece.x) * rotateProgress,
        y: this.rotationAnimationPiece.y + (currentPiece.y - this.rotationAnimationPiece.y) * rotateProgress,
      };
    }
    return currentPiece;
  }

  getGhostOpacity(): number {
    return 0.34;
  }

  consumeActivePieceRotationStarted(): boolean {
    const didRotate = this.didRotateActivePiece;
    this.didRotateActivePiece = false;
    return didRotate;
  }

  toggleAutoPlayer(): void {
    this.autoPlayer.toggle();
    this.playSfx('rotate', 36);
  }

  executeAutoCommand(command: HosantrisAutoPlayerCommand): void {
    if (command === 'left') {
      this.interruptDownTapFastDrop();
      this.playMoveResult(this.game.move(-1));
      return;
    }
    if (command === 'right') {
      this.interruptDownTapFastDrop();
      this.playMoveResult(this.game.move(1));
      return;
    }
    if (command === 'rotate') {
      this.interruptDownTapFastDrop();
      // Skip the rotation animation for autoplay: it costs a full snapshot per
      // rotate and keeps the dynamic layer invalidating for 140ms per command.
      if (this.game.rotateClockwise()) {
        this.playSfx('rotate', 42);
      }
      return;
    }
    this.interruptDownTapFastDrop();
    this.dropRows(8);
  }

  rotateActivePiece(): boolean {
    const snapshotBeforeRotation = this.game.getSnapshot();
    if (!this.game.rotateClockwise()) {
      return false;
    }
    this.rotateBlockAnimationElapsed = 0;
    this.rotationAnimationPiece = snapshotBeforeRotation.activePiece;
    this.didRotateActivePiece = true;
    this.playSfx('rotate', 42);
    return true;
  }

  dropRows(rowCount: number): boolean {
    const lockGeneration = this.game.getLockGeneration();
    const didMove = this.game.softDropRows(rowCount);
    this.playDropSounds(lockGeneration);
    const didLock = this.game.getLockGeneration() !== lockGeneration;
    if (didMove && !didLock) {
      this.playSfx('down', 26);
    }
    return didLock;
  }

  private runAutoPlayer(delta: number): void {
    const command = this.autoPlayer.tick(this.game, delta);
    if (command) {
      this.executeAutoCommand(command);
    }
  }

  private advanceRotateBlockAnimation(delta: number): void {
    if (this.rotateBlockAnimationElapsed >= ROTATE_BLOCK_ANIMATION_MS) {
      return;
    }
    this.rotateBlockAnimationElapsed = Math.min(
      ROTATE_BLOCK_ANIMATION_MS,
      this.rotateBlockAnimationElapsed + Math.min(Math.max(delta, 0), ROTATE_BLOCK_ANIMATION_MS)
    );
  }

  private isRotateBlockAnimationRunning(): boolean {
    return this.rotateBlockAnimationElapsed < ROTATE_BLOCK_ANIMATION_MS;
  }

  private hasDirtyRenderFields(dirty: HosantrisDirtyFlags): boolean {
    return dirty.board ||
      dirty.activePiece ||
      dirty.ghostPiece ||
      dirty.nextPiece ||
      dirty.ui ||
      dirty.lineClear ||
      dirty.comboText ||
      dirty.bucket ||
      dirty.gameOver ||
      dirty.rotation;
  }

  private playDropSounds(previousLockGeneration: number): void {
    if (this.game.getLockGeneration() !== previousLockGeneration) {
      this.playSfx('lock', 45);
      this.previousLockGeneration = this.game.getLockGeneration();
    }
  }

  private playSnapshotSounds(snapshot: TetrisSnapshot): void {
    const isClearingRows = snapshot.clearingRows.length > 0;
    if (isClearingRows && !this.wasClearingRows) {
      this.playSfx('clear', 76);
    }
    if (this.game.getLockGeneration() !== this.previousLockGeneration && !isClearingRows) {
      this.playSfx('lock', 45);
    }
    if (snapshot.isGameOver && !this.wasGameOver) {
      this.playSfx('gameOver', 60);
    }
    this.wasClearingRows = isClearingRows;
    this.wasGameOver = snapshot.isGameOver;
    this.previousLockGeneration = this.game.getLockGeneration();
  }

  private playMoveResult(didMove: boolean): void {
    this.playSfx(didMove ? 'move' : 'lock', didMove ? 32 : 28);
  }

  private playSfx(name: HosantrisSoundName, volume: number): void {
    if (this.playSound) {
      this.playSound(name, volume);
      return;
    }
    this.sounds.play(name, volume);
  }

  private cancelDownFastDropIfLocked(previousLockGeneration: number): void {
    if (!this.isDownFastDropEnabled() || this.game.getLockGeneration() === previousLockGeneration) {
      return;
    }
    const wasLongPressFastDrop = this.isDownFastDropActive;
    this.isDownFastDropActive = false;
    this.downTapFastDropRemainingMs = 0;
    this.userFastDropElapsedMs = 0;
    this.shouldCancelDownLongPressOnNextEvent = wasLongPressFastDrop;
  }

  private interruptDownTapFastDrop(): void {
    this.downTapFastDropRemainingMs = 0;
    this.userFastDropElapsedMs = 0;
  }

  private isDownFastDropEnabled(): boolean {
    return this.isDownFastDropActive || this.downTapFastDropRemainingMs > 0;
  }

  private tickGame(delta: number, lockGeneration: number): void {
    if (this.isDownFastDropActive) {
      this.tickUserFastDrop(delta, lockGeneration);
      this.cancelDownFastDropIfLocked(lockGeneration);
      return;
    }

    if (this.downTapFastDropRemainingMs <= 0) {
      this.game.tick(delta, false);
      return;
    }

    const fastDropDelta = Math.min(delta, this.downTapFastDropRemainingMs);
    this.tickUserFastDrop(fastDropDelta, lockGeneration);
    this.downTapFastDropRemainingMs = Math.max(0, this.downTapFastDropRemainingMs - delta);
    this.cancelDownFastDropIfLocked(lockGeneration);

    const remainingDelta = delta - fastDropDelta;
    if (remainingDelta > 0 && this.game.getLockGeneration() === lockGeneration && this.downTapFastDropRemainingMs <= 0) {
      this.game.tick(remainingDelta, false);
    }
  }

  private tickUserFastDrop(delta: number, lockGeneration: number): void {
    this.userFastDropElapsedMs += Math.max(0, delta);
    if (this.userFastDropElapsedMs < USER_FAST_DROP_INTERVAL_MS) {
      return;
    }
    this.game.softDropStep();
    this.userFastDropElapsedMs = 0;
    this.cancelDownFastDropIfLocked(lockGeneration);
  }
}
