import { PoliceChaseCity } from './PoliceChaseCity';

export interface ObjectiveSnapshot {
  x: number;
  y: number;
  label: string;
  radius: number;
}

const REACH_RADIUS = 110;
/** Coprime with the objective list length so every drop-off gets visited. */
const ADVANCE_STRIDE = 3;
const BASE_REWARD = 500;
const REWARD_PER_HEAT_STAR = 500;

/**
 * Rotating drop-off objectives: one live target at a time, far-flung cells
 * visited in a fixed shuffle. The game detects arrival and applies the
 * reward; this class only owns where to go next and what it pays.
 */
export class ObjectiveDirector {
  readonly snapshot: ObjectiveSnapshot = { x: 0, y: 0, label: 'DROP-OFF', radius: REACH_RADIUS };
  private index = 0;

  constructor(private readonly city: PoliceChaseCity) {
    this.applyIndex();
  }

  reset(): void {
    this.index = 0;
    this.applyIndex();
  }

  isReached(playerCenterX: number, playerCenterY: number): boolean {
    const dx = playerCenterX - this.snapshot.x;
    const dy = playerCenterY - this.snapshot.y;
    return dx * dx + dy * dy <= REACH_RADIUS * REACH_RADIUS;
  }

  /** Pays out the current drop-off and moves the marker on. */
  completeAndAdvance(heatStars: number): number {
    this.index = (this.index + ADVANCE_STRIDE) % this.city.objectiveCells.length;
    this.applyIndex();
    return BASE_REWARD + REWARD_PER_HEAT_STAR * heatStars;
  }

  private applyIndex(): void {
    const cell = this.city.objectiveCells[this.index];
    this.snapshot.x = cell.x * this.city.tileSize + this.city.tileSize / 2;
    this.snapshot.y = cell.y * this.city.tileSize + this.city.tileSize / 2;
  }
}
