import { describe, expect, it } from 'vitest';
import { Hs2dCamera } from '@hs-src/hosanna-game/camera/Hs2dCamera';
import { FollowCameraController } from '@hs-src/hosanna-game/hosanna2d/Hs2dCameraController';
import { HosanarioCameraTarget } from './HosanarioCameraTarget';

describe('HosanarioCameraTarget', () => {
  it('smooths equivalently when the same elapsed time is split across frames', () => {
    const oneFrame = new HosanarioCameraTarget();
    const tenFrames = new HosanarioCameraTarget();
    oneFrame.snapTo(10, 20);
    tenFrames.snapTo(10, 20);

    oneFrame.followTo(210, 120, 100);
    for (let i = 0; i < 10; i++) {
      tenFrames.followTo(210, 120, 10);
    }

    expect(tenFrames.x).toBeCloseTo(oneFrame.x, 10);
    expect(tenFrames.y).toBeCloseTo(oneFrame.y, 10);
  });

  it('snaps immediately for level start, restart, and respawn resets', () => {
    const target = new HosanarioCameraTarget();
    target.followTo(800, 600, 16);

    target.snapTo(144, 320);

    expect(target.x).toBe(144);
    expect(target.y).toBe(320);
  });

  it('retains FollowCameraController deadzone and world-bound behavior', () => {
    const target = new HosanarioCameraTarget();
    const camera = new Hs2dCamera({ x: 0, y: 0, viewportWidth: 100, viewportHeight: 100, scale: 1 });
    const controller = new FollowCameraController({
      target,
      deadzone: { left: 40, right: 60, top: 35, bottom: 65 },
      bounds: { width: 300, height: 200 },
    });

    target.snapTo(50, 50);
    controller.update(16, camera);
    expect({ x: camera.x, y: camera.y }).toEqual({ x: 0, y: 0 });

    target.snapTo(500, 500);
    controller.update(16, camera);
    expect({ x: camera.x, y: camera.y }).toEqual({ x: 200, y: 100 });
  });
});
