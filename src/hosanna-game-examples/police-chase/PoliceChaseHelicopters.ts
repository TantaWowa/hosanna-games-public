export interface HelicopterSnapshot {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  angleDeg: number;
  isActive: boolean;
  respawnMs: number;
}

const HELI_SIZE = 56;
const POOL_SIZE = 3;
const FLY_SPEED = 250;
const ORBIT_RADIUS = 170;
const ORBIT_RADIANS_PER_MS = 0.0006;
const ORBIT_PHASE_STEP = Math.PI * 2 / POOL_SIZE;
const RESPAWN_MS = 9000;
/** Choppers enter high above the city corners so they sweep in visibly. */
const ENTRY_POINTS = [
  { x: 200, y: 200 },
  { x: 5900, y: 200 },
  { x: 200, y: 4400 },
];

interface HelicopterUnit extends HelicopterSnapshot {
  entryIndex: number;
}

/**
 * Police helicopters: fixed pool, terrain-blind orbit-chase around the last
 * known player position. They never ram — their job is to keep eyes on the
 * getaway car (the game counts an active chopper as line-of-sight), so smoke
 * or downing them with a missile is the only way to break pursuit at high
 * heat.
 */
export class HelicopterSquadron {
  readonly units: HelicopterUnit[] = [];

  constructor() {
    for (let i = 0; i < POOL_SIZE; i++) {
      this.units.push({
        id: `heli-${i + 1}`,
        x: ENTRY_POINTS[i].x,
        y: ENTRY_POINTS[i].y,
        width: HELI_SIZE,
        height: HELI_SIZE,
        angleDeg: 0,
        isActive: false,
        respawnMs: 0,
        entryIndex: i,
      });
    }
  }

  reset(): void {
    for (let i = 0; i < this.units.length; i++) {
      const unit = this.units[i];
      unit.x = ENTRY_POINTS[unit.entryIndex].x;
      unit.y = ENTRY_POINTS[unit.entryIndex].y;
      unit.angleDeg = 0;
      unit.isActive = false;
      unit.respawnMs = 0;
    }
  }

  setActiveCount(count: number): void {
    let active = 0;
    for (let i = 0; i < this.units.length; i++) {
      const unit = this.units[i];
      if (unit.isActive) {
        active++;
        continue;
      }
      if (active < count && unit.respawnMs <= 0) {
        unit.x = ENTRY_POINTS[unit.entryIndex].x;
        unit.y = ENTRY_POINTS[unit.entryIndex].y;
        unit.isActive = true;
        active++;
      }
    }
  }

  /** @hotPath — orbit steering over a fixed pool; must not allocate. */
  update(dt: number, stepMs: number, targetX: number, targetY: number, elapsedMs: number): void {
    for (let i = 0; i < this.units.length; i++) {
      const unit = this.units[i];
      if (!unit.isActive) {
        unit.respawnMs = Math.max(0, unit.respawnMs - stepMs);
        continue;
      }
      const orbitAngle = elapsedMs * ORBIT_RADIANS_PER_MS + i * ORBIT_PHASE_STEP;
      const hoverX = targetX + Math.cos(orbitAngle) * ORBIT_RADIUS;
      const hoverY = targetY + Math.sin(orbitAngle) * ORBIT_RADIUS;
      const centerX = unit.x + unit.width / 2;
      const centerY = unit.y + unit.height / 2;
      const dx = hoverX - centerX;
      const dy = hoverY - centerY;
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance < 8) {
        continue;
      }
      const angle = Math.atan2(dy, dx);
      unit.angleDeg = ((angle * 180 / Math.PI) % 360 + 360) % 360;
      const travel = Math.min(distance, FLY_SPEED * dt);
      unit.x += Math.cos(angle) * travel;
      unit.y += Math.sin(angle) * travel;
    }
  }

  /** Missile hit: choppers go down in one shot. Returns true if downed. */
  shootDown(unit: HelicopterSnapshot): boolean {
    if (!unit.isActive) {
      return false;
    }
    unit.isActive = false;
    unit.respawnMs = RESPAWN_MS;
    return true;
  }

  hasActiveWithin(x: number, y: number, radius: number): boolean {
    for (let i = 0; i < this.units.length; i++) {
      const unit = this.units[i];
      if (!unit.isActive) {
        continue;
      }
      const dx = unit.x + unit.width / 2 - x;
      const dy = unit.y + unit.height / 2 - y;
      if (dx * dx + dy * dy <= radius * radius) {
        return true;
      }
    }
    return false;
  }
}
