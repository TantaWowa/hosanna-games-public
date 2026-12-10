import type { SwingTennisInputState, SwingTennisShot, SwingTennisShotDirection } from './SwingTennisGame';

/** The circle: contact radius as a multiple of reach. Exported so the
 * renderer draws the hit-zone decal at exactly this radius — the visible
 * circle IS the release window. */
export const TENNIS_PERFECT_ZONE = 1.15;
/** Inside this fraction of the circle the contact is flawless. */
const PERFECT_CORE = 0.75;
/** Releases just outside the rim still connect, at falling quality... */
const GRACE_RING = 1.45;
/** ...with extra depth behind the athlete so a passed ball can be dug out. */
const BEHIND_BONUS = 1.3;
/** ...but SHALLOW in front: you must let the ball come to the racket, not
 * swat it while it's still up the court. Matches the flat ground ellipse the
 * renderer draws (ZONE_FLATTEN), so the visible zone IS the contact window. */
const FRONT_DEPTH = 0.42;
/** Worst contact that still connects; beyond the grace ring is a whiff. */
const MIN_HIT_QUALITY = 0.45;
/** Aim ratchet: one step toward the held direction per interval. */
const AIM_STEP_MS = 130;
const AIM_MAX_LEVEL = 3;
/** Hold length for a full-power shot. */
const SHOT_POWER_FULL_MS = 900;

const AIM_DIRECTIONS: SwingTennisShotDirection[] = ['left3', 'left2', 'left1', 'center', 'right1', 'right2', 'right3'];
/** Absolute lanes measured from COURT CENTER (not the hitter): level 3 is the
 * corner. Wrong-footing the opponent corner-to-corner is how points are won. */
const AIM_LANE_OFFSETS = [-330, -220, -110, 0, 110, 220, 330];

/**
 * The human player's swing intent — charge and release:
 * - HOLDING a shot button only charges power (exposed as `charge()` so the
 *   hit zone can glow brighter); nothing ever fires while held.
 * - RELEASING is the swing. Contact quality is graded right at that moment by
 *   how far the ball sits from the athlete's circle: 1 inside the perfect
 *   zone, fading across the forgiving ring, a whiff beyond it.
 * Aim is a -3..+3 level that steps toward the held direction every
 * AIM_STEP_MS; reversing jumps straight to level 1 of the new side.
 */
export class TennisSwingControl {
  private attemptPending = false;
  private attemptShot: SwingTennisShot = 'flat';
  private attemptPower = 0.18;
  private heldActive = false;
  private heldMs = 0;
  private aimLevel = 0;
  private aimSign: -1 | 0 | 1 = 0;
  private aimStepMs = 0;

  reset(): void {
    this.attemptPending = false;
    this.attemptShot = 'flat';
    this.attemptPower = 0.18;
    this.heldActive = false;
    this.heldMs = 0;
    this.aimLevel = 0;
    this.aimSign = 0;
    this.aimStepMs = 0;
  }

  /**
   * Called ONCE per tick, before the fixed-step loop. Release events live for
   * a single frame, and a frame may run zero 16ms steps (e.g. 120Hz displays
   * hand the sim ~8ms frames) — latching here means the attempt survives
   * until a step can grade it, instead of being dropped with the frame.
   */
  latchEvents(input: SwingTennisInputState): void {
    if (input.swing || input.lob || input.slice) {
      this.attemptPending = true;
      this.attemptShot = this.shotFromRelease(input);
      this.attemptPower = this.powerFromHold(input.shotHoldMs);
    }
  }

  /** @hotPath — once per sim step; no allocation (C2). */
  update(stepMs: number, input: SwingTennisInputState): void {
    this.updateAim(stepMs, input);
    this.heldActive = input.swingHeld || input.lobHeld || input.sliceHeld;
    this.heldMs = this.heldActive ? input.heldShotMs : 0;
  }

  /** True on the step where a release wants its swing graded. */
  hasAttempt(): boolean {
    return this.attemptPending;
  }

  currentShot(): SwingTennisShot {
    return this.attemptShot;
  }

  currentPower(): number {
    return this.attemptPower;
  }

  /** Live charge 0..1 while a button is held (drives the zone opacity). */
  charge(): number {
    if (!this.heldActive) {
      return 0;
    }
    return Math.min(1, this.heldMs / SHOT_POWER_FULL_MS);
  }

  /** Call once the attempt is graded (hit or whiff) — one swing per release. */
  consume(): void {
    this.attemptPending = false;
  }

  /**
   * Contact quality by the ball's distance from the visible circle at THIS
   * moment (charging can start anywhere — only the release point matters):
   * flawless through the circle's core, tapering toward the rim, a small
   * grace band just outside (deeper behind the athlete), whiff beyond.
   */
  gradeContact(ballX: number, ballY: number, centerX: number, centerY: number, reach: number): number {
    const radius = reach * TENNIS_PERFECT_ZONE;
    const dx = Math.abs(ballX - centerX);
    const behindY = ballY - centerY;
    // Deep behind (dig-outs), shallow in front (no early swats up the court).
    const dyAllowance = behindY > 0 ? BEHIND_BONUS : FRONT_DEPTH;
    // Distance in circle units: 1.0 = exactly on the drawn rim.
    const distance = Math.max(dx / radius, Math.abs(behindY) / (radius * dyAllowance));
    if (distance <= PERFECT_CORE) {
      return 1;
    }
    if (distance >= GRACE_RING) {
      return -1;
    }
    if (distance <= 1) {
      // Rim taper: 1 → 0.75 across the outer band of the circle.
      return 1 - (distance - PERFECT_CORE) / (1 - PERFECT_CORE) * 0.25;
    }
    // Grace band outside the rim: 0.75 → MIN_HIT_QUALITY.
    return Math.max(MIN_HIT_QUALITY, 0.75 - (distance - 1) / (GRACE_RING - 1) * (0.75 - MIN_HIT_QUALITY));
  }

  aimDirection(): SwingTennisShotDirection {
    return AIM_DIRECTIONS[this.aimLevel + AIM_MAX_LEVEL];
  }

  /** Aimed lane as a world-x offset from court center; 0 = center (caller may auto-vary). */
  laneOffset(): number {
    return AIM_LANE_OFFSETS[this.aimLevel + AIM_MAX_LEVEL];
  }

  private updateAim(stepMs: number, input: SwingTennisInputState): void {
    const sign: -1 | 0 | 1 = input.left && !input.right ? -1 : input.right && !input.left ? 1 : 0;
    if (sign === 0) {
      this.aimSign = 0;
      return;
    }
    if (sign !== this.aimSign) {
      // Fresh press: step once immediately, then on the timer. A REVERSAL
      // jumps straight through center to level 1 of the new side — waiting
      // out the full ratchet to flip corners felt far too slow.
      this.aimSign = sign;
      this.aimStepMs = 0;
      if (this.aimLevel * sign < 0) {
        this.aimLevel = sign;
      } else {
        this.stepAim(sign);
      }
      return;
    }
    this.aimStepMs += stepMs;
    if (this.aimStepMs >= AIM_STEP_MS) {
      this.aimStepMs -= AIM_STEP_MS;
      this.stepAim(sign);
    }
  }

  private stepAim(sign: -1 | 1): void {
    this.aimLevel = Math.max(-AIM_MAX_LEVEL, Math.min(AIM_MAX_LEVEL, this.aimLevel + sign));
  }

  private powerFromHold(holdMs: number): number {
    return Math.max(0.18, Math.min(1, holdMs / SHOT_POWER_FULL_MS));
  }

  private shotFromRelease(input: SwingTennisInputState): SwingTennisShot {
    if (input.lob) {
      return 'lob';
    }
    if (input.slice) {
      if (input.shotHoldMs >= 650) {
        return 'lob';
      }
      if (input.shotHoldMs <= 180) {
        return 'drop';
      }
      return 'slice';
    }
    return 'flat';
  }
}
