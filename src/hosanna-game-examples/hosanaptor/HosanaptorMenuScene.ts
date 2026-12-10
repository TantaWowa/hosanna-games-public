/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import type { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import { GameBitmapCache } from '@hs-src/hosanna-game/assets/GameBitmapCache';
import { Hs2dAssetGate, Hs2dScene, Hs2dWorld } from '@hs-src/hosanna-game/hosanna2d';
import { Hs2dHud } from '@hs-src/hosanna-game/hosanna2d/game';
import { HOSANAPTOR_ASSETS } from './game/HosanaptorAssets';
import {
  getHosanaptorBundleStatus,
  resolveHosanaptorAssetUri,
  type HosanaptorGameContext,
} from './HosanaptorGameContext';
import {
  HOSANAPTOR_BOSS_LEVELS,
  HOSANAPTOR_FINAL_LEVEL,
  HOSANAPTOR_SHOP_ITEMS,
  type HosanaptorBossLevel,
  type HosanaptorMenuOption,
  type HosanaptorMenuSnapshot,
} from './game/HosanaptorGame';
import { HosanaptorLevelScene, type HosanaptorLevelStart } from './HosanaptorLevelScene';
import { createHosanaptorSession, type HosanaptorSession } from './HosanaptorSession';
import {
  createHosanaptorBodyFont,
  createHosanaptorHeadingFont,
  createHosanaptorTitleFont,
  ensureHosanaptorFonts,
} from './HosanaptorFonts';
import { HosanaptorLoadingIndicator } from './HosanaptorLoadingIndicator';

// Palette (RGBA hex, native on both platforms) — matches the reference original.
const PANEL_DARK = 0x0b1220e6;
const ROW_HIGHLIGHT = 0x1d335cff;
const CYAN = 0x67e8f9ff;
const GOLD = 0xfbbf24ff;
const WHITE = 0xf8fafcff;
const MUTED = 0x7b8794ff;
const SUBTLE = 0xb9d7ffff;
const BG_CLEAR = 0x05070fff;

// Konami opener (matches the original): up,down,up,down,left,right,left,right then
// OK (Options/* is not reliably surfaced by every remote adapter, so OK closes the
// sequence here as it did in the reference controller's OK variant).
const DEV_SEQUENCE: string[] = ['up', 'down', 'up', 'down', 'left', 'right', 'left', 'right', 'ok'];
const DEV_LEVEL_DURATION_OPTIONS = [0, 2, 3, 5];
const DEV_ROW_H = 46;

// Menu backdrop = the level-1 space art (fills the screen; the title + panel render on
// top). The nebula overlays were dropped — they drew as a corner blob.

/**
 * Title scene: the game boots here. Renders the SIM's menu model (snapshot.menu —
 * main + settings pages, difficulty + audio rows with live values, descriptions) as
 * chrome, exactly like the reference drawMenu, and routes remote input to the sim's menu
 * API (moveMenuCursor / confirmMenuSelection / backMenuPage) plus the audio toggles
 * (audio is platform-owned, so the scene owns it). The Konami sequence opens the
 * SECRET DEV LOADOUT screen (drawDev parity): editable upgrade tiers + PLAY LEVEL /
 * PLAY BOSS / LEVEL TIME / CLOSE rows with a live raptor-loadout preview, wired to the
 * sim dev API; confirming PLAY LEVEL/BOSS swaps to the level scene with a dev start.
 *
 * This is CHROME, not gameplay: there is no world here, so text goes through the
 * Hs2dHud's screen.DrawText fallback and panels through screen.DrawRect (the same
 * immediate-mode chrome path Hs2dSceneMenu and the reference menus use). The entity
 * draw budget (level scene) is unaffected.
 */
export class HosanaptorMenuScene extends Hs2dScene {
  private readonly sim: HosanaptorSession['sim'];
  private readonly audio: HosanaptorSession['audio'];
  private readonly hud = new Hs2dHud();
  private titleFont = createHosanaptorTitleFont(48);
  private headingFont = createHosanaptorHeadingFont(26);
  private bodyFont = createHosanaptorBodyFont(22);
  private smallFont = createHosanaptorBodyFont(18);
  private fontsRefreshed = false;
  private readonly screenWidth: number;
  private readonly screenHeight: number;

  // Dev (secret) screen state — owned here; mirrors the reference controller fields.
  private devVisible = false;
  private devSelection = 0;
  private devLevel = 1;
  private devBossIndex = 0;
  private devDurationIndex = 0;
  private readonly devTiers: Record<string, number> = {};
  private devSeqProgress = 0;

  // Parallax space backdrop (a tiny worldless-scene Hs2dWorld: sky + 2 nebula layers),
  // built lazily once the bundle reports 'ready' and rendered behind the menu chrome.
  // Idiomatic path: the SkyLayer/parallax layers own the bitmap blits internally — the
  // menu source itself never issues an immediate-mode object blit, so the entity/chrome
  // draw contract is unaffected.
  private bitmapCache = new GameBitmapCache();
  private backdropGate?: Hs2dAssetGate;
  private backdropWorld?: Hs2dWorld;
  private backdropFailed = false;
  // Set the moment a run launches (replaceScene disposes THIS scene mid-update). The
  // rest of the frame must bail out: the trailing sim.tick below would otherwise re-tick
  // the SHARED sim with menu idle input + menu dimensions, stomping the fresh run state
  // the new level scene just built (bug: broken input / weird state on restart).
  private launchedRun = false;
  private backdropStatusText = 'Loading Hosanaptor assets...';
  private menuMusicStarted = false;
  private readonly loadingIndicator = new HosanaptorLoadingIndicator();
  private startupLogCount = 0;
  // Dev-preview ship art: a small gate over the 8 player-loadout variants, built lazily
  // once the bundle is 'ready' (same timing rule as the backdrop). The dev RAPTOR PREVIEW
  // draws the real ship bitmap (resolved from the edited dev tiers) via DrawScaledObject;
  // the cyan silhouette is only the fallback while the gate is still loading.
  private shipGate?: Hs2dAssetGate;
  private shipGateFailed = false;

  constructor(private readonly context: HosanaptorGameContext, private readonly session: HosanaptorSession = createHosanaptorSession(context)) {
    super();
    this.screenWidth = context.screenWidth || 1280;
    this.screenHeight = context.screenHeight || 720;
    this.sim = this.session.sim;
    this.audio = this.session.audio;
    // The sim boots in its 'menu' state; tick once so snapshot.menu is populated.
    this.sim.tick(0, this.idleInput(), this.screenWidth, this.screenHeight);
    this.startMenuMusicWhenReady();
    console.info('[hosanaptor menu] constructed screen=' + String(this.screenWidth) + 'x' + String(this.screenHeight) + ' bundle=' + this.getBundleState());
    for (let i = 0; i < HOSANAPTOR_SHOP_ITEMS.length; i++) {
      this.devTiers[HOSANAPTOR_SHOP_ITEMS[i].id] = 0;
    }
  }

  private idleInput() {
    return { left: false, right: false, up: false, down: false, fire: false };
  }

  // Bundle download state for the menu backdrop (mirrors the level scene's gate timing
  // — asset URIs only resolve to a device-loadable cachefs path once 'ready').
  private getBundleState(): string {
    return getHosanaptorBundleStatus(this.context);
  }

  private resolveAsset(uri: string): string {
    return resolveHosanaptorAssetUri(this.context, uri);
  }

  private refreshFontsWhenReady(): void {
    if (this.fontsRefreshed || !ensureHosanaptorFonts(this.context)) {
      return;
    }
    this.titleFont = createHosanaptorTitleFont(48);
    this.headingFont = createHosanaptorHeadingFont(26);
    this.bodyFont = createHosanaptorBodyFont(22);
    this.smallFont = createHosanaptorBodyFont(18);
    this.fontsRefreshed = true;
  }

  // Build the backdrop world once the bundle is ready. Cheap: one sky blit + two
  // drifting nebula parallax layers (same primitives the level scene uses).
  private ensureBackdrop(): Hs2dWorld | undefined {
    if (this.backdropWorld) return this.backdropWorld;
    if (this.backdropFailed) return undefined;
    if (this.getBundleState() !== 'ready') {
      this.backdropStatusText = 'Loading Hosanaptor assets...';
      return undefined;
    }
    if (!this.backdropGate) {
      const gate = new Hs2dAssetGate({ bitmapCache: this.bitmapCache });
      // Only the level-1 space art is needed — it fills the screen. (The nebula overlays
      // were dropped: they drew the raw 640x720 art as a corner blob.)
      const resolvedBackground = this.resolveAsset(HOSANAPTOR_ASSETS.backgrounds[0]);
      console.info('[hosanaptor menu] backdrop gate background=' + resolvedBackground);
      gate.add('background', resolvedBackground);
      this.backdropGate = gate;
    }
    if (!this.backdropGate.poll()) {
      this.backdropStatusText = this.backdropGate.getStatusText();
      if (this.startupLogCount < 8) {
        console.warn('[hosanaptor menu] backdrop gate waiting ' + this.backdropStatusText);
        this.startupLogCount++;
      }
      return undefined;
    }
    const background = this.backdropGate.getBitmap('background');
    if (!background) {
      this.backdropFailed = true;
      this.backdropStatusText = 'Hosanaptor background unavailable';
      console.warn('[hosanaptor menu] backdrop gate ready without bitmap');
      return undefined;
    }
    console.info('[hosanaptor menu] creating backdrop world');
    const world = Hs2dWorld.create({
      viewportWidth: this.screenWidth,
      viewportHeight: this.screenHeight,
      worldWidth: this.screenWidth,
      worldHeight: this.screenHeight,
      x: 0,
      y: 0,
      scale: 1,
      clearColor: BG_CLEAR,
    });
    // The level-1 space art (addSky) already fills the screen with a full cosmic backdrop.
    // The previous two nebula parallax layers drew the raw 640x720 nebula art 1:1, so it
    // showed as a "weird nebula" blob in the top-left CORNER over the sky (reported on the
    // menu/start). Dropped — the sky backdrop alone reads correctly full-screen.
    world.addSky({ source: background, clearColor: BG_CLEAR });
    this.backdropWorld = world;
    console.info('[hosanaptor menu] backdrop world ready');
    return world;
  }

  // Lazily build the player-ship gate once the bundle reports 'ready' (URIs only resolve
  // to a device-loadable cachefs path then, mirroring the backdrop/level-scene gate
  // timing). Returns the ready gate or undefined while loading/failed.
  private ensureShipGate(): Hs2dAssetGate | undefined {
    if (this.shipGateFailed) return undefined;
    if (this.getBundleState() !== 'ready') return undefined;
    if (!this.shipGate) {
      const gate = new Hs2dAssetGate({ bitmapCache: this.bitmapCache });
      gate.add('player', this.resolveAsset(HOSANAPTOR_ASSETS.player));
      gate.add('player-turrets', this.resolveAsset(HOSANAPTOR_ASSETS.playerTurrets));
      gate.add('player-shield', this.resolveAsset(HOSANAPTOR_ASSETS.playerShield));
      gate.add('player-shield-turrets', this.resolveAsset(HOSANAPTOR_ASSETS.playerShieldTurrets));
      gate.add('player-heavy-armor', this.resolveAsset(HOSANAPTOR_ASSETS.playerHeavyArmor));
      gate.add('player-engine-upgrade', this.resolveAsset(HOSANAPTOR_ASSETS.playerEngineUpgrade));
      gate.add('player-laser-array', this.resolveAsset(HOSANAPTOR_ASSETS.playerLaserArray));
      gate.add('player-full-upgrade', this.resolveAsset(HOSANAPTOR_ASSETS.playerFullUpgrade));
      this.shipGate = gate;
    }
    if (!this.shipGate.poll()) return undefined;
    return this.shipGate;
  }

  // The gate KEY for the ship variant matching the current dev-edited tiers. Mirrors the
  // reference getPlayerUri priority so the preview shows the same hull the run would fly.
  private shipKeyForDevTiers(): string {
    const t = this.devTiers;
    const weapon = t['weapon'] ?? 0;
    const rocketPods = t['rocketPods'] ?? 0;
    const laser = t['laser'] ?? 0;
    const shield = t['shield'] ?? 0;
    const hull = t['hull'] ?? 0;
    const engine = t['engine'] ?? 0;
    const hasWeapon = weapon > 0 || rocketPods > 0 || laser > 0;
    const hasDefensive = shield > 0 || hull >= 2;
    const hasPower = engine > 0;
    if (hasDefensive && hasWeapon && hasPower) return 'player-full-upgrade';
    if (shield > 0 && hasWeapon) return 'player-shield-turrets';
    if (shield > 0) return 'player-shield';
    if (laser > 0) return 'player-laser-array';
    if (weapon > 0) return 'player-turrets';
    if (hull >= 2) return 'player-heavy-armor';
    if (engine > 0) return 'player-engine-upgrade';
    return 'player';
  }

  override update(deltaMs: number, inputs: GameInput[]): void {
    this.refreshFontsWhenReady();
    this.startMenuMusicWhenReady();
    this.loadingIndicator.update(deltaMs);
    const backdrop = this.ensureBackdrop();
    // Drift the menu nebulae so the backdrop is alive behind the panel.
    if (backdrop) {
      backdrop.advanceParallaxDrift(deltaMs);
    }
    if (!backdrop) {
      for (let i = 0; i < inputs.length; i++) {
        const input = inputs[i];
        if (!input.release && input.isButton('back')) {
          this.context.navigateToMenu();
          break;
        }
      }
      this.audio.update(deltaMs);
      return;
    }
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (input.release) continue;
      if (this.devVisible) {
        this.handleDevInput(input);
        if (this.launchedRun) return;
        continue;
      }
      // Advance the Konami tracker first; if THIS input completed the sequence and
      // opened the dev screen, consume it so the same OK doesn't also confirm a menu
      // row (otherwise the final OK starts Play before the dev screen shows).
      if (this.trackDevSequence(input)) {
        continue;
      }
      this.handleMenuInput(input);
      if (this.launchedRun) return;
    }
    // Keep snapshot.menu fresh (cursor moves mutate sim menu state).
    this.sim.tick(0, this.idleInput(), this.screenWidth, this.screenHeight);
    this.audio.update(deltaMs);
    this.session.persist();
  }

  private startMenuMusicWhenReady(): void {
    if (this.menuMusicStarted) {
      return;
    }
    if (!this.session.ensureAudioResources(this.context)) {
      return;
    }
    this.audio.playMusic('menu');
    this.menuMusicStarted = true;
  }

  override render(screen: GameScreen): void {
    this.refreshFontsWhenReady();
    // Parallax space backdrop behind the chrome (reference parity). The world's sky covers
    // the full screen, so the Clear is only the fallback before the backdrop is ready.
    const backdrop = this.ensureBackdrop();
    if (backdrop) {
      backdrop.render(screen);
    } else {
      screen.Clear(BG_CLEAR);
      this.renderLoading(screen);
      return;
    }
    if (this.devVisible) {
      this.renderDev(screen);
      return;
    }
    const menu = this.sim.getSnapshot().menu;
    if (menu) {
      this.renderMenu(screen, menu);
    }
  }

  private renderLoading(screen: GameScreen): void {
    this.loadingIndicator.draw(
      screen,
      this.hud,
      'HOSANAPTOR',
      this.backdropStatusText,
      this.screenWidth,
      this.screenHeight,
      this.headingFont,
      this.bodyFont
    );
  }

  // ---- main / settings menu (snapshot-driven) ----

  private handleMenuInput(input: GameInput): void {
    if (input.isButton('back')) {
      if (!this.sim.backMenuPage()) {
        this.context.navigateToMenu();
      }
      this.audio.playSfx('menuBack');
      return;
    }
    if (input.isButton('up')) {
      this.sim.moveMenuCursor(-1);
      this.audio.playSfx('menuMove');
      return;
    }
    if (input.isButton('down')) {
      this.sim.moveMenuCursor(1);
      this.audio.playSfx('menuMove');
      return;
    }
    if (input.isButton('left')) {
      this.adjustMenuValue(-1);
      return;
    }
    if (input.isButton('right')) {
      this.adjustMenuValue(1);
      return;
    }
    if (input.isButton('ok')) {
      this.confirmMenu();
    }
  }

  private currentOption(): HosanaptorMenuOption | undefined {
    const menu = this.sim.getSnapshot().menu;
    if (!menu) return undefined;
    return menu.options[menu.selection];
  }

  // Audio rows are tuned with Left/Right (volume) here, matching the original.
  private adjustMenuValue(delta: number): void {
    const option = this.currentOption();
    if (!option) return;
    if (option.action === 'adjustSfxVolume') {
      this.audio.setSfxVolume(this.audio.getSfxVolume() + delta * 0.1);
      this.session.markAudioSettingsDirty();
      this.audio.playSfx('menuMove');
    } else if (option.action === 'adjustMusicVolume') {
      this.audio.setMusicVolume(this.audio.getMusicVolume() + delta * 0.1);
      this.session.markAudioSettingsDirty();
      this.audio.playSfx('menuMove');
    }
  }

  private confirmMenu(): void {
    const option = this.currentOption();
    if (!option || !option.enabled) return;
    // Audio toggles are platform-owned: flip them here, then let the sim record the
    // (no-op) confirm so its menu stays consistent.
    if (option.action === 'toggleSfx') {
      this.audio.toggleSfxMuted();
      this.session.markAudioSettingsDirty();
      this.audio.playSfx('menuConfirm');
      this.sim.confirmMenuSelection();
      this.session.persist();
      return;
    }
    if (option.action === 'toggleMusic') {
      this.audio.toggleMusicMuted();
      this.session.markAudioSettingsDirty();
      this.audio.playSfx('menuConfirm');
      this.sim.confirmMenuSelection();
      this.session.persist();
      return;
    }
    if (option.action === 'adjustSfxVolume' || option.action === 'adjustMusicVolume') {
      this.adjustMenuValue(1);
      return;
    }
    const startsRun = option.action === 'playFresh' || option.action === 'loadGame';
    const mode: HosanaptorLevelStart['mode'] = option.action === 'loadGame' ? 'resume' : 'fresh';
    this.audio.playSfx('menuConfirm');
    this.sim.confirmMenuSelection();
    this.session.persist();
    if (startsRun) {
      this.launchedRun = true;
      this.game?.replaceScene(new HosanaptorLevelScene(this.context, this.session, { mode }));
    }
  }

  private renderMenu(screen: GameScreen, menu: HosanaptorMenuSnapshot): void {
    const isSettings = menu.page === 'settings';
    const panelW = isSettings ? Math.min(1040, this.screenWidth - 80) : 700;
    const rowStep = 74;
    const rowHeight = 62;
    const titleH = 56;
    const headerH = 36 + titleH + 10 + 26 + 26;
    const footerH = 30 + 24 + 24;
    const panelH = headerH + menu.options.length * rowStep + footerH;
    const x = Math.floor(this.screenWidth / 2 - panelW / 2);
    const y = Math.floor(this.screenHeight / 2 - panelH / 2);
    screen.DrawRect(x, y, panelW, panelH, PANEL_DARK);
    this.hud.drawTextCentered(screen, 'HOSANAPTOR', x + panelW / 2, y + 36, CYAN, this.titleFont);
    const title = isSettings ? 'SETTINGS' : 'MAIN MENU';
    this.hud.drawTextCentered(screen, title, x + panelW / 2, y + 36 + titleH + 10, GOLD, this.bodyFont);

    for (let i = 0; i < menu.options.length; i++) {
      const option = menu.options[i];
      const rowTop = y + headerH + i * rowStep;
      if (i === menu.selection) {
        screen.DrawRect(x + 32, rowTop, panelW - 64, rowHeight, ROW_HIGHLIGHT);
      }
      const label = this.menuOptionLabel(option);
      const labelColor = !option.enabled ? MUTED : i === menu.selection ? GOLD : WHITE;
      const descColor = option.enabled ? SUBTLE : MUTED;
      this.hud.drawText(screen, label, x + 56, rowTop + 12, labelColor, this.bodyFont);
      this.hud.drawText(screen, this.menuOptionDescription(option), isSettings ? x + 440 : x + 360, rowTop + 18, descColor, this.smallFont);
    }
    const footer = isSettings
      ? 'Arrows select. OK changes. Back returns.'
      : 'Arrows select. OK opens/starts.';
    this.hud.drawText(screen, footer, x + 42, y + panelH - 36, SUBTLE, this.smallFont);
  }

  private menuOptionLabel(option: HosanaptorMenuOption): string {
    if (option.action === 'toggleSfx') {
      return 'Sound FX: ' + (this.audio.isSfxMuted() ? 'Off' : 'On');
    }
    if (option.action === 'toggleMusic') {
      return 'Music: ' + (this.audio.isMusicMuted() ? 'Off' : 'On');
    }
    if (option.action === 'adjustSfxVolume') {
      return 'FX Volume: ' + this.volumePercent(this.audio.getSfxVolume());
    }
    if (option.action === 'adjustMusicVolume') {
      return 'Music Volume: ' + this.volumePercent(this.audio.getMusicVolume());
    }
    return option.label;
  }

  private menuOptionDescription(option: HosanaptorMenuOption): string {
    if (option.action === 'toggleSfx') {
      return 'Toggle weapons, hits and pickups';
    }
    if (option.action === 'adjustSfxVolume') {
      return 'Left/Right adjust FX volume';
    }
    if (option.action === 'toggleMusic') {
      return 'Toggle background music';
    }
    if (option.action === 'adjustMusicVolume') {
      return 'Left/Right adjust music volume';
    }
    return option.description;
  }

  private volumePercent(value: number): string {
    return Math.round(value * 100) + '%';
  }

  // ---- secret DEV LOADOUT screen (drawDev parity) ----

  // Returns true if this input completed the sequence and opened the dev screen (so
  // the caller consumes it). Returning false lets the input flow to normal menu nav.
  private trackDevSequence(input: GameInput): boolean {
    const button = this.devButtonName(input);
    if (button === undefined) return false;
    if (button === DEV_SEQUENCE[this.devSeqProgress]) {
      this.devSeqProgress++;
      if (this.devSeqProgress >= DEV_SEQUENCE.length) {
        this.devSeqProgress = 0;
        this.openDev();
        return true;
      }
      return false;
    }
    this.devSeqProgress = button === DEV_SEQUENCE[0] ? 1 : 0;
    return false;
  }

  private devButtonName(input: GameInput): string | undefined {
    if (input.isButton('up')) return 'up';
    if (input.isButton('down')) return 'down';
    if (input.isButton('left')) return 'left';
    if (input.isButton('right')) return 'right';
    if (input.isButton('ok')) return 'ok';
    return undefined;
  }

  private openDev(): void {
    this.devVisible = true;
    this.devSelection = 0;
    this.audio.playSfx('menuConfirm');
  }

  private closeDev(): void {
    this.devVisible = false;
    this.audio.playSfx('menuBack');
  }

  private devRowCount(): number {
    return HOSANAPTOR_SHOP_ITEMS.length + 5;
  }

  private devLevelRow(): number {
    return HOSANAPTOR_SHOP_ITEMS.length;
  }

  private devBossRow(): number {
    return HOSANAPTOR_SHOP_ITEMS.length + 1;
  }

  private devDurationRow(): number {
    return HOSANAPTOR_SHOP_ITEMS.length + 3;
  }

  private devMeteorRow(): number {
    return HOSANAPTOR_SHOP_ITEMS.length + 2;
  }

  private handleDevInput(input: GameInput): void {
    if (input.isButton('back') || input.isButton('play') || input.isButton('options')) {
      this.closeDev();
      return;
    }
    if (input.isButton('up')) {
      this.devSelection = (this.devSelection - 1 + this.devRowCount()) % this.devRowCount();
      this.audio.playSfx('menuMove');
      return;
    }
    if (input.isButton('down')) {
      this.devSelection = (this.devSelection + 1) % this.devRowCount();
      this.audio.playSfx('menuMove');
      return;
    }
    if (input.isButton('left')) {
      this.adjustDev(-1);
      return;
    }
    if (input.isButton('right')) {
      this.adjustDev(1);
      return;
    }
    if (input.isButton('ok')) {
      this.confirmDev();
    }
  }

  private adjustDev(delta: number): void {
    if (this.devSelection < HOSANAPTOR_SHOP_ITEMS.length) {
      const item = HOSANAPTOR_SHOP_ITEMS[this.devSelection];
      const nextTier = Math.max(0, Math.min(item.maxTier, (this.devTiers[item.id] ?? 0) + delta));
      this.devTiers[item.id] = nextTier;
      this.audio.playSfx('shopBuy');
      return;
    }
    if (this.devSelection === this.devLevelRow()) {
      this.devLevel = ((this.devLevel - 1 + delta + HOSANAPTOR_FINAL_LEVEL) % HOSANAPTOR_FINAL_LEVEL) + 1;
      this.audio.playSfx('menuMove');
      return;
    }
    if (this.devSelection === this.devBossRow()) {
      this.devBossIndex = (this.devBossIndex + delta + HOSANAPTOR_BOSS_LEVELS.length) % HOSANAPTOR_BOSS_LEVELS.length;
      this.audio.playSfx('menuMove');
      return;
    }
    if (this.devSelection === this.devDurationRow()) {
      this.devDurationIndex = (this.devDurationIndex + delta + DEV_LEVEL_DURATION_OPTIONS.length) % DEV_LEVEL_DURATION_OPTIONS.length;
      this.audio.playSfx('menuMove');
    }
  }

  private confirmDev(): void {
    if (this.devSelection < HOSANAPTOR_SHOP_ITEMS.length) {
      const item = HOSANAPTOR_SHOP_ITEMS[this.devSelection];
      const current = this.devTiers[item.id] ?? 0;
      this.devTiers[item.id] = current >= item.maxTier ? 0 : current + 1;
      this.audio.playSfx('shopBuy');
      return;
    }
    if (this.devSelection === this.devLevelRow()) {
      this.launchDev(false);
      return;
    }
    if (this.devSelection === this.devBossRow()) {
      this.launchDev(true);
      return;
    }
    if (this.devSelection === this.devMeteorRow()) {
      this.launchDevMeteor();
      return;
    }
    if (this.devSelection === this.devDurationRow()) {
      this.devDurationIndex = (this.devDurationIndex + 1) % DEV_LEVEL_DURATION_OPTIONS.length;
      this.audio.playSfx('menuMove');
      return;
    }
    this.closeDev();
  }

  private launchDev(boss: boolean): void {
    this.audio.playSfx('menuConfirm');
    const tiers: Record<string, number> = {};
    for (let i = 0; i < HOSANAPTOR_SHOP_ITEMS.length; i++) {
      const id = HOSANAPTOR_SHOP_ITEMS[i].id;
      tiers[id] = this.devTiers[id] ?? 0;
    }
    const bossLevel = HOSANAPTOR_BOSS_LEVELS[this.devBossIndex] ?? HOSANAPTOR_BOSS_LEVELS[0];
    const start: HosanaptorLevelStart = {
      mode: 'dev',
      devLevel: this.devLevel,
      devBoss: boss,
      devBossLevel: bossLevel as HosanaptorBossLevel,
      devDurationMinutes: DEV_LEVEL_DURATION_OPTIONS[this.devDurationIndex] ?? 0,
      devTiers: tiers,
    };
    this.session.persist();
    this.launchedRun = true;
    this.game?.replaceScene(new HosanaptorLevelScene(this.context, this.session, start));
  }

  private launchDevMeteor(): void {
    this.audio.playSfx('menuConfirm');
    const tiers: Record<string, number> = {};
    for (let i = 0; i < HOSANAPTOR_SHOP_ITEMS.length; i++) {
      const id = HOSANAPTOR_SHOP_ITEMS[i].id;
      tiers[id] = this.devTiers[id] ?? 0;
    }
    const start: HosanaptorLevelStart = {
      mode: 'dev',
      devLevel: 2,
      devMeteor: true,
      devDurationMinutes: DEV_LEVEL_DURATION_OPTIONS[this.devDurationIndex] ?? 0,
      devTiers: tiers,
    };
    this.session.persist();
    this.launchedRun = true;
    this.game?.replaceScene(new HosanaptorLevelScene(this.context, this.session, start));
  }

  private devRowLabel(index: number): string {
    if (index < HOSANAPTOR_SHOP_ITEMS.length) return HOSANAPTOR_SHOP_ITEMS[index].label;
    if (index === this.devLevelRow()) return 'Play Level';
    if (index === this.devBossRow()) return 'Play Boss';
    if (index === this.devMeteorRow()) return 'Play Meteor';
    if (index === this.devDurationRow()) return 'Level Time';
    return 'Close Dev Screen';
  }

  private devRowValue(index: number): string {
    if (index < HOSANAPTOR_SHOP_ITEMS.length) {
      const item = HOSANAPTOR_SHOP_ITEMS[index];
      return 'T' + (this.devTiers[item.id] ?? 0) + '/' + item.maxTier;
    }
    if (index === this.devLevelRow()) return 'Level ' + this.devLevel;
    if (index === this.devBossRow()) {
      const lvl = HOSANAPTOR_BOSS_LEVELS[this.devBossIndex] ?? HOSANAPTOR_BOSS_LEVELS[0];
      return lvl === HOSANAPTOR_FINAL_LEVEL ? 'Level 10 Final' : 'Level ' + lvl;
    }
    if (index === this.devMeteorRow()) return 'Level 2';
    if (index === this.devDurationRow()) {
      const minutes = DEV_LEVEL_DURATION_OPTIONS[this.devDurationIndex] ?? 0;
      return minutes > 0 ? minutes + ' min' : 'Normal';
    }
    return '';
  }

  private renderDev(screen: GameScreen): void {
    const w = this.screenWidth;
    const h = this.screenHeight;
    const panelW = Math.min(1180, w - 48);
    const panelH = Math.min(820, h - 48);
    const panelX = Math.floor(w / 2 - panelW / 2);
    const panelY = Math.floor(h / 2 - panelH / 2);
    const rowsTop = panelY + 132;
    const rowCount = this.devRowCount();
    const rowsBottom = panelY + panelH - 84;
    const visibleRows = Math.max(1, Math.min(rowCount, Math.floor((rowsBottom - rowsTop) / DEV_ROW_H)));
    const firstRow = Math.max(0, Math.min(
      Math.max(0, rowCount - visibleRows),
      this.devSelection < visibleRows ? 0 : this.devSelection - visibleRows + 1
    ));
    const previewW = Math.max(320, Math.min(390, Math.floor(panelW * 0.34)));
    const listW = panelW - previewW - 72;

    screen.DrawRect(panelX, panelY, panelW, panelH, PANEL_DARK);
    this.hud.drawText(screen, 'DEV LOADOUT', panelX + 48, panelY + 44, CYAN, this.titleFont);
    this.hud.drawText(screen, 'SECRET DEV SCREEN - CHANGES APPLY ON LAUNCH', panelX + 48, panelY + 100, GOLD, this.smallFont);

    const highlightY = rowsTop + (this.devSelection - firstRow) * DEV_ROW_H - 5;
    screen.DrawRect(panelX + 48, highlightY, listW - 48, DEV_ROW_H - 6, ROW_HIGHLIGHT);
    for (let offset = 0; offset < visibleRows; offset++) {
      const i = firstRow + offset;
      const rowTop = rowsTop + offset * DEV_ROW_H;
      const color = i === this.devSelection ? GOLD : WHITE;
      this.hud.drawText(screen, this.devRowLabel(i).toUpperCase(), panelX + 72, rowTop + 8, color, this.bodyFont);
      this.hud.drawText(screen, this.devRowValue(i), panelX + listW - 178, rowTop + 8, color, this.bodyFont);
    }
    if (visibleRows < rowCount) {
      this.hud.drawText(screen, (firstRow + 1) + '-' + (firstRow + visibleRows) + '/' + rowCount, panelX + listW - 132, panelY + panelH - 76, SUBTLE, this.smallFont);
    }
    this.renderDevPreview(screen, panelX + listW + 28, panelY + 128, previewW, panelH - 212);
    this.hud.drawText(screen, 'Up/Down select  Left/Right adjust  OK confirm/launch  Back close', panelX + 48, panelY + panelH - 40, SUBTLE, this.smallFont);
  }

  // Raptor preview: title + the REAL player-ship sprite (resolved from the dev-edited
  // tiers, loaded through the ship gate) + the dev-edited stat lines. The engine-trail
  // bars sit under the ship for depth. While the gate is still loading (or if the bundle
  // never reaches 'ready'), falls back to the bright cyan silhouette so the panel never
  // shows an empty box.
  private renderDevPreview(screen: GameScreen, x: number, y: number, width: number, height: number): void {
    const title = this.devSelection < HOSANAPTOR_SHOP_ITEMS.length
      ? HOSANAPTOR_SHOP_ITEMS[this.devSelection].label.toUpperCase()
      : 'CURRENT RAPTOR';
    this.hud.drawText(screen, 'RAPTOR PREVIEW', x + 12, y + 16, SUBTLE, this.smallFont);
    this.hud.drawText(screen, title, x + 12, y + 48, GOLD, this.headingFont);
    const shipW = Math.min(180, Math.floor(width * 0.5));
    const shipH = Math.floor(shipW * 1.16);
    const shipX = x + Math.floor(width / 2 - shipW / 2);
    const shipY = y + 104;
    // Engine trail bars (opaque, bright — readable on the TV), under the ship body.
    screen.DrawRect(shipX + Math.floor(shipW * 0.34) - 6, shipY + shipH - 6, 12, 56, 0xff9f1cb3);
    screen.DrawRect(shipX + Math.floor(shipW * 0.64) - 6, shipY + shipH - 6, 12, 56, 0xff9f1cb3);
    if (!this.drawDevShip(screen, shipX, shipY, shipW, shipH)) {
      // Fallback silhouette until the ship bitmap is ready.
      screen.DrawRect(shipX, shipY, shipW, shipH, CYAN);
    }
    this.renderDevStatLines(screen, x + 8, shipY + shipH + 40);
  }

  // Draw the real player-ship bitmap scaled into the (shipX, shipY, shipW, shipH) box.
  // Returns false when the gate isn't ready yet so the caller can draw the fallback.
  private drawDevShip(screen: GameScreen, shipX: number, shipY: number, shipW: number, shipH: number): boolean {
    const gate = this.ensureShipGate();
    if (!gate) return false;
    const bitmap = gate.getBitmap(this.shipKeyForDevTiers());
    if (!bitmap) return false;
    // Native bitmaps expose GetWidth/GetHeight; guard the read (device natives can throw
    // when a member is probed) and fall back to a 1:1 DrawObject if dims are unavailable.
    let bw = 0;
    let bh = 0;
    try {
      bw = bitmap.GetWidth();
      bh = bitmap.GetHeight();
    } catch {
      bw = 0;
      bh = 0;
    }
    if (bw > 0 && bh > 0) {
      const scale = Math.min(shipW / bw, shipH / bh);
      const drawW = bw * scale;
      const drawH = bh * scale;
      const drawX = Math.floor(shipX + (shipW - drawW) / 2);
      const drawY = Math.floor(shipY + (shipH - drawH) / 2);
      if (scale === 1) {
        return screen.DrawObject(drawX, drawY, bitmap);
      }
      return screen.DrawScaledObject(drawX, drawY, scale, scale, bitmap);
    }
    return screen.DrawObject(shipX, shipY, bitmap);
  }

  private renderDevStatLines(screen: GameScreen, x: number, y: number): void {
    const t = this.devTiers;
    const lines = [
      'Weapon Array  T' + (t['weapon'] ?? 0),
      'Fire Rate     T' + (t['fireRate'] ?? 0),
      'Rocket Pods   T' + (t['rocketPods'] ?? 0),
      'Wingman       ' + ((t['wingman'] ?? 0) > 0 ? 'Ready' : 'None'),
      'Shield        T' + (t['shield'] ?? 0),
      'Hull          T' + (t['hull'] ?? 0),
      'Engine        T' + (t['engine'] ?? 0),
      'Laser         ' + ((t['laser'] ?? 0) > 0 ? 'Armed' : 'Off'),
    ];
    for (let i = 0; i < lines.length; i++) {
      this.hud.drawText(screen, lines[i], x + 18, y + i * 26, i === 0 ? GOLD : SUBTLE, this.smallFont);
    }
  }

  override dispose(): void {
    // Free the backdrop world + decoded background/nebula bitmaps (Roku texture pool)
    // when leaving the menu (to the level scene). The level scene rebuilds its own.
    if (this.backdropWorld) {
      this.backdropWorld.dispose();
      this.backdropWorld = undefined;
    }
    this.bitmapCache.dispose();
    this.backdropGate = undefined;
    this.shipGate = undefined;
  }
}
