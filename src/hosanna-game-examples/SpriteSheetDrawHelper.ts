import { GameBitmapCache } from '@hs-src/hosanna-game/assets/GameBitmapCache';
import type { GameBitmapSource, GameRegionSource, GameScreen } from '@hs-src/hosanna-game/core/types';
import type { SpriteFrame } from '@hs-src/hosanna-game/sprite/Sprite';

type RegionSource = GameRegionSource;

/**
 * SpriteFrame with per-frame resolution caches. Frames are plain data
 * records owned by the games; the helper stashes the resolved region /
 * scaled bitmap on the frame itself so the steady-state per-frame draw
 * path is a field read — no string key building, no dictionary lookup.
 */
interface CachedSpriteFrame extends SpriteFrame {
  _region?: RegionSource;
  _regionUri?: string;
  _scaledBitmap?: GameBitmapSource;
  _scaledUri?: string;
  _scaledW?: number;
  _scaledH?: number;
}

interface ScaledUriBitmap {
  bitmap: GameBitmapSource;
  width: number;
  height: number;
}

// Shared read-only frame for full-bitmap draws (width/height -1 = whole sheet).
const FULL_BITMAP_FRAME: SpriteFrame = { x: 0, y: 0, width: -1, height: -1 };

export class SpriteSheetDrawHelper {
  private readonly bitmapCache = new GameBitmapCache();
  private readonly regions: Record<string, RegionSource> = {};
  private readonly scaledFullBitmaps: Record<string, ScaledUriBitmap> = {};

  drawBitmap(screen: GameScreen, uri: string, x: number, y: number, width: number, height: number): boolean {
    const bitmap = this.bitmapCache.getOrCreate(uri);
    if (!bitmap) {
      return false;
    }
    return screen.DrawScaledObject(
      Math.round(x),
      Math.round(y),
      width / bitmap.GetWidth(),
      height / bitmap.GetHeight(),
      bitmap
    );
  }

  drawBitmapCached(screen: GameScreen, uri: string, x: number, y: number, width: number, height: number): boolean {
    const bitmap = this.getScaledFullBitmap(uri, Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
    if (!bitmap) {
      return false;
    }
    return screen.DrawObject(Math.round(x), Math.round(y), bitmap);
  }

  
  drawBitmapRotatedCached(screen: GameScreen, uri: string, x: number, y: number, width: number, height: number, angleDegrees: number): boolean {
    const bitmap = this.getScaledFullBitmap(uri, Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
    if (!bitmap) {
      return false;
    }
    return screen.DrawRotatedObject(Math.round(x), Math.round(y), angleDegrees, bitmap);
  }

  drawFrame(screen: GameScreen, uri: string, frame: SpriteFrame, x: number, y: number, width: number, height: number): boolean {
    const region = this.getRegion(uri, frame);
    if (!region) {
      return false;
    }
    return screen.DrawScaledObject(
      Math.round(x),
      Math.round(y),
      width / region.GetWidth(),
      height / region.GetHeight(),
      region
    );
  }

  drawFrameCached(screen: GameScreen, uri: string, frame: SpriteFrame, x: number, y: number, width: number, height: number): boolean {
    const bitmap = this.getScaledBitmap(uri, frame, Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
    if (!bitmap) {
      return false;
    }
    return screen.DrawObject(Math.round(x), Math.round(y), bitmap);
  }

  /** Draw a cached, pre-scaled sprite frame rotated around its destination centre. */
  drawFrameRotatedCached(screen: GameScreen, uri: string, frame: SpriteFrame, x: number, y: number, width: number, height: number, angleDegrees: number): boolean {
    const bitmap = this.getScaledBitmap(uri, frame, Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
    if (!bitmap) {
      return false;
    }
    return screen.DrawRotatedObject(Math.round(x), Math.round(y), angleDegrees, bitmap);
  }

  drawFrameFlipped(screen: GameScreen, uri: string, frame: SpriteFrame, x: number, y: number, width: number, height: number): boolean {
    const region = this.getRegion(uri, frame);
    if (!region) {
      return false;
    }
    return screen.DrawScaledObject(
      Math.round(x + width),
      Math.round(y),
      -width / region.GetWidth(),
      height / region.GetHeight(),
      region
    );
  }

  private getRegion(uri: string, frame: SpriteFrame): RegionSource | undefined {
    // Steady-state hit: resolved region stashed on the frame itself — no
    // string building, no dictionary lookup (frames are per-uri in practice).
    const cachedFrame = frame as CachedSpriteFrame;
    if (cachedFrame._region !== undefined && cachedFrame._regionUri === uri) {
      return cachedFrame._region;
    }
    // Miss (or frame reused across sheets): cold string-key map path.
    const key = `${uri}:${frame.x}:${frame.y}:${frame.width}:${frame.height}`;
    let region = this.regions[key];
    if (region === undefined) {
      const sheet = this.bitmapCache.getOrCreate(uri);
      if (!sheet) {
        return undefined;
      }
      region = createRoRegion<RegionSource>(sheet, frame);
      this.regions[key] = region;
    }
    if (cachedFrame._region === undefined) {
      cachedFrame._region = region;
      cachedFrame._regionUri = uri;
    }
    return region;
  }

  private getScaledFullBitmap(uri: string, width: number, height: number): GameBitmapSource | undefined {
    // Steady-state hit for full-bitmap draws: one entry per uri, valid while
    // the requested size is stable (the common case for HUD/prop bitmaps).
    const entry = this.scaledFullBitmaps[uri];
    if (entry !== undefined && entry.width === width && entry.height === height) {
      return entry.bitmap;
    }
    const bitmap = this.getScaledBitmap(uri, FULL_BITMAP_FRAME, width, height);
    if (bitmap && entry === undefined) {
      this.scaledFullBitmaps[uri] = { bitmap, width, height };
    }
    return bitmap;
  }

  private getScaledBitmap(uri: string, frame: SpriteFrame, width: number, height: number): GameBitmapSource | undefined {
    // Steady-state hit: scaled bitmap stashed on the frame while uri and
    // target size are unchanged. Full-bitmap frames (width/height -1, incl.
    // the shared FULL_BITMAP_FRAME) never take this fast path — their cache
    // lives in scaledFullBitmaps, keyed by uri.
    const cachedFrame = frame as CachedSpriteFrame;
    const isShared = frame.width < 0 || frame.height < 0;
    if (
      !isShared &&
      cachedFrame._scaledBitmap !== undefined &&
      cachedFrame._scaledUri === uri &&
      cachedFrame._scaledW === width &&
      cachedFrame._scaledH === height
    ) {
      return cachedFrame._scaledBitmap;
    }
    const key = `${uri}:${frame.x}:${frame.y}:${frame.width}:${frame.height}:scaled:${width}:${height}`;
    let bitmap = this.regions[key] as unknown as GameBitmapSource | undefined;
    if (bitmap === undefined) {
      const region = frame.width < 0 || frame.height < 0 ? this.bitmapCache.getOrCreate(uri) : this.getRegion(uri, frame);
      if (!region) {
        return undefined;
      }
      const scaled = createRoBitmap(width, height);
      scaled.Clear(0x00000000);
      scaled.DrawScaledObject(0, 0, width / region.GetWidth(), height / region.GetHeight(), region);
      this.regions[key] = scaled as unknown as RegionSource;
      bitmap = scaled;
    }
    if (!isShared) {
      cachedFrame._scaledBitmap = bitmap;
      cachedFrame._scaledUri = uri;
      cachedFrame._scaledW = width;
      cachedFrame._scaledH = height;
    }
    return bitmap;
  }
}

function createRoRegion<TRegion extends RegionSource>(sheet: GameBitmapSource, frame: SpriteFrame): TRegion {
  // @ts-expect-error - Roku accepts roRegion bitmap region args, but the shared global overload is narrower.
  return CreateObject<TRegion>('roRegion', sheet, frame.x, frame.y, frame.width, frame.height);
}

function createRoBitmap(width: number, height: number): GameBitmapSource & {
  Clear(color?: number): void;
  DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: unknown): boolean;
} {
  return CreateObject<GameBitmapSource & {
    Clear(color?: number): void;
    DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: unknown): boolean;
  }>('roBitmap', { width, height, AlphaEnable: true } as unknown as string);
}
