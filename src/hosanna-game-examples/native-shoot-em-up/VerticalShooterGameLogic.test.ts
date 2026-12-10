import { describe, expect, it } from 'vitest';
import {
  VerticalShooterGameLogic,
  type VerticalShooterEvent,
  type VerticalShooterSnapshot,
  type VerticalShooterTickInput,
} from './VerticalShooterGameLogic';
import { resolveVerticalShooterLoadout } from './VerticalShooterUpgradeDefs';

const input = (fire: boolean, shipX = 640, shipY = 2000): VerticalShooterTickInput => ({
  ships: [{ x: shipX, y: shipY, fire }],
  cameraY: 1400,
  cullMinY: -100000,
  cullMaxY: 100000,
});

function eventsOf(snapshot: VerticalShooterSnapshot, kind: VerticalShooterEvent['kind']): VerticalShooterEvent[] {
  const found: VerticalShooterEvent[] = [];
  for (let i = 0; i < snapshot.eventCount; i++) {
    if (snapshot.events[i].kind === kind) found.push({ ...snapshot.events[i] });
  }
  return found;
}

function deactivateAllProjectiles(logic: VerticalShooterGameLogic, snapshot: VerticalShooterSnapshot): void {
  for (const projectile of snapshot.projectiles) {
    if (projectile.active) logic.deactivateProjectile(projectile.index);
  }
}

function activeProjectileCount(snapshot: VerticalShooterSnapshot): number {
  let count = 0;
  for (const projectile of snapshot.projectiles) {
    if (projectile.active) count++;
  }
  return count;
}

function countShotsInOneSecond(logic: VerticalShooterGameLogic): number {
  let shots = 0;
  for (let elapsed = 0; elapsed < 1000; elapsed += 16) {
    const snapshot = logic.tick(16, input(true));
    shots += eventsOf(snapshot, 'projectileFired').length;
    deactivateAllProjectiles(logic, snapshot);
  }
  return shots;
}

/** Run the coin field until a spawned burst is fully collected onto the ship. */
function drainCoins(logic: VerticalShooterGameLogic, shipX: number, shipY: number, steps = 200): number {
  let collected = 0;
  for (let i = 0; i < steps; i++) {
    const snapshot = logic.tick(16, input(false, shipX, shipY));
    collected += eventsOf(snapshot, 'coinCollected').length;
    let anyActive = false;
    for (const coin of snapshot.coins) if (coin.active) anyActive = true;
    if (!anyActive) break;
  }
  return collected;
}

describe('VerticalShooterGameLogic', () => {
  it('fires on cooldown and moves projectiles up', () => {
    const logic = new VerticalShooterGameLogic();
    let snapshot = logic.tick(16, input(true));
    expect(eventsOf(snapshot, 'projectileFired').length).toBe(1);
    expect(snapshot.activeProjectileCount).toBe(1);
    const y0 = snapshot.projectiles[0].y;
    snapshot = logic.tick(16, input(true));
    expect(eventsOf(snapshot, 'projectileFired').length).toBe(0);
    expect(snapshot.projectiles[0].y).toBeLessThan(y0);
  });

  it('damages, destroys, scores, and respawns enemies', () => {
    const logic = new VerticalShooterGameLogic();
    logic.addEnemy(600, 1500, 0); // variant 0: 10 hp, 100 points
    logic.tick(16, input(true));
    expect(logic.applyProjectileEnemyDamage(0, 0)).toBe(true);
    let snapshot = logic.getSnapshot();
    const destroyed = eventsOf(snapshot, 'enemyDestroyed');
    expect(destroyed.length).toBe(1);
    expect(destroyed[0].points).toBe(100);
    expect(snapshot.score).toBe(100);
    expect(snapshot.enemies[0].isDestroyed).toBe(true);
    expect(snapshot.projectiles[0].active).toBe(false);
    let respawned = false;
    for (let elapsed = 0; elapsed < 3000 && !respawned; elapsed += 100) {
      snapshot = logic.tick(100, input(false));
      respawned = eventsOf(snapshot, 'enemyRespawned').length > 0;
    }
    expect(respawned).toBe(true);
    expect(snapshot.enemies[0].isDestroyed).toBe(false);
    expect(snapshot.enemies[0].health).toBe(10);
  });

  it('awards hit points without destroying tougher enemies', () => {
    const logic = new VerticalShooterGameLogic();
    logic.addEnemy(600, 1500, 2); // variant 2: 25 hp
    logic.tick(16, input(true));
    expect(logic.applyProjectileEnemyDamage(0, 0)).toBe(true);
    const snapshot = logic.getSnapshot();
    expect(eventsOf(snapshot, 'enemyHit').length).toBe(1);
    expect(snapshot.score).toBe(20);
    expect(snapshot.enemies[0].health).toBe(15);
    expect(snapshot.enemies[0].isDestroyed).toBe(false);
  });

  it('reports stale hits on already-destroyed enemies', () => {
    const logic = new VerticalShooterGameLogic();
    logic.addEnemy(600, 1500, 0);
    logic.forceDestroyEnemy(0);
    logic.tick(16, input(true));
    expect(logic.applyProjectileEnemyDamage(0, 0)).toBe(false);
    expect(logic.getSnapshot().score).toBe(0);
  });

  it('stacks run power-up levels and clamps at the 20-level cap', () => {
    const logic = new VerticalShooterGameLogic();
    expect(logic.collectRunPowerUp(0, 0)).toBe(1);
    expect(logic.collectRunPowerUp(0, 0)).toBe(2);
    expect(logic.getSnapshot().ships[0].runLevels[0]).toBe(2);
    expect(logic.getSnapshot().activeWeaponId).toBe('boosted');
    // Climbs all the way to the 20-level cap, then clamps there.
    let level = 2;
    for (let i = 0; i < 30; i++) level = logic.collectRunPowerUp(0, 0);
    expect(level).toBe(20);
    expect(logic.getSnapshot().ships[0].runLevels[0]).toBe(20);
  });

  it('rapid-fire run levels improve cadence and respect the shop cooldown floor', () => {
    const base = new VerticalShooterGameLogic();
    const boosted = new VerticalShooterGameLogic();
    boosted.collectRunPowerUp(0, 0);
    boosted.collectRunPowerUp(0, 0);
    boosted.collectRunPowerUp(0, 0);
    expect(countShotsInOneSecond(boosted)).toBeGreaterThan(countShotsInOneSecond(base));

    const maxedCannons = new VerticalShooterGameLogic();
    maxedCannons.setShipLoadout(0, resolveVerticalShooterLoadout({ bullets: 4 }));
    maxedCannons.collectRunPowerUp(0, 0);
    maxedCannons.collectRunPowerUp(0, 0);
    maxedCannons.collectRunPowerUp(0, 0);
    const snapshot = maxedCannons.tick(16, input(true));
    expect(eventsOf(snapshot, 'projectileFired').length).toBe(1);
    expect(snapshot.ships[0].shootCooldownMs).toBe(80);
  });

  it('triple-shot run levels compose with shop cannons and cap at five shots', () => {
    const logic = new VerticalShooterGameLogic();
    logic.setShipLoadout(0, resolveVerticalShooterLoadout({ bullets: 4 }));
    logic.collectRunPowerUp(0, 2);
    logic.collectRunPowerUp(0, 2);
    logic.collectRunPowerUp(0, 2);
    const snapshot = logic.tick(16, input(true));
    expect(eventsOf(snapshot, 'projectileFired').length).toBe(1);
    expect(activeProjectileCount(snapshot)).toBe(5);
  });

  it('speed run levels raise runSpeedScale and reset to stock', () => {
    const logic = new VerticalShooterGameLogic();
    expect(logic.getSnapshot().ships[0].runSpeedScale).toBe(1);
    logic.collectRunPowerUp(0, 1);
    const level1Scale = logic.getSnapshot().ships[0].runSpeedScale;
    logic.collectRunPowerUp(0, 1);
    expect(level1Scale).toBeGreaterThan(1);
    expect(logic.getSnapshot().ships[0].runSpeedScale).toBeGreaterThan(level1Scale);
    logic.reset();
    expect(logic.getSnapshot().ships[0].runSpeedScale).toBe(1);
    expect(logic.getSnapshot().ships[0].runLevels[1]).toBe(0);
  });

  it('rocket run levels grant ammo and increase observable missile damage', () => {
    const base = new VerticalShooterGameLogic();
    base.addEnemy(600, 1200, 2, 50);
    let baseHit = false;
    for (let elapsed = 0; elapsed < 3000 && !baseHit; elapsed += 16) {
      const snapshot = base.tick(16, input(false, 600, 2000));
      baseHit = eventsOf(snapshot, 'enemyHit').length > 0;
    }
    expect(baseHit).toBe(true);
    expect(base.getSnapshot().enemies[0].isDestroyed).toBe(false);

    const boosted = new VerticalShooterGameLogic();
    const beforeAmmo = boosted.getSnapshot().ships[0].missileAmmo;
    expect(boosted.collectRunPowerUp(0, 3)).toBe(1);
    expect(boosted.getSnapshot().ships[0].missileAmmo).toBe(beforeAmmo + 2);
    boosted.collectRunPowerUp(0, 3);
    boosted.collectRunPowerUp(0, 3);
    boosted.addEnemy(600, 1200, 2, 50);
    let destroyed = false;
    for (let elapsed = 0; elapsed < 3000 && !destroyed; elapsed += 16) {
      const snapshot = boosted.tick(16, input(false, 600, 2000));
      destroyed = eventsOf(snapshot, 'enemyDestroyed').length > 0;
    }
    expect(destroyed).toBe(true);
  });

  it('laser run levels increase DPS and extend beam duration', () => {
    const base = new VerticalShooterGameLogic();
    base.addEnemy(600, 1500, 2);
    expect(base.activateShipLaser(0)).toBe(true);
    let baseKillMs = 0;
    for (; baseKillMs < 2000; baseKillMs += 16) {
      const snapshot = base.tick(16, input(false, 600, 2000));
      if (eventsOf(snapshot, 'enemyDestroyed').length > 0) break;
    }

    const boosted = new VerticalShooterGameLogic();
    boosted.collectRunPowerUp(0, 4);
    boosted.collectRunPowerUp(0, 4);
    boosted.collectRunPowerUp(0, 4);
    boosted.addEnemy(600, 1500, 2);
    expect(boosted.activateShipLaser(0)).toBe(true);
    expect(boosted.getSnapshot().ships[0].laserRemainingMs).toBe(resolveVerticalShooterLoadout({}).laserDurationMs + 800);
    let boostedKillMs = 0;
    for (; boostedKillMs < 2000; boostedKillMs += 16) {
      const snapshot = boosted.tick(16, input(false, 600, 2000));
      if (eventsOf(snapshot, 'enemyDestroyed').length > 0) break;
    }
    expect(boostedKillMs).toBeLessThan(baseKillMs);
  });

  it('projectiles hit solid terrain and emit tile-hit events', () => {
    const logic = new VerticalShooterGameLogic();
    logic.setTerrain({ isSolidTile: (_x, tileY) => tileY <= 10 });
    let sawTileHit = false;
    for (let elapsed = 0; elapsed < 1600 && !sawTileHit; elapsed += 16) {
      const snapshot = logic.tick(16, { ships: [{ x: 640, y: 2000, fire: true }], cameraY: 0, cullMinY: -100000, cullMaxY: 100000 });
      sawTileHit = eventsOf(snapshot, 'projectileTileHit').length > 0;
    }
    expect(sawTileHit).toBe(true);
  });

  it('bursts coins on destroy that home onto the ship and bank as run coins', () => {
    const logic = new VerticalShooterGameLogic();
    logic.addEnemy(600, 1500, 0); // variant 0 drops 2 coins x 5
    logic.tick(16, input(false, 600, 1500));
    logic.applyProjectileEnemyDamage(0, 0); // manual kill (no projectile needed)
    // Coins spawned into the field; drive updates with the ship at the drop point.
    let coinsActive = false;
    for (const coin of logic.getSnapshot().coins) if (coin.active) coinsActive = true;
    expect(coinsActive).toBe(true);
    const collected = drainCoins(logic, 600, 1500);
    expect(collected).toBeGreaterThan(0);
    expect(logic.getRunCoins()).toBe(10); // 2 x 5
  });

  it('collectRunCoins returns and zeroes banked coins (transactional)', () => {
    const logic = new VerticalShooterGameLogic();
    logic.setShipLoadout(0, resolveVerticalShooterLoadout({ bullets: 4 })); // 20 dmg one-shots variant 1
    logic.addEnemy(600, 1500, 1); // 4 coins x 5 = 20
    logic.tick(16, input(true, 600, 1500));
    logic.applyProjectileEnemyDamage(0, 0);
    drainCoins(logic, 600, 1500);
    expect(logic.getRunCoins()).toBe(20);
    expect(logic.collectRunCoins()).toBe(20);
    expect(logic.collectRunCoins()).toBe(0); // second call banks nothing
  });

  it('grants and spends laser charges to damage enemies above the ship', () => {
    const logic = new VerticalShooterGameLogic();
    logic.addEnemy(600, 1500, 2); // 25 hp, above the ship at y=2000
    expect(logic.activateShipLaser(0)).toBe(true); // stock ship has 1 charge
    expect(logic.activateShipLaser(0)).toBe(false); // beam already active, none left
    let destroyed = false;
    for (let elapsed = 0; elapsed < 2000 && !destroyed; elapsed += 16) {
      const snapshot = logic.tick(16, input(false, 600, 2000));
      if (eventsOf(snapshot, 'enemyDestroyed').length > 0) destroyed = true;
    }
    expect(destroyed).toBe(true);
    // Laser kills still drop coins (shared damage path); collect them by
    // moving the ship onto the drop point.
    drainCoins(logic, 600, 1500);
    expect(logic.getRunCoins()).toBeGreaterThan(0);
  });

  it('auto-launches homing missiles that consume ammo and kill via the shared path', () => {
    const logic = new VerticalShooterGameLogic();
    logic.addEnemy(600, 1200, 0); // in the forward missile window above the ship
    const before = logic.getSnapshot().ships[0].missileAmmo;
    expect(before).toBeGreaterThan(0);
    let fired = false;
    let killed = false;
    for (let elapsed = 0; elapsed < 3000 && !killed; elapsed += 16) {
      const snapshot = logic.tick(16, input(false, 600, 2000));
      if (eventsOf(snapshot, 'missileFired').length > 0) fired = true;
      if (eventsOf(snapshot, 'enemyDestroyed').length > 0) killed = true;
    }
    expect(fired).toBe(true);
    expect(killed).toBe(true);
    expect(logic.getSnapshot().ships[0].missileAmmo).toBeLessThan(before);
  });

  it('level pickups collect into run levels and emit precomputed labels', () => {
    const logic = new VerticalShooterGameLogic();
    logic.addPickupAt(0, 600, 2000); // pickup def 0 = rapidFire, at the ship
    // Proximity collect on the first tick with the ship on top of it.
    let pickup: VerticalShooterEvent | undefined;
    for (let i = 0; i < 5 && pickup === undefined; i++) {
      const snapshot = logic.tick(16, input(false, 600, 2000));
      pickup = eventsOf(snapshot, 'pickupCollected')[0];
    }
    expect(pickup?.token).toBe('RAPID FIRE LV 1');
    expect(logic.getSnapshot().ships[0].runLevels[0]).toBe(1);
  });

  it('applies a resolved loadout: more health, stronger cannons, per-ship', () => {
    const logic = new VerticalShooterGameLogic();
    const loadout = resolveVerticalShooterLoadout({ strength: 4, bullets: 4 });
    logic.setShipLoadout(0, loadout);
    const ship = logic.getSnapshot().ships[0];
    expect(ship.maxHealth).toBe(250);
    expect(ship.health).toBe(250);
    // Cannons lvl 4: damage 20 -> one shot kills a 15hp variant-1 enemy.
    logic.addEnemy(600, 1500, 1);
    logic.tick(16, input(true, 600, 2000));
    logic.applyProjectileEnemyDamage(0, 0);
    expect(logic.getSnapshot().enemies[0].isDestroyed).toBe(true);
  });

  it('marks the ship destroyed when health reaches zero', () => {
    const logic = new VerticalShooterGameLogic();
    logic.damageShip(9999);
    const snapshot = logic.tick(16, input(false));
    expect(snapshot.ships[0].alive).toBe(false);
    expect(snapshot.shipHealth).toBe(0);
  });

  it('reset restores health, score, coins, enemies, weapon, run levels, ammo, and charges', () => {
    const logic = new VerticalShooterGameLogic();
    const loadout = resolveVerticalShooterLoadout({});
    logic.addEnemy(600, 1500, 0);
    logic.tick(16, input(true));
    logic.applyProjectileEnemyDamage(0, 0);
    logic.damageShip(30);
    logic.collectRunPowerUp(0, 0);
    logic.collectRunPowerUp(0, 3);
    logic.collectRunPowerUp(0, 4);
    logic.reset();
    const snapshot = logic.getSnapshot();
    expect(snapshot.score).toBe(0);
    expect(snapshot.runCoins).toBe(0);
    expect(snapshot.ships[0].health).toBe(snapshot.ships[0].maxHealth);
    expect(snapshot.ships[0].alive).toBe(true);
    expect(snapshot.activeWeaponId).toBe('base');
    expect(snapshot.ships[0].runLevels).toEqual([0, 0, 0, 0, 0]);
    expect(snapshot.ships[0].missileAmmo).toBe(loadout.missileStartAmmo);
    expect(snapshot.ships[0].laserCharges).toBe(loadout.laserStartCharges);
    expect(snapshot.enemies[0].isDestroyed).toBe(false);
    expect(snapshot.activeProjectileCount).toBe(0);
  });
});
