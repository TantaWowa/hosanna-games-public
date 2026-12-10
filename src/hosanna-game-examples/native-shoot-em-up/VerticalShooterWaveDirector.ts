import { Hs2dLcg } from '@hs-src/hosanna-game/core';
import { getVerticalShooterEnemyVariant } from './VerticalShooterDefs';
import {
  getVerticalShooterWaveDef,
  WAVE_EDGE_BOTTOM_LEFT,
  WAVE_EDGE_BOTTOM_RIGHT,
  WAVE_EDGE_LEFT,
  WAVE_EDGE_RIGHT,
  WAVE_EDGE_TOP,
  WAVE_FORMATION_COLUMN,
  WAVE_FORMATION_DIAMOND,
  WAVE_FORMATION_ECHELON,
  WAVE_FORMATION_GRID,
  WAVE_FORMATION_INVERTED_VEE,
  WAVE_FORMATION_RING,
  WAVE_FORMATION_ROW,
  WAVE_FORMATION_SCATTER,
  WAVE_FORMATION_VEE,
  WAVE_MOVER_HOLD,
  type VerticalShooterWaveDef,
  type VerticalShooterWaveScheduleEntry,
} from './VerticalShooterWaveDefs';
import {
  VERTICAL_SHOOTER_WAVE_MOVERS,
  type VerticalShooterWaveEnemyState,
  type VerticalShooterWaveMoverContext,
} from './VerticalShooterWaveMovers';

export const VERTICAL_SHOOTER_WAVE_ENEMY_CAPACITY = 32;
const MAX_ACTIVE_WAVES = 4;
const WAVE_SPAWN_MARGIN = 140;
const WAVE_CULL_MARGIN = 260;
const WAVE_MAX_LIFETIME_MS = 30000;
const WAVE_SIDE_PAD = 160;

/** Implemented by VerticalShooterGameLogic (interface-class, no closures). */
export interface VerticalShooterWaveHost {
  onWaveCleared(def: VerticalShooterWaveDef, centerX: number, centerY: number): void;
}

interface ActiveWaveSlot {
  active: boolean;
  def: VerticalShooterWaveDef | undefined;
  spawnedCount: number;
  aliveCount: number;
  killedCount: number;
  culledCount: number;
  nextSpawnMs: number;
  anchorX: number;
  triggerCameraY: number;
}

export class VerticalShooterWaveDirector {
  private readonly enemyPool: VerticalShooterWaveEnemyState[] = [];
  private readonly slots: ActiveWaveSlot[] = [];
  private readonly lcg = new Hs2dLcg(1);
  private schedule: readonly VerticalShooterWaveScheduleEntry[] = [];
  private scheduleCursor = 0;
  private worldWidth = 0;
  /** Left edge of the navigable play band (walls sit outside it). Anchors and
   * SCATTER jitter clamp to [playInsetX, worldWidth - playInsetX] so formations
   * stay in the interior; side-edge spawns and culling still use worldWidth. */
  private playInsetX = 0;
  private viewWorldHeight = 720;
  private scrollStartCameraY = 0;

  constructor(private readonly host: VerticalShooterWaveHost) {
    for (let i = 0; i < VERTICAL_SHOOTER_WAVE_ENEMY_CAPACITY; i++) {
      this.enemyPool.push({
        index: i,
        active: false,
        waveSlot: -1,
        spawnIndex: 0,
        variant: 0,
        health: 0,
        maxHealth: 0,
        worldX: 0,
        worldY: 0,
        originX: 0,
        originY: 0,
        dirX: 1,
        ageMs: 0,
        phase: 0,
        vx: 0,
        vy: 0,
      });
    }
    for (let i = 0; i < MAX_ACTIVE_WAVES; i++) {
      this.slots.push({
        active: false,
        def: undefined,
        spawnedCount: 0,
        aliveCount: 0,
        killedCount: 0,
        culledCount: 0,
        nextSpawnMs: 0,
        anchorX: 0,
        triggerCameraY: 0,
      });
    }
  }

  get enemies(): readonly VerticalShooterWaveEnemyState[] {
    return this.enemyPool;
  }

  configure(worldWidth: number, viewWorldHeight: number, scrollStartCameraY: number, playInsetX = 0): void {
    this.worldWidth = worldWidth;
    this.playInsetX = playInsetX;
    this.viewWorldHeight = viewWorldHeight;
    this.scrollStartCameraY = scrollStartCameraY;
  }

  setSchedule(entries: readonly VerticalShooterWaveScheduleEntry[]): void {
    for (let i = 1; i < entries.length; i++) {
      if (entries[i].triggerFraction < entries[i - 1].triggerFraction) {
        throw new Error('Vertical shooter wave schedule must be sorted by triggerFraction');
      }
    }
    this.schedule = entries;
    this.scheduleCursor = 0;
  }

  update(deltaMs: number, ctx: VerticalShooterWaveMoverContext): void {
    this.triggerReadyWaves(ctx.cameraY);
    this.spawnReadyMembers(deltaMs, ctx);
    const dtSec = deltaMs / 1000;
    for (let i = 0; i < this.enemyPool.length; i++) {
      const enemy = this.enemyPool[i];
      if (!enemy.active) continue;
      const slot = this.slots[enemy.waveSlot];
      const def = slot?.def;
      if (!slot || !slot.active || !def) {
        enemy.active = false;
        enemy.waveSlot = -1;
        continue;
      }
      VERTICAL_SHOOTER_WAVE_MOVERS[def.moverId].update(enemy, def, dtSec, ctx);
    }
    this.cullEnemies(ctx);
  }

  notifyEnemyKilled(enemyIndex: number): void {
    const enemy = this.enemyPool[enemyIndex];
    if (!enemy) return;
    const slotIndex = enemy.waveSlot;
    const slot = this.slots[slotIndex];
    const def = slot?.def;
    if (!slot || !slot.active || !def) {
      enemy.active = false;
      enemy.waveSlot = -1;
      return;
    }
    const cx = enemy.worldX;
    const cy = enemy.worldY;
    enemy.active = false;
    enemy.waveSlot = -1;
    enemy.health = 0;
    slot.aliveCount = Math.max(0, slot.aliveCount - 1);
    slot.killedCount++;
    if (slot.spawnedCount === def.count && slot.aliveCount === 0) {
      if (slot.culledCount === 0) {
        this.host.onWaveCleared(def, cx, cy);
      }
      this.freeSlot(slotIndex);
    }
  }

  reset(): void {
    for (let i = 0; i < this.enemyPool.length; i++) {
      const enemy = this.enemyPool[i];
      enemy.active = false;
      enemy.waveSlot = -1;
      enemy.health = 0;
      enemy.ageMs = 0;
      enemy.phase = 0;
      enemy.vx = 0;
      enemy.vy = 0;
    }
    for (let i = 0; i < this.slots.length; i++) {
      this.freeSlot(i);
    }
    this.scheduleCursor = 0;
  }

  private triggerReadyWaves(cameraY: number): void {
    while (this.scheduleCursor < this.schedule.length) {
      const entry = this.schedule[this.scheduleCursor];
      const triggerCameraY = this.scrollStartCameraY * (1 - entry.triggerFraction);
      if (cameraY > triggerCameraY) {
        return;
      }
      const def = getVerticalShooterWaveDef(entry.waveId);
      if (!def) {
        this.scheduleCursor++;
        continue;
      }
      const slotIndex = this.findFreeSlot();
      if (slotIndex < 0 || this.countFreeEnemies() < def.count) {
        return;
      }
      const slot = this.slots[slotIndex];
      slot.active = true;
      slot.def = def;
      slot.spawnedCount = 0;
      slot.aliveCount = 0;
      slot.killedCount = 0;
      slot.culledCount = 0;
      slot.nextSpawnMs = 0;
      slot.anchorX = Math.min(Math.max(def.anchorFractionX * this.worldWidth, this.playInsetX + WAVE_SIDE_PAD), this.worldWidth - this.playInsetX - WAVE_SIDE_PAD);
      slot.triggerCameraY = triggerCameraY;
      this.lcg.reset(def.seed);
      this.scheduleCursor++;
    }
  }

  private spawnReadyMembers(deltaMs: number, ctx: VerticalShooterWaveMoverContext): void {
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      const def = slot.def;
      if (!slot.active || !def || slot.spawnedCount >= def.count) continue;
      slot.nextSpawnMs -= deltaMs;
      if (def.spawnStaggerMs === 0) {
        while (slot.spawnedCount < def.count) {
          this.spawnMember(i, ctx);
        }
        continue;
      }
      while (slot.nextSpawnMs <= 0 && slot.spawnedCount < def.count) {
        this.spawnMember(i, ctx);
        slot.nextSpawnMs += Math.max(1, def.spawnStaggerMs);
      }
    }
  }

  private spawnMember(slotIndex: number, ctx: VerticalShooterWaveMoverContext): void {
    const slot = this.slots[slotIndex];
    const def = slot.def as VerticalShooterWaveDef;
    const enemy = this.acquireEnemy();
    if (!enemy) return;
    const spawnIndex = slot.spawnedCount;
    const n = def.count;
    const c = (n - 1) / 2;
    let sx = 0;
    let sy = 0;
    if (def.formationId === WAVE_FORMATION_COLUMN) {
      sy = -spawnIndex * def.spacingPx;
    } else if (def.formationId === WAVE_FORMATION_ROW) {
      sx = (spawnIndex - c) * def.lateralPx;
    } else if (def.formationId === WAVE_FORMATION_VEE) {
      sx = (spawnIndex - c) * def.lateralPx;
      sy = -Math.abs(spawnIndex - c) * def.spacingPx;
    } else if (def.formationId === WAVE_FORMATION_INVERTED_VEE) {
      sx = (spawnIndex - c) * def.lateralPx;
      sy = -(c - Math.abs(spawnIndex - c)) * def.spacingPx;
    } else if (def.formationId === WAVE_FORMATION_ECHELON) {
      sx = (spawnIndex - c) * def.lateralPx;
      sy = -spawnIndex * def.spacingPx;
    } else if (def.formationId === WAVE_FORMATION_GRID) {
      const columns = Math.max(1, def.gridColumns);
      const col = spawnIndex % columns;
      const row = Math.floor(spawnIndex / columns);
      sx = (col - (columns - 1) / 2) * def.lateralPx;
      sy = -row * def.spacingPx;
    } else if (def.formationId === WAVE_FORMATION_DIAMOND) {
      if (spawnIndex === 1) {
        sy = -def.spacingPx;
      } else if (spawnIndex === 2) {
        sx = -def.lateralPx;
        sy = -def.spacingPx * 0.5;
      } else if (spawnIndex === 3) {
        sx = def.lateralPx;
        sy = -def.spacingPx * 0.5;
      } else if (spawnIndex === 4) {
        sy = -def.spacingPx * 2;
      }
    } else if (def.formationId === WAVE_FORMATION_RING) {
      sx = 0;
      sy = 0;
    } else if (def.formationId === WAVE_FORMATION_SCATTER) {
      sx = this.lcg.nextRange(-0.4, 0.4) * (this.worldWidth - 2 * this.playInsetX);
      sy = 0;
    }

    let dirX = def.spawnEdge === WAVE_EDGE_RIGHT || def.spawnEdge === WAVE_EDGE_BOTTOM_RIGHT ? -1 : 1;
    if (def.mirrorSplit && spawnIndex % 2 === 1) {
      dirX = -dirX;
    }

    let edge = def.spawnEdge;
    if (def.mirrorSplit && dirX === -1 && edge === WAVE_EDGE_LEFT) {
      edge = WAVE_EDGE_RIGHT;
    }
    let edgeX = slot.anchorX;
    const vwh = ctx.viewWorldHeight > 0 ? ctx.viewWorldHeight : this.viewWorldHeight;
    let edgeY = ctx.cameraY - WAVE_SPAWN_MARGIN;
    if (edge === WAVE_EDGE_LEFT) {
      edgeX = -WAVE_SPAWN_MARGIN;
      edgeY = ctx.cameraY + vwh * 0.30;
    } else if (edge === WAVE_EDGE_RIGHT) {
      edgeX = this.worldWidth + WAVE_SPAWN_MARGIN;
      edgeY = ctx.cameraY + vwh * 0.30;
    } else if (edge === WAVE_EDGE_BOTTOM_LEFT) {
      edgeX = -WAVE_SPAWN_MARGIN;
      edgeY = ctx.cameraY + vwh * 0.92;
    } else if (edge === WAVE_EDGE_BOTTOM_RIGHT) {
      edgeX = this.worldWidth + WAVE_SPAWN_MARGIN;
      edgeY = ctx.cameraY + vwh * 0.92;
    } else if (edge === WAVE_EDGE_TOP) {
      edgeX = slot.anchorX;
      edgeY = ctx.cameraY - WAVE_SPAWN_MARGIN;
    }

    if (edge === WAVE_EDGE_LEFT || edge === WAVE_EDGE_RIGHT) {
      enemy.originX = edgeX;
      enemy.originY = edgeY + sy;
    } else {
      const mirroredSx = sx * (def.mirrorSplit && dirX < 0 ? -1 : 1);
      enemy.originX = edgeX + mirroredSx;
      enemy.originY = edgeY + sy;
    }
    enemy.active = true;
    enemy.waveSlot = slotIndex;
    enemy.spawnIndex = spawnIndex;
    enemy.variant = spawnIndex === 0 && def.leadVariant >= 0 ? def.leadVariant : def.variant;
    const variant = getVerticalShooterEnemyVariant(enemy.variant);
    enemy.health = variant.maxHealth;
    enemy.maxHealth = variant.maxHealth;
    enemy.worldX = enemy.originX;
    enemy.worldY = enemy.originY;
    enemy.dirX = dirX;
    enemy.ageMs = 0;
    enemy.phase = 0;
    enemy.vx = 0;
    enemy.vy = def.moverId === WAVE_MOVER_HOLD ? sy : 0;
    slot.spawnedCount++;
    slot.aliveCount++;
  }

  private cullEnemies(ctx: VerticalShooterWaveMoverContext): void {
    for (let i = 0; i < this.enemyPool.length; i++) {
      const enemy = this.enemyPool[i];
      if (!enemy.active) continue;
      const slotIndex = enemy.waveSlot;
      const slot = this.slots[slotIndex];
      const def = slot?.def;
      if (!slot || !slot.active || !def) continue;
      if (
        enemy.worldY > ctx.cameraY + ctx.viewWorldHeight + WAVE_CULL_MARGIN
        || (enemy.worldY < ctx.cameraY - 2 * WAVE_CULL_MARGIN && enemy.ageMs > 4000)
        || enemy.worldX < -WAVE_CULL_MARGIN
        || enemy.worldX > this.worldWidth + WAVE_CULL_MARGIN
        || enemy.ageMs > WAVE_MAX_LIFETIME_MS
      ) {
        enemy.active = false;
        enemy.waveSlot = -1;
        slot.culledCount++;
        slot.aliveCount = Math.max(0, slot.aliveCount - 1);
        if (slot.spawnedCount === def.count && slot.aliveCount === 0) {
          this.freeSlot(slotIndex);
        }
      }
    }
  }

  private acquireEnemy(): VerticalShooterWaveEnemyState | undefined {
    for (let i = 0; i < this.enemyPool.length; i++) {
      if (!this.enemyPool[i].active) {
        return this.enemyPool[i];
      }
    }
    return undefined;
  }

  private countFreeEnemies(): number {
    let count = 0;
    for (let i = 0; i < this.enemyPool.length; i++) {
      if (!this.enemyPool[i].active) count++;
    }
    return count;
  }

  private findFreeSlot(): number {
    for (let i = 0; i < this.slots.length; i++) {
      if (!this.slots[i].active) return i;
    }
    return -1;
  }

  private freeSlot(slotIndex: number): void {
    const slot = this.slots[slotIndex];
    slot.active = false;
    slot.def = undefined;
    slot.spawnedCount = 0;
    slot.aliveCount = 0;
    slot.killedCount = 0;
    slot.culledCount = 0;
    slot.nextSpawnMs = 0;
    slot.anchorX = 0;
    slot.triggerCameraY = 0;
  }
}
