/**
 * Data-only definition tables for the vertical shooter: enemy variants,
 * weapons, and power-ups. Definitions never contain functions — behavior
 * lives as methods on VerticalShooterGameLogic dispatching on these records
 * (cheap on Roku, unlike closure tables).
 */

export interface VerticalShooterEnemyVariantDef {
  id: number;
  maxHealth: number;
  pointValue: number;
}

export const VERTICAL_SHOOTER_ENEMY_VARIANTS: VerticalShooterEnemyVariantDef[] = [
  { id: 0, maxHealth: 10, pointValue: 100 },
  { id: 1, maxHealth: 15, pointValue: 200 },
  { id: 2, maxHealth: 25, pointValue: 500 },
  { id: 3, maxHealth: 20, pointValue: 200 },
];

export function getVerticalShooterEnemyVariant(variant: number): VerticalShooterEnemyVariantDef {
  return VERTICAL_SHOOTER_ENEMY_VARIANTS[variant] ?? VERTICAL_SHOOTER_ENEMY_VARIANTS[VERTICAL_SHOOTER_ENEMY_VARIANTS.length - 1];
}

export interface VerticalShooterWeaponDef {
  id: string;
  projectilesPerShot: number;
  /** Horizontal velocity fanned across the shot when projectilesPerShot > 1. */
  spreadVx: number;
  velocityY: number;
  cooldownMs: number;
  damage: number;
}

export const VERTICAL_SHOOTER_BASE_WEAPON: VerticalShooterWeaponDef = {
  id: 'base',
  projectilesPerShot: 1,
  spreadVx: 220,
  velocityY: -1650,
  cooldownMs: 220,
  damage: 10,
};
