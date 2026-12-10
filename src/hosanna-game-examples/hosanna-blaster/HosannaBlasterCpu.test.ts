import { describe, expect, it } from 'vitest';
import { HosannaBlasterCpu } from './HosannaBlasterCpu';
import { HosannaBlasterGame, HosannaBlasterPlayerSnapshot } from './HosannaBlasterGame';

const IDLE_INPUT = { direction: '' as const, placeBomb: false };

function createGame(rows: string[]): HosannaBlasterGame {
  const source = { id: 'cpu-test', name: 'CPU Test', source: rows.join('\n') };
  return new HosannaBlasterGame(0, [source], false, false);
}

function getCpu1(game: HosannaBlasterGame): HosannaBlasterPlayerSnapshot {
  return game.getRenderSnapshot().players[1];
}

describe('HosannaBlasterCpu', () => {
  it('paths around walls toward the human instead of beelining', () => {
    const game = createGame([
      '#######',
      '#1#.#P#',
      '#.....#',
      '#2#.#3#',
      '#######',
    ]);
    const cpu = new HosannaBlasterCpu();
    const command = cpu.tick(game, getCpu1(game), 16);
    // Direct line to the human is walled off - the only route starts by stepping down.
    expect(command.direction).toBe('down');
    expect(command.placeBomb).toBe(false);
  });

  it('steps out of a blast lane immediately, even with a long fuse remaining', () => {
    const game = createGame([
      '#######',
      '#P.1..#',
      '#.#.#.#',
      '#2...3#',
      '#######',
    ]);
    // Human drops a bomb at (1,1); cpu1 at (3,1) is inside its blast lane (radius 2).
    game.tick(16, { direction: '', placeBomb: true });
    expect(game.isCellThreatened(3, 1)).toBe(true);
    expect(game.isCellDangerous(3, 1)).toBe(false); // fuse is still long - the old AI would have stayed put

    const cpu = new HosannaBlasterCpu();
    const command = cpu.tick(game, getCpu1(game), 16);
    expect(command.direction).toBe('right');
    expect(command.placeBomb).toBe(false);
  });

  it('refuses to drop a bomb it cannot escape', () => {
    const game = createGame([
      '#######',
      '#P#1*.#',
      '#.#####',
      '#2...3#',
      '#######',
    ]);
    // cpu1 is boxed into a one-cell pocket next to a block: bombing here is suicide.
    const cpu = new HosannaBlasterCpu();
    const command = cpu.tick(game, getCpu1(game), 16);
    expect(command.placeBomb).toBe(false);
  });

  it('bombs the human when aligned in range and retreats out of the blast', () => {
    const game = createGame([
      '#######',
      '#1.P..#',
      '#.#.#.#',
      '#2...3#',
      '#######',
    ]);
    const cpu = new HosannaBlasterCpu();
    const command = cpu.tick(game, getCpu1(game), 16);
    expect(command.placeBomb).toBe(true);
    expect(command.direction).not.toBe('');
    // The retreat step must lead somewhere legal.
    const cpu1 = getCpu1(game);
    const offsets: Record<string, { x: number; y: number }> = {
      left: { x: -1, y: 0 },
      right: { x: 1, y: 0 },
      up: { x: 0, y: -1 },
      down: { x: 0, y: 1 },
    };
    const offset = offsets[command.direction];
    expect(game.canPlayerEnter(cpu1.cellX + offset.x, cpu1.cellY + offset.y)).toBe(true);
  });

  it('bombs blocks when adjacent and an escape route exists', () => {
    const game = createGame([
      '#######',
      '#1*..P#',
      '#.#.#.#',
      '#2...3#',
      '#######',
    ]);
    const cpu = new HosannaBlasterCpu();
    const command = cpu.tick(game, getCpu1(game), 16);
    expect(command.placeBomb).toBe(true);
  });

  it('does not blow itself up during open play', () => {
    const game = new HosannaBlasterGame(0, undefined, true, false);
    // Simulate 5 seconds of the real level with an idle human player.
    for (let i = 0; i < 312; i++) {
      game.tick(16, IDLE_INPUT);
    }
    const snapshot = game.getRenderSnapshot();
    const aliveCpus = snapshot.players.filter((player) => !player.isHuman && player.isAlive);
    expect(aliveCpus.length).toBe(3);
  });
});
