import { describe, expect, it } from 'vitest';
import { HosantrisRotationState } from './HosantrisRotationState';

describe('HosantrisRotationState', () => {
  it('advances rotation from start to target using tick deltas', () => {
    const state = new HosantrisRotationState(Math.PI / 2, 32);

    expect(state.rotation).toBe(0);
    expect(state.isAnimating).toBe(false);

    state.start();
    expect(state.isAnimating).toBe(true);

    state.tick(16);
    expect(state.rotation).toBeCloseTo(-Math.PI / 4);
    expect(state.isAnimating).toBe(true);

    state.tick(16);
    expect(state.rotation).toBeCloseTo(0);
    expect(state.isAnimating).toBe(false);
  });

  it('can restart an in-flight rotation without carrying stale progress', () => {
    const state = new HosantrisRotationState(Math.PI / 2, 32);

    state.start();
    state.tick(16);
    state.start();

    expect(state.rotation).toBe(0);

    state.tick(8);
    expect(state.rotation).toBeCloseTo(-Math.PI / 8);
  });
});
