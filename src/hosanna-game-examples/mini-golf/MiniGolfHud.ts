/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { GameBitmapCache } from '@hs-src/hosanna-game/assets/GameBitmapCache';
import { createGameFont } from '@hs-src/hosanna-game/core/GameFont';
import type { GameBitmapSource, GameRegionSource, GameScreen } from '@hs-src/hosanna-game/core/types';
import type { Hs2dWorld } from '@hs-src/hosanna-game/hosanna2d';
import {
  MINI_GOLF_CLUB_ORDER,
  getMiniGolfClub,
  getMiniGolfClubLoftRating,
  getMiniGolfClubPowerRating,
} from './MiniGolfClubs';
import type { MiniGolfClubType, MiniGolfSnapshot } from './MiniGolfGame';
import { resolveGameAssetUri } from '../assetBundles';
import type { GameExampleContext } from '../types';

// Precomputed per-club HUD count cache keys (avoids a template-literal alloc
// per club per frame).
const MINI_GOLF_CLUB_COUNT_CACHE_KEYS: Record<MiniGolfClubType, string> = {
  driver: 'mini-golf:club-count-driver',
  iron: 'mini-golf:club-count-iron',
  wedge: 'mini-golf:club-count-wedge',
  chipper: 'mini-golf:club-count-chipper',
  putter: 'mini-golf:club-count-putter',
  fire: 'mini-golf:club-count-fire',
  key: 'mini-golf:club-count-key',
};

const MINI_GOLF_CLUB_ICONS: Record<MiniGolfClubType, string> = {
  driver: 'pkg:/asset-bundles/mini-golf/images/sprites/club-driver.png',
  iron: 'pkg:/asset-bundles/mini-golf/images/sprites/club-iron.png',
  wedge: 'pkg:/asset-bundles/mini-golf/images/sprites/club-wedge.png',
  chipper: 'pkg:/asset-bundles/mini-golf/images/sprites/club-chipper.png',
  putter: 'pkg:/asset-bundles/mini-golf/images/sprites/club-putter.png',
  fire: 'pkg:/asset-bundles/mini-golf/images/sprites/club-fire.png',
  key: 'pkg:/asset-bundles/mini-golf/images/sprites/club-key.png',
};

// Club-selection HUD layout (screen pixels, 1280-wide layout).
const CLUB_ICON_WIDTH = 42;
const CLUB_ICON_HEIGHT = 54;
const CLUB_SLOT_WIDTH = 54;
const CLUB_SLOT_HEIGHT = 62;
const CLUB_SLOT_GAP = 6;
const CLUB_STRIP_WIDTH = CLUB_SLOT_WIDTH * MINI_GOLF_CLUB_ORDER.length + CLUB_SLOT_GAP * (MINI_GOLF_CLUB_ORDER.length - 1);
const CLUB_STRIP_TOP = 24;
const CLUB_PANEL_TOP = CLUB_STRIP_TOP + CLUB_SLOT_HEIGHT + 8;
const CLUB_PANEL_HEIGHT = 86;
const CLUB_STAT_BAR_WIDTH = 96;
const CLUB_STAT_BAR_HEIGHT = 12;
const CLUB_STAT_POWER_CACHE_KEY = 'mini-golf:club-stat-PWR';
const CLUB_STAT_LOFT_CACHE_KEY = 'mini-golf:club-stat-LOFT';
const MASCOT_BUBBLE_WIDTH = 420;
const MASCOT_BUBBLE_HEIGHT = 44;
const MASCOT_BUBBLE_MARGIN = 8;
const RESULT_BANNER_WIDTH = 440;
const RESULT_BANNER_HEIGHT = 178;
const RESULT_STAR_SIZE = 34;
const RESULT_STAR_GAP = 12;
const RESULT_STAR_TEXT = '★';
const RESULT_STAR_CACHE_KEYS = [
  'mini-golf:result-star-0',
  'mini-golf:result-star-1',
  'mini-golf:result-star-2',
];

function hasResultStar(starsEarned: number, value: number): boolean {
  return Math.floor(starsEarned / value) % 2 === 1;
}

export class MiniGolfHud {
  private readonly titleFont = createGameFont(34, true);
  private readonly hudFont = createGameFont(22, true);
  private readonly smallFont = createGameFont(17);
  // Change-keyed HUD strings: rebuilt only when their inputs change, so the
  // per-frame HUD draw does no string concatenation in the steady state.
  private statusLineText = '';
  private statusLineCourseIndex = -1;
  private statusLinePar = -1;
  private statusLineStrokes = -1;
  private statusLineScore = -1;
  private statusLineCollectedGems = -1;
  private statusLineTotalGems = -1;
  private clubNameText = '';
  private clubNameLabel = '';
  private clubNameCount = -2;
  private resultStatsText = '';
  private resultStatsStrokes = -1;
  private resultStatsPar = -1;
  private readonly clubCountText: Partial<Record<MiniGolfClubType, string>> = {};
  private readonly clubCountValue: Partial<Record<MiniGolfClubType, number>> = {};
  private clubIconRegions: Partial<Record<MiniGolfClubType, GameRegionSource>> = {};

  constructor(private readonly context: GameExampleContext, private readonly bitmapCache: GameBitmapCache) {}

  draw(screen: GameScreen, renderer: Hs2dWorld['textRenderer'], snapshot: MiniGolfSnapshot, renderScale: number): void {
    renderer.drawBitmapText(screen, {
      cacheKey: 'mini-golf:title',
      text: 'Mini Golf',
      x: 30,
      y: 33,
      color: 0xffffffff,
      font: this.titleFont,
    });
    renderer.drawBitmapText(screen, {
      cacheKey: 'mini-golf:status',
      text: this.getStatusLine(snapshot),
      x: 30,
      y: 75,
      color: 0xdbeafeff,
      font: this.hudFont,
    });
    this.drawClubHud(screen, renderer, snapshot);
    if (snapshot.isHoled) {
      this.drawResultBanner(screen, renderer, snapshot);
    }
    this.drawMascotSpeechBubble(screen, renderer, snapshot, renderScale);
  }

  private getStatusLine(snapshot: MiniGolfSnapshot): string {
    let collectedGems = 0;
    for (let i = 0; i < snapshot.gems.length; i++) {
      if (snapshot.gems[i].collected) {
        collectedGems++;
      }
    }
    const totalGems = snapshot.gems.length;
    if (snapshot.courseIndex === this.statusLineCourseIndex &&
      snapshot.par === this.statusLinePar &&
      snapshot.strokes === this.statusLineStrokes &&
      snapshot.score === this.statusLineScore &&
      collectedGems === this.statusLineCollectedGems &&
      totalGems === this.statusLineTotalGems) {
      return this.statusLineText;
    }
    const gems = totalGems > 0 ? `  Gems ${collectedGems}/${totalGems}` : '';
    this.statusLineText = `${snapshot.courseName}  Par ${snapshot.par}  Strokes ${snapshot.strokes}  Score ${snapshot.score}${gems}`;
    this.statusLineCourseIndex = snapshot.courseIndex;
    this.statusLinePar = snapshot.par;
    this.statusLineStrokes = snapshot.strokes;
    this.statusLineScore = snapshot.score;
    this.statusLineCollectedGems = collectedGems;
    this.statusLineTotalGems = totalGems;
    return this.statusLineText;
  }

  private getResultStatsText(snapshot: MiniGolfSnapshot): string {
    if (snapshot.strokes === this.resultStatsStrokes && snapshot.par === this.resultStatsPar) {
      return this.resultStatsText;
    }
    this.resultStatsText = 'Strokes ' + String(snapshot.strokes) + ' · Par ' + String(snapshot.par);
    this.resultStatsStrokes = snapshot.strokes;
    this.resultStatsPar = snapshot.par;
    return this.resultStatsText;
  }

  private drawResultBanner(screen: GameScreen, renderer: Hs2dWorld['textRenderer'], snapshot: MiniGolfSnapshot): void {
    const bannerX = Math.floor((this.context.screenWidth - RESULT_BANNER_WIDTH) / 2);
    const bannerY = Math.floor((this.context.screenHeight - RESULT_BANNER_HEIGHT) / 2);
    screen.DrawRect(bannerX, bannerY, RESULT_BANNER_WIDTH, RESULT_BANNER_HEIGHT, 0x0f172ae6);
    screen.DrawRect(bannerX, bannerY, RESULT_BANNER_WIDTH, 3, 0xfde047ff);
    screen.DrawRect(bannerX, bannerY + RESULT_BANNER_HEIGHT - 3, RESULT_BANNER_WIDTH, 3, 0xfde047ff);
    screen.DrawRect(bannerX, bannerY, 3, RESULT_BANNER_HEIGHT, 0xfde047ff);
    screen.DrawRect(bannerX + RESULT_BANNER_WIDTH - 3, bannerY, 3, RESULT_BANNER_HEIGHT, 0xfde047ff);
    renderer.drawBitmapText(screen, {
      cacheKey: 'mini-golf:result-label',
      text: snapshot.resultLabel,
      x: bannerX + 150,
      y: bannerY + 24,
      color: 0xffffffff,
      font: this.titleFont,
    });
    renderer.drawBitmapText(screen, {
      cacheKey: 'mini-golf:result-stats',
      text: this.getResultStatsText(snapshot),
      x: bannerX + 132,
      y: bannerY + 72,
      color: 0xcbd5e1ff,
      font: this.hudFont,
    });
    const starsX = bannerX + Math.floor((RESULT_BANNER_WIDTH - RESULT_STAR_SIZE * 3 - RESULT_STAR_GAP * 2) / 2);
    const starsY = bannerY + 116;
    this.drawResultStar(screen, renderer, starsX, starsY, 0, hasResultStar(snapshot.starsEarned, 1));
    this.drawResultStar(screen, renderer, starsX + RESULT_STAR_SIZE + RESULT_STAR_GAP, starsY, 1, hasResultStar(snapshot.starsEarned, 2));
    this.drawResultStar(screen, renderer, starsX + (RESULT_STAR_SIZE + RESULT_STAR_GAP) * 2, starsY, 2, hasResultStar(snapshot.starsEarned, 4));
  }

  private drawResultStar(screen: GameScreen, renderer: Hs2dWorld['textRenderer'], x: number, y: number, index: number, filled: boolean): void {
    const color = filled ? 0xfde047ff : 0x33415599;
    screen.DrawRect(x, y, RESULT_STAR_SIZE, RESULT_STAR_SIZE, 0x1e293bd9);
    renderer.drawBitmapText(screen, {
      cacheKey: RESULT_STAR_CACHE_KEYS[index],
      text: RESULT_STAR_TEXT,
      x: x + 7,
      y: y + 2,
      color,
      font: this.hudFont,
    });
  }

  private drawMascotSpeechBubble(screen: GameScreen, renderer: Hs2dWorld['textRenderer'], snapshot: MiniGolfSnapshot, renderScale: number): void {
    if (snapshot.message === '') {
      return;
    }
    const mascot = snapshot.mascot;
    const mascotScreenX = (mascot.x + mascot.width / 2 - snapshot.cameraX) * renderScale;
    const mascotHeadY = (mascot.y - snapshot.cameraY) * renderScale;
    let bubbleX = Math.round(mascotScreenX - MASCOT_BUBBLE_WIDTH / 2);
    let bubbleY = Math.round(mascotHeadY - MASCOT_BUBBLE_HEIGHT - 12);
    bubbleX = Math.max(MASCOT_BUBBLE_MARGIN, Math.min(this.context.screenWidth - MASCOT_BUBBLE_WIDTH - MASCOT_BUBBLE_MARGIN, bubbleX));
    bubbleY = Math.max(MASCOT_BUBBLE_MARGIN, Math.min(this.context.screenHeight - MASCOT_BUBBLE_HEIGHT - MASCOT_BUBBLE_MARGIN, bubbleY));
    screen.DrawRect(bubbleX + 4, bubbleY, MASCOT_BUBBLE_WIDTH - 8, MASCOT_BUBBLE_HEIGHT, 0x0f172ae6);
    screen.DrawRect(bubbleX + 2, bubbleY + 2, MASCOT_BUBBLE_WIDTH - 4, MASCOT_BUBBLE_HEIGHT - 4, 0x0f172ae6);
    screen.DrawRect(bubbleX, bubbleY + 4, MASCOT_BUBBLE_WIDTH, MASCOT_BUBBLE_HEIGHT - 8, 0x0f172ae6);
    screen.DrawRect(bubbleX + 10, bubbleY + MASCOT_BUBBLE_HEIGHT, 20, 3, 0xfde047ff);
    renderer.drawBitmapText(screen, {
      cacheKey: 'mini-golf:message',
      text: snapshot.message,
      x: bubbleX + 14,
      y: bubbleY + 12,
      color: 0xffffffff,
      font: this.smallFont,
    });
  }

  /** Change-keyed selected-club label ("Driver" or "Fire Club x2"). */
  private getClubNameText(label: string, count: number): string {
    if (label === this.clubNameLabel && count === this.clubNameCount) {
      return this.clubNameText;
    }
    this.clubNameText = count >= 0 ? `${label} x${count}` : label;
    this.clubNameLabel = label;
    this.clubNameCount = count;
    return this.clubNameText;
  }

  /** Change-keyed per-club count label; rebuilds only when the count changes. */
  private getClubCountText(clubType: MiniGolfClubType, count: number): string {
    if (this.clubCountValue[clubType] === count) {
      return this.clubCountText[clubType] ?? '';
    }
    const text = `${count}`;
    this.clubCountValue[clubType] = count;
    this.clubCountText[clubType] = text;
    return text;
  }

  /** Club strip: one icon per club, selection highlight, and a panel with the
   * selected club's name and stat bars. */
  private drawClubHud(screen: GameScreen, renderer: Hs2dWorld['textRenderer'], snapshot: MiniGolfSnapshot): void {
    const stripX = this.context.screenWidth - CLUB_STRIP_WIDTH - 30;
    for (let i = 0; i < MINI_GOLF_CLUB_ORDER.length; i++) {
      const clubType = MINI_GOLF_CLUB_ORDER[i];
      const slotX = stripX + i * (CLUB_SLOT_WIDTH + CLUB_SLOT_GAP);
      const isSelected = clubType === snapshot.inventory.selectedClub;
      const count = this.getClubCount(clubType, snapshot);
      screen.DrawRect(slotX, CLUB_STRIP_TOP, CLUB_SLOT_WIDTH, CLUB_SLOT_HEIGHT, isSelected ? 0x1e293bd9 : 0x0f172a99);
      const icon = this.getClubIconRegion(clubType);
      if (icon) {
        screen.DrawObject(slotX + (CLUB_SLOT_WIDTH - CLUB_ICON_WIDTH) / 2, CLUB_STRIP_TOP + 4, icon);
      }
      if (count === 0) {
        // Out of stock (fire/key): dim the whole slot.
        screen.DrawRect(slotX, CLUB_STRIP_TOP, CLUB_SLOT_WIDTH, CLUB_SLOT_HEIGHT, 0x0f172ab4);
      }
      if (isSelected) {
        screen.DrawRect(slotX, CLUB_STRIP_TOP, CLUB_SLOT_WIDTH, 2, 0xfde047ff);
        screen.DrawRect(slotX, CLUB_STRIP_TOP + CLUB_SLOT_HEIGHT - 2, CLUB_SLOT_WIDTH, 2, 0xfde047ff);
        screen.DrawRect(slotX, CLUB_STRIP_TOP, 2, CLUB_SLOT_HEIGHT, 0xfde047ff);
        screen.DrawRect(slotX + CLUB_SLOT_WIDTH - 2, CLUB_STRIP_TOP, 2, CLUB_SLOT_HEIGHT, 0xfde047ff);
      }
      if (count >= 0) {
        screen.DrawRect(slotX + CLUB_SLOT_WIDTH - 20, CLUB_STRIP_TOP + CLUB_SLOT_HEIGHT - 20, 18, 18, 0x0f172ad9);
        renderer.drawBitmapText(screen, {
          cacheKey: MINI_GOLF_CLUB_COUNT_CACHE_KEYS[clubType],
          text: this.getClubCountText(clubType, count),
          x: slotX + CLUB_SLOT_WIDTH - 15,
          y: CLUB_STRIP_TOP + CLUB_SLOT_HEIGHT - 19,
          color: 0xfde047ff,
          font: this.smallFont,
        });
      }
    }

    const club = getMiniGolfClub(snapshot.inventory.selectedClub);
    const selectedCount = this.getClubCount(club.type, snapshot);
    screen.DrawRect(stripX, CLUB_PANEL_TOP, CLUB_STRIP_WIDTH, CLUB_PANEL_HEIGHT, 0x0f172ab3);
    renderer.drawBitmapText(screen, {
      cacheKey: 'mini-golf:club-name',
      text: this.getClubNameText(club.label, selectedCount),
      x: stripX + 12,
      y: CLUB_PANEL_TOP + 8,
      color: 0xffffffff,
      font: this.hudFont,
    });
    this.drawClubStatBar(screen, renderer, 'PWR', CLUB_STAT_POWER_CACHE_KEY, stripX + 12, CLUB_PANEL_TOP + 38, getMiniGolfClubPowerRating(club), 0x4ade80ff);
    this.drawClubStatBar(screen, renderer, 'LOFT', CLUB_STAT_LOFT_CACHE_KEY, stripX + 176, CLUB_PANEL_TOP + 38, getMiniGolfClubLoftRating(club), 0x38bdf8ff);
    renderer.drawBitmapText(screen, {
      cacheKey: 'mini-golf:club-desc',
      text: club.description,
      x: stripX + 12,
      y: CLUB_PANEL_TOP + 60,
      color: 0xcbd5e1ff,
      font: this.smallFont,
    });
  }

  private drawClubStatBar(screen: GameScreen, renderer: Hs2dWorld['textRenderer'], label: string, cacheKey: string, x: number, y: number, ratio: number, fillColor: number): void {
    renderer.drawBitmapText(screen, {
      cacheKey,
      text: label,
      x,
      y: y - 1,
      color: 0x94a3b8ff,
      font: this.smallFont,
    });
    const barX = x + 46;
    screen.DrawRect(barX, y, CLUB_STAT_BAR_WIDTH, CLUB_STAT_BAR_HEIGHT, 0x33415599);
    const clamped = Math.min(1, Math.max(0, ratio));
    const fillWidth = Math.max(2, Math.round((CLUB_STAT_BAR_WIDTH - 2) * clamped));
    screen.DrawRect(barX + 1, y + 1, fillWidth, CLUB_STAT_BAR_HEIGHT - 2, fillColor);
  }

  /** Remaining uses for stocked clubs (fire/key); -1 means always available. */
  private getClubCount(clubType: MiniGolfClubType, snapshot: MiniGolfSnapshot): number {
    if (clubType === 'fire') {
      return snapshot.inventory.fireClubs;
    }
    if (clubType === 'key') {
      return snapshot.inventory.keyClubs;
    }
    return -1;
  }

  private getClubIconRegion(clubType: MiniGolfClubType): GameRegionSource | undefined {
    let region = this.clubIconRegions[clubType];
    if (!region) {
      const bitmap = this.bitmapCache.getOrCreate(resolveGameAssetUri(this.context, MINI_GOLF_CLUB_ICONS[clubType]));
      if (!bitmap) {
        return undefined;
      }
      region = createRegion(bitmap, 0, 0, CLUB_ICON_WIDTH, CLUB_ICON_HEIGHT);
      this.clubIconRegions[clubType] = region;
    }
    return region;
  }
}

export function createRegion(bitmap: GameBitmapSource, x: number, y: number, width: number, height: number): GameRegionSource {
  // @ts-expect-error - Roku roRegion accepts bitmap region args, and the web simulator mirrors that BRS API.
  return CreateObject<GameRegionSource>('roRegion', bitmap, x, y, width, height);
}
