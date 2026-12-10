/**
 * Fast enough to keep the player inside the platformer deadzone while still
 * filtering the visible step changes caused by uneven device frame times.
 */
const CAMERA_FOLLOW_RATE = 12;

/** A long device stall must not turn the next camera update into a teleport. */
const MAX_CAMERA_FOLLOW_DELTA_MS = 100;

/**
 * Mutable target for the engine's FollowCameraController.
 *
 * The object is allocated once and updated in place. Inside the stall cap,
 * exponential smoothing is stable across frame rates: splitting a time span
 * into smaller updates gives the same result while the destination is unchanged.
 */
export class HosanarioCameraTarget {
  x = 0;
  y = 0;

  snapTo(x: number, y: number): void {
    this.x = x;
    this.y = y;
  }

  followTo(x: number, y: number, deltaMs: number): void {
    if (deltaMs <= 0) {
      return;
    }
    let clampedMs = deltaMs;
    if (clampedMs > MAX_CAMERA_FOLLOW_DELTA_MS) {
      clampedMs = MAX_CAMERA_FOLLOW_DELTA_MS;
    }
    const blend = 1 - Math.exp(-CAMERA_FOLLOW_RATE * clampedMs / 1000);
    this.x += (x - this.x) * blend;
    this.y += (y - this.y) * blend;
  }
}
