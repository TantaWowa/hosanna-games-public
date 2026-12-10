import { describe, expect, it } from 'vitest';
import {
  HOSANARIO_COIN_SCORE,
  HOSANARIO_STARTING_LIVES,
  HOSANARIO_STOMP_SCORE,
  HOSANARIO_WIN_SCORE,
  HosanarioGame,
  HosanarioGameSound,
  HosanarioInputState,
} from './HosanarioGame';

const IDLE: HosanarioInputState = { left: false, right: false, jumpHeld: false, jumpPressed: false };
const RIGHT: HosanarioInputState = { left: false, right: true, jumpHeld: false, jumpPressed: false };
const JUMP_PRESS: HosanarioInputState = { left: false, right: false, jumpHeld: true, jumpPressed: true };
const JUMP_HELD: HosanarioInputState = { left: false, right: false, jumpHeld: true, jumpPressed: false };

function step(game: HosanarioGame, frames: number, input: HosanarioInputState = IDLE): void {
  for (let i = 0; i < frames; i++) {
    game.tick(16, input);
  }
}

function collectSounds(game: HosanarioGame, frames: number, input: HosanarioInputState = IDLE): HosanarioGameSound[] {
  const sounds: HosanarioGameSound[] = [];
  for (let i = 0; i < frames; i++) {
    game.tick(16, input);
    for (let j = 0; j < game.snapshot.soundEventCount; j++) {
      sounds.push(game.snapshot.soundEvents[j]);
    }
  }
  return sounds;
}

/** Flat ground with a coin directly in the player's path. */
const COIN_LEVEL = [
  '..........',
  'P.C.......',
  '##########',
].join('\n');

/** Walker patrolling against the right wall so the player can't slip past. */
const ENEMY_LEVEL = [
  '..........',
  'P.......W.',
  '##########',
].join('\n');

/** Checkpoint then a walker beyond it. */
const CHECKPOINT_LEVEL = [
  '....................',
  'P...K..........W....',
  '####################',
].join('\n');

/** Hazard tiles directly to the player's right. */
const HAZARD_LEVEL = [
  '..........',
  'P.~~......',
  '##########',
].join('\n');

/** Floor hole right of the spawn. */
const HOLE_LEVEL = [
  '..........',
  'P.........',
  '###...####',
  '###...####',
].join('\n');

/** Exit gate on flat ground. */
const EXIT_LEVEL = [
  '..........',
  'P....G....',
  '##########',
].join('\n');

describe('HosanarioGame', () => {
  it('starts with three lives, zero score, and a playing status', () => {
    const game = new HosanarioGame(COIN_LEVEL);
    expect(game.snapshot.lives).toBe(HOSANARIO_STARTING_LIVES);
    expect(game.snapshot.score).toBe(0);
    expect(game.snapshot.status).toBe('playing');
  });

  it('collects coins for score with a sound and effect event', () => {
    const game = new HosanarioGame(COIN_LEVEL);
    const sounds = collectSounds(game, 60, RIGHT);
    expect(game.snapshot.score).toBe(HOSANARIO_COIN_SCORE);
    expect(game.snapshot.coinsCollected).toBe(1);
    expect(game.snapshot.coins[0].collected).toBe(true);
    expect(sounds).toContain('coin');
  });

  it('emits a coin effect event at the coin position', () => {
    const game = new HosanarioGame(COIN_LEVEL);
    let coinEffect: { kind: string; x: number; y: number } | undefined;
    for (let i = 0; i < 60 && !coinEffect; i++) {
      game.tick(16, RIGHT);
      for (let j = 0; j < game.snapshot.effectEventCount; j++) {
        if (game.snapshot.effectEvents[j].kind === 'coin') {
          coinEffect = { ...game.snapshot.effectEvents[j] };
        }
      }
    }
    expect(coinEffect).toBeDefined();
    expect(coinEffect?.x).toBeGreaterThan(2 * 64);
    expect(coinEffect?.x).toBeLessThan(3 * 64);
  });

  it('loses a life and respawns with invulnerability after touching an enemy', () => {
    const game = new HosanarioGame(ENEMY_LEVEL);
    const sounds: HosanarioGameSound[] = [];
    for (let i = 0; i < 600 && game.snapshot.status === 'playing'; i++) {
      game.tick(16, RIGHT);
      for (let j = 0; j < game.snapshot.soundEventCount; j++) {
        sounds.push(game.snapshot.soundEvents[j]);
      }
    }
    expect(sounds).toContain('death');
    expect(game.snapshot.status).toBe('dying');
    expect(game.snapshot.lives).toBe(HOSANARIO_STARTING_LIVES - 1);
    // Let the death pause elapse and the respawn land (no input held).
    step(game, 80);
    expect(game.snapshot.status).toBe('playing');
    expect(game.snapshot.player.invulnerableMs).toBeGreaterThan(0);
    expect(game.snapshot.player.x).toBeLessThan(64 + 64); // back at spawn
  });

  it('keeps score and collected coins across a death', () => {
    const game = new HosanarioGame([
      '..........',
      'P.C.W.....',
      '##########',
    ].join('\n'));
    for (let i = 0; i < 600 && game.snapshot.status === 'playing'; i++) {
      game.tick(16, RIGHT); // collect the coin then hit the walker
    }
    step(game, 80); // death pause + respawn
    expect(game.snapshot.score).toBe(HOSANARIO_COIN_SCORE);
    expect(game.snapshot.coins[0].collected).toBe(true);
    expect(game.snapshot.lives).toBe(HOSANARIO_STARTING_LIVES - 1);
  });

  it('game-overs after losing every life', () => {
    const game = new HosanarioGame(ENEMY_LEVEL);
    const sounds: HosanarioGameSound[] = [];
    for (let i = 0; i < 2000 && game.snapshot.status !== 'gameOver'; i++) {
      game.tick(16, RIGHT);
      for (let j = 0; j < game.snapshot.soundEventCount; j++) {
        sounds.push(game.snapshot.soundEvents[j]);
      }
    }
    expect(game.snapshot.status).toBe('gameOver');
    expect(game.snapshot.lives).toBe(0);
    expect(sounds).toContain('gameOver');
  });

  it('stomping an enemy defeats it, scores, and bounces the player', () => {
    const game = new HosanarioGame(ENEMY_LEVEL);
    // Drop the player from right above the enemy and let gravity land the stomp.
    const player = game.snapshot.player;
    player.x = game.snapshot.enemies[0].x + 4;
    player.y = game.snapshot.enemies[0].y - player.height - 8;
    player.vy = 200;
    for (let i = 0; i < 10 && !game.snapshot.enemies[0].defeated; i++) {
      // Track the patrolling walker so the drop stays aligned.
      player.x = game.snapshot.enemies[0].x + 4;
      game.tick(16, IDLE);
    }
    expect(game.snapshot.enemies[0].defeated).toBe(true);
    expect(game.snapshot.score).toBe(HOSANARIO_STOMP_SCORE);
    expect(game.snapshot.player.vy).toBeLessThan(0);
    expect(game.snapshot.lives).toBe(HOSANARIO_STARTING_LIVES);
  });

  it('activates checkpoints once with a chime and respawns there after death', () => {
    const game = new HosanarioGame(CHECKPOINT_LEVEL);
    const sounds = collectSounds(game, 220, RIGHT);
    expect(sounds.filter(sound => sound === 'checkpoint').length).toBe(1);
    expect(game.snapshot.checkpoints[0].active).toBe(true);
    // Keep running into the walker beyond the checkpoint.
    for (let i = 0; i < 600 && game.snapshot.status === 'playing'; i++) {
      game.tick(16, RIGHT);
    }
    expect(game.snapshot.status).toBe('dying');
    step(game, 80);
    expect(game.snapshot.status).toBe('playing');
    // Respawned at the checkpoint (tile 4), not the original spawn (tile 0).
    expect(game.snapshot.player.x).toBeGreaterThan(3 * 64);
    expect(game.snapshot.player.x).toBeLessThan(6 * 64);
  });

  it('dies on hazard contact', () => {
    const game = new HosanarioGame(HAZARD_LEVEL);
    for (let i = 0; i < 300 && game.snapshot.status === 'playing'; i++) {
      game.tick(16, RIGHT);
    }
    expect(game.snapshot.status).toBe('dying');
    expect(game.snapshot.lives).toBe(HOSANARIO_STARTING_LIVES - 1);
  });

  it('dies when falling through a floor hole', () => {
    const game = new HosanarioGame(HOLE_LEVEL);
    for (let i = 0; i < 600 && game.snapshot.status === 'playing'; i++) {
      game.tick(16, RIGHT);
    }
    expect(game.snapshot.status).toBe('dying');
  });

  it('wins with a fanfare and bonus score at the exit gate', () => {
    const game = new HosanarioGame(EXIT_LEVEL);
    const sounds = collectSounds(game, 300, RIGHT);
    expect(game.snapshot.status).toBe('won');
    expect(sounds).toContain('win');
    expect(game.snapshot.score).toBe(HOSANARIO_WIN_SCORE);
  });

  it('stops ticking entities while paused', () => {
    const game = new HosanarioGame(ENEMY_LEVEL);
    step(game, 10);
    game.setPaused(true);
    const enemyX = game.snapshot.enemies[0].x;
    step(game, 30, RIGHT);
    expect(game.snapshot.enemies[0].x).toBe(enemyX);
    game.setPaused(false);
    step(game, 30);
    expect(game.snapshot.enemies[0].x).not.toBe(enemyX);
  });

  it('resets lives, score, coins, enemies, and checkpoints on reset()', () => {
    const game = new HosanarioGame(CHECKPOINT_LEVEL);
    step(game, 220, RIGHT);
    for (let i = 0; i < 600 && game.snapshot.status === 'playing'; i++) {
      game.tick(16, RIGHT);
    }
    game.reset();
    const snapshot = game.snapshot;
    expect(snapshot.lives).toBe(HOSANARIO_STARTING_LIVES);
    expect(snapshot.score).toBe(0);
    expect(snapshot.status).toBe('playing');
    expect(snapshot.checkpoints[0].active).toBe(false);
    expect(snapshot.player.x).toBeLessThan(64 + 64);
  });

  it('reuses one snapshot object and clears event counts every tick', () => {
    const game = new HosanarioGame(COIN_LEVEL);
    const snapshotBefore = game.snapshot;
    game.tick(16, RIGHT);
    expect(game.snapshot).toBe(snapshotBefore);
    step(game, 60, RIGHT);
    game.tick(16, IDLE);
    game.tick(16, IDLE);
    expect(game.snapshot.soundEventCount).toBe(0);
    expect(game.snapshot.effectEventCount).toBe(0);
  });

  it('jump buffering jumps on landing and plays the jump sound', () => {
    const game = new HosanarioGame(COIN_LEVEL);
    step(game, 30); // settle onto the floor
    game.tick(16, JUMP_PRESS);
    expect(game.snapshot.soundEvents.slice(0, game.snapshot.soundEventCount)).toContain('jump');
    expect(game.snapshot.player.vy).toBeLessThan(0);
    expect(game.snapshot.player.isGrounded).toBe(false);
  });

  it('jumps higher when jump is held than when it is tapped', () => {
    const tapGame = new HosanarioGame(COIN_LEVEL);
    const holdGame = new HosanarioGame(COIN_LEVEL);
    step(tapGame, 30);
    step(holdGame, 30);

    tapGame.tick(16, JUMP_PRESS);
    holdGame.tick(16, JUMP_PRESS);
    let tapApexY = tapGame.snapshot.player.y;
    let holdApexY = holdGame.snapshot.player.y;
    for (let i = 0; i < 70; i++) {
      tapGame.tick(16, IDLE);
      holdGame.tick(16, JUMP_HELD);
      tapApexY = Math.min(tapApexY, tapGame.snapshot.player.y);
      holdApexY = Math.min(holdApexY, holdGame.snapshot.player.y);
    }

    expect(holdApexY).toBeLessThan(tapApexY - 40);
  });

  it('double-jumps when jump is pressed near the first jump apex', () => {
    const game = new HosanarioGame(COIN_LEVEL);
    step(game, 30);
    game.tick(16, JUMP_PRESS);
    while (game.snapshot.player.vy < -150) {
      game.tick(16, IDLE);
    }

    game.tick(16, JUMP_PRESS);

    expect(game.snapshot.soundEvents.slice(0, game.snapshot.soundEventCount)).toContain('jump');
    expect(game.snapshot.player.vy).toBeLessThan(-700);
  });

  it('does not double-jump before the apex window or more than once', () => {
    const game = new HosanarioGame(COIN_LEVEL);
    step(game, 30);
    game.tick(16, JUMP_PRESS);
    step(game, 2);
    const earlyVelocity = game.snapshot.player.vy;

    game.tick(16, JUMP_PRESS);

    expect(game.snapshot.soundEvents.slice(0, game.snapshot.soundEventCount)).not.toContain('jump');
    expect(game.snapshot.player.vy).toBeGreaterThan(earlyVelocity);

    while (game.snapshot.player.vy < -150) {
      game.tick(16, IDLE);
    }
    game.tick(16, JUMP_PRESS);
    expect(game.snapshot.soundEvents.slice(0, game.snapshot.soundEventCount)).toContain('jump');

    while (game.snapshot.player.vy < -150) {
      game.tick(16, IDLE);
    }
    const secondApexVelocity = game.snapshot.player.vy;
    game.tick(16, JUMP_PRESS);
    expect(game.snapshot.soundEvents.slice(0, game.snapshot.soundEventCount)).not.toContain('jump');
    expect(game.snapshot.player.vy).toBeGreaterThan(secondApexVelocity);
  });

  it('lands on a vertical moving platform when falling onto it', () => {
    const game = new HosanarioGame([
      '..........',
      '..........',
      'P.V.......',
      '##........',
    ].join('\n'));
    const player = game.snapshot.player;
    const platform = game.snapshot.movingPlatforms[0];
    player.x = platform.x + 40;
    player.y = platform.y - 200;
    player.vy = 0;
    let landed = false;
    for (let i = 0; i < 120 && !landed; i++) {
      game.tick(16, IDLE);
      landed = game.snapshot.player.isGrounded;
    }
    expect(landed).toBe(true);
    // Standing on the platform: the player's feet track its surface.
    step(game, 20);
    const bottom = game.snapshot.player.y + game.snapshot.player.height;
    expect(Math.abs(bottom - game.snapshot.movingPlatforms[0].y)).toBeLessThan(3);
  });

  it('is carried sideways by a horizontal moving platform', () => {
    const game = new HosanarioGame([
      '..........',
      '..........',
      'P.M.......',
      '##........',
    ].join('\n'));
    const player = game.snapshot.player;
    const platform = game.snapshot.movingPlatforms[0];
    // Stand the player on the platform directly.
    player.x = platform.x + 40;
    player.y = platform.y - player.height;
    player.vy = 0;
    const offset = player.x - platform.x;
    step(game, 30);
    expect(game.snapshot.player.isGrounded).toBe(true);
    // Carried with the platform: the relative offset holds while it moves.
    expect(Math.abs(game.snapshot.player.x - game.snapshot.movingPlatforms[0].x - offset)).toBeLessThan(2);
  });
});
