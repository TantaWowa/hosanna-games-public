import { afterEach, describe, expect, it, vi } from 'vitest';
import { HosanarioSounds } from './HosanarioSounds';

describe('HosanarioSounds', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('plays game audio through SG SoundEffect nodes', () => {
    const controls: string[] = [];
    const sound = {
      uri: '',
      volume: 0,
      set control(value: string) {
        controls.push(value);
      },
      get control() {
        return controls[controls.length - 1] ?? '';
      },
    };
    const createObject = vi.fn(() => sound);
    vi.stubGlobal('CreateObject', createObject);

    new HosanarioSounds().play('land');

    expect(createObject).toHaveBeenCalledWith('roSGNode', 'SoundEffect');
    expect(sound.uri).toBe('pkg:/asset-bundles/hosanario/audio/land.wav');
    expect(sound.volume).toBe(26);
    expect(controls).toEqual(['stop', 'play']);
  });
});
