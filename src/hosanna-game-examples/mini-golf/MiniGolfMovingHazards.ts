import type { MiniGolfBallBody } from './MiniGolfBallFlight';
import { isMiniGolfGroundBlockingTile, type MiniGolfTile } from './MiniGolfTerrain';

export const MINI_GOLF_CAR_SPEED = 220;
export const MINI_GOLF_CAR_HIT_MAX_HEIGHT = 24;
export const MINI_GOLF_CAR_HIT_COOLDOWN_MS = 500;
export const MINI_GOLF_CAR_PUNT_SPEED_X = 460;
export const MINI_GOLF_CAR_PUNT_LATERAL_SPEED = 90;
export const MINI_GOLF_CAR_PUNT_VZ = 300;

export const MINI_GOLF_WINDMILL_SPEED_RAD_PER_SEC = 1.6;
export const MINI_GOLF_WINDMILL_BLADE_LENGTH = 66;
export const MINI_GOLF_WINDMILL_BLADE_COUNT = 4;
export const MINI_GOLF_WINDMILL_HIT_MAX_HEIGHT = 20;

export const MINI_GOLF_MOLE_PERIOD_MS = 2600;
export const MINI_GOLF_MOLE_UP_MS = 1100;
export const MINI_GOLF_MOLE_POP_MS = 220;
export const MINI_GOLF_MOLE_THROW_SPEED = 300;
export const MINI_GOLF_MOLE_CATCH_MAX_HEIGHT = 26;
export const MINI_GOLF_MOLE_CATCH_COOLDOWN_MS = 900;

const TWO_PI = Math.PI * 2;
const WINDMILL_MIN_RADIUS = 14;
const WINDMILL_HIT_ANGLE_RAD = 0.3;

export interface MiniGolfHazardEnvironment {
  getTileAt(x: number, y: number): MiniGolfTile;
  getGroundHeightAt(x: number, y: number): number;
}

export interface MiniGolfHazardRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MiniGolfCarState extends MiniGolfHazardRect {
  id: string;
  dirX: 1 | -1;
  speed: number;
  laneMinX: number;
  laneMaxX: number;
  hitCooldownUntilMs: number;
}

/** Wraps along authored road lanes; falls back to ping-pong probing off-road. */
export function stepMiniGolfCar(car: MiniGolfCarState, dt: number, env: MiniGolfHazardEnvironment): void {
  const nextX = car.x + car.dirX * car.speed * dt;
  if (car.laneMaxX > car.laneMinX) {
    car.x = nextX;
    if (car.dirX === 1) {
      if (car.x > car.laneMaxX) {
        car.x = car.laneMinX - car.width;
      }
    } else if (car.x + car.width < car.laneMinX) {
      car.x = car.laneMaxX;
    }
    return;
  }
  const leadX = nextX + car.width / 2 + car.dirX * car.width / 2;
  const leadY = car.y + car.height / 2;
  const tile = env.getTileAt(leadX, leadY);
  const heightHere = env.getGroundHeightAt(car.x + car.width / 2, car.y + car.height / 2);
  const heightAhead = env.getGroundHeightAt(leadX, leadY);
  if (isMiniGolfGroundBlockingTile(tile) || tile === 'water' || heightAhead !== heightHere) {
    car.dirX = car.dirX === 1 ? -1 : 1;
    return;
  }
  car.x = nextX;
}

/** Punts a grounded overlapping ball. The caller owns score, sounds, and messages. */
export function applyMiniGolfCarHit(car: MiniGolfCarState, ball: MiniGolfBallBody, elapsedMs: number): boolean {
  if (elapsedMs < car.hitCooldownUntilMs || ball.z >= MINI_GOLF_CAR_HIT_MAX_HEIGHT || !rectsOverlap(car, ball)) {
    return false;
  }
  const lateral = hashString(car.id) % 2 === 0 ? MINI_GOLF_CAR_PUNT_LATERAL_SPEED : -MINI_GOLF_CAR_PUNT_LATERAL_SPEED;
  ball.vx = car.dirX * MINI_GOLF_CAR_PUNT_SPEED_X;
  ball.vy = lateral;
  ball.vz = MINI_GOLF_CAR_PUNT_VZ;
  ball.z = 0.1;
  ball.speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
  ball.isMoving = true;
  car.hitCooldownUntilMs = elapsedMs + MINI_GOLF_CAR_HIT_COOLDOWN_MS;
  return true;
}

export interface MiniGolfWindmillState {
  id: string;
  hubX: number;
  hubY: number;
  angleRad: number;
  speedRadPerSec: number;
  bladeLength: number;
  bladeCount: number;
}

export function stepMiniGolfWindmill(mill: MiniGolfWindmillState, dt: number): void {
  mill.angleRad = normalizeRadians(mill.angleRad + mill.speedRadPerSec * dt);
}

/** Deflects a low ball touched by a blade into the blade's tangential direction. */
export function applyMiniGolfWindmillDeflection(mill: MiniGolfWindmillState, ball: MiniGolfBallBody): boolean {
  if (ball.z >= MINI_GOLF_WINDMILL_HIT_MAX_HEIGHT) {
    return false;
  }
  const centerX = ball.x + ball.width / 2;
  const centerY = ball.y + ball.height / 2;
  const dx = centerX - mill.hubX;
  const dy = centerY - mill.hubY;
  const distance = Math.sqrt(dx * dx + dy * dy);
  if (distance < WINDMILL_MIN_RADIUS || distance > mill.bladeLength) {
    return false;
  }
  const bladeCount = Math.max(1, mill.bladeCount);
  const bladeSpacing = TWO_PI / bladeCount;
  const bearing = Math.atan2(dy, dx);
  const fromFirstBlade = normalizeSignedRadians(bearing - mill.angleRad);
  const bladeOffset = Math.round(fromFirstBlade / bladeSpacing);
  const nearestBladeAxis = mill.angleRad + bladeOffset * bladeSpacing;
  const angularDistance = Math.abs(normalizeSignedRadians(bearing - nearestBladeAxis));
  if (angularDistance >= WINDMILL_HIT_ANGLE_RAD) {
    return false;
  }
  const speed = Math.max(ball.speed, 300);
  ball.vx = -Math.sin(nearestBladeAxis) * speed;
  ball.vy = Math.cos(nearestBladeAxis) * speed;
  ball.speed = speed;
  ball.isMoving = true;
  return true;
}

export interface MiniGolfMoleState extends MiniGolfHazardRect {
  id: string;
  phaseMs: number;
  isUp: boolean;
  popRatio: number;
  catchCooldownUntilMs: number;
}

/** Pure time-based mole cycle; callers provide the deterministic id-derived phase. */
export function stepMiniGolfMole(mole: MiniGolfMoleState, elapsedMs: number): void {
  const cycle = positiveModulo(elapsedMs + mole.phaseMs, MINI_GOLF_MOLE_PERIOD_MS);
  mole.isUp = cycle < MINI_GOLF_MOLE_UP_MS;
  if (!mole.isUp) {
    mole.popRatio = 0;
    return;
  }
  if (cycle < MINI_GOLF_MOLE_POP_MS) {
    mole.popRatio = cycle / MINI_GOLF_MOLE_POP_MS;
  } else if (cycle > MINI_GOLF_MOLE_UP_MS - MINI_GOLF_MOLE_POP_MS) {
    mole.popRatio = (MINI_GOLF_MOLE_UP_MS - cycle) / MINI_GOLF_MOLE_POP_MS;
  } else {
    mole.popRatio = 1;
  }
}

export function applyMiniGolfMoleCatch(mole: MiniGolfMoleState, ball: MiniGolfBallBody, elapsedMs: number): boolean {
  if (!mole.isUp || elapsedMs < mole.catchCooldownUntilMs || ball.z > MINI_GOLF_MOLE_CATCH_MAX_HEIGHT || !rectsOverlap(mole, ball)) {
    return false;
  }
  const angle = deterministicAngle(mole.id, elapsedMs);
  const radians = angle * Math.PI / 180;
  ball.x = mole.x + mole.width / 2 - ball.width / 2;
  ball.y = mole.y + mole.height / 2 - ball.height / 2;
  ball.vx = Math.cos(radians) * MINI_GOLF_MOLE_THROW_SPEED;
  ball.vy = Math.sin(radians) * MINI_GOLF_MOLE_THROW_SPEED;
  ball.vz = 0;
  ball.z = 0;
  ball.speed = MINI_GOLF_MOLE_THROW_SPEED;
  ball.isMoving = true;
  mole.catchCooldownUntilMs = elapsedMs + MINI_GOLF_MOLE_CATCH_COOLDOWN_MS;
  return true;
}

function rectsOverlap(left: MiniGolfHazardRect, right: MiniGolfHazardRect): boolean {
  return left.x < right.x + right.width &&
    left.x + left.width > right.x &&
    left.y < right.y + right.height &&
    left.y + left.height > right.y;
}

function deterministicAngle(id: string, elapsedMs: number): number {
  let hash = Math.floor(elapsedMs / 97);
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) % 360;
  }
  return positiveModulo(hash + 18, 360);
}

function hashString(id: string): number {
  let hash = 17;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) % 2147483647;
  }
  return hash;
}

function normalizeRadians(radians: number): number {
  return positiveModulo(radians, TWO_PI);
}

function normalizeSignedRadians(radians: number): number {
  const normalized = normalizeRadians(radians);
  return normalized > Math.PI ? normalized - TWO_PI : normalized;
}

function positiveModulo(value: number, modulus: number): number {
  return ((value % modulus) + modulus) % modulus;
}
