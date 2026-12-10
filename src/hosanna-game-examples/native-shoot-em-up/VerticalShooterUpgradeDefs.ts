/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
/**
 * Game-side economy data for the vertical shooter: upgrade-track definitions
 * (fed to the engine Hs2dUpgradeCatalog), the per-level stat tables, the flat
 * loadout resolver, and the pickup/coin-drop tables. All records are
 * numeric/string only; behaviour dispatches over these in the logic core, per
 * the Roku covenant.
 */
import type { Hs2dUpgradeTrackDef } from '@hs-src/hosanna-game/economy';

export type VerticalShooterUpgradeId = 'strength' | 'speed' | 'bullets' | 'missiles' | 'lasers' | 'magnet';

export const VERTICAL_SHOOTER_GAME_ID = 'native-shoot-em-up';
export const VERTICAL_SHOOTER_DEFAULT_SHIP_ID = 'default';

export const VERTICAL_SHOOTER_UPGRADE_TRACKS: Hs2dUpgradeTrackDef[] = [
  { id: 'strength', name: 'Hull', description: 'Reinforced hull - more health per run', maxLevel: 4, costs: [80, 180, 360, 700] },
  { id: 'speed', name: 'Engines', description: 'Faster ship handling', maxLevel: 4, costs: [70, 160, 320, 640] },
  { id: 'bullets', name: 'Cannons', description: 'Stronger, faster main guns', maxLevel: 4, costs: [100, 220, 450, 900] },
  { id: 'missiles', name: 'Missiles', description: 'Homing missiles - ammo drops in the level', maxLevel: 4, costs: [120, 260, 520, 1000] },
  { id: 'lasers', name: 'Lasers', description: 'FFWD beam - charges drop in the level', maxLevel: 4, costs: [140, 300, 600, 1150] },
  { id: 'magnet', name: 'Coin Magnet', description: 'Pulls coins in from further away', maxLevel: 4, costs: [60, 140, 280, 560] },
];

// Per-level stat tables, index = owned level (0 = stock ship).
const STRENGTH_MAX_HEALTH = [100, 130, 165, 205, 250];
const SPEED_SCALE = [1, 1.12, 1.24, 1.38, 1.55];
const BULLET_DAMAGE = [10, 12, 14, 17, 20];
const BULLET_PER_SHOT = [1, 1, 2, 2, 3];
const BULLET_COOLDOWN_MS = [220, 205, 190, 175, 160];
const MISSILE_DAMAGE = [30, 40, 52, 66, 82];
const MISSILE_SALVO = [1, 1, 2, 2, 3];
const MISSILE_COOLDOWN_MS = [1400, 1250, 1100, 950, 800];
const MISSILE_START_AMMO = [2, 3, 4, 6, 8];
const LASER_DPS = [90, 120, 155, 195, 240];
const LASER_DURATION_MS = [1500, 1750, 2000, 2250, 2500];
const LASER_START_CHARGES = [1, 1, 2, 2, 3];
const MAGNET_RADIUS = [150, 230, 320, 420, 530];
const MAGNET_PULL_SPEED = [520, 640, 780, 940, 1120];

/** Flat numeric ship stats resolved from owned upgrade levels. */
export interface VerticalShooterShipLoadout {
  maxHealth: number;
  speedScale: number;
  bulletDamage: number;
  bulletsPerShot: number;
  bulletCooldownMs: number;
  missileDamage: number;
  missileSalvo: number;
  missileCooldownMs: number;
  missileStartAmmo: number;
  laserDamagePerSecond: number;
  laserDurationMs: number;
  laserStartCharges: number;
  magnetRadius: number;
  magnetPullSpeed: number;
}

function levelOf(levels: Record<string, number>, id: VerticalShooterUpgradeId, max: number): number {
  const value = levels[id];
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.min(max, Math.floor(value));
}

export function createStockVerticalShooterLoadout(): VerticalShooterShipLoadout {
  return resolveVerticalShooterLoadout({});
}

/** Fold owned upgrade levels into a flat loadout the logic core consumes. */
export function resolveVerticalShooterLoadout(levels: Record<string, number>): VerticalShooterShipLoadout {
  const strength = levelOf(levels, 'strength', 4);
  const speed = levelOf(levels, 'speed', 4);
  const bullets = levelOf(levels, 'bullets', 4);
  const missiles = levelOf(levels, 'missiles', 4);
  const lasers = levelOf(levels, 'lasers', 4);
  const magnet = levelOf(levels, 'magnet', 4);
  return {
    maxHealth: STRENGTH_MAX_HEALTH[strength],
    speedScale: SPEED_SCALE[speed],
    bulletDamage: BULLET_DAMAGE[bullets],
    bulletsPerShot: BULLET_PER_SHOT[bullets],
    bulletCooldownMs: BULLET_COOLDOWN_MS[bullets],
    missileDamage: MISSILE_DAMAGE[missiles],
    missileSalvo: MISSILE_SALVO[missiles],
    missileCooldownMs: MISSILE_COOLDOWN_MS[missiles],
    missileStartAmmo: MISSILE_START_AMMO[missiles],
    laserDamagePerSecond: LASER_DPS[lasers],
    laserDurationMs: LASER_DURATION_MS[lasers],
    laserStartCharges: LASER_START_CHARGES[lasers],
    magnetRadius: MAGNET_RADIUS[magnet],
    magnetPullSpeed: MAGNET_PULL_SPEED[magnet],
  };
}

export type VerticalShooterRunPowerUpKind = 'rapidFire' | 'speed' | 'tripleShot' | 'rocket' | 'laser';
export const VERTICAL_SHOOTER_RUN_MAX_LEVEL = 20;
export const VERTICAL_SHOOTER_RUN_TRACK_COUNT = 5;
// index = run level 0..VERTICAL_SHOOTER_RUN_MAX_LEVEL (21 entries). Levels 0-3
// are unchanged from the original 3-level tuning; 4-20 continue each curve
// monotonically in the beneficial direction (the run tests assert that at every
// level). Data tables, not conditionals, per the Roku covenant.
const RUN_RAPID_COOLDOWN_SCALE = [1, 0.75, 0.55, 0.4, 0.3825, 0.365, 0.3475, 0.33, 0.3125, 0.295, 0.2775, 0.26, 0.2425, 0.225, 0.2075, 0.19, 0.1725, 0.155, 0.1375, 0.12, 0.1025];
const RUN_SPEED_SCALE = [1, 1.12, 1.24, 1.36, 1.44, 1.52, 1.6, 1.68, 1.76, 1.84, 1.92, 2, 2.08, 2.16, 2.24, 2.32, 2.4, 2.48, 2.56, 2.64, 2.72];
const RUN_TRIPLE_SHOT_BONUS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
const RUN_ROCKET_DAMAGE_SCALE = [1, 1.3, 1.6, 2, 2.3, 2.6, 2.9, 3.2, 3.5, 3.8, 4.1, 4.4, 4.7, 5, 5.3, 5.6, 5.9, 6.2, 6.5, 6.8, 7.1];
const RUN_ROCKET_SALVO_BONUS = [0, 0, 1, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 5, 5, 5];
const RUN_ROCKET_COOLDOWN_SCALE = [1, 0.85, 0.7, 0.6, 0.58, 0.56, 0.54, 0.52, 0.5, 0.48, 0.46, 0.44, 0.42, 0.4, 0.38, 0.36, 0.34, 0.32, 0.3, 0.28, 0.26];
const RUN_LASER_DPS_SCALE = [1, 1.35, 1.75, 2.2, 2.5, 2.8, 3.1, 3.4, 3.7, 4, 4.3, 4.6, 4.9, 5.2, 5.5, 5.8, 6.1, 6.4, 6.7, 7, 7.3];
const RUN_LASER_DURATION_BONUS_MS = [0, 250, 500, 800, 1050, 1300, 1550, 1800, 2050, 2300, 2550, 2800, 3050, 3300, 3550, 3800, 4050, 4300, 4550, 4800, 5050];
export const RUN_ROCKET_AMMO_PER_PICKUP = 2;
export const RUN_LASER_CHARGES_PER_PICKUP = 1;

/** Flat numeric stats resolved from a ship's run power-up levels. */
export interface VerticalShooterRunStats {
  bulletCooldownScale: number;
  bulletsPerShotBonus: number;
  runSpeedScale: number;
  missileDamageScale: number;
  missileSalvoBonus: number;
  missileCooldownScale: number;
  laserDpsScale: number;
  laserDurationBonusMs: number;
}

export function createVerticalShooterRunStats(): VerticalShooterRunStats {
  return {
    bulletCooldownScale: RUN_RAPID_COOLDOWN_SCALE[0],
    bulletsPerShotBonus: RUN_TRIPLE_SHOT_BONUS[0],
    runSpeedScale: RUN_SPEED_SCALE[0],
    missileDamageScale: RUN_ROCKET_DAMAGE_SCALE[0],
    missileSalvoBonus: RUN_ROCKET_SALVO_BONUS[0],
    missileCooldownScale: RUN_ROCKET_COOLDOWN_SCALE[0],
    laserDpsScale: RUN_LASER_DPS_SCALE[0],
    laserDurationBonusMs: RUN_LASER_DURATION_BONUS_MS[0],
  };
}

/** Fills `out` in place (zero-alloc) from levels[kindIndex 0..4], clamped. */
export function resolveVerticalShooterRunStats(levels: readonly number[], out: VerticalShooterRunStats): void {
  const rapid = clampRunLevel(levels[0]);
  const speed = clampRunLevel(levels[1]);
  const tripleShot = clampRunLevel(levels[2]);
  const rocket = clampRunLevel(levels[3]);
  const laser = clampRunLevel(levels[4]);
  out.bulletCooldownScale = RUN_RAPID_COOLDOWN_SCALE[rapid];
  out.bulletsPerShotBonus = RUN_TRIPLE_SHOT_BONUS[tripleShot];
  out.runSpeedScale = RUN_SPEED_SCALE[speed];
  out.missileDamageScale = RUN_ROCKET_DAMAGE_SCALE[rocket];
  out.missileSalvoBonus = RUN_ROCKET_SALVO_BONUS[rocket];
  out.missileCooldownScale = RUN_ROCKET_COOLDOWN_SCALE[rocket];
  out.laserDpsScale = RUN_LASER_DPS_SCALE[laser];
  out.laserDurationBonusMs = RUN_LASER_DURATION_BONUS_MS[laser];
}

function clampRunLevel(level: number): number {
  if (typeof level !== 'number' || !Number.isFinite(level) || level < 0) {
    return 0;
  }
  return Math.min(VERTICAL_SHOOTER_RUN_MAX_LEVEL, Math.floor(level));
}

// Per-track name; the level suffix is appended so all 20 levels share one row
// (a 5x21 literal grid would be pure noise). Built only on pickup collection,
// never per frame, so the concatenation is off the hot path.
const RUN_POWERUP_NAMES = ['RAPID FIRE', 'SPEED', 'TRIPLE SHOT', 'ROCKETS', 'LASER'];

export function getVerticalShooterRunLabel(kindIndex: number, level: number): string {
  const safeKindIndex = typeof kindIndex === 'number' && Number.isFinite(kindIndex) ? Math.max(0, Math.min(VERTICAL_SHOOTER_RUN_TRACK_COUNT - 1, Math.floor(kindIndex))) : 0;
  const safeLevel = typeof level === 'number' && Number.isFinite(level) ? Math.max(1, Math.min(VERTICAL_SHOOTER_RUN_MAX_LEVEL, Math.floor(level))) : 1;
  return RUN_POWERUP_NAMES[safeKindIndex] + ' LV ' + safeLevel;
}

export type VerticalShooterPickupKind = VerticalShooterRunPowerUpKind;

export interface VerticalShooterPickupDef {
  kind: VerticalShooterPickupKind;
  dropWeight: number;
  frameId: string;
}

// ARRAY ORDER IS LOAD-BEARING: index = kindIndex carried through the
// collectible field, snapshot, and HUD.
export const VERTICAL_SHOOTER_PICKUP_DEFS: VerticalShooterPickupDef[] = [
  { kind: 'rapidFire', dropWeight: 3, frameId: 'pickup-rapid' },
  { kind: 'speed', dropWeight: 3, frameId: 'pickup-speed' },
  { kind: 'tripleShot', dropWeight: 2, frameId: 'pickup-triple' },
  { kind: 'rocket', dropWeight: 4, frameId: 'pickup-missile' },
  { kind: 'laser', dropWeight: 3, frameId: 'pickup-laser' },
];

export const VERTICAL_SHOOTER_NO_DROP_WEIGHT = 20;

export function getVerticalShooterPickupDef(kindIndex: number): VerticalShooterPickupDef {
  return VERTICAL_SHOOTER_PICKUP_DEFS[kindIndex] ?? VERTICAL_SHOOTER_PICKUP_DEFS[0];
}

/** Coin-burst shape per enemy variant: count x value; big coins for the tank. */
export interface VerticalShooterCoinDropDef {
  coinCount: number;
  coinValue: number;
  /** kindIndex for the coin (0 normal, 1 big) — drives the atlas frame. */
  coinKind: number;
}

export const VERTICAL_SHOOTER_COIN_DROPS: VerticalShooterCoinDropDef[] = [
  { coinCount: 2, coinValue: 5, coinKind: 0 },
  { coinCount: 4, coinValue: 5, coinKind: 0 },
  { coinCount: 5, coinValue: 10, coinKind: 1 },
  { coinCount: 4, coinValue: 5, coinKind: 0 },
];

export function getVerticalShooterCoinDrop(variant: number): VerticalShooterCoinDropDef {
  return VERTICAL_SHOOTER_COIN_DROPS[variant] ?? VERTICAL_SHOOTER_COIN_DROPS[0];
}

export const VERTICAL_SHOOTER_COIN_KIND_NORMAL = 0;
export const VERTICAL_SHOOTER_COIN_KIND_BIG = 1;
