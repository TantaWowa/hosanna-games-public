export class HosantrisPulseState {
  private elapsed = 0;
  private enabled = true;

  constructor(
    private readonly minOpacity: number,
    private readonly maxOpacity: number,
    private readonly durationMs: number
  ) {}

  get opacity(): number {
    if (!this.enabled) {
      return 0;
    }
    const range = this.maxOpacity - this.minOpacity;
    const center = this.minOpacity + range / 2;
    const progress = (this.elapsed % this.durationMs) / this.durationMs;
    return center + Math.sin(progress * Math.PI * 2) * range / 2;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  tick(deltaMs: number): void {
    this.elapsed = (this.elapsed + Math.min(Math.max(deltaMs, 0), this.durationMs)) % this.durationMs;
  }
}
