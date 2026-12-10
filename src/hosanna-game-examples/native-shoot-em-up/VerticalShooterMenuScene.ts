import type { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import { Hs2dMenuScene } from '@hs-src/hosanna-game/hosanna2d';
import { Hs2dControlPairingScene, Hs2dControlPlayerPickerScene } from '@hs-src/hosanna-game/control';
import { Hs2dShopScene } from '@hs-src/hosanna-game/economy';
import { buildPagedMenu, PAGED_MENU_NEXT_ID, PAGED_MENU_PREVIOUS_ID } from '@hs-src/hosanna-game/ui';
import { GameTitleBackdrop } from '../menu/GameTitleBackdrop';
import type { GameExampleContext } from '../types';
import { VerticalShooterLevelScene } from './VerticalShooterLevelScene';
import { createVerticalShooterProgressStore } from './VerticalShooterEconomy';
import { VERTICAL_SHOOTER_DEFAULT_SHIP_ID } from './VerticalShooterUpgradeDefs';
import { NATIVE_SHOOT_EM_UP_ASSETS } from './NativeShootEmUpAssets';

/**
 * Title scene: the game boots here and swaps to the level scene on Start.
 * Back quits to the examples menu; Play is a Start shortcut.
 */
export class VerticalShooterMenuScene extends Hs2dMenuScene {
  private readonly backdrop: GameTitleBackdrop;

  constructor(private readonly context: GameExampleContext, private readonly pageIndex = 0) {
    const page = buildPagedMenu([
      { id: 'start', text: 'Start Game' },
      { id: 'store', text: 'Ship Store' },
      { id: 'pair', text: 'Pair Controllers' },
      { id: 'players', text: 'Choose Players' },
      { id: 'settings', text: 'Settings' },
      { id: 'quit', text: 'Quit' },
    ], pageIndex);
    super({
      clearColor: 0x020617ff,
      menu: {
        x: Math.floor((context.screenWidth || 1280) / 2) - 140,
        // Lower than the classic layout: the drifting logo owns the top third.
        y: Math.floor((context.screenHeight || 720) * 0.46),
        items: page.items,
        footer: page.footerPrefix + 'Up/Down to select, OK to confirm',
        spacing: 18,
      },
    });
    this.backdrop = new GameTitleBackdrop({ context, artId: 'native-shoot-em-up', title: 'Vertical Shooter' });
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
      this.game?.replaceScene(new VerticalShooterMenuScene(this.context, this.pageIndex + direction));
    } else if (id === 'start') {
      this.game?.replaceScene(new VerticalShooterLevelScene(this.context));
    } else if (id === 'store') {
      this.openStore();
    } else if (id === 'pair') {
      if (this.context.controlManager) this.game?.pushScene( new Hs2dControlPairingScene({ controlManager: this.context.controlManager }));
    } else if (id === 'players') {
      if (this.context.controlManager) this.game?.pushScene( new Hs2dControlPlayerPickerScene({ controlManager: this.context.controlManager }));
    } else if (id === 'settings') {
      this.context.navigateToSettings();
    } else if (id === 'quit') {
      if (this.context.navigateToExit) this.context.navigateToExit();
      else this.context.navigateToMenu();
    }
  }

  private openStore(): void {
    const store = createVerticalShooterProgressStore(this.context);
    this.game?.pushScene(new Hs2dShopScene({
      screenWidth: this.context.screenWidth || 1280,
      screenHeight: this.context.screenHeight || 720,
      title: 'SHIP STORE',
      store,
      entityId: VERTICAL_SHOOTER_DEFAULT_SHIP_ID,
      audioManager: this.context.audioManager,
      purchaseSfxKey: NATIVE_SHOOT_EM_UP_ASSETS.hitSoundKey,
      denySfxKey: NATIVE_SHOOT_EM_UP_ASSETS.hitSoundKey,
    }));
  }

  protected override handleInput(input: GameInput): boolean {
    if (input.isButton('back')) {
      if (this.context.navigateToExit) this.context.navigateToExit();
      else this.context.navigateToMenu();
      return true;
    }
    if (input.isButton('play')) {
      this.onMenuSelect('start');
      return true;
    }
    return false;
  }
}
