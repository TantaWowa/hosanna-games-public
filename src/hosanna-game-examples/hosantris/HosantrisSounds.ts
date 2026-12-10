import { HOSANTRIS_AUDIO as HOSANTRIS_AUDIO_ASSETS } from './HosantrisAssets';

type HosantrisSoundName = 'move' | 'rotate' | 'lock' | 'clear' | 'down' | 'gameOver';

const HOSANTRIS_AUDIO: Record<HosantrisSoundName, string> = {
  move: HOSANTRIS_AUDIO_ASSETS.move,
  rotate: HOSANTRIS_AUDIO_ASSETS.rotate,
  lock: HOSANTRIS_AUDIO_ASSETS.lock,
  clear: HOSANTRIS_AUDIO_ASSETS.clear,
  down: HOSANTRIS_AUDIO_ASSETS.down,
  gameOver: HOSANTRIS_AUDIO_ASSETS.gameOver,
};

interface GameSoundEffect {
  Trigger(volume?: number, streamIndex?: number): boolean;
}

export class HosantrisSounds {
  private sounds: Partial<Record<HosantrisSoundName, GameSoundEffect>> = {};
  private failedSounds: Partial<Record<HosantrisSoundName, boolean>> = {};

  play(name: HosantrisSoundName, volume = 50): void {
    const sound = this.getSound(name);
    if (!sound) {
      return;
    }
    try {
      sound.Trigger(volume, 0);
    } catch {
      this.failedSounds[name] = true;
    }
  }

  private getSound(name: HosantrisSoundName): GameSoundEffect | undefined {
    if (this.failedSounds[name]) {
      return undefined;
    }
    if (!this.sounds[name]) {
      try {
        const sound = CreateObject<GameSoundEffect>('roAudioResource', HOSANTRIS_AUDIO[name]);
        this.sounds[name] = sound;
      } catch (error) {
        console.warn(`[HosantrisSounds] Could not create sound "${name}"`, error);
        this.failedSounds[name] = true;
        return undefined;
      }
    }
    return this.sounds[name];
  }
}
