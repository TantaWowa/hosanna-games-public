/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { createGameFont } from '@hs-src/hosanna-game/core/GameFont';
import type { GameFont } from '@hs-src/hosanna-game/core/GameFont';
import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import type { GameDrawHelpers, GameRect } from '../../GameDrawHelpers';
import type { OutrunSnapshot } from '../OutrunGame';
import { OutrunDashboardWidget } from './OutrunDashboardWidget';

/** Big MPH readout on the left of the dashboard; the digits flash cyan while
 * turbo is engaged, matching the turbo lamp beside it. */
export class SpeedGauge extends OutrunDashboardWidget {
  private readonly valueFont: GameFont;
  private readonly captionFont: GameFont;

  constructor(draw: GameDrawHelpers, layout: GameRect, scale: number) {
    super(draw, layout, scale);
    this.valueFont = createGameFont(this.fontPx(76, 30), true);
    this.captionFont = createGameFont(this.fontPx(24, 12), true);
  }

  render(screen: GameScreen, snapshot: OutrunSnapshot): void {
    const s = this.scale;
    this.drawPlate(screen, 0x121722ee);
    // "SPEED" caption top-left inside the plate.
    this.draw.text(screen, 'SPEED', this.x + 18 * s, this.y + 12 * s, 0x7c8698ff, this.captionFont);
    // Big value, left-anchored; cyan while boosting.
    const valueColor = snapshot.isTurbo ? 0x2ee6ffff : 0xf2f6ffff;
    this.draw.text(screen, `${Math.round(snapshot.speed)}`, this.x + 16 * s, this.y + 34 * s, valueColor, this.valueFont);
    // "MPH" unit pinned bottom-right so it never collides with the number.
    this.draw.text(screen, 'MPH', this.x + this.width - 66 * s, this.y + this.height - 34 * s, 0x9aa4b6ff, this.captionFont);
  }
}
