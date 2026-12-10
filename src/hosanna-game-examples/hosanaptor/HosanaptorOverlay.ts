/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import type { GameBitmapSource, GameRegionSource, GameScreen } from '@hs-src/hosanna-game/core/types';
import type { Hs2dLayerSprite, Hs2dSpriteGroup, Hs2dSpriteLayer } from '@hs-src/hosanna-game/hosanna2d';
import type {
  HosanaptorPlayerLoadoutSnapshot,
  HosanaptorShopSnapshot,
  HosanaptorSnapshot,
} from './game/HosanaptorGame';
import { HOSANAPTOR_LASER_COOLDOWN_WINDOW_MS } from './game/HosanaptorGame';
import { hosanaptorPlayerVariantIndex } from './HosanaptorPlayerVariant';

// Overlay palette (RGBA hex, native on both platforms).
const PANEL_DARK = 0x0b1220e6;
const DIM_TINT = 0x00040bcc;
const ROW_HIGHLIGHT = 0x1d335cff;
const BAR_TRACK = 0x39121eff;
const BAR_FILL = 0xff5a6eff;
const BAR_MARKER = 0xe2e8f0b3;

const CYAN = 0x67e8f9ff;
const GOLD = 0xfbbf24ff;
const WHITE = 0xf8fafcff;
const RED = 0xfca5a5ff;
const MUTED = 0x94a3b8ff;
const GREEN = 0x6ee7b7ff;
const SUBTLE = 0xb9d7ffff;

// Overlay sprite pool z (well above every entity z so it composites on top of the
// gameplay field but below the HUD text layer, which is added last).
const OVERLAY_Z = 200;
const OFFSCREEN = -2000;

// Boss HP bar geometry. The fill is SEGMENTED (fixed-size cells) so the bar never
// rescales per frame — pool-stable. N segments quantize the ratio; visually smooth
// enough at couch distance and allocation-free.
// PERF: wide abutting cells, same treatment as the progress/hull bars. The original
// 40x12px cells placed ~43 pooled sprites EVERY boss frame — the measured Express 4K
// cost class of the old 28-sprite progress bar (~7fps) — and landed exactly when the
// boss's own entity load spikes (bug: "fps drops under 20 when the boss arrives").
// 12x40px abutting cells read as one continuous fill and cost ~15 sprites total.
const BOSS_BAR_SEGMENTS = 12;
const BOSS_BAR_SEG_W = 40;
const BOSS_BAR_SEG_GAP = 0;
const BOSS_BAR_H = 14;
const BOSS_BAR_Y = 64;

// Vertical level-progress track on the RIGHT edge (matches the reference drawHud): a dark
// track from y=150 to screenHeight-300, an upward cyan fill from snapshot.levelProgress,
// and a small bright raptor marker that climbs as the level advances. The fill is
// SEGMENTED (fixed-size cells, never rescaled) to stay pool-stable like the boss bar.
const PROGRESS_X = 46; // px in from the right edge (screenWidth - PROGRESS_X)
const PROGRESS_TOP = 150;
const PROGRESS_BOTTOM_INSET = 300; // bottom = screenHeight - PROGRESS_BOTTOM_INSET
const PROGRESS_W = 12;
// Coarse fill cells (≈24 segments over the track) — enough resolution to read the
// climb at couch distance while keeping the per-frame pooled-rect count small (this
// bar is placed EVERY playing frame, unlike the boss bar which is boss-only).
// PERF: taller segments = far fewer pooled rects placed+projected every frame. The progress
// bar is drawn EVERY playing frame; at 22px it was ~28 sprites, the bulk of a measured ~7fps
// HUD cost on the Express 4K (CPU-bound). 90px → ~7 sprites; abutting, still reads as one fill.
// Fill quantum for the level-progress track. The fill is ONE pooled sprite whose
// region is swapped between pre-baked heights (pool-stable), so this is purely a
// build-time bitmap count. 6px steps on the ~270px device track = 45 steps (~2% of
// a level each) so the bar reads as continuously filling; the original 90px quantum
// left only 3 steps on device and the bar visibly jumped "from time to time".
const PROGRESS_SEG_H = 6;
// Abutting segments (no gap) read as one continuous cyan fill — matching the original's
// single fill rect — while staying pool-stable (fixed-size pooled cells, never rescaled).
// A non-zero gap made the fill look dashed/chunky, which was the "weird progress bar".
const PROGRESS_SEG_GAP = 0;
const PROGRESS_TRACK = 0x1b2c4ee6; // brighter navy, ~0.9 alpha so the track reads at couch distance (RGBA)
const PROGRESS_FILL = 0x5fd0ffff; // #5fd0ff
const PROGRESS_MARKER = 0xfef08aff; // fallback marker color (used until the raptor art loads)
const PROGRESS_MARKER_W = 36;
const PROGRESS_MARKER_H = 40;
export const HOSANAPTOR_SHOP_PREVIEW_W = 150;
export const HOSANAPTOR_SHOP_PREVIEW_H = 174;

// Hull (health) bar at the top-left HUD, matching the reference drawHud: a dark track with a
// green fill that shrinks as hull drops. SEGMENTED (fixed-size cells, never rescaled) to
// stay pool-stable like the boss/progress bars. Placed EVERY playing frame.
const HULL_X = 28;
const HULL_Y = 138;
const HULL_W = 280;
const HULL_H = 18;
// PERF: wider segments = far fewer pooled rects (was 280/8 = 35 sprites every playing frame).
// 35px → 8 sprites; abutting, still reads as a continuous hull bar.
const HULL_SEG_W = 35;
const HULL_SEG_GAP = 0;
const HULL_TRACK = 0x08111fff;
const HULL_FILL_HIGH = 0x6ee7b7ff; // green when healthy
const HULL_FILL_LOW = 0xfca5a5ff; // red when critical
const HULL_LOW_RATIO = 0.3;

// Shield (energy charges) bar: a thinner cyan bar right above the hull bar, same
// segmented pool-stable pattern. Drawn only once the Energy Shield upgrade is owned.
const SHIELD_Y = HULL_Y - 16;
const SHIELD_H = 12;
const SHIELD_TRACK = 0x0a1a30ff;
const SHIELD_FILL = 0x67e8f9ff;

// Wingman HP pips under the hull bar (visible while the Wingman Drone is owned),
// next to a small "WING" label from the text pass.
const WINGMAN_PIPS_X = HULL_X + 74;
const WINGMAN_PIPS_Y = HULL_Y + HULL_H + 10;
const WINGMAN_PIP_STEP = 14;
const WINGMAN_MAX_PIPS = 6;

// Weapon cooldown rings: 8 small pips on a circle; lit pips = fraction of the
// cooldown already elapsed (a full ring reads as ready/firing). Offsets are
// precomputed literals (radius 18, starting at 12 o'clock, clockwise) so the
// per-frame path stays trig-free and pool-stable. 8 (not 12) pips: every pooled
// HUD sprite costs interpreted per-frame time on device — see the perf note on
// poolCapacity().
const RING_PIP_COUNT = 8;
const RING_PIP_OFFSETS: Array<[number, number]> = [
  [0, -18], [13, -13], [18, 0], [13, 13],
  [0, 18], [-13, 13], [-18, 0], [-13, -13],
];
const RING_PIP_SIZE = 5;
const RING_Y = 214;
const RING_ROCKET_X = 46;
const RING_LASER_X = 112;
const RING_DIM = 0x33415577;

// Laser beam: layered plasma instead of one flat blue/white rectangle. Four nested
// screen-height rails make a soft aura -> saturated cyan body -> white-hot filament;
// two thin energy bands travel upward through the column, and a wide bloom at the ship
// nose gives the beam a tapered emitter silhouette. Every layer is a fixed-size pooled
// region, so the effect remains allocation-free and compositor-only on Roku.
const BEAM_AURA_W = 64;
const BEAM_GLOW_W = 36;
const BEAM_CORE_W = 12;
const BEAM_HOT_W = 4;
const BEAM_PULSE_W = 30;
const BEAM_PULSE_H = 3;
const BEAM_EMITTER_W = 58;
const BEAM_EMITTER_H = 12;
const BEAM_AURA_COLOR = 0x2563eb24;
const BEAM_GLOW_COLOR = 0x06b6d480;
const BEAM_CORE_COLOR = 0x9beeffe6;
const BEAM_HOT_COLOR = 0xf4fdffff;
const BEAM_PULSE_COLOR = 0xc8f8ffff;
const BEAM_EMITTER_COLOR = 0x22d3ee99;

// One reusable solid-color bitmap per (key) at a fixed size, created once at build.
interface SolidSpec {
  key: string;
  width: number;
  height: number;
  color: number;
}

/**
 * Snapshot-driven run-state overlays (shop / results / level-clear tally /
 * dead-continue / level intro / boss warning) plus the boss HP bar, rendered
 * idiomatically:
 *
 *   - solid panel / dim / highlight / bar rectangles are POOLED sprites showing
 *     pre-sized solid-color regions (created once at build; never rescaled), so the
 *     overlays stay on the engine sprite path and obey the pool-stability covenant —
 *     no per-frame screen.Draw* and no per-frame bitmap minting,
 *   - all text goes through the scene's cached HUD text renderer.
 *
 * The level scene owns one HosanaptorOverlay; it calls buildPool() at world build
 * and renderState() each frame for non-playing states (and the boss bar in any
 * state with a live boss).
 */
export class HosanaptorOverlay {
  private group?: Hs2dSpriteGroup;
  private sprites: Hs2dLayerSprite[] = [];
  private regions: GameRegionSource[] = [];
  private regionIndex: Record<string, number> = {};
  private readonly screenWidth: number;
  private readonly screenHeight: number;
  private hudFont: unknown;
  private smallFont: unknown;
  // Per-frame cursor into the overlay pool so each rect grabs the next free sprite.
  private used = 0;
  private lastUsed = 0;
  // Real raptor-art region for the level-progress marker (set by the scene once the
  // player bitmap is loaded). When present the progress marker draws the painted ship;
  // otherwise it falls back to the solid 'progressMarker' rect.
  private raptorRegion?: GameRegionSource;
  private raptorRegionIndex = -1;
  private readonly previewRegionIndexes: number[] = [];
  // Precomputed frame-id strings + numeric region indexes for the per-frame HUD path.
  // PERF: rect-by-string did a record hash + a String() allocation per rect per frame —
  // measurable interpreted cost on device across ~35 HUD rects every frame.
  private frameIds: string[] = [];
  private idxBeamAura = -1;
  private idxBeamGlow = -1;
  private idxBeamCore = -1;
  private idxBeamHot = -1;
  private idxBeamPulse = -1;
  private idxBeamEmitter = -1;
  private idxHullTrack = -1;
  private idxShieldTrack = -1;
  private idxBarTrack = -1;
  private idxMarker = -1;
  private idxPipFull = -1;
  private idxPipEmpty = -1;
  private idxProgressTrack = -1;
  private idxProgressMarker = -1;
  private idxRingLit = -1;
  private idxRingDim = -1;
  private idxHullFillHigh: number[] = [];
  private idxHullFillLow: number[] = [];
  private idxShieldFill: number[] = [];
  private idxBossFill: number[] = [];
  private idxProgressFill: number[] = [];

  // compactHud (device): every pooled HUD sprite costs interpreted per-frame time, so
  // the cooldown rings drop their dim backing pips (a growing lit arc reads the same).
  constructor(screenWidth: number, screenHeight: number, hudFont: unknown, smallFont: unknown, private readonly compactHud = false) {
    this.screenWidth = screenWidth;
    this.screenHeight = screenHeight;
    this.hudFont = hudFont;
    this.smallFont = smallFont;
  }

  setFonts(hudFont: unknown, smallFont: unknown): void {
    this.hudFont = hudFont;
    this.smallFont = smallFont;
  }

  // Pool capacity = the worst-case simultaneous rects across any single overlay
  // frame, kept as SMALL as possible. PERF: the engine sprite-group update touches
  // every pool slot every frame (visible pass + hidden-tail scan) in interpreted
  // BrightScript, so oversizing this pool taxes EVERY gameplay frame on device —
  // this was a large slice of the "fps under 20 when the boss arrives" bug.
  // Worst cases: shop = dim + panel + highlight + 13 icons + ~29 tier pips +
  // preview ~= 46; playing = beam 7 + hull 2 + shield 2 + wing 6 + rings 16 +
  // progress 3 + boss bar 4 ~= 40. 52 covers both with a small margin.
  private poolCapacity(): number {
    return 52;
  }

  // How many fixed-size fill cells the progress track holds (track height / cell pitch).
  private progressSegmentCount(): number {
    const trackH = this.screenHeight - PROGRESS_BOTTOM_INSET - PROGRESS_TOP;
    return Math.max(1, Math.floor(trackH / (PROGRESS_SEG_H + PROGRESS_SEG_GAP)));
  }

  buildPool(
    layer: Hs2dSpriteLayer,
    createBitmap: (w: number, h: number, color: number) => GameBitmapSource | undefined,
    createRegion: (bitmap: GameBitmapSource) => GameRegionSource,
    raptorRegion?: GameRegionSource,
    shopIcons?: Array<[string, GameRegionSource]>,
    previewRegions?: GameRegionSource[]
  ): boolean {
    const specs = this.solidSpecs();
    for (let i = 0; i < specs.length; i++) {
      const spec = specs[i];
      const bitmap = createBitmap(spec.width, spec.height, spec.color);
      if (!bitmap) {
        return false;
      }
      this.regionIndex[spec.key] = this.regions.length;
      this.regions.push(createRegion(bitmap));
    }
    // Shop upgrade icon regions, registered under 'shop-<id>' keys so syncShopRects can
    // place them with the same pooled rect() path as everything else.
    if (shopIcons) {
      for (let i = 0; i < shopIcons.length; i++) {
        this.regionIndex['shop-' + shopIcons[i][0]] = this.regions.length;
        this.regions.push(shopIcons[i][1]);
      }
    }
    // Append the real raptor-art region (level-progress marker) when the scene provides
    // it, so the pooled marker can show the painted ship instead of a plain rect.
    if (raptorRegion) {
      this.raptorRegion = raptorRegion;
      this.raptorRegionIndex = this.regions.length;
      this.regions.push(raptorRegion);
    }
    if (previewRegions) {
      for (let i = 0; i < previewRegions.length; i++) {
        this.previewRegionIndexes[i] = this.regions.length;
        this.regions.push(previewRegions[i]);
      }
    }
    // Resolve the hot-path numeric indexes + frame-id strings once.
    this.frameIds = [];
    for (let i = 0; i < this.regions.length; i++) {
      this.frameIds.push(String(i));
    }
    this.idxBeamAura = this.regionIndex.beamAura ?? -1;
    this.idxBeamGlow = this.regionIndex.beamGlow ?? -1;
    this.idxBeamCore = this.regionIndex.beamCore ?? -1;
    this.idxBeamHot = this.regionIndex.beamHot ?? -1;
    this.idxBeamPulse = this.regionIndex.beamPulse ?? -1;
    this.idxBeamEmitter = this.regionIndex.beamEmitter ?? -1;
    this.idxHullTrack = this.regionIndex.hullTrack ?? -1;
    this.idxShieldTrack = this.regionIndex.shieldTrack ?? -1;
    this.idxBarTrack = this.regionIndex.barTrack ?? -1;
    this.idxMarker = this.regionIndex.marker ?? -1;
    this.idxPipFull = this.regionIndex.pipFull ?? -1;
    this.idxPipEmpty = this.regionIndex.pipEmpty ?? -1;
    this.idxProgressTrack = this.regionIndex.progressTrack ?? -1;
    this.idxProgressMarker = this.regionIndex.progressMarker ?? -1;
    this.idxRingLit = this.regionIndex.ringPipLit ?? -1;
    this.idxRingDim = this.regionIndex.ringPipDim ?? -1;
    this.idxHullFillHigh = [];
    this.idxHullFillLow = [];
    this.idxShieldFill = [];
    this.idxBossFill = [];
    this.idxProgressFill = [];
    const hullSteps = this.hullSegmentCount();
    for (let i = 1; i <= hullSteps; i++) {
      this.idxHullFillHigh.push(this.regionIndex['hullFillHigh' + i] ?? -1);
      this.idxHullFillLow.push(this.regionIndex['hullFillLow' + i] ?? -1);
      this.idxShieldFill.push(this.regionIndex['shieldFill' + i] ?? -1);
    }
    for (let i = 1; i <= BOSS_BAR_SEGMENTS; i++) {
      this.idxBossFill.push(this.regionIndex['bossFill' + i] ?? -1);
    }
    const progressSteps = this.progressSegmentCount();
    for (let i = 1; i <= progressSteps; i++) {
      this.idxProgressFill.push(this.regionIndex['progressFill' + i] ?? -1);
    }
    this.group = layer.addSpriteGroup({
      id: 'hosanaptor:overlay',
      regions: this.regions,
      size: this.poolCapacity(),
      anchor: { x: 0, y: 0 },
      zIndex: OVERLAY_Z,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    this.sprites = [];
    for (let i = 0; i < this.poolCapacity(); i++) {
      this.sprites.push(this.group.createSprite('hosanaptor:overlay:' + i));
    }
    return this.group !== undefined;
  }

  // PERF: every bar fill is ONE pooled sprite showing a pre-created region of the
  // quantized width/height (same pattern as the enemy health bars), instead of a row
  // of per-segment sprites. Per-frame pooled-sprite count is what the device pays
  // for — build-time solid bitmaps are nearly free.
  private solidSpecs(): SolidSpec[] {
    const panelW = Math.min(1220, this.screenWidth - 96);
    const panelH = this.screenHeight - 132;
    const rowW = Math.floor(panelW * 0.7);
    const specs: SolidSpec[] = [
      { key: 'dim', width: this.screenWidth, height: this.screenHeight, color: DIM_TINT },
      { key: 'panel', width: panelW, height: panelH, color: PANEL_DARK },
      { key: 'panelSmall', width: Math.floor(this.screenWidth * 0.6), height: Math.floor(this.screenHeight * 0.5), color: PANEL_DARK },
      { key: 'rowHighlight', width: rowW, height: 40, color: ROW_HIGHLIGHT },
      { key: 'barTrack', width: BOSS_BAR_SEGMENTS * (BOSS_BAR_SEG_W + BOSS_BAR_SEG_GAP), height: BOSS_BAR_H, color: BAR_TRACK },
      { key: 'marker', width: 2, height: BOSS_BAR_H + 4, color: BAR_MARKER },
      { key: 'pipFull', width: 9, height: 9, color: GOLD },
      { key: 'pipEmpty', width: 9, height: 9, color: 0x33415566 },
      { key: 'progressTrack', width: PROGRESS_W, height: this.screenHeight - PROGRESS_BOTTOM_INSET - PROGRESS_TOP, color: PROGRESS_TRACK },
      { key: 'progressMarker', width: PROGRESS_MARKER_W, height: PROGRESS_MARKER_H, color: PROGRESS_MARKER },
      { key: 'hullTrack', width: HULL_W, height: HULL_H, color: HULL_TRACK },
      { key: 'shieldTrack', width: HULL_W, height: SHIELD_H, color: SHIELD_TRACK },
      { key: 'ringPipLit', width: RING_PIP_SIZE, height: RING_PIP_SIZE, color: CYAN },
      { key: 'ringPipDim', width: RING_PIP_SIZE, height: RING_PIP_SIZE, color: RING_DIM },
      { key: 'beamAura', width: BEAM_AURA_W, height: this.screenHeight, color: BEAM_AURA_COLOR },
      { key: 'beamGlow', width: BEAM_GLOW_W, height: this.screenHeight, color: BEAM_GLOW_COLOR },
      { key: 'beamCore', width: BEAM_CORE_W, height: this.screenHeight, color: BEAM_CORE_COLOR },
      { key: 'beamHot', width: BEAM_HOT_W, height: this.screenHeight, color: BEAM_HOT_COLOR },
      { key: 'beamPulse', width: BEAM_PULSE_W, height: BEAM_PULSE_H, color: BEAM_PULSE_COLOR },
      { key: 'beamEmitter', width: BEAM_EMITTER_W, height: BEAM_EMITTER_H, color: BEAM_EMITTER_COLOR },
    ];
    // Quantized fill widths: one region per fill step so a bar is a single sprite.
    const hullSteps = this.hullSegmentCount();
    for (let i = 1; i <= hullSteps; i++) {
      specs.push({ key: 'hullFillHigh' + i, width: HULL_SEG_W * i, height: HULL_H - 2, color: HULL_FILL_HIGH });
      specs.push({ key: 'hullFillLow' + i, width: HULL_SEG_W * i, height: HULL_H - 2, color: HULL_FILL_LOW });
      specs.push({ key: 'shieldFill' + i, width: HULL_SEG_W * i, height: SHIELD_H - 2, color: SHIELD_FILL });
    }
    for (let i = 1; i <= BOSS_BAR_SEGMENTS; i++) {
      specs.push({ key: 'bossFill' + i, width: BOSS_BAR_SEG_W * i, height: BOSS_BAR_H - 2, color: BAR_FILL });
    }
    const progressSteps = this.progressSegmentCount();
    for (let i = 1; i <= progressSteps; i++) {
      specs.push({ key: 'progressFill' + i, width: PROGRESS_W, height: PROGRESS_SEG_H * i, color: PROGRESS_FILL });
    }
    return specs;
  }

  private hullSegmentCount(): number {
    return Math.max(1, Math.floor(HULL_W / (HULL_SEG_W + HULL_SEG_GAP)));
  }

  // ---- per-frame rect placement (pooled) ----

  private beginFrame(): void {
    this.used = 0;
  }

  // Cold path (shop rows, panels): resolves the region by string key. Per-frame HUD
  // bars/pips use rectByIndex with the numeric indexes resolved at build.
  private rect(key: string, x: number, y: number): void {
    const regionIndex = this.regionIndex[key];
    if (regionIndex === undefined) return;
    this.rectByIndex(regionIndex, x, y);
  }

  /** @hotPath — pooled rect placement; no allocation, no string hashing. */
  private rectByIndex(regionIndex: number, x: number, y: number): void {
    if (regionIndex < 0) return;
    const sprite = this.sprites[this.used];
    if (!sprite) return;
    sprite.setFrame(this.frameIds[regionIndex]);
    sprite.setWorldPosition(x, y);
    sprite.setVisible(true);
    this.used++;
  }

  // Place a pooled sprite showing an explicit region (used for the raptor-art marker,
  // whose region was appended to the pool's region list at build time).
  private rectIndex(regionIndex: number, region: GameRegionSource, x: number, y: number): void {
    this.rectByIndex(regionIndex, x, y);
  }

  private hideRest(): void {
    for (let i = this.used; i < this.lastUsed; i++) {
      const sprite = this.sprites[i];
      if (!sprite) break;
      if (sprite.isVisible) sprite.setVisible(false);
    }
    this.lastUsed = this.used;
  }

  /** Hide every overlay rect (called when the scene is in a no-overlay state). */
  hideAll(): void {
    this.beginFrame();
    this.hideRest();
  }

  // ---- boss HP bar (drawn during playing/levelClear when a boss is live) ----
  // Returns the next free pool index so a caller building a fuller overlay can keep
  // appending rects; bossBar is always laid out first when present.
  bossBar(snapshot: HosanaptorSnapshot): void {
    const barTotalW = BOSS_BAR_SEGMENTS * (BOSS_BAR_SEG_W + BOSS_BAR_SEG_GAP);
    const barX = Math.floor(this.screenWidth / 2 - barTotalW / 2);
    this.rectByIndex(this.idxBarTrack, barX, BOSS_BAR_Y);
    const ratio = snapshot.bossMaxHp > 0 ? Math.max(0, Math.min(1, snapshot.bossHp / snapshot.bossMaxHp)) : 0;
    const filled = Math.round(ratio * BOSS_BAR_SEGMENTS);
    if (filled > 0) {
      this.rectByIndex(this.idxBossFill[filled - 1] ?? -1, barX + 1, BOSS_BAR_Y + 1);
    }
    // Phase markers at the 2/3 and 1/3 escalation thresholds.
    this.rectByIndex(this.idxMarker, barX + Math.floor(barTotalW * (2 / 3)), BOSS_BAR_Y - 2);
    this.rectByIndex(this.idxMarker, barX + Math.floor(barTotalW * (1 / 3)), BOSS_BAR_Y - 2);
  }

  // Vertical level-progress track on the right edge with a climbing raptor marker
  // (reference drawHud parity). The fill grows UPWARD from the bottom as levelProgress
  // rises; the marker rides the top of the fill. All pooled rects, no rescale.
  private progressBar(snapshot: HosanaptorSnapshot): void {
    const trackH = this.screenHeight - PROGRESS_BOTTOM_INSET - PROGRESS_TOP;
    if (trackH <= 0) return;
    const x = this.screenWidth - PROGRESS_X;
    this.rectByIndex(this.idxProgressTrack, x, PROGRESS_TOP);
    const progress = Math.max(0, Math.min(1, snapshot.levelProgress));
    const segPitch = PROGRESS_SEG_H + PROGRESS_SEG_GAP;
    const segCount = this.progressSegmentCount();
    const filled = Math.round(progress * segCount);
    // Fill upward from the bottom of the track: one quantized-height region.
    const bottom = PROGRESS_TOP + segCount * segPitch;
    if (filled > 0) {
      this.rectByIndex(this.idxProgressFill[filled - 1] ?? -1, x, bottom - filled * segPitch);
    }
    // Raptor marker rides the top edge of the fill (clamped within the track). Prefer the
    // real painted-ship region; fall back to the solid 'progressMarker' rect until art loads.
    const fillTopY = bottom - filled * segPitch;
    const markerY = Math.max(PROGRESS_TOP - PROGRESS_MARKER_H, fillTopY - PROGRESS_MARKER_H);
    const markerX = x - Math.floor((PROGRESS_MARKER_W - PROGRESS_W) / 2);
    if (this.raptorRegion && this.raptorRegionIndex >= 0) {
      this.rectByIndex(this.raptorRegionIndex, markerX, markerY);
    } else {
      this.rectByIndex(this.idxProgressMarker, markerX, markerY);
    }
  }

  // Hull (health) bar: dark track + a segmented green/red fill that shrinks with hull
  // ratio (reference drawHud parity). Placed every playing frame; pool-stable (fixed cells).
  // Layered plasma beam fired straight up from the player. The long rails are fixed
  // screen-height, bottom-anchored at the player nose. Two energy bands move upward at
  // different phases; the emitter bloom widens the base so it no longer reads as a box.
  private beamRect(snapshot: HosanaptorSnapshot): void {
    const beam = snapshot.beam;
    if (!beam) return;
    const y = beam.bottomY - this.screenHeight;
    const flicker = Math.floor(snapshot.elapsedMs / 48) % 3 - 1;
    this.rectByIndex(this.idxBeamAura, beam.x - BEAM_AURA_W / 2, y);
    this.rectByIndex(this.idxBeamGlow, beam.x - BEAM_GLOW_W / 2 + flicker, y);
    this.rectByIndex(this.idxBeamCore, beam.x - BEAM_CORE_W / 2, y);
    this.rectByIndex(this.idxBeamHot, beam.x - BEAM_HOT_W / 2 - flicker, y);

    const beamLength = Math.max(1, beam.bottomY - beam.topY);
    const pulseCycle = Math.max(1, Math.floor(beamLength / 2));
    const pulseOffset = Math.floor(snapshot.elapsedMs / 2) % pulseCycle;
    const secondOffset = (pulseOffset + Math.floor(pulseCycle / 2)) % pulseCycle;
    this.rectByIndex(this.idxBeamPulse, beam.x - BEAM_PULSE_W / 2, beam.bottomY - pulseOffset);
    this.rectByIndex(this.idxBeamPulse, beam.x - BEAM_PULSE_W / 2, beam.bottomY - secondOffset);
    this.rectByIndex(this.idxBeamEmitter, beam.x - BEAM_EMITTER_W / 2, beam.bottomY - BEAM_EMITTER_H / 2);
  }

  private hullBar(snapshot: HosanaptorSnapshot): void {
    this.rectByIndex(this.idxHullTrack, HULL_X, HULL_Y);
    const maxHp = snapshot.player.maxHp;
    const ratio = maxHp > 0 ? Math.max(0, Math.min(1, snapshot.player.hp / maxHp)) : 0;
    const segCount = this.hullSegmentCount();
    const filled = Math.max(ratio > 0 ? 1 : 0, Math.round(ratio * segCount));
    if (filled > 0) {
      const fills = ratio <= HULL_LOW_RATIO ? this.idxHullFillLow : this.idxHullFillHigh;
      this.rectByIndex(fills[filled - 1] ?? -1, HULL_X, HULL_Y + 1);
    }
  }

  // Remaining shield charges as a cyan bar above the hull bar; hidden until the
  // Energy Shield upgrade is owned (bug: "remaining shield bar not visible").
  private shieldBar(snapshot: HosanaptorSnapshot): void {
    const player = snapshot.player;
    if (player.maxShield <= 0) return;
    this.rectByIndex(this.idxShieldTrack, HULL_X, SHIELD_Y);
    const ratio = Math.max(0, Math.min(1, player.shield / player.maxShield));
    const segCount = this.hullSegmentCount();
    const filled = Math.max(player.shield > 0 ? 1 : 0, Math.round(ratio * segCount));
    if (filled > 0) {
      this.rectByIndex(this.idxShieldFill[filled - 1] ?? -1, HULL_X, SHIELD_Y + 1);
    }
  }

  // Wingman HP pips under the hull bar while the drone upgrade is owned (bug:
  // "wing man health not showing").
  private wingmanPips(snapshot: HosanaptorSnapshot): void {
    const player = snapshot.player;
    if (player.wingmanMaxHp <= 0) return;
    const total = Math.min(WINGMAN_MAX_PIPS, player.wingmanMaxHp);
    for (let i = 0; i < total; i++) {
      this.rectByIndex(i < player.wingmanHp ? this.idxPipFull : this.idxPipEmpty, WINGMAN_PIPS_X + i * WINGMAN_PIP_STEP, WINGMAN_PIPS_Y);
    }
  }

  // Which cooldown rings are visible (shared by the rect + text passes).
  private showRocketRing(snapshot: HosanaptorSnapshot): boolean {
    const player = snapshot.player;
    return player.loadout.rocketPods > 0 || player.rocketTimerMs > 0;
  }

  private showLaserRing(snapshot: HosanaptorSnapshot): boolean {
    return snapshot.player.loadout.laser > 0;
  }

  // Small circular cooldown timers for the timed weapons (rocket pods + shop laser):
  // lit pips sweep clockwise as the weapon recharges; a full ring means ready/firing.
  private cooldownRings(snapshot: HosanaptorSnapshot): void {
    const player = snapshot.player;
    if (this.showRocketRing(snapshot)) {
      const max = player.rocketCooldownMaxMs;
      const ready = max > 0 ? 1 - Math.max(0, Math.min(1, player.rocketCooldownMs / max)) : 1;
      this.ring(RING_ROCKET_X, RING_Y, ready);
    }
    if (this.showLaserRing(snapshot)) {
      const ready = 1 - Math.max(0, Math.min(1, player.laserCooldownMs / HOSANAPTOR_LASER_COOLDOWN_WINDOW_MS));
      this.ring(RING_LASER_X, RING_Y, ready);
    }
  }

  private ring(cx: number, cy: number, readyFraction: number): void {
    const lit = Math.round(Math.max(0, Math.min(1, readyFraction)) * RING_PIP_COUNT);
    const half = Math.floor(RING_PIP_SIZE / 2);
    if (this.compactHud) {
      // Device: lit pips only. Cooling = a growing arc; ready = a sparse full ring
      // (every other pip) so "ready" still reads without 8 sprites per ring.
      if (lit >= RING_PIP_COUNT) {
        for (let i = 0; i < RING_PIP_COUNT; i += 2) {
          const off = RING_PIP_OFFSETS[i];
          this.rectByIndex(this.idxRingLit, cx + off[0] - half, cy + off[1] - half);
        }
        return;
      }
      for (let i = 0; i < lit; i++) {
        const off = RING_PIP_OFFSETS[i];
        this.rectByIndex(this.idxRingLit, cx + off[0] - half, cy + off[1] - half);
      }
      return;
    }
    for (let i = 0; i < RING_PIP_COUNT; i++) {
      const off = RING_PIP_OFFSETS[i];
      this.rectByIndex(i < lit ? this.idxRingLit : this.idxRingDim, cx + off[0] - half, cy + off[1] - half);
    }
  }

  // ---- state overlays ----
  //
  // Rect placement and text drawing are SPLIT into two passes:
  //   - syncRects(snapshot)  — places every pooled rect; called from the scene's
  //     updateSceneSprites() (the UPDATE phase), so world.update() projects the
  //     overlay sprites the SAME frame.
  //   - drawTextLayer(...)   — draws the cached HUD text; called from drawHud()
  //     (the RENDER phase) via the HUD layer.
  //
  // Why split: pooled-sprite projection (drawable flag + screen position) runs inside
  // world.update() during the UPDATE phase. The previous single renderState() placed
  // rects in drawHud() (RENDER phase) — AFTER that frame's projection — so an overlay
  // panel only became visible a frame later, and on device the frozen-state panel/text
  // failed to appear at all (the boss bar in the always-running playing path happened
  // to survive; frozen panels did not). Placing rects in the update phase fixes it.

  // RECT PASS (update phase): place all pooled overlay rects for the current state.
  syncRects(snapshot: HosanaptorSnapshot): void {
    this.beginFrame();
    const state = snapshot.state;
    const bossLive = snapshot.bossMaxHp > 0 && snapshot.bossHp > 0;

    if (state === 'playing') {
      // Beam first so the HUD bars (placed next) draw over it, not under.
      this.beamRect(snapshot);
      this.hullBar(snapshot);
      this.shieldBar(snapshot);
      this.wingmanPips(snapshot);
      this.cooldownRings(snapshot);
      this.progressBar(snapshot);
      if (bossLive) {
        this.bossBar(snapshot);
      }
      this.hideRest();
      return;
    }

    // Frozen states draw a dim wash + panel.
    this.rect('dim', 0, 0);
    if (state === 'shop' && snapshot.shop) {
      this.syncShopRects(snapshot);
    } else if (state === 'results' && snapshot.results) {
      this.syncResultsRects();
    }
    // levelClear / dead / won use only the dim + centered text (no panel rect).
    this.hideRest();
  }

  // TEXT PASS (render phase): draw the cached HUD text for the current state.
  drawTextLayer(
    snapshot: HosanaptorSnapshot,
    drawText: (key: string, text: string, x: number, y: number, color: number, font: unknown) => void,
    drawCentered: (screen: GameScreen, text: string, cx: number, y: number, color: number, font: unknown) => void,
    screen: GameScreen
  ): void {
    const state = snapshot.state;
    const bossLive = snapshot.bossMaxHp > 0 && snapshot.bossHp > 0;

    if (state === 'playing') {
      if (bossLive) {
        drawCentered(screen, snapshot.level >= 10 ? 'MOTHERSHIP CORE' : 'BOSS', Math.floor(this.screenWidth / 2), BOSS_BAR_Y - 26, RED, this.smallFont);
      }
      const player = snapshot.player;
      if (player.wingmanMaxHp > 0) {
        drawText('hud.wing', 'WING', HULL_X, WINGMAN_PIPS_Y - 6, MUTED, this.smallFont);
      }
      // Cooldown-ring labels + a seconds countdown in the ring center while recharging.
      if (this.showRocketRing(snapshot)) {
        drawText('hud.rkt', 'RKT', RING_ROCKET_X - 17, RING_Y + 24, MUTED, this.smallFont);
        if (player.rocketCooldownMs > 200) {
          drawText('hud.rktCd', String(Math.ceil(player.rocketCooldownMs / 1000)), RING_ROCKET_X - 5, RING_Y - 12, WHITE, this.smallFont);
        }
      }
      if (this.showLaserRing(snapshot)) {
        drawText('hud.lsr', 'LSR', RING_LASER_X - 16, RING_Y + 24, MUTED, this.smallFont);
        if (player.laserCooldownMs > 200) {
          drawText('hud.lsrCd', String(Math.ceil(player.laserCooldownMs / 1000)), RING_LASER_X - 5, RING_Y - 12, WHITE, this.smallFont);
        }
      }
      if (snapshot.intro) {
        this.drawIntroText(snapshot, drawCentered, screen);
      } else if (snapshot.eventWarning) {
        drawCentered(screen, snapshot.eventWarning, Math.floor(this.screenWidth / 2), Math.floor(this.screenHeight * 0.18), GOLD, this.hudFont);
      }
      return;
    }

    if (state === 'shop' && snapshot.shop) {
      this.drawShopText(snapshot.shop, drawText, drawCentered, screen);
    } else if (state === 'levelClear') {
      this.drawLevelClearText(snapshot, drawCentered, screen);
    } else if (state === 'dead') {
      this.drawDeadText(snapshot, drawCentered, screen);
    } else if (state === 'won') {
      this.drawWonText(snapshot, drawCentered, screen);
    } else if (state === 'results' && snapshot.results) {
      this.drawResultsText(snapshot, drawCentered, screen);
    }
  }

  private drawIntroText(
    snapshot: HosanaptorSnapshot,
    drawCentered: (screen: GameScreen, text: string, cx: number, y: number, color: number, font: unknown) => void,
    screen: GameScreen
  ): void {
    const intro = snapshot.intro;
    if (!intro) return;
    const cx = Math.floor(this.screenWidth / 2);
    const cy = Math.floor(this.screenHeight * 0.4);
    drawCentered(screen, 'LEVEL ' + intro.level, cx, cy - 30, CYAN, this.hudFont);
    drawCentered(screen, intro.sectorName, cx, cy + 14, WHITE, this.hudFont);
  }

  private drawLevelClearText(
    snapshot: HosanaptorSnapshot,
    drawCentered: (screen: GameScreen, text: string, cx: number, y: number, color: number, font: unknown) => void,
    screen: GameScreen
  ): void {
    const cx = Math.floor(this.screenWidth / 2);
    const cy = Math.floor(this.screenHeight * 0.36);
    drawCentered(screen, 'LEVEL ' + snapshot.level + ' CLEAR', cx, cy, GREEN, this.hudFont);
    const tally = snapshot.clearTally;
    if (tally) {
      drawCentered(screen, 'KILLS ' + tally.kills, cx, cy + 56, WHITE, this.smallFont);
      drawCentered(screen, 'CREDITS +' + tally.creditsEarned, cx, cy + 90, GOLD, this.smallFont);
      drawCentered(screen, 'BEST COMBO x' + tally.bestCombo, cx, cy + 124, CYAN, this.smallFont);
    }
    drawCentered(screen, 'PREPARING UPGRADE BAY...', cx, cy + 180, MUTED, this.smallFont);
  }

  private drawDeadText(
    snapshot: HosanaptorSnapshot,
    drawCentered: (screen: GameScreen, text: string, cx: number, y: number, color: number, font: unknown) => void,
    screen: GameScreen
  ): void {
    const cx = Math.floor(this.screenWidth / 2);
    const cy = Math.floor(this.screenHeight * 0.4);
    drawCentered(screen, 'DESTROYED', cx, cy, RED, this.hudFont);
    if (snapshot.canContinue) {
      drawCentered(screen, 'OK: CONTINUE  (' + snapshot.continueCost + ' CR)', cx, cy + 56, GOLD, this.smallFont);
    } else {
      drawCentered(screen, 'OK: VIEW RESULTS', cx, cy + 56, MUTED, this.smallFont);
    }
  }

  private drawWonText(
    _snapshot: HosanaptorSnapshot,
    drawCentered: (screen: GameScreen, text: string, cx: number, y: number, color: number, font: unknown) => void,
    screen: GameScreen
  ): void {
    const cx = Math.floor(this.screenWidth / 2);
    const cy = Math.floor(this.screenHeight * 0.4);
    drawCentered(screen, 'GALAXY SAVED', cx, cy, GOLD, this.hudFont);
    drawCentered(screen, 'OK: VIEW RESULTS', cx, cy + 56, MUTED, this.smallFont);
  }

  // Results panel geometry (shared by the rect + text passes).
  private resultsPanel(): { px: number; py: number; panelW: number; panelH: number } {
    const panelW = Math.floor(this.screenWidth * 0.6);
    const panelH = Math.floor(this.screenHeight * 0.5);
    const px = Math.floor(this.screenWidth / 2 - panelW / 2);
    const py = Math.floor(this.screenHeight / 2 - panelH / 2);
    return { px, py, panelW, panelH };
  }

  private syncResultsRects(): void {
    const panel = this.resultsPanel();
    this.rect('panelSmall', panel.px, panel.py);
  }

  private drawResultsText(
    snapshot: HosanaptorSnapshot,
    drawCentered: (screen: GameScreen, text: string, cx: number, y: number, color: number, font: unknown) => void,
    screen: GameScreen
  ): void {
    const results = snapshot.results;
    if (!results) return;
    const panel = this.resultsPanel();
    const py = panel.py;
    const cx = Math.floor(this.screenWidth / 2);
    drawCentered(screen, results.outcome === 'won' ? 'VICTORY' : 'GAME OVER', cx, py + 28, results.outcome === 'won' ? GOLD : RED, this.hudFont);
    let y = py + 90;
    const lineStep = 34;
    drawCentered(screen, 'SCORE ' + results.score, cx, y, WHITE, this.smallFont); y += lineStep;
    drawCentered(screen, 'LEVEL REACHED ' + results.level, cx, y, CYAN, this.smallFont); y += lineStep;
    drawCentered(screen, 'KILLS ' + results.stats.kills + '   ACCURACY ' + Math.round(results.accuracy * 100) + '%', cx, y, SUBTLE, this.smallFont); y += lineStep;
    if (results.isNewHighScore) {
      drawCentered(screen, 'NEW HIGH SCORE!', cx, y, GOLD, this.smallFont); y += lineStep;
    } else {
      drawCentered(screen, 'HIGH SCORE ' + results.highScore, cx, y, MUTED, this.smallFont); y += lineStep;
    }
    drawCentered(screen, 'OK / BACK: MAIN MENU', cx, py + panel.panelH - 44, MUTED, this.smallFont);
  }

  // Shop panel geometry (shared by the rect + text passes).
  private shopGeometry(itemCount: number): {
    px: number;
    py: number;
    panelW: number;
    panelH: number;
    rowTop: number;
    rowStep: number;
    rowW: number;
    previewX: number;
    previewY: number;
    previewW: number;
    previewH: number;
  } {
    const panelW = Math.min(1220, this.screenWidth - 96);
    const px = Math.floor(this.screenWidth / 2 - panelW / 2);
    const py = 66;
    const panelH = this.screenHeight - 132;
    const rowTop = py + 92;
    const rowStep = Math.min(48, Math.floor((panelH - 130) / (itemCount + 1)));
    const rowW = Math.floor(panelW * 0.7);
    const previewW = panelW - rowW - 72;
    const previewH = panelH - 180;
    const previewX = px + rowW + 48;
    const previewY = py + 104;
    return { px, py, panelW, panelH, rowTop, rowStep, rowW, previewX, previewY, previewW, previewH };
  }

  private syncShopRects(snapshot: HosanaptorSnapshot): void {
    const shop = snapshot.shop;
    if (!shop) return;
    const g = this.shopGeometry(shop.items.length);
    this.rect('panel', g.px, g.py);
    // Selection highlight: one pooled rect repositioned to the selected row.
    this.rect('rowHighlight', g.px + 24, g.rowTop + shop.selection * g.rowStep - 4);
    for (let i = 0; i < shop.items.length; i++) {
      const item = shop.items[i];
      const rowY = g.rowTop + i * g.rowStep;
      // Upgrade icon left of the row label (label is drawn at px+48). rect() no-ops if the
      // icon for this id wasn't registered, so it degrades gracefully.
      this.rect('shop-' + item.id, g.px + 12, rowY - 6);
      const pipY = rowY + 6;
      for (let tier = 0; tier < item.maxTier; tier++) {
        const pipX = g.px + 270 + tier * 14;
        this.rect(tier < item.tier ? 'pipFull' : 'pipEmpty', pipX, pipY);
      }
    }
    const launchY = g.rowTop + shop.items.length * g.rowStep;
    this.rect('shop-launch', g.px + 12, launchY - 6);
    this.syncShopPreview(snapshot.player.loadout, g.previewX, g.previewY, g.previewW);
  }

  private syncShopPreview(loadout: HosanaptorPlayerLoadoutSnapshot, x: number, y: number, width: number): void {
    const variant = hosanaptorPlayerVariantIndex(loadout);
    const regionIndex = this.previewRegionIndexes[variant];
    if (regionIndex === undefined) return;
    const shipX = x + Math.max(0, Math.floor((width - HOSANAPTOR_SHOP_PREVIEW_W) / 2));
    this.rectIndex(regionIndex, this.regions[regionIndex], shipX, y + 58);
  }

  private drawShopText(
    shop: HosanaptorShopSnapshot,
    drawText: (key: string, text: string, x: number, y: number, color: number, font: unknown) => void,
    drawCentered: (screen: GameScreen, text: string, cx: number, y: number, color: number, font: unknown) => void,
    screen: GameScreen
  ): void {
    const g = this.shopGeometry(shop.items.length);
    drawText('shop.title', 'UPGRADE BAY', g.px + 36, g.py + 30, CYAN, this.hudFont);
    drawText('shop.credits', shop.credits + ' CR', g.px + g.panelW - 200, g.py + 30, GOLD, this.hudFont);
    for (let i = 0; i < shop.items.length; i++) {
      const item = shop.items[i];
      const rowY = g.rowTop + i * g.rowStep;
      const color = item.maxed ? GREEN : item.affordable ? WHITE : MUTED;
      const rowKey = 'shop.row' + i;
      drawText(rowKey + '.label', item.label, g.px + 48, rowY, color, this.hudFont);
      drawText(rowKey + '.desc', item.description, g.px + 360, rowY + 4, SUBTLE, this.smallFont);
      const costText = item.maxed ? 'MAX' : item.cost + ' CR';
      const costColor = item.maxed ? GREEN : item.affordable ? color : 0xff6680ff;
      drawText(rowKey + '.cost', costText, g.px + g.rowW - 120, rowY + 4, costColor, this.smallFont);
    }
    const launchY = g.rowTop + shop.items.length * g.rowStep;
    drawText('shop.preview.title', 'RAPTOR PREVIEW', g.previewX, g.previewY + 12, SUBTLE, this.smallFont);
    drawText('shop.preview.hull', 'HULL ' + shop.items[5].tier + '/' + shop.items[5].maxTier, g.previewX, g.previewY + g.previewH - 72, WHITE, this.smallFont);
    drawText('shop.preview.engine', 'ENGINES ' + shop.items[7].tier + '/' + shop.items[7].maxTier, g.previewX, g.previewY + g.previewH - 42, CYAN, this.smallFont);
    drawText('shop.launch', 'LAUNCH LEVEL ' + shop.nextLevel, g.px + 48, launchY, GOLD, this.hudFont);
    drawCentered(screen, 'UP/DOWN select   OK buy or launch', Math.floor(this.screenWidth / 2), g.py + g.panelH - 36, MUTED, this.smallFont);
  }

  dispose(): void {
    // Regions/pool are owned by the (disposed) world; just drop the maps wholesale.
    this.regionIndex = {};
    this.regions = [];
    this.group = undefined;
    this.sprites = [];
    this.raptorRegion = undefined;
    this.raptorRegionIndex = -1;
    this.previewRegionIndexes.length = 0;
    this.frameIds = [];
    this.idxBeamAura = -1;
    this.idxBeamGlow = -1;
    this.idxBeamCore = -1;
    this.idxBeamHot = -1;
    this.idxBeamPulse = -1;
    this.idxBeamEmitter = -1;
    this.idxHullTrack = -1;
    this.idxShieldTrack = -1;
    this.idxBarTrack = -1;
    this.idxMarker = -1;
    this.idxPipFull = -1;
    this.idxPipEmpty = -1;
    this.idxProgressTrack = -1;
    this.idxProgressMarker = -1;
    this.idxRingLit = -1;
    this.idxRingDim = -1;
    this.idxHullFillHigh = [];
    this.idxHullFillLow = [];
    this.idxShieldFill = [];
    this.idxBossFill = [];
    this.idxProgressFill = [];
  }
}
