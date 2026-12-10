import { Hs2dControllerScene } from '@hs-src/hosanna-game/hosanna2d/game';
import type { Hs2dSettingsManager } from '@hs-src/hosanna-game/settings/Hs2dSettingsManager';
import type { GameExampleContext } from '../types';
import { Hs2dSettingsController } from './Hs2dSettingsController';

export class Hs2dExamplesSettingsScene extends Hs2dControllerScene {
  constructor(context: GameExampleContext, settingsManager: Hs2dSettingsManager) {
    super(new Hs2dSettingsController(context, settingsManager));
  }
}
