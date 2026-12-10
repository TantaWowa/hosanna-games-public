/**
 * Bridges the engine's Hs2dProgressPersistence to the game-samples settings
 * context. Progress rides the same registry-backed settings key/value store
 * that mini-golf uses for unlocked courses (context.settings /
 * context.updateSetting) — no bespoke storage. One adapter serves every sample
 * game; each game's progress lives under its own settings key.
 */
import type { Hs2dProgressPersistence } from '@hs-src/hosanna-game/economy';
import type { GameExampleContext } from './types';

export type GameProgressContext = Pick<GameExampleContext, 'settings' | 'updateSetting'>;

function progressKey(gameId: string): string {
  // No dots: the settings registry treats a dotted key as a nested path, so
  // 'progress.native-shoot-em-up' would collapse to a 'progress' key on load.
  return 'progress_' + gameId;
}

export class GameProgressPersistence implements Hs2dProgressPersistence {
  constructor(private readonly context: GameProgressContext) {}

  readProgress(gameId: string): unknown {
    const settings = this.context.settings;
    return settings ? settings[progressKey(gameId)] : undefined;
  }

  writeProgress(gameId: string, data: unknown): void {
    if (this.context.updateSetting) {
      this.context.updateSetting(progressKey(gameId), data);
    }
  }
}
