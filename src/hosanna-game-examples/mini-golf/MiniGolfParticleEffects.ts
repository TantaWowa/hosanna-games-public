/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import type { GameBitmapSource, GameRegionSource } from '@hs-src/hosanna-game/core/types';
import type { Hs2dParticleLayer, Hs2dWorld } from '@hs-src/hosanna-game/hosanna2d';
import type { CompositorParticleCamera, NativeRigParticleEmitter, NativeRigParticleEmitterKind } from '@hs-src/hosanna-game/particles';
import type { MiniGolfSnapshot, MiniGolfTile } from './MiniGolfGame';

/**
 * Mini-golf particle dressing on top of the stock CompositorParticleSystem:
 * no engine changes, just custom region atlases (one per layer) and the three
 * emitter kinds whose built-in motion reads well at course scale —
 * 'firework' (tight radial pop, frames 0-3), 'explosion' (loose scatter with
 * lift, frames 4-7) and 'fire' (rising embers, frames 4-7). Each 4-frame
 * family bakes its own shrink/fade so bursts dissolve instead of blinking out.
 *
 * Three layers give six visual families:
 *   ground     0-3 grass chips   4-7 sand puff
 *   impact     0-3 water drops   4-7 stone dust
 *   celebrate  0-3 gold confetti 4-7 fire embers
 */

export type MiniGolfSurface = 'grass' | 'sand' | 'water' | 'hard';

type MiniGolfParticleLayerName = 'ground' | 'impact' | 'celebrate';

interface MiniGolfBurstSpec {
  layer: MiniGolfParticleLayerName;
  kind: NativeRigParticleEmitterKind;
  count: number;
}

export interface MiniGolfParticleLayers {
  ground: Hs2dParticleLayer;
  impact: Hs2dParticleLayer;
  celebrate: Hs2dParticleLayer;
}

const POOL_SIZE_PER_LAYER = 48;

/** Club face contact: a small chip pop in the struck surface's material. */
const HIT_BURSTS: Record<MiniGolfSurface, MiniGolfBurstSpec> = {
  grass: { layer: 'ground', kind: 'firework', count: 6 },
  sand: { layer: 'ground', kind: 'explosion', count: 8 },
  water: { layer: 'impact', kind: 'firework', count: 8 },
  hard: { layer: 'impact', kind: 'explosion', count: 6 },
};

const BOUNCE_BURSTS: Record<MiniGolfSurface, MiniGolfBurstSpec> = {
  grass: { layer: 'ground', kind: 'firework', count: 8 },
  sand: { layer: 'ground', kind: 'explosion', count: 10 },
  water: { layer: 'impact', kind: 'firework', count: 10 },
  hard: { layer: 'impact', kind: 'explosion', count: 9 },
};

const LAND_BURSTS: Record<MiniGolfSurface, MiniGolfBurstSpec> = {
  grass: { layer: 'ground', kind: 'firework', count: 13 },
  sand: { layer: 'ground', kind: 'explosion', count: 16 },
  water: { layer: 'impact', kind: 'firework', count: 14 },
  hard: { layer: 'impact', kind: 'explosion', count: 11 },
};

const SPLASH_BURST: MiniGolfBurstSpec = { layer: 'impact', kind: 'firework', count: 22 };
const HOLE_BURST: MiniGolfBurstSpec = { layer: 'celebrate', kind: 'firework', count: 30 };
const COIN_BURST: MiniGolfBurstSpec = { layer: 'celebrate', kind: 'firework', count: 7 };
const POWERUP_EMBER_BURST: MiniGolfBurstSpec = { layer: 'celebrate', kind: 'fire', count: 12 };
const ENEMY_TORCH_BURST: MiniGolfBurstSpec = { layer: 'celebrate', kind: 'fire', count: 18 };
const ENEMY_POOF_BURST: MiniGolfBurstSpec = { layer: 'impact', kind: 'explosion', count: 10 };
const TELEPORT_FIREWORK_BURST: MiniGolfBurstSpec = { layer: 'celebrate', kind: 'firework', count: 12 };
const CAR_STONE_DUST_BURST: MiniGolfBurstSpec = { layer: 'impact', kind: 'explosion', count: 14 };
const CANNON_EMBER_BURST: MiniGolfBurstSpec = { layer: 'celebrate', kind: 'fire', count: 16 };
const PERFECT_CONFETTI_BURST: MiniGolfBurstSpec = { layer: 'celebrate', kind: 'firework', count: 10 };

export function classifyMiniGolfSurface(tile: MiniGolfTile): MiniGolfSurface {
  if (tile === 'sand' || tile === 'honey') return 'sand';
  if (tile === 'water' || tile === 'flumeN' || tile === 'flumeS' || tile === 'flumeE' || tile === 'flumeW') return 'water';
  if (tile === 'wall' || tile === 'bridge' || tile === 'bumper' || tile === 'tunnel' || tile === 'ice' || tile === 'road') return 'hard';
  return 'grass';
}

export class MiniGolfParticleEffects {
  private readonly layers: MiniGolfParticleLayers;
  /** Reused per burst (Roku covenant: no per-event allocation). */
  private readonly scratchEmitter: NativeRigParticleEmitter = {
    kind: 'firework',
    x: 0,
    y: 0,
    rateMs: 1,
    burstSize: 0,
    accumulatorMs: 0,
  };

  constructor(layers: MiniGolfParticleLayers) {
    this.layers = layers;
  }

  static create(scene: Hs2dWorld, spriteLayerId: string): MiniGolfParticleEffects {
    return new MiniGolfParticleEffects({
      ground: scene.addParticleLayer({
        id: 'mini-golf:particles-ground',
        layer: spriteLayerId,
        regions: createGroundParticleRegions(),
        poolSize: POOL_SIZE_PER_LAYER,
        projectionScaleRatio: 0,
      }),
      impact: scene.addParticleLayer({
        id: 'mini-golf:particles-impact',
        layer: spriteLayerId,
        regions: createImpactParticleRegions(),
        poolSize: POOL_SIZE_PER_LAYER,
        projectionScaleRatio: 0,
      }),
      celebrate: scene.addParticleLayer({
        id: 'mini-golf:particles-celebrate',
        layer: spriteLayerId,
        regions: createCelebrateParticleRegions(),
        poolSize: POOL_SIZE_PER_LAYER,
        projectionScaleRatio: 0,
      }),
    });
  }

  /** @hotPath — per-frame particle integration for all three layers. */
  update(deltaMs: number, camera: CompositorParticleCamera): void {
    this.layers.ground.update(deltaMs, NO_EMITTERS, camera);
    this.layers.impact.update(deltaMs, NO_EMITTERS, camera);
    this.layers.celebrate.update(deltaMs, NO_EMITTERS, camera);
  }

  emitForSoundEvents(snapshot: MiniGolfSnapshot, camera: CompositorParticleCamera, surface: MiniGolfSurface): void {
    const ball = snapshot.ball;
    const x = ball.x + ball.width / 2;
    const groundY = ball.y + ball.height / 2;
    const events = snapshot.soundEvents;
    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      if (event === 'putt') {
        this.emitBurst(HIT_BURSTS[surface], x, groundY + 4, camera);
      } else if (event === 'bounce') {
        this.emitBurst(BOUNCE_BURSTS[surface], x, groundY, camera);
      } else if (event === 'land') {
        this.emitBurst(LAND_BURSTS[surface], x, groundY + 4, camera);
      } else if (event === 'splash') {
        this.emitBurst(SPLASH_BURST, x, groundY, camera);
      } else if (event === 'hole') {
        this.emitBurst(HOLE_BURST, x, groundY - 10, camera);
      } else if (event === 'coin') {
        this.emitBurst(COIN_BURST, x, groundY - 6, camera);
      } else if (event === 'powerup') {
        this.emitBurst(POWERUP_EMBER_BURST, x, groundY - 4, camera);
      } else if (event === 'enemy') {
        this.emitBurst(ball.isFire ? ENEMY_TORCH_BURST : ENEMY_POOF_BURST, x, groundY - 6, camera);
      } else if (event === 'teleport') {
        this.emitBurst(TELEPORT_FIREWORK_BURST, x, groundY - 8, camera);
      } else if (event === 'car') {
        this.emitBurst(CAR_STONE_DUST_BURST, x, groundY + 2, camera);
      } else if (event === 'cannon') {
        this.emitBurst(CANNON_EMBER_BURST, x, groundY - 4, camera);
      } else if (event === 'perfect') {
        this.emitBurst(PERFECT_CONFETTI_BURST, x, groundY - 10, camera);
      }
    }
  }

  private emitBurst(spec: MiniGolfBurstSpec, x: number, y: number, camera: CompositorParticleCamera): void {
    const emitter = this.scratchEmitter;
    emitter.kind = spec.kind;
    emitter.x = x;
    emitter.y = y;
    emitter.burstSize = spec.count;
    emitter.accumulatorMs = 0;
    this.getLayer(spec.layer).emitForEmitter(emitter, camera);
  }

  private getLayer(name: MiniGolfParticleLayerName): Hs2dParticleLayer {
    if (name === 'ground') return this.layers.ground;
    if (name === 'impact') return this.layers.impact;
    return this.layers.celebrate;
  }
}

const NO_EMITTERS: NativeRigParticleEmitter[] = [];

// --- region atlases -----------------------------------------------------------
// 32px cells, anchored at their center like the stock particle atlas. Frames
// 0-3 animate one family, 4-7 the next; sizes/alpha bake the dissolve.

interface ParticleFrameRect {
  dx: number;
  dy: number;
  w: number;
  h: number;
  color: number;
}

type ParticleFrame = ParticleFrameRect[];

const GRASS_CHIP_FRAMES: ParticleFrame[] = [
  [
    { dx: -6, dy: -5, w: 5, h: 5, color: 0x4ade80ff },
    { dx: 2, dy: -3, w: 4, h: 4, color: 0x86efacff },
    { dx: -2, dy: 3, w: 4, h: 4, color: 0x22c55eff },
    { dx: 5, dy: 2, w: 3, h: 3, color: 0xd9f99dff },
  ],
  [
    { dx: -5, dy: -4, w: 4, h: 4, color: 0x4ade80ff },
    { dx: 2, dy: -2, w: 3, h: 3, color: 0x86efacff },
    { dx: -1, dy: 3, w: 3, h: 3, color: 0x22c55eff },
    { dx: 4, dy: 1, w: 2, h: 2, color: 0xd9f99dff },
  ],
  [
    { dx: -4, dy: -3, w: 3, h: 3, color: 0x4ade80e6 },
    { dx: 1, dy: -1, w: 3, h: 3, color: 0x86eface6 },
    { dx: -1, dy: 2, w: 2, h: 2, color: 0x22c55ee6 },
  ],
  [
    { dx: -3, dy: -2, w: 2, h: 2, color: 0x4ade8099 },
    { dx: 1, dy: 0, w: 2, h: 2, color: 0x86efac99 },
  ],
];

const SAND_PUFF_FRAMES: ParticleFrame[] = [
  [
    { dx: -4, dy: -4, w: 8, h: 8, color: 0xd6bb87e6 },
    { dx: -2, dy: -2, w: 5, h: 5, color: 0xe7d8a1ff },
  ],
  [
    { dx: -6, dy: -5, w: 12, h: 10, color: 0xd6bb87b3 },
    { dx: -3, dy: -2, w: 6, h: 5, color: 0xe7d8a1cc },
  ],
  [
    { dx: -8, dy: -6, w: 16, h: 12, color: 0xd6bb8780 },
    { dx: -4, dy: -3, w: 8, h: 6, color: 0xe7d8a180 },
  ],
  [
    { dx: -10, dy: -7, w: 20, h: 14, color: 0xd6bb874d },
  ],
];

const WATER_DROP_FRAMES: ParticleFrame[] = [
  [
    { dx: -3, dy: -4, w: 6, h: 7, color: 0x60a5faff },
    { dx: -2, dy: -3, w: 3, h: 3, color: 0xe0f2feff },
  ],
  [
    { dx: -2, dy: -3, w: 5, h: 6, color: 0x60a5faff },
    { dx: -1, dy: -2, w: 2, h: 2, color: 0xe0f2feff },
  ],
  [
    { dx: -2, dy: -2, w: 4, h: 4, color: 0x7dd3fce6 },
  ],
  [
    { dx: -1, dy: -1, w: 3, h: 3, color: 0xbae6fd99 },
  ],
];

const STONE_DUST_FRAMES: ParticleFrame[] = [
  [
    { dx: -4, dy: -3, w: 7, h: 6, color: 0x9ca3afe6 },
    { dx: -1, dy: -1, w: 4, h: 4, color: 0xd4d4d8ff },
  ],
  [
    { dx: -5, dy: -4, w: 10, h: 8, color: 0x9ca3afb3 },
    { dx: -2, dy: -2, w: 5, h: 4, color: 0xd4d4d8b3 },
  ],
  [
    { dx: -7, dy: -5, w: 13, h: 10, color: 0x9ca3af80 },
  ],
  [
    { dx: -8, dy: -5, w: 16, h: 10, color: 0x9ca3af4d },
  ],
];

const GOLD_CONFETTI_FRAMES: ParticleFrame[] = [
  [
    { dx: -5, dy: -5, w: 4, h: 6, color: 0xfacc15ff },
    { dx: 2, dy: -3, w: 4, h: 4, color: 0xfff7adff },
    { dx: -2, dy: 2, w: 5, h: 4, color: 0xf59e0bff },
    { dx: 4, dy: 3, w: 3, h: 3, color: 0xffffffff },
  ],
  [
    { dx: -4, dy: -4, w: 4, h: 5, color: 0xfacc15ff },
    { dx: 2, dy: -2, w: 3, h: 3, color: 0xfff7adff },
    { dx: -1, dy: 2, w: 4, h: 3, color: 0xf59e0bff },
  ],
  [
    { dx: -3, dy: -3, w: 3, h: 4, color: 0xfacc15e6 },
    { dx: 1, dy: -1, w: 3, h: 3, color: 0xfff7ade6 },
  ],
  [
    { dx: -2, dy: -2, w: 2, h: 3, color: 0xfacc1599 },
    { dx: 1, dy: 0, w: 2, h: 2, color: 0xfff7ad99 },
  ],
];

const EMBER_FRAMES: ParticleFrame[] = [
  [
    { dx: -3, dy: -3, w: 7, h: 7, color: 0xf97316ff },
    { dx: -1, dy: -1, w: 4, h: 4, color: 0xfde047ff },
  ],
  [
    { dx: -3, dy: -2, w: 6, h: 6, color: 0xf97316ff },
    { dx: -1, dy: 0, w: 3, h: 3, color: 0xfde047e6 },
  ],
  [
    { dx: -2, dy: -2, w: 5, h: 5, color: 0xef4444e6 },
  ],
  [
    { dx: -1, dy: -1, w: 3, h: 3, color: 0x991b1b99 },
  ],
];

function createGroundParticleRegions(): GameRegionSource[] {
  return createParticleFamilyRegions(GRASS_CHIP_FRAMES, SAND_PUFF_FRAMES);
}

function createImpactParticleRegions(): GameRegionSource[] {
  return createParticleFamilyRegions(WATER_DROP_FRAMES, STONE_DUST_FRAMES);
}

function createCelebrateParticleRegions(): GameRegionSource[] {
  return createParticleFamilyRegions(GOLD_CONFETTI_FRAMES, EMBER_FRAMES);
}

/** Bakes two 4-frame families into one atlas: frames 0-3 and 4-7 (matching
 * the frameBase values the stock emitter kinds use). */
function createParticleFamilyRegions(familyA: ParticleFrame[], familyB: ParticleFrame[]): GameRegionSource[] {
  const cellSize = 32;
  const center = 16;
  const atlas = createParticleBitmap(cellSize * 8, cellSize);
  for (let frame = 0; frame < 8; frame++) {
    const rects = frame < 4 ? familyA[frame] : familyB[frame - 4];
    const cellX = frame * cellSize;
    for (let i = 0; i < rects.length; i++) {
      const rect = rects[i];
      atlas.DrawRect(cellX + center + rect.dx, center + rect.dy, rect.w, rect.h, rect.color);
    }
  }
  const regions: GameRegionSource[] = [];
  for (let i = 0; i < 8; i++) {
    const region = createParticleRegion(atlas, i * cellSize, 0, cellSize, cellSize);
    region.SetPretranslation(-center, -center);
    regions.push(region);
  }
  return regions;
}

type DrawableParticleBitmap = GameBitmapSource & {
  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean;
};

type PretranslatableRegion = GameRegionSource & {
  SetPretranslation(x: number, y: number): void;
};

function createParticleBitmap(width: number, height: number): DrawableParticleBitmap {
  // @ts-expect-error - Roku roBitmap accepts a size/options associative array, and the web simulator mirrors that BRS API.
  return CreateObject<DrawableParticleBitmap>('roBitmap', { width, height, AlphaEnable: true });
}

function createParticleRegion(bitmap: GameBitmapSource, x: number, y: number, width: number, height: number): PretranslatableRegion {
  // @ts-expect-error - Roku roRegion accepts bitmap region args, and the web simulator mirrors that BRS API.
  return CreateObject<PretranslatableRegion>('roRegion', bitmap, x, y, width, height);
}
