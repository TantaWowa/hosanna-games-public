import type { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import { Hs2dMenuScene, Hs2dOverlayScene } from '@hs-src/hosanna-game/hosanna2d';
import { Hs2dControlPairingScene, Hs2dControlPlayerPickerScene } from '@hs-src/hosanna-game/control';
import { buildPagedMenu, Hs2dSceneMenu, PAGED_MENU_NEXT_ID, PAGED_MENU_PREVIOUS_ID } from '@hs-src/hosanna-game/ui';
import { GameTitleBackdrop } from '../menu/GameTitleBackdrop';
import type { GameExampleContext } from '../types';
import { getHosanarioLevelIndexForId, getHosanarioLevelMenuItems } from './HosanarioAssets';
import { HosanarioLevelScene } from './HosanarioLevelScene';

/**
 * Launch menu doubling as the level chooser: one item per level (from
 * HOSANARIO_LEVELS). Selecting one starts that level; the drifting logo owns
 * the top third so the menu sits lower and drops its text title.
 */
export class HosanarioTitleScene extends Hs2dMenuScene {
  private readonly backdrop: GameTitleBackdrop;

  constructor(private readonly context: GameExampleContext, private readonly pageIndex = 0) {
    const page = buildPagedMenu([
      ...getHosanarioLevelMenuItems(),
      { id: 'pair', text: 'Pair Controllers' },
      { id: 'players', text: 'Choose Players' },
      { id: 'settings', text: 'Settings' },
      { id: 'quit', text: 'Quit' },
    ], pageIndex);
    super({
      clearColor: 0x0f172aff,
      menu: {
        x: Math.floor((context.screenWidth || 1280) / 2) - 150,
        y: Math.floor((context.screenHeight || 720) * 0.44),
        itemWidth: 300,
        items: page.items,
        footer: page.footerPrefix + 'Up/Down to choose, OK to play — Play pauses in-game',
        spacing: 16,
      },
    });
    this.backdrop = new GameTitleBackdrop({ context, artId: 'hosanario', title: 'Hosanario' });
  }

  override update(deltaMs: number, inputs: GameInput[]): void {
    this.backdrop.update(deltaMs);
    super.update(deltaMs, inputs);
  }

  override render(screen: GameScreen): void {
    this.backdrop.draw(screen);
    this.menu.draw(screen);
  }

  protected override onMenuSelect(id: string): void {
    if (id === PAGED_MENU_PREVIOUS_ID || id === PAGED_MENU_NEXT_ID) {
      const direction = id === PAGED_MENU_NEXT_ID ? 1 : -1;
      this.game?.replaceScene(new HosanarioTitleScene(this.context, this.pageIndex + direction));
      return;
    }
    if (id === 'pair') {
      if (this.context.controlManager) this.game?.pushScene( new Hs2dControlPairingScene({ controlManager: this.context.controlManager }));
      return;
    }
    if (id === 'players') {
      if (this.context.controlManager) this.game?.pushScene( new Hs2dControlPlayerPickerScene({ controlManager: this.context.controlManager }));
      return;
    }
    if (id === 'settings') {
      this.context.navigateToSettings();
      return;
    }
    if (id === 'quit') {
      if (this.context.navigateToExit) this.context.navigateToExit();
      else this.context.navigateToMenu();
      return;
    }
    const levelIndex = getHosanarioLevelIndexForId(id);
    this.game?.replaceScene(new HosanarioLevelScene(this.context, levelIndex));
  }

  protected override handleInput(input: GameInput): boolean {
    if (input.isButton('back')) {
      if (this.context.navigateToExit) this.context.navigateToExit();
      else this.context.navigateToMenu();
      return true;
    }
    return false;
  }
}

/** Host interface for the pause overlay — method dispatch, no closure fields. */
export interface HosanarioPauseHost {
  pauseRestart(): void;
  pauseChooseLevel(): void;
  pauseQuit(): void;
}

export interface HosanarioPauseSceneOptions {
  screenWidth: number;
  screenHeight: number;
  host: HosanarioPauseHost;
}

const PANEL_WIDTH = 380;
const PANEL_HEIGHT = 330;

/** Pause overlay: the level scene freezes beneath (pauseBelow); Play/Back resume. */
export class HosanarioPauseScene extends Hs2dOverlayScene {
  private readonly menu: Hs2dSceneMenu;

  constructor(private readonly options: HosanarioPauseSceneOptions) {
    super({ pauseBelow: true });
    const panelX = Math.floor((options.screenWidth - PANEL_WIDTH) / 2);
    const panelY = Math.floor((options.screenHeight - PANEL_HEIGHT) / 2);
    this.menu = new Hs2dSceneMenu({
      x: panelX + 50,
      y: panelY + 24,
      title: 'Paused',
      items: [
        { id: 'continue', text: 'Continue' },
        { id: 'restart', text: 'Restart Level' },
        { id: 'choose', text: 'Choose Level' },
        { id: 'quit', text: 'Quit' },
      ],
      panel: { x: panelX, y: panelY, width: PANEL_WIDTH, height: PANEL_HEIGHT, color: 0x0f172acc },
      onSelect: id => this.activate(id),
    });
  }

  override update(_deltaMs: number, inputs: GameInput[]): void {
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (input.release && !input.axis) continue;
      if (input.isButton('play') || input.isButton('back')) {
        this.game?.popScene();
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
      this.game?.popScene();
    } else if (id === 'restart') {
      this.game?.popScene();
      this.options.host.pauseRestart();
    } else if (id === 'choose') {
      this.game?.popScene();
      this.options.host.pauseChooseLevel();
    } else if (id === 'quit') {
      this.options.host.pauseQuit();
    }
  }
}
