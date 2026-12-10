import { HosanarioGameSound } from './HosanarioGame';
import { HOSANARIO_AUDIO } from './HosanarioAssets';

const SOUND_VOLUME: Record<HosanarioGameSound, number> = {
  jump: 42,
  land: 26,
  stomp: 52,
  death: 58,
  coin: 34,
  win: 62,
  checkpoint: 55,
  gameOver: 60,
};

const SOUND_URI: Record<HosanarioGameSound, string> = {
  jump: HOSANARIO_AUDIO.jump,
  land: HOSANARIO_AUDIO.land,
  stomp: HOSANARIO_AUDIO.stomp,
  death: HOSANARIO_AUDIO.death,
  coin: HOSANARIO_AUDIO.coin,
  win: HOSANARIO_AUDIO.win,
  checkpoint: HOSANARIO_AUDIO.checkpoint,
  gameOver: HOSANARIO_AUDIO.gameOver,
};

interface GameSoundEffect {
  uri: string;
  volume: number;
  control: string;
}

export class HosanarioSounds {
  private sounds: Partial<Record<HosanarioGameSound, GameSoundEffect>> = {};

  /** Plays the snapshot's sound event ring (count-bounded, not length). */
  playAll(events: HosanarioGameSound[], count: number): void {
    for (let i = 0; i < count; i++) {
      this.play(events[i]);
    }
  }

  play(name: HosanarioGameSound): void {
    const sound = this.getSound(name);
    if (!sound) {
      return;
    }
    sound.volume = SOUND_VOLUME[name];
    sound.control = 'stop';
    sound.control = 'play';
  }

  private getSound(name: HosanarioGameSound): GameSoundEffect | undefined {
    if (!this.sounds[name]) {
      try {
        const sound = CreateObject<GameSoundEffect>('roSGNode', 'SoundEffect');
        sound.uri = SOUND_URI[name];
        this.sounds[name] = sound;
      } catch (error) {
        console.warn(`[HosanarioSounds] Could not create sound "${name}"`, error);
        return undefined;
      }
    }
    return this.sounds[name];
  }
}
