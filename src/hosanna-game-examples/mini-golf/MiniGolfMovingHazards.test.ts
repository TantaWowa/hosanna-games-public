import { describe, expect, it } from 'vitest';
import type { MiniGolfBallBody } from './MiniGolfBallFlight';
import type { MiniGolfTile } from './MiniGolfTerrain';
import {
  MINI_GOLF_CAR_HIT_MAX_HEIGHT,
  MINI_GOLF_CAR_PUNT_SPEED_X,
  MINI_GOLF_CAR_PUNT_VZ,
  MINI_GOLF_CAR_SPEED,
  MINI_GOLF_MOLE_PERIOD_MS,
  MINI_GOLF_MOLE_THROW_SPEED,
  MINI_GOLF_WINDMILL_BLADE_COUNT,
  MINI_GOLF_WINDMILL_BLADE_LENGTH,
  MINI_GOLF_WINDMILL_SPEED_RAD_PER_SEC,
  applyMiniGolfCarHit,
  applyMiniGolfMoleCatch,
  applyMiniGolfWindmillDeflection,
  stepMiniGolfCar,
  stepMiniGolfMole,
  stepMiniGolfWindmill,
  type MiniGolfCarState,
  type MiniGolfHazardEnvironment,
  type MiniGolfMoleState,
  type MiniGolfWindmillState,
} from './MiniGolfMovingHazards';

function makeBall(centerX = 100, centerY = 100): MiniGolfBallBody {
  return {
    x: centerX - 9,
    y: centerY - 9,
    width: 18,
    height: 18,
    vx: 0,
    vy: 0,
    speed: 0,
    isMoving: true,
    z: 0,
    vz: 0,
    landingBiteScale: 1,
    lastSafeX: centerX - 9,
    lastSafeY: centerY - 9,
  };
}

function makeEnv(tileAt: (x: number, y: number) => MiniGolfTile, heightAt = (_x: number, _y: number) => 0): MiniGolfHazardEnvironment {
  return {
    getTileAt: tileAt,
    getGroundHeightAt: heightAt,
  };
}

function makeCar(): MiniGolfCarState {
  return {
    id: 'car-alpha',
    x: 100,
    y: 90,
    width: 56,
    height: 36,
    dirX: 1,
    speed: MINI_GOLF_CAR_SPEED,
    laneMinX: 0,
    laneMaxX: 0,
    hitCooldownUntilMs: 0,
  };
}

function makeWindmill(angleRad = 0): MiniGolfWindmillState {
  return {
    id: 'mill-alpha',
    hubX: 100,
    hubY: 100,
    angleRad,
    speedRadPerSec: MINI_GOLF_WINDMILL_SPEED_RAD_PER_SEC,
    bladeLength: MINI_GOLF_WINDMILL_BLADE_LENGTH,
    bladeCount: MINI_GOLF_WINDMILL_BLADE_COUNT,
  };
}

function makeMole(): MiniGolfMoleState {
  return {
    id: 'mole-alpha',
    x: 80,
    y: 80,
    width: 40,
    height: 40,
    phaseMs: 0,
    isUp: false,
    popRatio: 0,
    catchCooldownUntilMs: 0,
  };
}

describe('MiniGolfMovingHazards', () => {
  it('wraps right-moving cars after they fully exit their lane', () => {
    const car = makeCar();
    car.x = 459;
    car.laneMinX = 48;
    car.laneMaxX = 480;
    const env = makeEnv(() => {
      throw new Error('wrap-mode cars should not probe terrain');
    });

    stepMiniGolfCar(car, 0.1, env);

    expect(car.x).toBe(-8);
    expect(car.dirX).toBe(1);
  });

  it('wraps left-moving cars after they fully exit their lane', () => {
    const car = makeCar();
    car.dirX = -1;
    car.x = 12;
    car.laneMinX = 48;
    car.laneMaxX = 480;
    const env = makeEnv(() => {
      throw new Error('wrap-mode cars should not probe terrain');
    });

    stepMiniGolfCar(car, 0.1, env);

    expect(car.x).toBe(480);
    expect(car.dirX).toBe(-1);
  });

  it('falls back to ping-pong reversal without lane bounds and punts only low balls', () => {
    const car = makeCar();
    stepMiniGolfCar(car, 0.1, makeEnv((x) => (x >= 176 ? 'wall' : 'road')));

    expect(car.dirX).toBe(-1);
    expect(car.x).toBe(100);

    car.dirX = 1;
    const ball = makeBall(124, 108);
    const didHit = applyMiniGolfCarHit(car, ball, 1000);

    expect(didHit).toBe(true);
    expect(ball.vx).toBe(MINI_GOLF_CAR_PUNT_SPEED_X);
    expect(Math.abs(ball.vy)).toBe(90);
    expect(ball.vz).toBe(MINI_GOLF_CAR_PUNT_VZ);
    expect(ball.z).toBeGreaterThan(0);

    const airborneBall = makeBall(124, 108);
    airborneBall.z = MINI_GOLF_CAR_HIT_MAX_HEIGHT;
    const didHitAirborne = applyMiniGolfCarHit(makeCar(), airborneBall, 1000);

    expect(didHitAirborne).toBe(false);
    expect(airborneBall.vz).toBe(0);
  });

  it('advances windmills deterministically and deflects only in blade range', () => {
    const mill = makeWindmill();
    const duplicate = makeWindmill();

    stepMiniGolfWindmill(mill, 0.5);
    stepMiniGolfWindmill(duplicate, 0.25);
    stepMiniGolfWindmill(duplicate, 0.25);

    expect(mill.angleRad).toBeCloseTo(0.8, 6);
    expect(duplicate.angleRad).toBeCloseTo(mill.angleRad, 6);

    const deflectedMill = makeWindmill(0);
    const ball = makeBall(140, 100);
    ball.speed = 120;

    expect(applyMiniGolfWindmillDeflection(deflectedMill, ball)).toBe(true);
    expect(ball.speed).toBe(300);
    expect(Math.abs(ball.vx)).toBeLessThan(0.001);
    expect(ball.vy).toBeGreaterThan(299);

    const farBall = makeBall(180, 100);
    farBall.speed = 420;
    expect(applyMiniGolfWindmillDeflection(deflectedMill, farBall)).toBe(false);
    expect(farBall.speed).toBe(420);

    const highBall = makeBall(140, 100);
    highBall.z = 20;
    expect(applyMiniGolfWindmillDeflection(deflectedMill, highBall)).toBe(false);
  });

  it('keeps mole state pure by elapsed time and catches only while up', () => {
    const mole = makeMole();

    stepMiniGolfMole(mole, 400);
    const firstUp = { isUp: mole.isUp, popRatio: mole.popRatio };
    stepMiniGolfMole(mole, 1600);
    expect(mole.isUp).toBe(false);
    expect(mole.popRatio).toBe(0);
    stepMiniGolfMole(mole, 400);

    expect({ isUp: mole.isUp, popRatio: mole.popRatio }).toEqual(firstUp);
    expect(mole.isUp).toBe(true);
    expect(mole.popRatio).toBe(1);

    const caughtBall = makeBall(100, 100);
    expect(applyMiniGolfMoleCatch(mole, caughtBall, 400)).toBe(true);
    expect(caughtBall.speed).toBe(MINI_GOLF_MOLE_THROW_SPEED);
    expect(caughtBall.isMoving).toBe(true);

    const downMole = makeMole();
    stepMiniGolfMole(downMole, MINI_GOLF_MOLE_PERIOD_MS - 100);
    const safeBall = makeBall(100, 100);

    expect(downMole.isUp).toBe(false);
    expect(applyMiniGolfMoleCatch(downMole, safeBall, MINI_GOLF_MOLE_PERIOD_MS - 100)).toBe(false);
    expect(safeBall.speed).toBe(0);
  });
});
