import { describe, expect, it } from 'vitest';
import { createOutrunControllerPresentation } from './outrun';

describe('game-specific paired controller presentations', () => {
  it('lays out the Outrun speed HUD, steering, brake, and gas controls', () => {
    const html = createOutrunControllerPresentation().renderHtml(0, 'session');

    expect(html).toContain('class="gamepad-shell outrun-controller"');
    expect(html).toContain('data-hs2d-state="speed"');
    expect(html).toContain('data-hs2d-stick');
    expect(html).toContain('data-hs2d-motion-toggle');
    expect(html).toContain('data-hs2d-control="down"');
    expect(html).toContain('data-hs2d-control="up"');
  });
});
