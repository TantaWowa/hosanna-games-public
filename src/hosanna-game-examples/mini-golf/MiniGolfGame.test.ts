import { describe, expect, it } from 'vitest';
import { MiniGolfGame, MiniGolfInputState } from './MiniGolfGame';

const idle: MiniGolfInputState = {
  left: false,
  right: false,
  up: false,
  down: false,
  shoot: false,
  nextCourse: false,
  restart: false,
};

function tick(game: MiniGolfGame, ms: number, input: Partial<MiniGolfInputState> = {}): void {
  for (let elapsed = 0; elapsed < ms; elapsed += 16) {
    game.tick(16, { ...idle, ...input });
  }
}

interface HoleTestCollectible {
  collected: boolean;
}

interface HoleTestInternals {
  course: {
    par: number;
    hole: {
      x: number;
      y: number;
    };
  };
  ball: {
    x: number;
    y: number;
    width: number;
    height: number;
    vx: number;
    vy: number;
    z: number;
    vz: number;
    speed: number;
    isMoving: boolean;
  };
  strokesValue: number;
  coins: HoleTestCollectible[];
  gems: HoleTestCollectible[];
  checkHole(): void;
}

function holeOut(game: MiniGolfGame, strokes: number, collectCoins: boolean, collectGems: boolean) {
  const internals = game as unknown as HoleTestInternals;
  internals.strokesValue = strokes;
  for (let i = 0; i < internals.coins.length; i++) {
    internals.coins[i].collected = collectCoins;
  }
  for (let i = 0; i < internals.gems.length; i++) {
    internals.gems[i].collected = collectGems;
  }
  const ball = internals.ball;
  ball.x = internals.course.hole.x - ball.width / 2;
  ball.y = internals.course.hole.y - ball.height / 2;
  ball.vx = 0;
  ball.vy = 0;
  ball.z = 0;
  ball.vz = 0;
  ball.speed = 0;
  ball.isMoving = true;
  internals.checkHole();
  return game.getSnapshot();
}

describe('MiniGolfGame', () => {
  it('uses a tile-map-backed scrolling course with visible course tiles', () => {
    const game = new MiniGolfGame();
    const snapshot = game.getRenderSnapshot('roku');

    expect(snapshot.worldWidth).toBeGreaterThan(snapshot.viewportWidth);
    expect(snapshot.worldHeight).toBeGreaterThan(snapshot.viewportHeight);
    expect(snapshot.tileWindow.layers.some((layer) => layer.id === 'course')).toBe(true);
    expect(snapshot.tiles.length).toBeLessThan(snapshot.width * snapshot.height);
    expect(snapshot.tiles.some((tile) => tile.kind === 'tee' || tile.kind === 'flower')).toBe(true);
  });

  it('cycles through multiple designed maps', () => {
    const game = new MiniGolfGame();
    const first = game.getSnapshot().courseName;

    game.tick(16, { ...idle, nextCourse: true });
    const second = game.getSnapshot().courseName;
    game.tick(16, { ...idle, nextCourse: true });
    const third = game.getSnapshot().courseName;

    expect(new Set([first, second, third]).size).toBe(3);
  });

  it('does not treat the buffered advance-from-hole shoot as a putt on the next course', () => {
    const game = new MiniGolfGame();
    (game as unknown as { isHoledValue: boolean }).isHoledValue = true;

    let snapshot = game.tick(80, { ...idle, shoot: true });

    expect(snapshot.courseIndex).toBe(1);
    expect(snapshot.ball.isMoving).toBe(false);
    expect(snapshot.strokes).toBe(0);

    snapshot = game.tick(16, { ...idle, shoot: true });

    expect(snapshot.ball.isMoving).toBe(false);
    expect(snapshot.strokes).toBe(0);

    game.tick(8, idle);
    snapshot = game.tick(8, { ...idle, shoot: true });

    expect(snapshot.ball.isMoving).toBe(true);
    expect(snapshot.strokes).toBe(1);
  });

  it('adds coins, enemies, and fire club pickups to the courses', () => {
    const first = new MiniGolfGame(0).getSnapshot();
    const second = new MiniGolfGame(1).getSnapshot();
    const third = new MiniGolfGame(2).getSnapshot();

    expect(first.coins.length).toBeGreaterThan(5);
    expect(second.powerUps.length).toBeGreaterThan(0);
    expect(third.enemies.length).toBeGreaterThan(0);
  });

  it('reports course par before the ball is holed', () => {
    const snapshot = new MiniGolfGame(0).getSnapshot();

    expect(snapshot.par).toBe(3);
    expect(snapshot.starsEarned).toBe(0);
    expect(snapshot.resultLabel).toBe('');
  });

  it('loads the M7 courses and ticks their authored hazards', () => {
    const flumeFallsGame = new MiniGolfGame(6);
    tick(flumeFallsGame, 60 * 16);
    const flumeFalls = flumeFallsGame.getSnapshot();

    expect(flumeFalls.courseName).toBe('Flume Falls');
    expect(flumeFalls.par).toBe(4);
    expect(flumeFalls.windmills).toHaveLength(1);
    expect(flumeFalls.moles).toHaveLength(2);
    expect(flumeFalls.gates).toHaveLength(1);
    expect(flumeFalls.keys).toHaveLength(1);
    expect(flumeFalls.gems).toHaveLength(1);

    const rushhourGame = new MiniGolfGame(7);
    tick(rushhourGame, 60 * 16);
    const rushhour = rushhourGame.getSnapshot();
    const rushhourInternals = rushhourGame as unknown as {
      cars: Array<{ cellY: number; dirX: 1 | -1; laneMinX: number; laneMaxX: number }>;
    };
    const rowCounts = new Map<number, number>();

    expect(rushhour.courseName).toBe('Rushhour Ravine');
    expect(rushhour.par).toBe(5);
    expect(rushhour.cars).toHaveLength(9);
    for (let i = 0; i < rushhourInternals.cars.length; i++) {
      const car = rushhourInternals.cars[i];
      rowCounts.set(car.cellY, (rowCounts.get(car.cellY) ?? 0) + 1);
      expect(car.laneMinX).toBe(48);
      expect(car.laneMaxX).toBe(35 * 48);
      expect(car.dirX).toBe(car.cellY === 9 ? -1 : 1);
    }
    expect(rowCounts.get(7)).toBe(3);
    expect(rowCounts.get(9)).toBe(3);
    expect(rowCounts.get(11)).toBe(3);
    expect(rushhour.teleporters).toHaveLength(2);
    expect(rushhour.cannons).toHaveLength(1);
    expect(rushhour.powerUps).toHaveLength(1);
    expect(rushhour.enemies).toHaveLength(2);
    expect(rushhour.gems).toHaveLength(1);
  });

  it('computes holed-out star bitmasks for par, coins, and gems', () => {
    expect(holeOut(new MiniGolfGame(0), 2, true, true).starsEarned).toBe(7);
    expect(holeOut(new MiniGolfGame(0), 5, false, false).starsEarned).toBe(0);
    expect(holeOut(new MiniGolfGame(0), 3, false, false).starsEarned).toBe(1);
  });

  it('labels hole results from strokes against par', () => {
    expect(holeOut(new MiniGolfGame(0), 1, true, true).resultLabel).toBe('ACE!');
    expect(holeOut(new MiniGolfGame(3), 3, true, true).resultLabel).toBe('EAGLE!');
    expect(holeOut(new MiniGolfGame(0), 2, true, true).resultLabel).toBe('BIRDIE!');
    expect(holeOut(new MiniGolfGame(0), 3, true, true).resultLabel).toBe('PAR');
    expect(holeOut(new MiniGolfGame(0), 4, true, true).resultLabel).toBe('BOGEY');
    expect(holeOut(new MiniGolfGame(0), 5, true, true).resultLabel).toBe('+2');
  });

  it('animates the mascot when a putt is made', () => {
    const game = new MiniGolfGame();
    const before = game.getSnapshot();
    const after = game.tick(16, { ...idle, shoot: true });

    expect(before.mascot.frame).toMatch(/idle/);
    expect(after.ball.isMoving).toBe(true);
    expect(after.mascot.frame).toMatch(/swing/);
    expect(after.soundEvents).toContain('putt');
  });

  it('awards the perfect-shot bonus only inside the sweet spot', () => {
    const sweet = new MiniGolfGame();
    const sweetInternals = sweet as unknown as { power: number; shoot(): void };
    sweetInternals.power = 0.85;
    sweetInternals.shoot();
    const sweetShot = sweet.getSnapshot();

    expect(sweetShot.score).toBe(25);
    expect(sweetShot.message).toBe('PERFECT!');
    expect(sweetShot.soundEvents).toContain('perfect');
    expect(sweetShot.soundEvents).toContain('putt');

    const normal = new MiniGolfGame();
    const normalInternals = normal as unknown as { power: number; shoot(): void };
    normalInternals.power = 0.5;
    normalInternals.shoot();
    const normalShot = normal.getSnapshot();

    expect(normalShot.score).toBe(0);
    expect(normalShot.soundEvents).not.toContain('perfect');
    expect(normalShot.soundEvents).toContain('putt');
  });

  it('keeps the mascot at the stroke position while the ball rolls away', () => {
    const game = new MiniGolfGame();
    game.tick(16, { ...idle, shoot: true });
    // tick() returns a reused live snapshot; getSnapshot() detaches a copy.
    const shot = game.getSnapshot();
    tick(game, 480);
    const rolling = game.getSnapshot();

    expect(rolling.ball.x).toBeGreaterThan(shot.ball.x + 100);
    expect(Math.abs(rolling.mascot.x - shot.mascot.x)).toBeLessThan(2);
    expect(Math.abs(rolling.mascot.y - shot.mascot.y)).toBeLessThan(2);
  });

  it('adds ball height cues while the ball is moving', () => {
    const game = new MiniGolfGame();
    game.tick(16, { ...idle, shoot: true });
    tick(game, 96);
    const moving = game.getSnapshot();

    expect(moving.ball.isMoving).toBe(true);
    expect(moving.ball.elevation).toBeGreaterThan(0);
    expect(moving.ball.visualScale).toBeGreaterThan(1);
    expect(moving.ball.shadowScale).toBeLessThan(1);
  });

  it('makes powerful shots visibly larger while airborne', () => {
    const game = new MiniGolfGame();

    tick(game, 420);
    game.tick(16, { ...idle, shoot: true });
    tick(game, 128);
    const moving = game.getSnapshot();

    expect(moving.ball.power).toBeGreaterThan(0.9);
    expect(moving.ball.elevation).toBeGreaterThan(18);
    expect(moving.ball.visualScale).toBeGreaterThan(1.4);
  });

  it('lets the player aim while the automatic power meter runs', () => {
    const game = new MiniGolfGame();
    const start = game.getSnapshot();

    tick(game, 320, { right: true });
    const adjusted = game.getSnapshot();

    expect(adjusted.ball.aimAngleDeg).toBeGreaterThan(start.ball.aimAngleDeg);
    expect(adjusted.ball.power).toBeGreaterThan(start.ball.power);
  });

  it('runs the automatic power meter quickly without up/down input', () => {
    const game = new MiniGolfGame();

    tick(game, 320);
    const adjusted = game.getSnapshot();

    expect(adjusted.ball.power).toBeGreaterThan(0.8);
  });

  it('uses up/down to cycle the selected club while the ball is stationary', () => {
    const game = new MiniGolfGame();
    const start = game.getSnapshot();

    game.tick(16, { ...idle, up: true });
    const selectedIron = game.getSnapshot();
    game.tick(16, { ...idle, up: true });
    const heldSelection = game.getSnapshot();
    game.tick(16, idle);
    game.tick(16, { ...idle, down: true });
    const selectedDriver = game.getSnapshot();
    game.tick(16, idle);
    game.tick(16, { ...idle, down: true });
    const wrappedToPutter = game.getSnapshot();

    expect(start.inventory.selectedClub).toBe('driver');
    expect(selectedIron.inventory.selectedClub).toBe('iron');
    expect(heldSelection.inventory.selectedClub).toBe('iron');
    expect(selectedDriver.inventory.selectedClub).toBe('driver');
    // fire/key are pickup-limited, so cycling back from the driver skips to the putter
    expect(wrappedToPutter.inventory.selectedClub).toBe('putter');
    expect(selectedIron.cameraZoom).toBe(start.cameraZoom);
    expect(selectedIron.viewportWidth).toBe(start.viewportWidth);
  });

  it('keeps explicit zoom inputs for camera zoom while the ball is stationary', () => {
    const game = new MiniGolfGame();
    const start = game.getSnapshot();

    tick(game, 320, { zoomIn: true });
    const zoomedIn = game.getSnapshot();
    tick(game, 640, { zoomOut: true });
    const zoomedOut = game.getSnapshot();

    expect(zoomedIn.cameraZoom).toBeGreaterThan(start.cameraZoom);
    expect(zoomedIn.viewportWidth).toBeLessThan(start.viewportWidth);
    expect(zoomedOut.cameraZoom).toBeLessThan(zoomedIn.cameraZoom);
    expect(zoomedOut.viewportWidth).toBeGreaterThan(zoomedIn.viewportWidth);
  });

  it('clamps zoom-out so the viewport never exceeds the course surface', () => {
    const game = new MiniGolfGame();

    tick(game, 5000, { zoomOut: true });
    const zoomedOut = game.getSnapshot();

    expect(zoomedOut.viewportWidth).toBeLessThanOrEqual(zoomedOut.worldWidth);
    expect(zoomedOut.viewportHeight).toBeLessThanOrEqual(zoomedOut.worldHeight);
  });

  it('zooms out while the ball is fast and eases back in as it slows', () => {
    const game = new MiniGolfGame();
    const start = game.getSnapshot();

    tick(game, 420);
    game.tick(16, { ...idle, shoot: true });
    tick(game, 128);
    const fast = game.getSnapshot();

    let settled = fast;
    for (let elapsed = 0; elapsed < 8000 && settled.ball.isMoving; elapsed += 16) {
      settled = game.tick(16, idle);
    }
    tick(game, 320);
    settled = game.getSnapshot();

    expect(fast.ball.speed).toBeGreaterThan(300);
    expect(fast.cameraZoom).toBeLessThan(start.cameraZoom);
    expect(fast.viewportWidth).toBeGreaterThan(start.viewportWidth);
    expect(settled.cameraZoom).toBeGreaterThan(fast.cameraZoom);
  });

  it('collects coins while the ball rolls through them', () => {
    const game = new MiniGolfGame();
    let snapshot = game.tick(16, { ...idle, shoot: true });

    for (let elapsed = 0; elapsed < 3500 && snapshot.score === 0; elapsed += 16) {
      snapshot = game.tick(16, idle);
    }

    expect(snapshot.coins.some((coin) => coin.collected)).toBe(true);
    expect(snapshot.soundEvents.includes('coin') || snapshot.score).toBeTruthy();
  });

  it('stocks fire club pickups and uses them on a later shot to destroy enemies', () => {
    const game = new MiniGolfGame();
    let snapshot = game.tick(16, { ...idle, shoot: true });

    for (let elapsed = 0; elapsed < 5000 && snapshot.inventory.fireClubs === 0; elapsed += 16) {
      snapshot = game.tick(16, idle);
    }

    expect(snapshot.powerUps.some((powerUp) => powerUp.collected)).toBe(true);
    expect(snapshot.inventory.fireClubs).toBe(1);
    expect(snapshot.inventory.selectedClub).toBe('fire');
    expect(snapshot.ball.isFire).toBe(false);

    for (let elapsed = 0; elapsed < 8000 && snapshot.ball.isMoving; elapsed += 16) {
      snapshot = game.tick(16, idle);
    }
    // Aim the stocked fire club straight at an enemy so the assertion is
    // independent of where the (club-dependent) first shot came to rest.
    const internals = game as unknown as {
      ball: { x: number; y: number; width: number; height: number };
      enemies: Array<{ x: number; y: number; width: number; height: number }>;
      aimAngleDeg: number;
    };
    const target = internals.enemies[0];
    internals.ball.x = target.x - 90;
    internals.ball.y = target.y + target.height / 2 - internals.ball.height / 2;
    internals.aimAngleDeg = 0;
    snapshot = game.tick(16, { ...idle, shoot: true });
    for (let elapsed = 0; elapsed < 3000 && !snapshot.enemies.some((enemy) => enemy.defeated); elapsed += 16) {
      snapshot = game.tick(16, idle);
    }

    expect(snapshot.powerUps.some((powerUp) => powerUp.collected)).toBe(true);
    expect(snapshot.ball.isFire).toBe(true);
    expect(snapshot.enemies.some((enemy) => enemy.defeated)).toBe(true);
    expect(snapshot.ball.isMoving).toBe(true);
  });

  it('lets enemies catch and throw a normal ball', () => {
    const game = new MiniGolfGame(2);
    let snapshot = game.tick(16, { ...idle, shoot: true });
    let didEnemyThrow = false;

    for (let elapsed = 0; elapsed < 1800 && !didEnemyThrow; elapsed += 16) {
      snapshot = game.tick(16, idle);
      didEnemyThrow = snapshot.soundEvents.includes('enemy');
    }

    expect(didEnemyThrow).toBe(true);
    expect(snapshot.message).toContain('Enemy grabbed');
    expect(snapshot.enemies.some((enemy) => !enemy.defeated)).toBe(true);
    expect(Math.abs(snapshot.ball.vy)).toBeGreaterThan(100);
  });

  it('resets from water hazards instead of leaving the ball stuck', () => {
    const game = new MiniGolfGame(1);
    let snapshot = game.getSnapshot();

    for (let elapsed = 0; elapsed < 850; elapsed += 16) {
      snapshot = game.tick(16, { ...idle, right: true });
    }
    snapshot = game.tick(16, { ...idle, shoot: true });
    for (let elapsed = 0; elapsed < 5000 && snapshot.message.indexOf('Splash') < 0; elapsed += 16) {
      snapshot = game.tick(16, idle);
    }

    expect(snapshot.message).toContain('Splash');
    expect(snapshot.ball.isMoving).toBe(false);
  });

  it('spawns gates, keys, gems and patrollers from the course maps', () => {
    const meadow = new MiniGolfGame(0).getSnapshot();
    expect(meadow.gems.length).toBe(1);
    expect(meadow.enemies.length).toBe(3); // two static 'e', one patroller 'x'

    const castle = new MiniGolfGame(2).getSnapshot();
    expect(castle.gates.length).toBe(1);
    expect(castle.keys.length).toBe(1);
    expect(castle.gates[0].isOpen).toBe(false);
  });

  it('patrolling enemies pace the course while static ones stay put', () => {
    const game = new MiniGolfGame(0);
    const before = game.getSnapshot();
    const staticStart = before.enemies.find((enemy) => enemy.id === 'enemy-10-13')!.x;
    const patrolStart = before.enemies.find((enemy) => enemy.id === 'enemy-17-13')!.x;

    for (let elapsed = 0; elapsed < 1200; elapsed += 16) {
      game.tick(16);
    }
    const after = game.getSnapshot();
    expect(after.enemies.find((enemy) => enemy.id === 'enemy-10-13')!.x).toBe(staticStart);
    expect(after.enemies.find((enemy) => enemy.id === 'enemy-17-13')!.x).not.toBe(patrolStart);
  });

  it('collecting a key stocks the key club', () => {
    const game = new MiniGolfGame(2); // Castle Loop key at cell 17,11
    const internals = game as unknown as { ball: { x: number; y: number; vx: number; vy: number; speed: number; isMoving: boolean } };
    internals.ball.x = 16 * 48;
    internals.ball.y = 11 * 48 + 15;
    internals.ball.vx = 120;
    internals.ball.vy = 0;
    internals.ball.speed = 120;
    internals.ball.isMoving = true;

    let snapshot = game.getSnapshot();
    for (let elapsed = 0; elapsed < 2000 && snapshot.inventory.keyClubs === 0; elapsed += 16) {
      snapshot = game.tick(16);
    }
    expect(snapshot.inventory.keyClubs).toBe(1);
    expect(snapshot.keys[0].collected).toBe(true);
  });

  it('a key-club ball opens the gate; other clubs bounce off it', () => {
    const game = new MiniGolfGame(2); // Castle Loop gate at cell 21,6
    const internals = game as unknown as {
      ball: { x: number; y: number; vx: number; vy: number; speed: number; isMoving: boolean };
      activeClub: string;
    };
    const rollAtGate = () => {
      internals.ball.x = 18 * 48;
      internals.ball.y = 6 * 48 + 15;
      internals.ball.vx = 220;
      internals.ball.vy = 0;
      internals.ball.speed = 220;
      internals.ball.isMoving = true;
      let snapshot = game.getSnapshot();
      for (let elapsed = 0; elapsed < 4000 && snapshot.ball.isMoving; elapsed += 16) {
        snapshot = game.tick(16);
      }
      return snapshot;
    };

    const bounced = rollAtGate();
    expect(bounced.gates[0].isOpen).toBe(false);
    expect(bounced.ball.x + bounced.ball.width / 2).toBeLessThan(21 * 48);

    internals.activeClub = 'key';
    const opened = rollAtGate();
    expect(opened.gates[0].isOpen).toBe(true);
    expect(opened.message).toContain('Gate unlocked');
  });

  it('collecting a gem awards its bonus score', () => {
    const game = new MiniGolfGame(0); // Mushroom Meadow gem on the plateau at 4,4
    const internals = game as unknown as { ball: { x: number; y: number; vx: number; vy: number; speed: number; isMoving: boolean } };
    internals.ball.x = 3 * 48 + 10;
    internals.ball.y = 4 * 48 + 15;
    internals.ball.vx = 100;
    internals.ball.vy = 0;
    internals.ball.speed = 100;
    internals.ball.isMoving = true;

    let snapshot = game.getSnapshot();
    const startScore = snapshot.score;
    for (let elapsed = 0; elapsed < 2000 && !snapshot.gems[0].collected; elapsed += 16) {
      snapshot = game.tick(16);
    }
    expect(snapshot.gems[0].collected).toBe(true);
    expect(snapshot.score).toBe(startScore + 500);
  });

  it('teleports between paired pads once and does not ping-pong during cooldown', () => {
    const game = new MiniGolfGame(0);
    const internals = game as unknown as {
      ball: { x: number; y: number; width: number; height: number; vx: number; vy: number; z: number; vz: number; speed: number; isMoving: boolean };
      teleporters: Array<{ id: string; pairId: string; cellX: number; cellY: number; x: number; y: number; width: number; height: number; pulse: number }>;
    };
    internals.teleporters = [
      { id: 'tele-a', pairId: 'pair', cellX: 6, cellY: 14, x: 6 * 48, y: 14 * 48, width: 48, height: 48, pulse: 0 },
      { id: 'tele-b', pairId: 'pair', cellX: 22, cellY: 14, x: 22 * 48, y: 14 * 48, width: 48, height: 48, pulse: 0 },
    ];
    internals.ball.x = 6 * 48 + 24 - internals.ball.width / 2;
    internals.ball.y = 14 * 48 + 24 - internals.ball.height / 2;
    internals.ball.vx = 120;
    internals.ball.vy = 0;
    internals.ball.z = 0;
    internals.ball.vz = 0;
    internals.ball.speed = 120;
    internals.ball.isMoving = true;

    let snapshot = game.tick(16, idle);
    expect(snapshot.soundEvents).toContain('teleport');
    expect(snapshot.message).toBe('Thwoop!');
    expect(snapshot.ball.x + snapshot.ball.width / 2).toBe(22 * 48 + 24);
    expect(snapshot.ball.vx).toBeGreaterThan(110);

    snapshot = game.tick(16, idle);
    expect(snapshot.soundEvents).not.toContain('teleport');
    expect(snapshot.ball.x + snapshot.ball.width / 2).toBeGreaterThan(22 * 48 + 24);
    expect(snapshot.ball.x + snapshot.ball.width / 2).toBeLessThan(23 * 48);
  });

  it('does not teleport a resting ball sitting on a paired pad', () => {
    const game = new MiniGolfGame(0);
    const internals = game as unknown as {
      ball: { x: number; y: number; width: number; height: number; vx: number; vy: number; z: number; vz: number; speed: number; isMoving: boolean };
      teleporters: Array<{ id: string; pairId: string; cellX: number; cellY: number; x: number; y: number; width: number; height: number; pulse: number }>;
    };
    internals.teleporters = [
      { id: 'tele-a', pairId: 'pair', cellX: 6, cellY: 14, x: 6 * 48, y: 14 * 48, width: 48, height: 48, pulse: 0 },
      { id: 'tele-b', pairId: 'pair', cellX: 22, cellY: 14, x: 22 * 48, y: 14 * 48, width: 48, height: 48, pulse: 0 },
    ];
    internals.ball.x = 6 * 48 + 24 - internals.ball.width / 2;
    internals.ball.y = 14 * 48 + 24 - internals.ball.height / 2;
    internals.ball.vx = 0;
    internals.ball.vy = 0;
    internals.ball.z = 0;
    internals.ball.vz = 0;
    internals.ball.speed = 0;
    internals.ball.isMoving = false;

    const snapshot = game.tick(16, idle);
    expect(snapshot.soundEvents).not.toContain('teleport');
    expect(snapshot.ball.x + snapshot.ball.width / 2).toBe(6 * 48 + 24);
    expect(snapshot.ball.isMoving).toBe(false);
  });

  it('captures a ball in a cannon, aims, and fires without adding a stroke', () => {
    const game = new MiniGolfGame(0);
    const internals = game as unknown as {
      ball: { x: number; y: number; width: number; height: number; vx: number; vy: number; z: number; vz: number; speed: number; isMoving: boolean };
      cannons: Array<{ id: string; cellX: number; cellY: number; x: number; y: number; width: number; height: number; isLoaded: boolean; aimAngleDeg: number }>;
    };
    internals.cannons = [
      { id: 'cannon-test', cellX: 15, cellY: 14, x: 15 * 48, y: 14 * 48, width: 48, height: 56, isLoaded: false, aimAngleDeg: -45 },
    ];
    internals.ball.x = 15 * 48 - 1 - internals.ball.width / 2;
    internals.ball.y = 14 * 48 + 24 - internals.ball.height / 2;
    internals.ball.vx = 320;
    internals.ball.vy = 0;
    internals.ball.z = 0;
    internals.ball.vz = 0;
    internals.ball.speed = 320;
    internals.ball.isMoving = true;

    let snapshot = game.tick(16, idle);
    expect(snapshot.soundEvents).toContain('powerup');
    expect(snapshot.isAimingCannon).toBe(true);
    expect(snapshot.cannons[0].isLoaded).toBe(true);
    expect(snapshot.ball.isMoving).toBe(false);
    expect(snapshot.strokes).toBe(0);

    const powerAtCapture = snapshot.ball.power;
    const aimAtCapture = snapshot.cannons[0].aimAngleDeg;
    tick(game, 160, { right: true });
    snapshot = game.getSnapshot();
    expect(snapshot.ball.power).toBe(powerAtCapture);
    expect(snapshot.cannons[0].aimAngleDeg).toBeGreaterThan(aimAtCapture);

    snapshot = game.tick(16, { ...idle, shoot: true });
    expect(snapshot.soundEvents).toContain('cannon');
    expect(snapshot.isAimingCannon).toBe(false);
    expect(snapshot.strokes).toBe(0);
    expect(snapshot.ball.isMoving).toBe(true);

    tick(game, 64);
    snapshot = game.getSnapshot();
    expect(snapshot.strokes).toBe(0);
    expect(snapshot.ball.elevation).toBeGreaterThan(0);
  });

  it('deep-copies moving hazard arrays in getSnapshot', () => {
    const game = new MiniGolfGame();
    const internals = game as unknown as {
      cars: Array<{ id: string; x: number; y: number; width: number; height: number; facing: 1 | -1; dirX: 1 | -1; speed: number; hitCooldownUntilMs: number; cellX: number; cellY: number }>;
      windmills: Array<{ id: string; x: number; y: number; width: number; height: number; angleDeg: number; hubX: number; hubY: number; angleRad: number; speedRadPerSec: number; bladeLength: number; bladeCount: number; cellX: number; cellY: number }>;
      moles: Array<{ id: string; x: number; y: number; width: number; height: number; isUp: boolean; popRatio: number; phaseMs: number; catchCooldownUntilMs: number; cellX: number; cellY: number }>;
      teleporters: Array<{ id: string; pairId: string; x: number; y: number; width: number; height: number; pulse: number; cellX: number; cellY: number }>;
      cannons: Array<{ id: string; x: number; y: number; width: number; height: number; isLoaded: boolean; aimAngleDeg: number; cellX: number; cellY: number }>;
      loadedCannonIndex: number;
    };

    internals.cars = [{
      id: 'car-copy', x: 10, y: 20, width: 56, height: 36, facing: 1, dirX: 1, speed: 220, hitCooldownUntilMs: 0, cellX: 0, cellY: 0,
    }];
    internals.windmills = [{
      id: 'windmill-copy', x: 30, y: 40, width: 48, height: 48, angleDeg: 90, hubX: 54, hubY: 64, angleRad: Math.PI / 2, speedRadPerSec: 1.6, bladeLength: 66, bladeCount: 4, cellX: 1, cellY: 1,
    }];
    internals.moles = [{
      id: 'mole-copy', x: 50, y: 60, width: 40, height: 40, isUp: true, popRatio: 1, phaseMs: 0, catchCooldownUntilMs: 0, cellX: 2, cellY: 2,
    }];
    internals.teleporters = [{
      id: 'tele-copy', pairId: 'copy', x: 70, y: 80, width: 48, height: 48, pulse: 0.5, cellX: 3, cellY: 3,
    }];
    internals.cannons = [{
      id: 'cannon-copy', x: 90, y: 100, width: 48, height: 56, isLoaded: true, aimAngleDeg: -45, cellX: 4, cellY: 4,
    }];
    internals.loadedCannonIndex = 0;

    const snapshot = game.getSnapshot();
    snapshot.cars[0].x = 999;
    snapshot.cars.length = 0;
    snapshot.windmills[0].angleDeg = 180;
    snapshot.windmills.length = 0;
    snapshot.moles[0].isUp = false;
    snapshot.moles.length = 0;
    snapshot.teleporters[0].pairId = 'mutated';
    snapshot.teleporters.length = 0;
    snapshot.cannons[0].isLoaded = false;
    snapshot.cannons.length = 0;

    const next = game.getSnapshot();
    expect(next.cars).toHaveLength(1);
    expect(next.cars[0].x).toBe(10);
    expect(next.windmills).toHaveLength(1);
    expect(next.windmills[0].angleDeg).toBe(90);
    expect(next.moles).toHaveLength(1);
    expect(next.moles[0].isUp).toBe(true);
    expect(next.teleporters).toHaveLength(1);
    expect(next.teleporters[0].pairId).toBe('copy');
    expect(next.cannons).toHaveLength(1);
    expect(next.cannons[0].isLoaded).toBe(true);
  });
});
