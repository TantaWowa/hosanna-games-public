/* eslint-disable @typescript-eslint/no-explicit-any */
// Temporary profiling harness for the "fps drops under 20 when the boss arrives"
// device bug. Compares sim tick cost with and without a live boss, then attributes
// the delta to individual update subsystems. Not a regression test — informational.
import { describe, it, expect } from 'vitest';
import { HosanaptorGame, HosanaptorInputState } from './HosanaptorGame';

const idle: HosanaptorInputState = {
  left: false,
  right: false,
  up: false,
  down: false,
  fire: true,
};

function timeTicks(game: HosanaptorGame, ticks: number): number {
  const start = performance.now();
  for (let i = 0; i < ticks; i++) {
    game.tick(16, idle, 1280, 720);
  }
  return performance.now() - start;
}

function makeBossGame(): HosanaptorGame {
  const game = new HosanaptorGame();
  game.setPerformanceBudget(6, 24, 6); // Roku budget
  game.setDevUpgradeTier('rocketPods', 2);
  game.setDevUpgradeTier('wingman', 1);
  game.setDevUpgradeTier('laser', 1);
  game.setDevUpgradeTier('hull', 5);
  game.setDevUpgradeTier('shield', 3);
  game.startDevBoss(3);
  return game;
}

function makeWaveGame(): HosanaptorGame {
  const game = new HosanaptorGame();
  game.setPerformanceBudget(6, 24, 6);
  game.setDevUpgradeTier('rocketPods', 2);
  game.setDevUpgradeTier('wingman', 1);
  game.setDevUpgradeTier('laser', 1);
  game.setDevUpgradeTier('hull', 5);
  game.setDevUpgradeTier('shield', 3);
  game.startDevLevel(3);
  return game;
}

describe('Hosanaptor boss perf attribution', () => {
  it('compares boss vs wave tick cost', () => {
    // Warm up both games past the intro.
    const bossGame = makeBossGame();
    const waveGame = makeWaveGame();
    timeTicks(bossGame, 400);
    timeTicks(waveGame, 400);

    const bossMs = timeTicks(bossGame, 2000);
    const waveMs = timeTicks(waveGame, 2000);
    const bossSnap = bossGame.getSnapshot();
    // eslint-disable-next-line no-console
    console.log(
      `[perf] 2000 ticks: boss=${bossMs.toFixed(1)}ms wave=${waveMs.toFixed(1)}ms ` +
      `ratio=${(bossMs / Math.max(0.1, waveMs)).toFixed(1)}x ` +
      `bossState=${bossSnap.state} enemies=${bossSnap.enemies.length} ` +
      `pProj=${bossSnap.playerProjectiles.length} eProj=${bossSnap.enemyProjectiles.length} ` +
      `explosions=${bossSnap.explosions.length} sparks=${bossSnap.sparks.length}`
    );
    expect(bossMs).toBeGreaterThan(0);
  });

  it('samples per-frame entity counts across a boss fight', () => {
    const game = makeBossGame();
    timeTicks(game, 200);
    let maxSparks = 0;
    let maxExpl = 0;
    let maxEnemies = 0;
    let maxEProj = 0;
    let maxPProj = 0;
    for (let i = 0; i < 3000; i++) {
      const snap = game.tick(16, idle, 1280, 720);
      if (snap.sparks.length > maxSparks) maxSparks = snap.sparks.length;
      if (snap.explosions.length > maxExpl) maxExpl = snap.explosions.length;
      if (snap.enemies.length > maxEnemies) maxEnemies = snap.enemies.length;
      if (snap.enemyProjectiles.length > maxEProj) maxEProj = snap.enemyProjectiles.length;
      if (snap.playerProjectiles.length > maxPProj) maxPProj = snap.playerProjectiles.length;
      if (snap.state !== 'playing') break;
    }
    // eslint-disable-next-line no-console
    console.log(`[perf] maxima: enemies=${maxEnemies} pProj=${maxPProj} eProj=${maxEProj} explosions=${maxExpl} sparks=${maxSparks}`);
    expect(maxEnemies).toBeGreaterThan(0);
  });
});
