import type { AudioManager } from '@hs-src/hosanna-game/audio/AudioManager';
import {
  HOSANAPTOR_MUSIC,
  HOSANAPTOR_SFX,
  HosanaptorMusicId,
  HosanaptorSfxId,
} from './game/HosanaptorAudioAssets';

const MIN_VOLUME = 0;
const MAX_UNIT_VOLUME = 1;
const BASE_VOLUME_SCALE = 100;
const SFX_STREAMS = 3;

function clampUnit(value: number): number {
  if (value < MIN_VOLUME) {
    return MIN_VOLUME;
  }
  if (value > MAX_UNIT_VOLUME) {
    return MAX_UNIT_VOLUME;
  }
  return value;
}

export function hosanaptorSfxSoundKey(id: HosanaptorSfxId): string {
  return 'hosanaptor.sfx.' + id;
}

export function hosanaptorMusicSoundKey(id: HosanaptorMusicId): string {
  return 'hosanaptor.music.' + id;
}

export class HosanaptorGameAudio {
  private masterVolume = 1;
  private sfxVolume = 1;
  private musicVolume = 0.1;
  private enabled = true;
  private sfxMuted = false;
  private musicMuted = false;
  private desiredMusicId: HosanaptorMusicId | undefined = undefined;
  private currentMusicId: HosanaptorMusicId | undefined = undefined;
  private nextStreamIndex = 0;
  private nudgeElapsedMs = 0;
  // Web-only autoplay self-heal (see update()). On Roku each playMusic call costs real
  // frame time and there is no autoplay policy, so the platform entry disables it.
  private autoplayNudgeEnabled = true;

  constructor(private readonly audioManager: AudioManager) {
  }

  preload(): void {
    // AudioManager resources are created by the platform entrypoint from the asset bundle.
  }

  playSfx(id: HosanaptorSfxId, volumeScale = 1): void {
    if (!this.isSfxAudible()) {
      return;
    }
    const entry = HOSANAPTOR_SFX[id];
    const volume = this.scaledVolume(entry.volume, this.sfxVolume, volumeScale);
    this.audioManager.playSfx(hosanaptorSfxSoundKey(id), volume, this.nextSfxStreamIndex());
  }

  playAll(ids: HosanaptorSfxId[]): void {
    // Per-frame trigger budget: each native audio Trigger costs real frame time on
    // device (measured 3-8ms/frame during level-5 combat storms with unbounded SFX).
    // Two triggers per frame keeps the soundscape while bounding the cost — denser
    // event bursts simply drop the surplus (they are inaudible in the mix anyway).
    let triggered = 0;
    for (const id of ids) {
      if (triggered >= 2) {
        return;
      }
      this.playSfx(id);
      triggered++;
    }
  }

  playMusic(id: HosanaptorMusicId): void {
    this.desiredMusicId = id;
  }

  restartMusic(id: HosanaptorMusicId): void {
    this.desiredMusicId = id;
    if (this.currentMusicId !== undefined) {
      this.audioManager.stopMusic();
      this.currentMusicId = undefined;
    }
  }

  stopMusic(): void {
    this.desiredMusicId = undefined;
  }

  update(_deltaMs: number): void {
    const want = this.isMusicAudible() ? this.desiredMusicId : undefined;

    if (want === this.currentMusicId) {
      if (want !== undefined && this.autoplayNudgeEnabled) {
        // Nudge the manager even when we believe the track is already on: a start that
        // the browser blocked under its autoplay policy reports success but never
        // plays, and the manager can only self-heal (retry after the first user
        // gesture) if it keeps being asked. No-op when audio is genuinely playing.
        // Throttled to ~2/second — healing within half a second of the first user
        // gesture is just as good, and the per-frame call chain costs frame budget.
        this.nudgeElapsedMs += _deltaMs;
        if (this.nudgeElapsedMs >= 450) {
          this.nudgeElapsedMs = 0;
          const entry = HOSANAPTOR_MUSIC[want];
          this.audioManager.playMusic(hosanaptorMusicSoundKey(want), this.scaledVolume(entry.volume, this.musicVolume, 1));
        }
      }
      return;
    }

    if (want === undefined) {
      this.audioManager.stopMusic();
      this.currentMusicId = undefined;
      return;
    }

    if (want !== undefined) {
      const entry = HOSANAPTOR_MUSIC[want];
      const volume = this.scaledVolume(entry.volume, this.musicVolume, 1);
      const previous = this.currentMusicId;
      if (this.audioManager.playMusic(hosanaptorMusicSoundKey(want), volume)) {
        this.currentMusicId = want;
      } else if (previous !== undefined && previous !== want) {
        const previousEntry = HOSANAPTOR_MUSIC[previous];
        const previousVolume = this.scaledVolume(previousEntry.volume, this.musicVolume, 1);
        if (this.audioManager.playMusic(hosanaptorMusicSoundKey(previous), previousVolume)) {
          this.currentMusicId = previous;
        } else {
          this.currentMusicId = undefined;
        }
      }
    }
  }

  setAutoplayNudgeEnabled(enabled: boolean): void {
    this.autoplayNudgeEnabled = enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.reconcileAudibility();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setMuted(muted: boolean): void {
    this.sfxMuted = muted;
    this.musicMuted = muted;
    this.reconcileAudibility();
  }

  isMuted(): boolean {
    return this.sfxMuted && this.musicMuted;
  }

  toggleMuted(): boolean {
    this.setMuted(!this.isMuted());
    return this.isMuted();
  }

  setSfxMuted(muted: boolean): void {
    this.sfxMuted = muted;
  }

  isSfxMuted(): boolean {
    return this.sfxMuted;
  }

  toggleSfxMuted(): boolean {
    this.setSfxMuted(!this.sfxMuted);
    return this.sfxMuted;
  }

  setMusicMuted(muted: boolean): void {
    this.musicMuted = muted;
    this.reconcileAudibility();
  }

  isMusicMuted(): boolean {
    return this.musicMuted;
  }

  toggleMusicMuted(): boolean {
    this.setMusicMuted(!this.musicMuted);
    return this.musicMuted;
  }

  setMasterVolume(value: number): void {
    this.masterVolume = clampUnit(value);
    this.reconcileAudibility();
  }

  setSfxVolume(value: number): void {
    this.sfxVolume = clampUnit(value);
  }

  getSfxVolume(): number {
    return this.sfxVolume;
  }

  setMusicVolume(value: number): void {
    const wasPlaying = this.currentMusicId !== undefined;
    this.musicVolume = clampUnit(value);
    if (wasPlaying) {
      this.audioManager.stopMusic();
      this.currentMusicId = undefined;
    }
    this.reconcileAudibility();
  }

  getMusicVolume(): number {
    return this.musicVolume;
  }

  isAudible(): boolean {
    return this.isSfxAudible() || this.isMusicAudible();
  }

  isSfxAudible(): boolean {
    return this.enabled && !this.sfxMuted;
  }

  isMusicAudible(): boolean {
    return this.enabled && !this.musicMuted;
  }

  private reconcileAudibility(): void {
    if (!this.isMusicAudible()) {
      this.audioManager.stopMusic();
      this.currentMusicId = undefined;
    }
  }

  private scaledVolume(baseVolume: number, channelVolume: number, volumeScale: number): number {
    const unitVolume = (baseVolume / BASE_VOLUME_SCALE) * this.masterVolume * channelVolume * clampUnit(volumeScale);
    return clampUnit(unitVolume);
  }

  private nextSfxStreamIndex(): number {
    const streamIndex = this.nextStreamIndex;
    this.nextStreamIndex = (this.nextStreamIndex + 1) % SFX_STREAMS;
    return streamIndex;
  }
}
