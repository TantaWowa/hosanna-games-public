import { describe, expect, it } from 'vitest';
import { Expression, IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';
import { getHosantrisLayout } from './HosantrisLayout';

function device(width: number, height: number, expression: Expression): IHosannaDevice {
  return {
    resolutionInfo: { width, height, scale: 1, suffix: 'fhd' },
    expression,
  } as IHosannaDevice;
}

describe('HosantrisLayout', () => {
  it('keeps the TV layout at the existing 1920 composition', () => {
    const layout = getHosantrisLayout(device(1920, 1080, Expression.TV));

    expect(layout.viewerX).toBe(720);
    expect(layout.viewerY).toBe(142);
    expect(layout.viewerScale).toBe(1);
    expect(layout.uiScale).toBe(1);
    expect(layout.uiX).toBe(1210);
  });

  it('scales the TV composition for HD presets', () => {
    const layout = getHosantrisLayout(device(1280, 720, Expression.TV));

    expect(layout.viewerScale).toBeCloseTo(2 / 3);
    expect(layout.uiScale).toBeCloseTo(2 / 3);
    expect(layout.viewerX).toBe(480);
    expect(layout.viewerY).toBe(95);
    expect(layout.uiX).toBe(807);
    expect(layout.uiY).toBe(113);
    expect(layout.uiX + layout.scorePanelWidth * layout.uiScale).toBeLessThanOrEqual(1280);
    expect(layout.uiY + (layout.nextPanelY + layout.nextPanelHeight) * layout.uiScale).toBeLessThanOrEqual(720);
  });

});
