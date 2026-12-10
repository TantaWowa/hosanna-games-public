export type RampageCityEnemyFireIntensity = 1 | 2 | 3;
export type RampageCityEnemySpawnPressure = 'low' | 'medium' | 'high';

export interface RampageCityBuildingDefinition {
  id: string;
  x: number;
  width: number;
  floors: number;
  columns: number;
}

export interface RampageCityLevelConfig {
  city: number;
  enemyFireIntensity: RampageCityEnemyFireIntensity;
  enemySpawnPressure: RampageCityEnemySpawnPressure;
  /**
   * Fraction of a building's damage-credit windows (side columns on the
   * middle floors) that must be smashed before it collapses. Early cities
   * fall at half, later cities take more punishment.
   */
  collapseDamageRatio: number;
  buildings: RampageCityBuildingDefinition[];
}

export interface RampageCityLevelBuilding extends RampageCityBuildingDefinition {
  y: number;
  height: number;
  damage: number;
  maxDamage: number;
  collapseProgress: number;
  isCollapsed: boolean;
  collapseMs: number;
  floorHeight: number;
  columnWidth: number;
}

export const RAMPAGE_CITY_LEVELS: RampageCityLevelConfig[] = [
  {
    city: 1,
    enemyFireIntensity: 1,
    enemySpawnPressure: 'low',
    collapseDamageRatio: 0.5,
    buildings: [
      { id: 'tower-a', x: 490, width: 180, floors: 6, columns: 3 },
      { id: 'tower-b', x: 760, width: 190, floors: 7, columns: 3 },
      { id: 'tower-c', x: 1040, width: 150, floors: 5, columns: 2 },
    ],
  },
  {
    city: 2,
    enemyFireIntensity: 1,
    enemySpawnPressure: 'high',
    collapseDamageRatio: 0.5,
    buildings: [
      { id: 'tower-a', x: 330, width: 180, floors: 6, columns: 3 },
      { id: 'tower-b', x: 590, width: 190, floors: 7, columns: 3 },
      { id: 'tower-c', x: 870, width: 150, floors: 5, columns: 2 },
      { id: 'tower-d', x: 1120, width: 200, floors: 8, columns: 3 },
    ],
  },
  {
    city: 3,
    enemyFireIntensity: 2,
    enemySpawnPressure: 'low',
    collapseDamageRatio: 0.6,
    buildings: [
      { id: 'tower-a', x: 210, width: 180, floors: 6, columns: 3 },
      { id: 'tower-b', x: 460, width: 190, floors: 10, columns: 3 },
      { id: 'tower-c', x: 740, width: 150, floors: 5, columns: 2 },
      { id: 'tower-d', x: 1010, width: 200, floors: 11, columns: 3 },
      { id: 'tower-e', x: 1330, width: 180, floors: 7, columns: 3 },
    ],
  },
  {
    city: 4,
    enemyFireIntensity: 2,
    enemySpawnPressure: 'high',
    collapseDamageRatio: 0.6,
    buildings: [
      { id: 'tower-a', x: 90, width: 180, floors: 7, columns: 3 },
      { id: 'tower-b', x: 330, width: 190, floors: 10, columns: 3 },
      { id: 'tower-c', x: 590, width: 160, floors: 6, columns: 2 },
      { id: 'tower-d', x: 850, width: 200, floors: 11, columns: 3 },
      { id: 'tower-e', x: 1130, width: 180, floors: 8, columns: 3 },
      { id: 'tower-f', x: 1390, width: 190, floors: 9, columns: 3 },
    ],
  },
  {
    city: 5,
    enemyFireIntensity: 3,
    enemySpawnPressure: 'medium',
    collapseDamageRatio: 0.8,
    buildings: [
      { id: 'tower-a', x: 90, width: 180, floors: 8, columns: 3 },
      { id: 'tower-b', x: 330, width: 190, floors: 11, columns: 3 },
      { id: 'tower-c', x: 590, width: 160, floors: 7, columns: 2 },
      { id: 'tower-d', x: 850, width: 200, floors: 12, columns: 3 },
      { id: 'tower-e', x: 1130, width: 180, floors: 9, columns: 3 },
      { id: 'tower-f', x: 1390, width: 190, floors: 10, columns: 3 },
    ],
  },
];

export function getRampageCityLevelConfig(city: number): RampageCityLevelConfig {
  return RAMPAGE_CITY_LEVELS[Math.max(0, Math.min(RAMPAGE_CITY_LEVELS.length - 1, city - 1))];
}

export function getRampageCityLevelCount(): number {
  return RAMPAGE_CITY_LEVELS.length;
}

export function createRampageCityLevelBuildings(city: number, groundY: number): RampageCityLevelBuilding[] {
  const config = getRampageCityLevelConfig(city);
  return config.buildings.map((definition) => {
    const floorHeight = 42;
    const height = definition.floors * floorHeight;
    const damageWindowCount = Math.max(1, (definition.floors - 2) * Math.min(2, definition.columns));
    return {
      ...definition,
      y: groundY - height,
      height,
      damage: 0,
      maxDamage: Math.max(1, Math.ceil(damageWindowCount * config.collapseDamageRatio)),
      collapseProgress: 0,
      isCollapsed: false,
      collapseMs: 0,
      floorHeight,
      columnWidth: definition.width / definition.columns,
    };
  });
}
