import { describe, expect, it } from 'vitest';
import {
  createVerticalShooterRunStats,
  createStockVerticalShooterLoadout,
  getVerticalShooterCoinDrop,
  getVerticalShooterPickupDef,
  getVerticalShooterRunLabel,
  resolveVerticalShooterRunStats,
  resolveVerticalShooterLoadout,
  VERTICAL_SHOOTER_PICKUP_DEFS,
  VERTICAL_SHOOTER_RUN_MAX_LEVEL,
  VERTICAL_SHOOTER_UPGRADE_TRACKS,
} from './VerticalShooterUpgradeDefs';

describe('VerticalShooterUpgradeDefs', () => {
  it('every track has costs matching its maxLevel', () => {
    for (const track of VERTICAL_SHOOTER_UPGRADE_TRACKS) {
      expect(track.costs.length).toBe(track.maxLevel);
      for (const cost of track.costs) expect(cost).toBeGreaterThan(0);
    }
  });

  it('stock loadout is the level-0 baseline', () => {
    const stock = createStockVerticalShooterLoadout();
    expect(stock.maxHealth).toBe(100);
    expect(stock.bulletDamage).toBe(10);
    expect(stock.bulletsPerShot).toBe(1);
    expect(stock.speedScale).toBe(1);
  });

  it('resolves higher levels to stronger stats and clamps out-of-range levels', () => {
    const maxed = resolveVerticalShooterLoadout({ strength: 4, bullets: 4, missiles: 4, lasers: 4, magnet: 4, speed: 4 });
    expect(maxed.maxHealth).toBe(250);
    expect(maxed.bulletDamage).toBe(20);
    expect(maxed.bulletsPerShot).toBe(3);
    expect(maxed.magnetRadius).toBe(530);
    // Out-of-range levels clamp to the top of the table (no undefined stats).
    const over = resolveVerticalShooterLoadout({ strength: 99, bullets: -5 });
    expect(over.maxHealth).toBe(250);
    expect(over.bulletDamage).toBe(10); // negative -> level 0
  });

  it('pickup and coin-drop lookups are total (never undefined)', () => {
    expect(VERTICAL_SHOOTER_PICKUP_DEFS.map(def => def.kind)).toEqual(['rapidFire', 'speed', 'tripleShot', 'rocket', 'laser']);
    expect(VERTICAL_SHOOTER_PICKUP_DEFS.map(def => def.frameId)).toEqual(['pickup-rapid', 'pickup-speed', 'pickup-triple', 'pickup-missile', 'pickup-laser']);
    expect(getVerticalShooterPickupDef(0).kind).toBe('rapidFire');
    expect(getVerticalShooterPickupDef(999)).toBe(VERTICAL_SHOOTER_PICKUP_DEFS[0]);
    expect(getVerticalShooterRunLabel(99, 99)).toBeTypeOf('string');
    expect(getVerticalShooterCoinDrop(2).coinKind).toBe(1); // tank drops big coins
    expect(getVerticalShooterCoinDrop(99).coinCount).toBeGreaterThan(0);
  });

  it('run-stat tables resolve four clamped levels in the beneficial direction', () => {
    const stats = createVerticalShooterRunStats();
    let previousCooldown = stats.bulletCooldownScale;
    let previousSpeed = stats.runSpeedScale;
    let previousTriple = stats.bulletsPerShotBonus;
    let previousRocketDamage = stats.missileDamageScale;
    let previousRocketCooldown = stats.missileCooldownScale;
    let previousLaserDps = stats.laserDpsScale;
    let previousLaserDuration = stats.laserDurationBonusMs;
    for (let level = 1; level <= VERTICAL_SHOOTER_RUN_MAX_LEVEL; level++) {
      resolveVerticalShooterRunStats([level, level, level, level, level], stats);
      expect(stats.bulletCooldownScale).toBeLessThan(previousCooldown);
      expect(stats.runSpeedScale).toBeGreaterThan(previousSpeed);
      expect(stats.bulletsPerShotBonus).toBeGreaterThan(previousTriple);
      expect(stats.missileDamageScale).toBeGreaterThan(previousRocketDamage);
      expect(stats.missileCooldownScale).toBeLessThanOrEqual(previousRocketCooldown);
      expect(stats.laserDpsScale).toBeGreaterThan(previousLaserDps);
      expect(stats.laserDurationBonusMs).toBeGreaterThan(previousLaserDuration);
      previousCooldown = stats.bulletCooldownScale;
      previousSpeed = stats.runSpeedScale;
      previousTriple = stats.bulletsPerShotBonus;
      previousRocketDamage = stats.missileDamageScale;
      previousRocketCooldown = stats.missileCooldownScale;
      previousLaserDps = stats.laserDpsScale;
      previousLaserDuration = stats.laserDurationBonusMs;
    }
    const clamped = createVerticalShooterRunStats();
    resolveVerticalShooterRunStats([99, 99, 99, 99, 99], clamped);
    expect(clamped).toEqual(stats);
  });
});
