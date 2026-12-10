/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import type { GameDrawHelpers, GameRect } from '../../GameDrawHelpers';
import type { OutrunSnapshot } from '../OutrunGame';

/**
 * A dashboard HUD widget: a self-contained renderable that paints one cluster
 * of the cockpit instrument panel from an {@link OutrunSnapshot}.
 *
 * Widgets are plain classes with a single full-arity `render()` method — never
 * callbacks. On Roku that lowers to direct method dispatch with no closure
 * capture and no optional-member probing (the HS-1138 "classes over callbacks"
 * covenant the rest of this game follows).
 *
 * Layout is authored in world space (the game's 1920x1080 design grid) and
 * multiplied by the view `scale` ONCE at construction, so a widget lands on the
 * same painted instrument slot at any output resolution. Fonts are likewise
 * sized from `scale` up front — never per frame.
 */
export abstract class OutrunDashboardWidget {
  /** Screen-space rect (world layout * scale), precomputed at construction. */
  protected readonly x: number;
  protected readonly y: number;
  protected readonly width: number;
  protected readonly height: number;

  protected constructor(
    protected readonly draw: GameDrawHelpers,
    layout: GameRect,
    protected readonly scale: number,
  ) {
    this.x = Math.round(layout.x * scale);
    this.y = Math.round(layout.y * scale);
    this.width = Math.round(layout.width * scale);
    this.height = Math.round(layout.height * scale);
  }

  /** Paint this widget for the current frame's snapshot. */
  abstract render(screen: GameScreen, snapshot: OutrunSnapshot): void;

  /** World px sized to the view, floored to a legible minimum. */
  protected fontPx(worldSize: number, min: number): number {
    const px = Math.round(worldSize * this.scale);
    return px < min ? min : px;
  }

  /**
   * Recessed instrument-panel plate: a dark bezel, a face in `faceColor`, and a
   * thin top highlight — the look of the cockpit art's painted display slots.
   * `faceColor` is a parameter so a lit widget (e.g. the turbo lamp) can flash
   * its own face without a second primitive.
   */
  protected drawPlate(screen: GameScreen, faceColor: number): void {
    const s = this.scale;
    const inset = 3 * s;
    this.draw.rect(screen, this.x, this.y, this.width, this.height, 0x05070bdd);
    this.draw.rect(screen, this.x + inset, this.y + inset, this.width - inset * 2, this.height - inset * 2, faceColor);
    this.draw.rect(screen, this.x + inset, this.y + inset, this.width - inset * 2, Math.max(1, 2 * s), 0x46536833);
  }

  protected clamp01(value: number): number {
    return value < 0 ? 0 : value > 1 ? 1 : value;
  }
}
