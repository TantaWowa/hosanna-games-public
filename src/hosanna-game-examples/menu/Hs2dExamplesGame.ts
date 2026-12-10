import { Hs2dGame, type Hs2dScene } from '@hs-src/hosanna-game/hosanna2d/game';

export class Hs2dExamplesGame extends Hs2dGame {
  constructor(scene: Hs2dScene) {
    super();
    this.replaceScene(scene);
  }
}
