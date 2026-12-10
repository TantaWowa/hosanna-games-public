import { describe, expect, it } from 'vitest';
import { Hs2dLevel } from '@hs-src/hosanna-game/hosanna2d/level/Hs2dLevel';
import { parseTiledJsonLevel } from '@hs-src/hosanna-game/hosanna2d/level/Hs2dTiledLevel';
import {
  createHosanarioLevelDefinition,
  isHosanarioTileSolid,
  parseHosanarioLevel,
} from './HosanarioLevel';

describe('parseHosanarioLevel (ASCII fixture parser)', () => {
  const level = parseHosanarioLevel([
    '..........',
    'P.C.K..W..',
    '#####..###',
    '#####..###',
  ].join('\n'));

  it('reads dimensions and solidity with platformer edge semantics', () => {
    expect(level.width).toBe(10);
    expect(level.height).toBe(4);
    expect(isHosanarioTileSolid(level, 0, 2)).toBe(true);
    expect(isHosanarioTileSolid(level, 5, 2)).toBe(false); // the hole
    expect(isHosanarioTileSolid(level, -1, 2)).toBe(true); // left wall
    expect(isHosanarioTileSolid(level, 10, 2)).toBe(true); // right wall
    expect(isHosanarioTileSolid(level, 5, -1)).toBe(false); // open sky
    expect(isHosanarioTileSolid(level, 5, 4)).toBe(false); // open pit bottom
  });

  it('reads entities, spawn, and checkpoint placement', () => {
    expect(level.playerSpawn).toEqual({ x: 0, y: 64 });
    expect(level.coins).toHaveLength(1);
    expect(level.enemies).toHaveLength(1);
    expect(level.enemies[0].kind).toBe('walker');
    expect(level.checkpoints).toHaveLength(1);
    // Flag bottom sits on the bottom of its row: y = rowY + 64 - 96.
    expect(level.checkpoints[0].y).toBe(64 + 64 - 96);
  });

  it('reads hazard tiles', () => {
    const hazardLevel = parseHosanarioLevel(['P.~.G', '#####'].join('\n'));
    expect(hazardLevel.hazards).toHaveLength(1);
    expect(hazardLevel.hazards[0]).toEqual({ x: 128, y: 0, width: 64, height: 64 });
    expect(hazardLevel.exit.x).toBe(256);
  });
});

describe('createHosanarioLevelDefinition (Tiled adapter)', () => {
  const tiledJson = JSON.stringify({
    type: 'map',
    orientation: 'orthogonal',
    infinite: false,
    width: 6,
    height: 3,
    tilewidth: 64,
    tileheight: 64,
    tilesets: [{
      firstgid: 1,
      name: 'tile-atlas',
      image: 'tile-atlas.png',
      tilewidth: 64,
      tileheight: 64,
      columns: 2,
      tilecount: 2,
      tiles: [
        { id: 0, properties: [{ name: 'solid', type: 'bool', value: true }] },
        { id: 1, properties: [{ name: 'solid', type: 'bool', value: true }] },
      ],
    }],
    layers: [
      {
        type: 'tilelayer', id: 1, name: 'terrain', width: 6, height: 3,
        data: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 2, 1, 1],
      },
      {
        type: 'objectgroup', id: 2, name: 'entities',
        objects: [
          { id: 1, name: 'coin-1', type: 'coin', x: 64, y: 64, width: 64, height: 64 },
          { id: 2, name: 'flyer-1', type: 'enemy', x: 128, y: 0, width: 64, height: 64, properties: [{ name: 'variant', type: 'string', value: 'flyer' }] },
          { id: 3, name: 'platform-1', type: 'platform', x: 192, y: 64, width: 128, height: 24, properties: [{ name: 'axis', type: 'string', value: 'vertical' }] },
          { id: 4, name: 'checkpoint-1', type: 'checkpoint', x: 256, y: 32, width: 64, height: 96, properties: [{ name: 'order', type: 'int', value: 1 }] },
          { id: 5, name: 'exit', type: 'exit-gate', x: 320, y: 0, width: 64, height: 128 },
        ],
      },
      {
        type: 'objectgroup', id: 3, name: 'zones',
        properties: [{ name: 'hs2d:role', type: 'string', value: 'zones' }],
        objects: [
          { id: 6, name: 'spawn', type: 'player-spawn', x: 0, y: 64, width: 64, height: 64 },
          { id: 7, name: 'pit-1', type: 'hazard', x: 128, y: 128, width: 64, height: 64 },
        ],
      },
    ],
  });
  const definition = createHosanarioLevelDefinition(new Hs2dLevel(parseTiledJsonLevel(tiledJson)));

  it('builds solidity from the terrain layer', () => {
    expect(isHosanarioTileSolid(definition, 0, 2)).toBe(true);
    expect(isHosanarioTileSolid(definition, 2, 2)).toBe(false);
    expect(isHosanarioTileSolid(definition, 3, 2)).toBe(true); // block tile kind
    expect(isHosanarioTileSolid(definition, 0, 0)).toBe(false);
  });

  it('binds entities, zones, spawn, and exit from object groups', () => {
    expect(definition.coins).toEqual([{ id: 'coin-1', x: 64, y: 64 }]);
    expect(definition.enemies).toEqual([{ id: 'flyer-1', kind: 'flyer', x: 128, y: 0 }]);
    expect(definition.movingPlatforms).toEqual([{ id: 'platform-1', axis: 'vertical', x: 192, y: 64 }]);
    expect(definition.checkpoints).toEqual([{ id: 'checkpoint-1', x: 256, y: 32 }]);
    expect(definition.exit).toEqual({ x: 320, y: 0, width: 64, height: 128 });
    expect(definition.playerSpawn).toEqual({ x: 0, y: 64 });
    expect(definition.hazards).toEqual([{ x: 128, y: 128, width: 64, height: 64 }]);
  });
});
