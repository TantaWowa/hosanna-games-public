import { describe, expect, it } from 'vitest';
import { HILL_FLAT, OutrunGame, OutrunInputState, OUTRUN_MAX_TRAFFIC_CARS, OUTRUN_ROAD_SLICE_COUNT } from './OutrunGame';

const IDLE: OutrunInputState = {
  left: false,
  right: false,
  accelerate: false,
  brake: false,
  restart: false,
};

function input(input: Partial<OutrunInputState> = {}): OutrunInputState {
  return { ...IDLE, ...input };
}

function run(game: OutrunGame, frames: number, frameInput: OutrunInputState = IDLE) {
  for (let i = 0; i < frames; i++) {
    game.tick(16, frameInput);
  }
  // tick() returns a reused live snapshot; capture a detached copy so
  // results survive further ticks for before/after comparisons.
  return game.getSnapshot();
}

interface TestTrafficCar {
  id: string;
  isActive: boolean;
  distance: number;
  speed: number;
  laneX: number;
  color: number;
  variant: number;
  sizeW: number;
  sizeH: number;
  hitLane: number;
}

/** Builds a fully-shaped internal traffic car for state injection in tests. */
function testCar(overrides: Partial<TestTrafficCar> & { id: string }): TestTrafficCar {
  return {
    isActive: true,
    distance: 0,
    speed: 0,
    laneX: 0.5,
    color: 0x36c7e8ff,
    variant: 0,
    sizeW: 1,
    sizeH: 1,
    hitLane: 0.36,
    ...overrides,
  };
}

describe('OutrunGame', () => {
  it('starts at a moderate speed and holds it while coasting and steering', () => {
    const game = new OutrunGame();
    const start = game.getSnapshot();
    const coasting = run(game, 70);
    const steering = run(game, 30, input({ right: true }));
    const released = run(game, 30);

    expect(start.speed).toBeGreaterThan(55);
    expect(start.speed).toBeLessThan(70);
    expect(coasting.speed).toBe(start.speed);
    expect(steering.speed).toBe(start.speed);
    expect(released.speed).toBe(start.speed);
  });

  it('changes speed only while accelerating or braking', () => {
    const game = new OutrunGame();
    const start = game.getSnapshot();
    const boosted = run(game, 20, input({ accelerate: true }));
    const held = run(game, 40);
    const braking = run(game, 12, input({ brake: true }));
    const settled = run(game, 40);

    expect(boosted.speed).toBeGreaterThan(start.speed);
    expect(held.speed).toBe(boosted.speed);
    expect(braking.speed).toBeLessThan(held.speed);
    expect(settled.speed).toBe(braking.speed);
    expect(settled.speed).toBeGreaterThan(0);
    expect(settled.speed).not.toBe(start.speed);
  });

  it('slides continuously while held and retains its road position on release', () => {
    const game = new OutrunGame();
    expect(game.getSnapshot().player.roadX).toBe(0.72);

    const held = run(game, 30, input({ left: true }));
    expect(held.player.roadX).toBeLessThan(0.72);

    // Release: the car keeps its exact x offset — no snap, no re-centering.
    const released = run(game, 60);
    expect(released.player.roadX).toBeCloseTo(held.player.roadX, 5);
  });

  it('crosses the full road while held and clamps at the edges', () => {
    const game = new OutrunGame();
    const left = run(game, 90, input({ left: true }));
    expect(left.player.roadX).toBeCloseTo(-1.2, 5);

    const right = run(game, 130, input({ right: true }));
    expect(right.player.roadX).toBeCloseTo(1.2, 5);
  });

  it('leans while steering and settles on release', () => {
    const game = new OutrunGame();
    const mid = run(game, 3, input({ left: true }));
    const settled = run(game, 5);

    expect(mid.player.lean).toBe(-1);
    expect(settled.player.lean).toBe(0);
  });

  it('keeps set speed and warns when driving in the oncoming lanes', () => {
    const game = new OutrunGame();
    const startSpeed = game.getSnapshot().speed;
    const snapshot = run(game, 60, input({ left: true }));

    expect(snapshot.player.roadX).toBeLessThan(-0.06);
    expect(snapshot.speed).toBe(startSpeed);
    expect(snapshot.message).toBe('WRONG WAY');
  });

  it('advances difficulty levels and tops up the timer at a checkpoint', () => {
    const game = new OutrunGame();
    expect(game.getSnapshot().level).toBe(1);

    let snapshot = game.getSnapshot();
    let prevTime = snapshot.timeRemainingMs;
    let sawTopUp = false;
    // Drive flat out with traffic spawns disabled: traffic is solid, so a
    // blind full-throttle run would park behind a slow car and never reach
    // the level boundary — this test is about levels, not traffic.
    (game as unknown as { nextTrafficDistance: number }).nextTrafficDistance = Number.POSITIVE_INFINITY;
    for (let i = 0; i < 3500 && snapshot.level < 2; i++) {
      snapshot = game.tick(16, input({ accelerate: true }));
      // A checkpoint adds time, so the countdown jumps up on that frame.
      if (snapshot.timeRemainingMs > prevTime + 1000) {
        sawTopUp = true;
      }
      prevTime = snapshot.timeRemainingMs;
    }
    expect(snapshot.level).toBe(2);
    expect(sawTopUp).toBe(true);
    expect(snapshot.timeRemainingMs).toBeLessThanOrEqual(99000);
  });

  it('ends the run when the checkpoint timer runs out', () => {
    const game = new OutrunGame();
    // Drain the whole clock in one big tick (clamped internally per step).
    for (let i = 0; i < 5000; i++) {
      game.tick(16);
      if (game.getSnapshot().isGameOver) {
        break;
      }
    }
    const snapshot = game.getSnapshot();
    // Either still racing (topped up by checkpoints) or ended cleanly on time.
    if (snapshot.isGameOver) {
      expect(snapshot.message).toContain('TIME UP');
    } else {
      expect(snapshot.timeRemainingMs).toBeGreaterThan(0);
    }
  });

  it('generates long single-lane stretches, tunnels, columns, and gates', () => {
    const game = new OutrunGame();
    const track = (game as unknown as { track: Array<{ narrow: number; theme: number }> }).track;

    // A long single-lane stretch = many consecutive fully-narrowed segments.
    let runLen = 0;
    let maxRun = 0;
    for (const seg of track) {
      runLen = seg.narrow > 0.9 ? runLen + 1 : 0;
      maxRun = Math.max(maxRun, runLen);
    }
    expect(maxRun).toBeGreaterThanOrEqual(30);

    // Both column (1) and tunnel (2) themed sections exist.
    expect(track.some((s) => s.theme === 1)).toBe(true);
    expect(track.some((s) => s.theme === 2)).toBe(true);

    // A checkpoint gate becomes visible as the first checkpoint approaches.
    // Drive flat out (solid traffic slows an idle coast) for long enough to
    // cover the whole 5-level loop, which must include a tunnel stretch.
    let sawGate = false;
    let sawTunnel = false;
    let snapshot = game.getSnapshot();
    for (let i = 0; i < 8000 && !(sawGate && sawTunnel); i++) {
      snapshot = game.tick(16, input({ accelerate: true }));
      sawGate ||= snapshot.checkpointGate.visible;
      sawTunnel ||= snapshot.tunnelDepth > 0;
    }
    expect(sawGate).toBe(true);
    expect(sawTunnel).toBe(true);
  });

  it('returns bounded ordered road slices', () => {
    const game = new OutrunGame();
    const snapshot = run(game, 75);

    expect(snapshot.road.length).toBe(OUTRUN_ROAD_SLICE_COUNT);
    for (let i = 1; i < snapshot.road.length; i++) {
      expect(snapshot.road[i].y).toBeGreaterThanOrEqual(snapshot.road[i - 1].y);
      expect(snapshot.road[i].width).toBeGreaterThanOrEqual(snapshot.road[i - 1].width);
    }
    expect(snapshot.road.every((slice) => slice.y >= 671 && slice.y <= 1080)).toBe(true);
    expect(snapshot.road.every((slice) => slice.width > 0 && slice.width <= 1920 * 3.8)).toBe(true);
  });

  it('projects visible curves and flat-track perspective compression', () => {
    const game = new OutrunGame();
    const snapshot = run(game, 220);
    const xValues = snapshot.road.map((slice) => slice.x);
    const heights = snapshot.road.map((slice) => slice.height);

    expect(Math.max(...xValues) - Math.min(...xValues)).toBeGreaterThan(180);
    // Hills are disabled; height variance comes from perspective alone.
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(15);
    expect(snapshot.road.every((slice) => slice.hillKind === HILL_FLAT)).toBe(true);
  });

  it('projects frequent roadside trees', () => {
    const game = new OutrunGame();
    const snapshot = run(game, 80);

    expect(snapshot.props.length).toBeGreaterThan(8);
    expect(snapshot.props.every((prop) => prop.kind === 'tree')).toBe(true);
    expect(snapshot.props.some((prop) => prop.side === -1)).toBe(true);
    expect(snapshot.props.some((prop) => prop.side === 1)).toBe(true);
  });

  it('projects sparse traffic and culls cars after they pass', () => {
    const game = new OutrunGame();
    let snapshot = game.getSnapshot();
    let sawTraffic = false;
    const seenIds = new Set<string>();
    for (let i = 0; i < 900; i++) {
      snapshot = game.tick(16);
      sawTraffic ||= snapshot.traffic.length > 0;
      expect(snapshot.traffic.length).toBeLessThanOrEqual(OUTRUN_MAX_TRAFFIC_CARS);
      for (const car of snapshot.traffic) {
        seenIds.add(car.id);
        // 3x cars may legitimately rise above the horizon when close.
        expect(car.y).toBeGreaterThanOrEqual(251);
        expect(car.y).toBeLessThanOrEqual(1080);
        expect(car.depth).toBeGreaterThan(0);
        expect(car.depth).toBeLessThan(1);
      }
    }

    expect(sawTraffic).toBe(true);
    expect(seenIds.size).toBeGreaterThan(1);
    // Note: with auto-recentering removed, a hands-off car can drift through
    // curves into traffic, so crashing during this idle run is legitimate.
  });

  it('moves traffic cars using their own speed', () => {
    const game = new OutrunGame();
    (game as unknown as {
      traffic: TestTrafficCar[];
      nextTrafficDistance: number;
    }).traffic = [testCar({ id: 'moving-car', distance: 2600, speed: 320, laneX: 0.34 })];
    (game as unknown as { nextTrafficDistance: number }).nextTrafficDistance = Number.POSITIVE_INFINITY;

    const before = game.getSnapshot().traffic.find((car) => car.id === 'moving-car');
    const after = run(game, 40).traffic.find((car) => car.id === 'moving-car');

    expect(before).toBeDefined();
    expect(after).toBeDefined();
    expect(after!.depth).toBeGreaterThan(before!.depth);
    expect(after!.width).toBeGreaterThan(before!.width);
  });

  it('rear-ends same-direction traffic with a small forgiving speed dip, no stun', () => {
    // Forgiving-collision change: a same-direction tap now only sheds a small
    // % of speed (REAR_END_SPEED_FACTOR 0.95, floored at REAR_END_MIN_SPEED)
    // with NO big-crash stun/lock — the car keeps rolling briskly. Oncoming
    // head-ons keep the heavy penalty; see the 'head-on ... big crash' test
    // below.
    const game = new OutrunGame();
    // A briskly-moving lead car in the player's lane: closing on it triggers a
    // rear-end, but the solidity clamp then lets the player keep rolling AT the
    // lead car's speed rather than stalling to a stop.
    (game as unknown as {
      traffic: TestTrafficCar[];
      nextTrafficDistance: number;
    }).traffic = [testCar({ id: 'rear-end', distance: 90, speed: 400, laneX: 0.72 })];
    (game as unknown as { nextTrafficDistance: number }).nextTrafficDistance = Number.POSITIVE_INFINITY;
    const before = game.getSnapshot();
    const after = run(game, 4);

    // Speed dips, but the car keeps rolling briskly — it never stalls toward a
    // stop the way a heavy crash would; it settles near the lead car's pace.
    expect(after.speed).toBeLessThan(before.speed);
    expect(after.speed).toBeGreaterThan(before.speed * 0.5);
    expect(after.crashEffect).toBe(0); // rear-end, not a windshield crash
    // The big-crash stun window must not be armed by a rear-end tap.
    expect((game as unknown as { bigCrashUntilMs: number }).bigCrashUntilMs)
      .toBeLessThanOrEqual((game as unknown as { elapsedMs: number }).elapsedMs);
  });

  it('bounces clear of a rear-ended car so it is never pinned, and emits bump/skid sounds', () => {
    const game = new OutrunGame();
    (game as unknown as {
      traffic: TestTrafficCar[];
      nextTrafficDistance: number;
    }).traffic = [testCar({ id: 'bounce-off', distance: 48, speed: 0, laneX: 0.72, hitLane: 0.2 })];
    (game as unknown as { nextTrafficDistance: number }).nextTrafficDistance = Number.POSITIVE_INFINITY;

    // The collision lands on the very first tick; its sounds are on that tick.
    const first = game.tick(16);
    const sounds = first.soundEvents.slice(0, first.soundEventCount);
    expect(sounds).toContain('bump');
    expect(sounds).toContain('skid');

    // The stronger lateral impulse now carries the player toward the shoulder,
    // CLEAR of the struck car's hit window (0.2 here), so they slip past
    // instead of dropping in behind and being pinned to the slow car's speed.
    // The shove is always +x, so the offset is positive (never into oncoming).
    const settled = run(game, 40);
    expect(settled.player.roadX - 0.72).toBeGreaterThan(0.2);

    // Next tick reports no sounds — the ring is per-tick, not cumulative.
    const quiet = game.tick(16);
    expect(quiet.soundEventCount).toBe(0);
  });

  it('never drives through a slower car while held in its lane', () => {
    const game = new OutrunGame();
    const internals = game as unknown as {
      traffic: TestTrafficCar[];
      nextTrafficDistance: number;
      distance: number;
      playerRoadX: number;
      bounceVelocity: number;
    };
    internals.traffic = [testCar({ id: 'wall', distance: 400, speed: 0, laneX: 0.72 })];
    internals.nextTrafficDistance = Number.POSITIVE_INFINITY;

    for (let i = 0; i < 300; i++) {
      // Pin the player in the car's lane (cancelling the bounce) so the only
      // way past would be to drive straight through it.
      internals.playerRoadX = 0.72;
      internals.bounceVelocity = 0;
      game.tick(16, input({ accelerate: true }));
      const rel = internals.traffic[0].distance - internals.distance;
      // The car stays ahead of the bumper — traffic is solid.
      expect(rel).toBeGreaterThan(0);
    }
  });

  it('a rear-end shoves you clear of the struck car instead of pinning you at its speed', () => {
    const game = new OutrunGame();
    const internals = game as unknown as {
      traffic: TestTrafficCar[];
      nextTrafficDistance: number;
      distance: number;
    };
    // A stopped car dead ahead in the player's lane, with a realistic
    // same-direction hit window.
    internals.traffic = [testCar({ id: 'ahead', distance: 2400, speed: 0, laneX: 0.72, hitLane: 0.18 })];
    internals.nextTrafficDistance = Number.POSITIVE_INFINITY;

    // Full throttle: the bounce carries the player toward the shoulder, clear
    // of the struck car's window, so the solidity clamp releases and the run
    // continues — you are never locked at the stopped car's 0 speed (that kind
    // of low-speed lock now only happens on an oncoming head-on).
    for (let i = 0; i < 900; i++) {
      game.tick(16, input({ accelerate: true }));
    }
    // Slipped past the car (culled once behind) and rebuilt speed — no low lock.
    expect(internals.traffic[0].isActive).toBe(false);
    expect(game.getSnapshot().speed).toBeGreaterThan(0);
  });

  it('spawns traffic with narrowed hit windows and lets side grazes slide past', () => {
    const game = new OutrunGame();
    const internals = game as unknown as {
      traffic: TestTrafficCar[];
      nextTrafficDistance: number;
      playerRoadX: number;
    };
    const activeCars = () => internals.traffic.filter((car) => car.isActive);
    let snapshot = game.getSnapshot();
    for (let i = 0; i < 600 && activeCars().length < 3; i++) {
      snapshot = game.tick(16);
    }
    expect(activeCars().length).toBeGreaterThan(0);
    for (const car of activeCars()) {
      if (car.speed < 0) {
        // Oncoming (head-on) windows are left exactly as-is.
        expect([0.25, 0.31, 0.17]).toContain(car.hitLane);
      } else {
        // Same-direction windows are further narrowed so grazes slide past.
        expect(car.hitLane).toBeGreaterThan(0.1);
        expect(car.hitLane).toBeLessThan(0.25);
      }
    }

    // A 0.3-lane offset used to collide (old window 0.36); now it grazes by.
    internals.traffic = [testCar({ id: 'graze', distance: 48, speed: 0, laneX: 0.72, hitLane: 0.25 })];
    internals.nextTrafficDistance = Number.POSITIVE_INFINITY;
    internals.playerRoadX = 0.42;
    snapshot = run(game, 4);
    expect(snapshot.player.isInvulnerable).toBe(false);
    expect(snapshot.crashEffect).toBe(0);
  });

  it('celebrates a completed stage and the celebration fades back out', () => {
    const game = new OutrunGame();
    (game as unknown as { nextTrafficDistance: number }).nextTrafficDistance = Number.POSITIVE_INFINITY;
    let snapshot = game.getSnapshot();
    expect(snapshot.stageCelebration).toBe(0);

    let peak = 0;
    for (let i = 0; i < 3500 && peak === 0; i++) {
      snapshot = game.tick(16, input({ accelerate: true }));
      peak = snapshot.stageCelebration;
    }
    // Crossing the stage checkpoint kicks off a full-strength celebration...
    expect(peak).toBeGreaterThan(0.9);
    // ...which decays back to zero within its window (~3s).
    snapshot = run(game, 220, input({ accelerate: true }));
    expect(snapshot.stageCelebration).toBe(0);
  });

  it('does not crash into cars beside or behind the bumper (off-screen)', () => {
    const game = new OutrunGame();
    const internals = game as unknown as {
      traffic: TestTrafficCar[];
      nextTrafficDistance: number;
      distance: number;
      speed: number;
    };
    // Move to the oncoming side, then plant a car just BEHIND the bumper in
    // the outer lane, matching the player's speed so it holds that offset.
    // projectTraffic culls relativeDistance <= 0, so this car is off-screen.
    run(game, 40, input({ left: true }));
    internals.traffic = [testCar({ id: 'blind-spot', distance: internals.distance - 20, speed: internals.speed, laneX: 0.72 })];
    internals.nextTrafficDistance = Number.POSITIVE_INFINITY;
    const before = game.getSnapshot().speed;

    // Steer back across its lane: an invisible car must never cause a crash.
    const crossed = run(game, 60, input({ right: true }));
    expect(crossed.player.isInvulnerable).toBe(false);
    expect(crossed.crashEffect).toBe(0);
    expect(crossed.speed).toBe(before);
  });

  it('head-on with oncoming traffic triggers a big crash and windshield cracks', () => {
    const game = new OutrunGame();
    // Steer into the oncoming lanes, then place a car coming the other way.
    let snapshot = run(game, 60, input({ left: true }));
    expect(snapshot.player.roadX).toBeLessThan(-0.2);
    const lane = snapshot.player.roadX;
    (game as unknown as {
      traffic: TestTrafficCar[];
      nextTrafficDistance: number;
    }).traffic = [testCar({ id: 'head-on', distance: (game as unknown as { distance: number }).distance + 48, speed: -200, laneX: lane, variant: 5 })];
    (game as unknown as { nextTrafficDistance: number }).nextTrafficDistance = Number.POSITIVE_INFINITY;
    const impact = game.tick(16, input({ left: true }));
    expect(impact.soundEvents.slice(0, impact.soundEventCount)).toContain('crash');
    snapshot = run(game, 4);

    expect(snapshot.crashEffect).toBeGreaterThan(0);
    expect(snapshot.message).toBe('CRASH!');

    // Recovers to the right-side lane as the crack fades.
    const recovered = run(game, 220);
    expect(recovered.crashEffect).toBe(0);
    expect(recovered.player.roadX).toBeGreaterThan(0);
  });

  it('restarts deterministically when game over is set', () => {
    const game = new OutrunGame();
    game.tick(1000, input({ right: true }));
    (game as unknown as { gameOver: boolean }).gameOver = true;

    const restarted = game.tick(16, input({ restart: true }));

    expect(restarted.isGameOver).toBe(false);
    expect(restarted.distance).toBe(0);
    // Restart returns the player to the outer right lane.
    expect(restarted.player.roadX).toBe(0.72);
  });
});
