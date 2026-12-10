/**
 * Vertical shooter simulation core: per-ship weapons/health/ammo, projectiles,
 * homing missiles, an FFWD laser, enemy damage/respawn, a coin economy with
 * magnet attraction, and level/enemy pickups. Pure logic — no sprites,
 * particles, audio, or asset loading. The scene feeds per-ship input into
 * tick(), reads the reused snapshot, and translates the capped event buffer
 * into particles, SFX, camera shake, floating text, and coin banking.
 *
 * Ship state lives in a fixed array (one ship today, N-ready): weapons, health,
 * ammo, and the coin collector are all per-ship, so multi-ship / 2P is
 * additive. Coins and pickups ride the engine Hs2dCollectibleField (magnet
 * attraction toward the nearest ship); drops roll the engine Hs2dDropTable.
 *
 * Collision detection stays in the scene (Hs2dCollisionBridge); the scene
 * reports hits via applyProjectileEnemyDamage(). Damage/score/coin-burst all
 * funnel through applyDamageToEnemy() so bullets, missiles, and the laser share
 * one path. Terrain queries go through the VerticalShooterTerrain interface.
 */
import { Hs2dLcg } from '@hs-src/hosanna-game/core';
import {
  Hs2dCollectibleField,
  Hs2dDropTable,
  type Hs2dCollectibleState,
  type Hs2dCollectorState,
  type Hs2dDropEntry,
} from '@hs-src/hosanna-game/economy';
import {
  VERTICAL_SHOOTER_BASE_WEAPON,
  getVerticalShooterEnemyVariant,
  type VerticalShooterWeaponDef,
} from './VerticalShooterDefs';
import { VerticalShooterWaveDirector, type VerticalShooterWaveHost } from './VerticalShooterWaveDirector';
import type { VerticalShooterWaveDef, VerticalShooterWaveScheduleEntry } from './VerticalShooterWaveDefs';
import type { VerticalShooterWaveEnemyState, VerticalShooterWaveMoverContext } from './VerticalShooterWaveMovers';
import {
  RUN_LASER_CHARGES_PER_PICKUP,
  RUN_ROCKET_AMMO_PER_PICKUP,
  createStockVerticalShooterLoadout,
  createVerticalShooterRunStats,
  getVerticalShooterCoinDrop,
  getVerticalShooterRunLabel,
  resolveVerticalShooterRunStats,
  VERTICAL_SHOOTER_NO_DROP_WEIGHT,
  VERTICAL_SHOOTER_PICKUP_DEFS,
  VERTICAL_SHOOTER_RUN_MAX_LEVEL,
  VERTICAL_SHOOTER_RUN_TRACK_COUNT,
  type VerticalShooterRunStats,
  type VerticalShooterShipLoadout,
} from './VerticalShooterUpgradeDefs';

export interface VerticalShooterTerrain {
  isSolidTile(tileX: number, tileY: number): boolean;
}

export interface VerticalShooterEnemyState {
  worldX: number;
  worldY: number;
  variant: number;
  health: number;
  maxHealth: number;
  isDestroyed: boolean;
  respawnMs: number;
}

export interface VerticalShooterProjectileState {
  index: number;
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ageMs: number;
  ownerShipIndex: number;
}

export interface VerticalShooterMissileState {
  index: number;
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetEnemyIndex: number;
  targetIsWave: boolean;
  ownerShipIndex: number;
  ageMs: number;
}

/** Public per-ship view exposed on the snapshot. */
export interface VerticalShooterShipState {
  index: number;
  entityId: string;
  x: number;
  y: number;
  health: number;
  maxHealth: number;
  alive: boolean;
  shootCooldownMs: number;
  missileCooldownMs: number;
  missileAmmo: number;
  laserCharges: number;
  laserRemainingMs: number;
  activeWeaponId: string;
  runLevels: readonly number[];
  runSpeedScale: number;
}

interface MutableShip extends VerticalShooterShipState {
  loadout: VerticalShooterShipLoadout;
  runLevels: number[];
  runStats: VerticalShooterRunStats;
  effectiveMissileDamage: number;
  effectiveMissileSalvo: number;
  effectiveMissileCooldownMs: number;
  effectiveLaserDps: number;
  effectiveLaserDurationMs: number;
  activeWeapon: VerticalShooterWeaponDef;
  collector: Hs2dCollectorState;
}

export interface VerticalShooterShipInput {
  x: number;
  y: number;
  fire: boolean;
}

export interface VerticalShooterTickInput {
  ships: readonly VerticalShooterShipInput[];
  cameraY: number;
  /** World-Y band outside which coins/pickups despawn (scroller cull). */
  cullMinY: number;
  cullMaxY: number;
}

export type VerticalShooterEventKind =
  | 'projectileFired'
  | 'projectileTileHit'
  | 'enemyHit'
  | 'enemyDestroyed'
  | 'enemyRespawned'
  | 'coinCollected'
  | 'pickupCollected'
  | 'missileFired'
  | 'laserStarted'
  | 'laserEnded'
  | 'shipDestroyed'
  | 'waveEnemyHit'
  | 'waveEnemyDestroyed'
  | 'waveCleared';

export interface VerticalShooterEvent {
  kind: VerticalShooterEventKind;
  /** Enemy/projectile/pickup index depending on kind; -1 when not applicable. */
  index: number;
  x: number;
  y: number;
  points: number;
  /** Ship that caused/received the event; -1 when not applicable. */
  shipIndex: number;
  /** Pickup label or coin amount as text; '' otherwise. */
  token: string;
}

export interface VerticalShooterSnapshot {
  ships: readonly VerticalShooterShipState[];
  enemies: readonly VerticalShooterEnemyState[];
  waveEnemies: readonly VerticalShooterWaveEnemyState[];
  projectiles: readonly VerticalShooterProjectileState[];
  missiles: readonly VerticalShooterMissileState[];
  coins: readonly Hs2dCollectibleState[];
  pickups: readonly Hs2dCollectibleState[];
  activeProjectileCount: number;
  score: number;
  runCoins: number;
  /** Convenience mirrors of ship 0 for the HUD. */
  shipHealth: number;
  activeWeaponId: string;
  events: readonly VerticalShooterEvent[];
  eventCount: number;
}

export const VERTICAL_SHOOTER_PROJECTILE_CAPACITY = 12 * 2;
export const VERTICAL_SHOOTER_MISSILE_CAPACITY = 8;
export const VERTICAL_SHOOTER_COIN_CAPACITY = 48;
export const VERTICAL_SHOOTER_PICKUP_CAPACITY = 12;

const PROJECTILE_MAX_LIFETIME_MS = 1600;
const PROJECTILE_CULL_MARGIN = 160;
const ENEMY_RESPAWN_MS = 2600;
const ENEMY_HIT_SCORE = 20;
const SHIP_NOSE_OFFSET_Y = -76;
const TILE_SIZE = 128;
const EVENT_CAPACITY = 32;
const COLLECT_RADIUS = 50;
const COIN_SCATTER_MIN = 90;
const COIN_SCATTER_MAX = 220;
const COIN_DRAG_PER_SECOND = 2.4;
const COIN_MAX_LIFETIME_MS = 9000;
// Homing missile tuning.
const MISSILE_SPEED_CAP = 1300;
const MISSILE_LAUNCH_SPEED = 520;
const MISSILE_ACCEL = 2800;
const MISSILE_LIFETIME_MS = 3000;
const MISSILE_HIT_RADIUS = 48;
const MISSILE_TARGET_MIN_DY = -1400;
const MISSILE_TARGET_MAX_DY = -100;
const MISSILE_TARGET_MAX_DX = 600;
// Laser beam column half-width in world px.
const LASER_HALF_WIDTH = 70;
// Enemy art footprint is ~76px (see scripts/rescale-shooter-enemies.mjs), so
// hit radius ~40 (80px) lets bullets connect on the wings; ram ~48 matches
// ship-center-to-enemy-center contact.
const WAVE_ENEMY_HIT_RADIUS = 40;
const WAVE_ENEMY_RAM_RADIUS = 48;
const WAVE_ENEMY_RAM_DAMAGE = 15;

export class VerticalShooterGameLogic implements VerticalShooterWaveHost {
  private readonly ships: MutableShip[] = [];
  private readonly enemies: VerticalShooterEnemyState[] = [];
  private readonly projectiles: VerticalShooterProjectileState[] = [];
  private readonly missiles: VerticalShooterMissileState[] = [];
  private readonly events: VerticalShooterEvent[] = [];
  private eventCount = 0;
  private score = 0;
  private runCoins = 0;
  private terrain: VerticalShooterTerrain | undefined;
  private readonly lcg = new Hs2dLcg(0x51ed270b);
  private readonly coinField: Hs2dCollectibleField;
  private readonly pickupField: Hs2dCollectibleField;
  private readonly dropTable: Hs2dDropTable;
  private readonly collectors: Hs2dCollectorState[] = [];
  private readonly waveDirector = new VerticalShooterWaveDirector(this);
  private readonly waveMoverCtx: VerticalShooterWaveMoverContext = { cameraY: 0, viewWorldHeight: 720, worldWidth: 0, shipX: 0, shipY: 0 };
  private readonly snapshot: VerticalShooterSnapshot;
  private scratchTargetIsWave = false;

  constructor(shipCount = 1) {
    for (let i = 0; i < VERTICAL_SHOOTER_PROJECTILE_CAPACITY; i++) {
      this.projectiles.push({ index: i, active: false, x: 0, y: 0, vx: 0, vy: 0, ageMs: 0, ownerShipIndex: 0 });
    }
    for (let i = 0; i < VERTICAL_SHOOTER_MISSILE_CAPACITY; i++) {
      this.missiles.push({ index: i, active: false, x: 0, y: 0, vx: 0, vy: 0, targetEnemyIndex: -1, targetIsWave: false, ownerShipIndex: 0, ageMs: 0 });
    }
    for (let i = 0; i < EVENT_CAPACITY; i++) {
      this.events.push({ kind: 'projectileFired', index: -1, x: 0, y: 0, points: 0, shipIndex: -1, token: '' });
    }
    const dropEntries: Hs2dDropEntry[] = [];
    for (let i = 0; i < VERTICAL_SHOOTER_PICKUP_DEFS.length; i++) {
      dropEntries.push({ token: VERTICAL_SHOOTER_PICKUP_DEFS[i].kind, weight: VERTICAL_SHOOTER_PICKUP_DEFS[i].dropWeight });
    }
    this.dropTable = new Hs2dDropTable(dropEntries, VERTICAL_SHOOTER_NO_DROP_WEIGHT);
    this.coinField = new Hs2dCollectibleField(
      { capacity: VERTICAL_SHOOTER_COIN_CAPACITY, eventCapacity: 16, maxLifetimeMs: COIN_MAX_LIFETIME_MS, driftVy: 0, dragPerSecond: COIN_DRAG_PER_SECOND, seed: 0 },
      this.lcg,
    );
    // Pickups magnet toward the ship exactly like coins: each is spawned as a
    // one-item attracted burst at rest (see spawnAttractedPickup), so the field
    // uses the same zero drift + drag as the coin field. maxLifetimeMs 0 keeps
    // un-magneted level pickups around until the scroll band culls them.
    this.pickupField = new Hs2dCollectibleField(
      { capacity: VERTICAL_SHOOTER_PICKUP_CAPACITY, eventCapacity: 8, maxLifetimeMs: 0, driftVy: 0, dragPerSecond: COIN_DRAG_PER_SECOND, seed: 0 },
      this.lcg,
    );
    for (let i = 0; i < Math.max(1, shipCount); i++) {
      this.ships.push(this.createShip(i));
      this.collectors.push(this.ships[i].collector);
    }
    this.snapshot = {
      ships: this.ships,
      enemies: this.enemies,
      waveEnemies: this.waveDirector.enemies,
      projectiles: this.projectiles,
      missiles: this.missiles,
      coins: this.coinField.getCollectibles(),
      pickups: this.pickupField.getCollectibles(),
      activeProjectileCount: 0,
      score: 0,
      runCoins: 0,
      shipHealth: this.ships[0].health,
      activeWeaponId: this.ships[0].activeWeaponId,
      events: this.events,
      eventCount: 0,
    };
  }

  setTerrain(terrain: VerticalShooterTerrain): void {
    this.terrain = terrain;
  }

  registerWaveSchedule(schedule: readonly VerticalShooterWaveScheduleEntry[], worldWidth: number, viewWorldHeight: number, scrollStartCameraY: number, playInsetX = 0): void {
    this.waveDirector.configure(worldWidth, viewWorldHeight, scrollStartCameraY, playInsetX);
    this.waveDirector.setSchedule(schedule);
    this.waveMoverCtx.worldWidth = worldWidth;
    this.waveMoverCtx.viewWorldHeight = viewWorldHeight;
  }

  getShipCount(): number {
    return this.ships.length;
  }

  addEnemy(worldX: number, worldY: number, variant: number, maxHealth?: number): void {
    const health = maxHealth ?? getVerticalShooterEnemyVariant(variant).maxHealth;
    this.enemies.push({ worldX, worldY, variant, health, maxHealth: health, isDestroyed: false, respawnMs: 0 });
  }

  /** Apply resolved upgrade stats to a ship and refill health/ammo/charges. */
  setShipLoadout(shipIndex: number, loadout: VerticalShooterShipLoadout): void {
    const ship = this.ships[shipIndex];
    if (!ship) {
      return;
    }
    ship.loadout = loadout;
    this.refillShip(ship);
    this.resolveShipWeapon(ship);
  }

  tick(deltaMs: number, input: VerticalShooterTickInput): VerticalShooterSnapshot {
    this.eventCount = 0;
    for (let i = 0; i < this.ships.length; i++) {
      const ship = this.ships[i];
      const shipInput = input.ships[i];
      if (shipInput) {
        ship.x = shipInput.x;
        ship.y = shipInput.y;
      }
      ship.collector.x = ship.x;
      ship.collector.y = ship.y;
      this.updateShipLaser(ship, deltaMs);
    }
    this.updateEnemies(deltaMs);
    const waveCtx = this.waveMoverCtx;
    const leadShip = this.ships[0];
    waveCtx.cameraY = input.cameraY;
    waveCtx.shipX = leadShip.x;
    waveCtx.shipY = leadShip.y;
    this.waveDirector.update(deltaMs, waveCtx);
    this.checkProjectileWaveEnemyHits();
    this.checkShipWaveEnemyRams();
    for (let i = 0; i < this.ships.length; i++) {
      const ship = this.ships[i];
      const shipInput = input.ships[i];
      ship.shootCooldownMs = Math.max(0, ship.shootCooldownMs - deltaMs);
      ship.missileCooldownMs = Math.max(0, ship.missileCooldownMs - deltaMs);
      if (ship.alive && shipInput && shipInput.fire && ship.shootCooldownMs <= 0) {
        this.fireWeapon(ship);
      }
      if (ship.alive) {
        this.tryLaunchMissiles(ship);
      }
    }
    this.updateProjectiles(deltaMs, input.cameraY);
    this.updateMissiles(deltaMs);
    this.coinField.update(deltaMs, this.collectors, this.ships.length, input.cullMinY, input.cullMaxY);
    this.collectCoins();
    this.pickupField.update(deltaMs, this.collectors, this.ships.length, input.cullMinY, input.cullMaxY);
    this.collectPickups();
    return this.updateSnapshot();
  }

  getSnapshot(): VerticalShooterSnapshot {
    return this.updateSnapshot();
  }

  /**
   * Scene collision bridge reports a projectile↔enemy overlap. Returns false
   * when the target was already gone (the scene hides the stale collision
   * sprite); the projectile is consumed either way.
   */
  applyProjectileEnemyDamage(projectileIndex: number, enemyIndex: number): boolean {
    const projectile = this.projectiles[projectileIndex];
    const enemy = this.enemies[enemyIndex];
    if (projectile) {
      projectile.active = false;
    }
    if (!enemy || enemy.isDestroyed) {
      return false;
    }
    const shipIndex = projectile ? projectile.ownerShipIndex : 0;
    const damage = this.ships[shipIndex] ? this.ships[shipIndex].activeWeapon.damage : VERTICAL_SHOOTER_BASE_WEAPON.damage;
    const hitX = projectile ? projectile.x : enemy.worldX;
    const hitY = projectile ? projectile.y : enemy.worldY;
    this.applyDamageToEnemy(enemyIndex, damage, hitX, hitY, shipIndex, true);
    return true;
  }

  private checkProjectileWaveEnemyHits(): void {
    const radiusSq = WAVE_ENEMY_HIT_RADIUS * WAVE_ENEMY_HIT_RADIUS;
    const waveEnemies = this.waveDirector.enemies;
    for (let p = 0; p < this.projectiles.length; p++) {
      const projectile = this.projectiles[p];
      if (!projectile.active) continue;
      for (let i = 0; i < waveEnemies.length; i++) {
        const enemy = waveEnemies[i];
        if (!enemy.active) continue;
        const dx = enemy.worldX - projectile.x;
        const dy = enemy.worldY - projectile.y;
        if (dx * dx + dy * dy > radiusSq) continue;
        projectile.active = false;
        const shipIndex = projectile.ownerShipIndex;
        const damage = this.ships[shipIndex] ? this.ships[shipIndex].activeWeapon.damage : VERTICAL_SHOOTER_BASE_WEAPON.damage;
        this.applyDamageToWaveEnemy(i, damage, projectile.x, projectile.y, shipIndex, true);
        break;
      }
    }
  }

  private checkShipWaveEnemyRams(): void {
    const radiusSq = WAVE_ENEMY_RAM_RADIUS * WAVE_ENEMY_RAM_RADIUS;
    const waveEnemies = this.waveDirector.enemies;
    for (let s = 0; s < this.ships.length; s++) {
      const ship = this.ships[s];
      if (!ship.alive) continue;
      for (let i = 0; i < waveEnemies.length; i++) {
        const enemy = waveEnemies[i];
        if (!enemy.active) continue;
        const dx = enemy.worldX - ship.x;
        const dy = enemy.worldY - ship.y;
        if (dx * dx + dy * dy > radiusSq) continue;
        this.damageShipAt(ship.index, WAVE_ENEMY_RAM_DAMAGE);
        enemy.health = 0;
        this.waveDirector.notifyEnemyKilled(i);
      }
    }
  }

  /** Consume a projectile without applying damage (debug/disabled paths). */
  deactivateProjectile(projectileIndex: number): void {
    const projectile = this.projectiles[projectileIndex];
    if (projectile) {
      projectile.active = false;
    }
  }

  /** Contact kill without score or drops (ship rammed the enemy). */
  forceDestroyEnemy(enemyIndex: number): void {
    const enemy = this.enemies[enemyIndex];
    if (!enemy || enemy.isDestroyed) return;
    enemy.isDestroyed = true;
    enemy.respawnMs = ENEMY_RESPAWN_MS;
    enemy.health = 0;
  }

  damageShip(amount: number): void {
    this.damageShipAt(0, amount);
  }

  damageShipAt(shipIndex: number, amount: number): void {
    const ship = this.ships[shipIndex];
    if (!ship || !ship.alive) {
      return;
    }
    ship.health = Math.max(0, ship.health - amount);
    if (ship.health <= 0) {
      ship.alive = false;
      this.pushEvent('shipDestroyed', shipIndex, ship.x, ship.y, 0, shipIndex, '');
    }
  }

  /** Fire the FFWD laser for a ship; consumes a charge. False when none banked. */
  activateShipLaser(shipIndex: number): boolean {
    const ship = this.ships[shipIndex];
    if (!ship || !ship.alive || ship.laserCharges <= 0 || ship.laserRemainingMs > 0) {
      return false;
    }
    ship.laserCharges--;
    ship.laserRemainingMs = ship.effectiveLaserDurationMs;
    this.pushEvent('laserStarted', shipIndex, ship.x, ship.y, 0, shipIndex, '');
    return true;
  }

  /** Collect one leveled run power-up; returns the ship's new level for that
   * track. Rocket/laser pickups grant ammo/charges even when already maxed. */
  collectRunPowerUp(shipIndex: number, kindIndex: number): number {
    const ship = this.ships[shipIndex];
    if (!ship) {
      return 0;
    }
    let safeKindIndex = 0;
    if (typeof kindIndex === 'number' && Number.isFinite(kindIndex)) {
      safeKindIndex = Math.max(0, Math.min(VERTICAL_SHOOTER_RUN_TRACK_COUNT - 1, Math.floor(kindIndex)));
    }
    const level = Math.min(VERTICAL_SHOOTER_RUN_MAX_LEVEL, ship.runLevels[safeKindIndex] + 1);
    ship.runLevels[safeKindIndex] = level;
    if (safeKindIndex === 3) {
      ship.missileAmmo += RUN_ROCKET_AMMO_PER_PICKUP;
    } else if (safeKindIndex === 4) {
      ship.laserCharges += RUN_LASER_CHARGES_PER_PICKUP;
    }
    this.resolveShipWeapon(ship);
    return level;
  }

  /** Grant missile ammo directly (level pickup or debug). */
  addMissileAmmo(shipIndex: number, amount: number): void {
    const ship = this.ships[shipIndex];
    if (ship) ship.missileAmmo += amount;
  }

  /** Grant laser charges directly (level pickup or debug). */
  addLaserCharges(shipIndex: number, amount: number): void {
    const ship = this.ships[shipIndex];
    if (ship) ship.laserCharges += amount;
  }

  /** Return-and-zero coins banked this run (transactional; safe to over-call). */
  collectRunCoins(): number {
    const coins = this.runCoins;
    this.runCoins = 0;
    return coins;
  }

  getRunCoins(): number {
    return this.runCoins;
  }

  /** Place a magnet-attracted pickup at a world position (level authoring / drops). */
  addPickupAt(kindIndex: number, worldX: number, worldY: number): void {
    this.spawnAttractedPickup(kindIndex, worldX, worldY);
  }

  /** Spawn a pickup that homes onto the ship like a coin: a one-item burst with
   * zero scatter drops it at rest, so the field's magnet/drag pull it in. */
  private spawnAttractedPickup(kindIndex: number, worldX: number, worldY: number): void {
    this.pickupField.spawnBurst(kindIndex, 1, 0, worldX, worldY, 0, 0);
  }

  /** Scatter level pickups across the world, skipping solid tiles. */
  scatterLevelPickups(worldWidth: number, worldHeight: number, count: number, seed: number): void {
    const scatter = new Hs2dLcg(seed);
    const sidePad = TILE_SIZE * 2;
    const topPad = TILE_SIZE * 3;
    let placed = 0;
    let attempts = 0;
    while (placed < count && attempts < count * 8) {
      attempts++;
      const x = scatter.nextRange(sidePad, Math.max(sidePad + 1, worldWidth - sidePad));
      const y = scatter.nextRange(topPad, Math.max(topPad + 1, worldHeight - topPad));
      if (this.terrain && this.terrain.isSolidTile(Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE))) {
        continue;
      }
      const kindIndex = scatter.nextInt(0, VERTICAL_SHOOTER_PICKUP_DEFS.length);
      this.spawnAttractedPickup(kindIndex, x, y);
      placed++;
    }
  }

  reset(): void {
    this.score = 0;
    this.runCoins = 0;
    this.eventCount = 0;
    for (let i = 0; i < this.ships.length; i++) {
      const ship = this.ships[i];
      ship.alive = true;
      ship.shootCooldownMs = 0;
      ship.missileCooldownMs = 0;
      ship.laserRemainingMs = 0;
      this.refillShip(ship);
      this.resolveShipWeapon(ship);
    }
    for (const enemy of this.enemies) {
      enemy.isDestroyed = false;
      enemy.respawnMs = 0;
      enemy.health = enemy.maxHealth;
    }
    for (const projectile of this.projectiles) {
      projectile.active = false;
    }
    for (const missile of this.missiles) {
      missile.active = false;
      missile.targetIsWave = false;
    }
    this.waveDirector.reset();
    this.coinField.clear();
    this.pickupField.clear();
    this.updateSnapshot();
  }

  private createShip(index: number): MutableShip {
    const loadout = createStockVerticalShooterLoadout();
    const ship: MutableShip = {
      index,
      entityId: index === 0 ? 'default' : 'ship-' + index,
      x: 0,
      y: 0,
      health: loadout.maxHealth,
      maxHealth: loadout.maxHealth,
      alive: true,
      shootCooldownMs: 0,
      missileCooldownMs: 0,
      missileAmmo: loadout.missileStartAmmo,
      laserCharges: loadout.laserStartCharges,
      laserRemainingMs: 0,
      activeWeaponId: VERTICAL_SHOOTER_BASE_WEAPON.id,
      runLevels: [0, 0, 0, 0, 0],
      runSpeedScale: 1,
      loadout,
      runStats: createVerticalShooterRunStats(),
      effectiveMissileDamage: loadout.missileDamage,
      effectiveMissileSalvo: loadout.missileSalvo,
      effectiveMissileCooldownMs: loadout.missileCooldownMs,
      effectiveLaserDps: loadout.laserDamagePerSecond,
      effectiveLaserDurationMs: loadout.laserDurationMs,
      activeWeapon: { ...VERTICAL_SHOOTER_BASE_WEAPON },
      collector: { x: 0, y: 0, magnetRadius: loadout.magnetRadius, magnetPullSpeed: loadout.magnetPullSpeed, collectRadius: COLLECT_RADIUS },
    };
    this.resolveShipWeapon(ship);
    return ship;
  }

  private refillShip(ship: MutableShip): void {
    for (let i = 0; i < VERTICAL_SHOOTER_RUN_TRACK_COUNT; i++) {
      ship.runLevels[i] = 0;
    }
    ship.maxHealth = ship.loadout.maxHealth;
    ship.health = ship.loadout.maxHealth;
    ship.missileAmmo = ship.loadout.missileStartAmmo;
    ship.laserCharges = ship.loadout.laserStartCharges;
    ship.collector.magnetRadius = ship.loadout.magnetRadius;
    ship.collector.magnetPullSpeed = ship.loadout.magnetPullSpeed;
  }

  private resolveShipWeapon(ship: MutableShip): void {
    const weapon = ship.activeWeapon;
    resolveVerticalShooterRunStats(ship.runLevels, ship.runStats);
    weapon.id = this.hasRunPowerUp(ship) ? 'boosted' : VERTICAL_SHOOTER_BASE_WEAPON.id;
    weapon.projectilesPerShot = Math.min(5, ship.loadout.bulletsPerShot + ship.runStats.bulletsPerShotBonus);
    weapon.spreadVx = VERTICAL_SHOOTER_BASE_WEAPON.spreadVx;
    weapon.velocityY = VERTICAL_SHOOTER_BASE_WEAPON.velocityY;
    weapon.cooldownMs = Math.max(80, ship.loadout.bulletCooldownMs * ship.runStats.bulletCooldownScale);
    weapon.damage = ship.loadout.bulletDamage;
    ship.runSpeedScale = ship.runStats.runSpeedScale;
    ship.effectiveMissileDamage = ship.loadout.missileDamage * ship.runStats.missileDamageScale;
    ship.effectiveMissileSalvo = ship.loadout.missileSalvo + ship.runStats.missileSalvoBonus;
    ship.effectiveMissileCooldownMs = ship.loadout.missileCooldownMs * ship.runStats.missileCooldownScale;
    ship.effectiveLaserDps = ship.loadout.laserDamagePerSecond * ship.runStats.laserDpsScale;
    ship.effectiveLaserDurationMs = ship.loadout.laserDurationMs + ship.runStats.laserDurationBonusMs;
    ship.activeWeaponId = weapon.id;
  }

  private hasRunPowerUp(ship: MutableShip): boolean {
    for (let i = 0; i < VERTICAL_SHOOTER_RUN_TRACK_COUNT; i++) {
      if (ship.runLevels[i] > 0) {
        return true;
      }
    }
    return false;
  }

  private fireWeapon(ship: MutableShip): void {
    const weapon = ship.activeWeapon;
    const count = weapon.projectilesPerShot;
    let firedIndex = -1;
    for (let shot = 0; shot < count; shot++) {
      const projectile = this.activateProjectile();
      if (!projectile) break;
      projectile.x = ship.x;
      projectile.y = ship.y + SHIP_NOSE_OFFSET_Y;
      const fan = count > 1 ? shot - (count - 1) / 2 : 0;
      projectile.vx = fan * weapon.spreadVx;
      projectile.vy = weapon.velocityY;
      projectile.ageMs = 0;
      projectile.ownerShipIndex = ship.index;
      firedIndex = projectile.index;
    }
    if (firedIndex >= 0) {
      this.pushEvent('projectileFired', firedIndex, ship.x, ship.y + SHIP_NOSE_OFFSET_Y, 0, ship.index, '');
    }
    ship.shootCooldownMs = weapon.cooldownMs;
  }

  private activateProjectile(): VerticalShooterProjectileState | undefined {
    for (let i = 0; i < this.projectiles.length; i++) {
      if (!this.projectiles[i].active) {
        this.projectiles[i].active = true;
        return this.projectiles[i];
      }
    }
    return undefined;
  }

  private updateProjectiles(deltaMs: number, cameraY: number): void {
    const terrain = this.terrain;
    for (let i = 0; i < this.projectiles.length; i++) {
      const projectile = this.projectiles[i];
      if (!projectile.active) continue;
      projectile.ageMs += deltaMs;
      projectile.x += projectile.vx * deltaMs / 1000;
      projectile.y += projectile.vy * deltaMs / 1000;
      if (projectile.y < cameraY - PROJECTILE_CULL_MARGIN || projectile.ageMs > PROJECTILE_MAX_LIFETIME_MS) {
        projectile.active = false;
        continue;
      }
      if (terrain) {
        const tileX = Math.floor(projectile.x / TILE_SIZE);
        const tileY = Math.floor(projectile.y / TILE_SIZE);
        if (terrain.isSolidTile(tileX, tileY)) {
          this.pushEvent('projectileTileHit', projectile.index, projectile.x, projectile.y, 0, projectile.ownerShipIndex, '');
          projectile.active = false;
        }
      }
    }
  }

  private tryLaunchMissiles(ship: MutableShip): void {
    if (ship.missileAmmo <= 0 || ship.missileCooldownMs > 0) {
      return;
    }
    const target = this.findMissileTarget(ship);
    if (target < 0) {
      return;
    }
    const salvo = Math.max(1, ship.effectiveMissileSalvo);
    let launched = 0;
    for (let s = 0; s < salvo; s++) {
      const missile = this.activateMissile();
      if (!missile) break;
      // Fan the salvo slightly so multiple missiles are visible leaving the ship.
      const fan = salvo > 1 ? (s - (salvo - 1) / 2) : 0;
      missile.x = ship.x + fan * 22;
      missile.y = ship.y + SHIP_NOSE_OFFSET_Y;
      missile.vx = fan * 120;
      missile.vy = -MISSILE_LAUNCH_SPEED;
      missile.targetEnemyIndex = target;
      missile.targetIsWave = this.scratchTargetIsWave;
      missile.ownerShipIndex = ship.index;
      missile.ageMs = 0;
      launched++;
    }
    if (launched > 0) {
      ship.missileAmmo = Math.max(0, ship.missileAmmo - 1); // one ammo per salvo
      ship.missileCooldownMs = ship.effectiveMissileCooldownMs;
      this.pushEvent('missileFired', ship.index, ship.x, ship.y + SHIP_NOSE_OFFSET_Y, launched, ship.index, '');
    }
  }

  private findMissileTarget(ship: MutableShip): number {
    let best = -1;
    let bestDistanceSq = Number.MAX_VALUE;
    this.scratchTargetIsWave = false;
    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i];
      if (enemy.isDestroyed) continue;
      const dx = enemy.worldX - ship.x;
      const dy = enemy.worldY - ship.y;
      if (dy > MISSILE_TARGET_MAX_DY || dy < MISSILE_TARGET_MIN_DY) continue;
      if (Math.abs(dx) > MISSILE_TARGET_MAX_DX) continue;
      const distanceSq = dx * dx + dy * dy;
      if (distanceSq < bestDistanceSq) {
        bestDistanceSq = distanceSq;
        best = i;
      }
    }
    const waveEnemies = this.waveDirector.enemies;
    for (let i = 0; i < waveEnemies.length; i++) {
      const enemy = waveEnemies[i];
      if (!enemy.active) continue;
      const dx = enemy.worldX - ship.x;
      const dy = enemy.worldY - ship.y;
      if (dy > MISSILE_TARGET_MAX_DY || dy < MISSILE_TARGET_MIN_DY) continue;
      if (Math.abs(dx) > MISSILE_TARGET_MAX_DX) continue;
      const distanceSq = dx * dx + dy * dy;
      if (distanceSq < bestDistanceSq) {
        bestDistanceSq = distanceSq;
        best = i;
        this.scratchTargetIsWave = true;
      }
    }
    return best;
  }

  private activateMissile(): VerticalShooterMissileState | undefined {
    for (let i = 0; i < this.missiles.length; i++) {
      if (!this.missiles[i].active) {
        this.missiles[i].active = true;
        this.missiles[i].targetIsWave = false;
        return this.missiles[i];
      }
    }
    return undefined;
  }

  private updateMissiles(deltaMs: number): void {
    const dt = deltaMs / 1000;
    for (let i = 0; i < this.missiles.length; i++) {
      const missile = this.missiles[i];
      if (!missile.active) continue;
      missile.ageMs += deltaMs;
      if (missile.ageMs > MISSILE_LIFETIME_MS) {
        missile.active = false;
        continue;
      }
      let targetLive = false;
      let targetX = 0;
      let targetY = 0;
      if (missile.targetIsWave) {
        const waveEnemy = this.waveDirector.enemies[missile.targetEnemyIndex];
        if (waveEnemy && waveEnemy.active) {
          targetLive = true;
          targetX = waveEnemy.worldX;
          targetY = waveEnemy.worldY;
        }
      } else {
        const enemy = this.enemies[missile.targetEnemyIndex];
        if (enemy && !enemy.isDestroyed) {
          targetLive = true;
          targetX = enemy.worldX;
          targetY = enemy.worldY;
        }
      }
      if (!targetLive) {
        missile.targetEnemyIndex = this.findNearestLiveEnemy(missile.x, missile.y);
        missile.targetIsWave = this.scratchTargetIsWave;
        if (missile.targetIsWave) {
          const waveEnemy = this.waveDirector.enemies[missile.targetEnemyIndex];
          if (waveEnemy && waveEnemy.active) {
            targetLive = true;
            targetX = waveEnemy.worldX;
            targetY = waveEnemy.worldY;
          }
        } else {
          const enemy = this.enemies[missile.targetEnemyIndex];
          if (enemy && !enemy.isDestroyed) {
            targetLive = true;
            targetX = enemy.worldX;
            targetY = enemy.worldY;
          }
        }
      }
      if (targetLive) {
        const dx = targetX - missile.x;
        const dy = targetY - missile.y;
        const distance = Math.sqrt(dx * dx + dy * dy) || 1;
        missile.vx += (dx / distance) * MISSILE_ACCEL * dt;
        missile.vy += (dy / distance) * MISSILE_ACCEL * dt;
        const speed = Math.sqrt(missile.vx * missile.vx + missile.vy * missile.vy);
        if (speed > MISSILE_SPEED_CAP) {
          missile.vx = (missile.vx / speed) * MISSILE_SPEED_CAP;
          missile.vy = (missile.vy / speed) * MISSILE_SPEED_CAP;
        }
      }
      missile.x += missile.vx * dt;
      missile.y += missile.vy * dt;
      const targetIndex = missile.targetEnemyIndex;
      if (missile.targetIsWave) {
        const target = this.waveDirector.enemies[targetIndex];
        if (target && target.active) {
          const dx = target.worldX - missile.x;
          const dy = target.worldY - missile.y;
          if (dx * dx + dy * dy <= MISSILE_HIT_RADIUS * MISSILE_HIT_RADIUS) {
            this.applyDamageToWaveEnemy(targetIndex, this.ships[missile.ownerShipIndex] ? this.ships[missile.ownerShipIndex].effectiveMissileDamage : 30, missile.x, missile.y, missile.ownerShipIndex, true);
            missile.active = false;
          }
        }
      } else {
        const target = this.enemies[targetIndex];
        if (target && !target.isDestroyed) {
          const dx = target.worldX - missile.x;
          const dy = target.worldY - missile.y;
          if (dx * dx + dy * dy <= MISSILE_HIT_RADIUS * MISSILE_HIT_RADIUS) {
            this.applyDamageToEnemy(targetIndex, this.ships[missile.ownerShipIndex] ? this.ships[missile.ownerShipIndex].effectiveMissileDamage : 30, missile.x, missile.y, missile.ownerShipIndex, true);
            missile.active = false;
          }
        }
      }
    }
  }

  private findNearestLiveEnemy(x: number, y: number): number {
    let best = -1;
    let bestDistanceSq = Number.MAX_VALUE;
    this.scratchTargetIsWave = false;
    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i];
      if (enemy.isDestroyed) continue;
      const dx = enemy.worldX - x;
      const dy = enemy.worldY - y;
      const distanceSq = dx * dx + dy * dy;
      if (distanceSq < bestDistanceSq) {
        bestDistanceSq = distanceSq;
        best = i;
      }
    }
    const waveEnemies = this.waveDirector.enemies;
    for (let i = 0; i < waveEnemies.length; i++) {
      const enemy = waveEnemies[i];
      if (!enemy.active) continue;
      const dx = enemy.worldX - x;
      const dy = enemy.worldY - y;
      const distanceSq = dx * dx + dy * dy;
      if (distanceSq < bestDistanceSq) {
        bestDistanceSq = distanceSq;
        best = i;
        this.scratchTargetIsWave = true;
      }
    }
    return best;
  }

  private updateShipLaser(ship: MutableShip, deltaMs: number): void {
    if (ship.laserRemainingMs <= 0) {
      return;
    }
    const damage = ship.effectiveLaserDps * deltaMs / 1000;
    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i];
      if (enemy.isDestroyed) continue;
      if (enemy.worldY >= ship.y) continue; // beam fires upward
      if (Math.abs(enemy.worldX - ship.x) > LASER_HALF_WIDTH) continue;
      this.applyDamageToEnemy(i, damage, enemy.worldX, enemy.worldY, ship.index, false);
    }
    const waveEnemies = this.waveDirector.enemies;
    for (let i = 0; i < waveEnemies.length; i++) {
      const enemy = waveEnemies[i];
      if (!enemy.active) continue;
      if (enemy.worldY >= ship.y) continue;
      if (Math.abs(enemy.worldX - ship.x) > LASER_HALF_WIDTH) continue;
      this.applyDamageToWaveEnemy(i, damage, enemy.worldX, enemy.worldY, ship.index, false);
    }
    ship.laserRemainingMs -= deltaMs;
    if (ship.laserRemainingMs <= 0) {
      ship.laserRemainingMs = 0;
      this.pushEvent('laserEnded', ship.index, ship.x, ship.y, 0, ship.index, '');
    }
  }

  /** Shared damage path: bullets/missiles/laser all funnel here so scoring,
   * coin bursts, and drops stay in one place. `emitHit` suppresses the
   * per-hit score/event for continuous sources (the laser). */
  private applyDamageToEnemy(enemyIndex: number, damage: number, hitX: number, hitY: number, shipIndex: number, emitHit: boolean): boolean {
    const enemy = this.enemies[enemyIndex];
    if (!enemy || enemy.isDestroyed) {
      return false;
    }
    enemy.health -= damage;
    if (enemy.health <= 0) {
      this.destroyEnemy(enemyIndex, shipIndex);
    } else if (emitHit) {
      this.score += ENEMY_HIT_SCORE;
      this.pushEvent('enemyHit', enemyIndex, hitX, hitY, ENEMY_HIT_SCORE, shipIndex, '');
    }
    return true;
  }

  private applyDamageToWaveEnemy(enemyIndex: number, damage: number, hitX: number, hitY: number, shipIndex: number, emitHit: boolean): boolean {
    const enemy = this.waveDirector.enemies[enemyIndex];
    if (!enemy || !enemy.active) {
      return false;
    }
    enemy.health -= damage;
    if (enemy.health <= 0) {
      const variant = getVerticalShooterEnemyVariant(enemy.variant);
      const worldX = enemy.worldX;
      const worldY = enemy.worldY;
      this.score += variant.pointValue;
      this.pushEvent('waveEnemyDestroyed', enemyIndex, worldX, worldY, variant.pointValue, shipIndex, '');
      const coinDrop = getVerticalShooterCoinDrop(enemy.variant);
      this.coinField.spawnBurst(coinDrop.coinKind, coinDrop.coinCount, coinDrop.coinValue, worldX, worldY, COIN_SCATTER_MIN, COIN_SCATTER_MAX);
      const dropIndex = this.dropTable.roll(this.lcg);
      if (dropIndex >= 0) {
        this.spawnAttractedPickup(dropIndex, worldX, worldY);
      }
      this.waveDirector.notifyEnemyKilled(enemyIndex);
    } else if (emitHit) {
      this.score += ENEMY_HIT_SCORE;
      this.pushEvent('waveEnemyHit', enemyIndex, hitX, hitY, ENEMY_HIT_SCORE, shipIndex, '');
    }
    return true;
  }

  onWaveCleared(def: VerticalShooterWaveDef, centerX: number, centerY: number): void {
    this.score += def.clearBonus;
    this.pushEvent('waveCleared', def.id, centerX, centerY, def.clearBonus, -1, '');
  }

  private destroyEnemy(enemyIndex: number, shipIndex: number): void {
    const enemy = this.enemies[enemyIndex];
    enemy.isDestroyed = true;
    enemy.respawnMs = ENEMY_RESPAWN_MS;
    enemy.health = 0;
    const variant = getVerticalShooterEnemyVariant(enemy.variant);
    this.score += variant.pointValue;
    this.pushEvent('enemyDestroyed', enemyIndex, enemy.worldX, enemy.worldY, variant.pointValue, shipIndex, '');
    const coinDrop = getVerticalShooterCoinDrop(enemy.variant);
    this.coinField.spawnBurst(coinDrop.coinKind, coinDrop.coinCount, coinDrop.coinValue, enemy.worldX, enemy.worldY, COIN_SCATTER_MIN, COIN_SCATTER_MAX);
    const dropIndex = this.dropTable.roll(this.lcg);
    if (dropIndex >= 0) {
      this.spawnAttractedPickup(dropIndex, enemy.worldX, enemy.worldY);
    }
  }

  private updateEnemies(deltaMs: number): void {
    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i];
      if (!enemy.isDestroyed) continue;
      enemy.respawnMs -= deltaMs;
      if (enemy.respawnMs <= 0) {
        enemy.isDestroyed = false;
        enemy.respawnMs = 0;
        enemy.health = enemy.maxHealth;
        this.pushEvent('enemyRespawned', i, enemy.worldX, enemy.worldY, 0, -1, '');
      }
    }
  }

  private collectCoins(): void {
    const events = this.coinField.getEvents();
    for (let i = 0; i < this.coinField.eventCount; i++) {
      const event = events[i];
      this.runCoins += event.value;
      this.pushEvent('coinCollected', -1, event.x, event.y, event.value, event.collectorIndex, '+' + event.value);
    }
  }

  private collectPickups(): void {
    const events = this.pickupField.getEvents();
    for (let i = 0; i < this.pickupField.eventCount; i++) {
      const event = events[i];
      const newLevel = this.collectRunPowerUp(event.collectorIndex, event.kindIndex);
      this.pushEvent('pickupCollected', event.kindIndex, event.x, event.y, 0, event.collectorIndex, getVerticalShooterRunLabel(event.kindIndex, newLevel));
    }
  }

  private pushEvent(kind: VerticalShooterEventKind, index: number, x: number, y: number, points: number, shipIndex: number, token: string): void {
    if (this.eventCount >= EVENT_CAPACITY) return;
    const event = this.events[this.eventCount];
    event.kind = kind;
    event.index = index;
    event.x = x;
    event.y = y;
    event.points = points;
    event.shipIndex = shipIndex;
    event.token = token;
    this.eventCount++;
  }

  private updateSnapshot(): VerticalShooterSnapshot {
    const snapshot = this.snapshot;
    let active = 0;
    for (let i = 0; i < this.projectiles.length; i++) {
      if (this.projectiles[i].active) active++;
    }
    snapshot.activeProjectileCount = active;
    snapshot.score = this.score;
    snapshot.runCoins = this.runCoins;
    snapshot.shipHealth = this.ships[0].health;
    snapshot.activeWeaponId = this.ships[0].activeWeaponId;
    snapshot.eventCount = this.eventCount;
    return snapshot;
  }
}
