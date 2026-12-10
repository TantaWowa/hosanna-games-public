import { PoliceChaseCity } from './PoliceChaseCity';
import { normalizeAngle } from './PoliceChasePolice';

export interface TrafficCarSnapshot {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  angleDeg: number;
  /** Sprite-sheet row the controller draws this car with. */
  colorRow: number;
  isActive: boolean;
  stunnedMs: number;
}

const CAR_WIDTH = 42;
const CAR_HEIGHT = 32;
const DRIVE_SPEED = 92;
const CARS_PER_LOOP = 3;
const WAYPOINT_REACHED_DISTANCE = 26;
const TRAFFIC_COLOR_ROWS = [3, 4, 5];

interface TrafficCarUnit extends TrafficCarSnapshot {
  loopIndex: number;
  waypointIndex: number;
  /** Home corner on the loop; reset() restores it so cars stay spread out. */
  slot: number;
}

/**
 * Civilian cars circling fixed block loops. They never react to the chase —
 * they are moving obstacles; the game layer resolves every collision.
 */
export class TrafficFleet {
  readonly units: TrafficCarUnit[] = [];

  constructor(private readonly city: PoliceChaseCity) {
    for (let loop = 0; loop < city.trafficLoopCells.length; loop++) {
      for (let slot = 0; slot < CARS_PER_LOOP; slot++) {
        this.units.push(this.createUnit(loop, slot));
      }
    }
  }

  reset(): void {
    for (let i = 0; i < this.units.length; i++) {
      const unit = this.units[i];
      this.placeAtWaypoint(unit, unit.slot);
      unit.isActive = true;
      unit.stunnedMs = 0;
    }
  }

  update(dt: number, stepMs: number): void {
    for (let i = 0; i < this.units.length; i++) {
      const unit = this.units[i];
      if (!unit.isActive) {
        continue;
      }
      if (unit.stunnedMs > 0) {
        unit.stunnedMs = Math.max(0, unit.stunnedMs - stepMs);
        continue;
      }
      const loop = this.city.trafficLoopCells[unit.loopIndex];
      const waypoint = loop[unit.waypointIndex % loop.length];
      const targetX = waypoint.x * this.city.tileSize + this.city.tileSize / 2;
      const targetY = waypoint.y * this.city.tileSize + this.city.tileSize / 2;
      const centerX = unit.x + unit.width / 2;
      const centerY = unit.y + unit.height / 2;
      const dx = targetX - centerX;
      const dy = targetY - centerY;
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance < WAYPOINT_REACHED_DISTANCE) {
        unit.waypointIndex = (unit.waypointIndex + 1) % loop.length;
        continue;
      }
      const angle = Math.atan2(dy, dx);
      unit.angleDeg = normalizeAngle(angle * 180 / Math.PI);
      unit.x += Math.cos(angle) * DRIVE_SPEED * dt;
      unit.y += Math.sin(angle) * DRIVE_SPEED * dt;
    }
  }

  stun(unit: TrafficCarSnapshot, durationMs: number): void {
    unit.stunnedMs = Math.max(unit.stunnedMs, durationMs);
  }

  private createUnit(loopIndex: number, slot: number): TrafficCarUnit {
    const unit: TrafficCarUnit = {
      id: `traffic-${loopIndex + 1}-${slot + 1}`,
      x: 0,
      y: 0,
      width: CAR_WIDTH,
      height: CAR_HEIGHT,
      angleDeg: 0,
      colorRow: TRAFFIC_COLOR_ROWS[(loopIndex + slot) % TRAFFIC_COLOR_ROWS.length],
      isActive: true,
      stunnedMs: 0,
      loopIndex,
      waypointIndex: slot,
      slot,
    };
    this.placeAtWaypoint(unit, slot);
    return unit;
  }

  private placeAtWaypoint(unit: TrafficCarUnit, waypointIndex: number): void {
    const loop = this.city.trafficLoopCells[unit.loopIndex];
    const waypoint = loop[waypointIndex % loop.length];
    unit.x = waypoint.x * this.city.tileSize + this.city.tileSize / 2 - CAR_WIDTH / 2;
    unit.y = waypoint.y * this.city.tileSize + this.city.tileSize / 2 - CAR_HEIGHT / 2;
    unit.waypointIndex = (waypointIndex + 1) % loop.length;
  }
}
