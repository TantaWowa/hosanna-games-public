import { describe, expect, it } from 'vitest';
import { ButtonPressBuffer } from './GameDrawHelpers';

describe('ButtonPressBuffer', () => {
  it('keeps a short press available across later frames', () => {
    const buffer = new ButtonPressBuffer(180);

    buffer.update(16, true);
    expect(buffer.isActive).toBe(true);

    buffer.update(120, false);
    expect(buffer.isActive).toBe(true);

    buffer.update(61, false);
    expect(buffer.isActive).toBe(false);
  });

  it('can be consumed after the game accepts the action', () => {
    const buffer = new ButtonPressBuffer(180);

    buffer.update(16, true);
    buffer.consume();

    expect(buffer.isActive).toBe(false);
  });
});
