/**
 * Pool game simulation: ball physics, scoring, aiming, and rules.
 *
 * Pure logic — no rendering, input decoding, or audio I/O. The controller
 * builds a `PoolGameInput` per frame, calls `tick()`, and renders from the
 * returned `PoolSnapshot`. Sounds and score popups surface as capped event
 * arrays on the snapshot; the snapshot object and its arrays are reused
 * across ticks (zero per-frame allocation), so consumers must read events
 * before the next tick and never hold entries across frames.
 */

export interface PoolBallSnapshot {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  stripe: boolean;
  pocketed: boolean;
}

export interface PoolRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PoolPocket {
  x: number;
  y: number;
  radius: number;
}

export interface PoolSoundEvent {
  key: string;
  volume: number;
}

export type PoolGameEventKind = 'pot' | 'scratch' | 'tableClear';

export interface PoolGameEvent {
  kind: PoolGameEventKind;
  /** Pot points, clear bonus, or scratch penalty (always positive). */
  points: number;
  /** How many balls potted this shot so far (pot events only). */
  combo: number;
  x: number;
  y: number;
}

export interface PoolGameInput {
  aimDirection: -1 | 0 | 1;
  powerDelta: -1 | 0 | 1;
  /** Edge-triggered: true only on the frame the shoot button is pressed. */
  shoot: boolean;
}

export interface PoolSnapshot {
  balls: readonly PoolBallSnapshot[];
  aimAngle: number;
  power: number;
  score: number;
  pocketedCount: number;
  shotCount: number;
  isTableSettled: boolean;
  isWon: boolean;
  soundEvents: readonly PoolSoundEvent[];
  soundEventCount: number;
  events: readonly PoolGameEvent[];
  eventCount: number;
}

export const POOL_WORLD_WIDTH = 1280;
export const POOL_WORLD_HEIGHT = 720;
/** Table art placement in world space; physics derives the felt from it. */
export const POOL_TABLE_RECT: PoolRect = { x: 36, y: 82, width: 1208, height: 596 };
/**
 * Wooden rail (46px) + dark cushion band (23px) in the table art before the
 * bright felt starts — balls bounce off the cushion FACE, not the rail.
 * Measured from table.png: wood 0..45, cushion 46..68, felt from 69.
 */
export const POOL_CUSHION_INSET = 69;
/** Half the 37.5px ball circle in the 48px sprite frames (see repack-pool-balls.mjs). */
export const POOL_BALL_RADIUS = 18.75;
export const POOL_BALL_COUNT = 16;
export const POOL_MAX_POWER = 100;
export const POOL_SHOT_SPEED = 32;

const BALL_DIAMETER = POOL_BALL_RADIUS * 2;
const FRICTION_PER_SECOND = 0.985;
const CUSHION_RESTITUTION = 0.84;
const BALL_RESTITUTION = 0.94;
const STOP_SPEED = 4;
/** Cap per-substep travel so fast balls can't tunnel through cushions or each other. */
const MAX_PHYSICS_STEP_MS = 8;
const AIM_RADIANS_PER_SECOND = 4.4;
/** Aiming starts slow for precision and ramps up to full speed while held. */
const AIM_MIN_RADIANS_PER_SECOND = 0.35;
const AIM_RAMP_MS = 1100;
const POWER_PER_SECOND = 90;
const MIN_POWER = 8;
const POINTS_PER_POT = 100;
const TABLE_CLEAR_BONUS = 500;
const SCRATCH_PENALTY = 100;
/** Minimum impact speeds before a collision is loud enough to hear. */
const CLACK_MIN_IMPULSE = 0.9;
const CUSHION_MIN_SPEED = 1.6;
const EVENT_CAPACITY = 8;
const SOUND_EVENT_CAPACITY = 8;

export class PoolGame {
  private readonly balls: PoolBallSnapshot[] = [];
  private aimAngle = -0.08;
  private aimHoldMs = 0;
  private power = 48;
  private pocketedCount = 0;
  private shotCount = 0;
  private score = 0;
  private pottedThisShot = 0;
  private readonly playBounds: PoolRect;
  private readonly pockets: PoolPocket[];
  /** Reused event records; counts reset each tick, entries mutated in place. */
  private readonly events: PoolGameEvent[] = [];
  private eventCount = 0;
  private readonly soundEvents: PoolSoundEvent[] = [];
  private soundEventCount = 0;
  private readonly snapshot: PoolSnapshot;

  constructor() {
    this.playBounds = {
      x: POOL_TABLE_RECT.x + POOL_CUSHION_INSET,
      y: POOL_TABLE_RECT.y + POOL_CUSHION_INSET,
      width: POOL_TABLE_RECT.width - POOL_CUSHION_INSET * 2,
      height: POOL_TABLE_RECT.height - POOL_CUSHION_INSET * 2,
    };
    this.pockets = this.createPockets(this.playBounds);
    for (let i = 0; i < EVENT_CAPACITY; i++) {
      this.events.push({ kind: 'pot', points: 0, combo: 0, x: 0, y: 0 });
    }
    for (let i = 0; i < SOUND_EVENT_CAPACITY; i++) {
      this.soundEvents.push({ key: '', volume: 0 });
    }
    for (let i = 0; i < POOL_BALL_COUNT; i++) {
      this.balls.push({ id: i, x: 0, y: 0, vx: 0, vy: 0, stripe: i > 8, pocketed: false });
    }
    this.snapshot = {
      balls: this.balls,
      aimAngle: this.aimAngle,
      power: this.power,
      score: 0,
      pocketedCount: 0,
      shotCount: 0,
      isTableSettled: true,
      isWon: false,
      soundEvents: this.soundEvents,
      soundEventCount: 0,
      events: this.events,
      eventCount: 0,
    };
    this.reset();
  }

  tick(deltaMs: number, input: PoolGameInput): PoolSnapshot {
    this.eventCount = 0;
    this.soundEventCount = 0;
    const seconds = Math.min(0.08, Math.max(0.001, deltaMs / 1000));
    if (this.isTableSettled()) {
      this.updateAiming(seconds, input);
      if (input.shoot) {
        this.shoot();
      }
    }
    this.stepPhysics(deltaMs);
    return this.updateSnapshot();
  }

  getSnapshot(): PoolSnapshot {
    return this.updateSnapshot();
  }

  getPlayBounds(): Readonly<PoolRect> {
    return this.playBounds;
  }

  isTableSettled(): boolean {
    for (const ball of this.balls) {
      if (!ball.pocketed && Math.abs(ball.vx) + Math.abs(ball.vy) > 0) {
        return false;
      }
    }
    return true;
  }

  /** Aiming setters clamp and are safe for auto-players and tests. */
  setAimAngle(angle: number): void {
    this.aimAngle = angle;
  }

  setPower(power: number): void {
    this.power = Math.min(POOL_MAX_POWER, Math.max(MIN_POWER, power));
  }

  shoot(): void {
    const cue = this.balls[0];
    if (cue.pocketed) return;
    const speed = POOL_SHOT_SPEED * (this.power / POOL_MAX_POWER);
    cue.vx = Math.cos(this.aimAngle) * speed;
    cue.vy = Math.sin(this.aimAngle) * speed;
    this.shotCount++;
    this.pottedThisShot = 0;
    this.queueSound('pool.shot', 0.25 + 0.55 * (this.power / POOL_MAX_POWER));
  }

  reset(): void {
    const table = this.playBounds;
    const centerY = table.y + table.height / 2;
    const rackX = table.x + table.width * 0.68;
    const cue = this.balls[0];
    cue.x = table.x + table.width * 0.25;
    cue.y = centerY;
    cue.vx = 0;
    cue.vy = 0;
    cue.pocketed = false;

    let id = 1;
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col <= row; col++) {
        const ball = this.balls[id];
        ball.x = rackX + row * (BALL_DIAMETER * 0.88);
        ball.y = centerY + (col - row / 2) * (BALL_DIAMETER + 1);
        ball.vx = 0;
        ball.vy = 0;
        ball.pocketed = false;
        id++;
      }
    }

    this.aimAngle = -0.08;
    this.aimHoldMs = 0;
    this.power = 48;
    this.pocketedCount = 0;
    this.shotCount = 0;
    this.score = 0;
    this.pottedThisShot = 0;
    this.eventCount = 0;
    this.soundEventCount = 0;
    this.updateSnapshot();
  }

  stepPhysics(deltaMs: number): void {
    const frameMs = Math.min(32, Math.max(1, deltaMs));
    const steps = Math.ceil(frameMs / MAX_PHYSICS_STEP_MS);
    const stepMs = frameMs / steps;
    for (let i = 0; i < steps; i++) {
      this.moveBalls(stepMs);
      this.resolveCushions();
      this.resolveBallCollisions();
      this.resolvePockets();
      this.applyFriction(stepMs);
    }
  }

  private updateAiming(seconds: number, input: PoolGameInput): void {
    if (input.aimDirection !== 0) {
      const ramp = Math.min(1, this.aimHoldMs / AIM_RAMP_MS);
      const speed = AIM_MIN_RADIANS_PER_SECOND + (AIM_RADIANS_PER_SECOND - AIM_MIN_RADIANS_PER_SECOND) * ramp;
      this.aimAngle += input.aimDirection * speed * seconds;
      this.aimHoldMs += seconds * 1000;
    } else {
      this.aimHoldMs = 0;
    }
    if (input.powerDelta > 0) {
      this.power = Math.min(POOL_MAX_POWER, this.power + POWER_PER_SECOND * seconds);
    } else if (input.powerDelta < 0) {
      this.power = Math.max(MIN_POWER, this.power - POWER_PER_SECOND * seconds);
    }
  }

  private moveBalls(deltaMs: number): void {
    const scale = deltaMs / 16.67;
    for (const ball of this.balls) {
      if (ball.pocketed) continue;
      ball.x += ball.vx * scale;
      ball.y += ball.vy * scale;
    }
  }

  private resolveCushions(): void {
    const table = this.playBounds;
    const left = table.x + POOL_BALL_RADIUS;
    const right = table.x + table.width - POOL_BALL_RADIUS;
    const top = table.y + POOL_BALL_RADIUS;
    const bottom = table.y + table.height - POOL_BALL_RADIUS;
    for (const ball of this.balls) {
      if (ball.pocketed) continue;
      if (ball.x < left) {
        ball.x = left;
        ball.vx = Math.abs(ball.vx) * CUSHION_RESTITUTION;
        this.onCushionHit(Math.abs(ball.vx));
      } else if (ball.x > right) {
        ball.x = right;
        ball.vx = -Math.abs(ball.vx) * CUSHION_RESTITUTION;
        this.onCushionHit(Math.abs(ball.vx));
      }
      if (ball.y < top) {
        ball.y = top;
        ball.vy = Math.abs(ball.vy) * CUSHION_RESTITUTION;
        this.onCushionHit(Math.abs(ball.vy));
      } else if (ball.y > bottom) {
        ball.y = bottom;
        ball.vy = -Math.abs(ball.vy) * CUSHION_RESTITUTION;
        this.onCushionHit(Math.abs(ball.vy));
      }
    }
  }

  private onCushionHit(impactSpeed: number): void {
    if (impactSpeed < CUSHION_MIN_SPEED) return;
    this.queueSound('pool.cushion', 0.1 + 0.35 * Math.min(1, impactSpeed / POOL_SHOT_SPEED));
  }

  private resolveBallCollisions(): void {
    for (let i = 0; i < this.balls.length; i++) {
      const a = this.balls[i];
      if (a.pocketed) continue;
      for (let j = i + 1; j < this.balls.length; j++) {
        const b = this.balls[j];
        if (b.pocketed) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distanceSquared = dx * dx + dy * dy;
        if (distanceSquared <= 0 || distanceSquared >= BALL_DIAMETER * BALL_DIAMETER) continue;

        const distance = Math.sqrt(distanceSquared);
        const nx = dx / distance;
        const ny = dy / distance;
        const overlap = BALL_DIAMETER - distance;
        a.x -= nx * overlap * 0.5;
        a.y -= ny * overlap * 0.5;
        b.x += nx * overlap * 0.5;
        b.y += ny * overlap * 0.5;

        const relativeVelocityX = b.vx - a.vx;
        const relativeVelocityY = b.vy - a.vy;
        const velocityAlongNormal = relativeVelocityX * nx + relativeVelocityY * ny;
        if (velocityAlongNormal > 0) continue;

        const impulse = -(1 + BALL_RESTITUTION) * velocityAlongNormal / 2;
        a.vx -= impulse * nx;
        a.vy -= impulse * ny;
        b.vx += impulse * nx;
        b.vy += impulse * ny;
        if (impulse > CLACK_MIN_IMPULSE) {
          this.queueSound('pool.clack', 0.15 + 0.55 * Math.min(1, impulse / POOL_SHOT_SPEED));
        }
      }
    }
  }

  private resolvePockets(): void {
    for (const ball of this.balls) {
      if (ball.pocketed) continue;
      for (const pocket of this.pockets) {
        const dx = ball.x - pocket.x;
        const dy = ball.y - pocket.y;
        if (dx * dx + dy * dy < pocket.radius * pocket.radius) {
          this.pocketBall(ball);
          break;
        }
      }
    }
  }

  private pocketBall(ball: PoolBallSnapshot): void {
    const table = this.playBounds;
    ball.vx = 0;
    ball.vy = 0;
    if (ball.id === 0) {
      // Scratch: respawn the cue ball and take back some points.
      this.score = Math.max(0, this.score - SCRATCH_PENALTY);
      this.pushEvent('scratch', SCRATCH_PENALTY, 0, ball.x, ball.y);
      this.queueSound('pool.scratch', 0.6);
      ball.x = table.x + table.width * 0.25;
      ball.y = table.y + table.height / 2;
      return;
    }
    ball.pocketed = true;
    this.pocketedCount++;
    // Each extra pot in the same shot is worth more: +100, +200, +300...
    this.pottedThisShot++;
    const points = POINTS_PER_POT * this.pottedThisShot;
    this.score += points;
    this.pushEvent('pot', points, this.pottedThisShot, ball.x, ball.y);
    this.queueSound('pool.pocket', 0.55);
    if (this.pocketedCount === POOL_BALL_COUNT - 1) {
      this.score += TABLE_CLEAR_BONUS;
      this.pushEvent('tableClear', TABLE_CLEAR_BONUS, 0, table.x + table.width / 2, table.y + table.height / 2);
      this.queueSound('pool.clear', 0.8);
    }
  }

  private applyFriction(deltaMs: number): void {
    const friction = Math.pow(FRICTION_PER_SECOND, deltaMs / 16.67);
    for (const ball of this.balls) {
      if (ball.pocketed) continue;
      ball.vx *= friction;
      ball.vy *= friction;
      if (Math.abs(ball.vx) + Math.abs(ball.vy) < STOP_SPEED / 60) {
        ball.vx = 0;
        ball.vy = 0;
      }
    }
  }

  /** Loudest volume wins per key per tick; entries are reused, not allocated. */
  private queueSound(key: string, volume: number): void {
    for (let i = 0; i < this.soundEventCount; i++) {
      const event = this.soundEvents[i];
      if (event.key === key) {
        if (volume > event.volume) {
          event.volume = volume;
        }
        return;
      }
    }
    if (this.soundEventCount >= SOUND_EVENT_CAPACITY) return;
    const event = this.soundEvents[this.soundEventCount];
    event.key = key;
    event.volume = volume;
    this.soundEventCount++;
  }

  private pushEvent(kind: PoolGameEventKind, points: number, combo: number, x: number, y: number): void {
    if (this.eventCount >= EVENT_CAPACITY) return;
    const event = this.events[this.eventCount];
    event.kind = kind;
    event.points = points;
    event.combo = combo;
    event.x = x;
    event.y = y;
    this.eventCount++;
  }

  private updateSnapshot(): PoolSnapshot {
    const snapshot = this.snapshot;
    snapshot.aimAngle = this.aimAngle;
    snapshot.power = this.power;
    snapshot.score = this.score;
    snapshot.pocketedCount = this.pocketedCount;
    snapshot.shotCount = this.shotCount;
    snapshot.isTableSettled = this.isTableSettled();
    snapshot.isWon = this.pocketedCount === POOL_BALL_COUNT - 1;
    snapshot.soundEventCount = this.soundEventCount;
    snapshot.eventCount = this.eventCount;
    return snapshot;
  }

  private createPockets(table: PoolRect): PoolPocket[] {
    // Centers sit on the felt edge so cushion-clamped balls (center inset by
    // POOL_BALL_RADIUS) can still reach the capture circle; the art holes are
    // only a few px further out, which reads the same on screen.
    const radius = 31;
    return [
      { x: table.x, y: table.y, radius },
      { x: table.x + table.width / 2, y: table.y, radius: radius - 2 },
      { x: table.x + table.width, y: table.y, radius },
      { x: table.x, y: table.y + table.height, radius },
      { x: table.x + table.width / 2, y: table.y + table.height, radius: radius - 2 },
      { x: table.x + table.width, y: table.y + table.height, radius },
    ];
  }
}
