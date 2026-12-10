import { Hs2dFocusZoomCamera } from '@hs-src/hosanna-game/hosanna2d/Hs2dFocusZoomCamera';
import type { SwingTennisSnapshot } from './SwingTennisGame';
import type { TennisCourtView } from './TennisCourtView';

/** Extra zoom over full-court fit while a rally is live. */
const RALLY_ZOOM = 1.3;
/** How much a high lob pulls the camera back out (fraction at max height). */
const LOB_PULL_BACK = 0.4;
const LOB_HEIGHT_RANGE = 1000;
/** Fast shots pull back too, so drives read across the whole court. */
const SPEED_PULL_BACK = 0.26;
const SPEED_RANGE = 1500;
/** Exponential smoothing rates, per second. */
const FOLLOW_RATE = 3.4;
const ZOOM_RATE = 2.6;
/** Rally focus blends the ball toward mid-court so edges never dominate. */
const FOCUS_BALL_WEIGHT_X = 0.7;
const FOCUS_BALL_WEIGHT_Y = 0.72;

/**
 * Drama camera for swing tennis: frames the whole court between points, then
 * eases in and tracks the ball during rallies, pulling back for lobs. Wraps
 * Hs2dFocusZoomCamera, so x/y are the world-space viewport top-left and zoom
 * is the world-to-screen multiplier (screenX = (worldX - x) * zoom).
 */
export class TennisCameraRig {
  private readonly camera: Hs2dFocusZoomCamera;
  private readonly fitZoom: number;
  private focusX: number;
  private focusY: number;
  private zoomLevel: number;

  constructor(screenWidth: number, screenHeight: number, worldWidth: number, worldHeight: number) {
    this.fitZoom = Math.min(screenWidth / worldWidth, screenHeight / worldHeight);
    this.camera = new Hs2dFocusZoomCamera({
      screenWidth,
      screenHeight,
      worldWidth,
      worldHeight,
      minZoom: this.fitZoom,
      maxZoom: this.fitZoom * 2.2,
      zoom: this.fitZoom,
    });
    this.focusX = worldWidth / 2;
    this.focusY = worldHeight / 2;
    this.zoomLevel = this.fitZoom;
    this.camera.focus(this.focusX, this.focusY);
  }

  get x(): number {
    return this.camera.x;
  }

  get y(): number {
    return this.camera.y;
  }

  get zoom(): number {
    return this.camera.zoom;
  }

  /** @hotPath — per-frame follow/zoom; must not allocate (C2). */
  update(deltaMs: number, snapshot: SwingTennisSnapshot, view: TennisCourtView): void {
    const ball = snapshot.ball;
    const rallying = ball.vx !== 0 || ball.vy !== 0;
    let targetX = view.worldWidth / 2;
    let targetY = view.worldHeight / 2;
    let targetZoom = this.fitZoom;
    if (rallying) {
      const lobFactor = Math.min(ball.z / LOB_HEIGHT_RANGE, 1);
      const speed = Math.abs(ball.vx) + Math.abs(ball.vy);
      const speedFactor = Math.min(speed / SPEED_RANGE, 1);
      targetZoom = this.fitZoom * RALLY_ZOOM * (1 - LOB_PULL_BACK * lobFactor) * (1 - SPEED_PULL_BACK * speedFactor);
      if (targetZoom < this.fitZoom) {
        targetZoom = this.fitZoom;
      }
      const projBallX = view.projectX(ball.x, ball.y);
      targetX = projBallX * FOCUS_BALL_WEIGHT_X + view.centerX * (1 - FOCUS_BALL_WEIGHT_X);
      targetY = ball.y * FOCUS_BALL_WEIGHT_Y + (view.worldHeight / 2) * (1 - FOCUS_BALL_WEIGHT_Y);
    }
    const dt = deltaMs / 1000;
    const followBlend = 1 - Math.exp(-FOLLOW_RATE * dt);
    const zoomBlend = 1 - Math.exp(-ZOOM_RATE * dt);
    this.focusX += (targetX - this.focusX) * followBlend;
    this.focusY += (targetY - this.focusY) * followBlend;
    this.zoomLevel += (targetZoom - this.zoomLevel) * zoomBlend;
    this.camera.setZoom(this.zoomLevel);
    this.camera.focus(this.focusX, this.focusY);
  }
}
