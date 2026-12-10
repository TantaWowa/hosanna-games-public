import { PoliceChaseCity, PoliceChasePoint } from './PoliceChaseCity';

export const POLICE_STATE_PATROL = 0;
export const POLICE_STATE_PURSUIT = 1;
export const POLICE_STATE_RAM = 2;

export interface PoliceCarSnapshot {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  angleDeg: number;
  state: number;
  isActive: boolean;
  respawnMs: number;
  spinMs: number;
  hitPoints: number;
}

export interface PoliceCarControlInput {
  left: boolean;
  right: boolean;
  accelerate: boolean;
  brake: boolean;
}

const CAR_WIDTH = 44;
const CAR_HEIGHT = 34;
const PATROL_SPEED = 150;
const PURSUIT_BASE_SPEED = 330;
const PURSUIT_SPEED_PER_HEAT = 22;
const RAM_SPEED = 540;
const RAM_RANGE = 200;
const HIT_POINTS = 3;
const SPIN_DEGREES_PER_SECOND = 520;
const WAYPOINT_REACHED_DISTANCE = 30;
// Reinforcements roll in one at a time on this cadence rather than the whole
// wave popping in at once when heat rises. Peel-offs (heat dropping) use the
// same clock in reverse.
const SPAWN_INTERVAL_MS = 900;
const PLAYER_COP_ACCELERATION = 440;
const PLAYER_COP_BRAKING = 620;
const PLAYER_COP_DRAG = 190;
const PLAYER_COP_TOP_SPEED = 520;
const PLAYER_COP_REVERSE_SPEED = -180;
const PLAYER_COP_TURN_DEGREES_PER_SECOND = 190;

interface PoliceCarUnit extends PoliceCarSnapshot {
  patrolIndex: number;
  spawnIndex: number;
  ramCooldownMs: number;
}

/**
 * Fixed pool of pursuit cars. Owns movement, state transitions, and respawn;
 * the game layer owns every interaction with the player (damage, busted
 * checks, projectile hits) so this class stays a pure chase brain.
 */
export class PolicePursuitForce {
  readonly units: PoliceCarUnit[] = [];
  /** Where the force believes the player is; updated by the game on sight. */
  lastKnownX = 0;
  lastKnownY = 0;
  hasContact = false;
  /** Cars the current heat wants on the streets; the active count trickles
   * toward this rather than snapping to it. */
  private desiredCount = 0;
  private spawnTimerMs = 0;
  private controlledSpeed = 0;

  constructor(private readonly city: PoliceChaseCity) {
    for (let i = 0; i < city.policeSpawnCells.length; i++) {
      this.units.push(this.createUnit(i));
    }
  }

  reset(): void {
    for (let i = 0; i < this.units.length; i++) {
      const unit = this.units[i];
      const spawn = this.city.cellCenter(this.city.policeSpawnCells[unit.spawnIndex]);
      unit.x = spawn.x - CAR_WIDTH / 2;
      unit.y = spawn.y - CAR_HEIGHT / 2;
      unit.angleDeg = 0;
      unit.state = POLICE_STATE_PATROL;
      unit.isActive = false;
      unit.respawnMs = 0;
      unit.spinMs = 0;
      unit.hitPoints = HIT_POINTS;
      unit.patrolIndex = i % this.city.patrolLoopCells.length;
      unit.ramCooldownMs = 0;
    }
    this.hasContact = false;
    this.desiredCount = 0;
    this.spawnTimerMs = 0;
    this.controlledSpeed = 0;
  }

  /** How many cars the current heat level wants on the streets. The active
   * count eases toward this in {@link update}, one car per {@link SPAWN_INTERVAL_MS}. */
  setDesiredCount(count: number): void {
    this.desiredCount = count;
  }

  countActive(): number {
    let active = 0;
    for (let i = 0; i < this.units.length; i++) {
      if (this.units[i].isActive) {
        active++;
      }
    }
    return active;
  }

  update(dt: number, stepMs: number, heatStars: number, control?: PoliceCarControlInput): void {
    if (control) {
      this.ensureControlledUnitActive();
    }
    this.advanceSpawns(stepMs);
    for (let i = 0; i < this.units.length; i++) {
      const unit = this.units[i];
      unit.ramCooldownMs = Math.max(0, unit.ramCooldownMs - stepMs);
      if (!unit.isActive) {
        unit.respawnMs = Math.max(0, unit.respawnMs - stepMs);
        continue;
      }
      if (unit.spinMs > 0) {
        unit.spinMs = Math.max(0, unit.spinMs - stepMs);
        unit.angleDeg = normalizeAngle(unit.angleDeg + SPIN_DEGREES_PER_SECOND * dt);
        continue;
      }
      if (control && i === 0) {
        this.moveControlledUnit(unit, control, dt);
        continue;
      }
      this.updateUnitState(unit);
      this.moveUnit(unit, dt, heatStars);
    }
  }

  getControlledUnit(): PoliceCarSnapshot {
    return this.units[0];
  }

  /** Returns true when the hit wrecked the unit. */
  damageUnit(unit: PoliceCarSnapshot, amount: number, respawnDelayMs: number): boolean {
    unit.hitPoints -= amount;
    if (unit.hitPoints > 0) {
      return false;
    }
    unit.isActive = false;
    unit.respawnMs = respawnDelayMs;
    unit.hitPoints = HIT_POINTS;
    return true;
  }

  spinUnit(unit: PoliceCarSnapshot, durationMs: number): void {
    unit.spinMs = Math.max(unit.spinMs, durationMs);
  }

  countActiveWithin(x: number, y: number, radius: number): number {
    let count = 0;
    for (let i = 0; i < this.units.length; i++) {
      const unit = this.units[i];
      if (!unit.isActive) {
        continue;
      }
      const dx = unit.x + unit.width / 2 - x;
      const dy = unit.y + unit.height / 2 - y;
      if (dx * dx + dy * dy <= radius * radius) {
        count++;
      }
    }
    return count;
  }

  private createUnit(index: number): PoliceCarUnit {
    const spawn = this.city.cellCenter(this.city.policeSpawnCells[index]);
    return {
      id: `police-${index + 1}`,
      x: spawn.x - CAR_WIDTH / 2,
      y: spawn.y - CAR_HEIGHT / 2,
      width: CAR_WIDTH,
      height: CAR_HEIGHT,
      angleDeg: 0,
      state: POLICE_STATE_PATROL,
      isActive: false,
      respawnMs: 0,
      spinMs: 0,
      hitPoints: HIT_POINTS,
      patrolIndex: index % this.city.patrolLoopCells.length,
      spawnIndex: index,
      ramCooldownMs: 0,
    };
  }

  /** Trickle the active count toward the desired count: one car activated (or
   * peeled off) each interval, so a wave builds up instead of appearing whole. */
  private advanceSpawns(stepMs: number): void {
    this.spawnTimerMs -= stepMs;
    if (this.spawnTimerMs > 0) {
      return;
    }
    this.spawnTimerMs = SPAWN_INTERVAL_MS;
    const active = this.countActive();
    if (active < this.desiredCount) {
      for (let i = 0; i < this.units.length; i++) {
        const unit = this.units[i];
        if (!unit.isActive && unit.respawnMs <= 0) {
          this.activateUnit(unit);
          return;
        }
      }
    } else if (active > this.desiredCount) {
      for (let i = this.units.length - 1; i >= 0; i--) {
        const unit = this.units[i];
        if (unit.isActive) {
          unit.isActive = false;
          return;
        }
      }
    }
  }

  private activateUnit(unit: PoliceCarUnit): void {
    const spawn = this.city.cellCenter(this.city.policeSpawnCells[unit.spawnIndex]);
    unit.x = spawn.x - CAR_WIDTH / 2;
    unit.y = spawn.y - CAR_HEIGHT / 2;
    unit.isActive = true;
    unit.spinMs = 0;
    unit.hitPoints = HIT_POINTS;
    unit.state = this.hasContact ? POLICE_STATE_PURSUIT : POLICE_STATE_PATROL;
  }

  private ensureControlledUnitActive(): void {
    const unit = this.units[0];
    if (!unit.isActive) {
      this.activateUnit(unit);
      this.controlledSpeed = 0;
    }
    unit.respawnMs = 0;
  }

  private moveControlledUnit(unit: PoliceCarUnit, input: PoliceCarControlInput, dt: number): void {
    if (input.accelerate) {
      this.controlledSpeed = Math.min(PLAYER_COP_TOP_SPEED, this.controlledSpeed + PLAYER_COP_ACCELERATION * dt);
    } else if (input.brake) {
      this.controlledSpeed = Math.max(PLAYER_COP_REVERSE_SPEED, this.controlledSpeed - PLAYER_COP_BRAKING * dt);
    } else if (this.controlledSpeed > 0) {
      this.controlledSpeed = Math.max(0, this.controlledSpeed - PLAYER_COP_DRAG * dt);
    } else {
      this.controlledSpeed = Math.min(0, this.controlledSpeed + PLAYER_COP_DRAG * dt);
    }
    const turnScale = Math.min(1, Math.abs(this.controlledSpeed) / 120);
    const reverseSign = this.controlledSpeed < 0 ? -1 : 1;
    if (input.left) unit.angleDeg = normalizeAngle(unit.angleDeg - PLAYER_COP_TURN_DEGREES_PER_SECOND * turnScale * reverseSign * dt);
    if (input.right) unit.angleDeg = normalizeAngle(unit.angleDeg + PLAYER_COP_TURN_DEGREES_PER_SECOND * turnScale * reverseSign * dt);
    const radians = unit.angleDeg * Math.PI / 180;
    this.slideMove(unit, Math.cos(radians) * this.controlledSpeed * dt, Math.sin(radians) * this.controlledSpeed * dt);
    unit.state = POLICE_STATE_PURSUIT;
  }

  private updateUnitState(unit: PoliceCarUnit): void {
    if (!this.hasContact) {
      unit.state = POLICE_STATE_PATROL;
      return;
    }
    const centerX = unit.x + unit.width / 2;
    const centerY = unit.y + unit.height / 2;
    const dx = this.lastKnownX - centerX;
    const dy = this.lastKnownY - centerY;
    unit.state = dx * dx + dy * dy <= RAM_RANGE * RAM_RANGE && unit.ramCooldownMs <= 0
      ? POLICE_STATE_RAM
      : POLICE_STATE_PURSUIT;
  }

  private moveUnit(unit: PoliceCarUnit, dt: number, heatStars: number): void {
    let targetX: number;
    let targetY: number;
    let speed: number;
    if (unit.state === POLICE_STATE_PATROL) {
      const waypoint = this.city.patrolLoopCells[unit.patrolIndex % this.city.patrolLoopCells.length];
      targetX = waypoint.x * this.city.tileSize + this.city.tileSize / 2;
      targetY = waypoint.y * this.city.tileSize + this.city.tileSize / 2;
      speed = PATROL_SPEED;
    } else {
      targetX = this.lastKnownX;
      targetY = this.lastKnownY;
      speed = unit.state === POLICE_STATE_RAM
        ? RAM_SPEED
        : Math.min(520, PURSUIT_BASE_SPEED + heatStars * PURSUIT_SPEED_PER_HEAT);
    }
    const centerX = unit.x + unit.width / 2;
    const centerY = unit.y + unit.height / 2;
    const dx = targetX - centerX;
    const dy = targetY - centerY;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance < WAYPOINT_REACHED_DISTANCE) {
      if (unit.state === POLICE_STATE_PATROL) {
        unit.patrolIndex = (unit.patrolIndex + 1) % this.city.patrolLoopCells.length;
      }
      return;
    }
    const angle = Math.atan2(dy, dx);
    unit.angleDeg = normalizeAngle(angle * 180 / Math.PI);
    this.slideMove(unit, Math.cos(angle) * speed * dt, Math.sin(angle) * speed * dt);
  }

  /**
   * Axis-sliding move: try the full step, then each axis alone. Cheap grid
   * avoidance that hugs building corners instead of pathfinding around them.
   */
  private slideMove(unit: PoliceCarUnit, deltaX: number, deltaY: number): void {
    const halfWidth = unit.width / 2;
    const halfHeight = unit.height / 2;
    const centerY = unit.y + halfHeight;
    const centerX = unit.x + halfWidth;
    if (!this.city.isBlockingAtWorld(centerX + deltaX, centerY + deltaY)) {
      unit.x += deltaX;
      unit.y += deltaY;
      return;
    }
    if (!this.city.isBlockingAtWorld(centerX + deltaX, centerY)) {
      unit.x += deltaX;
      return;
    }
    if (!this.city.isBlockingAtWorld(centerX, centerY + deltaY)) {
      unit.y += deltaY;
      return;
    }
  }
}

export function normalizeAngle(angle: number): number {
  let normalized = angle % 360;
  if (normalized < 0) {
    normalized += 360;
  }
  return normalized;
}

export type { PoliceChasePoint };
