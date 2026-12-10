import { describe, expect, it } from 'vitest';
import { HosanaptorGame, HosanaptorInputState } from './HosanaptorGame';

const idle: HosanaptorInputState = {
  left: false,
  right: false,
  up: false,
  down: false,
  fire: false,
};

interface InternalEnemy {
  id: number;
  kind: string;
  x: number;
  y: number;
  width: number;
  height: number;
  hp: number;
  maxHp: number;
  hitFlashMs: number;
  bossPhase: number;
  vx: number;
  vy: number;
  phase: number;
  fireMs: number;
  spawnWarpMs?: number;
  pattern?: string;
  patternStage?: number;
}

interface InternalGame {
  state: string;
  level: number;
  levelElapsedMs: number;
  enemies: InternalEnemy[];
  enemyProjectiles: Array<unknown>;
  player: { x: number; y: number; width: number; height: number; hp: number; invulnerableMs: number };
  resolveCollisions(): void;
  spawnLoopSquad(index: number): void;
  spawnSplitChevron(): void;
  spawnStrafeRun(index: number): void;
}

function newPlayingGame(): { game: HosanaptorGame; internal: InternalGame } {
  const game = new HosanaptorGame();
  const internal = game as unknown as InternalGame;
  internal.state = 'playing';
  return { game, internal };
}

function parkedShooter(fireMs: number, overrides?: Partial<InternalEnemy>): InternalEnemy {
  return {
    id: 7001,
    kind: 'gunship',
    x: 600,
    y: 200,
    width: 120,
    height: 80,
    hp: 8,
    maxHp: 8,
    hitFlashMs: 0,
    bossPhase: 0,
    vx: 0,
    vy: 0,
    phase: 0,
    fireMs,
    ...overrides,
  };
}

describe('Hosanaptor enemy behavior (telegraphs, warp-in, patterns)', () => {
  describe('attack telegraphs', () => {
    it('exposes telegraphMs during the wind-up before a shot, then fires', () => {
      const { game, internal } = newPlayingGame();
      internal.enemies = [parkedShooter(420)];
      let snap = game.tick(50, idle, 1280, 720);
      const enemy = snap.enemies.find(e => e.id === 7001);
      expect(enemy?.telegraphMs).toBeCloseTo(370);
      expect(internal.enemyProjectiles.length).toBe(0);
      // Run the wind-up out: the shot fires and the telegraph clears.
      for (let i = 0; i < 9; i++) {
        snap = game.tick(50, idle, 1280, 720);
      }
      expect(internal.enemyProjectiles.length).toBeGreaterThan(0);
      expect(snap.enemies.find(e => e.id === 7001)?.telegraphMs).toBe(0);
    });

    it('does not telegraph outside the firing window (too high up)', () => {
      const { game, internal } = newPlayingGame();
      internal.enemies = [parkedShooter(300, { y: -200 })];
      const snap = game.tick(50, idle, 1280, 720);
      expect(snap.enemies.find(e => e.id === 7001)?.telegraphMs).toBe(0);
      expect(internal.enemyProjectiles.length).toBe(0);
    });

    it('non-shooters (mines) never telegraph', () => {
      const { game, internal } = newPlayingGame();
      internal.enemies = [parkedShooter(100, { kind: 'mine', fireMs: 100 })];
      const snap = game.tick(50, idle, 1280, 720);
      expect(snap.enemies.find(e => e.id === 7001)?.telegraphMs).toBe(0);
    });
  });

  describe('spawn warp-in', () => {
    it('holds fire and shows no telegraph while warping in', () => {
      const { game, internal } = newPlayingGame();
      internal.enemies = [parkedShooter(10, { spawnWarpMs: 300 })];
      const snap = game.tick(50, idle, 1280, 720);
      expect(internal.enemyProjectiles.length).toBe(0);
      const enemy = snap.enemies.find(e => e.id === 7001);
      expect(enemy?.telegraphMs).toBe(0);
      expect(enemy?.spawnWarpMs).toBeCloseTo(250);
    });

    it('is not collidable with the player until the warp completes', () => {
      const { game, internal } = newPlayingGame();
      const tickOnce = () => game.tick(50, idle, 1280, 720);
      tickOnce();
      const player = internal.player;
      player.invulnerableMs = 0;
      const hpBefore = player.hp;
      internal.enemies = [
        parkedShooter(9999, { kind: 'scout', x: player.x, y: player.y, width: 60, height: 60, spawnWarpMs: 300 }),
      ];
      tickOnce();
      expect(internal.player.hp).toBe(hpBefore); // warp shield: no ram damage yet
      internal.enemies[0].spawnWarpMs = 0;
      internal.player.invulnerableMs = 0;
      internal.enemies[0].x = internal.player.x;
      internal.enemies[0].y = internal.player.y;
      tickOnce();
      expect(internal.player.hp).toBeLessThan(hpBefore); // warp over: ram connects
    });

    it('is immune to player shots while warping in', () => {
      const { game, internal } = newPlayingGame();
      const enemy = parkedShooter(9999, { spawnWarpMs: 9999, y: 300 });
      internal.enemies = [enemy];
      // Auto-fire is on for the first 2.6s of a level, so shots stream upward into it.
      for (let i = 0; i < 30; i++) {
        game.tick(50, { ...idle, left: false }, 1280, 720);
        internal.enemies[0].x = internal.player.x; // keep it parked over the gun line
        internal.enemies[0].spawnWarpMs = 9999;
      }
      expect(internal.enemies[0].hp).toBe(8);
    });
  });

  describe('ambient asteroids', () => {
    it('drifts collidable asteroids through combat from level 2 on, but not on level 1', () => {
      const { game, internal } = newPlayingGame();
      (internal as unknown as { level: number }).level = 2;
      let sawAsteroid = false;
      for (let i = 0; i < 200 && !sawAsteroid; i++) {
        game.tick(50, idle, 1280, 720);
        sawAsteroid = internal.enemies.some(e => e.kind === 'asteroid');
      }
      expect(sawAsteroid).toBe(true);

      const fresh = newPlayingGame();
      for (let i = 0; i < 200; i++) {
        fresh.game.tick(50, idle, 1280, 720);
        expect(fresh.internal.enemies.some(e => e.kind === 'asteroid')).toBe(false);
      }
    });

    it('drifts large hulk obstacles that survive ramming the player', () => {
      const { game, internal } = newPlayingGame();
      (internal as unknown as { level: number }).level = 2;
      let hulk: InternalEnemy | undefined;
      for (let i = 0; i < 400 && !hulk; i++) {
        game.tick(50, idle, 1280, 720);
        hulk = internal.enemies.find(e => e.kind === 'hulk');
      }
      expect(hulk).toBeDefined();
      expect(hulk!.hp).toBeGreaterThan(10);
      // Park it on the player: the player takes the hit, the hulk survives (terrain).
      internal.player.invulnerableMs = 0;
      const hpBefore = internal.player.hp;
      hulk!.spawnWarpMs = 0;
      hulk!.x = internal.player.x;
      hulk!.y = internal.player.y;
      hulk!.vx = 0;
      hulk!.vy = 0;
      game.tick(50, idle, 1280, 720);
      expect(internal.player.hp).toBeLessThan(hpBefore);
      expect(internal.enemies.some(e => e.kind === 'hulk' && e.hp > 10)).toBe(true);
    });

    it('uses a rounded asteroid body for player contact instead of punishing sprite corners', () => {
      const { internal } = newPlayingGame();
      internal.enemyProjectiles = [];
      internal.player.invulnerableMs = 0;
      internal.player.hp = 8;
      internal.player.x = 600;
      internal.player.y = 500;
      internal.enemies = [
        {
          id: 9211,
          kind: 'asteroid',
          x: internal.player.x + internal.player.width * 0.75,
          y: internal.player.y - 52,
          width: 86,
          height: 76,
          hp: 3,
          maxHp: 3,
          hitFlashMs: 0,
          bossPhase: 0,
          vx: 0,
          vy: 0,
          phase: 0,
          fireMs: 9999,
          spawnWarpMs: 0,
        },
      ];

      internal.resolveCollisions();

      expect(internal.player.hp).toBe(8);
      expect(internal.enemies[0].hp).toBe(3);

      internal.enemies[0].x = internal.player.x + internal.player.width * 0.35;
      internal.enemies[0].y = internal.player.y - 8;
      internal.resolveCollisions();

      expect(internal.player.hp).toBe(7);
      expect(internal.enemies.find(e => e.id === 9211)?.hp).toBe(0);
    });
  });

  describe('movement patterns', () => {
    it('strafe fighters reverse and drop a line at the screen edge, then descend after three passes', () => {
      const { game, internal } = newPlayingGame();
      internal.enemies = [];
      internal.levelElapsedMs = 3000; // disable the opening auto-fire so the tracked fighter survives all three passes
      internal.player.invulnerableMs = 60_000; // prevent a pass crossing the player from destroying the tracked fighter
      internal.spawnStrafeRun(0); // from the left, moving right
      const enemy = internal.enemies[0];
      const enemyId = enemy.id;
      enemy.spawnWarpMs = 0;
      const startY = enemy.y;
      expect(enemy.pattern).toBe('strafe');
      expect(enemy.vx).toBeGreaterThan(0);
      let flips = 0;
      let lastVx = enemy.vx;
      for (let i = 0; i < 400 && flips < 3; i++) {
        game.tick(50, idle, 1280, 720);
        const tracked = internal.enemies.find(candidate => candidate.id === enemyId);
        if (!tracked) break;
        if (Math.sign(tracked.vx) !== Math.sign(lastVx)) {
          flips++;
          lastVx = tracked.vx;
        }
      }
      expect(flips).toBe(3);
      const after = internal.enemies.find(candidate => candidate.id === enemyId);
      expect(after).toBeDefined();
      if (!after) return;
      expect(after.pattern).toBeUndefined(); // pattern retired after the final pass
      expect(after.vy).toBeGreaterThanOrEqual(0.22); // now descending for real
      expect(after.y).toBeGreaterThan(startY + 200); // dropped a line per pass
    });

    it('split chevron scouts arc outward once they cross the trigger line', () => {
      const { game, internal } = newPlayingGame();
      internal.enemies = [];
      internal.spawnSplitChevron();
      expect(internal.enemies).toHaveLength(4);
      for (const enemy of internal.enemies) {
        expect(enemy.pattern).toBe('split');
      }
      const triggerY = 720 * 0.26;
      for (let i = 0; i < 300 && internal.enemies.some(e => e.y < triggerY + 40); i++) {
        game.tick(50, idle, 1280, 720);
      }
      const split = internal.enemies.filter(e => e.pattern === 'split' && (e.patternStage ?? 0) === 1);
      expect(split.length).toBeGreaterThan(0);
      for (const enemy of split) {
        const onLeftHalf = enemy.x + enemy.width / 2 < 1280 / 2;
        expect(Math.sign(enemy.vx)).toBe(onLeftHalf ? -1 : 1); // arcs away from center
      }
    });

    it('loop squad scouts swirl but keep advancing across the field', () => {
      const { game, internal } = newPlayingGame();
      internal.enemies = [];
      internal.spawnLoopSquad(0); // from the left
      expect(internal.enemies).toHaveLength(3);
      const startX = internal.enemies[0].x;
      for (let i = 0; i < 60 && internal.enemies.length > 0; i++) {
        game.tick(50, idle, 1280, 720);
      }
      expect(internal.enemies.length).toBeGreaterThan(0);
      expect(internal.enemies[0].x).toBeGreaterThan(startX); // net drift inward
    });

    it('a retreating elite presses in, backs off, and returns faster', () => {
      const { game, internal } = newPlayingGame();
      internal.enemies = [
        parkedShooter(99999, { kind: 'elite', y: 100, vy: 0.3, pattern: 'retreat', patternStage: 0, spawnWarpMs: 0 }),
      ];
      const vyBefore = internal.enemies[0].vy;
      let sawRetreatLeg = false;
      let maxY = 0;
      for (let i = 0; i < 400 && internal.enemies.length > 0 && (internal.enemies[0].patternStage ?? 0) < 2; i++) {
        game.tick(50, idle, 1280, 720);
        if (internal.enemies.length > 0) {
          const y = internal.enemies[0].y;
          if (y < maxY - 20) sawRetreatLeg = true;
          maxY = Math.max(maxY, y);
        }
      }
      expect(sawRetreatLeg).toBe(true); // it visibly backed off
      expect(internal.enemies[0].patternStage).toBe(2);
      expect(internal.enemies[0].vy).toBeGreaterThan(vyBefore); // returns faster
    });
  });
});
