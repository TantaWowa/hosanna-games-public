import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '@hs-src/hosanna-game/audio/AudioManager';
import type { GameAssetBundleState } from '@hs-src/hosanna-game/assets/GameAssetBundleTypes';
import { registerHosanaptorRokuAudioResources } from './HosanaptorAudioRegistration';

class FakeSfxResource {
  triggered = 0;

  constructor(readonly uri: string) {}

  Trigger(): boolean {
    this.triggered++;
    return true;
  }

  GetMaxStreams(): number {
    return 8;
  }

  MaxSimulStreams(): number {
    return 8;
  }

  Stop(): void {}
}

class FakeMusicPlayer {
  contentList: unknown[] = [];
  played = 0;

  SetContentList(contentList: unknown[]): void {
    this.contentList = contentList;
  }

  SetLoop(_loop: boolean): void {}

  Play(): void {
    this.played++;
  }

  Pause(): void {}

  Resume(): void {}

  Stop(): void {}
}

class FakeExistingMusicResource {
  played = 0;

  PlayLoop(): boolean {
    this.played++;
    return true;
  }

  Trigger(): boolean {
    return this.PlayLoop();
  }

  Stop(): void {}
}

function readyHosanaptorBundle(): GameAssetBundleState {
  return {
    bundleId: 'hosanaptor',
    manifestUrl: 'https://hosanna-game-assets.vercel.app/asset-bundles/hosanaptor/asset-bundle.json',
    state: 'ready',
    manifest: {
      readyKeys: [
        'hosanaptor.sfx.menuMove',
        'hosanaptor.sfx.playerShoot',
        'hosanaptor.music.menu',
        'hosanaptor.music.level1',
      ],
      assets: {
        'hosanaptor.sfx.menuMove': {
          path: 'cachefs:/asset-bundles/hosanaptor/audio/menu-move.wav',
        },
        'hosanaptor.sfx.playerShoot': {
          path: 'cachefs:/asset-bundles/hosanaptor/audio/player-shoot.wav',
        },
        'hosanaptor.music.menu': {
          path: 'cachefs:/asset-bundles/hosanaptor/audio/menu.mp3',
          url: 'https://hosanna-game-assets.vercel.app/games/hosanaptor/v1/audio/music/menu.mp3',
        },
        'hosanaptor.music.level1': {
          path: 'cachefs:/asset-bundles/hosanaptor/audio/level-1.mp3',
          url: 'https://hosanna-game-assets.vercel.app/games/hosanaptor/v1/audio/music/level-1.mp3',
        },
      },
    },
  };
}

describe('Hosanaptor Roku audio registration', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('registers exact Hosanaptor sfx/music keys and fallback music aliases from a ready bundle', () => {
    const audioManager = new AudioManager({});
    const musicPlayers: FakeMusicPlayer[] = [];
    vi.stubGlobal('hs_native_roku', {});
    const sfxResources: FakeSfxResource[] = [];
    vi.stubGlobal('CreateObject', (type: string, uri?: string) => {
      if (type === 'roAudioPlayer') {
        const player = new FakeMusicPlayer();
        musicPlayers.push(player);
        return player;
      }
      if (type === 'roAudioResource') {
        const resource = new FakeSfxResource(uri ?? '');
        sfxResources.push(resource);
        return resource;
      }
      if (type === 'roTimespan') {
        return {
          TotalMilliseconds: () => 1000,
        };
      }
      return undefined;
    });
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);

    expect(registerHosanaptorRokuAudioResources([readyHosanaptorBundle()], audioManager)).toBe(true);

    expect(audioManager.playSfx('hosanaptor.sfx.menuMove')).toBe(true);
    expect(audioManager.playSfx('hosanaptor.sfx.playerShoot')).toBe(true);
    expect(audioManager.playMusic('hosanaptor.music.menu')).toBe(true);
    expect(audioManager.playMusic('hosanaptor.music.level1')).toBe(true);
    expect(audioManager.playMusic('hosanaptor.music')).toBe(true);
    expect(audioManager.playMusic('hosanaptor.audio.music')).toBe(true);
    expect(musicPlayers.length).toBe(1);
    expect(musicPlayers[0].contentList).toEqual([{ url: 'https://hosanna-game-assets.vercel.app/games/hosanaptor/v1/audio/music/menu.mp3' }]);
    expect(sfxResources.map((resource) => resource.uri)).toEqual([
      'cachefs:/asset-bundles/hosanaptor/audio/menu-move.wav',
      'cachefs:/asset-bundles/hosanaptor/audio/player-shoot.wav',
    ]);
    expect(infoSpy).toHaveBeenCalledWith(expect.stringContaining('[hosanaptor audio] registered sfx=2 music=2 existingSfx=0 existingMusic=0 aliases=2'));
  });

  it('treats exact Hosanaptor resources pre-registered by the shared Roku audio manager as ready', () => {
    const audioManager = new AudioManager({});
    audioManager.setResource('hosanaptor.sfx.menuMove', new FakeSfxResource('cachefs:/asset-bundles/hosanaptor/audio/menu-move.wav'));
    audioManager.setResource('hosanaptor.sfx.playerShoot', new FakeSfxResource('cachefs:/asset-bundles/hosanaptor/audio/player-shoot.wav'));
    audioManager.setResource('hosanaptor.music.menu', new FakeExistingMusicResource());
    audioManager.setResource('hosanaptor.music.level1', new FakeExistingMusicResource());
    vi.stubGlobal('hs_native_roku', {});
    const createdTypes: string[] = [];
    vi.stubGlobal('CreateObject', (type: string) => {
      createdTypes.push(type);
      if (type === 'roAudioPlayer') {
        return new FakeMusicPlayer();
      }
      return undefined;
    });

    expect(registerHosanaptorRokuAudioResources([readyHosanaptorBundle()], audioManager)).toBe(true);

    expect(audioManager.playSfx('hosanaptor.sfx.menuMove')).toBe(true);
    expect(audioManager.playMusic('hosanaptor.music.menu')).toBe(true);
    expect(audioManager.playMusic('hosanaptor.music')).toBe(true);
    expect(audioManager.playMusic('hosanaptor.audio.music')).toBe(true);
    expect(createdTypes).toEqual(['roAudioPlayer']);
  });

  it('does not register before the bundle is ready', () => {
    const audioManager = new AudioManager({});
    vi.stubGlobal('hs_native_roku', {});

    expect(registerHosanaptorRokuAudioResources([{
      ...readyHosanaptorBundle(),
      state: 'loading',
    }], audioManager)).toBe(false);

    expect(audioManager.getResource('hosanaptor.sfx.menuMove')).toBeUndefined();
  });
});
