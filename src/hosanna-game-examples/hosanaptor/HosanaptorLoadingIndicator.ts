import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import type { Hs2dHud } from '@hs-src/hosanna-game/hosanna2d/game';

const BG_CLEAR = 0x05070fff;
const CYAN = 0x67e8f9ff;
const WHITE = -117768961; // 0xf8fafcff
const MUTED = 0x7b8794ff;
const TRACK = 0x123047ff;
const FILL = 0x67e8f9ff;
const PULSE = -71359233; // 0xfbbf24ff

export class HosanaptorLoadingIndicator {
  private elapsedMs = 0;

  update(deltaMs: number): void {
    this.elapsedMs = (this.elapsedMs + Math.max(0, deltaMs)) % 2400;
  }

  draw(
    screen: GameScreen,
    hud: Hs2dHud,
    title: string,
    status: string,
    screenWidth: number,
    screenHeight: number,
    titleFont: unknown,
    bodyFont: unknown
  ): void {
    screen.Clear(BG_CLEAR);
    const cx = Math.floor(screenWidth / 2);
    const cy = Math.floor(screenHeight / 2);
    const barW = Math.min(360, Math.max(220, Math.floor(screenWidth * 0.28)));
    const barH = 8;
    const barX = Math.floor(cx - barW / 2);
    const barY = cy + 54;
    const phase = this.elapsedMs / 2400;
    const sweepW = Math.max(48, Math.floor(barW * 0.32));
    const sweepX = barX + Math.floor((barW + sweepW) * phase) - sweepW;
    const clippedX = Math.max(barX, sweepX);
    const clippedRight = Math.min(barX + barW, sweepX + sweepW);
    const clippedW = Math.max(0, clippedRight - clippedX);
    const dotStep = Math.floor((this.elapsedMs / 300) % 4);
    const dots = dotStep === 0 ? '' : dotStep === 1 ? '.' : dotStep === 2 ? '..' : '...';

    hud.drawTextCentered(screen, title, cx, cy - 62, CYAN, titleFont);
    hud.drawTextCentered(screen, status || 'Loading Hosanaptor assets' + dots, cx, cy - 6, WHITE, bodyFont);
    screen.DrawRect(barX, barY, barW, barH, TRACK);
    if (clippedW > 0) {
      screen.DrawRect(clippedX, barY, clippedW, barH, FILL);
    }
    screen.DrawRect(barX + Math.floor((barW - 6) * phase), barY - 5, 6, barH + 10, PULSE);
    hud.drawTextCentered(screen, 'Preparing art' + dots, cx, barY + 34, MUTED, bodyFont);
  }
}
