import { describe, expect, it } from 'vitest';
import {
  MiniGolfBallBody,
  MiniGolfFlightEnvironment,
  MiniGolfFlightEvent,
  launchMiniGolfBall,
  stepMiniGolfBallFlight,
} from './MiniGolfBallFlight';
import { getMiniGolfClub, getMiniGolfShotLaunchVz, getMiniGolfShotSpeed } from './MiniGolfClubs';
import {
  MINI_GOLF_FLUME_CARRY_SPEED,
  MINI_GOLF_TIER_HEIGHT,
  MiniGolfTile,
  getMiniGolfTileGroundHeight,
  getMiniGolfRampUpDirection,
  isMiniGolfRampTile,
} from './MiniGolfTerrain';

const TILE = 48;
const STEP = 16 / 1000;

function makeBall(x = 100, y = 100): MiniGolfBallBody {
  return { x: x - 9, y: y - 9, width: 18, height: 18, lastSafeX: x - 9, lastSafeY: y - 9, vx: 0, vy: 0, z: 0, vz: 0, landingBiteScale: 1, speed: 0, isMoving: false };
}

function makeEnv(tileAtCell: (cellX: number, cellY: number) => MiniGolfTile): MiniGolfFlightEnvironment {
  return {
    getWorldWidth: () => 100 * TILE,
    getWorldHeight: () => 100 * TILE,
    getTileAt: (x, y) => tileAtCell(Math.floor(x / TILE), Math.floor(y / TILE)),
    // Same interpolation MiniGolfGame implements: tier height per tile, with
    // ramps sloping across their cell toward the up direction.
    getGroundHeightAt: (x, y) => {
      const cellX = Math.floor(x / TILE);
      const cellY = Math.floor(y / TILE);
      const tile = tileAtCell(cellX, cellY);
      if (isMiniGolfRampTile(tile)) {
        const up = getMiniGolfRampUpDirection(tile);
        const fracX = (x - cellX * TILE) / TILE;
        const fracY = (y - cellY * TILE) / TILE;
        const along = up.x !== 0 ? (up.x > 0 ? fracX : 1 - fracX) : (up.y > 0 ? fracY : 1 - fracY);
        return MINI_GOLF_TIER_HEIGHT * along;
      }
      return getMiniGolfTileGroundHeight(tile);
    },
  };
}

/** Run until the ball stops or maxSeconds elapse; returns all emitted events. */
function runToRest(ball: MiniGolfBallBody, env: MiniGolfFlightEnvironment, maxSeconds = 20): MiniGolfFlightEvent[] {
  const events: MiniGolfFlightEvent[] = [];
  for (let elapsed = 0; elapsed < maxSeconds && ball.isMoving; elapsed += STEP) {
    stepMiniGolfBallFlight(ball, STEP, env, events);
  }
  return events;
}

function countStepsToRest(ball: MiniGolfBallBody, env: MiniGolfFlightEnvironment, maxSeconds = 40): number {
  let steps = 0;
  for (let elapsed = 0; elapsed < maxSeconds && ball.isMoving; elapsed += STEP) {
    stepMiniGolfBallFlight(ball, STEP, env, []);
    steps++;
  }
  return steps;
}

const openFairway = makeEnv(() => 'fairway');

describe('MiniGolfBallFlight', () => {
  it('keeps an unlofted putt on the ground until it stops', () => {
    const ball = makeBall();
    launchMiniGolfBall(ball, 0, 300, 0, 1);
    let maxZ = 0;
    const events: MiniGolfFlightEvent[] = [];
    for (let elapsed = 0; elapsed < 20 && ball.isMoving; elapsed += STEP) {
      stepMiniGolfBallFlight(ball, STEP, openFairway, events);
      maxZ = Math.max(maxZ, ball.z);
    }
    expect(maxZ).toBe(0);
    expect(ball.isMoving).toBe(false);
    expect(events).toContain('stop');
  });

  it('bounces a grounded ball off a wall but lets a lofted shot clear it', () => {
    const wallColumn = makeEnv((cellX) => (cellX === 5 ? 'wall' : 'fairway'));

    const roller = makeBall();
    launchMiniGolfBall(roller, 0, 300, 0, 1);
    const rollerEvents = runToRest(roller, wallColumn);
    expect(rollerEvents).toContain('bounce');
    expect(roller.x + roller.width / 2).toBeLessThan(5 * TILE);

    const flyer = makeBall();
    launchMiniGolfBall(flyer, 0, 380, 280, 1);
    runToRest(flyer, wallColumn);
    expect(flyer.x + flyer.width / 2).toBeGreaterThan(6 * TILE);
  });

  it('lets a grounded ball roll through a tunnel but bounces a lofted shot off it', () => {
    const tunnelColumn = makeEnv((cellX) => (cellX === 5 ? 'tunnel' : 'fairway'));

    const roller = makeBall();
    launchMiniGolfBall(roller, 0, 300, 0, 1);
    const rollerEvents = runToRest(roller, tunnelColumn);
    expect(rollerEvents).not.toContain('bounce');
    expect(roller.x + roller.width / 2).toBeGreaterThan(6 * TILE);

    const flyer = makeBall();
    launchMiniGolfBall(flyer, 0, 380, 280, 1);
    const flyerEvents = runToRest(flyer, tunnelColumn);
    expect(flyerEvents).toContain('bounce');
    expect(flyer.x + flyer.width / 2).toBeLessThan(6 * TILE);
  });

  it('splashes a roller in water but lets a lofted shot carry over it', () => {
    const waterStrip = makeEnv((cellX) => (cellX === 5 ? 'water' : 'fairway'));

    const roller = makeBall();
    launchMiniGolfBall(roller, 0, 300, 0, 1);
    const rollerEvents = runToRest(roller, waterStrip);
    expect(rollerEvents).toContain('splash');
    expect(roller.isMoving).toBe(false);

    const flyer = makeBall();
    launchMiniGolfBall(flyer, 0, 380, 280, 1);
    const flyerEvents = runToRest(flyer, waterStrip);
    expect(flyerEvents).not.toContain('splash');
    expect(flyer.x + flyer.width / 2).toBeGreaterThan(6 * TILE);
  });

  it('splashes a lofted shot that lands on water', () => {
    // Wide water field beyond cell 4: any carry ends in the drink.
    const lake = makeEnv((cellX) => (cellX > 4 ? 'water' : 'fairway'));
    const flyer = makeBall();
    launchMiniGolfBall(flyer, 0, 380, 280, 1);
    const events = runToRest(flyer, lake);
    expect(events).toContain('splash');
    expect(flyer.isMoving).toBe(false);
  });

  it('deadens landings on sand but keeps them lively on the green', () => {
    const sand = makeEnv(() => 'sand');
    const green = makeEnv(() => 'green');

    const sandBall = makeBall();
    launchMiniGolfBall(sandBall, 0, 200, 280, 1);
    const sandEvents = runToRest(sandBall, sand);
    expect(sandEvents).not.toContain('bounce');

    const greenBall = makeBall();
    launchMiniGolfBall(greenBall, 0, 200, 280, 1);
    const greenEvents = runToRest(greenBall, green);
    expect(greenEvents).toContain('bounce');
  });

  it('uses landing bite scale to make a lofted shot sit down dead', () => {
    const green = makeEnv(() => 'green');

    const normalBall = makeBall();
    launchMiniGolfBall(normalBall, 0, 200, 280, 1);
    const normalEvents = runToRest(normalBall, green);
    expect(normalEvents).toContain('bounce');

    const bitingBall = makeBall();
    launchMiniGolfBall(bitingBall, 0, 200, 280, 0.25);
    const bitingEvents = runToRest(bitingBall, green);
    expect(bitingEvents).not.toContain('bounce');
    expect(bitingBall.isMoving).toBe(false);
  });

  it('bounces a roller off a plateau cliff but lets a lofted shot land on top', () => {
    const plateauField = makeEnv((cellX) => (cellX >= 5 ? 'plateau' : 'fairway'));

    const roller = makeBall();
    launchMiniGolfBall(roller, 0, 300, 0, 1);
    const rollerEvents = runToRest(roller, plateauField);
    expect(rollerEvents).toContain('bounce');
    expect(roller.x + roller.width / 2).toBeLessThan(5 * TILE);

    const flyer = makeBall();
    launchMiniGolfBall(flyer, 0, 380, 280, 1);
    runToRest(flyer, plateauField);
    expect(flyer.x + flyer.width / 2).toBeGreaterThan(5 * TILE);
    expect(flyer.z).toBe(0); // resting ON the plateau (z is local to the tier)
  });

  it('rolls off a plateau edge and drops to the lower tier', () => {
    // Ball starts ON the plateau (cells < 5) and rolls east off the edge.
    const shelf = makeEnv((cellX) => (cellX < 5 ? 'plateau' : 'fairway'));
    const ball = makeBall(4 * TILE + 24, 100);
    launchMiniGolfBall(ball, 0, 220, 0, 1);
    let maxZ = 0;
    const events: MiniGolfFlightEvent[] = [];
    for (let elapsed = 0; elapsed < 20 && ball.isMoving; elapsed += STEP) {
      stepMiniGolfBallFlight(ball, STEP, shelf, events);
      maxZ = Math.max(maxZ, ball.z);
    }
    // The drop converts the tier height into airborne z on the lower ground.
    expect(maxZ).toBeGreaterThan(MINI_GOLF_TIER_HEIGHT * 0.8);
    expect(ball.x + ball.width / 2).toBeGreaterThan(5 * TILE);
    expect(ball.isMoving).toBe(false);
    expect(ball.z).toBe(0);
  });

  it('climbs a ramp onto the plateau when hit hard, rolls back when hit softly', () => {
    // fairway (cells <5) -> ramp up east (cell 5) -> plateau (cells >5)
    const rampField = makeEnv((cellX) => (cellX < 5 ? 'fairway' : cellX === 5 ? 'rampE' : 'plateau'));

    const strong = makeBall(4 * TILE + 24, 100);
    launchMiniGolfBall(strong, 0, 420, 0, 1);
    const strongEvents = runToRest(strong, rampField);
    expect(strongEvents).not.toContain('bounce');
    expect(strong.x + strong.width / 2).toBeGreaterThan(6 * TILE);

    const weak = makeBall(4 * TILE + 24, 100);
    launchMiniGolfBall(weak, 0, 120, 0, 1);
    runToRest(weak, rampField);
    // Too little speed: the slope pull sends it back to the flat below.
    expect(weak.x + weak.width / 2).toBeLessThan(6 * TILE);
    expect(weak.isMoving).toBe(false);
  });

  it('carries a grounded ball east on a flume without stopping or updating last safe', () => {
    const flume = makeEnv(() => 'flumeE');
    const ball = makeBall(100, 100);
    ball.lastSafeX = 12;
    ball.lastSafeY = 34;
    launchMiniGolfBall(ball, 0, 0, 0, 1);
    const events: MiniGolfFlightEvent[] = [];

    for (let elapsed = 0; elapsed < 4; elapsed += STEP) {
      stepMiniGolfBallFlight(ball, STEP, flume, events);
    }

    expect(ball.vx).toBeGreaterThan(MINI_GOLF_FLUME_CARRY_SPEED * 0.9);
    expect(ball.vx).toBeLessThan(MINI_GOLF_FLUME_CARRY_SPEED);
    expect(Math.abs(ball.vy)).toBeLessThan(0.001);
    expect(ball.isMoving).toBe(true);
    expect(events).not.toContain('stop');
    expect(ball.lastSafeX).toBe(12);
    expect(ball.lastSafeY).toBe(34);
  });

  it('stops much sooner on honey and much later on ice than on fairway', () => {
    const fairway = makeBall();
    launchMiniGolfBall(fairway, 0, 430, 0, 1);
    const fairwaySteps = countStepsToRest(fairway, openFairway);

    const honey = makeBall();
    launchMiniGolfBall(honey, 0, 430, 0, 1);
    const honeySteps = countStepsToRest(honey, makeEnv(() => 'honey'));

    const ice = makeBall();
    launchMiniGolfBall(ice, 0, 430, 0, 1);
    const iceSteps = countStepsToRest(ice, makeEnv(() => 'ice'));

    expect(honeySteps).toBeLessThan(fairwaySteps * 0.35);
    expect(iceSteps).toBeGreaterThan(fairwaySteps * 5);
  });

  it('drops a dead ball stranded on an obstacle back at its last safe spot', () => {
    // A blocked landing can leave a slow ball sitting inside a wall cell; it
    // must take a drop instead of ricocheting in place forever.
    const wallField = makeEnv((cellX) => (cellX >= 5 ? 'wall' : 'fairway'));
    const ball = makeBall(100, 100);
    ball.x = 6 * TILE + 15; // stranded inside the wall field
    ball.y = 100 - 9;
    ball.vx = 20;
    ball.vy = 0;
    ball.speed = 20;
    ball.z = 0.1;
    ball.vz = 140;
    ball.isMoving = true;

    const events = runToRest(ball, wallField, 3);
    expect(ball.isMoving).toBe(false);
    expect(events).toContain('stop');
    expect(ball.x).toBe(ball.lastSafeX);
    expect(ball.y).toBe(ball.lastSafeY);
  });

  it('lets a fast embedded ball fly clear instead of ping-ponging inside the wall', () => {
    const wallColumn = makeEnv((cellX) => (cellX === 5 ? 'wall' : 'fairway'));
    const ball = makeBall(100, 100);
    ball.x = 5 * TILE + 15; // inside the wall column, moving fast east
    ball.y = 100 - 9;
    ball.vx = 260;
    ball.vy = 0;
    ball.speed = 260;
    ball.z = 4;
    ball.vz = 60;
    ball.isMoving = true;

    runToRest(ball, wallColumn, 5);
    expect(ball.isMoving).toBe(false);
    // Escaped east past the wall column rather than being trapped inside it.
    expect(ball.x + ball.width / 2).toBeGreaterThan(6 * TILE);
  });

  it('always settles a shot that comes down on top of a wide wall', () => {
    // Steep lob that clears the wall's air clearance then lands on it.
    const wallField = makeEnv((cellX) => (cellX >= 3 && cellX <= 12 ? 'wall' : 'fairway'));
    const ball = makeBall(2 * TILE + 24, 100);
    launchMiniGolfBall(ball, 0, 120, 420, 1);
    runToRest(ball, wallField, 15);
    expect(ball.isMoving).toBe(false);
    // Wherever it ended up, it is not resting inside the wall band.
    const restCell = Math.floor((ball.x + ball.width / 2) / TILE);
    expect(restCell < 3 || restCell > 12).toBe(true);
  });

  it('carries a full-power drive farther and higher than a full-power iron', () => {
    const driver = getMiniGolfClub('driver');
    const iron = getMiniGolfClub('iron');

    const driveBall = makeBall();
    launchMiniGolfBall(driveBall, 0, getMiniGolfShotSpeed(driver, 1), getMiniGolfShotLaunchVz(driver, 1), driver.landingBiteScale);
    let driveApex = 0;
    for (let elapsed = 0; elapsed < 20 && driveBall.isMoving; elapsed += STEP) {
      stepMiniGolfBallFlight(driveBall, STEP, openFairway, []);
      driveApex = Math.max(driveApex, driveBall.z);
    }

    const ironBall = makeBall();
    launchMiniGolfBall(ironBall, 0, getMiniGolfShotSpeed(iron, 1), getMiniGolfShotLaunchVz(iron, 1), iron.landingBiteScale);
    let ironApex = 0;
    for (let elapsed = 0; elapsed < 20 && ironBall.isMoving; elapsed += STEP) {
      stepMiniGolfBallFlight(ironBall, STEP, openFairway, []);
      ironApex = Math.max(ironApex, ironBall.z);
    }

    expect(driveBall.x).toBeGreaterThan(ironBall.x);
    expect(driveApex).toBeGreaterThan(ironApex);
  });
});
