import { describe, expect, it } from 'vitest';
import { MicroRacerGame, MicroRacerInputState } from './MicroRacerGame';

const idle: MicroRacerInputState = {
  left: false,
  right: false,
  speedUp: false,
  speedDown: false,
  fire: false,
  restart: false,
};

function tick(game: MicroRacerGame, ms: number, input: Partial<MicroRacerInputState> = {}): void {
  for (let elapsed = 0; elapsed < ms; elapsed += 16) {
    game.tick(16, { ...idle, ...input });
  }
}

describe('MicroRacerGame', () => {
  it('uses a tilemap-backed scrolling circuit', () => {
    const game = new MicroRacerGame();
    const start = game.getSnapshot('roku');

    tick(game, 4500);
    const moved = game.getSnapshot('roku');

    expect(start.worldWidth).toBeGreaterThan(start.viewportWidth);
    expect(start.worldHeight).toBeGreaterThan(start.viewportHeight);
    expect(moved.cameraX).toBeGreaterThan(start.cameraX);
    expect(moved.tiles.length).toBeLessThan(moved.width * moved.height);
    expect(moved.tileWindow.layers.some((layer) => layer.id === 'track')).toBe(true);
  });

  it('keeps grass in web snapshots and omits it for roku snapshots', () => {
    const game = new MicroRacerGame();

    expect(game.getRenderSnapshot('web').tiles.some((tile) => tile.kind === 'grass')).toBe(true);
    expect(game.getRenderSnapshot('roku').tiles.every((tile) => tile.kind !== 'grass')).toBe(true);
  });

  it('lets up and down set a constant speed level', () => {
    const game = new MicroRacerGame();

    // tick() returns a reused live snapshot, so capture values between ticks.
    const startLevel = game.tick(16, idle).player.speedLevel;
    const fasterLevel = game.tick(16, { ...idle, speedUp: true }).player.speedLevel;
    const slowerLevel = game.tick(16, { ...idle, speedDown: true }).player.speedLevel;

    expect(fasterLevel).toBe(startLevel + 1);
    expect(slowerLevel).toBe(startLevel);
  });

  it('fires a missile with ok/fire input', () => {
    const game = new MicroRacerGame();
    const snapshot = game.tick(16, { ...idle, fire: true });

    // Missiles are a fixed pool (MICRO-2); consumers skip inactive slots, so
    // filter to the live shot rather than assuming an active-only array.
    const active = snapshot.missiles.filter((missile) => missile.isActive);
    expect(active).toHaveLength(1);
    expect(snapshot.soundEvents).toContain('missile');
    expect(active[0].x).toBeGreaterThan(snapshot.player.x);
  });

  it('contains a tunnel and a ramp in the circuit', () => {
    const game = new MicroRacerGame();
    let sawTunnel = false;
    let sawRamp = false;

    for (let elapsed = 0; elapsed < 9000; elapsed += 16) {
      const snapshot = game.tick(16, idle, 'web');
      sawTunnel = sawTunnel || snapshot.tiles.some((tile) => tile.kind === 'tunnel');
      sawRamp = sawRamp || snapshot.tiles.some((tile) => tile.kind === 'ramp');
    }

    expect(sawTunnel).toBe(true);
    expect(sawRamp).toBe(true);
  });

  it('reports road tile connections for coherent circuit rendering', () => {
    const game = new MicroRacerGame();
    const snapshot = game.getRenderSnapshot('web');
    const connectedRoad = snapshot.tiles.find((tile) => tile.kind === 'road' && tile.connectsLeft && tile.connectsRight);
    const connectedCorner = snapshot.tiles.find((tile) => tile.kind === 'road' && (tile.connectsLeft || tile.connectsRight) && (tile.connectsUp || tile.connectsDown));

    expect(connectedRoad).toBeDefined();
    expect(connectedCorner).toBeDefined();
  });

  it('moves rival racers around the circuit', () => {
    const game = new MicroRacerGame();
    const start = game.getSnapshot().rivals[0];

    tick(game, 1200);

    const moved = game.getSnapshot().rivals[0];
    expect(moved.x).not.toBe(start.x);
    expect(Math.abs(moved.x - start.x) + Math.abs(moved.y - start.y)).toBeGreaterThan(100);
  });

  it('bounces the player back from red-white curb barriers and grass off the track', () => {
    const game = new MicroRacerGame();

    tick(game, 520, { right: true });
    const impactHeading = game.getSnapshot().player.angleDeg;
    let afterEdge = game.getSnapshot();
    for (let elapsed = 0; elapsed < 2500 && afterEdge.message !== 'BUMP'; elapsed += 16) {
      afterEdge = game.tick(16, idle);
    }

    expect(afterEdge.player.angleDeg).toBe(impactHeading);
    expect(afterEdge.message).toBe('BUMP');
    expect(afterEdge.soundEvents).toContain('bump');
  });

  it('rebounds opposite the wall impact without flipping the car heading or multi-colliding', () => {
    const game = new MicroRacerGame();

    tick(game, 240, { right: true });
    const heading = game.getSnapshot().player.angleDeg;
    let impact = game.getSnapshot();
    for (let elapsed = 0; elapsed < 2500 && impact.message !== 'BUMP'; elapsed += 16) {
      impact = game.tick(16, idle);
    }
    const impactX = impact.player.x;
    const impactY = impact.player.y;

    tick(game, 160);
    const afterBounce = game.getSnapshot().player;
    let repeatedBumps = 0;
    for (let elapsed = 0; elapsed < 180; elapsed += 16) {
      const snapshot = game.tick(16, idle);
      if (snapshot.soundEvents.includes('bump')) {
        repeatedBumps += 1;
      }
    }

    expect(impact.message).toBe('BUMP');
    expect(afterBounce.angleDeg).toBe(heading);
    const headingRadians = heading * Math.PI / 180;
    const forwardX = Math.cos(headingRadians);
    const forwardY = Math.sin(headingRadians);
    const rightX = -forwardY;
    const rightY = forwardX;
    const bounceDeltaX = afterBounce.x - impactX;
    const bounceDeltaY = afterBounce.y - impactY;
    expect(bounceDeltaX * forwardX + bounceDeltaY * forwardY).toBeGreaterThan(0);
    expect(Math.abs(bounceDeltaX * rightX + bounceDeltaY * rightY)).toBeGreaterThan(8);
    expect(repeatedBumps).toBe(0);
  });

  it('activates tunnel and ramp states while driving along the bottom straight', () => {
    const game = new MicroRacerGame();
    let sawTunnel = false;
    let sawRamp = false;

    for (let elapsed = 0; elapsed < 9000; elapsed += 16) {
      const snapshot = game.tick(16, idle);
      sawTunnel = sawTunnel || snapshot.player.isInTunnel;
      sawRamp = sawRamp || snapshot.player.isAirborne;
    }

    expect(sawTunnel).toBe(true);
    expect(sawRamp).toBe(true);
  });
});
