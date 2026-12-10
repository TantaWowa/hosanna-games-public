import {
  PoliceChaseCity,
  POLICE_CHASE_CITY_HEIGHT,
  POLICE_CHASE_CITY_WIDTH,
  POLICE_CHASE_TILE_SIZE,
  POLICE_CHASE_VIEWPORT_HEIGHT,
  POLICE_CHASE_VIEWPORT_WIDTH,
} from './PoliceChaseCity';
import { PoliceChaseHeat } from './PoliceChaseHeat';
import { HelicopterSnapshot, HelicopterSquadron } from './PoliceChaseHelicopters';
import { ObjectiveDirector, ObjectiveSnapshot } from './PoliceChaseObjectives';
import { PickupField, PickupSnapshot } from './PoliceChasePickups';
import { PoliceCarControlInput, PoliceCarSnapshot, PolicePursuitForce, normalizeAngle } from './PoliceChasePolice';
import { PoliceChaseTransmission } from './PoliceChaseTransmission';
import { TrafficCarSnapshot, TrafficFleet } from './PoliceChaseTraffic';
import {
  MachineGunWeapon,
  MissileWeapon,
  OilSlickWeapon,
  PoliceChaseArsenal,
  PoliceChaseFirePose,
  PoliceChaseWeapon,
  SmokeScreenWeapon,
} from './PoliceChaseWeapons';

export type PoliceChaseSound =
  | 'gun'
  | 'missile'
  | 'hit'
  | 'wreck'
  | 'bump'
  | 'crash'
  | 'pickup'
  | 'oil'
  | 'smoke'
  | 'skid'
  | 'jump'
  | 'heat'
  | 'escape'
  | 'siren'
  | 'objective'
  | 'busted'
  | 'wrecked'
  | 'shift'
  | 'garage';

export type PoliceChasePopupKind = 'score' | 'ammo' | 'repair' | 'alert';

/** One-frame popup emission (like soundEvents); the controller feeds these
 * into the Hs2dFloatingTextSystem. Allocated at event rate, never per frame. */
export interface PoliceChasePopupEvent {
  x: number;
  y: number;
  text: string;
  kind: PoliceChasePopupKind;
}

export type PoliceChasePhase = 'driving' | 'busted' | 'wrecked';

export interface PoliceChaseInputState {
  left: boolean;
  right: boolean;
  speedUp: boolean;
  speedDown: boolean;
  fire: boolean;
  weaponNext: boolean;
  weaponPrev: boolean;
  restart: boolean;
}

export interface PoliceChaseRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PoliceChasePlayerSnapshot extends PoliceChaseRect {
  angleDeg: number;
  speed: number;
  speedLevel: number;
  damage: number;
  isAirborne: boolean;
  jumpProgress: number;
  spinMs: number;
}

export interface PoliceChaseProjectileSnapshot extends PoliceChaseRect {
  id: string;
  kind: 'bullet' | 'missile';
  angleDeg: number;
  isActive: boolean;
}

export interface PoliceChaseDecalSnapshot {
  id: string;
  x: number;
  y: number;
  kind: 'oil' | 'smoke';
  remainingMs: number;
  isActive: boolean;
}

export interface PoliceChaseWeaponHudSnapshot {
  id: string;
  label: string;
  ammo: number;
}

export interface PoliceChaseSnapshot {
  width: number;
  height: number;
  worldWidth: number;
  worldHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  cameraX: number;
  cameraY: number;
  player: PoliceChasePlayerSnapshot;
  police: PoliceCarSnapshot[];
  helicopters: HelicopterSnapshot[];
  traffic: TrafficCarSnapshot[];
  projectiles: PoliceChaseProjectileSnapshot[];
  pickups: PickupSnapshot[];
  decals: PoliceChaseDecalSnapshot[];
  weapons: PoliceChaseWeaponHudSnapshot[];
  objective: ObjectiveSnapshot;
  popupEvents: PoliceChasePopupEvent[];
  weaponIndex: number;
  heatStars: number;
  bustedProgress: number;
  isPursued: boolean;
  score: number;
  elapsedMs: number;
  phase: PoliceChasePhase;
  message: string;
  soundEvents: PoliceChaseSound[];
}

interface MutableProjectile extends PoliceChaseProjectileSnapshot {
  vx: number;
  vy: number;
  remainingMs: number;
}

interface MutableDecal extends PoliceChaseDecalSnapshot {
  /** Fresh decals do not trigger until armed, so you outrun your own oil. */
  armMs: number;
}

interface PoliceChasePoint {
  x: number;
  y: number;
}

const STEP_MS = 16;
const MAX_FRAME_STEPS = 5;
const PLAYER_SIZE = 42;
const TURN_DEGREES_PER_SECOND = 190;
const PROJECTILE_POOL_SIZE = 8;
const DECAL_POOL_SIZE = 12;
const BULLET_SPEED = 880;
const BULLET_LIFETIME_MS = 520;
const MISSILE_SPEED = 720;
const MISSILE_LIFETIME_MS = 900;
const OIL_LIFETIME_MS = 9000;
const OIL_ARM_MS = 600;
const OIL_RADIUS = 40;
const SMOKE_LIFETIME_MS = 2600;
// 900ms at gear-4 speed covers ~400px — just clears the 6-tile ramp+river
// gap. Slower gears don't launch at all (transmission.canJump) so you can't
// accidentally plop into the water.
const RAMP_AIRBORNE_MS = 900;
const SPIN_OUT_MS = 1100;
const SPIN_DEGREES_PER_SECOND = 480;
const SPIN_SPEED_FACTOR = 0.35;
const BOUNCE_IMPULSE = 360;
const BOUNCE_DECAY_PER_SECOND = 3.8;
const BOUNCE_MIN_SPEED = 12;
const BOUNCE_COLLISION_COOLDOWN_MS = 320;
const BOUNCE_CLEARANCE_PIXELS = 8;
const WALL_DAMAGE = 2;
const POLICE_RAM_DAMAGE = 12;
const POLICE_RAM_COOLDOWN_MS = 700;
const TRAFFIC_CRASH_DAMAGE = 6;
const TRAFFIC_STUN_MS = 3500;
const TRAFFIC_MISSILE_STUN_MS = 8000;
// Crashing (into traffic or a wall) and shooting cars are the main heat
// drivers — bang the city up and the cops pile on.
const TRAFFIC_HEAT = 0.3;
const WALL_HEAT = 0.12;
const GUN_FIRE_HEAT = 0.04;
const MISSILE_FIRE_HEAT = 0.2;
const CASH_HEAT = 0.4;
const WRECK_HEAT = 0.6;
const WRECK_SCORE = 250;
const CASH_SCORE_PER_STAR = 200;
const WRENCH_REPAIR = 30;
const GUN_PICKUP_AMMO = 18;
const MISSILE_PICKUP_AMMO = 2;
const OIL_PICKUP_AMMO = 2;
const SMOKE_PICKUP_AMMO = 1;
const MAX_DAMAGE = 100;
const POLICE_BY_HEAT = [0, 3, 4, 6, 9, 12];
const HELIS_BY_HEAT = [0, 0, 1, 2, 3, 3];
const HELI_SIGHT_RANGE = 1100;
const HELI_DOWN_SCORE = 600;
const HELI_DOWN_HEAT = 0.8;
const LOOT_SCORE_PER_STAR = 400;
const LOOT_HEAT = 0.5;
const OBJECTIVE_HEAT = 0.5;
const POLICE_RESPAWN_BASE_MS = 6400;
const POLICE_RESPAWN_PER_HEAT_MS = 500;
const SIGHT_RANGE = 900;
const PURSUIT_LEAD_SECONDS = 0.4;
const LOS_CHECK_INTERVAL_MS = 250;
const INVESTIGATE_RADIUS = 420;
const BUSTED_RADIUS = 90;
const BUSTED_COPS_REQUIRED = 2;
const BUSTED_HOLD_MS = 1500;
const SURVIVAL_SCORE_PER_STAR = 5;
const SIREN_INTERVAL_MS = 1800;
const MESSAGE_SHORT_MS = 760;
const MESSAGE_LONG_MS = 1400;

const NO_INPUT: PoliceChaseInputState = {
  left: false,
  right: false,
  speedUp: false,
  speedDown: false,
  fire: false,
  weaponNext: false,
  weaponPrev: false,
  restart: false,
};

/**
 * Getaway City sim. Owns the player, delegates the fleets to their systems,
 * and is the single place any two systems interact (collisions, pickups,
 * heat). Implements PoliceChaseArsenal so weapons stay decoupled.
 */
export class PoliceChaseGame implements PoliceChaseArsenal {
  readonly city = new PoliceChaseCity();
  private readonly police = new PolicePursuitForce(this.city);
  private readonly helicopters = new HelicopterSquadron();
  private readonly traffic = new TrafficFleet(this.city);
  private readonly pickups = new PickupField(this.city);
  private readonly objectives = new ObjectiveDirector(this.city);
  /** Fixed weapon rack; FF/RW cycles this array, OK fires the selected slot. */
  private readonly weapons: PoliceChaseWeapon[] = [
    new MachineGunWeapon(),
    new MissileWeapon(),
    new OilSlickWeapon(),
    new SmokeScreenWeapon(),
  ];
  private weaponIndex = 0;
  private readonly projectiles: MutableProjectile[] = [];
  private readonly decals: MutableDecal[] = [];
  private readonly transmission = new PoliceChaseTransmission();
  private readonly heat = new PoliceChaseHeat();
  private player: PoliceChasePlayerSnapshot = this.createPlayer();
  /** Preallocated render-only player pose. getRenderSnapshot points at this
   * instead of mutating the fixed-step simulation player. */
  private readonly renderPlayer: PoliceChasePlayerSnapshot = { ...this.player };
  private phase: PoliceChasePhase = 'driving';
  /** A ramp only launches you when you drive onto it from off-ramp ground —
   * disarmed while you're on (or landing on) a ramp so a jump you land on top
   * of one doesn't bounce you straight back into the air. */
  private rampArmed = true;
  private losTimerMs = 0;
  private sirenTimerMs = 0;
  private bustedMs = 0;
  private scoreValue = 0;
  private survivalMs = 0;
  private elapsedMs = 0;
  private accumulatedMs = 0;
  private airborneMs = 0;
  private bounceVx = 0;
  private bounceVy = 0;
  private bounceCollisionCooldownMs = 0;
  private message = 'NO HEAT - MAKE THE DROP - OK FIRE';
  private messageUntilMs = 2200;
  private readonly soundEvents: PoliceChaseSound[] = [];
  private readonly popupEvents: PoliceChasePopupEvent[] = [];
  private readonly cameraPoint: PoliceChasePoint = { x: 0, y: 0 };
  /** Camera positions around the latest fixed simulation step. Rendering
   * interpolates between them using the accumulator remainder so 50/60 Hz
   * device frames do not expose the sim's 16 ms step cadence. */
  private previousCameraX = 0;
  private previousCameraY = 0;
  private currentCameraX = 0;
  private currentCameraY = 0;
  private previousPlayerX = 0;
  private previousPlayerY = 0;
  private previousPlayerAngleDeg = 0;
  private readonly scratchPoint: PoliceChasePoint = { x: 0, y: 0 };
  private readonly firePose: PoliceChaseFirePose = { noseX: 0, noseY: 0, rearX: 0, rearY: 0, angleDeg: 0 };
  /** Reused across ticks (zero per-frame allocation): the snapshot exposes
   * live entity pools; consumers must not hold entries across frames. */
  private readonly weaponHud: PoliceChaseWeaponHudSnapshot[] = [];
  private readonly snapshot: PoliceChaseSnapshot;
  /** Separate preallocated top-level view so rendering never rewrites the
   * simulation snapshot returned by tick(). Entity pools remain shared. */
  private readonly renderSnapshot: PoliceChaseSnapshot;

  constructor() {
    for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
      this.projectiles.push({
        id: `projectile-${i + 1}`,
        x: 0,
        y: 0,
        width: 10,
        height: 4,
        kind: 'bullet',
        angleDeg: 0,
        isActive: false,
        vx: 0,
        vy: 0,
        remainingMs: 0,
      });
    }
    for (let i = 0; i < DECAL_POOL_SIZE; i++) {
      this.decals.push({
        id: `decal-${i + 1}`,
        x: 0,
        y: 0,
        kind: 'oil',
        remainingMs: 0,
        isActive: false,
        armMs: 0,
      });
    }
    for (let i = 0; i < this.weapons.length; i++) {
      this.weaponHud.push({ id: this.weapons[i].id, label: this.weapons[i].label, ammo: 0 });
    }
    this.snapshot = {
      width: POLICE_CHASE_CITY_WIDTH,
      height: POLICE_CHASE_CITY_HEIGHT,
      worldWidth: this.city.worldWidth,
      worldHeight: this.city.worldHeight,
      viewportWidth: POLICE_CHASE_VIEWPORT_WIDTH,
      viewportHeight: POLICE_CHASE_VIEWPORT_HEIGHT,
      cameraX: 0,
      cameraY: 0,
      player: this.player,
      police: this.police.units,
      helicopters: this.helicopters.units,
      traffic: this.traffic.units,
      projectiles: this.projectiles,
      pickups: this.pickups.units,
      decals: this.decals,
      weapons: this.weaponHud,
      objective: this.objectives.snapshot,
      popupEvents: this.popupEvents,
      weaponIndex: 0,
      heatStars: 0,
      bustedProgress: 0,
      isPursued: false,
      score: 0,
      elapsedMs: 0,
      phase: 'driving',
      message: '',
      soundEvents: this.soundEvents,
    };
    this.renderSnapshot = {
      ...this.snapshot,
      player: this.renderPlayer,
    };
    this.reset();
  }

  reset(): void {
    this.transmission.reset();
    this.heat.reset();
    this.rampArmed = true;
    this.player = this.createPlayer();
    this.police.reset();
    this.helicopters.reset();
    this.traffic.reset();
    this.pickups.reset();
    this.objectives.reset();
    for (let i = 0; i < this.weapons.length; i++) {
      this.weapons[i].reset();
    }
    for (let i = 0; i < this.projectiles.length; i++) {
      this.projectiles[i].isActive = false;
    }
    for (let i = 0; i < this.decals.length; i++) {
      this.decals[i].isActive = false;
    }
    this.weaponIndex = 0;
    this.phase = 'driving';
    this.losTimerMs = 0;
    this.sirenTimerMs = 0;
    this.bustedMs = 0;
    this.scoreValue = 0;
    this.survivalMs = 0;
    this.elapsedMs = 0;
    this.accumulatedMs = 0;
    this.airborneMs = 0;
    this.bounceVx = 0;
    this.bounceVy = 0;
    this.bounceCollisionCooldownMs = 0;
    this.message = 'NO HEAT - MAKE THE DROP - OK FIRE';
    this.messageUntilMs = 2200;
    this.soundEvents.length = 0;
    const spawn = this.city.cellCenter(this.city.playerSpawnCell);
    this.police.lastKnownX = spawn.x;
    this.police.lastKnownY = spawn.y;
    this.police.hasContact = false;
    this.capturePreviousPlayer();
    this.captureCurrentCamera();
    this.previousCameraX = this.currentCameraX;
    this.previousCameraY = this.currentCameraY;
  }

  tick(
    deltaMs: number,
    input: PoliceChaseInputState = NO_INPUT,
    targetProfile = 'default',
    copInput?: PoliceCarControlInput,
  ): PoliceChaseSnapshot {
    this.soundEvents.length = 0;
    this.popupEvents.length = 0;
    if (input.restart) {
      this.reset();
      return this.createSnapshot(targetProfile);
    }
    this.accumulatedMs += Math.min(Math.max(deltaMs, 0), 80);
    let steps = 0;
    // Edge-triggered inputs must only act on the first sub-step of a frame.
    let firstStep = true;
    while (this.accumulatedMs >= STEP_MS && steps < MAX_FRAME_STEPS) {
      this.previousCameraX = this.currentCameraX;
      this.previousCameraY = this.currentCameraY;
      this.capturePreviousPlayer();
      this.step(STEP_MS / 1000, input, STEP_MS, firstStep, copInput);
      this.captureCurrentCamera();
      this.accumulatedMs -= STEP_MS;
      steps++;
      firstStep = false;
    }
    return this.createSnapshot(targetProfile);
  }

  /** Deep-copied view for tests/serialization; the render path uses the
   * reused snapshot from tick()/getRenderSnapshot() instead. */
  getSnapshot(targetProfile = 'default'): PoliceChaseSnapshot {
    const live = this.createSnapshot(targetProfile);
    return {
      ...live,
      player: { ...live.player },
      police: live.police.map((unit) => ({ ...unit })),
      helicopters: live.helicopters.map((unit) => ({ ...unit })),
      traffic: live.traffic.map((unit) => ({ ...unit })),
      projectiles: live.projectiles.map((unit) => ({ ...unit })),
      pickups: live.pickups.map((unit) => ({ ...unit })),
      decals: live.decals.map((unit) => ({ ...unit })),
      weapons: live.weapons.map((unit) => ({ ...unit })),
      objective: { ...live.objective },
      popupEvents: live.popupEvents.slice(),
      soundEvents: live.soundEvents.slice(),
    };
  }

  getRenderSnapshot(targetProfile = 'default'): PoliceChaseSnapshot {
    const simulation = this.createSnapshot(targetProfile);
    const snapshot = this.renderSnapshot;
    const interpolation = clamp(this.accumulatedMs / STEP_MS, 0, 1);
    snapshot.cameraX = this.previousCameraX + (this.currentCameraX - this.previousCameraX) * interpolation;
    snapshot.cameraY = this.previousCameraY + (this.currentCameraY - this.previousCameraY) * interpolation;
    this.populateRenderPlayer(interpolation);
    snapshot.player = this.renderPlayer;
    snapshot.weaponIndex = simulation.weaponIndex;
    snapshot.heatStars = simulation.heatStars;
    snapshot.bustedProgress = simulation.bustedProgress;
    snapshot.isPursued = simulation.isPursued;
    snapshot.score = simulation.score;
    snapshot.elapsedMs = simulation.elapsedMs;
    snapshot.phase = simulation.phase;
    snapshot.message = simulation.message;
    return snapshot;
  }

  getPlayerCop(): PoliceCarSnapshot {
    return this.police.getControlledUnit();
  }

  // ── PoliceChaseArsenal ────────────────────────────────────────────────

  spawnBullet(x: number, y: number, angleDeg: number): void {
    this.spawnProjectile(x, y, angleDeg, 'bullet', 10, 4, BULLET_SPEED, BULLET_LIFETIME_MS);
  }

  spawnMissile(x: number, y: number, angleDeg: number): void {
    this.spawnProjectile(x, y, angleDeg, 'missile', 18, 8, MISSILE_SPEED, MISSILE_LIFETIME_MS);
  }

  dropOil(x: number, y: number): void {
    const decal = this.claimDecal();
    decal.x = x;
    decal.y = y;
    decal.kind = 'oil';
    decal.remainingMs = OIL_LIFETIME_MS;
    decal.armMs = OIL_ARM_MS;
    decal.isActive = true;
  }

  deploySmoke(x: number, y: number): void {
    const decal = this.claimDecal();
    decal.x = x;
    decal.y = y;
    decal.kind = 'smoke';
    decal.remainingMs = SMOKE_LIFETIME_MS;
    decal.armMs = 0;
    decal.isActive = true;
    this.heat.deploySmoke();
  }

  // ── Simulation ────────────────────────────────────────────────────────

  private step(dt: number, input: PoliceChaseInputState, stepMs: number, firstStep: boolean, copInput?: PoliceCarControlInput): void {
    this.elapsedMs += stepMs;
    for (let i = 0; i < this.weapons.length; i++) {
      this.weapons[i].update(stepMs);
    }
    this.updateDecals(stepMs);
    if (this.phase !== 'driving') {
      return;
    }

    if (firstStep) {
      if (input.weaponNext) {
        this.cycleWeapon(1);
      } else if (input.weaponPrev) {
        this.cycleWeapon(-1);
      }
      // Up shifts up through the five gears; down shifts back through neutral
      // and into reverse. The controller repeats these while a button is held,
      // so holding down rolls you into reverse and keeps you backing up.
      if (input.speedUp && this.transmission.shiftUp()) {
        this.soundEvents.push('shift');
      }
      if (input.speedDown && this.transmission.shiftDown()) {
        this.soundEvents.push('shift');
      }
    }
    if (this.player.spinMs <= 0) {
      if (input.left) {
        this.player.angleDeg = normalizeAngle(this.player.angleDeg - TURN_DEGREES_PER_SECOND * dt);
      }
      if (input.right) {
        this.player.angleDeg = normalizeAngle(this.player.angleDeg + TURN_DEGREES_PER_SECOND * dt);
      }
    }
    if (input.fire) {
      this.fireSelectedWeapon();
    }

    this.movePlayer(dt, stepMs);
    this.updatePursuit(dt, stepMs, copInput);
    this.traffic.update(dt, stepMs);
    this.resolveTrafficCollisions();
    this.updateProjectiles(dt, stepMs);
    this.pickups.update(stepMs);
    this.collectPickups();
    this.updateObjective();
    this.applyOilDecals();
    this.updateHeat(dt);
    this.updateBusted(stepMs);
    this.updateScore(stepMs);
  }

  private updateObjective(): void {
    const player = this.player;
    const centerX = player.x + player.width / 2;
    const centerY = player.y + player.height / 2;
    if (!this.objectives.isReached(centerX, centerY)) {
      return;
    }
    const reward = this.objectives.completeAndAdvance(this.heat.stars);
    this.scoreValue += reward;
    this.addHeat(OBJECTIVE_HEAT);
    this.emitPopup(centerX, centerY, `DROP-OFF +$${reward}`, 'score');
    this.showMessage('DROP-OFF COMPLETE', MESSAGE_LONG_MS);
    this.soundEvents.push('objective');
  }

  private emitPopup(x: number, y: number, text: string, kind: PoliceChasePopupKind): void {
    this.popupEvents.push({ x, y, text, kind });
  }

  private movePlayer(dt: number, stepMs: number): void {
    const player = this.player;
    player.spinMs = Math.max(0, player.spinMs - stepMs);
    this.airborneMs = Math.max(0, this.airborneMs - stepMs);
    this.bounceCollisionCooldownMs = Math.max(0, this.bounceCollisionCooldownMs - stepMs);

    const centerNowX = player.x + player.width / 2;
    const centerNowY = player.y + player.height / 2;
    const terrainFactor = player.isAirborne ? 1 : Math.max(this.city.speedFactorAtWorld(centerNowX, centerNowY), 0.25);
    const spinFactor = player.spinMs > 0 ? SPIN_SPEED_FACTOR : 1;
    if (player.spinMs > 0) {
      player.angleDeg = normalizeAngle(player.angleDeg + SPIN_DEGREES_PER_SECOND * dt);
    }
    // Signed: reverse drives the car backward along its heading.
    const speed = this.transmission.driveSpeed * terrainFactor * spinFactor;
    const radians = degreesToRadians(player.angleDeg);
    const driveControl = this.bounceCollisionCooldownMs > 0 ? 0 : 1;
    const totalVx = Math.cos(radians) * speed * driveControl + this.bounceVx;
    const totalVy = Math.sin(radians) * speed * driveControl + this.bounceVy;
    const nextX = player.x + totalVx * dt;
    const nextY = player.y + totalVy * dt;
    const centerX = nextX + player.width / 2;
    const centerY = nextY + player.height / 2;
    if (!player.isAirborne && this.city.isBlockingAtWorld(centerX, centerY)) {
      if (this.bounceCollisionCooldownMs <= 0 && !this.isBounceActive()) {
        this.applyBounceImpulse(totalVx, totalVy, centerX, centerY);
        this.applyDamage(WALL_DAMAGE);
        this.addHeat(WALL_HEAT);
        this.showMessage('BUMP', MESSAGE_SHORT_MS);
        this.soundEvents.push('bump');
      }
      this.decayBounce(dt);
      return;
    }

    player.x = clamp(nextX, 0, this.city.worldWidth - player.width);
    player.y = clamp(nextY, 0, this.city.worldHeight - player.height);
    player.speed = this.transmission.speedMagnitude;
    player.speedLevel = this.transmission.gear;
    const wasAirborne = player.isAirborne;
    player.isAirborne = this.airborneMs > 0;
    player.jumpProgress = player.isAirborne ? 1 - this.airborneMs / RAMP_AIRBORNE_MS : 0;
    const settledCenterX = player.x + player.width / 2;
    const settledCenterY = player.y + player.height / 2;
    if (wasAirborne && !player.isAirborne && this.city.kindAtWorld(settledCenterX, settledCenterY) === 'water') {
      this.phase = 'wrecked';
      this.showMessage('IN THE DRINK - OK TO RESTART', MESSAGE_LONG_MS * 4);
      this.soundEvents.push('wrecked');
      return;
    }

    const tile = this.city.kindAtWorld(settledCenterX, settledCenterY);
    if (!player.isAirborne) {
      if (tile === 'ramp') {
        // Launch only when we rolled onto the ramp from off-ramp ground at
        // speed; disarm otherwise so landing a jump on a ramp (or crawling
        // over one) doesn't fling you back up.
        if (this.rampArmed && this.transmission.canJump) {
          this.airborneMs = RAMP_AIRBORNE_MS;
          player.isAirborne = true;
          player.jumpProgress = 0;
          this.rampArmed = false;
          this.showMessage('JUMP', MESSAGE_SHORT_MS);
          this.soundEvents.push('jump');
        } else if (wasAirborne) {
          this.rampArmed = false;
        }
      } else {
        // Back on ordinary ground: the next ramp is live again.
        this.rampArmed = true;
        if (tile === 'garage' && this.heat.enterGarage()) {
          // Ducked into a secret garage: cops lose you and heat bleeds off fast.
          this.showMessage('HIDDEN - GARAGE', MESSAGE_LONG_MS);
          this.soundEvents.push('garage');
        }
      }
    }
    this.decayBounce(dt);
  }

  private updatePursuit(dt: number, stepMs: number, copInput?: PoliceCarControlInput): void {
    const player = this.player;
    const playerCenterX = player.x + player.width / 2;
    const playerCenterY = player.y + player.height / 2;

    this.heat.tickTimers(stepMs);
    this.losTimerMs += stepMs;
    if (this.losTimerMs >= LOS_CHECK_INTERVAL_MS) {
      this.losTimerMs = 0;
      // A chopper overhead needs no ground line-of-sight; smoke or a garage
      // (heat.isHidden) breaks every watcher at once.
      const seen = !this.heat.isHidden && (
        this.helicopters.hasActiveWithin(playerCenterX, playerCenterY, HELI_SIGHT_RANGE) ||
        this.isSeenByPolice(playerCenterX, playerCenterY)
      );
      this.heat.registerSighting(seen, LOS_CHECK_INTERVAL_MS);
      if (seen) {
        // Lead the target: cops steer at where the getaway car will be, so
        // they cut corners instead of trailing the exhaust pipe.
        const radians = degreesToRadians(player.angleDeg);
        const lead = this.transmission.speedMagnitude * PURSUIT_LEAD_SECONDS;
        this.police.lastKnownX = playerCenterX + Math.cos(radians) * lead;
        this.police.lastKnownY = playerCenterY + Math.sin(radians) * lead;
        this.police.hasContact = true;
      } else if (
        // Contact only breaks after the force has actually searched the last
        // known position and found nothing — cops still converging on it
        // (e.g. the opening wave) don't give up mid-drive.
        this.heat.hasCooledOff &&
        this.police.countActiveWithin(this.police.lastKnownX, this.police.lastKnownY, INVESTIGATE_RADIUS) === 0
      ) {
        this.police.hasContact = false;
      }
    }

    const heatStars = this.heat.stars;
    this.police.setDesiredCount(copInput ? Math.max(1, POLICE_BY_HEAT[heatStars]) : POLICE_BY_HEAT[heatStars]);
    this.police.update(dt, stepMs, heatStars, copInput ?? undefined);
    this.helicopters.setActiveCount(HELIS_BY_HEAT[heatStars]);
    this.helicopters.update(dt, stepMs, this.police.lastKnownX, this.police.lastKnownY, this.elapsedMs);
    this.resolvePoliceCollisions();

    this.sirenTimerMs += stepMs;
    if (this.police.hasContact && this.sirenTimerMs >= SIREN_INTERVAL_MS) {
      this.sirenTimerMs = 0;
      this.soundEvents.push('siren');
    }
  }

  private resolvePoliceCollisions(): void {
    const player = this.player;
    const units = this.police.units;
    for (let i = 0; i < units.length; i++) {
      const unit = units[i];
      if (!unit.isActive || unit.ramCooldownMs > 0 || !rectsOverlap(player, unit)) {
        continue;
      }
      unit.ramCooldownMs = POLICE_RAM_COOLDOWN_MS;
      this.applyImpulseAwayFrom(unit.x + unit.width / 2, unit.y + unit.height / 2);
      this.applyDamage(POLICE_RAM_DAMAGE);
      this.showMessage('RAMMED', MESSAGE_SHORT_MS);
      this.soundEvents.push('bump');
    }
  }

  private resolveTrafficCollisions(): void {
    const player = this.player;
    if (player.isAirborne) {
      return;
    }
    const units = this.traffic.units;
    for (let i = 0; i < units.length; i++) {
      const unit = units[i];
      if (!unit.isActive || unit.stunnedMs > 0 || !rectsOverlap(player, unit)) {
        continue;
      }
      this.traffic.stun(unit, TRAFFIC_STUN_MS);
      this.applyImpulseAwayFrom(unit.x + unit.width / 2, unit.y + unit.height / 2);
      this.applyDamage(TRAFFIC_CRASH_DAMAGE);
      this.transmission.loseGear();
      player.speedLevel = this.transmission.gear;
      this.addHeat(TRAFFIC_HEAT);
      this.showMessage('CRASH', MESSAGE_SHORT_MS);
      this.soundEvents.push('crash');
    }
  }

  private updateProjectiles(dt: number, stepMs: number): void {
    for (let i = 0; i < this.projectiles.length; i++) {
      const projectile = this.projectiles[i];
      if (!projectile.isActive) {
        continue;
      }
      projectile.x += projectile.vx * dt;
      projectile.y += projectile.vy * dt;
      projectile.remainingMs -= stepMs;
      const centerX = projectile.x + projectile.width / 2;
      const centerY = projectile.y + projectile.height / 2;
      if (
        projectile.remainingMs <= 0 ||
        centerX < 0 || centerY < 0 || centerX > this.city.worldWidth || centerY > this.city.worldHeight ||
        this.city.kindAtWorld(centerX, centerY) === 'building'
      ) {
        projectile.isActive = false;
        continue;
      }
      this.checkProjectileHits(projectile);
    }
  }

  private checkProjectileHits(projectile: MutableProjectile): void {
    const damage = projectile.kind === 'missile' ? 3 : 1;
    if (projectile.kind === 'missile') {
      const helis = this.helicopters.units;
      for (let i = 0; i < helis.length; i++) {
        const heli = helis[i];
        if (!heli.isActive || !rectsOverlap(projectile, heli)) {
          continue;
        }
        projectile.isActive = false;
        this.helicopters.shootDown(heli);
        this.scoreValue += HELI_DOWN_SCORE;
        this.addHeat(HELI_DOWN_HEAT);
        this.emitPopup(heli.x + heli.width / 2, heli.y, `CHOPPER DOWN +$${HELI_DOWN_SCORE}`, 'score');
        this.showMessage('CHOPPER DOWN', MESSAGE_SHORT_MS);
        this.soundEvents.push('wreck');
        return;
      }
    }
    const policeUnits = this.police.units;
    for (let i = 0; i < policeUnits.length; i++) {
      const unit = policeUnits[i];
      if (!unit.isActive || !rectsOverlap(projectile, unit)) {
        continue;
      }
      projectile.isActive = false;
      if (this.police.damageUnit(unit, damage, this.getPoliceRespawnMs())) {
        this.scoreValue += WRECK_SCORE;
        this.addHeat(WRECK_HEAT);
        this.emitPopup(unit.x + unit.width / 2, unit.y, `CRUISER DOWN +$${WRECK_SCORE}`, 'score');
        this.showMessage('CRUISER DOWN', MESSAGE_SHORT_MS);
        this.soundEvents.push('wreck');
      } else {
        this.soundEvents.push('hit');
      }
      return;
    }
    const trafficUnits = this.traffic.units;
    for (let i = 0; i < trafficUnits.length; i++) {
      const unit = trafficUnits[i];
      if (!unit.isActive || unit.stunnedMs > 0 || !rectsOverlap(projectile, unit)) {
        continue;
      }
      projectile.isActive = false;
      this.traffic.stun(unit, projectile.kind === 'missile' ? TRAFFIC_MISSILE_STUN_MS : TRAFFIC_STUN_MS);
      this.addHeat(TRAFFIC_HEAT);
      this.soundEvents.push('hit');
      return;
    }
  }

  private collectPickups(): void {
    const player = this.player;
    if (player.isAirborne) {
      return;
    }
    const units = this.pickups.units;
    for (let i = 0; i < units.length; i++) {
      const unit = units[i];
      if (!unit.isActive || !rectsOverlap(player, unit)) {
        continue;
      }
      this.pickups.collect(unit);
      this.applyPickup(unit);
      this.soundEvents.push('pickup');
    }
  }

  private applyPickup(pickup: PickupSnapshot): void {
    const kind = pickup.kind;
    const popupX = pickup.x + pickup.width / 2;
    const popupY = pickup.y;
    if (kind === 'gun') {
      this.weapons[0].addAmmo(GUN_PICKUP_AMMO);
      this.emitPopup(popupX, popupY, '+GUN AMMO', 'ammo');
      this.showMessage('+MACHINE GUN AMMO', MESSAGE_SHORT_MS);
    } else if (kind === 'missile') {
      this.weapons[1].addAmmo(MISSILE_PICKUP_AMMO);
      this.emitPopup(popupX, popupY, '+MISSILES', 'ammo');
      this.showMessage('+MISSILES', MESSAGE_SHORT_MS);
    } else if (kind === 'oil') {
      this.weapons[2].addAmmo(OIL_PICKUP_AMMO);
      this.emitPopup(popupX, popupY, '+OIL', 'ammo');
      this.showMessage('+OIL SLICKS', MESSAGE_SHORT_MS);
    } else if (kind === 'smoke') {
      this.weapons[3].addAmmo(SMOKE_PICKUP_AMMO);
      this.emitPopup(popupX, popupY, '+SMOKE', 'ammo');
      this.showMessage('+SMOKE SCREEN', MESSAGE_SHORT_MS);
    } else if (kind === 'cash') {
      // Cold pickups still pay their base value; heat only multiplies the risk.
      const amount = CASH_SCORE_PER_STAR * Math.max(1, this.heat.stars);
      this.scoreValue += amount;
      this.addHeat(CASH_HEAT);
      this.emitPopup(popupX, popupY, `+$${amount}`, 'score');
      this.showMessage('CASH GRAB', MESSAGE_SHORT_MS);
    } else if (kind === 'loot') {
      const amount = LOOT_SCORE_PER_STAR * Math.max(1, this.heat.stars);
      this.scoreValue += amount;
      this.addHeat(LOOT_HEAT);
      this.emitPopup(popupX, popupY, `LOOT BAG +$${amount}`, 'score');
      this.showMessage('LOOT BAG', MESSAGE_SHORT_MS);
    } else {
      this.player.damage = Math.max(0, this.player.damage - WRENCH_REPAIR);
      this.emitPopup(popupX, popupY, 'REPAIRED', 'repair');
      this.showMessage('REPAIRED', MESSAGE_SHORT_MS);
    }
  }

  private applyOilDecals(): void {
    const player = this.player;
    for (let i = 0; i < this.decals.length; i++) {
      const decal = this.decals[i];
      if (!decal.isActive || decal.kind !== 'oil' || decal.armMs > 0) {
        continue;
      }
      if (player.spinMs <= 0 && !player.isAirborne && this.isNearDecal(player, decal)) {
        player.spinMs = SPIN_OUT_MS;
        this.showMessage('SPIN OUT', MESSAGE_SHORT_MS);
        this.soundEvents.push('skid');
      }
      const units = this.police.units;
      for (let j = 0; j < units.length; j++) {
        const unit = units[j];
        if (unit.isActive && unit.spinMs <= 0 && this.isNearDecal(unit, decal)) {
          this.police.spinUnit(unit, SPIN_OUT_MS + 300);
          this.soundEvents.push('skid');
        }
      }
    }
  }

  private updateDecals(stepMs: number): void {
    for (let i = 0; i < this.decals.length; i++) {
      const decal = this.decals[i];
      if (!decal.isActive) {
        continue;
      }
      decal.armMs = Math.max(0, decal.armMs - stepMs);
      decal.remainingMs -= stepMs;
      if (decal.remainingMs <= 0) {
        decal.isActive = false;
      }
    }
  }

  private updateHeat(dt: number): void {
    if (this.heat.decay(dt)) {
      this.showMessage(this.heat.inGarage ? 'HEAT DOWN - LYING LOW' : 'HEAT DOWN', MESSAGE_LONG_MS);
      this.soundEvents.push('escape');
    }
  }

  private updateBusted(stepMs: number): void {
    const player = this.player;
    const centerX = player.x + player.width / 2;
    const centerY = player.y + player.height / 2;
    const isCornered = player.speedLevel === 0 &&
      !player.isAirborne &&
      this.police.countActiveWithin(centerX, centerY, BUSTED_RADIUS) >= BUSTED_COPS_REQUIRED;
    if (isCornered) {
      this.bustedMs += stepMs;
      if (this.bustedMs >= BUSTED_HOLD_MS) {
        this.phase = 'busted';
        this.showMessage('BUSTED - OK TO RESTART', MESSAGE_LONG_MS * 4);
        this.soundEvents.push('busted');
      }
    } else {
      this.bustedMs = Math.max(0, this.bustedMs - stepMs * 2);
    }
  }

  private updateScore(stepMs: number): void {
    this.survivalMs += stepMs;
    if (this.survivalMs >= 1000) {
      this.survivalMs -= 1000;
      this.scoreValue += SURVIVAL_SCORE_PER_STAR * this.heat.stars;
    }
  }

  private fireSelectedWeapon(): void {
    const player = this.player;
    if (player.spinMs > 0) {
      return;
    }
    const radians = degreesToRadians(player.angleDeg);
    const centerX = player.x + player.width / 2;
    const centerY = player.y + player.height / 2;
    const pose = this.firePose;
    pose.noseX = centerX + Math.cos(radians) * player.width * 0.62;
    pose.noseY = centerY + Math.sin(radians) * player.height * 0.62;
    pose.rearX = centerX - Math.cos(radians) * player.width * 0.72;
    pose.rearY = centerY - Math.sin(radians) * player.height * 0.72;
    pose.angleDeg = player.angleDeg;
    const weapon = this.weapons[this.weaponIndex];
    if (weapon.fire(this, pose)) {
      if (weapon.id === 'gun') {
        this.addHeat(GUN_FIRE_HEAT);
        this.soundEvents.push('gun');
      } else if (weapon.id === 'missile') {
        this.addHeat(MISSILE_FIRE_HEAT);
        this.soundEvents.push('missile');
      } else if (weapon.id === 'oil') {
        this.soundEvents.push('oil');
      } else {
        this.soundEvents.push('smoke');
      }
    }
  }

  private cycleWeapon(direction: number): void {
    this.weaponIndex = (this.weaponIndex + direction + this.weapons.length) % this.weapons.length;
    this.showMessage(this.weapons[this.weaponIndex].label, MESSAGE_SHORT_MS);
  }

  private spawnProjectile(
    x: number,
    y: number,
    angleDeg: number,
    kind: 'bullet' | 'missile',
    width: number,
    height: number,
    speed: number,
    lifetimeMs: number,
  ): void {
    const projectile = this.claimProjectile();
    const radians = degreesToRadians(angleDeg);
    projectile.x = x - width / 2;
    projectile.y = y - height / 2;
    projectile.width = width;
    projectile.height = height;
    projectile.kind = kind;
    projectile.angleDeg = angleDeg;
    projectile.vx = Math.cos(radians) * speed;
    projectile.vy = Math.sin(radians) * speed;
    projectile.remainingMs = lifetimeMs;
    projectile.isActive = true;
  }

  private claimProjectile(): MutableProjectile {
    let oldest = this.projectiles[0];
    for (let i = 0; i < this.projectiles.length; i++) {
      const projectile = this.projectiles[i];
      if (!projectile.isActive) {
        return projectile;
      }
      if (projectile.remainingMs < oldest.remainingMs) {
        oldest = projectile;
      }
    }
    return oldest;
  }

  private claimDecal(): MutableDecal {
    let oldest = this.decals[0];
    for (let i = 0; i < this.decals.length; i++) {
      const decal = this.decals[i];
      if (!decal.isActive) {
        return decal;
      }
      if (decal.remainingMs < oldest.remainingMs) {
        oldest = decal;
      }
    }
    return oldest;
  }

  private isSeenByPolice(playerCenterX: number, playerCenterY: number): boolean {
    const units = this.police.units;
    for (let i = 0; i < units.length; i++) {
      const unit = units[i];
      if (!unit.isActive) {
        continue;
      }
      const unitCenterX = unit.x + unit.width / 2;
      const unitCenterY = unit.y + unit.height / 2;
      const dx = unitCenterX - playerCenterX;
      const dy = unitCenterY - playerCenterY;
      if (dx * dx + dy * dy > SIGHT_RANGE * SIGHT_RANGE) {
        continue;
      }
      if (this.city.hasLineOfSight(unitCenterX, unitCenterY, playerCenterX, playerCenterY)) {
        return true;
      }
    }
    return false;
  }

  private addHeat(amount: number): void {
    const wasCold = this.heat.stars === 0;
    const raisedStar = this.heat.add(amount);
    if (wasCold && this.heat.stars > 0) {
      // The first crime is reported at the player's current location. This
      // begins pursuit naturally without pre-spawning cops on a fresh run.
      this.police.lastKnownX = this.player.x + this.player.width / 2;
      this.police.lastKnownY = this.player.y + this.player.height / 2;
      this.police.hasContact = true;
      this.sirenTimerMs = 0;
    }
    if (raisedStar) {
      this.showMessage('HEAT UP', MESSAGE_LONG_MS);
      this.soundEvents.push('heat');
    }
  }

  private getPoliceRespawnMs(): number {
    return Math.max(2500, POLICE_RESPAWN_BASE_MS - this.heat.stars * POLICE_RESPAWN_PER_HEAT_MS);
  }

  private applyDamage(amount: number): void {
    if (this.phase !== 'driving') {
      return;
    }
    this.player.damage = Math.min(MAX_DAMAGE, this.player.damage + amount);
    if (this.player.damage >= MAX_DAMAGE) {
      this.phase = 'wrecked';
      this.showMessage('WRECKED - OK TO RESTART', MESSAGE_LONG_MS * 4);
      this.soundEvents.push('wrecked');
    }
  }

  private applyImpulseAwayFrom(x: number, y: number): void {
    const player = this.player;
    const awayX = player.x + player.width / 2 - x;
    const awayY = player.y + player.height / 2 - y;
    const length = Math.sqrt(awayX * awayX + awayY * awayY);
    if (length <= 0) {
      return;
    }
    this.bounceVx = awayX / length * BOUNCE_IMPULSE;
    this.bounceVy = awayY / length * BOUNCE_IMPULSE;
    this.bounceCollisionCooldownMs = BOUNCE_COLLISION_COOLDOWN_MS;
  }

  private applyBounceImpulse(impactVx: number, impactVy: number, blockedCenterX: number, blockedCenterY: number): void {
    const impactLength = Math.sqrt(impactVx * impactVx + impactVy * impactVy);
    if (impactLength <= 0) {
      this.bounceVx = 0;
      this.bounceVy = 0;
      return;
    }
    const wallAway = this.getBlockingTileAwayNormal(blockedCenterX, blockedCenterY, impactVx, impactVy);
    const headingRadians = degreesToRadians(this.player.angleDeg);
    const forwardX = Math.cos(headingRadians);
    const forwardY = Math.sin(headingRadians);
    const rightX = -forwardY;
    const rightY = forwardX;
    let lateralSign = Math.sign(wallAway.x * rightX + wallAway.y * rightY);
    if (lateralSign === 0) {
      lateralSign = Math.sign((-impactVx / impactLength) * rightX + (-impactVy / impactLength) * rightY);
    }

    let reboundX = forwardX;
    let reboundY = forwardY;
    if (lateralSign !== 0) {
      reboundX += rightX * lateralSign;
      reboundY += rightY * lateralSign;
    } else if (wallAway.x * forwardX + wallAway.y * forwardY < 0) {
      reboundX = wallAway.x;
      reboundY = wallAway.y;
    }

    const reboundLength = Math.sqrt(reboundX * reboundX + reboundY * reboundY);
    reboundX /= reboundLength;
    reboundY /= reboundLength;

    const clearedX = this.player.x + wallAway.x * BOUNCE_CLEARANCE_PIXELS;
    const clearedY = this.player.y + wallAway.y * BOUNCE_CLEARANCE_PIXELS;
    const clearedCenterX = clearedX + this.player.width / 2;
    const clearedCenterY = clearedY + this.player.height / 2;
    if (!this.city.isBlockingAtWorld(clearedCenterX, clearedCenterY)) {
      this.player.x = clamp(clearedX, 0, this.city.worldWidth - this.player.width);
      this.player.y = clamp(clearedY, 0, this.city.worldHeight - this.player.height);
    }
    this.bounceVx = reboundX * BOUNCE_IMPULSE;
    this.bounceVy = reboundY * BOUNCE_IMPULSE;
    this.bounceCollisionCooldownMs = BOUNCE_COLLISION_COOLDOWN_MS;
  }

  private getBlockingTileAwayNormal(blockedCenterX: number, blockedCenterY: number, fallbackVx: number, fallbackVy: number): PoliceChasePoint {
    const blockedCellX = Math.floor(blockedCenterX / POLICE_CHASE_TILE_SIZE);
    const blockedCellY = Math.floor(blockedCenterY / POLICE_CHASE_TILE_SIZE);
    const tileCenterX = blockedCellX * POLICE_CHASE_TILE_SIZE + POLICE_CHASE_TILE_SIZE / 2;
    const tileCenterY = blockedCellY * POLICE_CHASE_TILE_SIZE + POLICE_CHASE_TILE_SIZE / 2;
    const playerCenterX = this.player.x + this.player.width / 2;
    const playerCenterY = this.player.y + this.player.height / 2;
    const awayX = playerCenterX - tileCenterX;
    const awayY = playerCenterY - tileCenterY;
    const awayLength = Math.sqrt(awayX * awayX + awayY * awayY);
    this.scratchPoint.x = 0;
    this.scratchPoint.y = 0;
    if (awayLength > 0) {
      this.scratchPoint.x = awayX / awayLength;
      this.scratchPoint.y = awayY / awayLength;
      return this.scratchPoint;
    }
    const fallbackLength = Math.sqrt(fallbackVx * fallbackVx + fallbackVy * fallbackVy);
    if (fallbackLength > 0) {
      this.scratchPoint.x = -fallbackVx / fallbackLength;
      this.scratchPoint.y = -fallbackVy / fallbackLength;
    }
    return this.scratchPoint;
  }

  private decayBounce(dt: number): void {
    this.bounceVx = this.decayVelocity(this.bounceVx, dt);
    this.bounceVy = this.decayVelocity(this.bounceVy, dt);
  }

  private isBounceActive(): boolean {
    return Math.abs(this.bounceVx) >= BOUNCE_MIN_SPEED || Math.abs(this.bounceVy) >= BOUNCE_MIN_SPEED;
  }

  private decayVelocity(value: number, dt: number): number {
    const decayed = value * Math.max(0, 1 - BOUNCE_DECAY_PER_SECOND * dt);
    return Math.abs(decayed) < BOUNCE_MIN_SPEED ? 0 : decayed;
  }

  private isNearDecal(entity: PoliceChaseRect, decal: PoliceChaseDecalSnapshot): boolean {
    const dx = entity.x + entity.width / 2 - decal.x;
    const dy = entity.y + entity.height / 2 - decal.y;
    return dx * dx + dy * dy <= OIL_RADIUS * OIL_RADIUS;
  }

  private createPlayer(): PoliceChasePlayerSnapshot {
    const spawn = this.city.cellCenter(this.city.playerSpawnCell);
    return {
      x: spawn.x - PLAYER_SIZE / 2,
      y: spawn.y - PLAYER_SIZE / 2,
      width: PLAYER_SIZE,
      height: PLAYER_SIZE,
      angleDeg: 0,
      speed: this.transmission.speedMagnitude,
      speedLevel: this.transmission.gear,
      damage: 0,
      isAirborne: false,
      jumpProgress: 0,
      spinMs: 0,
    };
  }

  /** targetProfile is accepted for parity with the other sims; the whole
   * snapshot is profile-independent because tiles render from baked chunks. */
  private createSnapshot(_targetProfile: string): PoliceChaseSnapshot {
    const snapshot = this.snapshot;
    const camera = this.getCamera();
    snapshot.cameraX = camera.x;
    snapshot.cameraY = camera.y;
    snapshot.player = this.player;
    snapshot.weaponIndex = this.weaponIndex;
    for (let i = 0; i < this.weapons.length; i++) {
      this.weaponHud[i].ammo = this.weapons[i].ammo;
    }
    snapshot.heatStars = this.heat.stars;
    snapshot.bustedProgress = Math.min(1, this.bustedMs / BUSTED_HOLD_MS);
    snapshot.isPursued = this.police.hasContact;
    snapshot.score = this.scoreValue;
    snapshot.elapsedMs = this.elapsedMs;
    snapshot.phase = this.phase;
    snapshot.message = this.getMessage();
    return snapshot;
  }

  private getCamera(): PoliceChasePoint {
    this.cameraPoint.x = clamp(
      this.player.x + this.player.width / 2 - POLICE_CHASE_VIEWPORT_WIDTH / 2,
      0,
      this.city.worldWidth - POLICE_CHASE_VIEWPORT_WIDTH,
    );
    this.cameraPoint.y = clamp(
      this.player.y + this.player.height / 2 - POLICE_CHASE_VIEWPORT_HEIGHT / 2,
      0,
      this.city.worldHeight - POLICE_CHASE_VIEWPORT_HEIGHT,
    );
    return this.cameraPoint;
  }

  /** Cache the post-step camera without allocating. Called once per fixed
   * simulation step; getRenderSnapshot performs the cheaper scalar lerp. */
  private captureCurrentCamera(): void {
    const camera = this.getCamera();
    this.currentCameraX = camera.x;
    this.currentCameraY = camera.y;
  }

  private capturePreviousPlayer(): void {
    this.previousPlayerX = this.player.x;
    this.previousPlayerY = this.player.y;
    this.previousPlayerAngleDeg = this.player.angleDeg;
  }

  /** Keep the focal car on the same interpolated timeline as the camera. The
   * remaining fields are copied from current simulation state into a stable,
   * preallocated object; no physics state is modified and no frame allocates. */
  private populateRenderPlayer(interpolation: number): void {
    const player = this.player;
    const renderPlayer = this.renderPlayer;
    renderPlayer.x = this.previousPlayerX + (player.x - this.previousPlayerX) * interpolation;
    renderPlayer.y = this.previousPlayerY + (player.y - this.previousPlayerY) * interpolation;
    const angleDelta = (player.angleDeg - this.previousPlayerAngleDeg + 540) % 360 - 180;
    renderPlayer.angleDeg = normalizeAngle(this.previousPlayerAngleDeg + angleDelta * interpolation);
    renderPlayer.width = player.width;
    renderPlayer.height = player.height;
    renderPlayer.speed = player.speed;
    renderPlayer.speedLevel = player.speedLevel;
    renderPlayer.damage = player.damage;
    renderPlayer.isAirborne = player.isAirborne;
    renderPlayer.jumpProgress = player.jumpProgress;
    renderPlayer.spinMs = player.spinMs;
  }

  private showMessage(message: string, durationMs: number): void {
    this.message = message;
    this.messageUntilMs = this.elapsedMs + durationMs;
  }

  private getMessage(): string {
    if (this.elapsedMs < this.messageUntilMs) {
      return this.message;
    }
    return '';
  }
}

function rectsOverlap(left: PoliceChaseRect, right: PoliceChaseRect): boolean {
  return left.x < right.x + right.width &&
    left.x + left.width > right.x &&
    left.y < right.y + right.height &&
    left.y + left.height > right.y;
}

function degreesToRadians(degrees: number): number {
  return degrees * Math.PI / 180;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
