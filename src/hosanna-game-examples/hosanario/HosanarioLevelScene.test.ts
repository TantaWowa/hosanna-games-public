import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const sourcePath = join(process.cwd(), 'src/hosanna-game-examples/hosanario/HosanarioLevelScene.ts');

describe('HosanarioLevelScene HUD diagnostics', () => {
  it('feeds a smoothed reusable target to the engine follow controller', () => {
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).toContain('private readonly cameraTarget = new HosanarioCameraTarget();');
    expect(source).toContain('this.cameraTarget.followTo(');
    expect(source.match(/this\.cameraTarget\.snapTo\(/g)).toHaveLength(2);
    expect(source).not.toContain('this.cameraTarget.x = snapshot.player.x');
  });

  it('prints render, camera, and target zoom in the status HUD', () => {
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).toContain("+ '  zoom ' + this.formatZoomScale(this.renderScale)");
    expect(source).toContain("+ '  cam ' + this.formatZoomScale(cameraScale)");
    expect(source).toContain("+ '  target ' + this.formatZoomScale(this.targetRenderScale)");
    expect(source).toContain("+ '  chunks ' + (this.terrainLayer?.getStats().movedTiles ?? 0)");
    expect(source).toContain('const cameraScale = this.activeCamera?.scale ?? this.renderScale;');
    expect(source).toContain('private formatZoomScale(scale: number): number');
  });

  it('does not clamp Hosanario zoom to the shooter camera envelope', () => {
    const source = readFileSync(sourcePath, 'utf8');

    // The wide debug envelope replaced the shooter's 0.85-1.0 clamp; the 0.1
    // floor is declared once and shared with the builder's auto tile heuristic.
    expect(source).not.toContain('MAX_RENDER_SCALE');
    expect(source).toContain('const MIN_RENDER_SCALE = 0.1;');
    expect(source).toContain('const HOSANARIO_DEBUG_ZOOM_CEILING = 32;');
    expect(source).toContain('maxScale: HOSANARIO_DEBUG_ZOOM_CEILING');
    expect(source).toContain('this.targetRenderScale = Math.min(HOSANARIO_DEBUG_ZOOM_CEILING, Math.max(MIN_RENDER_SCALE, this.targetRenderScale + this.zoomDirection * ZOOM_PER_SECOND * dt));');
  });

  it('sizes entity pools from placed level objects so zoom-out never caps rendering', () => {
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).toContain('private getEntityCapacity(objectType: string, minimum: number): number');
    expect(source).toContain("capacity: this.getEntityCapacity('coin', COIN_POOL_SIZE)");
    expect(source).toContain("capacity: this.getEntityCapacity('enemy', ENEMY_POOL_SIZE)");
    expect(source).toContain("capacity: this.getEntityCapacity('platform', PLATFORM_POOL_SIZE)");
    expect(source).toContain("capacity: this.getEntityCapacity('checkpoint', CHECKPOINT_POOL_SIZE)");
    expect(source).not.toContain('capacity: COIN_POOL_SIZE');
  });

  it('uses the engine surface-scale zoom path for dynamic Hs2d tiles and sprites', () => {
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).toContain('zoomScaleRatio: 1');
    expect(source).toContain('projectionScaleRatio: 0');
    expect(source).toContain('isScaleFromTopLeft: true');
    // Terrain mode is no longer hand-picked: declaring minScale lets the
    // builder's auto heuristic select cached chunk terrain.
    expect(source).not.toContain('tileLayerModes');
    expect(source).toContain('minScale: MIN_RENDER_SCALE');
    expect(source).toContain("tileLayerChunkSizes: { terrain: { width: 256, height: 256 } }");
  });
});
