import { describe, expect, it } from 'vitest';
import {
  getHosannaBlasterTile,
  HOSANNA_BLASTER_LEVEL_SOURCES,
  parseHosannaBlasterLevel,
} from './HosannaBlasterLevel';

describe('parseHosannaBlasterLevel', () => {
  it('parses the bundled arenas with four spawns and powerups', () => {
    const level = parseHosannaBlasterLevel(
      HOSANNA_BLASTER_LEVEL_SOURCES[0].source,
      HOSANNA_BLASTER_LEVEL_SOURCES[0].id,
      HOSANNA_BLASTER_LEVEL_SOURCES[0].name
    );

    expect(level.width).toBe(15);
    expect(level.height).toBe(13);
    expect(level.spawns.player).toEqual({ x: 1, y: 1 });
    expect(level.spawns.cpu1).toEqual({ x: 13, y: 1 });
    expect(level.spawns.cpu2).toEqual({ x: 1, y: 11 });
    expect(level.spawns.cpu3).toEqual({ x: 13, y: 11 });
    expect(level.powerups.some((powerup) => powerup.kind === 'bomb')).toBe(true);
    expect(level.powerups.some((powerup) => powerup.kind === 'flame')).toBe(true);
    expect(getHosannaBlasterTile(level, 0, 0)).toBe('wall');
    expect(getHosannaBlasterTile(level, 4, 3)).toBe('block');
  });

  it('treats out-of-bounds cells as walls', () => {
    const level = parseHosannaBlasterLevel(HOSANNA_BLASTER_LEVEL_SOURCES[0].source);

    expect(getHosannaBlasterTile(level, -1, 0)).toBe('wall');
    expect(getHosannaBlasterTile(level, 999, 0)).toBe('wall');
  });

  it('rejects levels missing any required spawn', () => {
    expect(() => parseHosannaBlasterLevel([
      '#####',
      '#P.1#',
      '#...#',
      '#####',
    ].join('\n'))).toThrow('missing spawn');
  });
});
