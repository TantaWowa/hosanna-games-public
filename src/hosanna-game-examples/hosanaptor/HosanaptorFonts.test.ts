import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '@hs-src/hosanna-game/audio/AudioManager';
import type { HosanaptorGameContext } from './HosanaptorGameContext';

const FONT_URIS = [
  'pkg:/asset-bundles/hosanaptor/fonts/Orbitron-Bold.ttf',
  'pkg:/asset-bundles/hosanaptor/fonts/Orbitron-Medium.ttf',
  'pkg:/asset-bundles/hosanaptor/fonts/Oxanium-Regular.ttf',
  'pkg:/asset-bundles/hosanaptor/fonts/Oxanium-Bold.ttf',
  'pkg:/asset-bundles/hosanaptor/fonts/Oxanium-SemiBold.ttf',
];

function context(state: 'loading' | 'ready', targetProfile: HosanaptorGameContext['targetProfile'] = 'roku'): HosanaptorGameContext {
  const assets: Record<string, { path: string; state: 'ready' }> = {};
  for (let i = 0; i < FONT_URIS.length; i++) {
    assets[FONT_URIS[i]] = {
      path: 'cachefs:/hosanna-assets/hosanaptor/font-' + String(i) + '.ttf',
      state: 'ready',
    };
  }
  return {
    screenWidth: 1280,
    screenHeight: 720,
    audioManager: new AudioManager({}),
    assetBundles: [{
      bundleId: 'hosanaptor',
      manifestUrl: 'https://hosanna-game-assets.vercel.app/asset-bundles/hosanaptor/asset-bundle.json',
      state,
      manifest: { assets },
    }],
    targetProfile,
    navigateToMenu: () => undefined,
  };
}

describe('HosanaptorFonts', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('registers packaged font files immediately on Roku', async () => {
    const registeredUris: string[] = [];
    vi.stubGlobal('CreateObject', (type: string) => {
      if (type === 'roFontRegistry') {
        return {
          Register: (uri: string) => {
            registeredUris.push(uri);
            return true;
          },
          GetFont: () => ({ GetOneLineWidth: () => 0 }),
          GetDefaultFont: () => ({ GetOneLineWidth: () => 0 }),
        };
      }
      return undefined;
    });
    const { ensureHosanaptorFonts } = await import('./HosanaptorFonts');

    expect(ensureHosanaptorFonts(context('loading', 'roku'))).toBe(true);
    expect(registeredUris).toEqual(FONT_URIS);
  });

  it('waits for the Hosanaptor bundle before registering remote fonts off Roku', async () => {
    const registeredUris: string[] = [];
    vi.stubGlobal('CreateObject', (type: string) => {
      if (type === 'roFontRegistry') {
        return {
          Register: (uri: string) => {
            registeredUris.push(uri);
            return true;
          },
          GetFont: () => ({ GetOneLineWidth: () => 0 }),
          GetDefaultFont: () => ({ GetOneLineWidth: () => 0 }),
        };
      }
      return undefined;
    });
    const { ensureHosanaptorFonts } = await import('./HosanaptorFonts');

    expect(ensureHosanaptorFonts(context('loading', 'web'))).toBe(false);
    expect(registeredUris).toEqual([]);
  });

  it('registers resolved cachefs font files off Roku', async () => {
    const registeredUris: string[] = [];
    vi.stubGlobal('CreateObject', (type: string) => {
      if (type === 'roFontRegistry') {
        return {
          Register: (uri: string) => {
            registeredUris.push(uri);
            return true;
          },
          GetFont: () => ({ GetOneLineWidth: () => 0 }),
          GetDefaultFont: () => ({ GetOneLineWidth: () => 0 }),
        };
      }
      return undefined;
    });
    const { ensureHosanaptorFonts } = await import('./HosanaptorFonts');

    expect(ensureHosanaptorFonts(context('ready', 'web'))).toBe(true);
    expect(registeredUris).toEqual([
      'cachefs:/hosanna-assets/hosanaptor/font-0.ttf',
      'cachefs:/hosanna-assets/hosanaptor/font-1.ttf',
      'cachefs:/hosanna-assets/hosanaptor/font-2.ttf',
      'cachefs:/hosanna-assets/hosanaptor/font-3.ttf',
      'cachefs:/hosanna-assets/hosanaptor/font-4.ttf',
    ]);
  });

  it('requests the Roku-compatible Orbitron title family and registered body face names', async () => {
    const requestedFonts: Array<{ family: string; size: number; bold: boolean; italic: boolean }> = [];
    vi.stubGlobal('CreateObject', (type: string) => {
      if (type === 'roFontRegistry') {
        return {
          Register: () => true,
          GetFont: (family: string, size: number, bold: boolean, italic: boolean) => {
            requestedFonts.push({ family, size, bold, italic });
            return { GetOneLineWidth: () => 0 };
          },
          GetDefaultFont: () => ({ GetOneLineWidth: () => 0 }),
        };
      }
      return undefined;
    });
    const {
      createHosanaptorBodyFont,
      createHosanaptorHeadingFont,
      createHosanaptorTitleFont,
    } = await import('./HosanaptorFonts');

    createHosanaptorTitleFont(48);
    createHosanaptorHeadingFont(26);
    createHosanaptorBodyFont(22);
    createHosanaptorBodyFont(22, true);

    expect(requestedFonts).toEqual([
      { family: 'Orbitron', size: 48, bold: true, italic: false },
      { family: 'Oxanium Bold', size: 26, bold: false, italic: false },
      { family: 'Oxanium Regular', size: 22, bold: false, italic: false },
      { family: 'Oxanium SemiBold', size: 22, bold: false, italic: false },
    ]);
  });
});
