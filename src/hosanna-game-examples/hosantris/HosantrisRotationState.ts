export class HosantrisRotationState {
  private elapsed = 0;
  private running = false;

  constructor(
    private readonly quarterTurnRadians: number,
    private readonly durationMs: number
  ) {}

  get isAnimating(): boolean {
    return this.running;
  }

  get rotation(): number {
    if (!this.running || this.elapsed <= 0) {
      return 0;
    }
    const progress = Math.min(1, this.elapsed / this.durationMs);
    return -this.quarterTurnRadians * progress;
  }

  start(): void {
    this.elapsed = 0;
    this.running = true;
  }

  stop(): void {
    this.elapsed = 0;
    this.running = false;
  }

  tick(deltaMs: number): void {
    if (!this.running) {
      return;
    }
    this.elapsed += Math.min(Math.max(deltaMs, 0), this.durationMs);
    if (this.elapsed >= this.durationMs) {
      this.stop();
    }
  }
}
