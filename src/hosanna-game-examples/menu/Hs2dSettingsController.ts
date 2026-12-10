/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import { Hs2dCachedTextRenderer } from '@hs-src/hosanna-game/core/Hs2dCachedTextRenderer';
import { createGameFont } from '@hs-src/hosanna-game/core/GameFont';
import type { GameController, GameScreen } from '@hs-src/hosanna-game/core/types';
import { Button, GameUiFocusManager, GameUiNode, GameUiStyleResolver, VGroup } from '@hs-src/hosanna-game/ui';
import type { Hs2dSettingsManager } from '@hs-src/hosanna-game/settings/Hs2dSettingsManager';
import type { GameExampleContext } from '../types';

const SETTINGS_X = 72;
const SETTINGS_Y = 68;

// Precomputed 0xRRGGBBAA colors — render() runs per frame and colorToRgba
// parses its hex string on every call.
const COLOR_BG = 0x07111fff;
const COLOR_PANEL_EDGE = 0x020617ff;
const COLOR_PANEL = 0x111827ff;
const COLOR_TITLE = 0xffffffff;
const COLOR_HINT = 0xcbd5e1ff;

export class Hs2dSettingsController implements GameController {
  private readonly styles = new GameUiStyleResolver(this.context.appConfig);
  private readonly focus = new GameUiFocusManager();
  private readonly text = new Hs2dCachedTextRenderer();
  private readonly titleFont = createGameFont(36, true);
  private readonly bodyFont = createGameFont(20);
  private root: VGroup;

  constructor(
    private readonly context: GameExampleContext,
    private readonly settingsManager: Hs2dSettingsManager
  ) {
    this.root = this.buildRoot();
    this.focus.setRoot(this.root);
  }

  update(_deltaMs: number, inputs: GameInput[]): void {
    for (const input of inputs) {
      if (input.release) {
        continue;
      }
      if (input.isButton('back')) {
        this.context.navigateToMenu();
        continue;
      }
      if (input.isButton('left') || input.isButton('right')) {
        if (this.adjustFocusedValue(input.isButton('right') ? 1 : -1)) {
          continue;
        }
      }
      const wasHandled = this.focus.handleInput(input);
      if (wasHandled && input.isButton('ok')) {
        this.handleFocusedAction(this.focus.getFocusedNode());
      }
    }
  }

  render(screen: GameScreen): void {
    screen.Clear(COLOR_BG);
    screen.DrawRect(42, 36, 604, this.context.screenHeight - 72, COLOR_PANEL_EDGE);
    screen.DrawRect(54, 46, 580, this.context.screenHeight - 92, COLOR_PANEL);
    this.text.draw(screen, 'settings-title', 'Settings', SETTINGS_X, SETTINGS_Y, COLOR_TITLE, this.titleFont);
    this.text.draw(screen, 'settings-hint', 'Adjust values', SETTINGS_X, SETTINGS_Y + 58, COLOR_HINT, this.bodyFont);
    this.drawNode(screen, this.root, this.focus.getFocusedNode());
  }

  private buildRoot(): VGroup {
    const uiContext = { styles: this.styles };
    const root = new VGroup({
      x: SETTINGS_X,
      y: SETTINGS_Y + 116,
      spacing: 10,
      children: [
        new Button({
          id: 'musicVolume',
          text: 'Music Volume ' + this.formatPercent(this.settingsManager.settings.musicVolume),
          styleKey: 'game.menu.Button.default',
          width: 500,
          height: 50,
          fontSize: 22,
          paddingX: 18,
        }, uiContext),
        new Button({
          id: 'sfxVolume',
          text: 'SFX Volume ' + this.formatPercent(this.settingsManager.settings.sfxVolume),
          styleKey: 'game.menu.Button.default',
          width: 500,
          height: 50,
          fontSize: 22,
          paddingX: 18,
        }, uiContext),
        new Button({
          id: 'fps',
          text: 'FPS ' + String(this.settingsManager.settings.fps),
          styleKey: 'game.menu.Button.default',
          width: 500,
          height: 50,
          fontSize: 22,
          paddingX: 18,
        }, uiContext),
        new Button({
          id: 'back',
          text: 'Back',
          styleKey: 'game.menu.Button.default',
          width: 500,
          height: 50,
          fontSize: 22,
          paddingX: 18,
        }, uiContext),
      ],
    }, uiContext);
    root.measure();
    root.layout();
    return root;
  }

  private adjustFocusedValue(direction: number): boolean {
    const focused = this.focus.getFocusedNode();
    const focusedId = focused && focused.id ? focused.id : '';
    if (focusedId === 'musicVolume') {
      this.settingsManager.adjustVolume('musicVolume', direction * 0.1);
      this.rebuildRoot();
      return true;
    }
    if (focusedId === 'sfxVolume') {
      this.settingsManager.adjustVolume('sfxVolume', direction * 0.1);
      this.rebuildRoot();
      return true;
    }
    if (focusedId === 'fps') {
      this.settingsManager.toggleFps();
      this.rebuildRoot();
      return true;
    }
    return false;
  }

  private handleFocusedAction(focused?: GameUiNode): void {
    const focusedId = focused && focused.id ? focused.id : '';
    if (focusedId === 'back') {
      this.context.navigateToMenu();
    }
  }

  private rebuildRoot(): void {
    const focused = this.focus.getFocusedNode();
    const focusedId = focused && focused.id ? focused.id : '';
    this.root = this.buildRoot();
    this.focus.setRoot(this.root);
    if (focusedId !== '') {
      this.focus.focusById(focusedId);
    }
  }

  private drawNode(screen: GameScreen, node: GameUiNode, focused?: GameUiNode): void {
    const children = node.getChildren();
    if (children.length > 0) {
      for (const child of children) {
        this.drawNode(screen, child, focused);
      }
      return;
    }
    const nodeId = node.id || '';
    const focusedId = focused && focused.id ? focused.id : '';
    node.draw(screen, nodeId.length > 0 && nodeId === focusedId);
  }

  private formatPercent(value: number): string {
    return String(Math.round(value * 100)) + '%';
  }
  // GameRuntime.setController invokes dispose as a DIRECT call on every controller
  // swap (optional-member probes cannot see transpiled class methods on device);
  // controllers must therefore always provide one.
  dispose(): void {}

}
