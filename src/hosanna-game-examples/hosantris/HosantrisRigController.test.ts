import { afterEach, describe, expect, it, vi } from 'vitest';
import { HosantrisInputEvent, HosantrisRigController, KeyState } from './HosantrisRigController';

afterEach(() => {
  vi.unstubAllGlobals();
});

const keyEvent = (keyState: KeyState): HosantrisInputEvent => ({ keyState });

describe('HosantrisRigController', () => {
  it('advances rotation animation progress from tick deltas', () => {
    vi.stubGlobal('CreateObject', () => ({ uri: '', volume: 0, control: '' }));
    const controller = new HosantrisRigController();

    controller.rotateActivePiece();
    expect(controller.getRotateBlockAnimationProgress()).toBe(0);

    controller.tick(16);
    expect(controller.getRotateBlockAnimationProgress()).toBeGreaterThan(0);
    expect(controller.getRotateBlockAnimationProgress()).toBeLessThan(0.2);

    controller.tick(124);
    expect(controller.getRotateBlockAnimationProgress()).toBe(1);
  });

  it('interpolates active block cells during rotation animation', () => {
    vi.stubGlobal('CreateObject', () => ({ uri: '', volume: 0, control: '' }));
    const controller = new HosantrisRigController();
    (controller.game as unknown as { active: { type: 'T'; color: 'purple'; x: number; y: number; rotation: number } }).active = {
      type: 'T',
      color: 'purple',
      x: 3,
      y: 1,
      rotation: 0,
    };
    const beforeCells = controller.game.getSnapshot().activeCells;

    expect(controller.rotateActivePiece()).toBe(true);
    const afterSnapshot = controller.game.getSnapshot();
    const afterPiece = afterSnapshot.activePiece;
    const afterCells = afterSnapshot.activeCells;

    expect(controller.getRotationAnimationCells(afterPiece, 0)).toEqual(beforeCells);

    controller.tickFrame(70);
    const midwayCells = controller.getRotationAnimationCells(afterPiece, controller.getRotateBlockAnimationProgress());

    expect(midwayCells).toEqual(afterCells);
    expect(controller.getRotationAnimationCells(afterPiece, 1)).toEqual(afterCells);
  });

  it('does not request a render for a quiet tick before the piece moves', () => {
    const controller = new HosantrisRigController();

    const frame = controller.tickFrame(16);

    expect(frame.needsRender).toBe(false);
    expect(frame.snapshot).toBeUndefined();
  });

  it('requests only active piece updates when gravity moves the piece without changing the ghost', () => {
    const controller = new HosantrisRigController();

    let frame = controller.tickFrame(80);
    for (let i = 0; i < 8 && !frame.needsRender; i++) {
      frame = controller.tickFrame(80);
    }

    expect(frame.needsRender).toBe(true);
    expect(frame.snapshot).toBeDefined();
    expect(frame.dirty.activePiece).toBe(true);
    expect(frame.dirty.ghostPiece).toBe(false);
    expect(frame.dirty.board).toBe(false);
  });

  it('captures manual movement as an active and ghost update', () => {
    vi.stubGlobal('CreateObject', () => ({ uri: '', volume: 0, control: '' }));
    const controller = new HosantrisRigController();

    controller.executeAutoCommand('left');
    const frame = controller.captureFrame();

    expect(frame.needsRender).toBe(true);
    expect(frame.snapshot).toBeDefined();
    expect(frame.dirty.activePiece).toBe(true);
    expect(frame.dirty.ghostPiece).toBe(true);
  });

  it('captures autoplay toggles as UI updates', () => {
    vi.stubGlobal('CreateObject', () => ({ uri: '', volume: 0, control: '' }));
    const controller = new HosantrisRigController();

    controller.toggleAutoPlayer();
    const frame = controller.captureFrame();

    expect(frame.needsRender).toBe(true);
    expect(frame.dirty.ui).toBe(true);
    expect(frame.dirty.activePiece).toBe(false);
    expect(frame.dirty.board).toBe(false);
  });

  it('starts fast drop on down long press without immediately moving rows', () => {
    const controller = new HosantrisRigController();
    const startY = controller.game.getActivePiece().y;

    const didLock = controller.handleDownKeyState(KeyState.LongPress);

    expect(didLock).toBe(false);
    expect(controller.game.getActivePiece().y).toBe(startY);
  });

  it('starts fast visual fall on down press without snapping rows', () => {
    const controller = new HosantrisRigController();
    const startY = controller.game.getActivePiece().y;

    const didLock = controller.handleDownKeyState(KeyState.Press);
    controller.tickFrame(7);

    expect(didLock).toBe(false);
    expect(controller.game.getActivePiece().y).toBe(startY);
    expect(controller.getActiveFallOffsetRows()).toBeGreaterThan(0.4);
    expect(controller.getActiveFallOffsetRows()).toBeLessThan(0.5);
  });

  it('moves at fast cadence before down long press is detected', () => {
    const controller = new HosantrisRigController();
    const startY = controller.game.getActivePiece().y;

    controller.handleDownKeyState(KeyState.Press);
    controller.tickFrame(15);

    expect(controller.game.getActivePiece().y).toBe(startY + 1);
  });

  it('finishes only one short fast interval after a down tap release', () => {
    const controller = new HosantrisRigController();
    const startY = controller.game.getActivePiece().y;

    controller.handleDownKeyState(KeyState.Press);
    controller.tickFrame(7);
    controller.handleDownKeyState(KeyState.Release);
    controller.tickFrame(8);

    expect(controller.game.getActivePiece().y).toBe(startY + 1);
    const boostedY = controller.game.getActivePiece().y;

    controller.tickFrame(18);

    expect(controller.game.getActivePiece().y).toBe(boostedY);
  });

  it('uses normal timing after a down tap boost is interrupted by another command', () => {
    vi.stubGlobal('CreateObject', () => ({ uri: '', volume: 0, control: '' }));
    const controller = new HosantrisRigController();
    const startY = controller.game.getActivePiece().y;

    controller.handleDownKeyState(KeyState.Press);
    controller.handleDownKeyState(KeyState.Release);
    controller.executeAutoCommand('left');
    controller.tickFrame(100);

    expect(controller.game.getActivePiece().y).toBe(startY);
  });

  it('does not snap multiple rows during a large down tap boost tick', () => {
    const controller = new HosantrisRigController();
    const startY = controller.game.getActivePiece().y;

    controller.handleDownKeyState(KeyState.Press);
    controller.handleDownKeyState(KeyState.Release);
    controller.tickFrame(500);

    expect(controller.game.getActivePiece().y).toBe(startY + 1);
  });

  it('does not move immediately when down long press starts', () => {
    const controller = new HosantrisRigController();
    const startY = controller.game.getActivePiece().y;

    controller.handleDownKeyState(KeyState.LongPress);
    controller.tickFrame(7);

    expect(controller.game.getActivePiece().y).toBe(startY);
  });

  it('uses predictable soft drop timing while down long press is active', () => {
    const controller = new HosantrisRigController();
    const startY = controller.game.getActivePiece().y;

    controller.handleDownKeyState(KeyState.LongPress);
    controller.tickFrame(15);

    expect(controller.game.getActivePiece().y).toBe(startY + 1);
  });

  it('does not snap multiple rows during a large down long press tick', () => {
    const controller = new HosantrisRigController();
    const startY = controller.game.getActivePiece().y;

    controller.handleDownKeyState(KeyState.LongPress);
    controller.tickFrame(500);

    expect(controller.game.getActivePiece().y).toBe(startY + 1);
  });

  it('uses the same long press drop timing across split frame deltas', () => {
    const controller = new HosantrisRigController();
    const startY = controller.game.getActivePiece().y;

    controller.handleDownKeyState(KeyState.LongPress);
    controller.tickFrame(7);
    expect(controller.game.getActivePiece().y).toBe(startY);

    controller.tickFrame(8);
    expect(controller.game.getActivePiece().y).toBe(startY + 1);
  });

  it('reports fast visual fall offset while down long press is active', () => {
    const controller = new HosantrisRigController();

    controller.handleDownKeyState(KeyState.LongPress);
    controller.tickFrame(7.5);

    expect(controller.getActiveFallOffsetRows()).toBeCloseTo(0.5);
  });

  it('stops soft drop timing when down long press ends', () => {
    const controller = new HosantrisRigController();
    const startY = controller.game.getActivePiece().y;

    controller.handleDownKeyState(KeyState.LongPress);
    controller.handleDownKeyState(KeyState.LongPressEnd);
    controller.tickFrame(80);

    expect(controller.game.getActivePiece().y).toBe(startY);
  });

  it('cancels down long press when fast drop locks the current piece', () => {
    vi.stubGlobal('CreateObject', () => ({ uri: '', volume: 0, control: '' }));
    const controller = new HosantrisRigController();
    const startGeneration = controller.game.getLockGeneration();

    controller.handleDownKeyState(KeyState.LongPress);
    for (let i = 0; i < 160 && controller.game.getLockGeneration() === startGeneration; i++) {
      controller.tickFrame(18);
    }

    expect(controller.game.getLockGeneration()).toBeGreaterThan(startGeneration);
    expect(controller.getActiveFallOffsetRows()).toBe(0);

    const didLock = controller.handleDownKeyState(KeyState.LongPressUpdate);
    expect(controller.shouldCancelDownLongPress(keyEvent(KeyState.LongPressUpdate), didLock)).toBe(true);
    expect(controller.shouldCancelDownLongPress(keyEvent(KeyState.LongPressUpdate), false)).toBe(false);
  });

  it('does not keep fast-dropping the next piece after lock-driven long press cancellation', () => {
    vi.stubGlobal('CreateObject', () => ({ uri: '', volume: 0, control: '' }));
    const controller = new HosantrisRigController();
    const startGeneration = controller.game.getLockGeneration();

    controller.handleDownKeyState(KeyState.LongPress);
    for (let i = 0; i < 160 && controller.game.getLockGeneration() === startGeneration; i++) {
      controller.tickFrame(18);
    }
    controller.handleDownKeyState(KeyState.LongPressUpdate);
    controller.shouldCancelDownLongPress(keyEvent(KeyState.LongPressUpdate), false);
    const nextPieceY = controller.game.getActivePiece().y;

    controller.tickFrame(18);

    expect(controller.game.getActivePiece().y).toBe(nextPieceY);
  });

  it('allows a new down long press after releasing a lock-cancelled hold', () => {
    vi.stubGlobal('CreateObject', () => ({ uri: '', volume: 0, control: '' }));
    const controller = new HosantrisRigController();
    const startGeneration = controller.game.getLockGeneration();

    controller.handleDownKeyState(KeyState.LongPress);
    for (let i = 0; i < 160 && controller.game.getLockGeneration() === startGeneration; i++) {
      controller.tickFrame(18);
    }
    controller.handleDownKeyState(KeyState.LongPressEnd);
    const nextPieceY = controller.game.getActivePiece().y;

    const didLock = controller.handleDownKeyState(KeyState.LongPress);

    expect(controller.shouldCancelDownLongPress(keyEvent(KeyState.LongPress), didLock)).toBe(false);
    controller.tickFrame(15);
    expect(controller.game.getActivePiece().y).toBe(nextPieceY + 1);
  });
});
