import { afterEach, describe, expect, it, vi } from 'vitest';
import { HosantrisSounds } from './HosantrisSounds';

describe('HosantrisSounds', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('plays game audio through roAudioResource', () => {
    const sound = {
      Trigger: vi.fn(() => true),
    };
    const createObject = vi.fn(() => sound);
    vi.stubGlobal('CreateObject', createObject);

    new HosantrisSounds().play('rotate', 36);

    expect(createObject).toHaveBeenCalledWith('roAudioResource', 'pkg:/asset-bundles/hosantris/audio/rotate.wav');
    expect(sound.Trigger).toHaveBeenCalledWith(36, 0);
  });
});
