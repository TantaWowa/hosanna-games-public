import { GameBitmapCache } from '@hs-src/hosanna-game/assets/GameBitmapCache';
import { createGameFont } from '@hs-src/hosanna-game/core/GameFont';
import { Hs2dCachedTextRenderer } from '@hs-src/hosanna-game/core/Hs2dCachedTextRenderer';
import type { GameBitmapSource, GameScreen } from '@hs-src/hosanna-game/core/types';
import { colorToRgba } from '@hs-src/hosanna-game/ui/color';
import { resolveGameAssetBundleUri } from '../assetBundles';
import type { GameExampleContext } from '../types';

export interface GameTitleBackdropOptions {
  context: GameExampleContext;
  /** Art id in the core menu bundle: menu/screenshots/<artId>.png and menu/logos/<artId>.png. */
  artId: string;
  /** Heading drawn in place of the logo while/if the logo bitmap is unavailable. */
  title: string;
}

/** Dark slate scrim over the key art so menu text stays readable. */
const SCRIM_COLOR = 0x0f172a80;
/** Shown until the key art bitmap is ready. */
const LOADING_CLEAR_COLOR = 0x0b1220ff;

/**
 * Shared full-screen treatment for game title menus and loading screens: the
 * game's key art (core bundle menu screenshot) scaled to cover the full
 * screen with a slow drift, and the logo sprite floating over it on a faster
 * path — the speed difference reads as parallax. Callers draw their menu on
 * top, positioned low enough to leave the top third clear for the logo.
 */
export class GameTitleBackdrop {
  private readonly bitmapCache = new GameBitmapCache();
  private readonly text = new Hs2dCachedTextRenderer();
  private readonly titleFont = createGameFont(56, true);
  private elapsedMs = 0;
  // Resolved once, then reused: draw() runs every frame and the bundle
  // manifest scan in resolveBitmapUri is too heavy for the per-frame path.
  // The uri is only final once the bundle manifest is available, so the
  // resolved flags are set when context.assetBundles is present.
  private backgroundUri?: string;
  private backgroundUriResolved = false;
  private backgroundBitmap?: GameBitmapSource;
  private logoUri?: string;
  private logoUriResolved = false;
  private logoBitmap?: GameBitmapSource;

  constructor(private readonly options: GameTitleBackdropOptions) {}

  update(deltaMs: number): void {
    this.elapsedMs += deltaMs;
  }

  draw(screen: GameScreen): void {
    const width = this.options.context.screenWidth || 1280;
    const height = this.options.context.screenHeight || 720;
    const seconds = this.elapsedMs * 0.001;
    this.drawBackground(screen, width, height, seconds);
    this.drawLogo(screen, width, height, seconds);
  }

  private drawBackground(screen: GameScreen, width: number, height: number, seconds: number): void {
    const background = this.getBitmap('screenshots');
    const bitmapWidth = background ? background.GetWidth() : 0;
    const bitmapHeight = background ? background.GetHeight() : 0;
    if (!background || !(bitmapWidth > 0) || !(bitmapHeight > 0)) {
      screen.Clear(LOADING_CLEAR_COLOR);
      return;
    }
    // Overscale past cover so the art can drift behind the logo (parallax).
    const scale = Math.max(width / bitmapWidth, height / bitmapHeight) * 1.06;
    const marginX = (bitmapWidth * scale - width) / 2;
    const marginY = (bitmapHeight * scale - height) / 2;
    const x = -marginX + Math.sin(seconds * 0.19) * marginX;
    const y = -marginY + Math.cos(seconds * 0.13) * marginY;
    screen.DrawScaledObject(x, y, scale, scale, background);
    screen.DrawRect(0, 0, width, height, SCRIM_COLOR);
  }

  private drawLogo(screen: GameScreen, width: number, height: number, seconds: number): void {
    const logo = this.getBitmap('logos');
    const bitmapWidth = logo ? logo.GetWidth() : 0;
    const bitmapHeight = logo ? logo.GetHeight() : 0;
    if (!logo || !(bitmapWidth > 0) || !(bitmapHeight > 0)) {
      const textX = Math.floor(width * 0.5 - this.options.title.length * 15);
      this.text.draw(screen, 'backdrop-title', this.options.title, textX, Math.floor(height * 0.12), colorToRgba('#ffffff'), this.titleFont);
      return;
    }
    const scale = (width * 0.4) / bitmapWidth;
    const baseX = (width - bitmapWidth * scale) / 2;
    const baseY = height * 0.08;
    // Faster drift than the background = parallax over the key art.
    const x = baseX + Math.sin(seconds * 0.51) * width * 0.05;
    const y = baseY + Math.sin(seconds * 0.83 + 1.7) * height * 0.03;
    screen.DrawScaledObject(x, y, scale, scale, logo);
  }

  private getBitmap(kind: 'screenshots' | 'logos'): GameBitmapSource | undefined {
    // Steady-state: return the cached bitmap. Until the bitmap is ready
    // (asset still loading), keep retrying with the cached uri; the uri
    // itself is resolved (bundle manifest scan) at most once per kind.
    if (kind === 'logos') {
      if (this.logoBitmap) {
        return this.logoBitmap;
      }
      if (!this.logoUriResolved) {
        this.logoUri = this.resolveBitmapUri(kind);
        this.logoUriResolved = this.options.context.assetBundles !== undefined;
      }
      if (this.logoUri === undefined) {
        return undefined;
      }
      const logo = this.bitmapCache.getOrCreate(this.logoUri);
      if (logo && logo.GetWidth() > 0 && logo.GetHeight() > 0) {
        this.logoBitmap = logo;
      }
      return logo;
    }
    if (this.backgroundBitmap) {
      return this.backgroundBitmap;
    }
    if (!this.backgroundUriResolved) {
      this.backgroundUri = this.resolveBitmapUri(kind);
      this.backgroundUriResolved = this.options.context.assetBundles !== undefined;
    }
    if (this.backgroundUri === undefined) {
      return undefined;
    }
    const background = this.bitmapCache.getOrCreate(this.backgroundUri);
    if (background && background.GetWidth() > 0 && background.GetHeight() > 0) {
      this.backgroundBitmap = background;
    }
    return background;
  }

  private resolveBitmapUri(kind: 'screenshots' | 'logos'): string | undefined {
    const context = this.options.context;
    const artId = this.options.artId;
    const key = kind === 'logos' ? `menu.logo.${artId}` : `menu.screenshot.${artId}`;
    if (context.assetBundles) {
      const bundleUri = resolveGameAssetBundleUri(context, 'core', key);
      if (bundleUri !== '') {
        return bundleUri;
      }
    }
    if (context.targetProfile === 'roku') {
      return undefined;
    }
    return `/asset-bundles/core/menu/${kind}/${artId}.png`;
  }
}
