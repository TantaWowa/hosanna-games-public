import { Hs2dGame } from '@hs-src/hosanna-game/hosanna2d/game';
import type { HosanaptorGameContext } from './HosanaptorGameContext';
import { HosanaptorMenuScene } from './HosanaptorMenuScene';
import { createHosanaptorSession } from './HosanaptorSession';

/**
 * Hosanaptor game shell. A thin Hs2dGame subclass whose only job is to push the
 * title scene; every screen (menu, level, pause) is a separate Hs2dScene on the
 * scene stack. The vertical-shooter SIMULATION lives in
 * `./game` and is driven by the level scene — this
 * shell owns no game state, no rendering, and no input handling.
 */
export class HosanaptorExampleGame extends Hs2dGame {
  constructor(context: HosanaptorGameContext) {
    super();
    this.replaceScene(new HosanaptorMenuScene(context, createHosanaptorSession(context)));
  }
}
