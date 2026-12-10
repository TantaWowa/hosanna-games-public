import type { MiniGolfTile } from './MiniGolfTerrain';

export interface MiniGolfPoint {
  x: number;
  y: number;
}

export type MiniGolfAirBlockingMode = 'none' | 'always' | 'clearance';

export interface MiniGolfTerrainTileDefinition {
  kind: MiniGolfTile;
  gid: number;
  uri: string;
  rollFriction: number;
  landingRestitution: number;
  groundHeight: number;
  targetHeight: number;
  rampUpX: number;
  rampUpY: number;
  flowX: number;
  flowY: number;
  groundBlocking: boolean;
  airBlocking: MiniGolfAirBlockingMode;
  clearance: number;
  solid: boolean;
}

export type MiniGolfEntityType = 'coin' | 'powerup' | 'enemy' | 'gate' | 'key' | 'gem' | 'car' | 'windmill' | 'mole' | 'teleporter' | 'cannon';

export interface MiniGolfCourseEntityDefinition {
  id: string;
  type: MiniGolfEntityType;
  variant: string;
  pairId: string;
  cellX: number;
  cellY: number;
  x: number;
  y: number;
  width: number;
  height: number;
  patrolDx: number;
  patrolDy: number;
}

export interface MiniGolfCourseDefinition {
  file: string;
  name: string;
  par: number;
  width: number;
  height: number;
  tileWidth: number;
  tileHeight: number;
  tee: MiniGolfPoint;
  hole: MiniGolfPoint;
  tileGids: number[];
  tileKinds: MiniGolfTile[];
  entities: MiniGolfCourseEntityDefinition[];
}
