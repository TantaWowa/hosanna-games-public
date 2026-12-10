import type { GameController, GameScreen } from '../../hosanna-game/core/types';
import type { GameInput } from '../../hosanna-game/core/GameInput';
import type { GameExampleContext } from '../types';
import type { DiagnosticLabContext } from './DiagnosticLabDraw';
import { ParticleRigController } from './ParticleRigController';

export class ParticleLabController implements GameController {
  private readonly delegate: ParticleRigController;

  constructor(context: DiagnosticLabContext) {
    this.delegate = new ParticleRigController(context as unknown as GameExampleContext);
  }

  update(deltaMs: number, inputs: GameInput[]): void {
    this.delegate.update(deltaMs, inputs);
  }

  render(screen: GameScreen): void {
    this.delegate.render(screen);
  }
}
