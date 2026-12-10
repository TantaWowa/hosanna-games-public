import type { GameBitmapSource, GameRegionSource, GameScreen } from '@hs-src/hosanna-game/core/types';
import { BaseSceneLayer, type GameSceneRenderer } from '@hs-src/hosanna-game/scene';

/**
 * Screen-fixed cached backdrop blitter for Hosanaptor.
 *
 * The gameplay foreground still uses one Hs2d sprite compositor surface; this
 * layer keeps the large scrolling field out of that compositor so only visible
 * entities are projected and redrawn there.
 */
export class HosanaptorBackdropLayer extends BaseSceneLayer {
  private sourceY = 0;
  private regions: GameRegionSource[] = [];

  constructor(
    private readonly screenWidth: number,
    private readonly screenHeight: number,
    private readonly sourceWidth: number,
    private readonly sourceHeight: number,
    private readonly source: GameBitmapSource,
    private readonly scrollScale = 1
  ) {
    super('hosanaptor:backdrop');
  }

  override attach(scene: GameSceneRenderer): void {
    super.attach(scene);
    this.regions = [];
    for (let y = 0; y < this.sourceHeight; y++) {
      this.regions.push(scene.createRegion(this.source, 0, y, this.sourceWidth, this.sourceHeight));
    }
  }

  override compose(screen: GameScreen): void {
    const region = this.regions[this.sourceY];
    if (region) {
      if (this.sourceWidth === this.screenWidth && this.sourceHeight === this.screenHeight) {
        screen.DrawObject(0, 0, region);
      } else {
        screen.DrawScaledObject(0, 0, this.screenWidth / this.sourceWidth, this.screenHeight / this.sourceHeight, region);
      }
    }
  }

  /** @hotPath - per-frame setter; no allocation, no camera-shake coupling. */
  setScroll(scrollY: number): void {
    const h = this.sourceHeight;
    let y = (scrollY * this.scrollScale) % h;
    if (y < 0) y += h;
    const yMod = Math.floor(y);
    const sourceY = yMod === 0 ? 0 : h - yMod;
    if (sourceY === this.sourceY) return;
    this.sourceY = sourceY;
  }

  dispose(): void {
    this.regions = [];
  }

}
