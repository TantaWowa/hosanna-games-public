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
  parentId?: number;
  spawnWarpMs?: number;
  vx?: number;
  vy?: number;
  phase?: number;
  fireMs?: number;
  telegraphMs?: number;
}

interface InternalGame {
  state: string;
  level: number;
  levelElapsedMs: number;
  levelIntroMs: number;
  meteorShowerMs: number;
  enemies: InternalEnemy[];
  enemyProjectiles: Array<{ style?: string }>;
  playerProjectiles: Array<{ charged?: boolean; damage: number; pierceLeft?: number }>;
  pickups: Array<{ kind: string }>;
  bossSpawned: boolean;
  beginLevelRuntime(withIntro: boolean): void;
  spawnMeteorShower(): void;
  spawnBoss(): void;
  setPerformanceBudget(enemyLimit: number, playerProjectileLimit: number, enemyProjectileLimit: number): void;
  damageEnemy(enemy: InternalEnemy, amount: number): void;
}

function newPlayingGame(): { game: HosanaptorGame; internal: InternalGame } {
  const game = new HosanaptorGame();
  const internal = game as unknown as InternalGame;
  internal.state = 'playing';
  return { game, internal };
}

describe('Hosanaptor Phase 3 (intro, charge shot, events, boss pods)', () => {
  describe('level intro', () => {
    it('freezes the level clock and gates waves until the splash ends', () => {
      const { game, internal } = newPlayingGame();
      internal.beginLevelRuntime(true);
      let snap = game.tick(50, idle, 1280, 720);
      expect(snap.intro).toBeDefined();
      expect(snap.intro?.sectorName).toBe('OUTER RIM');
      expect(snap.levelElapsedMs).toBe(0);
      expect(snap.enemies).toHaveLength(0);
      // Run the intro out: the clock starts and the first wave arrives.
      for (let i = 0; i < 48; i++) {
        snap = game.tick(50, idle, 1280, 720);
      }
      expect(snap.intro).toBeUndefined();
      expect(snap.levelElapsedMs).toBeGreaterThan(0);
      for (let i = 0; i < 60 && snap.enemies.length === 0; i++) {
        snap = game.tick(50, idle, 1280, 720);
      }
      expect(snap.enemies.length).toBeGreaterThan(0);
    });

    it('dev level jumps skip the intro', () => {
      const game = new HosanaptorGame();
      game.startDevLevel(2);
      const snap = game.tick(50, idle, 1280, 720);
      expect(snap.intro).toBeUndefined();
    });
  });

  describe('charge shot', () => {
    it('builds chargeRatio while held and releases a piercing blast at full charge', () => {
      const { game } = newPlayingGame();
      const internal = game as unknown as InternalGame;
      let snap = game.tick(50, idle, 1280, 720);
      for (let i = 0; i < 20; i++) {
        snap = game.tick(50, { ...idle, chargePressed: true }, 1280, 720);
      }
      expect(snap.player.chargeRatio).toBe(1);
      expect(internal.playerProjectiles.filter(p => p.charged)).toHaveLength(0);
      snap = game.tick(50, idle, 1280, 720); // release
      const blasts = internal.playerProjectiles.filter(p => p.charged);
      expect(blasts).toHaveLength(1);
      expect(blasts[0].damage).toBe(6);
      expect(blasts[0].pierceLeft).toBeGreaterThan(10);
      expect(snap.player.chargeRatio).toBe(0);
      expect(snap.sfxEvents).toContain('laserStart');
    });

    it('does not fire when released before full charge', () => {
      const { game, internal } = newPlayingGame();
      game.tick(50, idle, 1280, 720);
      for (let i = 0; i < 8; i++) {
        game.tick(50, { ...idle, chargePressed: true }, 1280, 720); // 400ms, not full
      }
      game.tick(50, idle, 1280, 720);
      expect(internal.playerProjectiles.filter(p => p.charged)).toHaveLength(0);
    });
  });

  describe('set-piece events', () => {
    function runToEvent(level: number): { game: HosanaptorGame; internal: InternalGame; sawWarning: string | undefined } {
      const { game, internal } = newPlayingGame();
      internal.level = level;
      game.tick(50, idle, 1280, 720);
      // Jump just shy of the first event's warning window, then run through it.
      internal.levelElapsedMs = 180000 * 0.25 - 1600;
      let sawWarning: string | undefined;
      for (let i = 0; i < 40; i++) {
        const snap = game.tick(50, idle, 1280, 720);
        if (snap.eventWarning !== undefined) {
          sawWarning = snap.eventWarning;
        }
      }
      return { game, internal, sawWarning };
    }

    it('announces and then rains indestructible meteors on level 2', () => {
      const { game, internal, sawWarning } = runToEvent(2); // (2+0)%4 -> meteorShower
      expect(sawWarning).toBe('METEOR SHOWER INCOMING');
      // The shower is a timed PHASE: while active it rains 'meteor' entities (fast
      // diagonal rain), and the phase clock is counting down.
      expect(internal.meteorShowerMs).toBeGreaterThan(0);
      expect(internal.enemies.filter(e => e.kind === 'meteor').length).toBeGreaterThanOrEqual(3);
      // Meteors are fast fallers, never the slow ambient/field asteroids.
      for (const meteor of internal.enemies.filter(e => e.kind === 'meteor')) {
        expect(meteor.vy ?? 0).toBeGreaterThanOrEqual(0.5);
      }
      // Run the whole phase out; more meteors keep raining in staggered bursts and then
      // the phase ends.
      let totalMeteorsSeen = internal.enemies.filter(e => e.kind === 'meteor').length;
      for (let i = 0; i < 160; i++) {
        const snap = game.tick(50, idle, 1280, 720);
        totalMeteorsSeen = Math.max(totalMeteorsSeen, snap.enemies.filter(e => e.kind === 'meteor').length);
        if (internal.meteorShowerMs <= 0) break;
      }
      expect(totalMeteorsSeen).toBeGreaterThanOrEqual(3);
      expect(internal.meteorShowerMs).toBe(0);
    });

    it('suppresses normal enemy waves for the whole meteor-shower phase', () => {
      const { game, internal } = runToEvent(2); // meteorShower is active now
      expect(internal.meteorShowerMs).toBeGreaterThan(0);
      // While the shower runs, advance several seconds: every enemy on the field must be
      // a meteor — no scouts/fighters/asteroids/hulks/etc. spawn during the phase.
      for (let i = 0; i < 80 && internal.meteorShowerMs > 0; i++) {
        game.tick(50, idle, 1280, 720);
        const nonMeteor = internal.enemies.filter(e => e.kind !== 'meteor');
        expect(nonMeteor).toHaveLength(0);
      }
    });

    it('keeps meteor shower clean if enemies or enemy shots leak in mid-phase', () => {
      const { game, internal } = newPlayingGame();
      game.tick(50, idle, 1280, 720);
      internal.spawnMeteorShower();
      internal.enemies.push(
        { id: 9101, kind: 'fighter', x: 400, y: 240, width: 112, height: 100, hp: 3, maxHp: 3, spawnWarpMs: 0, vx: 0, vy: 0.1, phase: 0, fireMs: 0 },
        { id: 9102, kind: 'asteroid', x: 500, y: 280, width: 86, height: 76, hp: 3, maxHp: 3, spawnWarpMs: 0, vx: 0, vy: 0.1, phase: 0, fireMs: 0 },
      );
      internal.enemyProjectiles.push({ style: 'normal' }, { style: 'heavy' });
      internal.playerProjectiles.push({ damage: 1 });

      const snap = game.tick(50, idle, 1280, 720);

      expect(snap.enemies.every(enemy => enemy.kind === 'meteor')).toBe(true);
      expect(internal.enemies.every(enemy => enemy.kind === 'meteor')).toBe(true);
      expect(internal.enemyProjectiles).toHaveLength(0);
      expect(internal.playerProjectiles).toHaveLength(0);
    });

    it('meteors never shoot even with an elapsed fire timer', () => {
      const { game, internal } = newPlayingGame();
      game.tick(50, idle, 1280, 720);
      (internal as unknown as { spawnCursor: number }).spawnCursor = 99999;
      (internal as unknown as { miniBossSpawned: boolean }).miniBossSpawned = true;
      internal.enemies = [
        { id: 9902, kind: 'meteor', x: 400, y: 300, width: 78, height: 70, hp: 3, maxHp: 3, spawnWarpMs: 0, vx: 0, vy: 0.66, phase: 0, fireMs: 0, telegraphMs: 200 },
      ];

      for (let i = 0; i < 20; i++) {
        game.tick(50, idle, 1280, 720);
      }

      expect(internal.enemyProjectiles).toHaveLength(0);
      expect(internal.enemies[0]?.telegraphMs ?? 0).toBe(0);
    });

    it('keeps meteor shower count within the configured large-hazard budget', () => {
      const { game, internal } = newPlayingGame();
      internal.setPerformanceBudget(6, 8, 6);
      game.tick(50, idle, 1280, 720);
      internal.spawnMeteorShower();

      for (let i = 0; i < 80 && internal.meteorShowerMs > 0; i++) {
        const snap = game.tick(50, idle, 1280, 720);
        expect(snap.enemies.filter(enemy => enemy.kind === 'meteor').length).toBeLessThanOrEqual(2);
        expect(snap.enemies.every(enemy => enemy.kind === 'meteor')).toBe(true);
        expect(internal.enemyProjectiles).toHaveLength(0);
        expect(snap.playerProjectiles).toHaveLength(0);
      }
    });

    it('meteors survive player shots (indestructible)', () => {
      const { game, internal } = newPlayingGame();
      game.tick(50, idle, 1280, 720);
      const meteor: InternalEnemy = { id: 7001, kind: 'meteor', x: 400, y: 300, width: 78, height: 70, hp: 1, maxHp: 1, spawnWarpMs: 0, vx: 0, vy: 0.66, phase: 0, fireMs: 9999 };
      internal.enemies = [meteor];
      // A direct big-damage hit must not reduce its hp or destroy it.
      internal.damageEnemy(meteor, 999);
      expect(meteor.hp).toBeGreaterThan(0);
      expect(internal.enemies.filter(e => e.id === 7001)).toHaveLength(1);
    });

    it('hulks ("planets") survive player shots (indestructible)', () => {
      const { game, internal } = newPlayingGame();
      game.tick(50, idle, 1280, 720);
      const hulk: InternalEnemy = { id: 7002, kind: 'hulk', x: 400, y: 300, width: 200, height: 144, hp: 20, maxHp: 20, spawnWarpMs: 0, vx: 0, vy: 0.09, phase: 0, fireMs: 9999 };
      internal.enemies = [hulk];
      const before = hulk.hp;
      internal.damageEnemy(hulk, 999);
      expect(hulk.hp).toBe(before);
      expect(internal.enemies.filter(e => e.id === 7002)).toHaveLength(1);
    });

    it('field asteroids remain destructible', () => {
      const { game, internal } = newPlayingGame();
      game.tick(50, idle, 1280, 720);
      const rock: InternalEnemy = { id: 7003, kind: 'asteroid', x: 400, y: 300, width: 86, height: 76, hp: 4, maxHp: 4, spawnWarpMs: 0, vx: 0, vy: 0.2, phase: 0, fireMs: 9999 };
      internal.enemies = [rock];
      internal.damageEnemy(rock, 999);
      // Destroyed: hp drained and the entity removed by destroyEnemy.
      expect(rock.hp).toBeLessThanOrEqual(0);
    });

    it('spawns a drifting asteroid belt on level 4', () => {
      const { internal, sawWarning } = runToEvent(4); // (4+0)%4 -> asteroidField
      expect(sawWarning).toBe('ASTEROID FIELD AHEAD');
      // At least the 8 event rocks (ambient asteroids may add a couple more).
      expect(internal.enemies.filter(e => e.kind === 'asteroid').length).toBeGreaterThanOrEqual(8);
    });

    it('asteroids never shoot', () => {
      const { game, internal } = newPlayingGame();
      game.tick(50, idle, 1280, 720);
      // Park a lone asteroid mid-screen with its fire timer elapsed and waves silenced.
      (internal as unknown as { spawnCursor: number }).spawnCursor = 99999;
      (internal as unknown as { miniBossSpawned: boolean }).miniBossSpawned = true;
      internal.enemies = [
        { id: 9901, kind: 'asteroid', x: 400, y: 300, width: 86, height: 76, hp: 3, maxHp: 3, spawnWarpMs: 0, vx: 0, vy: 0.05, phase: 0, fireMs: 10 },
      ];
      for (let i = 0; i < 40; i++) {
        game.tick(50, idle, 1280, 720);
      }
      expect(internal.enemyProjectiles.length).toBe(0);
    });

    it('never schedules events on boss levels or level 1', () => {
      for (const level of [1, 3]) {
        const { game, internal } = newPlayingGame();
        internal.level = level;
        game.tick(50, idle, 1280, 720);
        internal.levelElapsedMs = (level === 3 ? 60000 : 180000) * 0.25 - 1600;
        for (let i = 0; i < 40; i++) {
          expect(game.tick(50, idle, 1280, 720).eventWarning).toBeUndefined();
        }
      }
    });
  });

  describe('boss turret pods', () => {
    function spawnBossWithPods(): { game: HosanaptorGame; internal: InternalGame; boss: InternalEnemy; pods: InternalEnemy[] } {
      const { game, internal } = newPlayingGame();
      internal.level = 3;
      game.tick(50, idle, 1280, 720);
      internal.spawnBoss();
      const boss = internal.enemies.find(e => e.kind === 'boss') as InternalEnemy;
      const pods = internal.enemies.filter(e => e.kind === 'bossTurret');
      return { game, internal, boss, pods };
    }

    it('spawns two pods riding the boss', () => {
      const { game, internal, boss, pods } = spawnBossWithPods();
      expect(pods).toHaveLength(2);
      for (const pod of pods) {
        expect(pod.parentId).toBe(boss.id);
      }
      game.tick(50, idle, 1280, 720);
      const bossNow = internal.enemies.find(e => e.kind === 'boss') as InternalEnemy;
      for (const pod of internal.enemies.filter(e => e.kind === 'bossTurret')) {
        expect(pod.y).toBeCloseTo(bossNow.y + 110);
      }
    });

    it('boss takes bonus damage only after both pods are destroyed', () => {
      const { internal, boss, pods } = spawnBossWithPods();
      const hpBefore = boss.hp;
      internal.damageEnemy(boss, 4);
      expect(hpBefore - boss.hp).toBe(4); // pods alive: vanilla damage
      for (const pod of pods) {
        pod.hp = 0;
      }
      const hpMid = boss.hp;
      internal.damageEnemy(boss, 4);
      expect(hpMid - boss.hp).toBe(5); // ceil(4 * 1.25): hull exposed
    });

    it('pods die with the boss', () => {
      const { internal, boss, pods } = spawnBossWithPods();
      internal.damageEnemy(boss, boss.hp);
      for (const pod of pods) {
        expect(pod.hp).toBe(0);
      }
    });
  });

  describe('level clear tally', () => {
    it('captures kills and credits for the level-clear beat', () => {
      const { game, internal } = newPlayingGame();
      internal.beginLevelRuntime(false);
      game.tick(50, idle, 1280, 720);
      const victim: InternalEnemy = {
        id: 8801, kind: 'scout', x: 100, y: 300, width: 60, height: 60, hp: 1, maxHp: 1,
      };
      internal.enemies = [victim];
      internal.damageEnemy(victim, 1);
      internal.levelElapsedMs = 180001;
      const snap = game.tick(50, idle, 1280, 720);
      expect(snap.state).toBe('levelClear');
      expect(snap.clearTally).toBeDefined();
      expect(snap.clearTally?.kills).toBe(1);
      expect(snap.clearTally?.level).toBe(1);
    });
  });
});
