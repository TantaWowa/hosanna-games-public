/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { Hs2dCachedTextRenderer } from '@hs-src/hosanna-game/core/Hs2dCachedTextRenderer';
import { createGameFont } from '@hs-src/hosanna-game/core/GameFont';
import type { GameBitmapSource, GameCompositor, GameController, GameRegionSource, GameScreen } from '@hs-src/hosanna-game/core/types';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import { CompositorParticleSystem, type NativeRigParticleEmitter } from '@hs-src/hosanna-game/particles';
import { GameSceneRenderer, HudLayer, SpriteLayer } from '@hs-src/hosanna-game/scene';
import type { GameExampleContext } from '../types';

type DrawableBitmap = GameBitmapSource & {
  Clear(color?: number): void;
  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean;
};

type NativeRegion = GameRegionSource & {
  SetPretranslation(x: number, y: number): void;
};

export class ParticleRigController implements GameController {
  private readonly scene: GameSceneRenderer;
  private readonly particleSystem: CompositorParticleSystem;
  private readonly emitters: NativeRigParticleEmitter[] = [];
  private readonly text = new Hs2dCachedTextRenderer();
  private readonly titleFont = createGameFont(30, true);
  private readonly bodyFont = createGameFont(19);
  private elapsedMs = 0;
  private emitterMode = 0;
  // Stats HUD line, rebuilt once per second (format-into-field) instead of
  // building a fresh template literal every frame in drawHud.
  private statsText = '';
  private statsRefreshMs = 0;

  constructor(private readonly context: GameExampleContext) {
    this.scene = new GameSceneRenderer({
      x: 0,
      y: 0,
      viewportWidth: context.screenWidth,
      viewportHeight: context.screenHeight,
      clearColor: 0x07111fff,
    });
    const spriteLayer = this.scene.addLayer(new SpriteLayer({
      id: 'particles',
      width: context.screenWidth,
      height: context.screenHeight,
      clearColor: 0x00000000,
    }));
    this.scene.addLayer(new HudLayer({ target: this }));
    this.particleSystem = new CompositorParticleSystem({
      compositor: spriteLayer.getCompositor(),
      regions: createParticleRegions(spriteLayer.getCompositor()),
      poolSize: 192,
    });
    this.resetEmitters();
  }

  update(deltaMs: number, inputs: GameInput[]): void {
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (input.release) continue;
      if (input.isButton('back')) {
        this.context.navigateToMenu();
        return;
      }
      if (input.isButton('ok')) {
        this.emitterMode = (this.emitterMode + 1) % 3;
        this.resetEmitters();
      }
    }
    this.elapsedMs = this.elapsedMs + deltaMs;
    this.animateEmitters();
    this.particleSystem.updateEmitters(deltaMs, this.emitters, this.scene.camera);
    this.particleSystem.update(deltaMs, this.scene.camera);
    this.refreshStats(deltaMs);
  }

  private refreshStats(deltaMs: number): void {
    this.statsRefreshMs += deltaMs;
    if (this.statsText !== '' && this.statsRefreshMs < 1000) {
      return;
    }
    this.statsRefreshMs = 0;
    this.statsText = `mode: ${this.modeName()}  active: ${this.particleSystem.getActiveCount()}  emits/sec: ${this.particleSystem.getEmitCount()}  moves/sec: ${this.particleSystem.getMoveCount()}`;
  }

  render(screen: GameScreen): void {
    this.scene.renderFrame(screen);
  }

  drawHud(screen: GameScreen): void {
    this.text.draw(screen, 'title', 'Particle Rig', 44, 44, 0xffffffff, this.titleFont);
    this.text.draw(screen, 'help', 'OK cycles emitters. Back returns. Current API: CompositorParticleSystem.', 44, 82, 0xcbd5e1ff, this.bodyFont);
    this.text.draw(screen, 'stats', this.statsText, 44, 118, 0x55ff99ff, this.bodyFont);
  }

  private resetEmitters(): void {
    this.emitters.length = 0;
    if (this.emitterMode === 0) {
      this.emitters.push(
        { kind: 'sparkle', x: 340, y: 210, rateMs: 24, burstSize: 1, accumulatorMs: 0 },
        { kind: 'sparkle', x: 760, y: 280, rateMs: 30, burstSize: 1, accumulatorMs: 0 },
        { kind: 'sparkle', x: 1040, y: 190, rateMs: 36, burstSize: 1, accumulatorMs: 0 },
      );
    } else if (this.emitterMode === 1) {
      this.emitters.push(
        { kind: 'fire', x: 360, y: 580, rateMs: 18, burstSize: 1, accumulatorMs: 0 },
        { kind: 'fire', x: 640, y: 590, rateMs: 22, burstSize: 1, accumulatorMs: 8 },
        { kind: 'fire', x: 920, y: 580, rateMs: 20, burstSize: 1, accumulatorMs: 13 },
      );
    } else {
      this.emitters.push(
        { kind: 'firework', x: 340, y: 360, rateMs: 740, burstSize: 18, accumulatorMs: 0 },
        { kind: 'explosion', x: 780, y: 420, rateMs: 920, burstSize: 20, accumulatorMs: 240 },
        { kind: 'firework', x: 1080, y: 310, rateMs: 1040, burstSize: 22, accumulatorMs: 520 },
      );
    }
  }

  private animateEmitters(): void {
    for (let i = 0; i < this.emitters.length; i++) {
      const emitter = this.emitters[i];
      if (emitter.kind === 'sparkle') {
        emitter.y = 260 + Math.sin(this.elapsedMs * 0.0018 + i) * 90;
      }
    }
  }

  private modeName(): string {
    if (this.emitterMode === 0) return 'sparkles';
    if (this.emitterMode === 1) return 'fire';
    return 'bursts';
  }
}

function createParticleRegions(_compositor: GameCompositor): GameRegionSource[] {
  const atlas = createBitmap(384, 32, true);
  for (let i = 0; i < 4; i++) {
    const x = i * 32;
    atlas.DrawRect(x + 14, 3, 4, 26, 0xe0f2feff);
    atlas.DrawRect(x + 3, 14, 26, 4, 0xe0f2feff);
    atlas.DrawRect(x + 10, 10, 12, 12, 0x67e8f9ff);
  }
  for (let i = 4; i < 8; i++) {
    const x = i * 32;
    atlas.DrawRect(x + 8, 8, 16, 16, 0xf97316ff);
    atlas.DrawRect(x + 12, 12, 8, 8, 0xfef08aff);
  }
  for (let i = 8; i < 12; i++) {
    const x = i * 32;
    atlas.DrawRect(x + 3, 13, 26, 6, 0x38bdf8ff);
    atlas.DrawRect(x + 8, 10, 18, 12, 0xbae6fdff);
  }
  const regions: GameRegionSource[] = [];
  for (let i = 0; i < 12; i++) {
    const region = createRegion(atlas, i * 32, 0, 32, 32) as NativeRegion;
    region.SetPretranslation(16, 16);
    regions.push(region);
  }
  return regions;
}

function createBitmap(width: number, height: number, alphaEnabled: boolean): DrawableBitmap {
  // @ts-expect-error - Roku roBitmap accepts a size/options associative array, and web mirrors that BRS API.
  return CreateObject<DrawableBitmap>('roBitmap', { width, height, AlphaEnable: alphaEnabled });
}

function createRegion(bitmap: GameBitmapSource, x: number, y: number, width: number, height: number): GameRegionSource {
  // @ts-expect-error - Roku roRegion accepts bitmap, x, y, width, height; web mirrors that BRS API.
  return CreateObject<GameRegionSource>('roRegion', bitmap, x, y, width, height);
}
