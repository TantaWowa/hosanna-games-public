import { TennisAthlete } from './TennisAthlete';
import { TennisMentality } from './TennisMentality';
import { TennisSwingControl } from './TennisSwingControl';

export const SWING_TENNIS_WORLD_WIDTH = 1280;
export const SWING_TENNIS_WORLD_HEIGHT = 720;
/** Human-side racket reach in world units (renderer draws the zone decal from it). */
export const SWING_TENNIS_PLAYER_REACH = 154;
export const SWING_TENNIS_PARTNER_REACH_FACTOR = 0.82;

export type SwingTennisSide = 'player' | 'opponent';
export type SwingTennisShot = 'flat' | 'lob' | 'slice' | 'drop';
export type SwingTennisShotDirection = 'left1' | 'left2' | 'left3' | 'center' | 'right1' | 'right2' | 'right3';
export type SwingTennisPoint = '0' | '15' | '30' | '40' | 'AD';
export type SwingTennisMatchMode = 'singles' | 'doubles';
export type SwingTennisHitJudgment = 'none' | 'perfect' | 'early' | 'late';

export interface SwingTennisInputState {
  left: boolean;
  right: boolean;
  /** Release events (edge-triggered): buffered swings with wide forgiveness. */
  swing: boolean;
  lob: boolean;
  slice: boolean;
  shotHoldMs: number;
  /** Level state: buttons currently held — the swing arms and auto-fires at clean contact. */
  swingHeld: boolean;
  lobHeld: boolean;
  sliceHeld: boolean;
  heldShotMs: number;
  restart: boolean;
}

export interface SwingTennisRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SwingTennisPlayerSnapshot extends SwingTennisRect {
  side: SwingTennisSide;
  swingMs: number;
  isServer: boolean;
  shotDirection: SwingTennisShotDirection;
  shotPower: number;
  /** False when this athlete is benched (partner/net opponent in singles). */
  onCourt: boolean;
}

export interface SwingTennisBallSnapshot extends SwingTennisRect {
  z: number;
  vx: number;
  vy: number;
  vz: number;
  shadowScale: number;
  isActive: boolean;
  targetX: number;
  targetY: number;
}

export interface SwingTennisCourtSnapshot {
  x: number;
  y: number;
  width: number;
  height: number;
  netY: number;
  nearBaselineY: number;
  farBaselineY: number;
}

export interface SwingTennisSnapshot {
  court: SwingTennisCourtSnapshot;
  player: SwingTennisPlayerSnapshot;
  partner: SwingTennisPlayerSnapshot;
  opponentA: SwingTennisPlayerSnapshot;
  opponentB: SwingTennisPlayerSnapshot;
  ball: SwingTennisBallSnapshot;
  playerPoint: SwingTennisPoint;
  opponentPoint: SwingTennisPoint;
  playerGames: number;
  opponentGames: number;
  rally: number;
  streak: number;
  elapsedMs: number;
  message: string;
  server: SwingTennisSide;
  lastShot: SwingTennisShot;
  mode: SwingTennisMatchMode;
  /** Live 0..1 power charge while a shot button is held — drives zone opacity. */
  swingCharge: number;
  /** Timing verdict of the human team's last rally hit, for floating text. */
  judgment: SwingTennisHitJudgment;
  judgmentAtMs: number;
  judgmentX: number;
  judgmentY: number;
  /** Ball position at that contact — origin for the impact particle burst. */
  judgmentBallX: number;
  judgmentBallY: number;
  judgmentBallZ: number;
}

type MutableBall = SwingTennisBallSnapshot;

const STEP_MS = 16;
const MAX_FRAME_STEPS = 5;
const COURT_X = 190;
const COURT_Y = 56;
const COURT_WIDTH = 900;
const COURT_HEIGHT = 608;
const NET_Y = 360;
const FAR_BASELINE_Y = 118;
const NEAR_BASELINE_Y = 602;
const PLAYER_WIDTH = 54;
const PLAYER_HEIGHT = 88;
const BALL_SIZE = 18;
const GRAVITY = 1600;
const SERVE_HANG_MS = 750;
const MESSAGE_MS = 1400;
const HIT_COOLDOWN_MS = 180;
const SWING_VISIBLE_MS = 210;
const PLAYER_HIT_Y = 542;
const OPPONENT_HIT_Y = 178;
const HIT_WINDOW_Y = 116;
const PLAYER_REACH = SWING_TENNIS_PLAYER_REACH;
const CPU_REACH = 124;
/** Singles opponent defends alone; a longer racket arm keeps rallies alive. */
const CPU_SINGLES_REACH = 148;
const BALL_BOUNCE_Z = 14;
const BALL_MIN_Z_FOR_NET = 34;
const NET_BLOCK_ZONE = 24;
// Inaccurate contact scatters aim sideways, drops the ball shorter (net
// risk), and bleeds pace.
const MISS_SCATTER_X = 220;
const MISS_SHORTEN_Y = 150;
/** The CPU doesn't move on the player's shot until this much time passes —
 * the wrong-footing window that makes aimed corners winnable. */
const CPU_REACT_MS = 300;
/** Ball offset from the CPU hitter (in reach units) where contact is still
 * clean; beyond it the return degrades toward CPU_STRETCH_FLOOR accuracy. */
const CPU_CLEAN_STRETCH = 0.55;
const CPU_STRETCH_FLOOR = 0.5;
/** CPU contact is racket distance from the ATHLETE's body: at most this far
 * in front of it, and barely at all behind — never a court line. */
const CPU_FRONT_CONTACT_Y = 60;
const CPU_BEHIND_WINDOW_Y = 30;

const NO_INPUT: SwingTennisInputState = {
  left: false,
  right: false,
  swing: false,
  lob: false,
  slice: false,
  shotHoldMs: 0,
  swingHeld: false,
  lobHeld: false,
  sliceHeld: false,
  heldShotMs: 0,
  restart: false,
};

export class SwingTennisGame {
  private readonly you = new TennisAthlete('you', 'player', 640, NEAR_BASELINE_Y - 78, PLAYER_WIDTH, PLAYER_HEIGHT);
  private readonly partner = new TennisAthlete('partner', 'player', 464, NET_Y + 72, PLAYER_WIDTH, PLAYER_HEIGHT);
  // Mirrors the near player: feet planted on the far baseline, not mid-court.
  private readonly opponentBack = new TennisAthlete('opponentBack', 'opponent', 816, FAR_BASELINE_Y - PLAYER_HEIGHT + 10, PLAYER_WIDTH, PLAYER_HEIGHT);
  private readonly opponentNet = new TennisAthlete('opponentNet', 'opponent', 464, NET_Y - 156, PLAYER_WIDTH, PLAYER_HEIGHT);
  private readonly swingControl = new TennisSwingControl();
  private readonly mentality = new TennisMentality(COURT_X, COURT_X + COURT_WIDTH, NET_Y);
  private ball: MutableBall = this.createBall();
  private accumulatedMs = 0;
  private elapsedMs = 0;
  private pointServer: SwingTennisSide = 'player';
  private playerScoreIndex = 0;
  private opponentScoreIndex = 0;
  private playerGameValue = 0;
  private opponentGameValue = 0;
  private rallyValue = 0;
  private streakValue = 0;
  private messageValue = 'OK SERVES AND SWINGS - UP LOBS - DOWN SLICES';
  private messageUntilMs = 2200;
  private serveWaitMs = SERVE_HANG_MS;
  private hitCooldownMs = 0;
  private cpuReactMs = 0;
  private isPointActive = false;
  private lastShotValue: SwingTennisShot = 'flat';
  /** Lazily-built reused snapshot workspace (see getRenderSnapshot). */
  private liveSnapshot?: SwingTennisSnapshot;
  private noiseSeed = 12345;
  private judgment: SwingTennisHitJudgment = 'none';
  private judgmentAtMs = 0;
  private judgmentX = 0;
  private judgmentY = 0;
  private judgmentBallX = 0;
  private judgmentBallY = 0;
  private judgmentBallZ = 0;

  constructor() {
    this.reset();
  }

  getMatchMode(): SwingTennisMatchMode {
    return this.mentality.getMode();
  }

  /** Switching between 1v1 and 2v2 restarts the match with the new lineup. */
  setMatchMode(mode: SwingTennisMatchMode): void {
    this.mentality.setMode(mode);
    this.reset();
  }

  reset(): void {
    const doubles = this.mentality.isDoubles();
    this.you.reset(true, true);
    this.partner.reset(false, doubles);
    this.opponentBack.reset(false, true);
    this.opponentNet.reset(false, doubles);
    this.swingControl.reset();
    this.ball = this.createBall();
    this.accumulatedMs = 0;
    this.elapsedMs = 0;
    this.pointServer = 'player';
    this.playerScoreIndex = 0;
    this.opponentScoreIndex = 0;
    this.playerGameValue = 0;
    this.opponentGameValue = 0;
    this.rallyValue = 0;
    this.streakValue = 0;
    this.messageValue = 'OK SERVES AND SWINGS - UP LOBS - DOWN SLICES';
    this.messageUntilMs = 2200;
    this.serveWaitMs = SERVE_HANG_MS;
    this.hitCooldownMs = 0;
    this.cpuReactMs = 0;
    this.isPointActive = false;
    this.lastShotValue = 'flat';
    this.noiseSeed = 12345;
    this.judgment = 'none';
    this.judgmentAtMs = 0;
    this.judgmentX = 0;
    this.judgmentY = 0;
    this.judgmentBallX = 0;
    this.judgmentBallY = 0;
    this.judgmentBallZ = 0;
    this.placeBallForServe();
  }

  tick(deltaMs: number, input: SwingTennisInputState = NO_INPUT): SwingTennisSnapshot {
    if (input.restart) {
      this.reset();
      return this.getRenderSnapshot();
    }

    // Latch one-frame release events before the step loop: a frame may run
    // zero fixed steps (high-refresh displays), and the swing must survive it.
    this.swingControl.latchEvents(input);
    this.accumulatedMs += Math.min(Math.max(deltaMs, 0), 80);
    let steps = 0;
    while (this.accumulatedMs >= STEP_MS && steps < MAX_FRAME_STEPS) {
      this.step(STEP_MS / 1000, input, STEP_MS);
      this.accumulatedMs -= STEP_MS;
      steps++;
    }
    return this.getRenderSnapshot();
  }

  getSnapshot(): SwingTennisSnapshot {
    const snapshot = this.getRenderSnapshot();
    return {
      court: { ...snapshot.court },
      player: { ...snapshot.player },
      partner: { ...snapshot.partner },
      opponentA: { ...snapshot.opponentA },
      opponentB: { ...snapshot.opponentB },
      ball: { ...snapshot.ball },
      playerPoint: snapshot.playerPoint,
      opponentPoint: snapshot.opponentPoint,
      playerGames: snapshot.playerGames,
      opponentGames: snapshot.opponentGames,
      rally: snapshot.rally,
      streak: snapshot.streak,
      elapsedMs: snapshot.elapsedMs,
      message: snapshot.message,
      server: snapshot.server,
      lastShot: snapshot.lastShot,
      mode: snapshot.mode,
      swingCharge: snapshot.swingCharge,
      judgment: snapshot.judgment,
      judgmentAtMs: snapshot.judgmentAtMs,
      judgmentX: snapshot.judgmentX,
      judgmentY: snapshot.judgmentY,
      judgmentBallX: snapshot.judgmentBallX,
      judgmentBallY: snapshot.judgmentBallY,
      judgmentBallZ: snapshot.judgmentBallZ,
    };
  }

  /** Reused across frames (zero per-frame allocation): exposes live player/
   * ball state; getSnapshot() deep-copies for tests. */
  getRenderSnapshot(): SwingTennisSnapshot {
    let snapshot = this.liveSnapshot;
    if (!snapshot) {
      snapshot = {
        // The court never changes; built once with the snapshot workspace.
        court: {
          x: COURT_X,
          y: COURT_Y,
          width: COURT_WIDTH,
          height: COURT_HEIGHT,
          netY: NET_Y,
          nearBaselineY: NEAR_BASELINE_Y,
          farBaselineY: FAR_BASELINE_Y,
        },
        player: this.you,
        partner: this.partner,
        opponentA: this.opponentBack,
        opponentB: this.opponentNet,
        ball: this.ball,
        playerPoint: this.scoreLabel(this.playerScoreIndex),
        opponentPoint: this.scoreLabel(this.opponentScoreIndex),
        playerGames: 0,
        opponentGames: 0,
        rally: 0,
        streak: 0,
        elapsedMs: 0,
        message: '',
        server: this.pointServer,
        lastShot: this.lastShotValue,
        mode: this.mentality.getMode(),
        swingCharge: 0,
        judgment: 'none',
        judgmentAtMs: 0,
        judgmentX: 0,
        judgmentY: 0,
        judgmentBallX: 0,
        judgmentBallY: 0,
        judgmentBallZ: 0,
      };
      this.liveSnapshot = snapshot;
    }
    snapshot.player = this.you;
    snapshot.partner = this.partner;
    snapshot.opponentA = this.opponentBack;
    snapshot.opponentB = this.opponentNet;
    snapshot.ball = this.ball;
    snapshot.playerPoint = this.scoreLabel(this.playerScoreIndex);
    snapshot.opponentPoint = this.scoreLabel(this.opponentScoreIndex);
    snapshot.playerGames = this.playerGameValue;
    snapshot.opponentGames = this.opponentGameValue;
    snapshot.rally = this.rallyValue;
    snapshot.streak = this.streakValue;
    snapshot.elapsedMs = this.elapsedMs;
    snapshot.message = this.getMessage();
    snapshot.server = this.pointServer;
    snapshot.lastShot = this.lastShotValue;
    snapshot.mode = this.mentality.getMode();
    snapshot.swingCharge = this.swingControl.charge();
    snapshot.judgment = this.judgment;
    snapshot.judgmentAtMs = this.judgmentAtMs;
    snapshot.judgmentX = this.judgmentX;
    snapshot.judgmentY = this.judgmentY;
    snapshot.judgmentBallX = this.judgmentBallX;
    snapshot.judgmentBallY = this.judgmentBallY;
    snapshot.judgmentBallZ = this.judgmentBallZ;
    return snapshot;
  }

  private step(dt: number, input: SwingTennisInputState, stepMs: number): void {
    this.elapsedMs += stepMs;
    this.hitCooldownMs = Math.max(0, this.hitCooldownMs - stepMs);
    this.serveWaitMs = Math.max(0, this.serveWaitMs - stepMs);
    this.cpuReactMs = Math.max(0, this.cpuReactMs - stepMs);
    this.swingControl.update(stepMs, input);
    this.you.fadeSwing(stepMs, this.pointServer);
    this.partner.fadeSwing(stepMs, this.pointServer);
    this.opponentBack.fadeSwing(stepMs, this.pointServer);
    this.opponentNet.fadeSwing(stepMs, this.pointServer);
    this.you.shotDirection = this.swingControl.aimDirection();
    this.you.shotPower = this.swingControl.currentPower();
    this.mentality.updateYou(this.you, this.ball, this.isPointActive, dt);
    this.mentality.updateCpuAthletes(this.partner, this.opponentBack, this.opponentNet, this.ball, this.cpuReactMs === 0, dt);

    if (!this.isPointActive) {
      this.placeBallForServe();
      // The player's serve fires on release; the CPU serves on its own timer.
      if (this.pointServer === 'player') {
        if (this.swingControl.hasAttempt()) {
          this.serve();
        }
      } else {
        if (this.swingControl.hasAttempt()) {
          this.swingControl.consume();
        }
        if (this.serveWaitMs === 0) {
          this.serve();
        }
      }
      return;
    }

    this.updateBall(dt);
    this.tryPlayerHit();
    this.tryCpuHit();
    this.checkPointLoss();
  }

  private updateBall(dt: number): void {
    this.ball.x += this.ball.vx * dt;
    this.ball.y += this.ball.vy * dt;
    this.ball.z += this.ball.vz * dt;
    this.ball.vz -= GRAVITY * dt;

    if (this.ball.x < COURT_X + 36) {
      this.ball.x = COURT_X + 36;
      this.ball.vx = Math.abs(this.ball.vx) * 0.72;
    } else if (this.ball.x > COURT_X + COURT_WIDTH - 36) {
      this.ball.x = COURT_X + COURT_WIDTH - 36;
      this.ball.vx = -Math.abs(this.ball.vx) * 0.72;
    }

    if (Math.abs(this.ball.y - NET_Y) < NET_BLOCK_ZONE && this.ball.z < BALL_MIN_Z_FOR_NET) {
      this.awardPoint(this.ball.vy > 0 ? 'opponent' : 'player', 'NET BALL');
      return;
    }

    if (this.ball.z <= BALL_BOUNCE_Z && this.ball.vz < 0) {
      this.ball.z = BALL_BOUNCE_Z;
      this.ball.vz = Math.abs(this.ball.vz) * 0.58;
      // A bounced ball rolling past a baseline got past that side's team.
      if (this.ball.y > NEAR_BASELINE_Y + 42) {
        this.awardPoint('opponent', 'PASSED YOU');
      } else if (this.ball.y < FAR_BASELINE_Y - 42) {
        this.awardPoint('player', 'WINNER');
      }
    }
    this.ball.shadowScale = this.clamp(1 - this.ball.z / 520, 0.28, 0.95);
  }

  /** The swing happens ONLY on release; contact is graded right then by how
   * far the ball sits from the hitter's circle. One attempt per release. */
  private tryPlayerHit(): void {
    if (!this.swingControl.hasAttempt()) {
      return;
    }
    if (this.hitCooldownMs > 0) {
      this.swingControl.consume();
      return;
    }
    this.you.startSwing(SWING_VISIBLE_MS);
    if (this.ball.vy <= 0) {
      // Ball is heading away — the swing meets nothing.
      this.swingControl.consume();
      return;
    }
    const hitter = this.mentality.pickNearHitter(this.you, this.partner, this.ball.y, PLAYER_HIT_Y, HIT_WINDOW_Y);
    const reach = hitter.role === 'you' ? PLAYER_REACH : PLAYER_REACH * SWING_TENNIS_PARTNER_REACH_FACTOR;
    const quality = this.swingControl.gradeContact(this.ball.x, this.ball.y, hitter.centerX(), hitter.centerY(), reach);
    if (quality <= 0) {
      this.swingControl.consume();
      this.setMessage('GET READY');
      return;
    }
    hitter.startSwing(SWING_VISIBLE_MS);
    // Timing verdict: clean contact is perfect; otherwise the ball is either
    // still in front (swung early) or already past the athlete (swung late).
    this.judgment = quality >= 1 ? 'perfect' : this.ball.y > hitter.centerY() ? 'late' : 'early';
    this.judgmentAtMs = this.elapsedMs;
    this.judgmentX = hitter.centerX();
    this.judgmentY = hitter.y + hitter.height;
    this.judgmentBallX = this.ball.x;
    this.judgmentBallY = this.ball.y;
    this.judgmentBallZ = this.ball.z;
    this.hitBall('player', this.swingControl.currentShot(), quality);
    this.swingControl.consume();
    if (quality < 0.75) {
      this.setMessage('STRETCH SHOT');
    }
  }

  /** Deterministic Park-Miller noise in [-1, 1] (no allocation, no Math.random). */
  private nextNoise(): number {
    this.noiseSeed = (this.noiseSeed * 48271) % 2147483647;
    return this.noiseSeed / 2147483647 * 2 - 1;
  }

  private tryCpuHit(): void {
    if (this.hitCooldownMs > 0 || this.ball.vy >= 0) {
      return;
    }
    // The net opponent gets first look (the ball reaches it first); the back
    // opponent covers whatever passes it.
    if (this.mentality.isDoubles() && this.tryCpuContact(this.opponentNet, CPU_REACH)) {
      return;
    }
    this.tryCpuContact(this.opponentBack, this.mentality.isDoubles() ? CPU_REACH : CPU_SINGLES_REACH);
  }

  /** Swings ONLY when the ball is racket distance from this athlete's body:
   * a short arm's length in front, barely at all behind (a ball past the
   * athlete is passed), a sideways lunge of `reach` at most. */
  private tryCpuContact(hitter: TennisAthlete, reach: number): boolean {
    const dyInFront = this.ball.y - hitter.centerY();
    if (dyInFront > CPU_FRONT_CONTACT_Y || dyInFront < -CPU_BEHIND_WINDOW_Y || this.ball.z >= 190) {
      return false;
    }
    if (Math.abs(this.ball.x - hitter.centerX()) >= reach) {
      return false;
    }
    hitter.startSwing(SWING_VISIBLE_MS);
    const shot = this.rallyValue % 4 === 3 ? 'lob' : 'flat';
    // A stretched dig-out degrades the return (scatter, short ball, less
    // pace) — forcing the CPU wide earns a weak reply to put away.
    const stretch = Math.abs(this.ball.x - hitter.centerX()) / reach;
    const accuracy = stretch <= CPU_CLEAN_STRETCH
      ? 1
      : 1 - (stretch - CPU_CLEAN_STRETCH) / (1 - CPU_CLEAN_STRETCH) * (1 - CPU_STRETCH_FLOOR);
    this.hitBall('opponent', shot, accuracy);
    return true;
  }

  private hitBall(side: SwingTennisSide, shot: SwingTennisShot, accuracy = 1): void {
    const toPlayer = side === 'opponent';
    let targetY = toPlayer ? PLAYER_HIT_Y + 8 : OPPONENT_HIT_Y - 6;
    let targetX = this.clamp(this.getShotTargetX(side), COURT_X + 110, COURT_X + COURT_WIDTH - 110);
    let power = side === 'player' ? this.swingControl.currentPower() : 0.48;
    if (side === 'player') {
      // The CPU needs a beat to read the shot — its wrong-footing window.
      this.cpuReactMs = CPU_REACT_MS;
    }
    if (accuracy < 1) {
      const miss = 1 - accuracy;
      targetX = this.clamp(targetX + this.nextNoise() * miss * MISS_SCATTER_X, COURT_X + 80, COURT_X + COURT_WIDTH - 80);
      // Mishits fall short toward the net, where a low crossing is a fault.
      const shorten = miss * (0.4 + 0.6 * Math.abs(this.nextNoise())) * MISS_SHORTEN_Y;
      targetY = toPlayer ? targetY - shorten : targetY + shorten;
      power *= 0.55 + 0.45 * accuracy;
    }
    const travelMs = shot === 'lob' ? 1040 - power * 120 : shot === 'slice' ? 700 - power * 100 : shot === 'drop' ? 820 - power * 80 : 820 - power * 170;
    const travelSeconds = travelMs / 1000;
    this.ball.targetX = targetX;
    this.ball.targetY = targetY;
    this.ball.vx = (targetX - this.ball.x) / travelSeconds;
    this.ball.vy = (targetY - this.ball.y) / travelSeconds;
    this.ball.vz = shot === 'lob' ? 720 + power * 160 : shot === 'slice' ? 380 + power * 110 : shot === 'drop' ? 300 + power * 80 : 390 + power * 150;
    this.ball.z = Math.max(this.ball.z, 44);
    this.hitCooldownMs = HIT_COOLDOWN_MS;
    this.rallyValue += 1;
    this.streakValue = Math.max(this.streakValue, this.rallyValue);
    this.lastShotValue = shot;
    if (shot === 'lob') {
      this.setMessage('LOB');
    } else if (shot === 'slice') {
      this.setMessage('SLICE');
    } else if (shot === 'drop') {
      this.setMessage('DROP');
    } else if (this.rallyValue > 4) {
      this.setMessage(`RALLY ${this.rallyValue}`);
    }
  }

  private serve(): void {
    this.isPointActive = true;
    this.rallyValue = 0;
    this.ball.isActive = true;
    const fromPlayer = this.pointServer === 'player';
    // The serve rides whatever release started it.
    const shot = fromPlayer ? this.swingControl.currentShot() : 'flat';
    if (fromPlayer) {
      this.swingControl.consume();
    }
    this.lastShotValue = shot;
    this.ball.x = fromPlayer ? this.you.x + PLAYER_WIDTH * 0.62 : this.opponentBack.x + PLAYER_WIDTH * 0.35;
    this.ball.y = fromPlayer ? this.you.y - 22 : this.opponentBack.y + PLAYER_HEIGHT + 18;
    this.ball.z = 76;
    // The player's serve placement follows the aim ratchet (at reduced sway
    // so a corner serve stays inside the service area).
    this.ball.targetX = fromPlayer
      ? this.clamp(COURT_X + COURT_WIDTH * 0.36 + this.swingControl.laneOffset() * 0.55, COURT_X + 110, COURT_X + COURT_WIDTH - 110)
      : COURT_X + COURT_WIDTH * 0.64;
    this.ball.targetY = fromPlayer ? OPPONENT_HIT_Y - 8 : PLAYER_HIT_Y + 12;
    const travelSeconds = shot === 'lob' ? 1.08 : 0.82;
    this.ball.vx = (this.ball.targetX - this.ball.x) / travelSeconds;
    this.ball.vy = (this.ball.targetY - this.ball.y) / travelSeconds;
    this.ball.vz = shot === 'lob' ? 760 : 610;
    if (fromPlayer) {
      this.you.startSwing(SWING_VISIBLE_MS);
      this.cpuReactMs = CPU_REACT_MS;
    } else {
      this.opponentBack.startSwing(SWING_VISIBLE_MS);
    }
    this.setMessage(fromPlayer ? 'SERVE' : 'OPPONENT SERVES');
  }

  private checkPointLoss(): void {
    if (!this.isPointActive) {
      return;
    }
    if (this.ball.y > SWING_TENNIS_WORLD_HEIGHT + 80) {
      this.awardPoint('opponent', 'ACE PAST YOU');
    } else if (this.ball.y < -80) {
      this.awardPoint('player', 'WINNER');
    }
  }

  private awardPoint(side: SwingTennisSide, message: string): void {
    this.isPointActive = false;
    this.ball.isActive = false;
    if (side === 'player') {
      this.playerScoreIndex += 1;
    } else {
      this.opponentScoreIndex += 1;
    }
    this.resolveGameScore();
    this.pointServer = this.pointServer === 'player' ? 'opponent' : 'player';
    this.serveWaitMs = SERVE_HANG_MS;
    this.rallyValue = 0;
    this.setMessage(message);
    this.placeBallForServe();
  }

  private resolveGameScore(): void {
    if (this.playerScoreIndex >= 4 && this.playerScoreIndex - this.opponentScoreIndex >= 2) {
      this.playerGameValue += 1;
      this.playerScoreIndex = 0;
      this.opponentScoreIndex = 0;
      this.setMessage('GAME PLAYER');
    } else if (this.opponentScoreIndex >= 4 && this.opponentScoreIndex - this.playerScoreIndex >= 2) {
      this.opponentGameValue += 1;
      this.playerScoreIndex = 0;
      this.opponentScoreIndex = 0;
      this.setMessage('GAME OPPONENT');
    }
  }

  private placeBallForServe(): void {
    this.ball.isActive = true;
    if (this.pointServer === 'player') {
      this.ball.x = this.you.x + PLAYER_WIDTH * 0.62;
      this.ball.y = this.you.y - 26;
      this.ball.z = 54 + Math.sin(this.elapsedMs / 120) * 8;
      this.ball.targetX = COURT_X + COURT_WIDTH * 0.36;
      this.ball.targetY = OPPONENT_HIT_Y;
    } else {
      this.ball.x = this.opponentBack.x + PLAYER_WIDTH * 0.5;
      this.ball.y = this.opponentBack.y + PLAYER_HEIGHT + 18;
      this.ball.z = 54 + Math.sin(this.elapsedMs / 120) * 8;
      this.ball.targetX = COURT_X + COURT_WIDTH * 0.64;
      this.ball.targetY = PLAYER_HIT_Y;
    }
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.ball.shadowScale = 0.72;
  }

  private createBall(): MutableBall {
    return {
      x: 0,
      y: 0,
      z: 0,
      width: BALL_SIZE,
      height: BALL_SIZE,
      shadowScale: 0.7,
      isActive: true,
      targetX: 0,
      targetY: 0,
      vx: 0,
      vy: 0,
      vz: 0,
    };
  }

  /** Where a rally shot lands, as an absolute court x. The player's aim is a
   * real lane (court center + aim offset — level 3 is the corner); the CPU
   * aims away from wherever the player is standing to make them run. */
  private getShotTargetX(side: SwingTennisSide): number {
    const center = COURT_X + COURT_WIDTH / 2;
    if (side === 'opponent') {
      return this.you.centerX() >= center ? center - 190 : center + 190;
    }
    const aimed = this.swingControl.laneOffset();
    if (aimed !== 0) {
      return center + aimed;
    }
    return center + (this.rallyValue % 2 === 0 ? 120 : -120);
  }

  private setMessage(message: string): void {
    this.messageValue = message;
    this.messageUntilMs = this.elapsedMs + MESSAGE_MS;
  }

  private getMessage(): string {
    if (this.elapsedMs <= this.messageUntilMs) {
      return this.messageValue;
    }
    if (!this.isPointActive) {
      return this.pointServer === 'player' ? 'OK TO SERVE' : 'WAIT FOR RETURN';
    }
    return 'HOLD TO CHARGE - RELEASE ON THE CIRCLE';
  }

  private scoreLabel(score: number): SwingTennisPoint {
    if (score <= 0) return '0';
    if (score === 1) return '15';
    if (score === 2) return '30';
    if (score === 3) return '40';
    return 'AD';
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
  }
}
