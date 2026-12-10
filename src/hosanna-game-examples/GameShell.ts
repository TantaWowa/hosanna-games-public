import type { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameController, GameScreen } from '@hs-src/hosanna-game/core/types';
import { Hs2dControlInputManagerScene, Hs2dControlPairingScene, Hs2dControlPlayerPickerScene } from '@hs-src/hosanna-game/control';
import type { Hs2dControlInputManager } from '@hs-src/hosanna-game/control';
import type { Hs2dControllerPresentation } from '@hs-src/hosanna-game/control';
import type { Hs2dCharacterDefinition } from '@hs-src/hosanna-game/control';
import { Hs2dGame, Hs2dMenuScene, Hs2dOverlayScene, Hs2dScene } from '@hs-src/hosanna-game/hosanna2d';
import type { Hs2dMenuSceneOptions } from '@hs-src/hosanna-game/hosanna2d';
import { buildPagedMenu, Hs2dSceneMenu, PAGED_MENU_NEXT_ID, PAGED_MENU_PREVIOUS_ID } from '@hs-src/hosanna-game/ui';
import { GameTitleBackdrop } from './menu/GameTitleBackdrop';
import type { GameExampleContext } from './types';

export interface GameShellStartItem {
  id: string;
  text: string;
}

export interface GameShellOptions {
  /** Title shown on the launch menu. */
  title: string;
  /**
   * Fresh controller per play session; Restart recreates it. When startItems
   * is set, startId carries the chosen item's id (e.g. the level to load).
   */
  createController: (context: GameExampleContext, startId?: string) => GameController;
  /**
   * Replaces the single Start Game item with one entry per level/course; the
   * pause overlay gains a Choose Level item that returns to this menu.
   */
  startItems?: GameShellStartItem[];
  footer?: string;
  clearColor?: number;
  /** Core menu art id: enables the full-screen key art + drifting logo on the title menu. */
  artId?: string;
  controllerPresentation?: Hs2dControllerPresentation;
  characters?: readonly Hs2dCharacterDefinition[];
}

export interface GameShellPauseItem {
  id: string;
  text: string;
  // Method, not a function-valued field: implementers should be small
  // interface-classes (or objects with a real method), per the Roku covenant.
  activate(game: Hs2dGame): void;
}

export interface GameControllerWithShellPauseItems extends GameController {
  getShellPauseItems?(): GameShellPauseItem[];
}

/**
 * The standard scene treatment for catalog games: a launch menu (Start/Quit)
 * and a Play-toggled pause overlay (Continue/Restart/Quit) wrapped around an
 * existing GameController. Restart recreates the controller (fresh state,
 * dispose called on the old one). Games with bespoke flows (shooter,
 * mini-golf) keep their own scenes; everything else rides this shell.
 */
export function createShellGame(context: GameExampleContext, options: GameShellOptions): Hs2dGame {
  return new ShellGame(context, options);
}

class ShellGame extends Hs2dGame {
  constructor(context: GameExampleContext, options: GameShellOptions) {
    super();
    context.controlManager?.setControllerPresentation(options.controllerPresentation);
    this.replaceScene(new ShellTitleScene(context, options));
  }
}

/**
 * With key art the logo floats in the top third, so the menu sits lower and
 * drops its text title (the logo IS the title); without art it keeps the
 * classic centered layout.
 */
function buildShellTitleMenu(context: GameExampleContext, options: GameShellOptions, pageIndex: number): Hs2dMenuSceneOptions['menu'] {
  const hasArt = options.artId !== undefined;
  const items: Array<{ id: string; text: string }> = [];
  const startItems = options.startItems ?? [];
  if (startItems.length > 0) {
    for (let i = 0; i < startItems.length; i++) {
      items.push({ id: startItems[i].id, text: startItems[i].text });
    }
  } else {
    items.push({ id: 'start', text: 'Start Game' });
  }
  items.push({ id: 'pair', text: 'Pair Controllers' });
  items.push({ id: 'players', text: 'Choose Players' });
  items.push({ id: 'settings', text: 'Settings' });
  items.push({ id: 'quit', text: 'Quit' });
  const page = buildPagedMenu(items, pageIndex);
  return {
    x: Math.floor((context.screenWidth || 1280) / 2) - 140,
    y: Math.floor((context.screenHeight || 720) * (hasArt ? 0.46 : 0.3)),
    title: hasArt ? undefined : options.title,
    titleFontSize: 34,
    items: page.items,
    footer: page.footerPrefix + (options.footer ?? (startItems.length > 0 ? 'Up/Down to choose, OK to play — Play pauses in-game' : 'OK to start — Play pauses in-game')),
    spacing: 18,
  };
}

export class ShellTitleScene extends Hs2dMenuScene {
  private readonly backdrop?: GameTitleBackdrop;

  constructor(private readonly context: GameExampleContext, private readonly options: GameShellOptions, private readonly pageIndex = 0) {
    super({
      clearColor: options.clearColor ?? 0x0f172aff,
      menu: buildShellTitleMenu(context, options, pageIndex),
    });
    if (options.artId !== undefined) {
      this.backdrop = new GameTitleBackdrop({ context, artId: options.artId, title: options.title });
    }
  }

  override update(deltaMs: number, inputs: GameInput[]): void {
    if (this.backdrop) {
      this.backdrop.update(deltaMs);
    }
    super.update(deltaMs, inputs);
  }

  override render(screen: GameScreen): void {
    if (this.backdrop) {
      this.backdrop.draw(screen);
      this.menu.draw(screen);
      return;
    }
    super.render(screen);
  }

  protected override onMenuSelect(id: string): void {
    if (id === PAGED_MENU_PREVIOUS_ID || id === PAGED_MENU_NEXT_ID) {
      const direction = id === PAGED_MENU_NEXT_ID ? 1 : -1;
      this.game?.replaceScene(new ShellTitleScene(this.context, this.options, this.pageIndex + direction));
      return;
    }
    if (id === 'quit') {
      if (this.context.navigateToExit) this.context.navigateToExit();
      else this.context.navigateToMenu();
      return;
    }
    if (id === 'settings') {
      this.context.navigateToSettings();
      return;
    }
    if (id === 'pair') {
      const controlManager = this.context.controlManager;
      if (controlManager) {
        this.game?.pushScene( new Hs2dControlPairingScene({ controlManager: controlManager, ...{
          onDone: () => {
            this.game?.popScene();
            this.game?.pushScene(new Hs2dControlPlayerPickerScene({ controlManager, characters: this.options.characters }));
          },
        } }));
      }
      return;
    }
    if (id === 'players') {
      const controlManager = this.context.controlManager;
      if (controlManager) {
        this.game?.pushScene( new Hs2dControlPlayerPickerScene({ controlManager: controlManager, characters: this.options.characters }));
      }
      return;
    }
    // 'start', or a start item id (chosen level) forwarded to the controller.
    this.game?.replaceScene(new ShellPlayScene(this.context, this.options, id));
  }

  protected override handleInput(input: GameInput): boolean {
    if (input.isButton('back')) {
      if (this.context.navigateToExit) this.context.navigateToExit();
      else this.context.navigateToMenu();
      return true;
    }
    if (input.isButton('play')) {
      const startItems = this.options.startItems ?? [];
      this.onMenuSelect(startItems.length > 0 ? startItems[0].id : 'start');
      return true;
    }
    return false;
  }
}

/** Host interface for the pause overlay — method dispatch, no closure fields. */
export interface ShellPauseHost {
  pauseRestart(): void;
  pauseChooseLevel(): void;
  pauseQuit(): void;
}

export class ShellPlayScene extends Hs2dScene implements ShellPauseHost {
  private controller: GameController;

  constructor(private readonly context: GameExampleContext, private readonly options: GameShellOptions, private readonly startId?: string) {
    super();
    this.controller = options.createController(context, startId);
  }

  override update(deltaMs: number, inputs: GameInput[]): void {
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (input.isButton('play') && !input.release) {
        this.pushPauseScene();
        return;
      }
    }
    this.controller.update(deltaMs, inputs);
  }

  override render(screen: GameScreen): void {
    this.controller.render(screen);
  }

  override getHs2dDebugSnapshot(): unknown {
    if (this.controller.getHs2dDebugSnapshot) {
      return this.controller.getHs2dDebugSnapshot();
    }
    return undefined;
  }

  restartGame(): void {
    // Prefer in-place reset: recreating the controller builds a fresh
    // GameBitmapCache + Hs2dWorld (compositor, sprites, surfaces) while the old
    // ones are still pending GC, leaking Roku resources across restarts
    // (second restart: no sprite budget; third: surface OOM -> pink screen).
    if (this.controller.reset) {
      this.controller.reset();
      return;
    }
    if (this.controller.dispose) {
      this.controller.dispose();
    }
    this.controller = this.options.createController(this.context, this.startId);
  }

  pauseRestart(): void {
    this.restartGame();
  }

  pauseChooseLevel(): void {
    this.game?.replaceScene(new ShellTitleScene(this.context, this.options));
  }

  pauseQuit(): void {
    this.context.navigateToMenu();
  }

  // Stepwise construction: an inline options-object-with-closures blows the
  // BrightScript expression complexity limit (compile error &hae).
  private pushPauseScene(): void {
    const pauseOptions: ShellPauseSceneOptions = {
      screenWidth: this.context.screenWidth || 1280,
      screenHeight: this.context.screenHeight || 720,
      title: this.options.title,
      controlManager: this.context.controlManager,
      characters: this.options.characters,
      extraItems: (this.controller as GameControllerWithShellPauseItems).getShellPauseItems?.() ?? [],
      hasLevelChooser: (this.options.startItems ?? []).length > 0,
    };
    pauseOptions.host = this;
    this.game?.pushScene(new ShellPauseScene(pauseOptions));
  }
}

export interface ShellPauseSceneOptions {
  screenWidth: number;
  screenHeight: number;
  title: string;
  controlManager?: Hs2dControlInputManager;
  characters?: readonly Hs2dCharacterDefinition[];
  extraItems?: GameShellPauseItem[];
  /** Adds a Choose Level item that returns to the shell title menu. */
  hasLevelChooser?: boolean;
  host?: ShellPauseHost;
}

const PANEL_WIDTH = 380;
const PANEL_HEIGHT = 390;

export class ShellPauseScene extends Hs2dOverlayScene {
  private readonly menu: Hs2dSceneMenu;

  constructor(private readonly options: ShellPauseSceneOptions) {
    super({ pauseBelow: true });
    const panelX = Math.floor((options.screenWidth - PANEL_WIDTH) / 2);
    const panelY = Math.floor((options.screenHeight - PANEL_HEIGHT) / 2);
    const items: { id: string; text: string; disabled?: boolean }[] = [
      { id: 'continue', text: 'Continue' },
      { id: 'restart', text: 'Restart' },
    ];
    if (options.hasLevelChooser) {
      items.push({ id: 'chooseLevel', text: 'Choose Level' });
    }
    const extraItems = options.extraItems ?? [];
    for (let i = 0; i < extraItems.length; i++) {
      items.push({ id: extraItems[i].id, text: extraItems[i].text });
    }
    items.push({ id: 'pair', text: 'Pair Controllers', disabled: options.controlManager === undefined });
    items.push({ id: 'players', text: 'Choose Players', disabled: options.controlManager === undefined });
    items.push({ id: 'state', text: 'Controller State', disabled: options.controlManager === undefined });
    items.push({ id: 'quit', text: 'Quit' });
    this.menu = new Hs2dSceneMenu({
      x: panelX + 50,
      y: panelY + 24,
      title: 'Paused',
      items,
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
      if (this.options.host) this.options.host.pauseRestart();
    } else if (id === 'chooseLevel') {
      this.game?.popScene();
      if (this.options.host) this.options.host.pauseChooseLevel();
    } else if (this.activateExtraItem(id)) {
      return;
    } else if (id === 'pair') {
      if (this.options.controlManager) {
        const controlManager = this.options.controlManager;
        this.game?.pushScene( new Hs2dControlPairingScene({ controlManager: controlManager, ...{
          onDone: () => {
            this.game?.popScene();
            this.game?.pushScene(new Hs2dControlPlayerPickerScene({ controlManager, characters: this.options.characters }));
          },
        } }));
      }
    } else if (id === 'players') {
      if (this.options.controlManager) {
        this.game?.pushScene( new Hs2dControlPlayerPickerScene({ controlManager: this.options.controlManager, characters: this.options.characters }));
      }
    } else if (id === 'state') {
      if (this.options.controlManager) {
        this.game?.pushScene( new Hs2dControlInputManagerScene({ controlManager: this.options.controlManager, ...{
          screenWidth: this.options.screenWidth,
          screenHeight: this.options.screenHeight,
        } }));
      }
    } else if (id === 'quit') {
      if (this.options.host) this.options.host.pauseQuit();
    }
  }

  private activateExtraItem(id: string): boolean {
    const items = this.options.extraItems ?? [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].id === id) {
        if (this.game) {
          items[i].activate(this.game);
        }
        return true;
      }
    }
    return false;
  }
}
