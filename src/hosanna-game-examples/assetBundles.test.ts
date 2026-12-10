import { describe, expect, it } from 'vitest';
import { AudioManager } from '@hs-src/hosanna-game/audio/AudioManager';
import { resolveGameAssetUri } from './assetBundles';
import type { GameExampleContext } from './types';

function context(): GameExampleContext {
  return {
    screenWidth: 1280,
    screenHeight: 720,
    targetProfile: 'roku',
    audioManager: new AudioManager({}),
    settings: { musicVolume: 0.7, sfxVolume: 1, fps: 60 },
    assetBundles: [
      {
        bundleId: 'mini-golf',
        manifestUrl: 'http://example.test/asset-bundles/mini-golf/asset-bundle.json',
        state: 'ready',
        manifest: {
          assets: {
            'tile.fairway': {
              key: 'tile.fairway',
              url: 'http://example.test/asset-bundles/mini-golf/images/fairway.png',
              path: 'tmp:/hosanna-assets/mini-golf/fairway.png',
              state: 'ready',
            },
          },
        },
      },
    ],
    navigateToGame: () => undefined,
    navigateToMenu: () => undefined,
    updateSetting: () => undefined,
  navigateToSettings: () => undefined,
  };
}

describe('asset bundle URI resolution', () => {
  it('maps legacy package asset-bundle URIs to downloaded bundle paths', () => {
    expect(resolveGameAssetUri(context(), 'pkg:/asset-bundles/mini-golf/images/fairway.png'))
      .toBe('tmp:/hosanna-assets/mini-golf/fairway.png');
  });

  it('leaves unknown URIs unchanged', () => {
    expect(resolveGameAssetUri(context(), 'pkg:/asset-bundles/mini-golf/images/missing.png'))
      .toBe('pkg:/asset-bundles/mini-golf/images/missing.png');
  });

  it('maps diagnostic tilemap package URIs to its own downloaded bundle paths', () => {
    const ctx = context();
    ctx.assetBundles = [
      {
        bundleId: 'diagnostic-tilemap',
        manifestUrl: 'http://example.test/asset-bundles/diagnostic-tilemap/asset-bundle.json',
        state: 'ready',
        manifest: {
          assets: {
            'tile.fairway': {
              key: 'tile.fairway',
              url: 'http://example.test/asset-bundles/diagnostic-tilemap/images/fairway.png',
              fileName: 'images/fairway.png',
              path: 'tmp:/hosanna-assets/diagnostic-tilemap/images/fairway.png',
              state: 'ready',
            },
          },
        },
      },
    ];

    expect(resolveGameAssetUri(ctx, 'pkg:/asset-bundles/diagnostic-tilemap/images/fairway.png'))
      .toBe('tmp:/hosanna-assets/diagnostic-tilemap/images/fairway.png');
  });
});
