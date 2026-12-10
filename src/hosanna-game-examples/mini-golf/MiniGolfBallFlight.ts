/**
 * Ball physics: horizontal roll + a vertical flight axis (z, vz) under
 * gravity. Terrain rules come from MiniGolfTerrain:
 * - grounded balls are stopped by walls/bumpers/gates, pass through tunnels,
 *   and splash the moment they roll onto water;
 * - airborne balls clear walls/bumpers above their heights, always bounce off
 *   tunnels and gates, and fly safely over water — but splash if they LAND
 *   on it;
 * - touchdown bounces scale with the tile (sand deadens, green is lively).
 *
 * Elevation: `z` is always height above the ball's LOCAL ground tier, and the
 * environment reports ground height per position. Crossing between tiers
 * re-bases z by the ground delta, which yields all three cliff behaviors from
 * one rule: a low ball bounces off the cliff face, a lofted ball carries onto
 * the plateau, and rolling off an edge converts the drop into airborne z.
 * Ramps interpolate ground height across their tile and pull rolling balls
 * down-slope, so uphill putts bleed speed and can roll back.
 *
 * The module is stateless: it mutates the ball body it is given and reports
 * what happened through the caller's events array.
 */

import {
  MINI_GOLF_FLUME_CARRY_SPEED,
  MINI_GOLF_FLUME_PULL,
  MiniGolfTile,
  getMiniGolfRampUpDirection,
  getMiniGolfTileFlowDirection,
  getMiniGolfTileLandingRestitution,
  getMiniGolfTileRollFriction,
  isMiniGolfAirBlockingTile,
  isMiniGolfFlumeTile,
  isMiniGolfGroundBlockingTile,
  isMiniGolfRampTile,
} from './MiniGolfTerrain';

export const MINI_GOLF_GRAVITY = 780;
export const MINI_GOLF_STOP_SPEED = 18;

const WALL_AXIS_RESTITUTION = 0.78;
const WALL_DIAGONAL_RESTITUTION = 0.72;
/** Below this rebound the touchdown settles into a roll instead of bouncing. */
const GROUND_BOUNCE_MIN_VZ = 95;
/** Horizontal speed kept through each ground bounce. */
const GROUND_BOUNCE_GRIP = 0.85;
/** Ricochet applied when a ball comes down on top of a wall/bumper. */
const BLOCKED_LANDING_KICK_VZ = 140;
const BLOCKED_LANDING_REBOUND = 0.55;
/** Ground rising more than this in one step is a cliff face, not a ramp. */
const CLIFF_STEP = 18;
/** Down-slope pull on a ball rolling on a ramp (px/s²). */
const RAMP_SLOPE_ACCEL = 240;
/** An embedded ball slower than this cannot escape on its own — drop it at
 * the last safe spot instead of letting it ricochet in place forever. */
const MIN_EMBED_ESCAPE_SPEED = 60;

export interface MiniGolfBallBody {
  x: number;
  y: number;
  width: number;
  height: number;
  vx: number;
  vy: number;
  speed: number;
  isMoving: boolean;
  /** Height above the local ground tier (world px). */
  z: number;
  /** Vertical speed (world px/s, positive = rising). */
  vz: number;
  /** Club-controlled touchdown bite: 1 = normal tile bounce, lower = deader landing. */
  landingBiteScale: number;
  /** Last position resting on open ground — the drop spot if the ball ever
   * ends up embedded in an obstacle (e.g. dead on top of a wall). */
  lastSafeX: number;
  lastSafeY: number;
}

export type MiniGolfFlightEvent = 'bounce' | 'splash' | 'stop';

/**
 * Method-based (Roku covenant: class method calls are cheap, closures are
 * not) — MiniGolfGame implements this directly so stepping allocates nothing.
 */
export interface MiniGolfFlightEnvironment {
  getWorldWidth(): number;
  getWorldHeight(): number;
  getTileAt(x: number, y: number): MiniGolfTile;
  /** Ground height (world px) at a position; ramps interpolate inside their tile. */
  getGroundHeightAt(x: number, y: number): number;
}

export function launchMiniGolfBall(ball: MiniGolfBallBody, angleRadians: number, speed: number, launchVz: number, landingBiteScale: number): void {
  ball.vx = Math.cos(angleRadians) * speed;
  ball.vy = Math.sin(angleRadians) * speed;
  ball.speed = speed;
  ball.z = 0;
  ball.vz = launchVz;
  ball.landingBiteScale = landingBiteScale;
  ball.isMoving = true;
}

/** Advance the ball by dt seconds. Events are appended to `events`. */
export function stepMiniGolfBallFlight(ball: MiniGolfBallBody, dt: number, env: MiniGolfFlightEnvironment, events: MiniGolfFlightEvent[]): void {
  const previousX = ball.x;
  const previousY = ball.y;
  const previousGround = env.getGroundHeightAt(previousX + ball.width / 2, previousY + ball.height / 2);
  const startAirborne = ball.z > 0 || ball.vz > 0;
  const startTile = env.getTileAt(previousX + ball.width / 2, previousY + ball.height / 2);
  // Embedded in an obstacle (a dead blocked landing left the ball on top of a
  // wall, or it was shoved out of bounds): fast balls fly free until clear;
  // slow ones take a drop at the last safe resting spot — never the endless
  // in-place ricochet.
  const startEmbedded = startAirborne ? isMiniGolfAirBlockingTile(startTile, ball.z) : isMiniGolfGroundBlockingTile(startTile);
  if (startEmbedded && ball.speed < MIN_EMBED_ESCAPE_SPEED) {
    ball.x = ball.lastSafeX;
    ball.y = ball.lastSafeY;
    ball.vx = 0;
    ball.vy = 0;
    ball.speed = 0;
    ball.z = 0;
    ball.vz = 0;
    ball.isMoving = false;
    events.push('stop');
    return;
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  const wasAirborne = startAirborne;
  if (wasAirborne) {
    ball.z += ball.vz * dt;
    ball.vz -= MINI_GOLF_GRAVITY * dt;
  }

  const centerX = ball.x + ball.width / 2;
  const centerY = ball.y + ball.height / 2;
  const tile = env.getTileAt(centerX, centerY);

  if (!wasAirborne && tile === 'water') {
    ball.vx = 0;
    ball.vy = 0;
    ball.speed = 0;
    ball.z = 0;
    ball.vz = 0;
    ball.isMoving = false;
    events.push('splash');
    return;
  }

  if (!startEmbedded && isBlockedAt(env, centerX, centerY, ball.z, previousGround, wasAirborne)) {
    ball.x = previousX;
    ball.y = previousY;
    const probeX = previousX + ball.width / 2 + ball.vx * dt;
    const probeY = previousY + ball.height / 2 + ball.vy * dt;
    const blockedX = isBlockedAt(env, probeX, previousY + ball.height / 2, ball.z, previousGround, wasAirborne);
    const blockedY = isBlockedAt(env, previousX + ball.width / 2, probeY, ball.z, previousGround, wasAirborne);
    if (blockedX) {
      ball.vx = -ball.vx * WALL_AXIS_RESTITUTION;
    }
    if (blockedY) {
      ball.vy = -ball.vy * WALL_AXIS_RESTITUTION;
    }
    if (!blockedX && !blockedY) {
      ball.vx = -ball.vx * WALL_DIAGONAL_RESTITUTION;
      ball.vy = -ball.vy * WALL_DIAGONAL_RESTITUTION;
    }
    events.push('bounce');
  }

  // Re-base z onto the ground tier under the (possibly reverted) position.
  // Climbing a ramp nudges z negative (clamped back to the surface); rolling
  // off a cliff edge leaves z positive and the ball simply starts falling.
  const ground = env.getGroundHeightAt(ball.x + ball.width / 2, ball.y + ball.height / 2);
  if (ground !== previousGround) {
    ball.z += previousGround - ground;
    if (ball.z < 0) {
      ball.z = 0;
    }
  }

  if (wasAirborne && ball.z <= 0 && ball.vz <= 0) {
    touchDown(ball, env, events);
  }

  const restingTile = env.getTileAt(ball.x + ball.width / 2, ball.y + ball.height / 2);
  const isRampRestingTile = isMiniGolfRampTile(restingTile);
  const isFlumeRestingTile = isMiniGolfFlumeTile(restingTile);
  if (ball.z <= 0) {
    const friction = getMiniGolfTileRollFriction(restingTile);
    ball.vx *= Math.max(0, 1 - friction * dt);
    ball.vy *= Math.max(0, 1 - friction * dt);
    if (isRampRestingTile) {
      const up = getMiniGolfRampUpDirection(restingTile);
      ball.vx -= up.x * RAMP_SLOPE_ACCEL * dt;
      ball.vy -= up.y * RAMP_SLOPE_ACCEL * dt;
    }
    if (isFlumeRestingTile) {
      const flow = getMiniGolfTileFlowDirection(restingTile);
      const blend = Math.min(1, MINI_GOLF_FLUME_PULL * dt);
      ball.vx += (flow.x * MINI_GOLF_FLUME_CARRY_SPEED - ball.vx) * blend;
      ball.vy += (flow.y * MINI_GOLF_FLUME_CARRY_SPEED - ball.vy) * blend;
    }
  }

  ball.x = clamp(ball.x, 0, env.getWorldWidth() - ball.width);
  ball.y = clamp(ball.y, 0, env.getWorldHeight() - ball.height);
  ball.speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);

  // Remember the newest open resting spot (flat, dry, unblocked) — the drop
  // target if a later shot strands the ball inside an obstacle.
  if (ball.z <= 0 && !isMiniGolfGroundBlockingTile(restingTile) && restingTile !== 'water' && !isRampRestingTile && !isFlumeRestingTile) {
    ball.lastSafeX = ball.x;
    ball.lastSafeY = ball.y;
  }

  // Ramps and flumes never host a resting ball: their motion keeps it rolling
  // until it reaches flat ground on either tier.
  if (ball.z <= 0 && ball.vz <= 0 && ball.speed < MINI_GOLF_STOP_SPEED && !isRampRestingTile && !isFlumeRestingTile) {
    ball.vx = 0;
    ball.vy = 0;
    ball.speed = 0;
    ball.z = 0;
    ball.vz = 0;
    ball.isMoving = false;
    events.push('stop');
  }
}

function touchDown(ball: MiniGolfBallBody, env: MiniGolfFlightEnvironment, events: MiniGolfFlightEvent[]): void {
  const impactVz = ball.vz;
  const tile = env.getTileAt(ball.x + ball.width / 2, ball.y + ball.height / 2);
  if (tile === 'water') {
    ball.vx = 0;
    ball.vy = 0;
    ball.speed = 0;
    ball.z = 0;
    ball.vz = 0;
    ball.isMoving = false;
    events.push('splash');
    return;
  }
  if (isMiniGolfGroundBlockingTile(tile)) {
    // Came down on top of a wall/bumper: clip the top and ricochet back.
    ball.vx = -ball.vx * BLOCKED_LANDING_REBOUND;
    ball.vy = -ball.vy * BLOCKED_LANDING_REBOUND;
    ball.z = 0.1;
    ball.vz = BLOCKED_LANDING_KICK_VZ;
    events.push('bounce');
    return;
  }
  const reboundVz = -impactVz * getMiniGolfTileLandingRestitution(tile) * ball.landingBiteScale;
  if (reboundVz > GROUND_BOUNCE_MIN_VZ) {
    ball.z = 0.1;
    ball.vz = reboundVz;
    ball.vx *= GROUND_BOUNCE_GRIP;
    ball.vy *= GROUND_BOUNCE_GRIP;
    events.push('bounce');
    return;
  }
  ball.z = 0;
  ball.vz = 0;
}

/** Blocked by a wall/tunnel/gate tile at this height, or by a cliff face
 * (ground rising by more than a ramp step while the ball is below the rise). */
function isBlockedAt(env: MiniGolfFlightEnvironment, x: number, y: number, z: number, fromGround: number, airborne: boolean): boolean {
  const tile = env.getTileAt(x, y);
  if (airborne ? isMiniGolfAirBlockingTile(tile, z) : isMiniGolfGroundBlockingTile(tile)) {
    return true;
  }
  const rise = env.getGroundHeightAt(x, y) - fromGround;
  return rise > CLIFF_STEP && z < rise;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}
