import type { GameBitmapSource, GameRegionSource } from '@hs-src/hosanna-game/core/types';

// The engine's CompositorParticleSystem animates a particle through four
// consecutive atlas frames (frameBase .. frameBase + 3) and maps emitter kinds to a
// frameBase:
//   - 'sparkle'              -> frameBase 0  (cells 0-3)
//   - 'fire' / 'explosion'   -> frameBase 4  (cells 4-7)
//   - 'laser' / 'missile'    -> frameBase 8  (cells 8-11)  [not emitted by this scene]
// So a real-art particle atlas must be a 12-cell strip of equal square cells whose
// runs of four read as: a hit-spark glint (0-3), a painted explosion burst (4-7), and
// a fire/ember run (8-11). Each cell is centered via region pretranslation so the
// engine's MoveTo(centre) lands the sprite on the particle's world point — exactly the
// SetPretranslation(-cell/2) the original HosanaptorParticleFx debris atlas used.
const CELL = 64;
const COLUMNS = 12;

type DrawableBitmap = GameBitmapSource & {
  DrawScaledObject(x: number, y: number, sx: number, sy: number, src: GameBitmapSource): boolean;
  DrawObject(x: number, y: number, src: GameBitmapSource): boolean;
  Finish?: () => void;
};

type NativeRegion = GameRegionSource & {
  SetPretranslation(x: number, y: number): void;
};

export interface HosanaptorFxSources {
  // explosion-1..5 painted fireball frames.
  explosions: GameBitmapSource[];
  // fx-hit-spark glint (single frame).
  hitSpark?: GameBitmapSource;
  // Engine-exhaust frames (reused for the fire/ember run).
  flames?: GameBitmapSource[];
}

// Build the 12-cell particle atlas from the real Hosanaptor fx art. Returns the cell
// regions in the engine's frameBase order. If Roku refuses the optional atlas surface,
// return no regions and let the scene skip particles instead of falling back to the
// engine placeholder crosses/squares or crashing while building that fallback atlas.
export function createHosanaptorParticleRegions(sources: HosanaptorFxSources, scale = 1): GameRegionSource[] {
  const cell = Math.max(1, Math.round(CELL * scale));
  const atlas = createAtlasBitmap(cell * COLUMNS, cell);
  if (!atlas) {
    console.warn('[hosanaptor fx] particle atlas unavailable; particle layer disabled');
    return [];
  }

  const explosions = sources.explosions;
  const hitSpark = sources.hitSpark;
  const flames = sources.flames ?? [];

  // Cells 0-3: hit-spark glint. The spark is a single painted frame; drawing it into
  // all four cells gives a static glint that fades out via the particle's lifetime
  // (the "blue stars" the user saw were the placeholder cyan crosses — this replaces
  // them with the real 4-point spark art).
  for (let i = 0; i < 4; i++) {
    blitCentered(atlas, i, hitSpark ?? explosions[0], cell);
  }
  // Cells 4-7: painted explosion burst (frames 1-4 of the 5-frame sheet).
  for (let i = 0; i < 4; i++) {
    blitCentered(atlas, 4 + i, explosions[Math.min(i, explosions.length - 1)], cell);
  }
  // Cells 8-11: fire/ember run. Prefer the two flame frames (ping-ponged); fall back to
  // the later explosion frames so the run is always painted, never placeholder.
  for (let i = 0; i < 4; i++) {
    const flame = flames.length > 0 ? flames[i % flames.length] : undefined;
    blitCentered(atlas, 8 + i, flame ?? explosions[Math.min(explosions.length - 1, 2 + i)], cell);
  }

  finishSurface(atlas);

  const regions: GameRegionSource[] = [];
  for (let i = 0; i < COLUMNS; i++) {
    regions.push(createCellRegion(atlas, i * cell, 0, cell, cell));
  }
  return regions;
}

function createAtlasBitmap(width: number, height: number): DrawableBitmap | undefined {
  try {
    // @ts-expect-error - roBitmap accepts a { width, height, AlphaEnable } descriptor; the shared overload is narrower.
    const bitmap = CreateObject<DrawableBitmap>('roBitmap', { width, height, AlphaEnable: true });
    return bitmap ?? undefined;
  } catch {
    return undefined;
  }
}

// Blit a source bitmap centered into cell `index`, scaled to fit the cell. The source
// art frames are large (140x140 explosions, 48x48 sparks); DrawScaledObject maps them
// into the 64px cell once at build time (never per-frame).
function blitCentered(atlas: DrawableBitmap, index: number, source: GameBitmapSource | undefined, cell: number): void {
  if (!source) {
    return;
  }
  let sw = 0;
  let sh = 0;
  try {
    sw = source.GetWidth();
    sh = source.GetHeight();
  } catch {
    sw = 0;
    sh = 0;
  }
  const cellX = index * cell;
  if (sw <= 0 || sh <= 0) {
    try {
      atlas.DrawObject(cellX, 0, source);
    } catch {
      /* skip */
    }
    return;
  }
  const scale = Math.min(cell / sw, cell / sh);
  const drawW = sw * scale;
  const drawH = sh * scale;
  const dx = cellX + Math.floor((cell - drawW) / 2);
  const dy = Math.floor((cell - drawH) / 2);
  try {
    if (scale === 1) {
      atlas.DrawObject(dx, dy, source);
    } else {
      atlas.DrawScaledObject(dx, dy, scale, scale, source);
    }
  } catch {
    /* skip a frame that cannot blit; other cells still paint */
  }
}

function finishSurface(atlas: DrawableBitmap): void {
  // Flush queued draws before the regions read the surface. Feature-detect Finish by
  // CALLING it inside try/catch — never probe the member as a value on a native
  // roBitmap (that throws on device).
  const flushable = atlas as unknown as { Finish(): void };
  try {
    flushable.Finish();
  } catch {
    /* web bitmaps have no Finish — flush is a no-op there */
  }
}

function createCellRegion(bitmap: GameBitmapSource, x: number, y: number, width: number, height: number): GameRegionSource {
  // @ts-expect-error - roRegion accepts bitmap, x, y, width, height; the shared overload is narrower.
  const region = CreateObject<NativeRegion>('roRegion', bitmap, x, y, width, height);
  // Center the cell so the engine's MoveTo(particle centre) lands it on the world point
  // (the compositor sprite honors region pretranslation).
  try {
    region.SetPretranslation(-width / 2, -height / 2);
  } catch {
    /* web region mirrors this; ignore if unavailable */
  }
  return region;
}
