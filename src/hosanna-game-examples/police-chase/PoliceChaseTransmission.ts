const REVERSE_GEAR = -1;
const NEUTRAL_GEAR = 0;
const TOP_GEAR = 5;
const START_GEAR = 2;
/** Index 0 = neutral (stopped); 1..5 = forward gears. Tuned faster than the
 * v2 rack (top was 440) so the city rips by even at the wider zoom-out. */
const FORWARD_SPEEDS = [0, 200, 320, 430, 540, 640];
const REVERSE_SPEED = 190;
/** Ramps only launch from a real run-up: gear 4 or 5. */
export const POLICE_CHASE_JUMP_MIN_GEAR = 4;
export const POLICE_CHASE_TOP_SPEED = FORWARD_SPEEDS[TOP_GEAR];
export const POLICE_CHASE_FORWARD_SPEEDS = FORWARD_SPEEDS;

/**
 * Getaway-car gearbox: reverse, neutral, and five forward gears. Owns the
 * speed model so the sim just asks for a signed drive speed. The controller's
 * GearHoldRepeater turns a held up/down into repeated shifts — hold down past
 * neutral and it drops into reverse and stays there (that's the "hold down to
 * back up" control). Plain scalar state; nothing here allocates.
 */
export class PoliceChaseTransmission {
  private gearValue = START_GEAR;

  reset(): void {
    this.gearValue = START_GEAR;
  }

  /** @returns true when the gear actually changed (so the caller can click). */
  shiftUp(): boolean {
    if (this.gearValue >= TOP_GEAR) {
      return false;
    }
    this.gearValue++;
    return true;
  }

  shiftDown(): boolean {
    if (this.gearValue <= REVERSE_GEAR) {
      return false;
    }
    this.gearValue--;
    return true;
  }

  /** Force a downshift toward neutral (used when a crash bleeds off speed). */
  loseGear(): void {
    if (this.gearValue > 1) {
      this.gearValue--;
    }
  }

  get gear(): number {
    return this.gearValue;
  }

  get isReverse(): boolean {
    return this.gearValue < NEUTRAL_GEAR;
  }

  get canJump(): boolean {
    return this.gearValue >= POLICE_CHASE_JUMP_MIN_GEAR;
  }

  /** Signed drive speed in px/s: negative while reversing, 0 in neutral. */
  get driveSpeed(): number {
    if (this.gearValue < NEUTRAL_GEAR) {
      return -REVERSE_SPEED;
    }
    return FORWARD_SPEEDS[this.gearValue];
  }

  /** Unsigned speed for the HUD gauge and the speed-coupled camera zoom. */
  get speedMagnitude(): number {
    if (this.gearValue < NEUTRAL_GEAR) {
      return REVERSE_SPEED;
    }
    return FORWARD_SPEEDS[this.gearValue];
  }

  get label(): string {
    if (this.gearValue < NEUTRAL_GEAR) {
      return 'R';
    }
    if (this.gearValue === NEUTRAL_GEAR) {
      return 'N';
    }
    return String(this.gearValue);
  }
}
