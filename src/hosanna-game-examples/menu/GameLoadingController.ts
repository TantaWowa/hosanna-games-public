import type { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import { createGameFont } from '@hs-src/hosanna-game/core/GameFont';
import { Hs2dCachedTextRenderer } from '@hs-src/hosanna-game/core/Hs2dCachedTextRenderer';
import type { GameController, GameScreen } from '@hs-src/hosanna-game/core/types';
import type { GameExampleContext, GameExampleDefinition } from '../types';
import { GameTitleBackdrop } from './GameTitleBackdrop';

const BAR_WIDTH = 320;
const BAR_HEIGHT = 8;
const SWEEP_WIDTH = 96;
// Precomputed 0xRRGGBBAA — render() runs per frame; colorToRgba parses per call.
const COLOR_MESSAGE = 0xffffffff; // eslint-disable-line @hosanna-eslint/no-large-numeric-literals

/**
 * Launch interstitial shown while a game's asset bundle loads: the game's key
 * art and drifting logo (GameTitleBackdrop) with a loading message and an
 * indeterminate sweep bar. Back cancels out to the examples menu.
 */
export class GameLoadingController implements GameController {
  private readonly backdrop: GameTitleBackdrop;
  private readonly text = new Hs2dCachedTextRenderer();
  private readonly messageFont = createGameFont(26);
  private readonly message: string;
  private elapsedMs = 0;

  constructor(definition: GameExampleDefinition, private readonly context: GameExampleContext) {
    this.message = `Loading ${definition.label}...`;
    this.backdrop = new GameTitleBackdrop({
      context,
      artId: definition.artId ?? definition.assetBundleId ?? definition.id,
      title: definition.label,
    });
  }

  update(deltaMs: number, inputs: GameInput[]): void {
    this.elapsedMs += deltaMs;
    this.backdrop.update(deltaMs);
    for (const input of inputs) {
      if (!input.release && input.isButton('back')) {
        this.context.navigateToMenu();
        return;
      }
    }
  }

  render(screen: GameScreen): void {
    this.backdrop.draw(screen);
    const width = this.context.screenWidth || 1280;
    const height = this.context.screenHeight || 720;
    const textX = Math.floor(width * 0.5 - this.message.length * 7);
    this.text.draw(screen, 'loading-message', this.message, textX, Math.floor(height * 0.55), COLOR_MESSAGE, this.messageFont);
    this.drawSweepBar(screen, width, height);
  }

  private drawSweepBar(screen: GameScreen, width: number, height: number): void {
    const barX = Math.floor((width - BAR_WIDTH) / 2);
    const barY = Math.floor(height * 0.62);
    screen.DrawRect(barX, barY, BAR_WIDTH, BAR_HEIGHT, 0x1e293bcc);
    const travel = BAR_WIDTH - SWEEP_WIDTH;
    const phase = (this.elapsedMs % 1600) / 1600;
    // Triangle wave: sweep right then back.
    const offset = phase < 0.5 ? phase * 2 * travel : (1 - phase) * 2 * travel;
    screen.DrawRect(barX + Math.floor(offset), barY, SWEEP_WIDTH, BAR_HEIGHT, 0x38bdf8ff);
  }
  // GameRuntime.setController invokes dispose as a DIRECT call on every controller
  // swap (optional-member probes cannot see transpiled class methods on device);
  // controllers must therefore always provide one.
  dispose(): void {}

}
