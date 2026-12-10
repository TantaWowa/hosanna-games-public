import type { SwingTennisBallSnapshot, SwingTennisMatchMode } from './SwingTennisGame';
import type { TennisAthlete } from './TennisAthlete';

const PLAYER_AUTO_SPEED = 780;
const CPU_SPEED = 430;
/** Singles opponent covers the whole baseline alone, so it hustles more. */
const CPU_SINGLES_SPEED = 500;
const PARTNER_SPEED = 360;
/** Recovery jog back to the home lane after a shot. Deliberately slow: a
 * player dragged wide STAYS wide for a beat, so hitting behind them works. */
const IDLE_RECOVER_FACTOR = 0.22;

/**
 * Court sense for everyone the human is not directly steering: knows whether
 * the match is singles (1v1) or doubles (2v2) and moves each athlete
 * accordingly — who chases the ball, who recovers to a home lane, who is
 * benched entirely — and picks which athlete takes a hit on each side.
 */
export class TennisMentality {
  /** Singles is the default; doubles is one pause-menu switch away. */
  private mode: SwingTennisMatchMode = 'singles';

  constructor(
    private readonly courtLeft: number,
    private readonly courtRight: number,
    private readonly netY: number,
  ) {
  }

  setMode(mode: SwingTennisMatchMode): void {
    this.mode = mode;
  }

  getMode(): SwingTennisMatchMode {
    return this.mode;
  }

  isDoubles(): boolean {
    return this.mode === 'doubles';
  }

  /** @hotPath — moves the auto-positioned human toward the incoming ball. */
  updateYou(you: TennisAthlete, ball: SwingTennisBallSnapshot, isPointActive: boolean, dt: number): void {
    const courtCenter = (this.courtLeft + this.courtRight) / 2;
    let targetX = courtCenter - you.width / 2;
    if (isPointActive && ball.vy > 0 && ball.y > this.netY - 36) {
      targetX = ball.x - you.width / 2;
    }
    you.moveToward(targetX, PLAYER_AUTO_SPEED, dt, this.courtLeft + 64, this.courtRight - you.width - 64);
  }

  /** @hotPath — steers partner and opponents by mode; benched athletes sit
   * out. `canReact` is false during the beat after the player strikes: the
   * opponents hold their line, so a sharp change of direction wrong-foots
   * them — that window is what makes the AI beatable. */
  updateCpuAthletes(
    partner: TennisAthlete,
    opponentBack: TennisAthlete,
    opponentNet: TennisAthlete,
    ball: SwingTennisBallSnapshot,
    canReact: boolean,
    dt: number,
  ): void {
    if (this.isDoubles()) {
      partner.moveToward(ball.x - 60, PARTNER_SPEED, dt, this.courtLeft + 96, this.courtRight - partner.width - 96);
      const backHasBall = ball.y < this.netY;
      const chaser = backHasBall ? opponentBack : opponentNet;
      const idler = backHasBall ? opponentNet : opponentBack;
      const chaseX = canReact ? ball.x - chaser.width / 2 : chaser.x;
      chaser.moveToward(chaseX, CPU_SPEED, dt, this.courtLeft + 80, this.courtRight - chaser.width - 80);
      idler.moveToward(464, CPU_SPEED * IDLE_RECOVER_FACTOR, dt, this.courtLeft + 80, this.courtRight - idler.width - 80);
      return;
    }
    // Singles: one opponent covers the far court — chase when the ball comes
    // toward them, recover to the middle otherwise.
    const courtCenter = (this.courtLeft + this.courtRight) / 2;
    const chasing = ball.vy < 0 && canReact;
    const targetX = chasing ? ball.x - opponentBack.width / 2 : courtCenter - opponentBack.width / 2;
    const speed = chasing ? CPU_SINGLES_SPEED : CPU_SINGLES_SPEED * IDLE_RECOVER_FACTOR;
    opponentBack.moveToward(targetX, speed, dt, this.courtLeft + 80, this.courtRight - opponentBack.width - 80);
  }

  /** Which near-side athlete takes the human's swing. */
  pickNearHitter(you: TennisAthlete, partner: TennisAthlete, ballY: number, baselineHitY: number, windowY: number): TennisAthlete {
    if (!this.isDoubles()) {
      return you;
    }
    return Math.abs(ballY - baselineHitY) < windowY ? you : partner;
  }

}
