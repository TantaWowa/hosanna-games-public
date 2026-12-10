import { describe, expect, it } from 'vitest';
import { HosantrisPulseState } from './HosantrisPulseState';

describe('HosantrisPulseState', () => {
  it('pulses opacity between the configured bounds from tick deltas', () => {
    const pulse = new HosantrisPulseState(0.22, 0.44, 520);

    expect(pulse.opacity).toBeCloseTo(0.33);

    pulse.tick(130);
    expect(pulse.opacity).toBeCloseTo(0.44);

    pulse.tick(130);
    expect(pulse.opacity).toBeCloseTo(0.33);

    pulse.tick(130);
    expect(pulse.opacity).toBeCloseTo(0.22);
  });

  it('can be disabled without losing pulse phase', () => {
    const pulse = new HosantrisPulseState(0.22, 0.44, 520);

    pulse.tick(130);
    pulse.setEnabled(false);
    expect(pulse.opacity).toBe(0);

    pulse.setEnabled(true);
    expect(pulse.opacity).toBeCloseTo(0.44);
  });
});
