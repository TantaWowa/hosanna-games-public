/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { createGameFont } from '@hs-src/hosanna-game/core/GameFont';
import type { GameFont } from '@hs-src/hosanna-game/core/GameFont';
import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import type { GameDrawHelpers, GameRect } from '../../GameDrawHelpers';
import type { OutrunSnapshot } from '../OutrunGame';
import { OutrunDashboardWidget } from './OutrunDashboardWidget';

const STAGE_COUNT = 5;

/** Stage status on the right of the dashboard: the "STAGE n/5" label over a
 * 5-segment progress bar with a live position marker. Same cyan fill and
 * marker language as the old top-center bar, re-homed into an instrument
 * plate. */
export class StageGauge extends OutrunDashboardWidget {
  private readonly labelFont: GameFont;

  constructor(draw: GameDrawHelpers, layout: GameRect, scale: number) {
    super(draw, layout, scale);
    this.labelFont = createGameFont(this.fontPx(30, 14), true);
  }

  render(screen: GameScreen, snapshot: OutrunSnapshot): void {
    const s = this.scale;
    this.drawPlate(screen, 0x121722ee);
    this.draw.text(screen, `STAGE ${snapshot.level}/5`, this.x + 20 * s, this.y + 14 * s, 0xf2f6ffff, this.labelFont);

    const pad = 20 * s;
    const barH = 30 * s;
    const barX = this.x + pad;
    const barW = this.width - pad * 2;
    const barY = this.y + this.height - pad - barH;
    const progress = this.clamp01(snapshot.progress);
    // Track well + track + cyan fill.
    this.draw.rect(screen, barX - 2 * s, barY - 2 * s, barW + 4 * s, barH + 4 * s, 0x05070bff);
    this.draw.rect(screen, barX, barY, barW, barH, 0x2c313cff);
    this.draw.rect(screen, barX, barY, barW * progress, barH, 0x36c7e8ff);
    // Segment dividers.
    for (let seg = 1; seg < STAGE_COUNT; seg++) {
      this.draw.rect(screen, barX + (barW * seg) / STAGE_COUNT - s, barY, Math.max(1, 2 * s), barH, 0x05070bff);
    }
    // Current-position marker.
    this.draw.rect(screen, barX + barW * progress - 3 * s, barY - 4 * s, 6 * s, barH + 8 * s, 0xffffffff);
  }
}
