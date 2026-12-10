import { Hs2dGame } from '@hs-src/hosanna-game/hosanna2d/game';
import type { GameExampleContext } from '../types';
import { HosanarioTitleScene } from './HosanarioScenes';

/** Boot: title menu (level chooser) -> level scene; Play opens the pause overlay. */
export class HosanarioBrosGame extends Hs2dGame {
  constructor(context: GameExampleContext) {
    super();
    this.replaceScene(new HosanarioTitleScene(context));
  }
}
