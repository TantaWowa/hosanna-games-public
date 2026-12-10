/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { createGameFont } from '@hs-src/hosanna-game/core/GameFont';
import type { GameFont } from '@hs-src/hosanna-game/core/GameFont';
import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import type { GameDrawHelpers, GameRect } from '../../GameDrawHelpers';
import type { OutrunSnapshot } from '../OutrunGame';
import { OutrunDashboardWidget } from './OutrunDashboardWidget';

/** Max stacked nitro levels — mirrors the sim's TURBO_MAX_LEVEL. Drives the pip
 * count; kept local so the widget has no dependency on the sim's internals. */
const TURBO_PIPS = 3;

/** N2O / turbo indicator lamp, under the speed readout. Idle it reads as a dark
 * "N2O" plate; while boosting the whole face flashes cyan and a row of pips on
 * the right lights up one-per-stacked-level, so you can see the boost building
 * as you chain pickups (the speed readout climbs past 130 to match). */
export class TurboLamp extends OutrunDashboardWidget {
  private readonly labelFont: GameFont;
  private readonly labelPx: number;

  constructor(draw: GameDrawHelpers, layout: GameRect, scale: number) {
    super(draw, layout, scale);
    this.labelPx = this.fontPx(24, 12);
    this.labelFont = createGameFont(this.labelPx, true);
  }

  render(screen: GameScreen, snapshot: OutrunSnapshot): void {
    const s = this.scale;
    const level = snapshot.turboLevel;
    const on = level > 0;
    // Flash the face on/off every ~110ms while engaged for a "pulsing" lamp.
    const bright = on && Math.floor(snapshot.elapsedMs / 110) % 2 === 0;
    const face = on ? (bright ? 0x22d3eeff : 0x0e7f92ff) : 0x141a24ee;
    this.drawPlate(screen, face);
    // "N2O" idle; "N2O x2" shows the stack count while boosting.
    const label = on ? `N2O x${level}` : 'N2O';
    const textColor = on ? 0x04222bff : 0x5b6576ff;
    this.draw.text(screen, label, this.x + 20 * s, this.y + (this.height - this.labelPx) / 2, textColor, this.labelFont);
    // Level pips on the right: one lit per stacked level, unlit slots stay dark.
    const pipW = 16 * s;
    const pipH = 22 * s;
    const gap = 7 * s;
    const pipsW = TURBO_PIPS * pipW + (TURBO_PIPS - 1) * gap;
    const pipsX = this.x + this.width - pipsW - 18 * s;
    const pipY = this.y + this.height / 2 - pipH / 2;
    for (let i = 0; i < TURBO_PIPS; i++) {
      const lit = i < level;
      const color = lit ? (bright ? 0xecffffff : 0x22d3eeff) : 0x2a3340ff;
      this.draw.rect(screen, pipsX + i * (pipW + gap), pipY, pipW, pipH, color);
    }
  }
}
