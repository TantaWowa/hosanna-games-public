/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
// The inline draw colors below are 0xRRGGBBAA literals whose high byte ≥ 0x80
// pushes them past 2^31; they lower to roLongInteger on Roku. The values are
// correct RGBA colors (same convention as the game-example controllers), so we
// suppress at file scope rather than alter them.
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameController, GameScreen } from '@hs-src/hosanna-game/core/types';
import {
  MiniGolfGame,
  MiniGolfInputState,
  MiniGolfSnapshot,
} from '@hs-src/hosanna-game-examples/mini-golf/MiniGolfGame';
import type { ISGROFont, ISGROFontRegistry } from '@hs-src/hosanna-bridge-core/brs-api';

export class RokuMiniGolfController implements GameController {
  private readonly game = new MiniGolfGame();
  private readonly input: MiniGolfInputState = {
    left: false,
    right: false,
    up: false,
    down: false,
    shoot: false,
    nextCourse: false,
    restart: false,
  };
  private latestSnapshot = this.game.getRenderSnapshot('roku');

  constructor(private readonly navigateToMenu: () => void) {
  }

  update(deltaMs: number, inputs: GameInput[]): void {
    for (const input of inputs) {
      if (input.isButton('back') && !input.release) {
        this.navigateToMenu();
        return;
      }
      if (input.isButton('left')) this.input.left = !input.release;
      if (input.isButton('right')) this.input.right = !input.release;
      if (input.isButton('up')) this.input.up = !input.release;
      if (input.isButton('down')) this.input.down = !input.release;
      if (input.isButton('ok')) this.input.shoot = !input.release;
    }
    this.input.nextCourse = this.wasPressed(inputs, 'play');
    this.input.restart = this.wasPressed(inputs, 'replay');
    this.latestSnapshot = this.game.tick(deltaMs, this.input, 'roku');
    this.input.nextCourse = false;
    this.input.restart = false;
  }

  render(screen: GameScreen): void {
    const snapshot = this.latestSnapshot;
    const scale = Math.min(1280 / snapshot.viewportWidth, 720 / snapshot.viewportHeight);
    const offsetX = (1280 - snapshot.viewportWidth * scale) / 2;
    const offsetY = (720 - snapshot.viewportHeight * scale) / 2;
    const cameraX = snapshot.cameraX;
    const cameraY = snapshot.cameraY;

    screen.Clear(0x6fc4efff);
    this.drawTiles(screen, snapshot, cameraX, cameraY, scale, offsetX, offsetY);
    this.drawRectWorld(screen, snapshot.hole.x, snapshot.hole.y, snapshot.hole.width, snapshot.hole.height, cameraX, cameraY, scale, offsetX, offsetY, 0x111827ff);
    this.drawRectWorld(screen, snapshot.mascot.x, snapshot.mascot.y, snapshot.mascot.width, snapshot.mascot.height, cameraX, cameraY, scale, offsetX, offsetY, 0x2563ebff);
    this.drawRectWorld(screen, snapshot.ball.x, snapshot.ball.y, snapshot.ball.width, snapshot.ball.height, cameraX, cameraY, scale, offsetX, offsetY, snapshot.ball.isFire ? 0xfff7adff : 0xffffffff);
    this.drawHud(screen, snapshot);
  }

  private drawTiles(screen: GameScreen, snapshot: MiniGolfSnapshot, cameraX: number, cameraY: number, scale: number, offsetX: number, offsetY: number): void {
    for (const tile of snapshot.tiles) {
      this.drawRectWorld(screen, tile.x, tile.y, tile.width, tile.height, cameraX, cameraY, scale, offsetX, offsetY, this.colorForTile(tile.kind));
    }
  }

  private drawHud(screen: GameScreen, snapshot: MiniGolfSnapshot): void {
    screen.DrawRect(0, 0, 1280, 96, 0x0f172aff);
    screen.DrawText('Mini Golf', 30, 26, -1, this.font(32, true));
    screen.DrawText(snapshot.courseName + '  Strokes ' + String(snapshot.strokes) + '  Score ' + String(snapshot.score), 220, 36, 0xdbeafeff, this.font(22, false));
    screen.DrawText(snapshot.message, 30, 676, -1, this.font(22, false));
  }

  private drawRectWorld(screen: GameScreen, x: number, y: number, width: number, height: number, cameraX: number, cameraY: number, scale: number, offsetX: number, offsetY: number, color: number): void {
    screen.DrawRect(
      offsetX + (x - cameraX) * scale,
      offsetY + (y - cameraY) * scale,
      width * scale,
      height * scale,
      color
    );
  }

  private colorForTile(kind: string): number {
    if (kind === 'rough') return 0x2f9e44ff;
    if (kind === 'green') return 0x74c69dff;
    if (kind === 'sand') return 0xf7d794ff;
    if (kind === 'water') return 0x38bdf8ff;
    if (kind === 'wall') return 0x475569ff;
    if (kind === 'bridge') return 0x9a6b3aff;
    if (kind === 'tee') return 0xfacc15ff;
    if (kind === 'flower') return 0xf472b6ff;
    if (kind === 'bumper') return 0xef4444ff;
    return 0x4cbc5eff;
  }

  private font(size: number, bold: boolean): ISGROFont {
    const registry = CreateObject<ISGROFontRegistry>('roFontRegistry');
    return registry.GetDefaultFont(size, bold, false);
  }

  private wasPressed(inputs: GameInput[], button: 'play' | 'replay'): boolean {
    for (const input of inputs) {
      if (input.isButton(button) && !input.release && !input.held) {
        return true;
      }
    }
    return false;
  }
}
