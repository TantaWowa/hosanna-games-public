import { Key } from '@hs-src/hosanna-bridge-core/api';
import { HosanarioGame, HosanarioInputState, HosanarioSnapshot } from './HosanarioGame';
import { HosanarioSounds } from './HosanarioSounds';

const DIRECTION_PULSE_MS = 180;

export enum HosanarioKeyState {
  Release = 'release',
  Press = 'press',
  LongPressRequest = 'longPressRequest',
  LongPress = 'longPress',
  LongPressUpdate = 'longPressUpdate',
  LongPressEnd = 'longPressEnd',
  None = 'None',
}

export interface HosanarioInputEvent {
  key: Key;
  keyState: HosanarioKeyState;
  phase?: 'start' | 'repeat' | 'finish' | 'cancel';
  isKeyPress?: boolean;
  isKeyRelease?: boolean;
  preventDefault?: boolean;
}

export class HosanarioRigController {
  readonly game = new HosanarioGame();
  private sounds = new HosanarioSounds();
  private input: HosanarioInputState = {
    left: false,
    right: false,
    jumpHeld: false,
    jumpPressed: false,
  };
  private pulseInput: HosanarioInputState = {
    left: false,
    right: false,
    jumpHeld: false,
    jumpPressed: false,
  };
  private readonly frameInput: HosanarioInputState = {
    left: false,
    right: false,
    jumpHeld: false,
    jumpPressed: false,
  };
  private directionPulseRemainingMs = 0;
  private hasLifecycleInput = false;

  tick(delta: number, _viewportWidth?: number, _viewportHeight?: number): HosanarioSnapshot {
    const frameInput = this.getFrameInput();
    this.game.tick(delta, frameInput);
    const snapshot = this.game.snapshot;
    this.sounds.playAll(snapshot.soundEvents, snapshot.soundEventCount);
    this.input.jumpPressed = false;
    this.advancePulseInput(delta);
    return snapshot;
  }

  handleInputEvent(event: HosanarioInputEvent): boolean {
    if (event.key === Key.Left || event.key === Key.Right || event.key === Key.Up || event.key === Key.Down) {
      const isPressed = this.isHeldEvent(event);
      const isReleased = this.isReleaseEvent(event);
      if (event.key === Key.Left) {
        this.input.left = isPressed && !isReleased;
        if (this.input.left) {
          this.input.right = false;
          this.pulseHorizontalInput(-1);
        }
      } else if (event.key === Key.Right) {
        this.input.right = isPressed && !isReleased;
        if (this.input.right) {
          this.input.left = false;
          this.pulseHorizontalInput(1);
        }
      } else if (event.key === Key.Up) {
        if (this.isStartEvent(event)) {
          this.input.jumpPressed = true;
          this.pulseInput.jumpPressed = true;
        }
        this.input.jumpHeld = isPressed && !isReleased;
        if (this.input.jumpHeld) {
          this.pulseInput.jumpHeld = true;
        }
      }
      event.preventDefault = true;
      return true;
    }

    if (event.key === Key.Ok && this.isStartEvent(event)) {
      const status = this.game.snapshot.status;
      if (status === 'gameOver' || status === 'won') {
        this.game.reset();
      } else {
        this.game.togglePaused();
      }
      event.preventDefault = true;
      return true;
    }

    return false;
  }

  clearDirectionalInput(): void {
    this.input.left = false;
    this.input.right = false;
    this.input.jumpHeld = false;
    this.input.jumpPressed = false;
    this.clearPulseInput();
    this.directionPulseRemainingMs = 0;
    this.hasLifecycleInput = false;
  }

  private getFrameInput(): HosanarioInputState {
    const hasDirectionPulse = this.pulseInput.left !== this.pulseInput.right;
    const jumpPressed = this.input.jumpPressed || this.pulseInput.jumpPressed;
    const canUseDirectionPulse = hasDirectionPulse && !jumpPressed;
    const frameInput = this.frameInput;
    frameInput.left = canUseDirectionPulse ? this.pulseInput.left : this.input.left;
    frameInput.right = canUseDirectionPulse ? this.pulseInput.right : this.input.right;
    frameInput.jumpHeld = this.input.jumpHeld || this.pulseInput.jumpHeld;
    frameInput.jumpPressed = jumpPressed;
    return frameInput;
  }

  private clearPulseInput(): void {
    this.pulseInput.left = false;
    this.pulseInput.right = false;
    this.pulseInput.jumpHeld = false;
    this.pulseInput.jumpPressed = false;
  }

  private pulseHorizontalInput(direction: 1 | -1): void {
    this.pulseInput.left = direction === -1;
    this.pulseInput.right = direction === 1;
    this.directionPulseRemainingMs = DIRECTION_PULSE_MS;
  }

  private advancePulseInput(delta: number): void {
    this.pulseInput.jumpHeld = false;
    this.pulseInput.jumpPressed = false;
    const elapsed = Math.max(delta, 0);
    this.directionPulseRemainingMs = Math.max(0, this.directionPulseRemainingMs - elapsed);
    if (this.directionPulseRemainingMs === 0) {
      this.pulseInput.left = false;
      this.pulseInput.right = false;
    }
  }

  private isStartEvent(event: HosanarioInputEvent): boolean {
    if (event.phase !== undefined) {
      this.hasLifecycleInput = true;
      return event.phase === 'start';
    }
    if (this.hasLifecycleInput) return false;
    // Legacy long-press events describe the original key hold; they are not a
    // second press edge. Treating one as a start can accidentally double-jump
    // when the long-press notification arrives near the apex.
    if (event.keyState === HosanarioKeyState.LongPress
      || event.keyState === HosanarioKeyState.LongPressUpdate
      || event.keyState === HosanarioKeyState.LongPressRequest) {
      return false;
    }
    return event.isKeyPress === true || event.keyState === HosanarioKeyState.Press;
  }

  private isReleaseEvent(event: HosanarioInputEvent): boolean {
    if (event.phase !== undefined) {
      this.hasLifecycleInput = true;
      return event.phase === 'finish' || event.phase === 'cancel';
    }
    if (this.hasLifecycleInput) return false;
    return event.isKeyRelease === true || event.keyState === HosanarioKeyState.Release || event.keyState === HosanarioKeyState.LongPressEnd;
  }

  private isHeldEvent(event: HosanarioInputEvent): boolean {
    if (event.phase !== undefined) {
      this.hasLifecycleInput = true;
      return event.phase === 'start' || event.phase === 'repeat';
    }
    if (this.hasLifecycleInput) return false;
    return this.isHeldState(event.keyState) || event.isKeyPress === true;
  }

  private isHeldState(state: HosanarioKeyState): boolean {
    return state === HosanarioKeyState.Press || state === HosanarioKeyState.LongPress || state === HosanarioKeyState.LongPressUpdate || state === HosanarioKeyState.LongPressRequest;
  }
}
