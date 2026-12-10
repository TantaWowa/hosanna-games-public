import { describe, expect, it } from 'vitest';
import {
  MINI_GOLF_CLUB_ORDER,
  MINI_GOLF_SWEET_SPOT_MAX,
  MINI_GOLF_SWEET_SPOT_MIN,
  getMiniGolfClub,
  getMiniGolfShotLaunchVz,
  getMiniGolfShotLoft,
  getMiniGolfShotSpeed,
  isMiniGolfSweetSpotPower,
} from './MiniGolfClubs';

describe('MiniGolfClubs', () => {
  it('starts the cycle on the driver and includes the four core clubs', () => {
    expect(MINI_GOLF_CLUB_ORDER[0]).toBe('driver');
    expect(MINI_GOLF_CLUB_ORDER).toContain('iron');
    expect(MINI_GOLF_CLUB_ORDER).toContain('wedge');
    expect(MINI_GOLF_CLUB_ORDER[MINI_GOLF_CLUB_ORDER.indexOf('wedge') + 1]).toBe('chipper');
    expect(MINI_GOLF_CLUB_ORDER).toContain('putter');
  });

  it('gives every club a distinct feel: driver longest, wedge steepest, chipper shorter, putter grounded', () => {
    const driver = getMiniGolfClub('driver');
    const iron = getMiniGolfClub('iron');
    const wedge = getMiniGolfClub('wedge');
    const chipper = getMiniGolfClub('chipper');
    const putter = getMiniGolfClub('putter');

    expect(driver.maxSpeed).toBeGreaterThan(iron.maxSpeed);
    expect(iron.maxSpeed).toBeGreaterThan(wedge.maxSpeed);
    expect(chipper.maxSpeed).toBeLessThan(wedge.maxSpeed);
    expect(chipper.landingBiteScale).toBe(0.25);
    expect(getMiniGolfShotLoft(wedge, 1)).toBeGreaterThan(getMiniGolfShotLoft(iron, 1));
    expect(getMiniGolfShotLoft(putter, 1)).toBe(0);
    expect(getMiniGolfShotLaunchVz(putter, 1)).toBe(0);
  });

  it('scales the driver higher AND faster with power', () => {
    const driver = getMiniGolfClub('driver');
    expect(getMiniGolfShotSpeed(driver, 1)).toBeGreaterThan(getMiniGolfShotSpeed(driver, 0.3));
    expect(getMiniGolfShotLoft(driver, 1)).toBeGreaterThan(getMiniGolfShotLoft(driver, 0.3));
    expect(getMiniGolfShotLaunchVz(driver, 1)).toBeGreaterThan(getMiniGolfShotLaunchVz(driver, 0.3) * 2);
  });

  it('treats the sweet spot bounds as inclusive', () => {
    expect(isMiniGolfSweetSpotPower(MINI_GOLF_SWEET_SPOT_MIN - 0.001)).toBe(false);
    expect(isMiniGolfSweetSpotPower(MINI_GOLF_SWEET_SPOT_MIN)).toBe(true);
    expect(isMiniGolfSweetSpotPower((MINI_GOLF_SWEET_SPOT_MIN + MINI_GOLF_SWEET_SPOT_MAX) / 2)).toBe(true);
    expect(isMiniGolfSweetSpotPower(MINI_GOLF_SWEET_SPOT_MAX)).toBe(true);
    expect(isMiniGolfSweetSpotPower(MINI_GOLF_SWEET_SPOT_MAX + 0.001)).toBe(false);
  });
});
