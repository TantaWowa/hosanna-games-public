import type { SwingTennisPlayerSnapshot, SwingTennisShotDirection, SwingTennisSide } from './SwingTennisGame';

/** Who this athlete is on the court; the mentality steers each differently. */
export type TennisAthleteRole = 'you' | 'partner' | 'opponentBack' | 'opponentNet';

/**
 * One athlete's live state. Fields double as the render snapshot (the game
 * passes athletes straight into the reused snapshot workspace), so everything
 * the renderer needs is a plain readable field; methods are sim-side helpers.
 */
export class TennisAthlete implements SwingTennisPlayerSnapshot {
  side: SwingTennisSide;
  x: number;
  y: number;
  width: number;
  height: number;
  swingMs = 0;
  isServer = false;
  shotDirection: SwingTennisShotDirection = 'center';
  shotPower = 0;
  targetX: number;
  /** Singles benches the partner and net opponent; benched = not simulated or drawn. */
  onCourt = true;

  constructor(
    readonly role: TennisAthleteRole,
    side: SwingTennisSide,
    private readonly homeX: number,
    private readonly homeY: number,
    width: number,
    height: number,
  ) {
    this.side = side;
    this.x = homeX;
    this.y = homeY;
    this.width = width;
    this.height = height;
    this.targetX = homeX;
  }

  reset(isServer: boolean, onCourt: boolean): void {
    this.x = this.homeX;
    this.y = this.homeY;
    this.targetX = this.homeX;
    this.swingMs = 0;
    this.isServer = isServer;
    this.shotDirection = 'center';
    this.shotPower = 0;
    this.onCourt = onCourt;
  }

  centerX(): number {
    return this.x + this.width / 2;
  }

  centerY(): number {
    return this.y + this.height / 2;
  }

  /** @hotPath — clamped approach toward targetX; no allocation (C2). */
  moveToward(targetX: number, speed: number, dt: number, minX: number, maxX: number): void {
    const clamped = Math.max(minX, Math.min(maxX, targetX));
    this.targetX = clamped;
    if (this.x < clamped) {
      this.x = Math.min(clamped, this.x + speed * dt);
    } else if (this.x > clamped) {
      this.x = Math.max(clamped, this.x - speed * dt);
    }
  }

  startSwing(visibleMs: number): void {
    this.swingMs = visibleMs;
  }

  /** @hotPath */
  fadeSwing(stepMs: number, serverSide: SwingTennisSide): void {
    this.swingMs = Math.max(0, this.swingMs - stepMs);
    this.isServer = this.onCourt && this.side === serverSide;
  }
}
