import { Hs2dControllerScene } from '@hs-src/hosanna-game/hosanna2d/game';
import type { GameExampleContext, GameExampleDefinition } from '../types';
import { Hs2dGameMenuController } from './Hs2dGameMenuController';

export class Hs2dExamplesMenuScene extends Hs2dControllerScene {
  constructor(definitions: GameExampleDefinition[], context: GameExampleContext, message = '') {
    super(new Hs2dGameMenuController(definitions, context, message));
  }
}
