import { HosanaptorGame } from './game/HosanaptorGame';
import { HosanaptorPersistence } from './game/HosanaptorPersistence';
import type { HosanaptorGameContext } from './HosanaptorGameContext';
import { registerHosanaptorRokuAudioResources } from './HosanaptorAudioRegistration';
import { HosanaptorGameAudio } from './HosanaptorGameAudio';

const ROKU_MAX_ENEMIES = 6;
const ROKU_MAX_PLAYER_PROJECTILES = 24;
const ROKU_MAX_ENEMY_PROJECTILES = 6;

export class HosanaptorSession {
  readonly sim: HosanaptorGame;
  readonly audio: HosanaptorGameAudio;
  readonly persistence: HosanaptorPersistence;
  private audioSettingsDirty = false;
  private audioResourcesRegistered = false;

  constructor(context: HosanaptorGameContext) {
    this.sim = new HosanaptorGame();
    if (context.targetProfile === 'roku') {
      this.sim.setPerformanceBudget(ROKU_MAX_ENEMIES, ROKU_MAX_PLAYER_PROJECTILES, ROKU_MAX_ENEMY_PROJECTILES);
    }
    this.audio = new HosanaptorGameAudio(context.audioManager);
    if (context.targetProfile === 'roku') {
      // No autoplay policy on device — the periodic playMusic nudge only burns frame time.
      this.audio.setAutoplayNudgeEnabled(false);
    }
    this.persistence = new HosanaptorPersistence();
    const settings = this.persistence.load(this.sim);
    this.audio.setSfxMuted(settings.sfxMuted);
    this.audio.setMusicMuted(settings.musicMuted);
    this.audio.setSfxVolume(settings.sfxVolume);
    this.audio.setMusicVolume(settings.musicVolume);
  }

  ensureAudioResources(context: HosanaptorGameContext): boolean {
    if (this.audioResourcesRegistered) {
      return true;
    }
    if (context.targetProfile !== 'roku') {
      this.audioResourcesRegistered = true;
      return true;
    }
    this.audioResourcesRegistered = registerHosanaptorRokuAudioResources(context.assetBundles, context.audioManager);
    return this.audioResourcesRegistered;
  }

  markAudioSettingsDirty(): void {
    this.audioSettingsDirty = true;
  }

  persist(): void {
    this.persistence.persistAfterTick(
      this.sim,
      this.audio.isSfxMuted(),
      this.audio.isMusicMuted(),
      this.audio.getSfxVolume(),
      this.audio.getMusicVolume(),
      this.audioSettingsDirty
    );
    this.audioSettingsDirty = false;
  }
}

export function createHosanaptorSession(context: HosanaptorGameContext): HosanaptorSession {
  return new HosanaptorSession(context);
}
