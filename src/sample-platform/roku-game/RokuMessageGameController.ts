import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameController, GameScreen } from '@hs-src/hosanna-game/core/types';
import type { GameExampleContext } from '@hs-src/hosanna-game-examples/types';
import type { ISGROFont, ISGROFontRegistry } from '@hs-src/hosanna-bridge-core/brs-api';

export class RokuMessageGameController implements GameController {
  private readonly titleFont: ISGROFont;
  private readonly bodyFont: ISGROFont;
  private readonly smallFont: ISGROFont;

  constructor(
    private readonly title: string,
    private readonly context: GameExampleContext,
  ) {
    const registry = CreateObject<ISGROFontRegistry>('roFontRegistry');
    this.titleFont = registry.GetDefaultFont(42, true, false);
    this.bodyFont = registry.GetDefaultFont(24, false, false);
    this.smallFont = registry.GetDefaultFont(20, false, false);
  }

  update(_deltaMs: number, inputs: GameInput[]): void {
    for (const input of inputs) {
      if (input.isButton('back') && !input.release) {
        this.context.navigateToMenu();
        return;
      }
    }
  }

  render(screen: GameScreen): void {
    screen.Clear(0x07111fff);
    screen.DrawRect(44, 38, 1192, 644, 0x0f172aff);
    screen.DrawRect(44, 38, 1192, 4, 0x38bdf8ff);
    screen.DrawText(this.title, 78, 96, -1, this.titleFont);
    screen.DrawText('This Roku game slot is wired into the launcher.', 78, 166, -1076101377, this.bodyFont);
    screen.DrawText('Press Back to return to Hosanna Games.', 78, 622, -1, this.smallFont);
  }
  // GameRuntime.setController invokes dispose as a DIRECT call on every controller
  // swap (optional-member probes cannot see transpiled class methods on device);
  // controllers must therefore always provide one.
  dispose(): void {}

}
