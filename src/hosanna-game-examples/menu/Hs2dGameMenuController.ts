import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import { GameBitmapCache } from '@hs-src/hosanna-game/assets/GameBitmapCache';
import { Hs2dCachedTextRenderer } from '@hs-src/hosanna-game/core/Hs2dCachedTextRenderer';
import { createGameFont } from '@hs-src/hosanna-game/core/GameFont';
import type { GameBitmapSource } from '@hs-src/hosanna-game/core/types';
import type { GameController, GameScreen } from '@hs-src/hosanna-game/core/types';
import { Button, GameUiFocusManager, GameUiNode, GameUiStyleResolver, HGroup, Label, VGroup } from '@hs-src/hosanna-game/ui';
import { colorToRgba } from '@hs-src/hosanna-game/ui/color';
import { resolveGameAssetBundleUri } from '../assetBundles';
import type { GameExampleContext, GameExampleDefinition } from '../types';

const PAGE_SIZE = 6;
const LIST_X = 72;
const LIST_Y = 68;
const LIST_W = 536;
const LIST_SEPARATOR_Y = 160;
const PREVIEW_X = 660;
const PREVIEW_Y = 74;
const PREVIEW_W = 560;
const PREVIEW_H = 315;
const SHELL_X = 0;
const SHELL_Y = 0;

type MenuSurface = GameBitmapSource & {
  Clear(color?: number): void;
  DrawObject(x: number, y: number, source: unknown): boolean;
  DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: unknown): boolean;
  DrawRotatedObject(x: number, y: number, angle: number, source: unknown): boolean;
  DrawText(text: string, x: number, y: number, color: number, font: unknown): boolean;
  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean;
};

export class Hs2dGameMenuController implements GameController {
  private readonly styles = new GameUiStyleResolver(this.context.appConfig);
  private readonly focus = new GameUiFocusManager();
  private readonly bitmapCache = new GameBitmapCache();
  private readonly text = new Hs2dCachedTextRenderer();
  private readonly titleFont = createGameFont(36, true);
  private readonly bodyFont = createGameFont(20);
  private readonly smallFont = createGameFont(17);
  private root: VGroup;
  private pageIndex: number;
  private pageButtons: GameUiNode[] = [];
  private shellSurface?: MenuSurface;
  private pageSurface?: MenuSurface;
  // One reusable preview surface, redrawn on focus change. A per-game record
  // here retained ~3.7MB per game ever focused — surface OOM territory on Roku.
  private previewSurface?: MenuSurface;
  private previewSurfaceGameId?: string;

  constructor(
    private readonly definitions: GameExampleDefinition[],
    private readonly context: GameExampleContext,
    private readonly message = ''
  ) {
    this.pageIndex = Math.max(0, Math.min(this.totalPages - 1, this.context.menuPageIndex ?? 0));
    this.root = this.buildRoot();
    this.focus.setRoot(this.root);
  }

  update(_deltaMs: number, inputs: GameInput[]): void {
    for (const input of inputs) {
      if (!input.release && this.handlePageArrow(input)) {
        continue;
      }
      const focusedBefore = this.focus.getFocusedNode();
      const focusedBeforeId = focusedBefore && focusedBefore.id ? focusedBefore.id : '';
      const wasHandled = this.focus.handleInput(input);
      const focusedAfter = this.focus.getFocusedNode();
      const focusedAfterId = focusedAfter && focusedAfter.id ? focusedAfter.id : '';
      if (wasHandled && !input.release && input.isButton('ok')) {
        this.handleFocusedAction(focusedAfter);
      }
      if (!input.release && focusedAfterId !== focusedBeforeId && input.isDirectionalArrow()) {
        this.playFocusSound();
      }
    }
  }

  render(screen: GameScreen): void {
    if (!this.drawCachedMenu(screen)) {
      screen.Clear(colorToRgba('#07111f'));
      this.drawShell(screen);
      this.drawNode(screen, this.root, this.focus.getFocusedNode());
      this.drawPreview(screen, this.getPreviewDefinition());
    }
  }

  private buildRoot(): VGroup {
    const uiContext = { styles: this.styles };
    const totalPages = this.totalPages;
    const pageStart = this.pageIndex * PAGE_SIZE;
    const pageDefinitions = this.definitions.slice(pageStart, pageStart + PAGE_SIZE);
    const pageButtons = pageDefinitions.map((definition) => new Button({
      id: `game:${definition.id}`,
      text: definition.label,
      styleKey: 'game.menu.Button.default',
      width: 500,
      height: 50,
      fontSize: 22,
      paddingX: 18,
    }, uiContext));
    this.pageButtons = pageButtons;
    const root = new VGroup({
      x: LIST_X,
      y: LIST_Y,
      spacing: 10,
      children: [
        new Label({
          text: 'Hosanna Games',
          styleKey: 'game.ui.Label.title',
          width: LIST_W,
          height: 50,
          fontSize: 38,
        }, uiContext),
        new Label({
          text: this.message || 'Choose a game',
          styleKey: this.message ? 'game.ui.Label.warning' : 'game.ui.Label.body',
          width: LIST_W,
          height: 30,
          fontSize: 20,
        }, uiContext),
        ...pageButtons,
        new Button({
          id: 'settings',
          text: 'Settings',
          styleKey: 'game.menu.Button.default',
          width: 500,
          height: 50,
          fontSize: 22,
          paddingX: 18,
        }, uiContext),
        new HGroup({
          spacing: 12,
          children: [
            new Button({
              id: 'previous',
              text: 'Previous',
              styleKey: 'game.menu.Button.default',
              width: 154,
              height: 48,
              fontSize: 20,
              disabled: this.pageIndex === 0,
            }, uiContext),
            new Label({
              text: `Page ${this.pageIndex + 1} of ${totalPages}`,
              styleKey: 'game.ui.Label.body',
              width: 170,
              height: 48,
              fontSize: 19,
              horizontalAlignment: 'center',
            }, uiContext),
            new Button({
              id: 'next',
              text: 'Next',
              styleKey: 'game.menu.Button.default',
              width: 154,
              height: 48,
              fontSize: 20,
              disabled: this.pageIndex >= totalPages - 1,
            }, uiContext),
          ],
        }, uiContext),
      ],
    }, uiContext);
    root.measure();
    root.layout();
    return root;
  }

  private handleFocusedAction(focused?: GameUiNode): void {
    let focusedId = '';
    if (focused && focused.id) {
      focusedId = focused.id;
    }
    if (focusedId === 'previous') {
      this.goToPage(this.pageIndex - 1);
      return;
    }
    if (focusedId === 'next') {
      this.goToPage(this.pageIndex + 1);
      return;
    }
    if (focusedId === 'settings') {
      this.playClickSound();
      this.context.navigateToSettings();
      return;
    }
    if (focusedId.startsWith('game:')) {
      this.playClickSound();
      this.context.navigateToGame(focusedId.substring(5));
    }
  }

  private goToPage(pageIndex: number): void {
    const nextPageIndex = Math.max(0, Math.min(this.totalPages - 1, pageIndex));
    if (nextPageIndex === this.pageIndex) {
      return;
    }
    this.playClickSound();
    this.pageIndex = nextPageIndex;
    if (this.context.setMenuPageIndex) {
      this.context.setMenuPageIndex(this.pageIndex);
    }
    this.root = this.buildRoot();
    this.focus.setRoot(this.root);
    this.pageSurface = undefined;
  }

  private handlePageArrow(input: GameInput): boolean {
    const focused = this.focus.getFocusedNode();
    if (!focused || !this.pageButtons.includes(focused)) {
      return false;
    }
    if (input.isButton('left')) {
      if (this.pageIndex === 0) {
        return false;
      }
      this.goToPage(this.pageIndex - 1);
      return true;
    }
    if (input.isButton('right')) {
      if (this.pageIndex >= this.totalPages - 1) {
        return false;
      }
      this.goToPage(this.pageIndex + 1);
      return true;
    }
    return false;
  }

  private drawNode(screen: GameScreen, node: GameUiNode, focused?: GameUiNode): void {
    const children = node.getChildren();
    if (children.length > 0) {
      for (const child of children) {
        this.drawNode(screen, child, focused);
      }
      return;
    }
    const nodeId = node.id || '';
    const focusedId = focused && focused.id ? focused.id : '';
    node.draw(screen, nodeId.length > 0 && nodeId === focusedId);
  }

  private drawCachedMenu(screen: GameScreen): boolean {
    if (this.context.targetProfile === 'roku') {
      return false;
    }
    const shellSurface = this.getShellSurface();
    const pageSurface = this.getPageSurface();
    const previewSurface = this.getPreviewSurface(this.getPreviewDefinition());
    if (!shellSurface || !pageSurface || !previewSurface) {
      return false;
    }
    screen.DrawObject(SHELL_X, SHELL_Y, shellSurface);
    screen.DrawObject(SHELL_X, SHELL_Y, pageSurface);
    screen.DrawObject(SHELL_X, SHELL_Y, previewSurface);
    this.drawFocusedNode(screen);
    return true;
  }

  private getShellSurface(): MenuSurface | undefined {
    if (this.shellSurface) {
      return this.shellSurface;
    }
    const surface = this.createSurface(this.context.screenWidth, this.context.screenHeight, false);
    if (!surface) {
      return undefined;
    }
    surface.Clear(colorToRgba('#07111f'));
    this.drawShell(surface);
    this.shellSurface = surface;
    return surface;
  }

  private getPageSurface(): MenuSurface | undefined {
    if (this.pageSurface) {
      return this.pageSurface;
    }
    const surface = this.createSurface(this.context.screenWidth, this.context.screenHeight, true);
    if (!surface) {
      return undefined;
    }
    surface.Clear(0x00000000);
    this.drawNode(surface, this.root);
    this.pageSurface = surface;
    return surface;
  }

  private getPreviewSurface(definition: GameExampleDefinition): MenuSurface | undefined {
    if (this.previewSurface && this.previewSurfaceGameId === definition.id) {
      return this.previewSurface;
    }
    if (!this.previewSurface) {
      const surface = this.createSurface(this.context.screenWidth, this.context.screenHeight, true);
      if (!surface) {
        return undefined;
      }
      this.previewSurface = surface;
    }
    this.previewSurface.Clear(0x00000000);
    this.drawPreview(this.previewSurface, definition);
    this.previewSurfaceGameId = definition.id;
    return this.previewSurface;
  }

  private drawFocusedNode(screen: GameScreen): void {
    const focused = this.focus.getFocusedNode();
    if (!focused) {
      return;
    }
    focused.draw(screen, true);
  }

  private createSurface(width: number, height: number, alphaEnable: boolean): MenuSurface | undefined {
    if (width <= 0 || height <= 0) {
      return undefined;
    }
    try {
      return CreateObject<MenuSurface>('roBitmap', { width, height, AlphaEnable: alphaEnable } as unknown as string);
    } catch {
      return undefined;
    }
  }

  private drawShell(screen: GameScreen): void {
    screen.DrawRect(0, 0, this.context.screenWidth, this.context.screenHeight, colorToRgba('#07111f'));
    screen.DrawRect(42, 36, 604, this.context.screenHeight - 72, colorToRgba('#020617'));
    screen.DrawRect(54, 46, 580, this.context.screenHeight - 92, colorToRgba('#111827'));
    screen.DrawRect(646, 36, this.context.screenWidth - 688, this.context.screenHeight - 72, colorToRgba('#020617'));
    screen.DrawRect(658, 46, this.context.screenWidth - 712, this.context.screenHeight - 92, colorToRgba('#111827'));
    screen.DrawRect(LIST_X, LIST_SEPARATOR_Y, 500, 3, colorToRgba('#38bdf8'));
    screen.DrawRect(PREVIEW_X - 10, PREVIEW_Y - 10, PREVIEW_W + 20, PREVIEW_H + 20, colorToRgba('#334155'));
  }

  private drawPreview(screen: GameScreen, definition: GameExampleDefinition): void {
    screen.DrawRect(PREVIEW_X - 8, PREVIEW_Y - 8, PREVIEW_W + 16, PREVIEW_H + 16, colorToRgba('#020617'));
    screen.DrawRect(PREVIEW_X, PREVIEW_Y, PREVIEW_W, PREVIEW_H, colorToRgba('#1e293b'));
    const screenshot = this.getBitmap(definition.screenshotUri, `menu.screenshot.${definition.id}`);
    if (screenshot) {
      this.drawBitmapFit(screen, screenshot, PREVIEW_X, PREVIEW_Y, PREVIEW_W, PREVIEW_H);
    } else {
      this.drawPreviewFallback(screen, definition);
    }

    const logo = this.getBitmap(definition.logoUri, `menu.logo.${definition.id}`);
    if (logo) {
      this.drawBitmapFit(screen, logo, PREVIEW_X, PREVIEW_Y + PREVIEW_H + 26, 360, 92);
    } else {
      this.text.draw(screen, 'preview-title', definition.label, PREVIEW_X, PREVIEW_Y + PREVIEW_H + 36, colorToRgba('#ffffff'), this.titleFont);
    }
    this.drawPreviewDescription(screen, definition.overview || definition.description);
    this.text.draw(screen, 'preview-id', `bundle: ${definition.assetBundleId || definition.id}`, PREVIEW_X, this.context.screenHeight - 54, colorToRgba('#7dd3fc'), this.smallFont);
  }

  private drawPreviewDescription(screen: GameScreen, text: string): void {
    const lines = text.split('\n');
    const maxLines = 7;
    const startY = PREVIEW_Y + PREVIEW_H + 130;
    const lineHeight = 22;
    for (let i = 0; i < lines.length && i < maxLines; i++) {
      const line = lines[i];
      const color = line === 'Features:' ? colorToRgba('#ffffff') : colorToRgba('#cbd5e1');
      this.text.draw(screen, `preview-overview.${i}`, line, PREVIEW_X, startY + i * lineHeight, color, i === 0 ? this.bodyFont : this.smallFont);
    }
  }

  private drawPreviewFallback(screen: GameScreen, definition: GameExampleDefinition): void {
    screen.DrawRect(PREVIEW_X + 24, PREVIEW_Y + 24, PREVIEW_W - 48, PREVIEW_H - 48, colorToRgba('#0f172a'));
    screen.DrawRect(PREVIEW_X + 48, PREVIEW_Y + 72, PREVIEW_W - 96, 12, colorToRgba('#38bdf8'));
    screen.DrawRect(PREVIEW_X + 88, PREVIEW_Y + 118, 128, 96, colorToRgba('#f97316'));
    screen.DrawRect(PREVIEW_X + 252, PREVIEW_Y + 144, 72, 72, colorToRgba('#22c55e'));
    screen.DrawRect(PREVIEW_X + 372, PREVIEW_Y + 108, 96, 120, colorToRgba('#a855f7'));
    this.text.draw(screen, 'preview-fallback', definition.label, PREVIEW_X + 56, PREVIEW_Y + 246, colorToRgba('#ffffff'), this.bodyFont);
  }

  private drawBitmapFit(screen: GameScreen, bitmap: GameBitmapSource, x: number, y: number, width: number, height: number): void {
    const bitmapWidth = bitmap.GetWidth();
    const bitmapHeight = bitmap.GetHeight();
    if (bitmapWidth <= 0 || bitmapHeight <= 0) {
      return;
    }
    const scale = Math.min(width / bitmapWidth, height / bitmapHeight);
    const drawWidth = bitmapWidth * scale;
    const drawHeight = bitmapHeight * scale;
    screen.DrawScaledObject(x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, scale, scale, bitmap);
  }

  private getBitmap(uri?: string, assetKey?: string): GameBitmapSource | undefined {
    const resolvedUri = this.resolveBitmapUri(uri, assetKey);
    if (!resolvedUri) {
      return undefined;
    }
    const bitmap = this.bitmapCache.getOrCreate(resolvedUri);
    if (bitmap) {
      return bitmap;
    }
    return undefined;
  }

  private resolveBitmapUri(uri?: string, assetKey?: string): string | undefined {
    if (assetKey) {
      const bundleUri = resolveGameAssetBundleUri(this.context, 'core', assetKey);
      if (bundleUri !== '') {
        return bundleUri;
      }
    }
    if (!uri) {
      return undefined;
    }
    if (this.context.targetProfile === 'roku' && uri.indexOf('/asset-bundles/') === 0) {
      return undefined;
    }
    return uri;
  }

  private getPreviewDefinition(): GameExampleDefinition {
    const focused = this.focus.getFocusedNode();
    if (focused && focused.id && focused.id.startsWith('game:')) {
      const focusedId = focused.id.substring(5);
      for (let i = 0; i < this.definitions.length; i++) {
        if (this.definitions[i].id === focusedId) {
          return this.definitions[i];
        }
      }
    }
    const pageStart = this.pageIndex * PAGE_SIZE;
    return this.definitions[pageStart] || this.definitions[0];
  }

  private playFocusSound(): void {
    if (!this.context.audioManager.playSfx('menuFocus', 0.35, 1)) {
      this.context.audioManager.playSfx('ok', 0.25, 1);
    }
  }

  private playClickSound(): void {
    if (!this.context.audioManager.playSfx('menuClick', 0.75, 0)) {
      this.context.audioManager.playSfx('ok', 0.75, 0);
    }
  }

  private get totalPages(): number {
    return Math.max(1, Math.ceil(this.definitions.length / PAGE_SIZE));
  }
  // GameRuntime.setController invokes dispose as a DIRECT call on every controller
  // swap (optional-member probes cannot see transpiled class methods on device);
  // controllers must therefore always provide one.
  dispose(): void {}

}
