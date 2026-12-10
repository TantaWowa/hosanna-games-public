/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import type { TennisCameraRig } from './TennisCameraRig';
import type { TennisCourtView } from './TennisCourtView';

/** Pool size: two overlapping bursts' worth. */
const MAX_PARTICLES = 48;
const LIFE_MS = 620;
const GRAVITY = 1400;
/** Base particle square size in world units (scales with depth + zoom). */
const PARTICLE_SIZE = 9;

/**
 * Contact sparks for shot quality: a burst at the ball's impact point,
 * colored by the timing verdict (green for perfect, amber early, red late).
 * Presentation-only, so its own tiny LCG noise is fine. Pool is preallocated;
 * update/draw are zero-alloc (C2).
 */
export class TennisImpactParticles {
  private readonly x = new Array<number>(MAX_PARTICLES).fill(0);
  private readonly y = new Array<number>(MAX_PARTICLES).fill(0);
  private readonly z = new Array<number>(MAX_PARTICLES).fill(0);
  private readonly vx = new Array<number>(MAX_PARTICLES).fill(0);
  private readonly vy = new Array<number>(MAX_PARTICLES).fill(0);
  private readonly vz = new Array<number>(MAX_PARTICLES).fill(0);
  private readonly lifeMs = new Array<number>(MAX_PARTICLES).fill(0);
  private readonly colorRgb = new Array<number>(MAX_PARTICLES).fill(0xffffff);
  private noiseSeed = 7;

  /** Spray `count` sparks from a world-space contact point. */
  burst(worldX: number, worldY: number, worldZ: number, count: number, rgb: number): void {
    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
      if (this.lifeMs[i] > 0) {
        continue;
      }
      this.x[i] = worldX;
      this.y[i] = worldY;
      this.z[i] = Math.max(20, worldZ);
      this.vx[i] = this.nextNoise() * 260;
      this.vy[i] = this.nextNoise() * 130;
      this.vz[i] = 160 + Math.abs(this.nextNoise()) * 340;
      this.lifeMs[i] = LIFE_MS - Math.abs(this.nextNoise()) * 180;
      this.colorRgb[i] = rgb;
      spawned++;
    }
  }

  /** @hotPath */
  update(deltaMs: number): void {
    const dt = deltaMs / 1000;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.lifeMs[i] <= 0) {
        continue;
      }
      this.lifeMs[i] -= deltaMs;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
      this.z[i] += this.vz[i] * dt;
      this.vz[i] -= GRAVITY * dt;
      if (this.z[i] < 4) {
        this.z[i] = 4;
        this.vz[i] = Math.abs(this.vz[i]) * 0.4;
      }
    }
  }

  /** @hotPath — one rect per live particle. */
  draw(screen: GameScreen, view: TennisCourtView, camera: TennisCameraRig): void {
    const zoom = camera.zoom;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.lifeMs[i] <= 0) {
        continue;
      }
      const depthScale = view.scaleAt(this.y[i]);
      const fade = this.lifeMs[i] / LIFE_MS;
      const size = Math.max(2, PARTICLE_SIZE * depthScale * zoom * (0.5 + fade * 0.5));
      const screenX = (view.projectX(this.x[i], this.y[i]) - camera.x) * zoom - size / 2;
      const screenY = (this.y[i] - camera.y) * zoom - view.heightOffset(this.z[i], this.y[i]) * zoom - size / 2;
      const alpha = Math.round(235 * fade);
      screen.DrawRect(Math.round(screenX), Math.round(screenY), Math.round(size), Math.round(size), this.colorRgb[i] * 256 + alpha);
    }
  }

  private nextNoise(): number {
    this.noiseSeed = (this.noiseSeed * 48271) % 2147483647;
    return this.noiseSeed / 2147483647 * 2 - 1;
  }
}
