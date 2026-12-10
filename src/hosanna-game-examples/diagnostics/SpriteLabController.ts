/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { GameInput } from '../../hosanna-game/core/GameInput';
import type { GameBitmapSource, GameController, GameRegionSource, GameScreen } from '../../hosanna-game/core/types';
import { Sprite } from '../../hosanna-game/sprite/Sprite';
import type { SpriteFrame } from '../../hosanna-game/sprite/Sprite';
import { createDiagnosticFonts, drawPanel, drawText, type DiagnosticLabContext } from './DiagnosticLabDraw';

const ZOOM_STEP = 0.05;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2;

export class SpriteLabController implements GameController {
  private readonly fonts = createDiagnosticFonts();
  private readonly sprite: Sprite<GameBitmapSource, GameRegionSource>;
  private x = 760;
  private y = 352;
  private scale = 4;
  private zoom = 1;
  private animation = 'walk';

  constructor(private readonly context: DiagnosticLabContext) {
    const sheet = this.createSpriteSheet();
    const frames = {
      idle: { x: 0, y: 0, width: 24, height: 24 },
      walk1: { x: 24, y: 0, width: 24, height: 24 },
      walk2: { x: 48, y: 0, width: 24, height: 24 },
      jump: { x: 72, y: 0, width: 24, height: 24 },
    };
    this.sprite = new Sprite({
      sheet,
      frames,
      animations: {
        idle: { frames: ['idle'], frameDurationMs: 240, loopMode: 'loop' },
        walk: { frames: ['walk1', 'idle', 'walk2', 'idle'], frameDurationMs: 150, loopMode: 'loop' },
        jump: { frames: ['jump', 'idle'], frameDurationMs: 220, loopMode: 'ping-pong' },
      },
      createRegion: (bitmap, frame) => this.createRegion(bitmap, frame),
      x: this.x,
      y: this.y,
      scaleX: this.scale,
      scaleY: this.scale,
    });
    this.sprite.play(this.animation);
  }

  update(deltaMs: number, inputs: GameInput[]): void {
    this.sprite.tick(deltaMs);
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (input.release) continue;
      if (input.isButton('back')) {
        this.context.navigateToMenu();
        return;
      }
      if (input.isButton('left')) this.x -= 16;
      if (input.isButton('right')) this.x += 16;
      if (input.isButton('up')) this.y -= 16;
      if (input.isButton('down')) this.y += 16;
      if (input.isButton('ok')) this.toggleAnimation();
      if (input.isButton('play')) this.toggleScale();
      if (input.isButton('fastForward')) this.setZoom(this.zoom + ZOOM_STEP);
      if (input.isButton('rewind')) this.setZoom(this.zoom - ZOOM_STEP);
    }
    this.x = Math.max(460, Math.min(1090, this.x));
    this.y = Math.max(210, Math.min(520, this.y));
    this.sprite.setPosition(this.x, this.y);
  }

  render(screen: GameScreen): void {
    screen.Clear(0x07111fff);
    drawPanel(screen, 'Sprite Lab', 'DrawObject and roRegion diagnostic. FF/RW adjusts zoom.', this.fonts);
    screen.DrawRect(430, 176, 760, 414, 0x020617ff);
    screen.DrawRect(430, 176, 760, 3, 0x38bdf8ff);
    this.sprite.drawWithCamera(screen, { x: 0, y: 0, scale: this.zoom });
    screen.DrawRect(this.x * this.zoom - 6, this.y * this.zoom + 98 * this.zoom, 116 * this.zoom, 10 * this.zoom, 0x00000088);
    drawText(screen, 'Animation: ' + this.animation, 78, 608, -605356289, this.fonts.body);
    drawText(screen, 'Sprite scale: ' + String(this.scale) + 'x  Zoom: ' + this.getZoomText() + 'x', 78, 642, -1815749121, this.fonts.small);
  }

  private toggleAnimation(): void {
    if (this.animation === 'walk') {
      this.animation = 'jump';
    } else if (this.animation === 'jump') {
      this.animation = 'idle';
    } else {
      this.animation = 'walk';
    }
    this.sprite.play(this.animation);
  }

  private toggleScale(): void {
    this.scale = this.scale === 4 ? 5 : 4;
    this.sprite.setScale(this.scale, this.scale);
  }

  private setZoom(zoom: number): void {
    this.zoom = Math.round(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom)) * 100) / 100;
  }

  private getZoomText(): string {
    return String(this.zoom);
  }

  private createSpriteSheet(): GameBitmapSource {
    // @ts-expect-error - Roku accepts the roBitmap size object, but the shared global overload is narrower.
    const sheet = CreateObject<GameBitmapSource>('roBitmap', { width: 96, height: 24, AlphaEnable: true });
    sheet.Clear(0x00000000);
    this.drawFrame(sheet, 0, 0x38bdf8ff, -87288321);
    this.drawFrame(sheet, 24, 0x22c55eff, -87288321);
    this.drawFrame(sheet, 48, -330782209, -87288321);
    this.drawFrame(sheet, 72, -109898497, -1);
    return sheet;
  }

  private drawFrame(sheet: GameBitmapSource, x: number, body: number, face: number): void {
    sheet.DrawRect(x + 7, 2, 10, 8, face);
    sheet.DrawRect(x + 5, 10, 14, 10, body);
    sheet.DrawRect(x + 3, 18, 6, 5, body);
    sheet.DrawRect(x + 15, 18, 6, 5, body);
    sheet.DrawRect(x + 9, 5, 2, 2, 0x020617ff);
    sheet.DrawRect(x + 14, 5, 2, 2, 0x020617ff);
  }

  private createRegion(sheet: GameBitmapSource, frame: SpriteFrame): GameRegionSource {
    // @ts-expect-error - Roku roRegion construction takes bitmap plus source rectangle.
    return CreateObject<GameRegionSource>('roRegion', sheet, frame.x, frame.y, frame.width, frame.height);
  }
}
