const MAX_HEAT = 5;
const COLD_HEAT = 0;
const FIRST_WANTED_HEAT = 1;
/** Seconds of no line-of-sight before pursuit breaks and heat bleeds off. */
const ESCAPE_AFTER_UNSEEN_MS = 4000;
const HEAT_DECAY_PER_SECOND = 0.5;
/** Smoke screen forces "unseen" for this long (choppers included). */
const SMOKE_UNSEEN_BOOST_MS = 4000;
/** A secret garage keeps you hidden for a beat after you roll back out, and
 * cools heat far faster than simply outrunning line-of-sight. */
const GARAGE_HIDE_MS = 1800;
const GARAGE_DECAY_PER_SECOND = 2.2;

export const POLICE_CHASE_MAX_HEAT = MAX_HEAT;

/**
 * The wanted-level meter and its escape valves. Heat starts cold at zero, then
 * the first reported crime establishes a one-star wanted level before applying
 * that crime's heat. Further events increase the float up to five; the star
 * count is its floor. Heat cools two ways: line-of-sight broken for a few
 * seconds, or ducking into one of the garages dotted around the map. Pure
 * scalar state — no allocation, no closures.
 */
export class PoliceChaseHeat {
  private heatValue = COLD_HEAT;
  private unseenMs = 0;
  private smokeMs = 0;
  private garageMs = 0;

  reset(): void {
    this.heatValue = COLD_HEAT;
    this.unseenMs = 0;
    this.smokeMs = 0;
    this.garageMs = 0;
  }

  /** Whole-star wanted level, 0 (cold) or 1..5 (wanted). */
  get stars(): number {
    return Math.max(COLD_HEAT, Math.min(MAX_HEAT, Math.floor(this.heatValue)));
  }

  /** Smoke or a garage currently blinds the cops (and the choppers). */
  get isHidden(): boolean {
    return this.smokeMs > 0 || this.garageMs > 0;
  }

  get inGarage(): boolean {
    return this.garageMs > 0;
  }

  get hasCooledOff(): boolean {
    return this.unseenMs >= ESCAPE_AFTER_UNSEEN_MS;
  }

  /** @returns true when this pushed the star count up (for HEAT-UP feedback). */
  add(amount: number): boolean {
    if (amount <= 0) {
      return false;
    }
    const before = this.stars;
    // A zero-star driver is cold even if a fractional tail is still decaying;
    // their next crime must reliably re-establish a wanted level.
    const baseHeat = before === COLD_HEAT ? FIRST_WANTED_HEAT : this.heatValue;
    this.heatValue = Math.min(MAX_HEAT, baseHeat + amount);
    return this.stars > before;
  }

  deploySmoke(): void {
    this.smokeMs = SMOKE_UNSEEN_BOOST_MS;
  }

  /** Called every frame the player sits on a garage tile. @returns true the
   * frame the garage is first entered (so the game plays the whoosh once). */
  enterGarage(): boolean {
    const wasOut = this.garageMs <= 0;
    this.garageMs = GARAGE_HIDE_MS;
    return wasOut;
  }

  /** Advance the smoke/garage hide timers (call once per sub-step). */
  tickTimers(stepMs: number): void {
    this.smokeMs = Math.max(0, this.smokeMs - stepMs);
    this.garageMs = Math.max(0, this.garageMs - stepMs);
  }

  /** Feed the periodic line-of-sight result. Seen resets the escape clock. */
  registerSighting(seen: boolean, intervalMs: number): void {
    if (seen) {
      this.unseenMs = 0;
    } else {
      this.unseenMs += intervalMs;
    }
  }

  /** Bleed heat off while hidden or long-unseen. @returns true on a star drop. */
  decay(dt: number): boolean {
    if (this.heatValue <= COLD_HEAT) {
      return false;
    }
    let ratePerSecond = 0;
    if (this.garageMs > 0) {
      ratePerSecond = GARAGE_DECAY_PER_SECOND;
    } else if (this.hasCooledOff) {
      ratePerSecond = HEAT_DECAY_PER_SECOND;
    }
    if (ratePerSecond <= 0) {
      return false;
    }
    const before = this.stars;
    this.heatValue = Math.max(COLD_HEAT, this.heatValue - ratePerSecond * dt);
    return this.stars < before;
  }
}
