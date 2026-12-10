/**
 * Club registry: every club is a small data record the game and HUD read.
 * Speed maps the power meter to shot speed; loft maps it to launch height
 * (vertical velocity = loft * speed, integrated by MiniGolfBallFlight).
 *
 * Feel targets (gravity 780 px/s², wall clearance 42, bumper clearance 18):
 * - putter/key: pure ground roll, precise.
 * - iron: long flat runner; only ever hops bumpers.
 * - wedge: short but steep — clears walls from ~70% power.
 * - chipper: tiny lob that lands dead.
 * - driver: longest club, and its loft grows with power, so a full-power
 *   drive flies high (over walls) AND carries far; a soft drive stays low.
 * - fire: iron-like burner that torches enemies (pickup-limited).
 */

export type MiniGolfClubType = 'driver' | 'iron' | 'wedge' | 'chipper' | 'putter' | 'fire' | 'key';

export const MINI_GOLF_SWEET_SPOT_MIN = 0.8;
export const MINI_GOLF_SWEET_SPOT_MAX = 0.92;

export interface MiniGolfClubDefinition {
  type: MiniGolfClubType;
  label: string;
  minSpeed: number;
  maxSpeed: number;
  /** Launch loft at zero power (vz = loft * speed). */
  loftBase: number;
  /** Extra loft added at full power. */
  loftPowerScale: number;
  /** Scales the tile's landing restitution (1 = normal; <1 lands dead). */
  landingBiteScale: number;
  description: string;
}

export const MINI_GOLF_CLUB_ORDER: MiniGolfClubType[] = ['driver', 'iron', 'wedge', 'chipper', 'putter', 'fire', 'key'];

const CLUBS: Record<MiniGolfClubType, MiniGolfClubDefinition> = {
  driver: {
    type: 'driver',
    label: 'Driver',
    minSpeed: 165,
    maxSpeed: 780,
    loftBase: 0.18,
    loftPowerScale: 0.34,
    landingBiteScale: 1,
    description: 'Longest club. Full power flies high over walls.',
  },
  iron: {
    type: 'iron',
    label: 'Iron',
    minSpeed: 150,
    maxSpeed: 580,
    loftBase: 0.22,
    loftPowerScale: 0.1,
    landingBiteScale: 1,
    description: 'Flat runner. Hops bumpers, never walls.',
  },
  wedge: {
    type: 'wedge',
    label: 'Wedge',
    minSpeed: 130,
    maxSpeed: 430,
    loftBase: 0.62,
    loftPowerScale: 0.12,
    landingBiteScale: 1,
    description: 'Short and steep. Clears walls at high power.',
  },
  chipper: {
    type: 'chipper',
    label: 'Chipper',
    minSpeed: 70,
    maxSpeed: 250,
    loftBase: 0.5,
    loftPowerScale: 0.06,
    landingBiteScale: 0.25,
    description: 'Tiny lob. Hops a bumper and sits down dead.',
  },
  putter: {
    type: 'putter',
    label: 'Putter',
    minSpeed: 90,
    maxSpeed: 430,
    loftBase: 0,
    loftPowerScale: 0,
    landingBiteScale: 1,
    description: 'Precise ground roll.',
  },
  fire: {
    type: 'fire',
    label: 'Fire Club',
    minSpeed: 150,
    maxSpeed: 560,
    loftBase: 0.1,
    loftPowerScale: 0,
    landingBiteScale: 1,
    description: 'Burning roller that torches enemies.',
  },
  key: {
    type: 'key',
    label: 'Key Club',
    minSpeed: 90,
    maxSpeed: 430,
    loftBase: 0,
    loftPowerScale: 0,
    landingBiteScale: 1,
    description: 'Opens locked gates.',
  },
};

export function getMiniGolfClub(clubType: MiniGolfClubType): MiniGolfClubDefinition {
  return CLUBS[clubType];
}

// Precomputed once at module load so the HUD rating helpers don't rescan the
// club order every frame.
const MINI_GOLF_MAX_CLUB_SPEED = computeMaxClubSpeed();
const MINI_GOLF_MAX_CLUB_LOFT = computeMaxClubLoft();

function computeMaxClubSpeed(): number {
  let maxSpeed = 0;
  for (const clubType of MINI_GOLF_CLUB_ORDER) {
    maxSpeed = Math.max(maxSpeed, CLUBS[clubType].maxSpeed);
  }
  return maxSpeed;
}

function computeMaxClubLoft(): number {
  let maxLoft = 0;
  for (const clubType of MINI_GOLF_CLUB_ORDER) {
    const other = CLUBS[clubType];
    maxLoft = Math.max(maxLoft, other.loftBase + other.loftPowerScale);
  }
  return maxLoft;
}

/** 0..1 rating of a club's full-power shot speed vs the longest club (HUD stat bars). */
export function getMiniGolfClubPowerRating(club: MiniGolfClubDefinition): number {
  return club.maxSpeed / MINI_GOLF_MAX_CLUB_SPEED;
}

/** 0..1 rating of a club's full-power loft vs the loftiest club (HUD stat bars). */
export function getMiniGolfClubLoftRating(club: MiniGolfClubDefinition): number {
  return MINI_GOLF_MAX_CLUB_LOFT <= 0 ? 0 : (club.loftBase + club.loftPowerScale) / MINI_GOLF_MAX_CLUB_LOFT;
}

export function getMiniGolfShotSpeed(club: MiniGolfClubDefinition, power: number): number {
  return club.minSpeed + (club.maxSpeed - club.minSpeed) * power;
}

export function getMiniGolfShotLoft(club: MiniGolfClubDefinition, power: number): number {
  return club.loftBase + club.loftPowerScale * power;
}

export function getMiniGolfShotLaunchVz(club: MiniGolfClubDefinition, power: number): number {
  return getMiniGolfShotLoft(club, power) * getMiniGolfShotSpeed(club, power);
}

export function isMiniGolfSweetSpotPower(power: number): boolean {
  return power >= MINI_GOLF_SWEET_SPOT_MIN && power <= MINI_GOLF_SWEET_SPOT_MAX;
}
