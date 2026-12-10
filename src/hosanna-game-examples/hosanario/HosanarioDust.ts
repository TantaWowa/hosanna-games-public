/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import type { GameBitmapSource, GameRegionSource } from '@hs-src/hosanna-game/core/types';

/**
 * Landing-dust regions for the stock 'dust' emitter kind (frameBase 12) — the
 * mini-golf pattern: no engine changes, just a game-owned region atlas on its
 * own particle layer. The default engine dust frames are large hard-edged
 * rectangles that the ~2.2x foreground compose zoom blows up into slabs; these
 * frames are small warm-grey puffs that widen and fade across the 4-frame
 * lifetime, sized so a fresh puff reads ~18px on screen at the resting zoom.
 *
 * Cells 0-11 stay transparent (regions 0-11 alias them so every stock
 * frameBase indexes safely); only 'dust' is ever emitted on this layer.
 */

interface DustFrameRect {
  dx: number;
  dy: number;
  w: number;
  h: number;
  color: number;
}

// Colors are 0xRRGGBBAA; alpha bakes the dissolve so puffs fade instead of
// blinking out. dy is biased upward slightly so the puff sits on the ground
// line the emitter is placed at.
const DUST_FRAMES: DustFrameRect[][] = [
  [
    { dx: -4, dy: -3, w: 8, h: 5, color: 0xe8e0ccf2 },
    { dx: -2, dy: -5, w: 5, h: 3, color: 0xf6f0e0ff },
    { dx: 0, dy: -2, w: 3, h: 3, color: 0xfffdf5ff },
  ],
  [
    { dx: -6, dy: -3, w: 12, h: 5, color: 0xe8e0ccb3 },
    { dx: -4, dy: -5, w: 6, h: 3, color: 0xf6f0e0b3 },
    { dx: 2, dy: -4, w: 3, h: 2, color: 0xf6f0e0cc },
  ],
  [
    { dx: -8, dy: -3, w: 16, h: 5, color: 0xe8e0cc73 },
    { dx: -5, dy: -5, w: 6, h: 2, color: 0xf6f0e073 },
    { dx: 2, dy: -5, w: 4, h: 2, color: 0xf6f0e073 },
  ],
  [
    { dx: -10, dy: -3, w: 20, h: 4, color: 0xe8e0cc40 },
    { dx: -6, dy: -5, w: 5, h: 2, color: 0xf6f0e03a },
    { dx: 3, dy: -5, w: 5, h: 2, color: 0xf6f0e03a },
  ],
];

const CELL_SIZE = 32;
const CELL_CENTER = 16;
const CELL_COUNT = 16;
const DUST_FRAME_BASE = 12;

export function createHosanarioDustRegions(): GameRegionSource[] {
  const atlas = createDustBitmap(CELL_SIZE * CELL_COUNT, CELL_SIZE);
  for (let frame = 0; frame < DUST_FRAMES.length; frame++) {
    const cellX = (DUST_FRAME_BASE + frame) * CELL_SIZE;
    const rects = DUST_FRAMES[frame];
    for (let i = 0; i < rects.length; i++) {
      const rect = rects[i];
      atlas.DrawRect(cellX + CELL_CENTER + rect.dx, CELL_CENTER + rect.dy, rect.w, rect.h, rect.color);
    }
  }
  const regions: GameRegionSource[] = [];
  for (let i = 0; i < CELL_COUNT; i++) {
    const region = createDustRegion(atlas, i * CELL_SIZE, 0, CELL_SIZE, CELL_SIZE);
    region.SetPretranslation(-CELL_CENTER, -CELL_CENTER);
    regions.push(region);
  }
  return regions;
}

type DrawableDustBitmap = GameBitmapSource & {
  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean;
};

type PretranslatableRegion = GameRegionSource & {
  SetPretranslation(x: number, y: number): void;
};

function createDustBitmap(width: number, height: number): DrawableDustBitmap {
  // @ts-expect-error - Roku roBitmap accepts a size/options associative array, and the web simulator mirrors that BRS API.
  return CreateObject<DrawableDustBitmap>('roBitmap', { width, height, AlphaEnable: true });
}

function createDustRegion(bitmap: GameBitmapSource, x: number, y: number, width: number, height: number): PretranslatableRegion {
  // @ts-expect-error - Roku roRegion accepts bitmap region args, and the web simulator mirrors that BRS API.
  return CreateObject<PretranslatableRegion>('roRegion', bitmap, x, y, width, height);
}
