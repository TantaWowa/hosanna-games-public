import { type AudioManager, type GameAudioResource } from '@hs-src/hosanna-game/audio/AudioManager';
import type { GameAssetBundleState } from '@hs-src/hosanna-game/assets/GameAssetBundleTypes';

const HOSANAPTOR_BUNDLE_ID = 'hosanaptor';
const HOSANAPTOR_SFX_PREFIX = 'hosanaptor.sfx.';
const HOSANAPTOR_MUSIC_PREFIX = 'hosanaptor.music.';
let hasLoggedHosanaptorAudioRegistration = false;

interface HosanaptorAudioAsset {
  key?: string;
  path?: string;
  url?: string;
  fileName?: string;
  state?: string;
}

interface HosanaptorReadyManifest {
  readyKeys?: string[];
  assets?: Record<string, HosanaptorAudioAsset> | HosanaptorAudioAsset[];
}

interface HosanaptorRokuAudioPlayer {
  SetContentList(content: { url: string }[]): void;
  SetLoop(loop: boolean): void;
  Play(): void;
  Pause(): void;
  Resume(): void;
  Stop(): void;
}

interface HosanaptorRokuAudioResource {
  Trigger(volume: number, streamIndex: number): void;
  MaxSimulStreams?(): number;
}

export function registerHosanaptorRokuAudioResources(assetBundles: GameAssetBundleState[], audioManager: AudioManager): boolean {
  const bundle = findReadyHosanaptorBundle(assetBundles);
  if (!bundle) {
    return false;
  }
  const manifest = bundle.manifest as HosanaptorReadyManifest | undefined;
  const readyKeys = manifest?.readyKeys;
  if (!readyKeys || readyKeys.length === 0) {
    return false;
  }
  const musicPlayer = CreateObject<HosanaptorRokuAudioPlayer>('roAudioPlayer');
  const assets = getReadyAssets(manifest);
  let sfxRegistered = 0;
  let musicRegistered = 0;
  let existingSfx = 0;
  let existingMusic = 0;
  for (let i = 0; i < assets.length; i++) {
    const asset = assets[i];
    const key = asset.key === undefined ? '' : asset.key;
    if (!isAudioAsset(asset)) {
      continue;
    }
    if (audioManager.getResource(key)) {
      if (isMusicKey(key)) {
        existingMusic++;
      } else {
        existingSfx++;
      }
      continue;
    }
    const uri = audioUri(bundle.bundleId, asset);
    const resource = createAudioResource(key, uri, musicPlayer);
    if (!resource) {
      continue;
    }
    audioManager.setResource(key, resource);
    if (isMusicKey(key)) {
      musicRegistered++;
    } else {
      sfxRegistered++;
    }
  }
  const aliasRegistered = registerMusicAlias(audioManager, 'hosanaptor.music', 'hosanaptor.music.menu')
    + registerMusicAlias(audioManager, 'hosanaptor.audio.music', 'hosanaptor.music.menu');
  const exactAvailable = sfxRegistered + musicRegistered + existingSfx + existingMusic;
  if (exactAvailable > 0 && !hasLoggedHosanaptorAudioRegistration) {
    hasLoggedHosanaptorAudioRegistration = true;
    console.info('[hosanaptor audio] registered sfx=' + String(sfxRegistered)
      + ' music=' + String(musicRegistered)
      + ' existingSfx=' + String(existingSfx)
      + ' existingMusic=' + String(existingMusic)
      + ' aliases=' + String(aliasRegistered));
  }
  return exactAvailable > 0;
}

function registerMusicAlias(audioManager: AudioManager, alias: string, sourceKey: string): number {
  if (audioManager.getResource(alias)) {
    return 1;
  }
  const source = audioManager.getResource(sourceKey);
  if (!source) {
    return 0;
  }
  audioManager.setResource(alias, source);
  return 1;
}

function findReadyHosanaptorBundle(assetBundles: GameAssetBundleState[]): GameAssetBundleState | undefined {
  for (let i = 0; i < assetBundles.length; i++) {
    const bundle = assetBundles[i];
    if (bundle.bundleId === HOSANAPTOR_BUNDLE_ID && bundle.state === 'ready' && bundle.manifest) {
      return bundle;
    }
  }
  return undefined;
}

function getReadyAssets(manifest: HosanaptorReadyManifest | undefined): HosanaptorAudioAsset[] {
  if (!manifest || !manifest.assets) {
    return [];
  }
  if (Array.isArray(manifest.assets)) {
    return manifest.assets;
  }
  const keys = manifest.readyKeys;
  if (!keys) {
    return [];
  }
  const assets: HosanaptorAudioAsset[] = [];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const asset = manifest.assets[key];
    if (asset) {
      assets.push({
        key: asset.key === undefined ? key : asset.key,
        path: asset.path,
        url: asset.url,
        fileName: asset.fileName,
        state: asset.state,
      });
    }
  }
  return assets;
}

function isAudioAsset(asset: HosanaptorAudioAsset): boolean {
  const key = asset.key === undefined ? '' : asset.key;
  if (key.indexOf(HOSANAPTOR_SFX_PREFIX) !== 0 && key.indexOf(HOSANAPTOR_MUSIC_PREFIX) !== 0) {
    return false;
  }
  const text = `${asset.path ?? ''} ${asset.url ?? ''} ${asset.fileName ?? ''}`.toLowerCase();
  return text.indexOf('.wav') >= 0 || text.indexOf('.mp3') >= 0 || text.indexOf('.m4a') >= 0;
}

function audioUri(bundleId: string, asset: HosanaptorAudioAsset): string {
  if (asset.path && asset.path !== '') {
    if (!isMusicKey(asset.key ?? '')) {
      return asset.path;
    }
  }
  const url = asset.url === undefined ? '' : asset.url;
  if (isMusicKey(asset.key ?? '') && (url.indexOf('http://') === 0 || url.indexOf('https://') === 0)) {
    return url;
  }
  if (asset.fileName && asset.fileName !== '') {
    return 'pkg:/asset-bundles/' + bundleId + '/' + asset.fileName;
  }
  return url;
}

function createAudioResource(key: string, uri: string, musicPlayer: HosanaptorRokuAudioPlayer): GameAudioResource | undefined {
  if (uri === '') {
    return undefined;
  }
  if (isMusicKey(key) || isMusicUri(uri)) {
    return new HosanaptorRokuMusicResource(musicPlayer, uri);
  }
  const resource = CreateObject<HosanaptorRokuAudioResource>('roAudioResource', uri);
  if (!resource) {
    return undefined;
  }
  return new HosanaptorRokuSfxResource(resource);
}

function isMusicKey(key: string): boolean {
  return key.indexOf(HOSANAPTOR_MUSIC_PREFIX) === 0;
}

function isMusicUri(uri: string): boolean {
  const lower = String(uri).toLowerCase();
  return hasSuffix(lower, '.mp3') || hasSuffix(lower, '.m4a');
}

function audioVolume(volume: number): number {
  const clamped = volume <= 1 ? Math.max(0, Math.min(1, volume)) : Math.max(0, Math.min(100, volume / 100));
  return Math.floor(Math.sqrt(clamped) * 100);
}

class HosanaptorRokuSfxResource implements GameAudioResource {
  constructor(private readonly resource: HosanaptorRokuAudioResource) {}

  Trigger(volume = 1, streamIndex = 0): boolean {
    this.resource.Trigger(audioVolume(volume), streamIndex);
    return true;
  }

  Stop(): void {
    // roAudioResource effects finish naturally.
  }

  GetMaxStreams(): number {
    if (this.resource.MaxSimulStreams) {
      return this.resource.MaxSimulStreams();
    }
    return 8;
  }
}

class HosanaptorRokuMusicResource implements GameAudioResource {
  constructor(
    private readonly player: HosanaptorRokuAudioPlayer,
    private readonly uri: string
  ) {}

  Trigger(volume = 1, _streamIndex = 0): boolean {
    return this.PlayLoop(volume);
  }

  PlayLoop(_volume = 1): boolean {
    this.player.SetContentList([{ url: this.uri }]);
    this.player.SetLoop(true);
    this.player.Play();
    return true;
  }

  Pause(): boolean {
    this.player.Pause();
    return true;
  }

  Resume(): boolean {
    this.player.Resume();
    return true;
  }

  Stop(): void {
    this.player.Stop();
  }
}

function hasSuffix(value: string, suffix: string): boolean {
  return value.length >= suffix.length && value.substring(value.length - suffix.length) === suffix;
}
