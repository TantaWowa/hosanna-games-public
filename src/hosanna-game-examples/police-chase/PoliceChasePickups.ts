import { PoliceChaseCity } from './PoliceChaseCity';

export type PoliceChasePickupKind = 'gun' | 'missile' | 'oil' | 'smoke' | 'cash' | 'loot' | 'wrench';

export interface PickupSnapshot {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  kind: PoliceChasePickupKind;
  isActive: boolean;
}

const PICKUP_SIZE = 36;
const POOL_SIZE = 24;
const RESPAWN_MS = 8000;
// Cash-heavy mix: looting is the score engine, weapons are the seasoning,
// loot bags are the jackpots.
const KIND_SEQUENCE: PoliceChasePickupKind[] = [
  'cash', 'gun', 'loot', 'missile', 'wrench', 'oil', 'cash', 'gun',
  'smoke', 'loot', 'missile', 'gun', 'wrench', 'cash', 'oil', 'smoke',
  'loot', 'cash', 'gun', 'missile', 'cash', 'wrench', 'loot', 'smoke',
];
// Coprime strides walk every spawn cell before reusing one.
const INITIAL_CELL_STRIDE = 7;
const RESPAWN_CELL_STRIDE = 11;

interface PickupUnit extends PickupSnapshot {
  cellIndex: number;
  respawnMs: number;
  kindIndex: number;
}

/**
 * Fixed pool of road pickups. Collection is detected by the game layer
 * (player overlap); this class owns placement and respawn rotation so the
 * streets never run dry and never allocate.
 */
export class PickupField {
  readonly units: PickupUnit[] = [];

  constructor(private readonly city: PoliceChaseCity) {
    for (let i = 0; i < POOL_SIZE; i++) {
      this.units.push(this.createUnit(i));
    }
  }

  reset(): void {
    for (let i = 0; i < this.units.length; i++) {
      const unit = this.units[i];
      unit.cellIndex = (i * INITIAL_CELL_STRIDE) % this.city.pickupCells.length;
      unit.kindIndex = i;
      unit.kind = KIND_SEQUENCE[unit.kindIndex % KIND_SEQUENCE.length];
      unit.respawnMs = 0;
      unit.isActive = true;
      this.placeAtCell(unit);
    }
  }

  update(stepMs: number): void {
    for (let i = 0; i < this.units.length; i++) {
      const unit = this.units[i];
      if (unit.isActive) {
        continue;
      }
      unit.respawnMs = Math.max(0, unit.respawnMs - stepMs);
      if (unit.respawnMs === 0) {
        unit.cellIndex = (unit.cellIndex + RESPAWN_CELL_STRIDE) % this.city.pickupCells.length;
        unit.kindIndex += POOL_SIZE;
        unit.kind = KIND_SEQUENCE[unit.kindIndex % KIND_SEQUENCE.length];
        unit.isActive = true;
        this.placeAtCell(unit);
      }
    }
  }

  collect(unit: PickupSnapshot): void {
    unit.isActive = false;
    (unit as PickupUnit).respawnMs = RESPAWN_MS;
  }

  private createUnit(index: number): PickupUnit {
    const unit: PickupUnit = {
      id: `pickup-${index + 1}`,
      x: 0,
      y: 0,
      width: PICKUP_SIZE,
      height: PICKUP_SIZE,
      kind: KIND_SEQUENCE[index % KIND_SEQUENCE.length],
      isActive: true,
      cellIndex: (index * INITIAL_CELL_STRIDE) % this.city.pickupCells.length,
      respawnMs: 0,
      kindIndex: index,
    };
    this.placeAtCell(unit);
    return unit;
  }

  private placeAtCell(unit: PickupUnit): void {
    const cell = this.city.pickupCells[unit.cellIndex];
    unit.x = cell.x * this.city.tileSize + (this.city.tileSize - PICKUP_SIZE) / 2;
    unit.y = cell.y * this.city.tileSize + (this.city.tileSize - PICKUP_SIZE) / 2;
  }
}
