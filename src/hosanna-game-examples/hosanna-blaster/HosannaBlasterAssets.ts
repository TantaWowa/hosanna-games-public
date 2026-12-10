import type { HosannaBlasterSound } from './HosannaBlasterGame';

export const HOSANNA_BLASTER_AUDIO_ROOT = 'pkg:/asset-bundles/hosanna-blaster/audio/';
export const HOSANNA_BLASTER_IMAGE_ROOT = 'pkg:/asset-bundles/hosanna-blaster/images/';

export type HosannaBlasterPlayerFrame = 'idle' | 'walk1' | 'walk2' | 'walk3';

export const HOSANNA_BLASTER_PLAYER_FRAME_WIDTH = 54;
export const HOSANNA_BLASTER_PLAYER_FRAME_HEIGHT = 54;

export const HOSANNA_BLASTER_PLAYER_FRAME_OFFSETS: Record<HosannaBlasterPlayerFrame, [number, number]> = {
  idle: [0, 0],
  walk1: [54, 0],
  walk2: [108, 0],
  walk3: [162, 0],
};

export const HOSANNA_BLASTER_ASSETS = {
  playerSpritesheet: `${HOSANNA_BLASTER_IMAGE_ROOT}player-spritesheet.png`,
};

export const HOSANNA_BLASTER_COLORS = {
  background: '#07111f',
  floorA: '#17243a',
  floorB: '#1b2c47',
  wall: '#6e7f9c',
  wallShade: '#41506b',
  block: '#a46742',
  blockShade: '#6f3f2a',
  bomb: '#10131c',
  fuse: '#ffeb67',
  blast: '#ffb02e',
  blastCore: '#fff3a3',
  bombPowerup: '#55ddff',
  flamePowerup: '#ff6a3d',
};

export const HOSANNA_BLASTER_AUDIO: Record<HosannaBlasterSound, string> = {
  bomb: `${HOSANNA_BLASTER_AUDIO_ROOT}bomb.wav`,
  blast: `${HOSANNA_BLASTER_AUDIO_ROOT}blast.wav`,
  powerup: `${HOSANNA_BLASTER_AUDIO_ROOT}powerup.wav`,
  defeat: `${HOSANNA_BLASTER_AUDIO_ROOT}defeat.wav`,
  win: `${HOSANNA_BLASTER_AUDIO_ROOT}win.wav`,
};
