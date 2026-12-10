import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HOSANAPTOR_BOSS_START_MS,
  HOSANAPTOR_FINAL_LEVEL,
  HOSANAPTOR_LEVEL_DURATION_MS,
  HOSANAPTOR_SAVE_VERSION,
  HOSANAPTOR_SHOP_ITEMS,
  HosanaptorDifficulty,
  type HosanaptorEnemyKind,
  HosanaptorGame,
  HosanaptorInputState,
  HosanaptorSaveState,
  getHosanaptorBossKindForLevel,
  isHosanaptorBossLevel,
  isHosanaptorIntermediateBossLevel,
} from './HosanaptorGame';
import { HOSANAPTOR_ASSETS } from './HosanaptorAssets';
import { HosanaptorPersistence } from './HosanaptorPersistence';

const TEST_FRAME_MS = 50;
// Covers the level-clear pause PLUS the level-start intro splash (LEVEL_INTRO_MS
// freezes the level clock for ~2.4s on every level launched through the normal flow).
const LEVEL_CLEAR_FRAME_BUFFER = 100;

const idle: HosanaptorInputState = {
  left: false,
  right: false,
  up: false,
  down: false,
  fire: true,
};

// The game now opens on the main menu; gameplay tests skip it by starting a run
// directly (the menu flow itself is covered by dedicated tests below).
function newPlayingGame(): HosanaptorGame {
  const game = new HosanaptorGame();
  (game as unknown as { state: string }).state = 'playing';
  return game;
}

function run(game: HosanaptorGame, frames: number, input: Partial<HosanaptorInputState> = {}): void {
  for (let i = 0; i < frames; i++) {
    game.tick(TEST_FRAME_MS, { ...idle, ...input }, 1280, 720);
  }
}

function framesForMs(durationMs: number): number {
  return Math.ceil(durationMs / TEST_FRAME_MS);
}

// From a fresh shop the cursor is on row 0; wrapping back by one lands on the LAUNCH
// row, so this buys nothing and starts the next level.
function launchFromShop(game: HosanaptorGame): void {
  game.moveShopCursor(-1);
  game.confirmShopSelection();
}

function runProtected(game: HosanaptorGame, frames: number, input: Partial<HosanaptorInputState> = {}): void {
  const protectedGame = game as unknown as { player: { hp: number; maxHp: number; invulnerableMs: number } };
  for (let i = 0; i < frames; i++) {
    protectedGame.player.hp = protectedGame.player.maxHp;
    protectedGame.player.invulnerableMs = 60_000;
    game.tick(TEST_FRAME_MS, { ...idle, ...input }, 1280, 720);
  }
}

// The game clamps dt to 50ms per tick, so the velocity-based ship needs several
// idle frames to coast to a stop. Run enough frames to settle and report the last
// two x positions so callers can assert a steady (no-movement) state.
function settleGameX(game: HosanaptorGame): { prev: number; last: number } {
  let prev = game.tick(50, idle, 1280, 720).player.x;
  let last = prev;
  for (let i = 0; i < 30; i++) {
    prev = last;
    last = game.tick(50, idle, 1280, 720).player.x;
  }
  return { prev, last };
}

describe('HosanaptorGame', () => {
  beforeEach(() => {
    vi.stubGlobal('CreateObject', (type: string) => {
      if (type === 'roFontRegistry') {
        return { GetDefaultFont: () => ({ uri: '', size: 24 }) };
      }
      if (type === 'roRegistrySection') {
        return { Exists: () => false, Read: () => '', Write: () => undefined, Delete: () => undefined, Flush: () => undefined };
      }
      return { uri: '', volume: 0, control: '' };
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fires and spawns enemies during level one', () => {
    const game = newPlayingGame();
    run(game, 50, { left: true });
    const snapshot = game.getSnapshot();
    expect(snapshot.level).toBe(1);
    expect(snapshot.playerProjectiles.length).toBeGreaterThan(0);
    expect(snapshot.enemies.length).toBeGreaterThan(0);
  });

  it('keeps level one to onboarding enemies only', () => {
    const game = newPlayingGame();
    run(game, 140, { left: true });
    const kinds = new Set(game.getSnapshot().enemies.map(enemy => enemy.kind));
    expect([...kinds].every(kind => kind === 'scout' || kind === 'fighter')).toBe(true);
  });

  it('keeps the player inside the viewport', () => {
    const game = newPlayingGame();
    run(game, 80, { left: true, up: true });
    const snapshot = game.getSnapshot();
    expect(snapshot.player.x).toBeGreaterThanOrEqual(12);
    expect(snapshot.player.y).toBeGreaterThanOrEqual(720 * 0.42);
  });

  it('spawns in the gameplay viewport and keeps the exhaust inside the bottom safe area', () => {
    const game = new HosanaptorGame();
    game.setViewportSize(1280, 720);
    game.reset();

    const spawned = game.getSnapshot().player;
    expect(spawned.x).toBe(1280 / 2 - spawned.width / 2);
    expect(spawned.y).toBe(720 - spawned.height - 54);

    runProtected(game, 30, { down: true });
    expect(game.getSnapshot().player.y).toBe(720 - spawned.height - 54);
  });

  it('ramps a short direction tap from precision movement into normal hold speed', () => {
    const game = newPlayingGame();
    const initialX = game.getSnapshot().player.x;
    runProtected(game, 1, { right: true });
    const afterFirstFrame = game.getSnapshot().player.x;
    runProtected(game, 3, { right: true });
    const beforeLaterFrame = game.getSnapshot().player.x;
    runProtected(game, 1, { right: true });
    const afterLaterFrame = game.getSnapshot().player.x;

    const firstFrameDelta = afterFirstFrame - initialX;
    const laterFrameDelta = afterLaterFrame - beforeLaterFrame;
    expect(firstFrameDelta).toBeGreaterThan(0);
    expect(laterFrameDelta).toBeGreaterThan(firstFrameDelta * 1.45);
  });

  it('responds slightly faster vertically than horizontally for dodge corrections', () => {
    const horizontal = newPlayingGame();
    const vertical = newPlayingGame();
    const startX = horizontal.getSnapshot().player.x;
    const startY = vertical.getSnapshot().player.y;

    runProtected(horizontal, 6, { right: true });
    runProtected(vertical, 6, { up: true });

    const horizontalDelta = horizontal.getSnapshot().player.x - startX;
    const verticalDelta = startY - vertical.getSnapshot().player.y;
    expect(verticalDelta).toBeGreaterThan(horizontalDelta * 1.08);
  });

  it('normalizes diagonal movement against cardinal movement', () => {
    const vertical = newPlayingGame();
    const diagonal = newPlayingGame();
    const startVerticalY = vertical.getSnapshot().player.y;
    const startDiagonalX = diagonal.getSnapshot().player.x;
    const startDiagonalY = diagonal.getSnapshot().player.y;

    runProtected(vertical, 8, { up: true });
    runProtected(diagonal, 8, { right: true, up: true });

    const verticalDelta = startVerticalY - vertical.getSnapshot().player.y;
    const diagonalSnapshot = diagonal.getSnapshot().player;
    const diagonalDx = diagonalSnapshot.x - startDiagonalX;
    const diagonalDy = startDiagonalY - diagonalSnapshot.y;
    const diagonalDistance = Math.sqrt(diagonalDx * diagonalDx + diagonalDy * diagonalDy);
    expect(diagonalDistance).toBeLessThan(verticalDelta * 1.08);
    expect(diagonalDistance).toBeGreaterThan(verticalDelta * 0.85);
  });

  it('brakes at screen edges so reversing direction is immediate', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      player: { x: number; y: number; width: number; hp: number; maxHp: number; invulnerableMs: number };
      playerVx: number;
    };
    const maxX = 1280 - internal.player.width - 12;
    internal.player.x = maxX;
    internal.playerVx = 0.6;
    internal.player.hp = internal.player.maxHp;
    internal.player.invulnerableMs = 60_000;

    game.tick(TEST_FRAME_MS, { ...idle, right: true }, 1280, 720);
    expect(game.getSnapshot().player.x).toBe(maxX);
    expect(internal.playerVx).toBe(0);

    runProtected(game, 2, { left: true });
    expect(game.getSnapshot().player.x).toBeLessThan(maxX - 1);
    expect(internal.playerVx).toBeLessThan(0);
  });

  it('treats levels 3, 6, 9 and 10 as boss levels', () => {
    for (const level of [1, 2, 4, 5, 7, 8]) {
      expect(isHosanaptorBossLevel(level)).toBe(false);
    }
    for (const level of [3, 6, 9, 10]) {
      expect(isHosanaptorBossLevel(level)).toBe(true);
    }
    expect(HOSANAPTOR_FINAL_LEVEL).toBe(10);
  });

  it('maps boss levels to distinct boss kinds', () => {
    expect(getHosanaptorBossKindForLevel(3)).toBe('carrier');
    expect(getHosanaptorBossKindForLevel(6)).toBe('dreadnought');
    expect(getHosanaptorBossKindForLevel(9)).toBe('warstation');
    expect(getHosanaptorBossKindForLevel(10)).toBe('mothership');
  });

  it('ramps level difficulty gently and monotonically across the campaign', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      level: number;
      getDifficulty(): number;
      getWaveIntervalMs(): number;
      getScrollSpeed(): number;
    };
    let previousDifficulty = 0;
    let previousScrollSpeed = 0;
    let previousWaveInterval = Number.POSITIVE_INFINITY;

    for (let level = 1; level <= HOSANAPTOR_FINAL_LEVEL; level++) {
      internal.level = level;
      const difficulty = internal.getDifficulty();
      const scrollSpeed = internal.getScrollSpeed();
      const waveInterval = internal.getWaveIntervalMs();
      expect(difficulty).toBeGreaterThan(previousDifficulty);
      expect(scrollSpeed).toBeGreaterThan(previousScrollSpeed);
      expect(waveInterval).toBeLessThan(previousWaveInterval);
      previousDifficulty = difficulty;
      previousScrollSpeed = scrollSpeed;
      previousWaveInterval = waveInterval;
    }

    internal.level = 1;
    const level1Difficulty = internal.getDifficulty();
    const level1WaveInterval = internal.getWaveIntervalMs();
    internal.level = 2;
    expect(internal.getDifficulty() - level1Difficulty).toBeLessThan(0.6);
    expect(level1WaveInterval - internal.getWaveIntervalMs()).toBeLessThan(140);
  });

  it('advances through the first two levels via the shop', () => {
    const game = newPlayingGame();
    runProtected(game, framesForMs(HOSANAPTOR_LEVEL_DURATION_MS) + LEVEL_CLEAR_FRAME_BUFFER, { left: true });
    // Clearing a level now drops into the upgrade shop instead of auto-advancing.
    expect(game.getSnapshot().state).toBe('shop');
    expect(game.getSnapshot().level).toBe(1);
    launchFromShop(game);
    expect(game.getSnapshot().level).toBe(2);
    expect(game.getSnapshot().state).toBe('playing');

    runProtected(game, framesForMs(HOSANAPTOR_LEVEL_DURATION_MS) + LEVEL_CLEAR_FRAME_BUFFER, { right: true });
    expect(game.getSnapshot().state).toBe('shop');
    launchFromShop(game);
    expect(game.getSnapshot().level).toBe(3);
  });

  it('spawns the boss when a boss level reaches its boss start time', () => {
    const game = newPlayingGame();
    const internal = game as unknown as { level: number; levelElapsedMs: number };
    internal.level = 3;
    internal.levelElapsedMs = HOSANAPTOR_BOSS_START_MS;
    game.tick(TEST_FRAME_MS, idle, 1280, 720);
    const snapshot = game.getSnapshot();
    expect(snapshot.level).toBe(3);
    expect(snapshot.enemies.some(enemy => enemy.kind === 'boss')).toBe(true);
    expect(snapshot.bossMaxHp).toBeGreaterThan(0);
  });

  it('uses the dev level duration override only for debug-launched levels', () => {
    const normal = newPlayingGame();
    normal.setDevLevelDurationMinutes(2);
    (normal as unknown as { levelElapsedMs: number }).levelElapsedMs = 120001;
    normal.tick(TEST_FRAME_MS, idle, 1280, 720);
    expect(normal.getSnapshot().state).toBe('playing');

    const debug = new HosanaptorGame();
    debug.setDevLevelDurationMinutes(2);
    debug.startDevLevel(1);
    (debug as unknown as { levelElapsedMs: number }).levelElapsedMs = 120001;
    debug.tick(TEST_FRAME_MS, idle, 1280, 720);
    expect(debug.getSnapshot().state).toBe('levelClear');
  });

  it('uses the dev level duration override for debug boss arrival timing', () => {
    const game = new HosanaptorGame();
    game.setDevLevelDurationMinutes(2);
    game.startDevLevel(3);
    (game as unknown as { levelElapsedMs: number }).levelElapsedMs = 120000;

    game.tick(TEST_FRAME_MS, idle, 1280, 720);
    expect(game.getSnapshot().bossMaxHp).toBeGreaterThan(0);
  });

  it('keeps level 5 heavy combat within the Roku performance budget', () => {
    const game = newPlayingGame();
    game.setPerformanceBudget(6, 8, 6);
    const internal = game as unknown as {
      level: number;
      levelIntroMs: number;
      pickups: unknown[];
      player: { hp: number; maxHp: number; invulnerableMs: number };
    };
    internal.level = 5;
    internal.levelIntroMs = 0;

    for (let i = 0; i < 500; i++) {
      internal.player.hp = internal.player.maxHp;
      internal.player.invulnerableMs = 60_000;
      const snap = game.tick(TEST_FRAME_MS, idle, 1280, 720);
      expect(snap.enemies.length).toBeLessThanOrEqual(6);
      expect(snap.playerProjectiles.length).toBeLessThanOrEqual(8);
      expect(snap.enemyProjectiles.length).toBeLessThanOrEqual(6);
      expect(internal.pickups.length).toBeLessThanOrEqual(12);
    }
  });

  it('uses tougher boss hull values for direct boss starts', () => {
    const cases = [
      [3, 450],
      [6, 720],
      [9, 980],
      [10, 1400],
    ] as const;

    for (const [level, maxHp] of cases) {
      const game = new HosanaptorGame();
      game.startDevBoss(level);
      expect(game.getSnapshot().bossMaxHp).toBe(maxHp);
    }
  });

  it('scales boss hull by selected difficulty', () => {
    const cases: Array<[HosanaptorDifficulty, number]> = [
      ['easy', 315],
      ['medium', 450],
      ['hard', 608],
    ];

    for (const [difficulty, maxHp] of cases) {
      const game = new HosanaptorGame();
      (game as unknown as { difficulty: HosanaptorDifficulty }).difficulty = difficulty;
      game.startDevBoss(3);
      expect(game.getSnapshot().bossMaxHp).toBe(maxHp);
    }
  });

  it('spawns each direct boss with its own boss kind', () => {
    const cases = [
      [3, 'carrier'],
      [6, 'dreadnought'],
      [9, 'warstation'],
      [10, 'mothership'],
    ] as const;

    for (const [level, bossKind] of cases) {
      const game = new HosanaptorGame();
      game.startDevBoss(level);
      const boss = game.getSnapshot().enemies.find(enemy => enemy.kind === 'boss');
      expect(boss?.bossKind).toBe(bossKind);
    }
  });

  it('moves each boss on both axes while keeping it in bounds', () => {
    for (const level of [3, 6, 9, 10] as const) {
      const game = new HosanaptorGame();
      game.startDevBoss(level);
      const before = game.getSnapshot().enemies.find(enemy => enemy.kind === 'boss');
      expect(before).toBeDefined();
      // Snapshot entities are live references — capture values before ticking.
      const beforeX = before?.x ?? 0;
      const beforeY = before?.y ?? 0;

      game.tick(250, idle, 1280, 720);
      const after = game.getSnapshot().enemies.find(enemy => enemy.kind === 'boss');

      expect(after?.x).not.toBeCloseTo(beforeX);
      expect(after?.y).not.toBeCloseTo(beforeY);
      expect(after?.x ?? 0).toBeGreaterThanOrEqual(0);
      expect((after?.x ?? 0) + (after?.width ?? 0)).toBeLessThanOrEqual(1280);
      expect(after?.y ?? 0).toBeGreaterThanOrEqual(0);
      expect((after?.y ?? 0) + (after?.height ?? 0)).toBeLessThanOrEqual(720);
    }
  });

  it('gives each boss a distinct opening shot pattern', () => {
    const cases = [
      [3, 4],
      [6, 5],
      [9, 6],
      [10, 7],
    ] as const;

    for (const [level, expectedShots] of cases) {
      const game = new HosanaptorGame();
      game.startDevBoss(level);
      const internal = game as unknown as {
        enemyProjectiles: Array<unknown>;
        enemies: Array<{ kind: string; fireMs: number }>;
      };
      const boss = internal.enemies.find(enemy => enemy.kind === 'boss');
      if (boss) {
        boss.fireMs = 10;
      }

      game.tick(50, idle, 1280, 720);

      expect(internal.enemyProjectiles.length).toBe(expectedShots);
    }
  });

  it('advances to the next level after defeating a non-final boss', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      level: number;
      bossSpawned: boolean;
      enemies: Array<{ id: number; kind: 'boss'; x: number; y: number; width: number; height: number; hp: number; maxHp: number; vx: number; vy: number; phase: number; fireMs: number }>;
      playerProjectiles: Array<{ id: number; kind: 'player'; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number }>;
    };
    internal.level = 6;
    internal.bossSpawned = true;
    internal.enemies = [
      { id: 7001, kind: 'boss', x: 600, y: 80, width: 300, height: 210, hp: 1, maxHp: 225, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    internal.playerProjectiles = [
      { id: 7101, kind: 'player', x: 740, y: 160, width: 16, height: 34, vx: 0, vy: 0, damage: 5 },
    ];

    game.tick(TEST_FRAME_MS, idle, 1280, 720);
    expect(game.getSnapshot().state).toBe('levelClear');

    run(game, LEVEL_CLEAR_FRAME_BUFFER);
    // Defeating a guardian boss clears the level into the shop; launching advances.
    expect(game.getSnapshot().state).toBe('shop');
    expect(game.getSnapshot().level).toBe(6);
    launchFromShop(game);
    expect(game.getSnapshot().level).toBe(7);
    expect(game.getSnapshot().state).toBe('playing');
  });

  it('wins the run after defeating the final boss on level ten', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      level: number;
      bossSpawned: boolean;
      enemies: Array<{ id: number; kind: 'boss'; x: number; y: number; width: number; height: number; hp: number; maxHp: number; vx: number; vy: number; phase: number; fireMs: number }>;
      playerProjectiles: Array<{ id: number; kind: 'player'; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number }>;
    };
    internal.level = HOSANAPTOR_FINAL_LEVEL;
    internal.bossSpawned = true;
    internal.enemies = [
      { id: 8001, kind: 'boss', x: 600, y: 80, width: 300, height: 210, hp: 1, maxHp: 420, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    internal.playerProjectiles = [
      { id: 8101, kind: 'player', x: 740, y: 160, width: 16, height: 34, vx: 0, vy: 0, damage: 5 },
    ];

    game.tick(TEST_FRAME_MS, idle, 1280, 720);
    expect(game.getSnapshot().state).toBe('won');
  });

  it('drops a collectible credit coin when an enemy is destroyed, banked on pickup', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; vx: number; vy: number; phase: number; fireMs: number }>;
      playerProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number }>;
      pickups: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vy: number; value?: number }>;
      player: { x: number; y: number; width: number; height: number };
    };
    internal.enemies = [
      { id: 9601, kind: 'gunship', x: 600, y: 200, width: 112, height: 72, hp: 1, maxHp: 10, hitFlashMs: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    internal.playerProjectiles = [
      { id: 9701, kind: 'player', x: 640, y: 230, width: 16, height: 34, vx: 0, vy: 0, damage: 5, hitCooldownMs: 0 },
    ];

    game.tick(50, idle, 1280, 720);

    // The kill spills a coin worth the gunship reward; credits are not banked until collected.
    const coin = internal.pickups.find(p => p.kind === 'coin');
    expect(coin).toBeDefined();
    // Level 1 also applies the early-campaign reward ramp, so the first shop stays lean.
    expect(coin?.value).toBe(12);
    expect(game.getSnapshot().credits).toBe(0);
    expect(game.getSnapshot().score).toBeGreaterThan(0);

    // Fly the ship onto the coin to collect it.
    if (coin) {
      coin.x = internal.player.x;
      coin.y = internal.player.y;
    }
    game.tick(16, idle, 1280, 720);
    expect(game.getSnapshot().credits).toBe(12);
  });

  it('ramps medium credit rewards up after the first levels', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      level: number;
      creditValueFor(enemy: { kind: string }): number;
    };

    internal.level = 1;
    expect(internal.creditValueFor({ kind: 'gunship' })).toBe(12);

    internal.level = 2;
    expect(internal.creditValueFor({ kind: 'gunship' })).toBe(19);

    internal.level = 3;
    expect(internal.creditValueFor({ kind: 'gunship' })).toBe(27);
  });

  it('vacuums a nearby coin toward the ship', () => {
    const game = newPlayingGame();
    game.tick(0, idle, 1280, 720);
    const internal = game as unknown as {
      player: { x: number; y: number; width: number; height: number };
      pickups: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx?: number; vy: number; value?: number }>;
    };
    const pcx = internal.player.x + internal.player.width / 2;
    // A coin sitting ~150px to the right of the ship, inside magnet range.
    internal.pickups = [
      { id: 7001, kind: 'coin', x: pcx + 150, y: internal.player.y, width: 36, height: 36, vx: 0, vy: 0.2, value: 14 },
    ];
    const startX = internal.pickups[0].x;
    game.tick(16, idle, 1280, 720);
    const coin = internal.pickups.find(p => p.id === 7001);
    expect(coin?.x ?? startX).toBeLessThan(startX); // pulled left toward the ship
  });

  it('opens the shop with credits and a LAUNCH row after a level clears', () => {
    const game = newPlayingGame();
    const internal = game as unknown as { state: string; credits: number };
    internal.state = 'shop';
    internal.credits = 500;

    const shop = game.getSnapshot().shop;
    expect(shop).toBeDefined();
    expect(shop?.credits).toBe(500);
    expect(shop?.items.length).toBe(HOSANAPTOR_SHOP_ITEMS.length);
    expect(shop?.launchIndex).toBe(HOSANAPTOR_SHOP_ITEMS.length);
  });

  it('buys an upgrade tier and deducts its credits', () => {
    const game = newPlayingGame();
    const internal = game as unknown as { state: string; credits: number; shopSelection: number };
    internal.state = 'shop';
    internal.credits = 1000;
    internal.shopSelection = 0; // Fire Rate (cost 150)

    expect(game.confirmShopSelection()).toBe(true);
    const snap = game.getSnapshot();
    expect(snap.credits).toBe(850);
    expect(snap.shop?.items.find(item => item.id === 'fireRate')?.tier).toBe(1);
  });

  it('refuses a purchase the player cannot afford', () => {
    const game = newPlayingGame();
    const internal = game as unknown as { state: string; credits: number; shopSelection: number };
    internal.state = 'shop';
    internal.credits = 50; // less than the 150 fire-rate cost
    internal.shopSelection = 0;

    expect(game.confirmShopSelection()).toBe(false);
    const snap = game.getSnapshot();
    expect(snap.credits).toBe(50);
    expect(snap.shop?.items[0].tier).toBe(0);
    expect(snap.shop?.items[0].affordable).toBe(false);
  });

  it('hull upgrade raises max hull and fully repairs', () => {
    const game = newPlayingGame();
    const hullIndex = HOSANAPTOR_SHOP_ITEMS.findIndex(item => item.id === 'hull');
    const internal = game as unknown as { state: string; credits: number; shopSelection: number; player: { hp: number; maxHp: number } };
    internal.state = 'shop';
    internal.credits = 1000;
    internal.shopSelection = hullIndex;
    internal.player.hp = 4;

    expect(game.confirmShopSelection()).toBe(true);
    const snap = game.getSnapshot();
    expect(snap.player.maxHp).toBe(20); // 16 base + 4
    expect(snap.player.hp).toBe(20); // full repair
  });

  it('launches the next level from the shop LAUNCH row', () => {
    const game = newPlayingGame();
    const internal = game as unknown as { state: string; level: number };
    internal.state = 'shop';
    internal.level = 4;

    game.moveShopCursor(-1); // wrap to LAUNCH
    expect(game.getSnapshot().shop?.selection).toBe(HOSANAPTOR_SHOP_ITEMS.length);

    expect(game.confirmShopSelection()).toBe(true);
    const snap = game.getSnapshot();
    expect(snap.state).toBe('playing');
    expect(snap.level).toBe(5);
    expect(snap.shop).toBeUndefined();
  });

  it('shield absorbs a hit before the hull takes damage', () => {
    const game = newPlayingGame();
    game.tick(0, idle, 1280, 720);
    const internal = game as unknown as {
      shakeMs: number;
      player: { x: number; y: number; width: number; height: number; hp: number; maxHp: number; shield: number; maxShield: number; invulnerableMs: number };
      enemyProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number }>;
    };
    internal.player.shield = 1;
    internal.player.maxShield = 1;
    internal.player.hp = 10;
    internal.player.invulnerableMs = 0;
    internal.enemyProjectiles = [
      {
        id: 4101,
        kind: 'enemy',
        x: internal.player.x + internal.player.width / 2 - 9,
        y: internal.player.y + internal.player.height / 2 - 14,
        width: 18,
        height: 28,
        vx: 0,
        vy: 0,
        damage: 1,
        hitCooldownMs: 0,
      },
    ];

    game.tick(50, idle, 1280, 720);
    const snap = game.getSnapshot();

    expect(snap.player.shield).toBe(0); // shield consumed
    expect(snap.player.hp).toBe(10); // hull untouched
    expect(snap.shakeMs).toBeGreaterThan(0);
    expect(internal.shakeMs).toBeGreaterThanOrEqual(170);
  });

  it('enemy projectile hull damage kicks screen shake', () => {
    const game = newPlayingGame();
    game.tick(0, idle, 1280, 720);
    const internal = game as unknown as {
      player: { x: number; y: number; width: number; height: number; hp: number; shield: number; invulnerableMs: number };
      enemyProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number }>;
    };
    internal.player.shield = 0;
    internal.player.hp = 10;
    internal.player.invulnerableMs = 0;
    internal.enemyProjectiles = [
      {
        id: 4102,
        kind: 'enemy',
        x: internal.player.x + internal.player.width / 2 - 9,
        y: internal.player.y + internal.player.height / 2 - 14,
        width: 18,
        height: 28,
        vx: 0,
        vy: 0,
        damage: 1,
        hitCooldownMs: 0,
      },
    ];

    const snap = game.tick(50, idle, 1280, 720);

    expect(snap.player.hp).toBe(9);
    expect(snap.shakeMs).toBeGreaterThan(0);
  });

  it('scales shield hit capacity by difficulty and tier', () => {
    const cases: Array<{ difficulty: HosanaptorDifficulty; expected: number[] }> = [
      { difficulty: 'easy', expected: [16, 24, 32] },
      { difficulty: 'medium', expected: [12, 18, 24] },
      { difficulty: 'hard', expected: [8, 13, 18] },
    ];

    for (const { difficulty, expected } of cases) {
      const game = newPlayingGame();
      (game as unknown as { difficulty: HosanaptorDifficulty }).difficulty = difficulty;
      for (let tier = 1; tier <= expected.length; tier++) {
        game.setDevUpgradeTier('shield', tier);
        const snap = game.getSnapshot();
        expect(snap.player.maxShield).toBe(expected[tier - 1]);
        expect(snap.player.shield).toBe(expected[tier - 1]);
      }
    }
  });

  it('keeps ground targets moving with the scrolling terrain', () => {
    const game = newPlayingGame();
    (game as unknown as { level: number }).level = 2;
    run(game, 100, { fire: false });
    const before = game.getSnapshot();
    const ground = before.enemies.find(enemy => enemy.kind === 'turret' || enemy.kind === 'tank' || enemy.kind === 'bunker' || enemy.kind === 'sam');
    expect(ground).toBeDefined();
    // Snapshot entities are live references — capture values before ticking.
    const groundId = ground?.id;
    const groundY = ground?.y ?? 0;
    const beforeScrollY = before.scrollY;

    game.tick(100, { ...idle, fire: false }, 1280, 720);
    const after = game.getSnapshot();
    const movedGround = after.enemies.find(enemy => enemy.id === groundId);

    expect(movedGround).toBeDefined();
    expect((movedGround?.y ?? 0) - groundY).toBeCloseTo(after.scrollY - beforeScrollY, 4);
  });

  it('drops nuclear bomb pickups on a level schedule', () => {
    const game = newPlayingGame();
    // Normal levels schedule 4 nuke drops; the first lands at duration/5. Run just past
    // that so the freshly dropped bomb is still falling on screen.
    runProtected(game, framesForMs(HOSANAPTOR_LEVEL_DURATION_MS / 5) + 4);

    expect(game.getSnapshot().pickups.some(pickup => pickup.kind === 'nuke')).toBe(true);
  });

  it('caps nuclear bomb inventory at three pickups', () => {
    const game = newPlayingGame();
    game.tick(0, idle, 1280, 720);
    const internal = game as unknown as {
      player: { x: number; y: number; nukes: number };
      pickups: Array<{ id: number; kind: 'nuke'; x: number; y: number; width: number; height: number; vy: number }>;
    };
    internal.player.nukes = 2;
    internal.pickups = [
      { id: 1001, kind: 'nuke', x: internal.player.x, y: internal.player.y, width: 44, height: 44, vy: 0 },
      { id: 1002, kind: 'nuke', x: internal.player.x, y: internal.player.y, width: 44, height: 44, vy: 0 },
    ];

    game.tick(50, idle, 1280, 720);

    expect(game.getSnapshot().player.nukes).toBe(3);
  });

  it('uses a nuclear bomb to destroy visible enemies and clear enemy shots', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      player: { nukes: number };
      enemies: Array<{
        id: number;
        kind: 'scout';
        x: number;
        y: number;
        width: number;
        height: number;
        hp: number;
        maxHp: number;
        vx: number;
        vy: number;
        phase: number;
        fireMs: number;
      }>;
      enemyProjectiles: Array<{ id: number; kind: 'enemy'; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number }>;
    };
    internal.player.nukes = 1;
    internal.enemies = [
      { id: 2001, kind: 'scout', x: 200, y: 120, width: 70, height: 58, hp: 2, maxHp: 2, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
      { id: 2002, kind: 'scout', x: -100, y: 120, width: 70, height: 58, hp: 2, maxHp: 2, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    internal.enemyProjectiles = [
      { id: 3001, kind: 'enemy', x: 200, y: 300, width: 18, height: 28, vx: 0, vy: 0, damage: 1 },
    ];

    expect(game.triggerNuke()).toBe(true);
    game.tick(50, idle, 1280, 720);
    const snapshot = game.getSnapshot();

    expect(snapshot.player.nukes).toBe(0);
    expect(snapshot.enemies.some(enemy => enemy.id === 2001)).toBe(false);
    expect(snapshot.enemies.some(enemy => enemy.id === 2002)).toBe(true);
    expect(snapshot.enemyProjectiles.length).toBe(0);
    expect(snapshot.toastMessage).toBe('NUCLEAR BLAST');
  });

  it('uses a nuclear bomb to damage a visible boss by twenty percent', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      player: { nukes: number };
      enemies: Array<{
        id: number;
        kind: 'boss';
        x: number;
        y: number;
        width: number;
        height: number;
        hp: number;
        maxHp: number;
        vx: number;
        vy: number;
        phase: number;
        fireMs: number;
      }>;
    };
    internal.player.nukes = 1;
    internal.enemies = [
      { id: 2101, kind: 'boss', x: 300, y: 120, width: 300, height: 210, hp: 155, maxHp: 155, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];

    expect(game.triggerNuke()).toBe(true);
    const snapshot = game.getSnapshot();
    const boss = snapshot.enemies.find(enemy => enemy.id === 2101);

    expect(snapshot.player.nukes).toBe(0);
    expect(boss?.hp).toBe(124);
    expect(snapshot.state).toBe('playing');
  });

  it('flies rockets straight up like bullets (no homing toward enemies)', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      levelElapsedMs: number;
      playerProjectiles: Array<{ id: number; kind: 'missile'; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number }>;
      enemies: Array<{ id: number; kind: 'scout'; x: number; y: number; width: number; height: number; hp: number; maxHp: number; vx: number; vy: number; phase: number; fireMs: number }>;
    };
    internal.levelElapsedMs = 6000; // suppress the opening auto-fire so only our rocket exists
    // Rocket travelling straight up, enemy parked well off to the right.
    internal.playerProjectiles = [
      { id: 5001, kind: 'missile', x: 600, y: 400, width: 22, height: 48, vx: 0, vy: -1.45, damage: 3, hitCooldownMs: 0 },
    ];
    internal.enemies = [
      { id: 5101, kind: 'scout', x: 980, y: 200, width: 70, height: 58, hp: 8, maxHp: 8, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];

    const startX = internal.playerProjectiles[0].x;
    const startY = internal.playerProjectiles[0].y;
    game.tick(50, { ...idle, fire: false }, 1280, 720);

    const rocket = internal.playerProjectiles.find(p => p.id === 5001);
    expect(rocket?.vx).toBe(0); // never steers sideways toward the enemy
    expect(rocket?.x).toBe(startX); // stays in its lane
    expect(rocket?.y ?? 0).toBeLessThan(startY); // keeps climbing
  });

  it('flashes an enemy when it survives a hit', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; vx: number; vy: number; phase: number; fireMs: number }>;
      playerProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number }>;
    };
    internal.enemies = [
      { id: 9001, kind: 'gunship', x: 600, y: 200, width: 112, height: 72, hp: 10, maxHp: 10, hitFlashMs: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    internal.playerProjectiles = [
      { id: 9101, kind: 'player', x: 640, y: 230, width: 16, height: 34, vx: 0, vy: 0, damage: 2, hitCooldownMs: 0 },
    ];

    game.tick(50, idle, 1280, 720);
    const enemy = game.getSnapshot().enemies.find(e => e.id === 9001);

    expect(enemy?.hp).toBe(8);
    expect(enemy?.hitFlashMs ?? 0).toBeGreaterThan(0);
  });

  it('deals splash damage to nearby enemies on a missile hit', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; vx: number; vy: number; phase: number; fireMs: number }>;
      playerProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number }>;
    };
    internal.enemies = [
      { id: 9201, kind: 'scout', x: 600, y: 200, width: 70, height: 58, hp: 9, maxHp: 9, hitFlashMs: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
      { id: 9202, kind: 'scout', x: 640, y: 240, width: 70, height: 58, hp: 9, maxHp: 9, hitFlashMs: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
      { id: 9203, kind: 'scout', x: 1200, y: 600, width: 70, height: 58, hp: 9, maxHp: 9, hitFlashMs: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    internal.playerProjectiles = [
      { id: 9301, kind: 'missile', x: 620, y: 210, width: 22, height: 48, vx: 0, vy: 0, damage: 3, hitCooldownMs: 0 },
    ];

    // Small dt so the missile barely moves and stays overlapping the direct target.
    game.tick(1, idle, 1280, 720);
    const snap = game.getSnapshot();

    expect(snap.enemies.find(e => e.id === 9201)?.hp).toBe(6); // direct hit: 9 - 3
    expect(snap.enemies.find(e => e.id === 9202)?.hp).toBe(8); // splash: 9 - floor(3/2)
    expect(snap.enemies.find(e => e.id === 9203)?.hp).toBe(9); // out of blast radius
  });

  it('pierces: a rocket survives its hit and goes on cooldown', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; vx: number; vy: number; phase: number; fireMs: number }>;
      playerProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number }>;
    };
    internal.enemies = [
      { id: 9401, kind: 'gunship', x: 600, y: 200, width: 112, height: 72, hp: 20, maxHp: 20, hitFlashMs: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    internal.playerProjectiles = [
      { id: 9501, kind: 'missile', x: 640, y: 220, width: 22, height: 48, vx: 0, vy: 0, damage: 3, hitCooldownMs: 0 },
    ];

    game.tick(1, idle, 1280, 720);

    const missile = internal.playerProjectiles.find(p => p.id === 9501);
    expect(missile).toBeDefined();
    expect(missile?.hitCooldownMs).toBeGreaterThan(0);
    expect(game.getSnapshot().enemies.find(e => e.id === 9401)?.hp).toBe(17);
  });

  it('a power pickup grants a temporary weapon boost that expires after ten seconds', () => {
    const game = newPlayingGame();
    game.tick(0, idle, 1280, 720);
    const internal = game as unknown as {
      player: { x: number; y: number; width: number; height: number };
      tempWeaponMs: number;
      pickups: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vy: number }>;
    };
    internal.pickups = [
      {
        id: 7001,
        kind: 'power',
        x: internal.player.x + internal.player.width / 2 - 22,
        y: internal.player.y + internal.player.height / 2 - 22,
        width: 44,
        height: 44,
        vy: 0,
      },
    ];

    // Grab the pickup, then a second tick so the effective level is recomputed.
    game.tick(50, { ...idle, fire: false }, 1280, 720);
    game.tick(50, { ...idle, fire: false }, 1280, 720);
    let snap = game.getSnapshot();
    expect(snap.player.weaponLevel).toBe(2);
    expect(snap.player.weaponTimerMs).toBeGreaterThan(0);

    // Fast-forward to the end of the boost: it reverts to the permanent (base) level.
    internal.tempWeaponMs = 30;
    game.tick(50, { ...idle, fire: false }, 1280, 720);
    snap = game.getSnapshot();
    expect(snap.player.weaponLevel).toBe(1);
    expect(snap.player.weaponTimerMs).toBe(0);
  });

  it('a rocket pickup grants temporary rocket pods that fire salvos and expire', () => {
    const game = newPlayingGame();
    game.tick(0, idle, 1280, 720);
    const internal = game as unknown as {
      player: { x: number; y: number; width: number; height: number };
      tempRocketMs: number;
      pickups: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vy: number }>;
      playerProjectiles: Array<{ kind: string }>;
    };
    internal.pickups = [
      {
        id: 7101,
        kind: 'rocket',
        x: internal.player.x + internal.player.width / 2 - 17,
        y: internal.player.y + internal.player.height / 2 - 31,
        width: 34,
        height: 62,
        vy: 0,
      },
    ];

    // Grab the pickup: pods come online without owning the shop upgrade.
    game.tick(50, { ...idle, fire: false }, 1280, 720);
    expect(internal.tempRocketMs).toBeGreaterThan(0);

    // Next firing tick launches a missile even though upgrades.rocketPods is 0.
    game.tick(50, idle, 1280, 720);
    expect(internal.playerProjectiles.some(p => p.kind === 'missile')).toBe(true);
    // One more tick so the HUD fields publish the post-salvo cooldown (they are
    // written in updateWeaponState, which runs before the fire step each tick).
    game.tick(50, { ...idle, fire: false }, 1280, 720);
    let snap = game.getSnapshot();
    expect(snap.player.rocketTimerMs).toBeGreaterThan(0);
    expect(snap.player.rocketCooldownMs).toBeGreaterThan(0);
    expect(snap.player.rocketCooldownMaxMs).toBeGreaterThanOrEqual(snap.player.rocketCooldownMs);

    // Expiry: pods go quiet and the HUD cooldown reads 0 again (ring hidden).
    internal.tempRocketMs = 30;
    game.tick(50, { ...idle, fire: false }, 1280, 720);
    snap = game.getSnapshot();
    expect(internal.tempRocketMs).toBe(0);
    expect(snap.player.rocketTimerMs).toBe(0);
    expect(snap.player.rocketCooldownMs).toBe(0);
  });

  it('destroyed enemies on the rocket lane drop a rocket gun-package', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; vx: number; vy: number; phase: number; fireMs: number }>;
      playerProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number }>;
      pickups: Array<{ id: number; kind: string }>;
    };
    // (id 18 + level 1) % 19 === 0 selects the rocket drop lane (and misses the %29 laser lane).
    internal.enemies = [
      { id: 18, kind: 'gunship', x: 600, y: 200, width: 112, height: 72, hp: 1, maxHp: 10, hitFlashMs: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    internal.playerProjectiles = [
      { id: 9701, kind: 'player', x: 640, y: 230, width: 16, height: 34, vx: 0, vy: 0, damage: 5, hitCooldownMs: 0 },
    ];

    game.tick(50, idle, 1280, 720);

    expect(internal.pickups.some(p => p.kind === 'rocket')).toBe(true);
  });

  it('exposes the wingman rect on the snapshot while the drone is alive', () => {
    const game = newPlayingGame();
    game.setDevUpgradeTier('wingman', 1);
    game.tick(50, { ...idle, fire: false }, 1280, 720);
    const snap = game.getSnapshot();
    expect(snap.player.wingmanMaxHp).toBeGreaterThan(0);
    expect(snap.wingman).toBeDefined();
    // The drone rides just left of the ship.
    const player = snap.player;
    const wingman = snap.wingman;
    expect((wingman?.x ?? 0) + (wingman?.width ?? 0) / 2).toBeLessThan(player.x + player.width / 2);

    // A destroyed drone drops out of the snapshot so the renderer hides the sprite.
    const internal = game as unknown as { player: { wingmanHp: number } };
    internal.player.wingmanHp = 0;
    game.tick(50, { ...idle, fire: false }, 1280, 720);
    expect(game.getSnapshot().wingman).toBeUndefined();
  });

  it('the wingman shrugs off rapid hits during its post-hit grace window', () => {
    const game = newPlayingGame();
    game.setDevUpgradeTier('wingman', 1);
    game.tick(50, { ...idle, fire: false }, 1280, 720);
    const internal = game as unknown as {
      player: { wingmanHp: number };
      wingmanHitCooldownMs: number;
      damageWingman(amount: number): void;
    };
    const startHp = internal.player.wingmanHp;
    expect(startHp).toBeGreaterThan(1);

    // A burst of hits inside the grace window only lands once.
    internal.damageWingman(1);
    internal.damageWingman(1);
    internal.damageWingman(1);
    expect(internal.player.wingmanHp).toBe(startHp - 1);

    // Once the grace expires the next hit lands again.
    internal.wingmanHitCooldownMs = 0;
    internal.damageWingman(1);
    expect(internal.player.wingmanHp).toBe(startHp - 2);
  });

  it('the wingman flies freely instead of riding a fixed wing offset', () => {
    const game = newPlayingGame();
    game.setDevUpgradeTier('wingman', 1);
    game.tick(16, { ...idle, fire: false }, 1280, 720);
    const first = game.getSnapshot().wingman;
    expect(first).toBeDefined();
    const firstX = first?.x ?? 0;
    const firstY = first?.y ?? 0;
    // Let the drone chase a few waypoints (player is stationary the whole time).
    for (let i = 0; i < 250; i++) {
      game.tick(16, { ...idle, fire: false }, 1280, 720);
    }
    const later = game.getSnapshot().wingman;
    const dx = Math.abs((later?.x ?? 0) - firstX);
    const dy = Math.abs((later?.y ?? 0) - firstY);
    // A bolted-on drone would sit at a constant player offset; free flight roams.
    expect(dx + dy).toBeGreaterThan(40);
  });

  it('a destroyed wingman stays dead for the level and returns on the next one', () => {
    const game = newPlayingGame();
    game.setDevUpgradeTier('wingman', 1);
    game.tick(16, { ...idle, fire: false }, 1280, 720);
    const internal = game as unknown as {
      player: { wingmanHp: number; wingmanMaxHp: number };
      wingmanHitCooldownMs: number;
      damageWingman(amount: number): void;
      advanceLevel(): void;
    };
    while (internal.player.wingmanHp > 0) {
      internal.wingmanHitCooldownMs = 0;
      internal.damageWingman(1);
    }
    // No mid-level recovery, no matter how long the level runs.
    for (let i = 0; i < 400; i++) {
      game.tick(16, { ...idle, fire: false }, 1280, 720);
    }
    expect(internal.player.wingmanHp).toBe(0);
    expect(game.getSnapshot().wingman).toBeUndefined();

    // The next level relaunches the drone at full health.
    internal.advanceLevel();
    game.tick(16, { ...idle, fire: false }, 1280, 720);
    expect(internal.player.wingmanHp).toBe(internal.player.wingmanMaxHp);
    expect(game.getSnapshot().wingman).toBeDefined();
  });

  it('reset clears temporary rocket pods from the previous run', () => {
    const game = newPlayingGame();
    const internal = game as unknown as { tempRocketMs: number };
    internal.tempRocketMs = 5000;
    game.reset();
    expect(internal.tempRocketMs).toBe(0);
  });

  it('the laser shop upgrade is owned after launch and starts its duty cycle firing', () => {
    const game = newPlayingGame();
    const laserIndex = HOSANAPTOR_SHOP_ITEMS.findIndex(item => item.id === 'laser');
    const internal = game as unknown as { state: string; credits: number; shopSelection: number };
    internal.state = 'shop';
    internal.credits = 1000;
    internal.shopSelection = laserIndex;

    expect(game.confirmShopSelection()).toBe(true);
    const shopSnap = game.getSnapshot();
    expect(shopSnap.shop?.items.find(item => item.id === 'laser')?.tier).toBe(1);
    expect(shopSnap.shop?.items.find(item => item.id === 'laser')?.maxed).toBe(true);

    // Launch the next level: the duty cycle resets to 0, so the beam starts ON and
    // counts down from the 5s firing window (no longer a permanent zero-timer beam).
    internal.shopSelection = HOSANAPTOR_SHOP_ITEMS.length;
    expect(game.confirmShopSelection()).toBe(true);
    game.tick(50, { ...idle, fire: false }, 1280, 720);
    const playSnap = game.getSnapshot();
    expect(playSnap.player.laser).toBe(true);
    expect(playSnap.player.laserTimerMs).toBeGreaterThan(0); // duty cycle: counting down from 5s ON
    expect(playSnap.player.laserCooldownMs).toBe(0); // firing, so no cooldown
    expect(playSnap.beam).toBeDefined();
  });

  it('exposes bought upgrade tiers on the player loadout snapshot', () => {
    const game = newPlayingGame();
    game.setDevUpgradeTier('fireRate', 2);
    game.setDevUpgradeTier('weapon', 2);
    game.setDevUpgradeTier('rocketPods', 2);
    game.setDevUpgradeTier('wingman', 1);
    game.setDevUpgradeTier('laser', 1);
    game.setDevUpgradeTier('hull', 3);
    game.setDevUpgradeTier('engine', 2);
    game.setDevUpgradeTier('nuke', 1);
    game.setDevUpgradeTier('pierce', 1);
    game.setDevUpgradeTier('magnet', 2);
    game.setDevUpgradeTier('revive', 1);

    const loadout = game.getSnapshot().player.loadout;
    expect(loadout.fireRate).toBe(2);
    expect(loadout.weapon).toBe(2);
    expect(loadout.rocketPods).toBe(2);
    expect(loadout.wingman).toBe(1);
    expect(loadout.laser).toBe(1);
    expect(loadout.hull).toBe(3);
    expect(loadout.engine).toBe(2);
    expect(loadout.nuke).toBe(1);
    expect(loadout.pierce).toBe(1);
    expect(loadout.magnet).toBe(2);
    expect(loadout.revive).toBe(1);
  });

  it('runs the shop laser on a 5s-on / 20s-cooldown duty cycle that re-fires', () => {
    const game = newPlayingGame();
    game.tick(0, idle, 1280, 720);
    const internal = game as unknown as {
      hasLaserUpgrade: boolean;
      laserCycleMs: number;
      laserMs: number;
      levelElapsedMs: number;
      enemies: unknown[];
    };
    internal.hasLaserUpgrade = true;
    internal.levelElapsedMs = 6000; // past the opening auto-fire window

    // Place the duty-cycle accumulator at a position, then advance one tiny frame to
    // recompute the weapon state. Enemies are cleared so the beam can't drop a laser
    // pickup that would mask the cycle (and laserMs stays 0 so no pickup beam interferes).
    const stepTo = (cycleMs: number) => {
      internal.laserCycleMs = cycleMs;
      internal.laserMs = 0;
      internal.enemies = [];
      game.tick(1, { ...idle, fire: false }, 1280, 720);
      return game.getSnapshot();
    };

    // Within the first 5s the beam fires and there is no cooldown.
    let snap = stepTo(2000);
    expect(snap.player.laser).toBe(true);
    expect(snap.player.laserCooldownMs).toBe(0);

    // Past 5s the beam is off and the cooldown counts down toward the next firing window.
    snap = stepTo(6000);
    expect(snap.player.laser).toBe(false);
    expect(snap.player.laserCooldownMs).toBeGreaterThan(0);

    // Past 25s the cycle wraps back into the ON window and the beam fires again.
    internal.laserCycleMs = 24999;
    internal.laserMs = 0;
    internal.enemies = [];
    game.tick(2, { ...idle, fire: false }, 1280, 720);
    snap = game.getSnapshot();
    expect(snap.player.laser).toBe(true);
  });

  it('rocket pods fire permanent rockets on a slower independent cadence', () => {
    const game = newPlayingGame();
    game.setDevUpgradeTier('rocketPods', 1);

    game.tick(50, idle, 1280, 720);
    expect(game.getSnapshot().playerProjectiles.filter(projectile => projectile.kind === 'missile').length).toBe(1);

    run(game, framesForMs(300));
    const snapshot = game.getSnapshot();
    expect(snapshot.playerProjectiles.filter(projectile => projectile.kind === 'missile').length).toBe(1);
    expect(snapshot.playerProjectiles.filter(projectile => projectile.kind === 'player').length).toBeGreaterThan(1);
  });

  it('wingman drones add side bullet fire without launching rockets', () => {
    const game = newPlayingGame();
    game.setDevUpgradeTier('wingman', 1);

    game.tick(50, idle, 1280, 720);
    const snapshot = game.getSnapshot();
    const playerShots = snapshot.playerProjectiles.filter(projectile => projectile.kind === 'player');
    expect(playerShots.length).toBeGreaterThanOrEqual(2);
    expect(snapshot.playerProjectiles.some(projectile => projectile.kind === 'missile')).toBe(false);
  });

  it('wingman has its own hit points and stops firing once destroyed', () => {
    const game = newPlayingGame();
    game.setDevUpgradeTier('wingman', 1);
    game.tick(0, idle, 1280, 720);
    const internal = game as unknown as {
      player: { x: number; y: number; width: number; height: number; invulnerableMs: number; wingmanHp: number };
      enemyProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number }>;
      fireCooldownMs: number;
      wingmanFireCooldownMs: number;
    };
    const wingman = game.getSnapshot().wingman;
    expect(wingman).toBeDefined();
    if (!wingman) return;
    internal.player.invulnerableMs = 0;
    internal.player.wingmanHp = 1;
    internal.enemyProjectiles = [{
      id: 991,
      kind: 'enemy',
      x: wingman.x + wingman.width * 0.35,
      y: wingman.y + wingman.height * 0.35,
      width: 18,
      height: 28,
      vx: 0,
      vy: 0,
      damage: 1,
      hitCooldownMs: 0,
    }];

    game.tick(16, idle, 1280, 720);

    expect(game.getSnapshot().player.wingmanMaxHp).toBeGreaterThan(0);
    expect(game.getSnapshot().player.wingmanHp).toBe(0);
    internal.fireCooldownMs = 0;
    internal.wingmanFireCooldownMs = 0;
    const shotsBefore = game.getSnapshot().playerProjectiles.length;
    game.tick(50, idle, 1280, 720);
    expect(game.getSnapshot().playerProjectiles.length - shotsBefore).toBe(1);
  });

  it('the laser beam ticks damage into enemies in its column only', () => {
    const game = newPlayingGame();
    game.tick(0, idle, 1280, 720);
    const internal = game as unknown as {
      hasLaserUpgrade: boolean;
      levelElapsedMs: number;
      player: { x: number; y: number; width: number; height: number };
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; vx: number; vy: number; phase: number; fireMs: number }>;
    };
    internal.hasLaserUpgrade = true;
    internal.levelElapsedMs = 6000; // no opening auto-fire, so only the beam deals damage
    const beamX = internal.player.x + internal.player.width / 2;
    internal.enemies = [
      { id: 8001, kind: 'scout', x: beamX - 10, y: 120, width: 70, height: 58, hp: 9, maxHp: 9, hitFlashMs: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
      { id: 8002, kind: 'scout', x: beamX + 500, y: 120, width: 70, height: 58, hp: 9, maxHp: 9, hitFlashMs: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];

    // Two 50ms ticks clear the 70ms beam-tick threshold once.
    game.tick(50, { ...idle, fire: false }, 1280, 720);
    game.tick(50, { ...idle, fire: false }, 1280, 720);
    const snap = game.getSnapshot();

    expect(snap.player.laser).toBe(true);
    expect(snap.beam).toBeDefined();
    expect(snap.enemies.find(e => e.id === 8001)?.hp).toBe(8); // in the beam column
    expect(snap.enemies.find(e => e.id === 8002)?.hp).toBe(9); // outside the column
  });

  it('splits a splitter into two scouts when it is destroyed', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      level: number;
      levelElapsedMs: number;
      spawnCursor: number;
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; vx: number; vy: number; phase: number; fireMs: number }>;
      playerProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number }>;
    };
    internal.level = 6;
    internal.levelElapsedMs = 6000; // suppress opening auto-fire so only our shot lands
    internal.spawnCursor = 999; // suppress scheduled waves for this isolated collision test
    internal.enemies = [
      { id: 9801, kind: 'splitter', x: 600, y: 200, width: 92, height: 76, hp: 1, maxHp: 6, hitFlashMs: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    internal.playerProjectiles = [
      { id: 9901, kind: 'player', x: 640, y: 230, width: 16, height: 34, vx: 0, vy: 0, damage: 3, hitCooldownMs: 0 },
    ];

    game.tick(50, { ...idle, fire: false }, 1280, 720);
    const scouts = game.getSnapshot().enemies.filter(e => e.kind === 'scout');

    expect(game.getSnapshot().enemies.some(e => e.id === 9801)).toBe(false); // splitter gone
    expect(scouts.length).toBe(2); // replaced by two scouts
  });

  it('fires a radial fan of heavy bolts from an orb', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      levelElapsedMs: number;
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; vx: number; vy: number; phase: number; fireMs: number }>;
      enemyProjectiles: Array<{ id: number; kind: string; style?: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number }>;
    };
    internal.levelElapsedMs = 6000;
    // Park an orb mid-screen with its fire timer about to elapse.
    internal.enemies = [
      { id: 9050, kind: 'orb', x: 600, y: 200, width: 80, height: 80, hp: 9, maxHp: 9, hitFlashMs: 0, vx: 0, vy: 0, phase: 0, fireMs: 10 },
    ];

    game.tick(50, { ...idle, fire: false }, 1280, 720);
    const shots = internal.enemyProjectiles.filter(p => p.style === 'heavy');

    expect(shots.length).toBeGreaterThanOrEqual(5); // five-way fan
    // The fan spreads horizontally: both left- and right-moving bolts exist.
    expect(shots.some(s => s.vx < 0)).toBe(true);
    expect(shots.some(s => s.vx > 0)).toBe(true);
  });

  it('steers a kamikaze toward the player while diving', () => {
    const game = newPlayingGame();
    game.tick(0, idle, 1280, 720);
    const internal = game as unknown as {
      player: { x: number; width: number };
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; vx: number; vy: number; phase: number; fireMs: number }>;
    };
    const playerCx = internal.player.x + internal.player.width / 2;
    // Kamikaze starts well to the LEFT of the player and not moving horizontally.
    internal.enemies = [
      { id: 9060, kind: 'kamikaze', x: playerCx - 400, y: 100, width: 72, height: 72, hp: 4, maxHp: 4, hitFlashMs: 0, vx: 0, vy: 0.2, phase: 0, fireMs: 9999 },
    ];

    game.tick(50, { ...idle, fire: false }, 1280, 720);
    const diver = internal.enemies.find(e => e.id === 9060);

    expect(diver).toBeDefined();
    expect(diver?.vy ?? 0).toBeGreaterThan(0.2); // accelerating its dive
    expect(diver?.vx ?? 0).toBeGreaterThan(0); // steering right, toward the player
  });

  it('provides one background per level', () => {
    expect(HOSANAPTOR_ASSETS.backgrounds.length).toBeGreaterThanOrEqual(HOSANAPTOR_FINAL_LEVEL);
  });

  it('nudges then coasts to a stop when lateral input ends', () => {
    const game = newPlayingGame();
    const start = game.getSnapshot().player.x;
    const afterNudge = game.tick(50, { ...idle, left: true }, 1280, 720).player.x;
    const afterCoast = game.tick(50, idle, 1280, 720).player.x;
    const settle = settleGameX(game);

    expect(afterNudge).toBeLessThan(start);
    expect(afterCoast).toBeLessThan(afterNudge);
    expect(start - afterNudge).toBeLessThanOrEqual(8);
    expect(start - afterCoast).toBeLessThanOrEqual(14);
    expect(Math.abs(settle.last - settle.prev)).toBeLessThan(0.5);
  });

  it('moves farther when a direction is held than when it is tapped briefly', () => {
    const tapped = newPlayingGame();
    const held = newPlayingGame();
    const start = tapped.getSnapshot().player.x;
    const tappedX = tapped.tick(50, { ...idle, right: true }, 1280, 720).player.x;
    tapped.tick(50, idle, 1280, 720);
    let heldX = held.getSnapshot().player.x;
    for (let i = 0; i < 4; i++) {
      heldX = held.tick(50, { ...idle, right: true }, 1280, 720).player.x;
    }

    expect(tappedX).toBeGreaterThan(start);
    expect(tappedX - start).toBeLessThanOrEqual(8);
    expect(heldX - start).toBeGreaterThan((tappedX - start) * 5);
  });

  it('ramps movement again after changing direction', () => {
    const game = newPlayingGame();
    const start = game.getSnapshot().player.x;
    const afterRight = game.tick(50, { ...idle, right: true }, 1280, 720).player.x;
    const afterLeft = game.tick(50, { ...idle, left: true }, 1280, 720).player.x;

    expect(afterRight).toBeGreaterThan(start);
    expect(afterRight - start).toBeLessThanOrEqual(8);
    expect(afterRight - afterLeft).toBeLessThanOrEqual(8);
  });

  it('forgives asteroid edge grazes near the raptor wings', () => {
    const game = newPlayingGame();
    game.tick(0, idle, 1280, 720);
    const internal = game as unknown as {
      levelElapsedMs: number;
      spawnCursor: number;
      player: { x: number; y: number; width: number; height: number; hp: number; shield: number; invulnerableMs: number };
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; vx: number; vy: number; phase: number; fireMs: number }>;
    };
    internal.levelElapsedMs = 6000;
    internal.spawnCursor = 999;
    internal.player.hp = 10;
    internal.player.shield = 0;
    internal.player.invulnerableMs = 0;
    const playerCx = internal.player.x + internal.player.width / 2;
    const playerCy = internal.player.y + internal.player.height / 2;
    // dx=60 keeps the rects technically overlapping but the painted rock clear of the
    // wing art. Closer than this now registers: the ellipse radii were widened after
    // the "ship visibly overlaps big asteroids but takes no damage" report.
    internal.enemies = [
      { id: 9101, kind: 'asteroid', x: playerCx + 60 - 43, y: playerCy - 38, width: 86, height: 76, hp: 4, maxHp: 4, hitFlashMs: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];

    game.tick(50, { ...idle, fire: false }, 1280, 720);

    expect(game.getSnapshot().player.hp).toBe(10);
  });

  it('still damages the raptor on direct asteroid contact', () => {
    const game = newPlayingGame();
    game.tick(0, idle, 1280, 720);
    const internal = game as unknown as {
      levelElapsedMs: number;
      spawnCursor: number;
      player: { x: number; y: number; width: number; height: number; hp: number; shield: number; invulnerableMs: number };
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; vx: number; vy: number; phase: number; fireMs: number }>;
    };
    internal.levelElapsedMs = 6000;
    internal.spawnCursor = 999;
    internal.player.hp = 10;
    internal.player.shield = 0;
    internal.player.invulnerableMs = 0;
    const playerCx = internal.player.x + internal.player.width / 2;
    const playerCy = internal.player.y + internal.player.height / 2;
    internal.enemies = [
      { id: 9102, kind: 'asteroid', x: playerCx + 20 - 43, y: playerCy - 38, width: 86, height: 76, hp: 4, maxHp: 4, hitFlashMs: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];

    game.tick(50, { ...idle, fire: false }, 1280, 720);

    expect(game.getSnapshot().player.hp).toBe(9);
  });

  it('keeps the bank frame briefly after a quick lateral tap', () => {
    const game = newPlayingGame();
    const afterTap = game.tick(50, { ...idle, left: true }, 1280, 720).player.frame;
    const afterBankHold = game.tick(50, idle, 1280, 720).player.frame;
    let afterSettled = afterBankHold;
    for (let i = 0; i < 12; i++) {
      afterSettled = game.tick(50, idle, 1280, 720).player.frame;
    }

    expect(afterTap).toBe('left');
    expect(afterBankHold).toBe('left');
    expect(afterSettled).toBe('center');
  });

  it('can load an autosave from the pause menu', () => {
    const game = new HosanaptorGame();
    game.setPersistedSave({
      version: HOSANAPTOR_SAVE_VERSION,
      difficulty: 'hard',
      level: 6,
      score: 900,
      credits: 120,
      nukes: 1,
      baseWeaponLevel: 2,
      hasLaserUpgrade: true,
      hasPierceUpgrade: false,
      hasReviveUpgrade: false,
      upgrades: { fireRate: 1, hull: 1, shield: 1, engine: 0, nuke: 1, magnet: 0, rocketPods: 0, wingman: 0 },
    });
    game.confirmMenuSelection();
    expect(game.getSnapshot().state).toBe('playing');
    game.togglePaused();
    expect(game.getSnapshot().menu?.options.map(option => option.action)).toEqual(['back', 'loadGame', 'openSettings']);

    game.moveMenuCursor(1);
    expect(game.confirmMenuSelection()).toBe(true);

    const snap = game.getSnapshot();
    expect(snap.state).toBe('playing');
    expect(snap.level).toBe(6);
    expect(snap.score).toBe(900);
    expect(snap.player.hp).toBe(snap.player.maxHp);
    expect(snap.player.shield).toBe(snap.player.maxShield);
  });

  it('opens on the main menu and starts a fresh run with the selected difficulty', () => {
    const game = new HosanaptorGame();
    const startSnap = game.getSnapshot();
    expect(startSnap.state).toBe('menu');
    expect(startSnap.menu).toBeDefined();
    expect(startSnap.menu?.page).toBe('main');
    expect(startSnap.menu?.selection).toBe(0);
    expect(startSnap.menu?.options.map(o => o.action)).toEqual(['playFresh', 'loadGame', 'openSettings']);
    expect(startSnap.menu?.options[1].enabled).toBe(false);
    expect(startSnap.menu?.options[1].description).toBe('No autosave found');

    game.confirmMenuSelection();

    const playing = game.getSnapshot();
    expect(playing.state).toBe('playing');
    expect(playing.level).toBe(1);
    expect(playing.menu).toBeUndefined();
    expect(playing.player.nukes).toBe(0);
  });

  it('opens settings, changes difficulty, and returns to the main menu', () => {
    const game = new HosanaptorGame();

    game.moveMenuCursor(2);
    expect(game.getSnapshot().menu?.options[2].action).toBe('openSettings');
    expect(game.confirmMenuSelection()).toBe(true);
    expect(game.getSnapshot().menu?.page).toBe('settings');
    expect(game.getSnapshot().menu?.options.map(o => o.action)).toEqual([
      'setDifficulty',
      'toggleSfx',
      'adjustSfxVolume',
      'toggleMusic',
      'adjustMusicVolume',
      'back',
    ]);
    expect(game.getSnapshot().menu?.options[0].label).toBe('Difficulty: Medium');

    expect(game.confirmMenuSelection()).toBe(true);
    expect(game.getSnapshot().menu?.options[0].label).toBe('Difficulty: Hard');
    expect(game.confirmMenuSelection()).toBe(true);
    expect(game.getSnapshot().menu?.options[0].label).toBe('Difficulty: Easy');

    expect(game.backMenuPage()).toBe(true);
    expect(game.getSnapshot().menu?.page).toBe('main');
    expect(game.getSnapshot().menu?.selection).toBe(2);

    game.moveMenuCursor(1);
    expect(game.getSnapshot().menu?.selection).toBe(0);
    game.confirmMenuSelection();
    const playing = game.getSnapshot();
    expect(playing.state).toBe('playing');
    expect(playing.player.nukes).toBe(1);
  });

  it('scales enemy HP up with difficulty', () => {
    const easy = new HosanaptorGame();
    const hard = new HosanaptorGame();
    const easyInternal = easy as unknown as { difficulty: string; level: number; getEnemyHp(kind: string): number };
    const hardInternal = hard as unknown as { difficulty: string; level: number; getEnemyHp(kind: string): number };
    easyInternal.difficulty = 'easy';
    easyInternal.level = 1;
    hardInternal.difficulty = 'hard';
    hardInternal.level = 1;

    const easyHp = easyInternal.getEnemyHp('gunship');
    const hardHp = hardInternal.getEnemyHp('gunship');
    expect(hardHp).toBeGreaterThan(easyHp);
  });

  it('runs ~3 minute levels', () => {
    expect(HOSANAPTOR_LEVEL_DURATION_MS).toBe(180000);
  });

  it('falls back to safe persisted audio volumes for NaN, infinity, and out-of-range values', () => {
    const registry: Record<string, string> = {
      audiodefaultsversion: '2',
      sfxvolume: 'NaN',
      musicvolume: '1e309',
    };
    vi.stubGlobal('CreateObject', (type: string) => {
      if (type === 'roRegistrySection') {
        return {
          Exists: (key: string) => Object.prototype.hasOwnProperty.call(registry, key),
          Read: (key: string) => registry[key] ?? '',
          Write: (key: string, value: string) => {
            registry[key] = value;
          },
          Delete: (key: string) => {
            delete registry[key];
          },
          Flush: () => undefined,
        };
      }
      if (type === 'roFontRegistry') {
        return { GetDefaultFont: () => ({ uri: '', size: 24 }) };
      }
      return { uri: '', volume: 0, control: '' };
    });

    const settings = new HosanaptorPersistence().load(new HosanaptorGame());
    expect(settings.sfxVolume).toBe(1);
    expect(settings.musicVolume).toBe(0.4);

    registry.sfxvolume = '-0.5';
    registry.musicvolume = '1.7';
    const clamped = new HosanaptorPersistence().load(new HosanaptorGame());
    expect(clamped.sfxVolume).toBe(0);
    expect(clamped.musicVolume).toBe(1);
  });

  it('persists audio settings from concrete defaults before any registry load', () => {
    const writes: Record<string, string> = {};
    vi.stubGlobal('CreateObject', (type: string) => {
      if (type === 'roRegistrySection') {
        return {
          Exists: (key: string) => Object.prototype.hasOwnProperty.call(writes, key),
          Read: (key: string) => writes[key] ?? '',
          Write: (key: string, value: string) => {
            writes[key] = value;
          },
          Delete: (key: string) => {
            delete writes[key];
          },
          Flush: () => undefined,
        };
      }
      if (type === 'roFontRegistry') {
        return { GetDefaultFont: () => ({ uri: '', size: 24 }) };
      }
      return { uri: '', volume: 0, control: '' };
    });

    const persistence = new HosanaptorPersistence();
    persistence.persistAfterTick(new HosanaptorGame(), false, false, 1, 0.4, false);

    expect(writes.sfxmuted).toBe('false');
    expect(writes.musicmuted).toBe('false');
    expect(writes.sfxvolume).toBe('1');
    expect(writes.musicvolume).toBe('0.4');
  });

  it('moves toward touch targets across sparse simulation ticks', () => {
    const game = newPlayingGame();
    const start = game.getSnapshot().player;
    const startCenterX = start.x + start.width / 2;
    const startCenterY = start.y + start.height / 2;
    const dragX = startCenterX + 260;
    const dragY = startCenterY - 160;

    // Snapshot player is a live reference — capture coordinates after each tick.
    const startX = start.x;
    const firstX = game.tick(50, { ...idle, touchTargetX: dragX, touchTargetY: dragY }, 1280, 720).player.x;
    const laterX = game.tick(450, { ...idle, touchTargetX: dragX, touchTargetY: dragY }, 1280, 720).player.x;
    expect(firstX).toBeGreaterThan(startX);
    expect(laterX).toBeGreaterThan(firstX);
    expect(laterX - startX).toBeGreaterThan(firstX - startX);
  });

  // --- Phase 1: game-feel juice (screen shake, hit-stop, sparks) ---

  it('emits a muzzle-flash spark when the player fires', () => {
    const game = newPlayingGame();
    // The opening auto-fire window fires on the first tick.
    game.tick(50, { ...idle, fire: true }, 1280, 720);
    expect(game.getSnapshot().sparks.some(spark => spark.kind === 'muzzle')).toBe(true);
  });

  it('trails exhaust sparks behind a rocket', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      levelElapsedMs: number;
      playerProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number; trailMs: number }>;
    };
    internal.levelElapsedMs = 6000; // suppress the opening auto-fire muzzle sparks
    internal.playerProjectiles = [
      { id: 5001, kind: 'missile', x: 600, y: 400, width: 22, height: 48, vx: 0, vy: -1.45, damage: 3, hitCooldownMs: 0, trailMs: 0 },
    ];

    // Two frames clear the (now coarser) TRAIL_INTERVAL_MS so a trail puff is emitted.
    game.tick(50, { ...idle, fire: false }, 1280, 720);
    game.tick(50, { ...idle, fire: false }, 1280, 720);
    expect(game.getSnapshot().sparks.some(spark => spark.kind === 'trail')).toBe(true);
  });

  it('emits impact sparks when an enemy is damaged without being destroyed', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      levelElapsedMs: number;
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; bossPhase: number; vx: number; vy: number; phase: number; fireMs: number }>;
      playerProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number; trailMs: number }>;
    };
    internal.levelElapsedMs = 6000;
    internal.enemies = [
      { id: 9801, kind: 'gunship', x: 600, y: 200, width: 112, height: 72, hp: 6, maxHp: 6, hitFlashMs: 0, bossPhase: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    internal.playerProjectiles = [
      { id: 9811, kind: 'player', x: 640, y: 230, width: 16, height: 34, vx: 0, vy: 0, damage: 1, hitCooldownMs: 0, trailMs: 0 },
    ];

    game.tick(50, { ...idle, fire: false }, 1280, 720);
    const snap = game.getSnapshot();
    expect(snap.enemies.find(enemy => enemy.id === 9801)?.hp).toBe(5);
    expect(snap.sparks.some(spark => spark.kind === 'impact')).toBe(true);
  });

  it('kicks the screen when an enemy is destroyed', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      levelElapsedMs: number;
      shakeMs: number;
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; vx: number; vy: number; phase: number; fireMs: number }>;
      playerProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number; trailMs: number }>;
    };
    internal.levelElapsedMs = 6000;
    internal.enemies = [
      { id: 9601, kind: 'scout', x: 600, y: 200, width: 70, height: 58, hp: 1, maxHp: 2, hitFlashMs: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    internal.playerProjectiles = [
      { id: 9701, kind: 'player', x: 640, y: 230, width: 16, height: 34, vx: 0, vy: 0, damage: 5, hitCooldownMs: 0, trailMs: 0 },
    ];

    expect(internal.shakeMs).toBe(0);
    game.tick(50, { ...idle, fire: false }, 1280, 720);
    expect(internal.shakeMs).toBeGreaterThan(0);
  });

  it('shakes harder and hit-stops on a nuclear blast', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      player: { nukes: number };
      shakeMs: number;
      hitStopMs: number;
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; vx: number; vy: number; phase: number; fireMs: number }>;
    };
    internal.player.nukes = 1;
    internal.enemies = [
      { id: 2001, kind: 'scout', x: 200, y: 120, width: 70, height: 58, hp: 2, maxHp: 2, hitFlashMs: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];

    expect(game.triggerNuke()).toBe(true);
    expect(internal.shakeMs).toBeGreaterThan(0);
    expect(internal.hitStopMs).toBeGreaterThan(0);
  });

  it('freezes the simulation while hit-stop is active, then resumes', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      player: { nukes: number };
      hitStopMs: number;
      elapsedMs: number;
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; vx: number; vy: number; phase: number; fireMs: number }>;
    };
    internal.player.nukes = 1;
    internal.enemies = [
      { id: 2002, kind: 'scout', x: 200, y: 120, width: 70, height: 58, hp: 2, maxHp: 2, hitFlashMs: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    game.triggerNuke();

    const elapsedBefore = internal.elapsedMs;
    // First frame(s): hit-stop holds the sim — elapsed time does not advance.
    game.tick(50, idle, 1280, 720);
    expect(internal.elapsedMs).toBe(elapsedBefore);
    // Drain the rest of the hit-stop, then confirm the sim ticks forward again.
    game.tick(50, idle, 1280, 720);
    game.tick(50, idle, 1280, 720);
    expect(internal.hitStopMs).toBe(0);
    expect(internal.elapsedMs).toBeGreaterThan(elapsedBefore);
  });

  it('decays screen-shake over time', () => {
    const game = newPlayingGame();
    const internal = game as unknown as { levelElapsedMs: number; shakeMs: number };
    internal.levelElapsedMs = 6000; // no opening auto-fire interfering
    internal.shakeMs = 300;
    game.tick(50, idle, 1280, 720);
    expect(internal.shakeMs).toBeLessThan(300);
    expect(internal.shakeMs).toBeGreaterThan(0);
  });

  // --- Phase 2: boss phases + combo scoring ---

  it('escalates boss phase as its hull drops past the thresholds', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      level: number;
      bossSpawned: boolean;
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; bossPhase: number; vx: number; vy: number; phase: number; fireMs: number }>;
    };
    internal.level = 6;
    internal.bossSpawned = true;
    internal.enemies = [
      { id: 6001, kind: 'boss', x: 600, y: 80, width: 300, height: 210, hp: 220, maxHp: 225, hitFlashMs: 0, bossPhase: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];

    game.tick(50, idle, 1280, 720);
    expect(game.getSnapshot().enemies.find(e => e.id === 6001)?.bossPhase).toBe(0);

    internal.enemies[0].hp = Math.round(225 * 0.6); // below two-thirds
    game.tick(50, idle, 1280, 720);
    expect(game.getSnapshot().enemies.find(e => e.id === 6001)?.bossPhase).toBe(1);

    internal.enemies[0].hp = Math.round(225 * 0.2); // below a third -> enraged
    game.tick(50, idle, 1280, 720);
    expect(game.getSnapshot().enemies.find(e => e.id === 6001)?.bossPhase).toBe(2);
  });

  it('fires a denser bullet pattern in higher boss phases', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      level: number;
      bossSpawned: boolean;
      enemyProjectiles: Array<unknown>;
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; bossPhase: number; vx: number; vy: number; phase: number; fireMs: number }>;
    };
    internal.level = 6;
    internal.bossSpawned = true;
    // Phase 0 boss with its fire timer about to elapse.
    internal.enemies = [
      { id: 6101, kind: 'boss', x: 600, y: 80, width: 300, height: 210, hp: 225, maxHp: 225, hitFlashMs: 0, bossPhase: 0, vx: 0, vy: 0, phase: 0, fireMs: 10 },
    ];
    game.tick(50, idle, 1280, 720);
    const phase0Shots = internal.enemyProjectiles.length;

    // Reset shots and drop to enraged. The phase change telegraphs first: the boss
    // holds fire for BOSS_PHASE_TELEGRAPH_MS before unleashing the denser pattern.
    internal.enemyProjectiles = [];
    internal.enemies[0].hp = Math.round(225 * 0.2);
    internal.enemies[0].fireMs = 10;
    game.tick(50, idle, 1280, 720);
    expect(internal.enemyProjectiles.length).toBe(0); // guns held during the telegraph
    expect(game.getSnapshot().enemies.find(e => e.id === 6101)?.bossTelegraphMs).toBeGreaterThan(0);
    for (let i = 0; i < 14; i++) {
      game.tick(50, idle, 1280, 720);
    }
    const phase2Shots = internal.enemyProjectiles.length;

    expect(phase0Shots).toBe(5);
    expect(phase2Shots).toBeGreaterThan(phase0Shots);
    expect(internal.enemies[0].fireMs).toBeCloseTo(740 * 0.54);
  });

  it('builds a combo on a kill (1x until the first step)', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      levelElapsedMs: number;
      score: number;
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; bossPhase: number; vx: number; vy: number; phase: number; fireMs: number }>;
      playerProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number; trailMs: number }>;
    };
    internal.levelElapsedMs = 6000;
    internal.score = 0;
    internal.enemies = [
      { id: 7301, kind: 'scout', x: 600, y: 200, width: 70, height: 58, hp: 1, maxHp: 1, hitFlashMs: 0, bossPhase: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    internal.playerProjectiles = [
      { id: 7401, kind: 'player', x: 640, y: 230, width: 16, height: 34, vx: 0, vy: 0, damage: 5, hitCooldownMs: 0, trailMs: 0 },
    ];

    game.tick(50, { ...idle, fire: false }, 1280, 720);
    const snap = game.getSnapshot();
    expect(snap.combo).toBe(1);
    expect(snap.multiplier).toBe(1);
    expect(snap.score).toBe(120); // scout base 120 * 1x
  });

  it('multiplies kill score by the combo multiplier', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      levelElapsedMs: number;
      score: number;
      combo: number;
      comboTimerMs: number;
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; bossPhase: number; vx: number; vy: number; phase: number; fireMs: number }>;
      playerProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number; trailMs: number }>;
    };
    internal.levelElapsedMs = 6000;
    internal.score = 0;
    internal.combo = 9; // the kill makes it 10 -> 3x multiplier
    internal.comboTimerMs = 2600;
    internal.enemies = [
      { id: 7501, kind: 'scout', x: 600, y: 200, width: 70, height: 58, hp: 1, maxHp: 1, hitFlashMs: 0, bossPhase: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    internal.playerProjectiles = [
      { id: 7601, kind: 'player', x: 640, y: 230, width: 16, height: 34, vx: 0, vy: 0, damage: 5, hitCooldownMs: 0, trailMs: 0 },
    ];

    game.tick(50, { ...idle, fire: false }, 1280, 720);
    const snap = game.getSnapshot();
    expect(snap.combo).toBe(10);
    expect(snap.multiplier).toBe(3);
    expect(snap.score).toBe(360); // 120 * 3x
  });

  it('decays the combo to zero after the idle window', () => {
    const game = newPlayingGame();
    const internal = game as unknown as { levelElapsedMs: number; combo: number; comboTimerMs: number };
    internal.levelElapsedMs = 6000;
    internal.combo = 4;
    internal.comboTimerMs = 100;

    game.tick(50, { ...idle, fire: false }, 1280, 720);
    expect(game.getSnapshot().combo).toBe(4); // still inside the window
    game.tick(50, { ...idle, fire: false }, 1280, 720);
    expect(game.getSnapshot().combo).toBe(0); // window elapsed
  });

  it('breaks the combo when the player takes a hit', () => {
    const game = newPlayingGame();
    game.tick(0, idle, 1280, 720);
    const internal = game as unknown as {
      combo: number;
      comboTimerMs: number;
      player: { x: number; y: number; width: number; height: number; hp: number; maxHp: number; shield: number; maxShield: number; invulnerableMs: number };
      enemyProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number }>;
    };
    internal.combo = 7;
    internal.comboTimerMs = 2600;
    internal.player.invulnerableMs = 0;
    internal.player.hp = 10;
    internal.player.shield = 0;
    internal.player.maxShield = 0;
    internal.enemyProjectiles = [
      {
        id: 7701,
        kind: 'enemy',
        x: internal.player.x + internal.player.width / 2 - 9,
        y: internal.player.y + internal.player.height / 2 - 14,
        width: 18,
        height: 28,
        vx: 0,
        vy: 0,
        damage: 1,
        hitCooldownMs: 0,
      },
    ];

    game.tick(50, idle, 1280, 720);
    expect(game.getSnapshot().combo).toBe(0);
  });

  // --- Phase 3: run stats, results screen, persistence ---

  it('accumulates run stats (shots, hits, kills, coins) during play', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      stats: { kills: number; shotsFired: number; shotsHit: number; coinsCollected: number; coinsSpawned: number; nukesUsed: number; damageTaken: number };
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; bossPhase: number; vx: number; vy: number; phase: number; fireMs: number }>;
      playerProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number; trailMs: number }>;
    };
    internal.enemies = [
      { id: 8801, kind: 'scout', x: 600, y: 200, width: 70, height: 58, hp: 1, maxHp: 1, hitFlashMs: 0, bossPhase: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    internal.playerProjectiles = [
      { id: 8901, kind: 'player', x: 640, y: 230, width: 16, height: 34, vx: 0, vy: 0, damage: 5, hitCooldownMs: 0, trailMs: 0 },
    ];

    game.tick(50, { ...idle, fire: true }, 1280, 720);
    expect(internal.stats.shotsFired).toBeGreaterThan(0); // opening auto-fire
    expect(internal.stats.shotsHit).toBeGreaterThanOrEqual(1);
    expect(internal.stats.kills).toBe(1);
    expect(internal.stats.coinsSpawned).toBe(1);
  });

  it('counts a nuke as used', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      player: { nukes: number };
      stats: { nukesUsed: number };
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; bossPhase: number; vx: number; vy: number; phase: number; fireMs: number }>;
    };
    internal.player.nukes = 1;
    internal.enemies = [
      { id: 8701, kind: 'scout', x: 200, y: 120, width: 70, height: 58, hp: 2, maxHp: 2, hitFlashMs: 0, bossPhase: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    expect(game.triggerNuke()).toBe(true);
    expect(internal.stats.nukesUsed).toBe(1);
  });

  it('runs the death outro into a results screen with run stats', () => {
    const game = newPlayingGame();
    game.tick(0, idle, 1280, 720);
    const internal = game as unknown as {
      player: { x: number; y: number; width: number; height: number; hp: number; maxHp: number; shield: number; maxShield: number; invulnerableMs: number };
      enemyProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number }>;
    };
    internal.player.hp = 1;
    internal.player.shield = 0;
    internal.player.maxShield = 0;
    internal.player.invulnerableMs = 0;
    internal.enemyProjectiles = [
      {
        id: 8601,
        kind: 'enemy',
        x: internal.player.x + internal.player.width / 2 - 9,
        y: internal.player.y + internal.player.height / 2 - 14,
        width: 18,
        height: 28,
        vx: 0,
        vy: 0,
        damage: 1,
        hitCooldownMs: 0,
      },
    ];

    game.tick(50, idle, 1280, 720);
    expect(game.getSnapshot().state).toBe('dead');

    // Play out the outro; it then slides into the results screen.
    run(game, framesForMs(2000));
    const snap = game.getSnapshot();
    expect(snap.state).toBe('results');
    expect(snap.results).toBeDefined();
    expect(snap.results?.outcome).toBe('dead');
    expect(snap.results?.stats.damageTaken).toBeGreaterThanOrEqual(1);
  });

  it('a final-boss kill ends in a victory results screen', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      level: number;
      bossSpawned: boolean;
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; bossPhase: number; vx: number; vy: number; phase: number; fireMs: number }>;
      playerProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number; trailMs: number }>;
    };
    internal.level = HOSANAPTOR_FINAL_LEVEL;
    internal.bossSpawned = true;
    internal.enemies = [
      { id: 8501, kind: 'boss', x: 600, y: 80, width: 300, height: 210, hp: 1, maxHp: 420, hitFlashMs: 0, bossPhase: 2, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    internal.playerProjectiles = [
      { id: 8511, kind: 'player', x: 740, y: 160, width: 16, height: 34, vx: 0, vy: 0, damage: 5, hitCooldownMs: 0, trailMs: 0 },
    ];

    game.tick(50, idle, 1280, 720);
    expect(game.getSnapshot().state).toBe('won');

    run(game, framesForMs(2200));
    const snap = game.getSnapshot();
    expect(snap.state).toBe('results');
    expect(snap.results?.outcome).toBe('won');
  });

  it('records a new high score and best level and flags storage dirty once', () => {
    const game = newPlayingGame();
    const internal = game as unknown as { score: number; level: number; state: string };
    game.setPersistedRecords(1000, 2);
    internal.score = 5000;
    internal.level = 4;
    internal.state = 'dead';

    game.skipToResults();
    const snap = game.getSnapshot();
    expect(snap.state).toBe('results');
    expect(snap.results?.isNewHighScore).toBe(true);
    expect(snap.results?.highScore).toBe(5000);
    expect(snap.results?.bestLevel).toBe(4);
    expect(game.getPersistedHighScore()).toBe(5000);
    expect(game.getPersistedBestLevel()).toBe(4);
    // The dirty flag is consumed exactly once so the rig saves a single time.
    expect(game.takePersistDirty()).toBe(true);
    expect(game.takePersistDirty()).toBe(false);
  });

  it('keeps the old high score when a run does not beat it', () => {
    const game = newPlayingGame();
    const internal = game as unknown as { score: number; level: number; state: string };
    game.setPersistedRecords(9000, 8);
    internal.score = 1200;
    internal.level = 3;
    internal.state = 'dead';

    game.skipToResults();
    const snap = game.getSnapshot();
    expect(snap.results?.isNewHighScore).toBe(false);
    expect(snap.results?.highScore).toBe(9000);
    expect(snap.results?.bestLevel).toBe(8);
  });

  // --- Phase 4: mini-boss, formations, build-defining shop items ---

  it('warps in exactly one mini-boss partway through a non-boss level', () => {
    const game = newPlayingGame();
    const internal = game as unknown as { level: number; levelElapsedMs: number; enemies: Array<{ kind: string }> };
    internal.level = 4; // a non-boss level (3/6/9/10 are boss levels)
    expect(isHosanaptorBossLevel(internal.level)).toBe(false);

    // Before the halfway mark: no mini-boss yet.
    internal.levelElapsedMs = HOSANAPTOR_LEVEL_DURATION_MS * 0.25;
    game.tick(16, idle, 1280, 720);
    expect(internal.enemies.some(enemy => enemy.kind === 'miniboss')).toBe(false);

    // Past halfway: a single mini-boss warps in.
    internal.levelElapsedMs = HOSANAPTOR_LEVEL_DURATION_MS * 0.55;
    game.tick(16, idle, 1280, 720);
    const minibosses = internal.enemies.filter(enemy => enemy.kind === 'miniboss');
    expect(minibosses.length).toBe(1);

    // It never double-spawns on subsequent ticks.
    internal.levelElapsedMs = HOSANAPTOR_LEVEL_DURATION_MS * 0.7;
    game.tick(16, idle, 1280, 720);
    expect(internal.enemies.filter(enemy => enemy.kind === 'miniboss').length).toBe(1);
  });

  it('does not spawn a mini-boss on level 1, level 2 or on boss levels', () => {
    const lvl1 = newPlayingGame();
    const l1 = lvl1 as unknown as { level: number; levelElapsedMs: number; enemies: Array<{ kind: string }> };
    l1.level = 1;
    l1.levelElapsedMs = HOSANAPTOR_LEVEL_DURATION_MS * 0.6;
    lvl1.tick(16, idle, 1280, 720);
    expect(l1.enemies.some(enemy => enemy.kind === 'miniboss')).toBe(false);

    const lvl2 = newPlayingGame();
    const l2 = lvl2 as unknown as { level: number; levelElapsedMs: number; enemies: Array<{ kind: string }> };
    l2.level = 2;
    l2.levelElapsedMs = HOSANAPTOR_LEVEL_DURATION_MS * 0.6;
    lvl2.tick(16, idle, 1280, 720);
    expect(l2.enemies.some(enemy => enemy.kind === 'miniboss')).toBe(false);

    const bossLvl = newPlayingGame();
    const bl = bossLvl as unknown as { level: number; levelElapsedMs: number; enemies: Array<{ kind: string }> };
    bl.level = 3; // 3 is a boss level
    expect(isHosanaptorBossLevel(bl.level)).toBe(true);
    bl.levelElapsedMs = HOSANAPTOR_LEVEL_DURATION_MS * 0.6;
    bossLvl.tick(16, idle, 1280, 720);
    expect(bl.enemies.some(enemy => enemy.kind === 'miniboss')).toBe(false);
  });

  it('a high-HP mini-boss takes many hits and pays out a coin burst on death', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      level: number;
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; bossPhase: number; vx: number; vy: number; phase: number; fireMs: number }>;
      pickups: Array<{ kind: string }>;
      credits: number;
    };
    internal.level = 4;
    internal.enemies = [
      { id: 7401, kind: 'miniboss', x: 600, y: 150, width: 150, height: 120, hp: 1, maxHp: 50, hitFlashMs: 0, bossPhase: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];

    const beforeCoins = internal.pickups.filter(p => p.kind === 'coin').length;
    // One lethal hit (hp already 1) destroys it.
    internal.enemies[0].hp = 0;
    (game as unknown as { destroyEnemy(e: unknown): void }).destroyEnemy(internal.enemies[0]);
    const afterCoins = internal.pickups.filter(p => p.kind === 'coin').length;
    expect(afterCoins - beforeCoins).toBeGreaterThan(1);
  });

  it('piercing rounds punch through several enemies in one shot', () => {
    const game = newPlayingGame();
    game.tick(0, idle, 1280, 720);
    // Buy the pierce upgrade directly.
    (game as unknown as { hasPierceUpgrade: boolean }).hasPierceUpgrade = true;
    const internal = game as unknown as {
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; bossPhase: number; vx: number; vy: number; phase: number; fireMs: number }>;
      playerProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number; trailMs: number; pierceLeft: number }>;
    };
    // Three stacked 1-HP scouts overlapping a single shot.
    internal.enemies = [
      { id: 7001, kind: 'scout', x: 600, y: 200, width: 70, height: 58, hp: 1, maxHp: 1, hitFlashMs: 0, bossPhase: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
      { id: 7002, kind: 'scout', x: 605, y: 205, width: 70, height: 58, hp: 1, maxHp: 1, hitFlashMs: 0, bossPhase: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
      { id: 7003, kind: 'scout', x: 610, y: 210, width: 70, height: 58, hp: 1, maxHp: 1, hitFlashMs: 0, bossPhase: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    internal.playerProjectiles = [
      { id: 7011, kind: 'player', x: 630, y: 220, width: 16, height: 34, vx: 0, vy: 0, damage: 5, hitCooldownMs: 0, trailMs: 0, pierceLeft: 2 },
    ];

    game.tick(16, idle, 1280, 720);
    const alive = internal.enemies.filter(enemy => enemy.hp > 0).length;
    expect(alive).toBe(0); // one piercing shot cleared all three
  });

  it('a plain (non-pierce) shot stops at the first enemy', () => {
    const game = newPlayingGame();
    game.tick(0, idle, 1280, 720);
    const internal = game as unknown as {
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; bossPhase: number; vx: number; vy: number; phase: number; fireMs: number }>;
      playerProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number; trailMs: number; pierceLeft: number }>;
    };
    internal.enemies = [
      { id: 7101, kind: 'scout', x: 600, y: 200, width: 70, height: 58, hp: 1, maxHp: 1, hitFlashMs: 0, bossPhase: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
      { id: 7102, kind: 'scout', x: 605, y: 205, width: 70, height: 58, hp: 1, maxHp: 1, hitFlashMs: 0, bossPhase: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    internal.playerProjectiles = [
      { id: 7111, kind: 'player', x: 630, y: 220, width: 16, height: 34, vx: 0, vy: 0, damage: 5, hitCooldownMs: 0, trailMs: 0, pierceLeft: 0 },
    ];

    game.tick(16, idle, 1280, 720);
    expect(internal.enemies.filter(enemy => enemy.hp > 0).length).toBe(1);
  });

  it('the Phoenix Core revives the ship once instead of dying, then lets it die', () => {
    const game = newPlayingGame();
    game.tick(0, idle, 1280, 720);
    (game as unknown as { hasReviveUpgrade: boolean }).hasReviveUpgrade = true;
    const internal = game as unknown as {
      player: { hp: number; maxHp: number; shield: number; maxShield: number; invulnerableMs: number };
      damagePlayer(amount: number): void;
    };
    internal.player.shield = 0;
    internal.player.maxShield = 0;

    // First lethal blow: revived, not dead.
    internal.player.hp = 1;
    internal.player.invulnerableMs = 0;
    internal.damagePlayer(50);
    expect(game.getState()).toBe('playing');
    expect(internal.player.hp).toBeGreaterThan(0);

    // Second lethal blow (revive spent): now the run ends.
    internal.player.hp = 1;
    internal.player.invulnerableMs = 0;
    internal.damagePlayer(50);
    expect(game.getState()).toBe('dead');
  });

  it('the Coin Magnet upgrade widens the coin pickup radius', () => {
    const game = newPlayingGame();
    const internal = game as unknown as { upgrades: { magnet: number }; getMagnetRadius(): number };
    const base = internal.getMagnetRadius();
    internal.upgrades.magnet = 3;
    expect(internal.getMagnetRadius()).toBeGreaterThan(base);
  });

  it('exposes the new build-defining shop items', () => {
    const ids = HOSANAPTOR_SHOP_ITEMS.map(item => item.id);
    expect(ids).toContain('rocketPods');
    expect(ids).toContain('wingman');
    expect(ids).toContain('pierce');
    expect(ids).toContain('magnet');
    expect(ids).toContain('revive');
  });

  it('maps every shop item to a shop icon asset', () => {
    for (const item of HOSANAPTOR_SHOP_ITEMS) {
      expect(HOSANAPTOR_ASSETS.shopIcons[item.id]).toContain('/sprites/shop-');
    }
    expect(HOSANAPTOR_ASSETS.shopIcons.launch).toContain('/sprites/shop-launch.png');
  });

  // --- Phase 5: reduced-motion toggle, continue flow ---

  it('toggles reduced motion from the menu and suppresses screen-shake', () => {
    const game = new HosanaptorGame();
    expect(game.getSnapshot().state).toBe('menu');
    expect(game.isReducedMotion()).toBe(false);

    game.toggleReducedMotion();
    expect(game.isReducedMotion()).toBe(true);
    expect(game.getSnapshot().reduceMotion).toBe(true);

    // Start a run; shake-triggering events must not raise shakeMs while reduced.
    (game as unknown as { state: string }).state = 'playing';
    const internal = game as unknown as {
      player: { nukes: number };
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; bossPhase: number; vx: number; vy: number; phase: number; fireMs: number }>;
    };
    internal.player.nukes = 1;
    internal.enemies = [
      { id: 5101, kind: 'scout', x: 200, y: 120, width: 70, height: 58, hp: 2, maxHp: 2, hitFlashMs: 0, bossPhase: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    game.triggerNuke();
    expect(game.getSnapshot().shakeMs).toBe(0);
  });

  it('does not toggle reduced motion outside the menu', () => {
    const game = newPlayingGame();
    expect(game.isReducedMotion()).toBe(false);
    game.toggleReducedMotion();
    expect(game.isReducedMotion()).toBe(false);
  });

  it('offers a paid continue on death and resumes the run when accepted', () => {
    const game = newPlayingGame();
    game.tick(0, idle, 1280, 720);
    const internal = game as unknown as {
      credits: number;
      player: { hp: number; maxHp: number; shield: number; maxShield: number; invulnerableMs: number };
      damagePlayer(amount: number): void;
    };
    internal.credits = 1000;
    internal.player.shield = 0;
    internal.player.maxShield = 0;
    internal.player.hp = 1;
    internal.player.invulnerableMs = 0;

    internal.damagePlayer(50);
    expect(game.getSnapshot().state).toBe('dead');
    expect(game.canContinue()).toBe(true);
    expect(game.getSnapshot().canContinue).toBe(true);

    const creditsBefore = game.getSnapshot().credits;
    expect(game.useContinue()).toBe(true);
    expect(game.getSnapshot().state).toBe('playing');
    expect(game.getSnapshot().player.hp).toBeGreaterThan(0);
    expect(game.getSnapshot().credits).toBeLessThan(creditsBefore);

    // The continue is one-time: a second death cannot be bought off.
    internal.player.shield = 0;
    internal.player.hp = 1;
    internal.player.invulnerableMs = 0;
    internal.damagePlayer(50);
    expect(game.getSnapshot().state).toBe('dead');
    expect(game.canContinue()).toBe(false);
  });

  it('cannot continue without enough credits and proceeds to results', () => {
    const game = newPlayingGame();
    game.tick(0, idle, 1280, 720);
    const internal = game as unknown as {
      credits: number;
      player: { hp: number; shield: number; maxShield: number; invulnerableMs: number };
      damagePlayer(amount: number): void;
    };
    internal.credits = 10; // below the continue cost
    internal.player.shield = 0;
    internal.player.maxShield = 0;
    internal.player.hp = 1;
    internal.player.invulnerableMs = 0;

    internal.damagePlayer(50);
    expect(game.getSnapshot().state).toBe('dead');
    expect(game.canContinue()).toBe(false);

    // With no continue on offer, the outro lapses straight into the results screen.
    run(game, framesForMs(2000));
    expect(game.getSnapshot().state).toBe('results');
  });

  // --- Audio: sfxEvents queue emission (drained host-side each tick) ---

  it('queues the blaster fire cue when firing at weapon level 1', () => {
    const game = newPlayingGame();
    game.tick(TEST_FRAME_MS, { ...idle, fire: true }, 1280, 720);
    const snap = game.getSnapshot();
    expect(snap.sfxEvents).toContain('blasterFire');
    expect(snap.sfxEvents).not.toContain('spreadFire');
  });

  it('queues the spread fire cue (not blaster) at weapon level 2+', () => {
    const game = newPlayingGame();
    (game as unknown as { baseWeaponLevel: number }).baseWeaponLevel = 2;
    game.tick(TEST_FRAME_MS, { ...idle, fire: true }, 1280, 720);
    const snap = game.getSnapshot();
    expect(snap.sfxEvents).toContain('spreadFire');
    expect(snap.sfxEvents).not.toContain('blasterFire');
  });

  it('does not emit partial two-lane spread volleys when projectile slots are tight', () => {
    const game = newPlayingGame();
    game.setPerformanceBudget(6, 4, 6);
    const internal = game as unknown as {
      baseWeaponLevel: number;
      playerProjectiles: Array<{
        id: number;
        kind: 'player';
        x: number;
        y: number;
        width: number;
        height: number;
        vx: number;
        vy: number;
        damage: number;
        hitCooldownMs: number;
        trailMs: number;
        pierceLeft: number;
      }>;
    };
    internal.baseWeaponLevel = 2;
    internal.playerProjectiles = [
      { id: 1, kind: 'player', x: 300, y: 200, width: 16, height: 34, vx: 0, vy: -1, damage: 1, hitCooldownMs: 0, trailMs: 0, pierceLeft: 0 },
      { id: 2, kind: 'player', x: 340, y: 200, width: 16, height: 34, vx: 0, vy: -1, damage: 1, hitCooldownMs: 0, trailMs: 0, pierceLeft: 0 },
    ];

    game.tick(TEST_FRAME_MS, { ...idle, fire: true }, 1280, 720);
    expect(game.getSnapshot().playerProjectiles.length).toBe(2);
    expect(game.getSnapshot().sfxEvents).not.toContain('spreadFire');

    internal.playerProjectiles.length = 1;
    game.tick(TEST_FRAME_MS, { ...idle, fire: true }, 1280, 720);
    expect(game.getSnapshot().playerProjectiles.length).toBe(4);
    expect(game.getSnapshot().sfxEvents).toContain('spreadFire');
  });

  it('clears the sfx queue at the start of each tick', () => {
    const game = newPlayingGame();
    game.tick(TEST_FRAME_MS, { ...idle, fire: true }, 1280, 720);
    expect(game.getSnapshot().sfxEvents.length).toBeGreaterThan(0);
    // A frozen-state tick (menu) emits nothing and clears the prior frame's queue.
    (game as unknown as { state: string }).state = 'menu';
    game.tick(TEST_FRAME_MS, idle, 1280, 720);
    expect(game.getSnapshot().sfxEvents.length).toBe(0);
  });

  it('queues an enemy-hit cue when an enemy survives a shot', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      levelElapsedMs: number;
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; vx: number; vy: number; phase: number; fireMs: number }>;
      playerProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number }>;
    };
    internal.levelElapsedMs = 6000; // suppress the opening auto-fire blaster cue
    internal.enemies = [
      { id: 9001, kind: 'gunship', x: 600, y: 200, width: 112, height: 72, hp: 10, maxHp: 10, hitFlashMs: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    internal.playerProjectiles = [
      { id: 9101, kind: 'player', x: 640, y: 230, width: 16, height: 34, vx: 0, vy: 0, damage: 2, hitCooldownMs: 0 },
    ];

    game.tick(TEST_FRAME_MS, { ...idle, fire: false }, 1280, 720);
    const snap = game.getSnapshot();
    expect(snap.sfxEvents).toContain('enemyHit');
    expect(snap.sfxEvents).not.toContain('enemyExplode');
  });

  it('queues an enemy-explode cue when an enemy is destroyed', () => {
    const game = newPlayingGame();
    const internal = game as unknown as {
      levelElapsedMs: number;
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; vx: number; vy: number; phase: number; fireMs: number }>;
      playerProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number }>;
    };
    internal.levelElapsedMs = 6000;
    internal.enemies = [
      { id: 9601, kind: 'scout', x: 600, y: 200, width: 70, height: 58, hp: 1, maxHp: 2, hitFlashMs: 0, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    internal.playerProjectiles = [
      { id: 9701, kind: 'player', x: 640, y: 230, width: 16, height: 34, vx: 0, vy: 0, damage: 5, hitCooldownMs: 0 },
    ];

    game.tick(TEST_FRAME_MS, { ...idle, fire: false }, 1280, 720);
    expect(game.getSnapshot().sfxEvents).toContain('enemyExplode');
  });

  it('queues a coin cue when a coin is collected', () => {
    const game = newPlayingGame();
    game.tick(0, idle, 1280, 720);
    const internal = game as unknown as {
      player: { x: number; y: number; width: number; height: number };
      pickups: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx?: number; vy: number; value?: number }>;
    };
    internal.pickups = [
      { id: 7001, kind: 'coin', x: internal.player.x, y: internal.player.y, width: 36, height: 36, vx: 0, vy: 0, value: 14 },
    ];

    game.tick(16, { ...idle, fire: false }, 1280, 720);
    expect(game.getSnapshot().sfxEvents).toContain('coinPickup');
  });

  it('queues a boss-alarm cue when the boss spawns', () => {
    const game = newPlayingGame();
    const internal = game as unknown as { level: number; levelElapsedMs: number };
    internal.level = 3;
    internal.levelElapsedMs = HOSANAPTOR_BOSS_START_MS;

    game.tick(TEST_FRAME_MS, idle, 1280, 720);
    expect(game.getSnapshot().sfxEvents).toContain('bossAlarm');
  });

  it('queues a hull-hit cue (not shield) when the player takes hull damage', () => {
    const game = newPlayingGame();
    game.tick(0, idle, 1280, 720);
    const internal = game as unknown as {
      player: { x: number; y: number; width: number; height: number; hp: number; maxHp: number; shield: number; maxShield: number; invulnerableMs: number };
      enemyProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number }>;
    };
    internal.player.shield = 0;
    internal.player.maxShield = 0;
    internal.player.hp = 10;
    internal.player.invulnerableMs = 0;
    internal.enemyProjectiles = [
      {
        id: 4101,
        kind: 'enemy',
        x: internal.player.x + internal.player.width / 2 - 9,
        y: internal.player.y + internal.player.height / 2 - 14,
        width: 18,
        height: 28,
        vx: 0,
        vy: 0,
        damage: 1,
        hitCooldownMs: 0,
      },
    ];

    game.tick(TEST_FRAME_MS, { ...idle, fire: false }, 1280, 720);
    const snap = game.getSnapshot();
    expect(snap.sfxEvents).toContain('playerHit');
    expect(snap.sfxEvents).not.toContain('shieldAbsorb');
  });

  it('queues a shield-absorb cue (not hull hit) when the shield soaks a hit', () => {
    const game = newPlayingGame();
    game.tick(0, idle, 1280, 720);
    const internal = game as unknown as {
      player: { x: number; y: number; width: number; height: number; hp: number; maxHp: number; shield: number; maxShield: number; invulnerableMs: number };
      enemyProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number }>;
    };
    internal.player.shield = 1;
    internal.player.maxShield = 1;
    internal.player.hp = 10;
    internal.player.invulnerableMs = 0;
    internal.enemyProjectiles = [
      {
        id: 4201,
        kind: 'enemy',
        x: internal.player.x + internal.player.width / 2 - 9,
        y: internal.player.y + internal.player.height / 2 - 14,
        width: 18,
        height: 28,
        vx: 0,
        vy: 0,
        damage: 1,
        hitCooldownMs: 0,
      },
    ];

    game.tick(TEST_FRAME_MS, { ...idle, fire: false }, 1280, 720);
    const snap = game.getSnapshot();
    expect(snap.sfxEvents).toContain('shieldAbsorb');
    expect(snap.sfxEvents).not.toContain('playerHit');
  });

  // --- Auto-save (checkpoint) + resume ---

  type GameSaveInternals = {
    difficulty: HosanaptorDifficulty;
    level: number;
    state: string;
    score: number;
    credits: number;
    shopSelection: number;
    baseWeaponLevel: number;
    hasLaserUpgrade: boolean;
    hasPierceUpgrade: boolean;
    hasReviveUpgrade: boolean;
    upgrades: { fireRate: number; hull: number; shield: number; engine: number; nuke: number; magnet: number; rocketPods: number; wingman: number };
  };

  function makeSave(overrides: Partial<HosanaptorSaveState> = {}): HosanaptorSaveState {
    return {
      version: HOSANAPTOR_SAVE_VERSION,
      difficulty: 'medium',
      level: 2,
      score: 0,
      credits: 0,
      nukes: 0,
      baseWeaponLevel: 1,
      hasLaserUpgrade: false,
      hasPierceUpgrade: false,
      hasReviveUpgrade: false,
      upgrades: { fireRate: 0, hull: 0, shield: 0, engine: 0, nuke: 0, magnet: 0, rocketPods: 0, wingman: 0 },
      ...overrides,
    };
  }

  // Simulate clearing `clearedLevel` on `difficulty` and launching the next level out of
  // the shop, which is the path that writes (or skips) a checkpoint via advanceLevel().
  function clearLevelViaShop(game: HosanaptorGame, difficulty: HosanaptorDifficulty, clearedLevel: number): void {
    const internal = game as unknown as GameSaveInternals;
    internal.difficulty = difficulty;
    internal.level = clearedLevel;
    internal.shopSelection = 0;
    internal.state = 'shop';
    launchFromShop(game);
  }

  it('identifies intermediate boss levels (3, 6, 9) but not the final boss (10)', () => {
    expect(isHosanaptorIntermediateBossLevel(3)).toBe(true);
    expect(isHosanaptorIntermediateBossLevel(6)).toBe(true);
    expect(isHosanaptorIntermediateBossLevel(9)).toBe(true);
    expect(isHosanaptorIntermediateBossLevel(10)).toBe(false);
    expect(isHosanaptorIntermediateBossLevel(4)).toBe(false);
  });

  it('easy mode checkpoints after every level completion', () => {
    for (let lvl = 1; lvl <= 9; lvl++) {
      const game = new HosanaptorGame();
      clearLevelViaShop(game, 'easy', lvl);
      const save = game.getSaveState();
      expect(save).toBeDefined();
      expect(save?.level).toBe(lvl + 1);
      expect(save?.difficulty).toBe('easy');
    }
  });

  it('medium mode checkpoints after a non-boss level too', () => {
    const game = new HosanaptorGame();
    clearLevelViaShop(game, 'medium', 4); // 4 is a non-boss level
    const save = game.getSaveState();
    expect(save).toBeDefined();
    expect(save?.level).toBe(5);
    expect(save?.difficulty).toBe('medium');
  });

  it('launching the next level refills hull and shield to full', () => {
    const game = new HosanaptorGame();
    const internal = game as unknown as GameSaveInternals & {
      player: { hp: number; maxHp: number; shield: number; maxShield: number };
    };
    internal.state = 'shop';
    internal.level = 1;
    internal.upgrades = { fireRate: 0, hull: 2, shield: 2, engine: 0, nuke: 0, magnet: 0, rocketPods: 0, wingman: 0 };
    internal.player.maxHp = 28;
    internal.player.hp = 3;
    internal.player.maxShield = 2;
    internal.player.shield = 0;

    launchFromShop(game);

    const snap = game.getSnapshot();
    expect(snap.state).toBe('playing');
    expect(snap.level).toBe(2);
    expect(snap.player.hp).toBe(snap.player.maxHp);
    expect(snap.player.shield).toBe(snap.player.maxShield);
  });

  it('hard mode checkpoints only after intermediate boss levels', () => {
    // Non-boss levels do NOT write a checkpoint on hard.
    for (const lvl of [1, 2, 4, 5, 7, 8]) {
      const game = new HosanaptorGame();
      clearLevelViaShop(game, 'hard', lvl);
      expect(game.getSaveState()).toBeUndefined();
    }
    // Intermediate boss levels DO write a checkpoint on hard.
    for (const lvl of [3, 6, 9]) {
      const game = new HosanaptorGame();
      clearLevelViaShop(game, 'hard', lvl);
      const save = game.getSaveState();
      expect(save).toBeDefined();
      expect(save?.level).toBe(lvl + 1);
      expect(save?.difficulty).toBe('hard');
    }
  });

  it('flags the save dirty exactly once when a checkpoint is written', () => {
    const game = new HosanaptorGame();
    clearLevelViaShop(game, 'medium', 2);
    expect(game.takeSavePersistDirty()).toBe(true);
    expect(game.takeSavePersistDirty()).toBe(false);
  });

  it('a checkpoint captures the durable progression', () => {
    const game = new HosanaptorGame();
    const internal = game as unknown as GameSaveInternals;
    internal.difficulty = 'medium';
    internal.level = 4;
    internal.shopSelection = 0;
    internal.state = 'shop';
    internal.score = 4200;
    internal.credits = 777;
    internal.baseWeaponLevel = 2;
    internal.hasLaserUpgrade = true;
    internal.hasPierceUpgrade = true;
    internal.hasReviveUpgrade = false;
    internal.upgrades = { fireRate: 3, hull: 2, shield: 1, engine: 1, nuke: 2, magnet: 0, rocketPods: 0, wingman: 0 };

    launchFromShop(game);

    const save = game.getSaveState();
    expect(save).toBeDefined();
    expect(save?.version).toBe(HOSANAPTOR_SAVE_VERSION);
    expect(save?.level).toBe(5);
    expect(save?.difficulty).toBe('medium');
    expect(save?.score).toBe(4200);
    expect(save?.credits).toBe(777);
    expect(save?.baseWeaponLevel).toBe(2);
    expect(save?.hasLaserUpgrade).toBe(true);
    expect(save?.hasPierceUpgrade).toBe(true);
    expect(save?.hasReviveUpgrade).toBe(false);
    expect(save?.nukes).toBe(2); // advanceLevel tops up to the purchased nuke tier
    expect(save?.upgrades.fireRate).toBe(3);
    expect(save?.upgrades.hull).toBe(2);
    expect(save?.upgrades.nuke).toBe(2);
  });

  it('round-trips a save: setPersistedSave then resumeFromSave restores the run', () => {
    const game = new HosanaptorGame();
    const save = makeSave({
      difficulty: 'hard',
      level: 7,
      score: 8800,
      credits: 1234,
      nukes: 3,
      baseWeaponLevel: 3,
      hasLaserUpgrade: true,
      hasPierceUpgrade: true,
      hasReviveUpgrade: true,
      upgrades: { fireRate: 4, hull: 5, shield: 3, engine: 2, nuke: 3, magnet: 1, rocketPods: 2, wingman: 1 },
    });
    game.setPersistedSave(save);
    expect(game.hasSave()).toBe(true);

    expect(game.resumeFromSave()).toBe(true);

    const snap = game.getSnapshot();
    expect(snap.state).toBe('playing');
    expect(snap.level).toBe(7);
    expect(snap.credits).toBe(1234);
    expect(snap.score).toBe(8800);
    // Hull tier 5 -> maxHp = 16 + 5 * 4 = 36, refilled on resume.
    expect(snap.player.maxHp).toBe(36);
    expect(snap.player.hp).toBe(36);
    expect(snap.player.maxShield).toBe(18);
    expect(snap.player.nukes).toBe(3);

    const internal = game as unknown as GameSaveInternals;
    expect(internal.difficulty).toBe('hard');
    expect(internal.baseWeaponLevel).toBe(3);
    expect(internal.hasLaserUpgrade).toBe(true);
    expect(internal.hasPierceUpgrade).toBe(true);
    expect(internal.hasReviveUpgrade).toBe(true);
    expect(internal.upgrades.fireRate).toBe(4);
    expect(internal.upgrades.magnet).toBe(1);
    expect(internal.upgrades.rocketPods).toBe(2);
    expect(internal.upgrades.wingman).toBe(1);
  });

  it('rejects a stale-version or missing save', () => {
    const game = new HosanaptorGame();
    game.setPersistedSave(makeSave({ version: 999 }));
    expect(game.hasSave()).toBe(false);
    game.setPersistedSave(undefined);
    expect(game.hasSave()).toBe(false);
    expect(game.resumeFromSave()).toBe(false);
  });

  it('clears the checkpoint when the run is won (final boss)', () => {
    const game = newPlayingGame();
    game.setPersistedSave(makeSave({ difficulty: 'medium', level: HOSANAPTOR_FINAL_LEVEL }));
    expect(game.hasSave()).toBe(true);
    expect(game.takeSavePersistDirty()).toBe(false); // seeding does not flag dirty

    const internal = game as unknown as {
      level: number;
      bossSpawned: boolean;
      enemies: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; hp: number; maxHp: number; hitFlashMs: number; bossPhase: number; vx: number; vy: number; phase: number; fireMs: number }>;
      playerProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number; trailMs: number }>;
    };
    internal.level = HOSANAPTOR_FINAL_LEVEL;
    internal.bossSpawned = true;
    internal.enemies = [
      { id: 8501, kind: 'boss', x: 600, y: 80, width: 300, height: 210, hp: 1, maxHp: 420, hitFlashMs: 0, bossPhase: 2, vx: 0, vy: 0, phase: 0, fireMs: 9999 },
    ];
    internal.playerProjectiles = [
      { id: 8511, kind: 'player', x: 740, y: 160, width: 16, height: 34, vx: 0, vy: 0, damage: 5, hitCooldownMs: 0, trailMs: 0 },
    ];

    game.tick(50, idle, 1280, 720);
    expect(game.getSnapshot().state).toBe('won');
    expect(game.hasSave()).toBe(false);
    expect(game.takeSavePersistDirty()).toBe(true);
  });

  it('keeps the checkpoint on death so the player can continue', () => {
    const game = newPlayingGame();
    game.setPersistedSave(makeSave({ difficulty: 'hard', level: 4 }));
    expect(game.hasSave()).toBe(true);

    const internal = game as unknown as {
      player: { x: number; y: number; width: number; height: number; hp: number; maxHp: number; shield: number; maxShield: number; invulnerableMs: number };
      enemyProjectiles: Array<{ id: number; kind: string; x: number; y: number; width: number; height: number; vx: number; vy: number; damage: number; hitCooldownMs: number }>;
    };
    game.tick(0, idle, 1280, 720);
    internal.player.hp = 1;
    internal.player.shield = 0;
    internal.player.maxShield = 0;
    internal.player.invulnerableMs = 0;
    internal.enemyProjectiles = [
      {
        id: 4301,
        kind: 'enemy',
        x: internal.player.x + internal.player.width / 2 - 9,
        y: internal.player.y + internal.player.height / 2 - 14,
        width: 18,
        height: 28,
        vx: 0,
        vy: 0,
        damage: 1,
        hitCooldownMs: 0,
      },
    ];

    game.tick(TEST_FRAME_MS, { ...idle, fire: false }, 1280, 720);
    expect(game.getSnapshot().state).toBe('dead');
    // The checkpoint survives death so Load Game remains available.
    expect(game.hasSave()).toBe(true);
  });

  it('shows Load Game disabled without a save and resumes when a save exists', () => {
    const game = new HosanaptorGame();
    let menu = game.getSnapshot().menu;
    expect(menu?.options.map(o => o.action)).toEqual(['playFresh', 'loadGame', 'openSettings']);
    expect(menu?.options[1].enabled).toBe(false);
    expect(menu?.options[1].description).toBe('No autosave found');

    game.setPersistedSave(makeSave({ difficulty: 'hard', level: 6, credits: 500 }));
    menu = game.getSnapshot().menu;
    expect(menu?.options.length).toBe(3);
    expect(menu?.options[1].action).toBe('loadGame');
    expect(menu?.options[1].enabled).toBe(true);
    expect(menu?.options[1].description).toContain('Level 6');
    expect(menu?.options[1].description).toContain('HARD');
    expect(menu?.selection).toBe(1);

    game.confirmMenuSelection();
    const snap = game.getSnapshot();
    expect(snap.state).toBe('playing');
    expect(snap.level).toBe(6);
    expect(snap.credits).toBe(500);
  });

  it('starting a fresh run from the menu overwrites/clears any saved checkpoint', () => {
    const game = new HosanaptorGame();
    game.setPersistedSave(makeSave({ difficulty: 'easy', level: 5 }));
    expect(game.hasSave()).toBe(true);

    // Save defaults selection to Load Game; move back to Play to start fresh.
    game.moveMenuCursor(-1);
    expect(game.getSnapshot().menu?.options[0].action).toBe('playFresh');
    game.confirmMenuSelection();

    const snap = game.getSnapshot();
    expect(snap.state).toBe('playing');
    expect(snap.level).toBe(1);
    expect(game.hasSave()).toBe(false);
    expect(game.takeSavePersistDirty()).toBe(true);
  });

  it('defaults the menu cursor back to Load Game after returning from results on death', () => {
    const game = newPlayingGame();
    game.setPersistedSave(makeSave({ difficulty: 'medium', level: 3 }));
    const internal = game as unknown as { state: string };
    internal.state = 'results';
    game.returnToMenu();
    const snap = game.getSnapshot();
    expect(snap.state).toBe('menu');
    expect(snap.menu?.selection).toBe(1);
    expect(snap.menu?.options[1].action).toBe('loadGame');
  });

  describe('adaptive density governor', () => {
    // The governor reads delivered frame time (tick deltaMs) and tightens the concurrent
    // enemy cap on SUSTAINED over-budget frames. Only a ONE-SHOT huge frame (level-skip /
    // load hitch, > GOVERNOR_IGNORE_MS) is ignored. The ignore threshold was raised 40 ->
    // 120ms: the scene-rebuild's heavier render makes genuinely-dense scenes deliver
    // ~50-80ms frames; at 40ms those were ALL skipped so the governor never shed (enemy
    // count ran away → 12fps). It must govern them now.
    type GovInternals = { maxConcurrentEnemies: number; governorFrameMs: number };

    it('defaults to an effectively-uncapped enemy budget', () => {
      const game = newPlayingGame();
      expect((game as unknown as GovInternals).maxConcurrentEnemies).toBe(99);
    });

    it('tightens under sustained 50ms frames (a real device slowdown, not a one-shot skip)', () => {
      const game = newPlayingGame();
      run(game, 60); // 60 sustained 50ms (20fps) frames — a genuine slowdown on the heavy render
      const cap = (game as unknown as GovInternals).maxConcurrentEnemies;
      expect(cap).toBeLessThan(99);
      expect(cap).toBeGreaterThanOrEqual(13);
    });

    it('ignores one-shot fast-forward frames (level skips) entirely', () => {
      const game = newPlayingGame();
      game.tick(450, idle, 1280, 720);
      expect((game as unknown as GovInternals).maxConcurrentEnemies).toBe(99);
    });

    it('tightens the cap under sustained over-budget device frames, then recovers', () => {
      const game = newPlayingGame();
      // Simulate a sustained ~22ms (45fps) device frame: inside the realistic slow band.
      for (let i = 0; i < 80; i++) {
        game.tick(22, idle, 1280, 720);
      }
      const tightened = (game as unknown as GovInternals).maxConcurrentEnemies;
      expect(tightened).toBeLessThan(99);
      expect(tightened).toBeGreaterThanOrEqual(13); // never starves below the floor

      // Frames recover to a comfortable 16ms: the cap rides back toward uncapped.
      for (let i = 0; i < 200; i++) {
        game.tick(16, idle, 1280, 720);
      }
      expect((game as unknown as GovInternals).maxConcurrentEnemies).toBeGreaterThan(tightened);
    });

    it('lets an explicit setMaxConcurrentEnemies pin the budget (governor disabled)', () => {
      const game = newPlayingGame();
      game.setMaxConcurrentEnemies(12);
      for (let i = 0; i < 80; i++) {
        game.tick(22, idle, 1280, 720);
      }
      // Pinned: the adaptive path must not move the explicit cap.
      expect((game as unknown as GovInternals).maxConcurrentEnemies).toBe(12);
    });

    it('keeps an explicit performance budget across run resets and bounds projectile churn', () => {
      const game = newPlayingGame();
      game.setPerformanceBudget(8, 4, 5);
      game.reset();
      expect((game as unknown as GovInternals).maxConcurrentEnemies).toBe(8);

      for (let i = 0; i < 40; i++) {
        game.tick(50, idle, 1280, 720);
      }
      expect(game.getSnapshot().playerProjectiles.length).toBeLessThanOrEqual(4);

      const internal = game as unknown as {
        addEnemyProjectile(x: number, y: number, vx: number, vy: number): void;
        enemyProjectiles: unknown[];
      };
      for (let i = 0; i < 12; i++) {
        internal.addEnemyProjectile(100, 100, 0, 0.4);
      }
      expect(internal.enemyProjectiles.length).toBeLessThanOrEqual(5);
    });

    it('enforces the explicit enemy budget at the spawn primitive', () => {
      const game = newPlayingGame();
      game.setPerformanceBudget(6, 4, 4);
      const internal = game as unknown as {
        spawnEnemy(kind: HosanaptorEnemyKind, x: number, y: number, vx: number, vy: number): void;
        enemies: unknown[];
      };

      for (let i = 0; i < 16; i++) {
        internal.spawnEnemy('fighter', 100 + i * 12, -120, 0, 0.2);
      }

      expect(internal.enemies.length).toBe(6);
    });
  });

});
