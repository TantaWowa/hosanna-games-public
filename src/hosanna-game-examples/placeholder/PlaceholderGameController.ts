/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameController, GameScreen } from '@hs-src/hosanna-game/core/types';
import { Button, GameUiFocusManager, GameUiStyleResolver, Label, VGroup } from '@hs-src/hosanna-game/ui';
import type { GameExampleContext, GameExampleDefinition } from '../types';

export class PlaceholderGameController implements GameController {
  private readonly styles = new GameUiStyleResolver(this.context.appConfig);
  private readonly focus = new GameUiFocusManager();
  private readonly root: VGroup;

  constructor(private readonly definition: GameExampleDefinition, private readonly context: GameExampleContext) {
    const uiContext = { styles: this.styles };
    this.root = new VGroup({
      x: 96,
      y: 110,
      width: 720,
      spacing: 22,
      children: [
        new Label({
          text: definition.label,
          styleKey: 'game.ui.Label.title',
          width: 720,
          height: 70,
        }, uiContext),
        new Label({
          text: definition.description,
          styleKey: 'game.ui.Label.body',
          width: 920,
          height: 50,
        }, uiContext),
        new Label({
          text: 'Standalone renderer placeholder. Real draw2d gameplay will be added in a follow-up.',
          styleKey: 'game.ui.Label.muted',
          width: 960,
          height: 44,
        }, uiContext),
        new Button({
          text: 'Back to games',
          styleKey: 'game.menu.Button.default',
          width: 360,
        }, uiContext),
      ],
    }, uiContext);
    this.root.measure();
    this.root.layout();
    this.focus.setRoot(this.root);
  }

  update(_deltaMs: number, inputs: GameInput[]): void {
    for (const input of inputs) {
      if (!input.release && input.isButton('back')) {
        this.context.navigateToMenu();
        return;
      }
      this.focus.handleInput(input);
    }
  }

  render(screen: GameScreen): void {
    screen.Clear(0x050505ff);
    const focusedNode = this.focus.getFocusedNode();
    for (const child of this.root.getChildren()) {
      // GameUiNode has no stable primitive id (ids are optional and unset here),
      // so reference identity is the only correct focus check.
      // eslint-disable-next-line @hosanna-eslint/no-basic-type-binary-comparison
      child.draw(screen, child === focusedNode);
    }
  }

  dispose(): void {}
}
