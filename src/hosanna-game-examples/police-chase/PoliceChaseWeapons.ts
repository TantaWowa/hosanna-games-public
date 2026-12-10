/**
 * The sim-side surface a weapon needs to act on the world. PoliceChaseGame
 * implements it; weapons never see the rest of the sim.
 */
export interface PoliceChaseArsenal {
  spawnBullet(x: number, y: number, angleDeg: number): void;
  spawnMissile(x: number, y: number, angleDeg: number): void;
  dropOil(x: number, y: number): void;
  deploySmoke(x: number, y: number): void;
}

export interface PoliceChaseFirePose {
  noseX: number;
  noseY: number;
  rearX: number;
  rearY: number;
  angleDeg: number;
}

/**
 * One selectable weapon slot. Implementations are instantiated once and live
 * in a fixed array the FF/RW index cycles over — invocation is always an
 * instance method call through this interface (the fast path on Roku; never
 * replace with data-table + kind-index dispatch).
 */
export interface PoliceChaseWeapon {
  readonly id: string;
  readonly label: string;
  readonly ammoMax: number;
  readonly ammo: number;
  update(stepMs: number): void;
  /** Fires if off cooldown with ammo left; returns true when a shot happened. */
  fire(arsenal: PoliceChaseArsenal, pose: PoliceChaseFirePose): boolean;
  addAmmo(amount: number): void;
  reset(): void;
}

abstract class CooldownWeapon implements PoliceChaseWeapon {
  abstract readonly id: string;
  abstract readonly label: string;
  abstract readonly ammoMax: number;
  ammo = 0;
  protected abstract readonly cooldownMs: number;
  protected abstract readonly startingAmmo: number;
  private cooldownRemainingMs = 0;

  update(stepMs: number): void {
    this.cooldownRemainingMs = Math.max(0, this.cooldownRemainingMs - stepMs);
  }

  fire(arsenal: PoliceChaseArsenal, pose: PoliceChaseFirePose): boolean {
    if (this.cooldownRemainingMs > 0 || this.ammo <= 0) {
      return false;
    }
    this.launch(arsenal, pose);
    this.ammo--;
    this.cooldownRemainingMs = this.cooldownMs;
    return true;
  }

  addAmmo(amount: number): void {
    this.ammo = Math.min(this.ammoMax, this.ammo + amount);
  }

  reset(): void {
    this.ammo = this.startingAmmo;
    this.cooldownRemainingMs = 0;
  }

  protected abstract launch(arsenal: PoliceChaseArsenal, pose: PoliceChaseFirePose): void;
}

export class MachineGunWeapon extends CooldownWeapon {
  readonly id = 'gun';
  readonly label = 'MACHINE GUN';
  readonly ammoMax = 99;
  protected readonly cooldownMs = 140;
  protected readonly startingAmmo = 30;

  protected launch(arsenal: PoliceChaseArsenal, pose: PoliceChaseFirePose): void {
    arsenal.spawnBullet(pose.noseX, pose.noseY, pose.angleDeg);
  }
}

export class MissileWeapon extends CooldownWeapon {
  readonly id = 'missile';
  readonly label = 'MISSILE';
  readonly ammoMax = 9;
  protected readonly cooldownMs = 600;
  protected readonly startingAmmo = 2;

  protected launch(arsenal: PoliceChaseArsenal, pose: PoliceChaseFirePose): void {
    arsenal.spawnMissile(pose.noseX, pose.noseY, pose.angleDeg);
  }
}

export class OilSlickWeapon extends CooldownWeapon {
  readonly id = 'oil';
  readonly label = 'OIL SLICK';
  readonly ammoMax = 6;
  protected readonly cooldownMs = 800;
  protected readonly startingAmmo = 1;

  protected launch(arsenal: PoliceChaseArsenal, pose: PoliceChaseFirePose): void {
    arsenal.dropOil(pose.rearX, pose.rearY);
  }
}

export class SmokeScreenWeapon extends CooldownWeapon {
  readonly id = 'smoke';
  readonly label = 'SMOKE SCREEN';
  readonly ammoMax = 4;
  protected readonly cooldownMs = 1500;
  protected readonly startingAmmo = 1;

  protected launch(arsenal: PoliceChaseArsenal, pose: PoliceChaseFirePose): void {
    arsenal.deploySmoke(pose.rearX, pose.rearY);
  }
}
