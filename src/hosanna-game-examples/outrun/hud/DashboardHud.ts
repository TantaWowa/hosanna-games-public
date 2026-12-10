import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import type { GameDrawHelpers, GameRect } from '../../GameDrawHelpers';
import type { OutrunSnapshot } from '../OutrunGame';
import { SpeedGauge } from './SpeedGauge';
import { StageGauge } from './StageGauge';
import { TurboLamp } from './TurboLamp';

// World-space (1920x1080) layout for the cockpit instrument cluster. The left
// slot (speed over turbo) and right slot (stage) sit on the flat dashboard
// surface outboard of the steering wheel (wheel spans world x 650..1270), over
// the painted display recesses in the cockpit art.
const SPEED_LAYOUT: GameRect = { x: 64, y: 872, width: 320, height: 108 };
const TURBO_LAYOUT: GameRect = { x: 64, y: 988, width: 320, height: 56 };
const STAGE_LAYOUT: GameRect = { x: 1536, y: 872, width: 320, height: 172 };

/**
 * The cockpit dashboard HUD: composes the speed, turbo, and stage widgets into
 * one renderable the controller drives with a single call. Widgets are built
 * once (fonts + screen-space layout baked from `scale`) and rendered by direct
 * method dispatch each frame — no per-frame allocation, no callbacks.
 */
export class DashboardHud {
  private readonly speed: SpeedGauge;
  private readonly turbo: TurboLamp;
  private readonly stage: StageGauge;

  constructor(draw: GameDrawHelpers, scale: number) {
    this.speed = new SpeedGauge(draw, SPEED_LAYOUT, scale);
    this.turbo = new TurboLamp(draw, TURBO_LAYOUT, scale);
    this.stage = new StageGauge(draw, STAGE_LAYOUT, scale);
  }

  /** Paints all dashboard widgets; returns the draw count for HUD stats. */
  render(screen: GameScreen, snapshot: OutrunSnapshot): number {
    this.speed.render(screen, snapshot);
    this.turbo.render(screen, snapshot);
    this.stage.render(screen, snapshot);
    return 3;
  }
}
