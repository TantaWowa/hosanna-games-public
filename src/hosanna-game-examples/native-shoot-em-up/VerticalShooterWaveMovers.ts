import type { VerticalShooterWaveDef } from './VerticalShooterWaveDefs';
import { WAVE_FORMATION_RING } from './VerticalShooterWaveDefs';

const TWO_PI = Math.PI * 2;

export interface VerticalShooterWaveEnemyState {
  index: number;
  active: boolean;
  waveSlot: number;
  spawnIndex: number;
  variant: number;
  health: number;
  maxHealth: number;
  worldX: number;
  worldY: number;
  originX: number;
  originY: number;
  dirX: number;
  ageMs: number;
  phase: number;
  vx: number;
  vy: number;
}

export interface VerticalShooterWaveMoverContext {
  cameraY: number;
  viewWorldHeight: number;
  worldWidth: number;
  shipX: number;
  shipY: number;
}

export interface VerticalShooterWaveMover {
  /** Advance one enemy by dtSec. Mutates worldX/worldY (and phase/vx/vy). */
  update(enemy: VerticalShooterWaveEnemyState, def: VerticalShooterWaveDef, dtSec: number, ctx: VerticalShooterWaveMoverContext): void;
}

class WaveLinearMover implements VerticalShooterWaveMover {
  update(enemy: VerticalShooterWaveEnemyState, def: VerticalShooterWaveDef, dtSec: number, _ctx: VerticalShooterWaveMoverContext): void {
    enemy.ageMs += dtSec * 1000;
    const t = enemy.ageMs / 1000;
    const headingRad = def.headingDeg * Math.PI / 180;
    const hx = Math.cos(headingRad) * enemy.dirX;
    const hy = Math.sin(headingRad);
    enemy.worldX = enemy.originX + hx * def.speed * t;
    enemy.worldY = enemy.originY + hy * def.speed * t;
  }
}

class WaveSineMover implements VerticalShooterWaveMover {
  update(enemy: VerticalShooterWaveEnemyState, def: VerticalShooterWaveDef, dtSec: number, _ctx: VerticalShooterWaveMoverContext): void {
    enemy.ageMs += dtSec * 1000;
    const t = enemy.ageMs / 1000;
    const headingRad = def.headingDeg * Math.PI / 180;
    const hx = Math.cos(headingRad) * enemy.dirX;
    const hy = Math.sin(headingRad);
    const off = def.amplitude * Math.sin(TWO_PI * def.frequencyHz * t + enemy.spawnIndex * 0.6);
    enemy.worldX = enemy.originX + hx * def.speed * t + off * -hy;
    enemy.worldY = enemy.originY + hy * def.speed * t + off * hx;
  }
}

class WaveArcMover implements VerticalShooterWaveMover {
  update(enemy: VerticalShooterWaveEnemyState, def: VerticalShooterWaveDef, dtSec: number, _ctx: VerticalShooterWaveMoverContext): void {
    enemy.ageMs += dtSec * 1000;
    const t = enemy.ageMs / 1000;
    const omega = def.speed / def.amplitude;
    const arcEnd = 0.55 * Math.PI;
    const rawTheta = omega * t;
    const theta = Math.min(rawTheta, arcEnd);
    enemy.worldX = enemy.originX + enemy.dirX * def.amplitude * Math.sin(theta);
    enemy.worldY = enemy.originY + def.amplitude * (1 - Math.cos(theta));
    if (rawTheta > arcEnd) {
      const tail = t - arcEnd / omega;
      enemy.worldX += enemy.dirX * def.speed * Math.cos(arcEnd) * tail;
      enemy.worldY += def.speed * Math.sin(arcEnd) * tail;
    }
  }
}

class WaveLoopMover implements VerticalShooterWaveMover {
  update(enemy: VerticalShooterWaveEnemyState, def: VerticalShooterWaveDef, dtSec: number, _ctx: VerticalShooterWaveMoverContext): void {
    enemy.ageMs += dtSec * 1000;
    const t = enemy.ageMs / 1000;
    const omega = def.speed / def.amplitude;
    if (def.formationId === WAVE_FORMATION_RING) {
      const cx = enemy.originX;
      const cy = enemy.originY + def.speed * 0.35 * t;
      const slotAngle = enemy.spawnIndex * TWO_PI / def.count;
      const a = slotAngle + omega * t;
      enemy.worldX = cx + def.amplitude * Math.cos(a);
      enemy.worldY = cy + def.amplitude * Math.sin(a);
      return;
    }
    const pre = def.holdMs / 1000;
    if (t <= pre) {
      enemy.worldX = enemy.originX;
      enemy.worldY = enemy.originY + def.speed * t;
      return;
    }
    const loopT = t - pre;
    const loopDuration = TWO_PI / omega;
    const cx = enemy.originX - enemy.dirX * def.amplitude;
    const cy = enemy.originY + def.speed * pre;
    if (loopT <= loopDuration) {
      const a = omega * loopT;
      enemy.worldX = cx + enemy.dirX * def.amplitude * Math.cos(a);
      enemy.worldY = cy + def.amplitude * Math.sin(a);
      return;
    }
    enemy.worldX = enemy.originX;
    enemy.worldY = cy + def.speed * (loopT - loopDuration);
  }
}

class WaveDiveMover implements VerticalShooterWaveMover {
  update(enemy: VerticalShooterWaveEnemyState, def: VerticalShooterWaveDef, dtSec: number, ctx: VerticalShooterWaveMoverContext): void {
    enemy.ageMs += dtSec * 1000;
    if (enemy.phase === 0 && enemy.ageMs < def.holdMs) {
      enemy.worldY = enemy.originY + def.speed * 0.4 * (enemy.ageMs / 1000);
      enemy.worldX = enemy.originX;
      return;
    }
    if (enemy.phase === 0) {
      enemy.worldY = enemy.originY + def.speed * 0.4 * (def.holdMs / 1000);
      enemy.worldX = enemy.originX;
      const dx = ctx.shipX - enemy.worldX;
      const dy = ctx.shipY - enemy.worldY;
      const len = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      enemy.vx = dx / len * def.speed * 1.8;
      enemy.vy = dy / len * def.speed * 1.8;
      enemy.phase = 1;
    }
    enemy.worldX += enemy.vx * dtSec;
    enemy.worldY += enemy.vy * dtSec;
  }
}

class WaveHoldMover implements VerticalShooterWaveMover {
  update(enemy: VerticalShooterWaveEnemyState, def: VerticalShooterWaveDef, dtSec: number, ctx: VerticalShooterWaveMoverContext): void {
    enemy.ageMs += dtSec * 1000;
    const tx = enemy.originX;
    const ty = ctx.cameraY + ctx.viewWorldHeight * 0.25 + enemy.vy;
    if (enemy.phase === 0) {
      const dx = tx - enemy.worldX;
      const dy = ty - enemy.worldY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= 8) {
        enemy.worldX = tx;
        enemy.worldY = ty;
        enemy.phase = 1;
        enemy.ageMs = 0;
        return;
      }
      const moveStep = Math.min(def.speed * dtSec, dist);
      const len = Math.max(1, dist);
      enemy.worldX += dx / len * moveStep;
      enemy.worldY += dy / len * moveStep;
      if (Math.sqrt((tx - enemy.worldX) * (tx - enemy.worldX) + (ty - enemy.worldY) * (ty - enemy.worldY)) <= 8) {
        enemy.worldX = tx;
        enemy.worldY = ty;
        enemy.phase = 1;
        enemy.ageMs = 0;
      }
      return;
    }
    if (enemy.phase === 1) {
      enemy.worldX = tx;
      enemy.worldY = ty;
      if (enemy.ageMs >= def.holdMs) {
        enemy.phase = 2;
      }
      return;
    }
    enemy.worldY -= def.speed * 1.5 * dtSec;
  }
}

class WaveDashPauseMover implements VerticalShooterWaveMover {
  update(enemy: VerticalShooterWaveEnemyState, def: VerticalShooterWaveDef, dtSec: number, _ctx: VerticalShooterWaveMoverContext): void {
    enemy.ageMs += dtSec * 1000;
    const t = enemy.ageMs / 1000;
    const cycle = 1 / def.frequencyHz;
    const dash = cycle * 0.5;
    const tp = t + (enemy.spawnIndex % 2) * cycle * 0.5;
    const cycles = Math.floor(tp / cycle);
    const cycleStart = cycles * cycle;
    const tau = cycles * dash + Math.min(tp - cycleStart, dash);
    const effectiveT = tau * 2;
    const headingRad = def.headingDeg * Math.PI / 180;
    const hx = Math.cos(headingRad) * enemy.dirX;
    const hy = Math.sin(headingRad);
    enemy.worldX = enemy.originX + hx * def.speed * effectiveT;
    enemy.worldY = enemy.originY + hy * def.speed * effectiveT;
  }
}

export const VERTICAL_SHOOTER_WAVE_MOVERS: VerticalShooterWaveMover[] = [
  new WaveLinearMover(),
  new WaveSineMover(),
  new WaveArcMover(),
  new WaveLoopMover(),
  new WaveDiveMover(),
  new WaveHoldMover(),
  new WaveDashPauseMover(),
];
