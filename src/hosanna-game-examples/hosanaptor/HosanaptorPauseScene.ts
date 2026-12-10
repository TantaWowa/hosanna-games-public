import type { AudioManager } from '@hs-src/hosanna-game/audio';
import type { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import { Hs2dOverlayScene, type Hs2dGame } from '@hs-src/hosanna-game/hosanna2d';
import { Hs2dSceneMenu } from '@hs-src/hosanna-game/ui';

export interface HosanaptorPauseSceneOptions {
  screenWidth: number;
  screenHeight: number;
  /** Backgrounded while this overlay is up: game music pauses and resumes with it. */
  audioManager?: AudioManager;
  onQuit?: () => void;
}

const PANEL_WIDTH = 360;
const PANEL_HEIGHT = 220;

/**
 * Pause overlay: Hs2dGame stops updating the level scene beneath it (pauseBelow)
 * while still rendering it, so the frozen world stays on screen under this panel.
 * The menu is an Hs2dSceneMenu (cached button surfaces, focus handled by the UI
 * stack); Play is a shortcut for Continue, Back quits to the Hosanaptor menu (the
 * run stays resumable). Game music is backgrounded while the overlay is up.
 */
export class HosanaptorPauseScene extends Hs2dOverlayScene {
  private readonly menu: Hs2dSceneMenu;

  constructor(private readonly options: HosanaptorPauseSceneOptions) {
    super({ pauseBelow: true });
    const panelX = Math.floor((options.screenWidth - PANEL_WIDTH) / 2);
    const panelY = Math.floor((options.screenHeight - PANEL_HEIGHT) / 2);
    this.menu = new Hs2dSceneMenu({
      x: panelX + 40,
      y: panelY + 24,
      title: 'Paused',
      items: [
        { id: 'continue', text: 'Continue' },
        { id: 'quit', text: 'Quit' },
      ],
      panel: { x: panelX, y: panelY, width: PANEL_WIDTH, height: PANEL_HEIGHT, color: 0x111827dd },
      onSelect: id => this.activate(id),
    });
  }

  override onEnter(game: Hs2dGame): void {
    super.onEnter(game);
    this.options.audioManager?.setBackgrounded(true);
  }

  override onExit(_game: Hs2dGame): void {
    this.options.audioManager?.setBackgrounded(false);
  }

  override update(_deltaMs: number, inputs: GameInput[]): void {
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (input.release) continue;
      if (input.isButton('play')) {
        this.resume();
        return;
      }
      if (input.isButton('back')) {
        // Back consistently walks toward the Hosanaptor menu (same as choosing Quit);
        // Back-as-Resume made Back bounce between pause and play, which read as broken.
        this.activate('quit');
        return;
      }
      if (this.menu.handleInput(input)) {
        return;
      }
    }
  }

  override render(screen: GameScreen): void {
    this.menu.draw(screen);
  }

  private activate(id: string): void {
    if (id === 'continue') {
      this.resume();
    } else if (id === 'quit') {
      this.game?.popScene();
      if (this.options.onQuit) this.options.onQuit();
    }
  }

  private resume(): void {
    this.game?.popScene();
  }
}
