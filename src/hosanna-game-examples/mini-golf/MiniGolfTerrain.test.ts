import { describe, expect, it } from 'vitest';
import {
  MINI_GOLF_TILE_GIDS,
  MiniGolfTile,
  getMiniGolfTileDefinition,
  getMiniGolfTileFlowDirection,
  isMiniGolfFlumeTile,
  miniGolfGidToTile,
} from './MiniGolfTerrain';

const NEW_TILE_CASES: { tile: MiniGolfTile; gid: number; flowX: number; flowY: number; isFlume: boolean }[] = [
  { tile: 'ice', gid: 18, flowX: 0, flowY: 0, isFlume: false },
  { tile: 'honey', gid: 19, flowX: 0, flowY: 0, isFlume: false },
  { tile: 'road', gid: 20, flowX: 0, flowY: 0, isFlume: false },
  { tile: 'flumeN', gid: 21, flowX: 0, flowY: -1, isFlume: true },
  { tile: 'flumeS', gid: 22, flowX: 0, flowY: 1, isFlume: true },
  { tile: 'flumeE', gid: 23, flowX: 1, flowY: 0, isFlume: true },
  { tile: 'flumeW', gid: 24, flowX: -1, flowY: 0, isFlume: true },
];

describe('MiniGolfTerrain M2 tiles', () => {
  it('round-trips new gids to tile kinds', () => {
    for (let i = 0; i < NEW_TILE_CASES.length; i++) {
      const tileCase = NEW_TILE_CASES[i];
      const definition = getMiniGolfTileDefinition(tileCase.tile);
      expect(MINI_GOLF_TILE_GIDS[tileCase.tile]).toBe(tileCase.gid);
      expect(miniGolfGidToTile(tileCase.gid)).toBe(tileCase.tile);
      expect(definition.kind).toBe(tileCase.tile);
      expect(definition.gid).toBe(tileCase.gid);
    }
  });

  it('returns flow vectors only for flume tiles', () => {
    for (let i = 0; i < NEW_TILE_CASES.length; i++) {
      const tileCase = NEW_TILE_CASES[i];
      const flow = getMiniGolfTileFlowDirection(tileCase.tile);
      expect(flow.x).toBe(tileCase.flowX);
      expect(flow.y).toBe(tileCase.flowY);
      expect(isMiniGolfFlumeTile(tileCase.tile)).toBe(tileCase.isFlume);
    }
  });
});
