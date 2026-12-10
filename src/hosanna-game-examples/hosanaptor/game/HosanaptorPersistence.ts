import type { HosanaptorGame, HosanaptorSaveState } from './HosanaptorGame';

const HOSANAPTOR_REGISTRY_SECTION = 'hosanaptor';
const HOSANAPTOR_HIGH_SCORE_KEY = 'highScore';
const HOSANAPTOR_BEST_LEVEL_KEY = 'bestLevel';
const HOSANAPTOR_MUTED_KEY = 'audioMuted';
const HOSANAPTOR_SFX_MUTED_KEY = 'sfxMuted';
const HOSANAPTOR_MUSIC_MUTED_KEY = 'musicMuted';
const HOSANAPTOR_SFX_VOLUME_KEY = 'sfxVolume';
const HOSANAPTOR_MUSIC_VOLUME_KEY = 'musicVolume';
const HOSANAPTOR_AUDIO_DEFAULTS_VERSION_KEY = 'audioDefaultsVersion';
const HOSANAPTOR_SAVE_KEY = 'saveState';
const HOSANAPTOR_HINTS_SEEN_KEY = 'hintsSeen';
const DEFAULT_SFX_MUTED = false;
const DEFAULT_MUSIC_MUTED = false;
const DEFAULT_SFX_VOLUME = 1;
// 0.1 was effectively inaudible; bumping the default re-applies via the version gate.
const DEFAULT_MUSIC_VOLUME = 0.4;
const AUDIO_DEFAULTS_VERSION = 3;

interface RegistrySection {
  Exists(key: string): boolean;
  Read(key: string): string;
  Write(key: string, value: string): void;
  Delete(key: string): void;
  Flush(): void;
}

function getSection(sectionName: string): RegistrySection | undefined {
  try {
    return CreateObject<RegistrySection | undefined>('roRegistrySection', sectionName.toLowerCase());
  } catch {
    return undefined;
  }
}

function readJson<T>(sectionName: string, key: string): T | undefined {
  const section = getSection(sectionName);
  if (!section?.Exists(key.toLowerCase())) {
    return undefined;
  }
  try {
    const raw = section.Read(key.toLowerCase());
    if (raw === '' || raw == null) {
      return undefined;
    }
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

function writeJson(sectionName: string, key: string, value: unknown): void {
  const section = getSection(sectionName);
  if (!section) {
    return;
  }
  section.Write(key.toLowerCase(), JSON.stringify(value));
  section.Flush();
}

function deleteKey(sectionName: string, key: string): void {
  const section = getSection(sectionName);
  if (section?.Exists(key.toLowerCase())) {
    section.Delete(key.toLowerCase());
    section.Flush();
  }
}

function readNumber(sectionName: string, key: string): number {
  const value = readJson<number>(sectionName, key);
  return typeof value === 'number' && value > 0 ? value : 0;
}

function readUnitNumber(sectionName: string, key: string, defaultValue: number): number {
  const value = readJson<number>(sectionName, key);
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return defaultValue;
  }
  if (value < 0) {
    return 0;
  }
  if (value > 1) {
    return 1;
  }
  return value;
}

function readBool(sectionName: string, key: string, defaultValue: boolean): boolean {
  const value = readJson<boolean | undefined>(sectionName, key);
  return typeof value === 'boolean' ? value : defaultValue;
}

export class HosanaptorPersistence {
  private lastPersistedSfxMuted = DEFAULT_SFX_MUTED;
  private lastPersistedMusicMuted = DEFAULT_MUSIC_MUTED;
  private lastPersistedSfxVolume = DEFAULT_SFX_VOLUME;
  private lastPersistedMusicVolume = DEFAULT_MUSIC_VOLUME;
  private hasPersistedAudioSnapshot = false;

  load(game: HosanaptorGame): { sfxMuted: boolean; musicMuted: boolean; sfxVolume: number; musicVolume: number } {
    const highScore = readNumber(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_HIGH_SCORE_KEY);
    const bestLevel = readNumber(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_BEST_LEVEL_KEY);
    game.setPersistedRecords(highScore, bestLevel);
    game.setPersistedSave(this.readSaveState());
    const legacyMuted = readBool(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_MUTED_KEY, DEFAULT_MUSIC_MUTED);
    const audioDefaultsVersion = readNumber(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_AUDIO_DEFAULTS_VERSION_KEY);
    const shouldApplyAudioDefaults = audioDefaultsVersion < AUDIO_DEFAULTS_VERSION;
    const sfxMuted = shouldApplyAudioDefaults
      ? DEFAULT_SFX_MUTED
      : readBool(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_SFX_MUTED_KEY, DEFAULT_SFX_MUTED);
    const musicMuted = shouldApplyAudioDefaults
      ? DEFAULT_MUSIC_MUTED
      : readBool(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_MUSIC_MUTED_KEY, legacyMuted);
    const sfxVolume = shouldApplyAudioDefaults
      ? DEFAULT_SFX_VOLUME
      : readUnitNumber(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_SFX_VOLUME_KEY, DEFAULT_SFX_VOLUME);
    const musicVolume = shouldApplyAudioDefaults
      ? DEFAULT_MUSIC_VOLUME
      : readUnitNumber(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_MUSIC_VOLUME_KEY, DEFAULT_MUSIC_VOLUME);
    if (shouldApplyAudioDefaults) {
      writeJson(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_SFX_MUTED_KEY, sfxMuted);
      writeJson(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_MUSIC_MUTED_KEY, musicMuted);
      writeJson(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_SFX_VOLUME_KEY, sfxVolume);
      writeJson(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_MUSIC_VOLUME_KEY, musicVolume);
      writeJson(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_AUDIO_DEFAULTS_VERSION_KEY, AUDIO_DEFAULTS_VERSION);
    }
    this.lastPersistedSfxMuted = sfxMuted;
    this.lastPersistedMusicMuted = musicMuted;
    this.lastPersistedSfxVolume = sfxVolume;
    this.lastPersistedMusicVolume = musicVolume;
    this.hasPersistedAudioSnapshot = true;
    return { sfxMuted, musicMuted, sfxVolume, musicVolume };
  }

  persistAfterTick(game: HosanaptorGame, sfxMuted: boolean, musicMuted: boolean, sfxVolume: number, musicVolume: number, audioSettingsDirty: boolean): void {
    if (game.takePersistDirty()) {
      writeJson(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_HIGH_SCORE_KEY, game.getPersistedHighScore());
      writeJson(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_BEST_LEVEL_KEY, game.getPersistedBestLevel());
    }
    const shouldPersistAudio = audioSettingsDirty || !this.hasPersistedAudioSnapshot;
    if (shouldPersistAudio || this.lastPersistedSfxMuted !== sfxMuted) {
      writeJson(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_SFX_MUTED_KEY, sfxMuted);
      this.lastPersistedSfxMuted = sfxMuted;
    }
    if (shouldPersistAudio || this.lastPersistedMusicMuted !== musicMuted) {
      writeJson(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_MUSIC_MUTED_KEY, musicMuted);
      this.lastPersistedMusicMuted = musicMuted;
    }
    if (shouldPersistAudio || this.lastPersistedSfxVolume !== sfxVolume) {
      writeJson(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_SFX_VOLUME_KEY, sfxVolume);
      this.lastPersistedSfxVolume = sfxVolume;
    }
    if (shouldPersistAudio || this.lastPersistedMusicVolume !== musicVolume) {
      writeJson(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_MUSIC_VOLUME_KEY, musicVolume);
      this.lastPersistedMusicVolume = musicVolume;
    }
    this.hasPersistedAudioSnapshot = true;
    if (game.takeSavePersistDirty()) {
      const save = game.getSaveState();
      if (save !== undefined) {
        writeJson(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_SAVE_KEY, save);
      } else {
        deleteKey(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_SAVE_KEY);
      }
    }
  }

  // First-run onboarding hints: shown once during the first real level-1 run, then
  // never again.
  loadHintsSeen(): boolean {
    return readBool(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_HINTS_SEEN_KEY, false);
  }

  markHintsSeen(): void {
    writeJson(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_HINTS_SEEN_KEY, true);
  }

  private readSaveState(): HosanaptorSaveState | undefined {
    const value = readJson<HosanaptorSaveState | undefined>(HOSANAPTOR_REGISTRY_SECTION, HOSANAPTOR_SAVE_KEY);
    return value == null ? undefined : value;
  }
}
