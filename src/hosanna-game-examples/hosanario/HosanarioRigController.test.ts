import { Key } from '@hs-src/hosanna-bridge-core/api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HosanarioInputEvent, HosanarioKeyState, HosanarioRigController } from './HosanarioRigController';

function keyEvent(key: Key, keyState: HosanarioKeyState, phase?: HosanarioInputEvent['phase']): HosanarioInputEvent {
  return {
    key,
    keyState,
    phase,
    isKeyPress: keyState === HosanarioKeyState.Press || keyState === HosanarioKeyState.LongPress,
    isKeyRelease: keyState === HosanarioKeyState.Release || keyState === HosanarioKeyState.LongPressEnd,
    preventDefault: false,
  };
}

describe('HosanarioRigController', () => {
  beforeEach(() => {
    vi.stubGlobal('CreateObject', () => ({ uri: '', volume: 0, control: '' }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('turns a short directional key sequence into movement across frames', () => {
    const controller = new HosanarioRigController();
    const press = keyEvent(Key.Right, HosanarioKeyState.None, 'start');
    const release = keyEvent(Key.Right, HosanarioKeyState.None, 'finish');

    expect(controller.handleInputEvent(press)).toBe(true);
    expect(controller.handleInputEvent(release)).toBe(true);
    expect(press.preventDefault).toBe(true);
    expect(release.preventDefault).toBe(true);

    const first = controller.tick(16, 640, 360).player.vx;
    const second = controller.tick(16, 640, 360).player.vx;

    expect(first).toBeGreaterThan(0);
    expect(second).toBeGreaterThan(first);
  });

  it('does not recall a recent horizontal direction when the player jumps', () => {
    const controller = new HosanarioRigController();

    for (let i = 0; i < 40; i++) {
      controller.tick(16, 640, 360);
    }

    controller.handleInputEvent(keyEvent(Key.Right, HosanarioKeyState.Press));
    for (let i = 0; i < 10; i++) {
      controller.tick(16, 640, 360);
    }

    const beforeJump = controller.game.snapshot.player;
    expect(beforeJump.isGrounded).toBe(true);
    expect(beforeJump.vx).toBeGreaterThan(0);

    controller.handleInputEvent(keyEvent(Key.Right, HosanarioKeyState.LongPressEnd));
    controller.handleInputEvent(keyEvent(Key.Up, HosanarioKeyState.Press));
    const afterJump = controller.tick(16, 640, 360).player;

    expect(afterJump.isGrounded).toBe(false);
    expect(afterJump.vy).toBeLessThan(0);
    expect(afterJump.vx).toBeLessThanOrEqual(beforeJump.vx);
  });

  it('does not use stale sideways input for jump direction after the horizontal key is replaced', () => {
    const controller = new HosanarioRigController();

    for (let i = 0; i < 40; i++) {
      controller.tick(16, 640, 360);
    }

    controller.handleInputEvent(keyEvent(Key.Right, HosanarioKeyState.Press));
    for (let i = 0; i < 4; i++) {
      controller.tick(16, 640, 360);
    }

    controller.handleInputEvent(keyEvent(Key.Right, HosanarioKeyState.LongPressEnd));
    for (let i = 0; i < 10; i++) {
      controller.tick(16, 640, 360);
    }

    const beforeJump = controller.game.snapshot.player;
    controller.handleInputEvent(keyEvent(Key.Up, HosanarioKeyState.Press));
    const afterJump = controller.tick(16, 640, 360).player;

    expect(afterJump.isGrounded).toBe(false);
    expect(afterJump.vx).toBeLessThanOrEqual(beforeJump.vx);
  });

  it('keeps a long-press notification as hold input without retriggering jump', () => {
    const controller = new HosanarioRigController();
    for (let i = 0; i < 40; i++) {
      controller.tick(16, 640, 360);
    }

    controller.handleInputEvent(keyEvent(Key.Up, HosanarioKeyState.Press));
    controller.tick(16, 640, 360);
    while (controller.game.snapshot.player.vy < -150) {
      controller.tick(16, 640, 360);
    }
    const apexVelocity = controller.game.snapshot.player.vy;

    controller.handleInputEvent(keyEvent(Key.Up, HosanarioKeyState.LongPress));
    const afterLongPress = controller.tick(16, 640, 360);

    expect(afterLongPress.soundEvents.slice(0, afterLongPress.soundEventCount)).not.toContain('jump');
    expect(afterLongPress.player.vy).toBeGreaterThan(apexVelocity);
  });
});
