import { describe, expect, it } from 'vitest';
import { HosannaBlasterDirection, HosannaBlasterGame, HosannaBlasterInputState } from './HosannaBlasterGame';

const idle: HosannaBlasterInputState = {
  direction: '',
  placeBomb: false,
};

const CHAIN_LEVEL = [
  '#########',
  '#PB....1#',
  '#.#.#.#.#',
  '#.......#',
  '#.#.#.#.#',
  '#2.....3#',
  '#########',
].join('\n');

function tick(game: HosannaBlasterGame, ms: number, input: Partial<HosannaBlasterInputState> = {}): void {
  for (let elapsed = 0; elapsed < ms; elapsed += 16) {
    game.tick(16, { ...idle, ...input });
  }
}

function move(game: HosannaBlasterGame, direction: HosannaBlasterDirection): void {
  tick(game, 170, { direction });
}

describe('HosannaBlasterGame', () => {
  it('blocks movement into walls', () => {
    const game = new HosannaBlasterGame(0, undefined, false, false);

    move(game, 'up');

    const player = game.getSnapshot().players[0];
    expect(player.cellX).toBe(1);
    expect(player.cellY).toBe(1);
  });

  it('places bombs and turns them into blasts', () => {
    const game = new HosannaBlasterGame(0, undefined, false, false);

    game.tick(16, { ...idle, placeBomb: true });
    expect(game.getSnapshot().bombs).toHaveLength(1);

    tick(game, 2400);

    const snapshot = game.getSnapshot();
    expect(snapshot.bombs).toHaveLength(0);
    expect(snapshot.explosions.length).toBeGreaterThan(0);
    expect(snapshot.isGameOver).toBe(true);
  });

  it('destroys blocks in a blast path', () => {
    const game = new HosannaBlasterGame(0, undefined, false, false);

    move(game, 'right');
    game.tick(16, { ...idle, placeBomb: true });
    move(game, 'left');
    tick(game, 2400);

    const snapshot = game.getSnapshot();
    expect(snapshot.tiles.find((tile) => tile.cellX === 3 && tile.cellY === 1)?.kind).toBe('floor');
    expect(snapshot.score).toBeGreaterThanOrEqual(25);
  });

  it('chains bombs touched by an explosion', () => {
    const game = new HosannaBlasterGame(0, [{ id: 'chain', name: 'Chain', source: CHAIN_LEVEL }], false, false);

    move(game, 'right');
    tick(game, 16);
    game.tick(16, { ...idle, placeBomb: true });
    tick(game, 280);
    move(game, 'right');
    game.tick(16, { ...idle, placeBomb: true });
    tick(game, 2400);

    const snapshot = game.getSnapshot();
    expect(snapshot.bombs).toHaveLength(0);
    expect(snapshot.explosions.some((explosion) => explosion.cellX === 2 && explosion.cellY === 1)).toBe(true);
  });

  it('resets after game over', () => {
    const game = new HosannaBlasterGame(0, undefined, false, false);

    game.tick(16, { ...idle, placeBomb: true });
    tick(game, 2400);
    expect(game.getSnapshot().isGameOver).toBe(true);

    game.reset();

    const snapshot = game.getSnapshot();
    expect(snapshot.isGameOver).toBe(false);
    expect(snapshot.players[0].isAlive).toBe(true);
    expect(snapshot.bombs).toHaveLength(0);
  });
});
