import { TetrisGame, TetrisPlacementPlan, TetrisPlacementSearchState } from './TetrisGame';

export type HosantrisAutoPlayerCommand = 'left' | 'right' | 'rotate' | 'drop';
export type HosantrisAutoPlayerMode = 'off' | 'steady';

const STEADY_AUTO_STEP_MS = 42;
// Placement candidates scored per tick. The full 72-candidate search clones
// and scans the board per candidate; running it in one frame stalls Roku for
// 100ms+, so autoplay amortizes it across frames instead.
const PLAN_CANDIDATES_PER_TICK = 8;

export class HosantrisAutoPlayer {
  private elapsed = 0;
  private cachedPlan: TetrisPlacementPlan | undefined;
  private cachedPlanGeneration = -1;
  private cachedPlanMode: HosantrisAutoPlayerMode = 'off';
  private searchGeneration = -1;
  private searchState: TetrisPlacementSearchState | undefined;

  mode: HosantrisAutoPlayerMode = 'off';

  get enabled(): boolean {
    return this.mode !== 'off';
  }

  get label(): string {
    if (this.mode === 'steady') {
      return 'AUTO';
    }
    return '';
  }

  toggle(): boolean {
    this.mode = this.mode === 'off' ? 'steady' : 'off';
    this.elapsed = 0;
    this.clearCachedPlan();
    return this.enabled;
  }

  reset(): void {
    this.mode = 'off';
    this.elapsed = 0;
    this.clearCachedPlan();
  }

  tick(game: TetrisGame, deltaMs: number): HosantrisAutoPlayerCommand | undefined {
    if (!this.enabled) {
      return undefined;
    }
    // Advance the amortized plan search every frame so the plan is usually
    // ready by the time the step cadence fires.
    const plan = this.getPlacementPlan(game);
    this.elapsed += Math.min(Math.max(deltaMs, 0), 80);
    if (this.elapsed < STEADY_AUTO_STEP_MS) {
      return undefined;
    }
    if (!plan) {
      return undefined;
    }
    this.elapsed = 0;

    const active = game.getActivePiece();
    if (active.rotation !== plan.rotation) {
      return 'rotate';
    }
    if (active.x < plan.x) {
      return 'right';
    }
    if (active.x > plan.x) {
      return 'left';
    }
    return 'drop';
  }

  private getPlacementPlan(game: TetrisGame): TetrisPlacementPlan | undefined {
    const generation = game.getPlanningGeneration();
    if (this.cachedPlan && this.cachedPlanGeneration === generation && this.cachedPlanMode === this.mode) {
      return this.cachedPlan;
    }
    if (!this.searchState || this.searchGeneration !== generation) {
      this.searchGeneration = generation;
      this.searchState = { index: 0, bestScore: -2147483647 };
    }
    if (!game.advancePlacementPlan(this.searchState, PLAN_CANDIDATES_PER_TICK)) {
      return undefined;
    }
    this.cachedPlan = this.searchState.bestPlan;
    this.cachedPlanGeneration = generation;
    this.cachedPlanMode = this.mode;
    this.searchState = undefined;
    this.searchGeneration = -1;
    return this.cachedPlan;
  }

  private clearCachedPlan(): void {
    this.cachedPlan = undefined;
    this.cachedPlanGeneration = -1;
    this.cachedPlanMode = 'off';
    this.searchState = undefined;
    this.searchGeneration = -1;
  }
}
