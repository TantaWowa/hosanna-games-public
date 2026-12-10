import { Hs2dGame } from '@hs-src/hosanna-game/hosanna2d/game';
import type { GameExampleContext } from '../types';
import { VerticalShooterMenuScene } from './VerticalShooterMenuScene';

export class VerticalShooterGame extends Hs2dGame {
  constructor(context: GameExampleContext) {
    super();
    this.replaceScene(new VerticalShooterMenuScene(context));
  }
}
