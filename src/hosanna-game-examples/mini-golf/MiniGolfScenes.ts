import type { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import { Hs2dGame, Hs2dMenuScene, Hs2dOverlayScene, Hs2dScene } from '@hs-src/hosanna-game/hosanna2d';
import { Hs2dControlPairingScene, Hs2dControlPlayerPickerScene } from '@hs-src/hosanna-game/control';
import { buildPagedMenu, Hs2dSceneMenu, PAGED_MENU_NEXT_ID, PAGED_MENU_PREVIOUS_ID } from '@hs-src/hosanna-game/ui';
import { resolveGameAssetUri } from '../assetBundles';
import { DEBUG_UNLOCK_ALL_LEVELS } from '../debugFlags';
import { GameTitleBackdrop } from '../menu/GameTitleBackdrop';
import type { GameExampleContext } from '../types';
import { MiniGolfGameController } from './MiniGolfGameController';

interface MiniGolfCourseEntry {
  file: string;
  name: string;
}

const UNLOCKED_COURSES_SETTING = 'miniGolfUnlockedCourses';
const COURSE_STARS_SETTING_PREFIX = 'miniGolfCourseStars';

function getUnlockedCourseCount(context: GameExampleContext): number {
  const raw = context.settings[UNLOCKED_COURSES_SETTING];
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 1) {
    return 1;
  }
  return Math.floor(raw);
}

/** Completing course N unlocks course N+1 (persisted via settings). */
export function unlockNextCourse(context: GameExampleContext, completedCourseIndex: number): void {
  const unlocked = getUnlockedCourseCount(context);
  const nextUnlocked = completedCourseIndex + 2;
  if (nextUnlocked > unlocked) {
    context.updateSetting(UNLOCKED_COURSES_SETTING, nextUnlocked);
  }
}

function starsSettingKey(courseIndex: number): string {
  return COURSE_STARS_SETTING_PREFIX + String(courseIndex);
}

function normalizeStars(stars: number): number {
  if (!Number.isFinite(stars) || stars <= 0) {
    return 0;
  }
  return Math.min(7, Math.floor(stars));
}

function hasStar(stars: number, value: number): boolean {
  return Math.floor(normalizeStars(stars) / value) % 2 === 1;
}

function mergeStars(savedStars: number, earnedStars: number): number {
  let merged = normalizeStars(savedStars);
  const earned = normalizeStars(earnedStars);
  if (hasStar(earned, 1) && !hasStar(merged, 1)) {
    merged += 1;
  }
  if (hasStar(earned, 2) && !hasStar(merged, 2)) {
    merged += 2;
  }
  if (hasStar(earned, 4) && !hasStar(merged, 4)) {
    merged += 4;
  }
  return merged;
}

export function getCourseStars(context: GameExampleContext, courseIndex: number): number {
  const raw = context.settings[starsSettingKey(courseIndex)];
  if (typeof raw !== 'number') {
    return 0;
  }
  return normalizeStars(raw);
}

export function saveCourseStars(context: GameExampleContext, courseIndex: number, stars: number): void {
  const savedStars = getCourseStars(context, courseIndex);
  const nextStars = mergeStars(savedStars, stars);
  if (nextStars !== savedStars) {
    context.updateSetting(starsSettingKey(courseIndex), nextStars);
  }
}

function popcountStars(stars: number): number {
  let count = 0;
  const normalized = normalizeStars(stars);
  if (hasStar(normalized, 1)) count++;
  if (hasStar(normalized, 2)) count++;
  if (hasStar(normalized, 4)) count++;
  return count;
}

function getCourseStarsSuffix(context: GameExampleContext, courseIndex: number): string {
  const count = popcountStars(getCourseStars(context, courseIndex));
  if (count === 3) {
    return '  ★★★';
  }
  if (count === 2) {
    return '  ★★';
  }
  if (count === 1) {
    return '  ★';
  }
  return '';
}

function loadCourseIndex(context: GameExampleContext): MiniGolfCourseEntry[] {
  const uri = resolveGameAssetUri(context, 'pkg:/asset-bundles/mini-golf/levels/index.json');
  const json = ReadAsciiFile(uri);
  if (!json || json.length === 0) {
    return [];
  }
  return JSON.parse(json) as MiniGolfCourseEntry[];
}

export function buildCourseItems(context: GameExampleContext): Array<{ id: string; text: string; disabled?: boolean }> {
  // The debug flag only opens the chooser; real progression keeps persisting
  // underneath so switching it off restores the earned unlock state.
  const unlocked = DEBUG_UNLOCK_ALL_LEVELS ? Number.MAX_SAFE_INTEGER : getUnlockedCourseCount(context);
  return loadCourseIndex(context).map((course, index) => ({
    id: String(index),
    text: course.name + getCourseStarsSuffix(context, index) + (index < unlocked ? '' : '  (locked)'),
    disabled: index >= unlocked,
  }));
}

/** Boot: title menu (course chooser) -> play scene; Play toggles the pause overlay. */
export class MiniGolfHs2dGame extends Hs2dGame {
  constructor(context: GameExampleContext) {
    super();
    this.replaceScene(new MiniGolfTitleScene(context));
  }
}

/**
 * Launch menu doubling as the course chooser: one item per generated course
 * (names come from levels/index.json, emitted by the level generator).
 * Course locking comes later.
 */
export class MiniGolfTitleScene extends Hs2dMenuScene {
  private readonly backdrop: GameTitleBackdrop;

  constructor(private readonly context: GameExampleContext, private readonly pageIndex = 0) {
    const page = buildPagedMenu([
      ...buildCourseItems(context),
      { id: 'pair', text: 'Pair Controllers' },
      { id: 'players', text: 'Choose Players' },
      { id: 'settings', text: 'Settings' },
      { id: 'quit', text: 'Quit' },
    ], pageIndex);
    super({
      // RGBA sky blue (0xff6fc4ef was ARGB — rendered as the pink screen)
      clearColor: 0x6fc4efff,
      menu: {
        x: Math.floor((context.screenWidth || 1280) / 2) - 150,
        // Lower than the classic layout: the drifting logo owns the top third.
        y: Math.floor((context.screenHeight || 720) * 0.38),
        itemWidth: 300,
        items: page.items,
        footer: page.footerPrefix + 'Up/Down to choose, OK to play — finish courses to unlock more',
        spacing: 14,
      },
    });
    this.backdrop = new GameTitleBackdrop({ context, artId: 'mini-golf', title: 'Mini Golf' });
  }

  override update(deltaMs: number, inputs: GameInput[]): void {
    this.backdrop.update(deltaMs);
    super.update(deltaMs, inputs);
  }

  override render(screen: GameScreen): void {
    this.backdrop.draw(screen);
    this.menu.draw(screen);
  }

  protected override onMenuSelect(id: string): void {
    if (id === PAGED_MENU_PREVIOUS_ID || id === PAGED_MENU_NEXT_ID) {
      const direction = id === PAGED_MENU_NEXT_ID ? 1 : -1;
      this.game?.replaceScene(new MiniGolfTitleScene(this.context, this.pageIndex + direction));
      return;
    }
    if (id === 'pair') {
      if (this.context.controlManager) this.game?.pushScene( new Hs2dControlPairingScene({ controlManager: this.context.controlManager }));
      return;
    }
    if (id === 'players') {
      if (this.context.controlManager) this.game?.pushScene( new Hs2dControlPlayerPickerScene({ controlManager: this.context.controlManager }));
      return;
    }
    if (id === 'settings') {
      this.context.navigateToSettings();
      return;
    }
    if (id === 'quit') {
      if (this.context.navigateToExit) this.context.navigateToExit();
      else this.context.navigateToMenu();
      return;
    }
    // hs:disable-next-line HS-1105
    const courseIndex = parseInt(id, 10);
    if (isNaN(courseIndex)) {
      return;
    }
    this.game?.replaceScene(new MiniGolfPlayScene(this.context, courseIndex));
  }

  protected override handleInput(input: GameInput): boolean {
    if (input.isButton('back')) {
      if (this.context.navigateToExit) this.context.navigateToExit();
      else this.context.navigateToMenu();
      return true;
    }
    return false;
  }
}

/** Hosts the existing controller as a scene; Play opens the pause overlay. */
export class MiniGolfPlayScene extends Hs2dScene {
  private readonly controller: MiniGolfGameController;

  constructor(private readonly context: GameExampleContext, private readonly courseIndex: number) {
    super();
    this.controller = new MiniGolfGameController(context, courseIndex);
    this.controller.onCourseCompleted = (completedIndex, starsEarned) => {
      unlockNextCourse(this.context, completedIndex);
      saveCourseStars(this.context, completedIndex, starsEarned);
    };
  }

  override update(deltaMs: number, inputs: GameInput[]): void {
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (input.isButton('play') && !input.release) {
        this.pushPauseScene();
        return;
      }
    }
    this.controller.update(deltaMs, inputs);
  }

  override render(screen: GameScreen): void {
    this.controller.render(screen);
  }

  // Stepwise construction: the inline options-object-with-closures form blows
  // the BrightScript expression complexity limit (compile error &hae).
  private pushPauseScene(): void {
    const options: MiniGolfPauseSceneOptions = {
      screenWidth: this.context.screenWidth || 1280,
      screenHeight: this.context.screenHeight || 720,
    };
    options.onRestart = () => this.controller.restartCourse();
    options.onChooseCourse = () => this.chooseCourse();
    options.onQuit = () => this.context.navigateToMenu();
    this.game?.pushScene(new MiniGolfPauseScene(options));
  }

  private chooseCourse(): void {
    this.game?.replaceScene(new MiniGolfTitleScene(this.context));
  }
}

export interface MiniGolfPauseSceneOptions {
  screenWidth: number;
  screenHeight: number;
  onRestart?: () => void;
  onChooseCourse?: () => void;
  onQuit?: () => void;
}

const PANEL_WIDTH = 380;
const PANEL_HEIGHT = 330;

/** Pause overlay: the play scene freezes beneath (pauseBelow); Play/Back resume. */
export class MiniGolfPauseScene extends Hs2dOverlayScene {
  private readonly menu: Hs2dSceneMenu;

  constructor(private readonly options: MiniGolfPauseSceneOptions) {
    super({ pauseBelow: true });
    const panelX = Math.floor((options.screenWidth - PANEL_WIDTH) / 2);
    const panelY = Math.floor((options.screenHeight - PANEL_HEIGHT) / 2);
    this.menu = new Hs2dSceneMenu({
      x: panelX + 50,
      y: panelY + 24,
      title: 'Paused',
      items: [
        { id: 'continue', text: 'Continue' },
        { id: 'restart', text: 'Restart Course' },
        { id: 'choose', text: 'Choose Course' },
        { id: 'quit', text: 'Quit' },
      ],
      panel: { x: panelX, y: panelY, width: PANEL_WIDTH, height: PANEL_HEIGHT, color: 0x14532daa },
      onSelect: id => this.activate(id),
    });
  }

  override update(_deltaMs: number, inputs: GameInput[]): void {
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (input.release && !input.axis) continue;
      if (input.isButton('play') || input.isButton('back')) {
        this.game?.popScene();
        return;
      }
      if (this.menu.handleInput(input)) {
        return;
      }
    }
  }

  override render(screen: GameScreen): void {
    this.menu.draw(screen);
  }

  private activate(id: string): void {
    if (id === 'continue') {
      this.game?.popScene();
    } else if (id === 'restart') {
      this.game?.popScene();
      if (this.options.onRestart) this.options.onRestart();
    } else if (id === 'choose') {
      this.game?.popScene();
      if (this.options.onChooseCourse) this.options.onChooseCourse();
    } else if (id === 'quit') {
      if (this.options.onQuit) this.options.onQuit();
    }
  }
}
