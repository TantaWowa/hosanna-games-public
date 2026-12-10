import { describe, expect, it } from 'vitest';
import { getVerticalShooterEnemyVariant } from './VerticalShooterDefs';
import { VERTICAL_SHOOTER_WAVE_ENEMY_CAPACITY } from './VerticalShooterWaveDirector';
import {
  VERTICAL_SHOOTER_WAVE_LIBRARY,
  WAVE_EDGE_BOTTOM_LEFT,
  WAVE_EDGE_BOTTOM_RIGHT,
  WAVE_EDGE_LEFT,
  WAVE_EDGE_RIGHT,
  WAVE_EDGE_TOP,
  WAVE_FORMATION_COLUMN,
  WAVE_FORMATION_DIAMOND,
  WAVE_FORMATION_ECHELON,
  WAVE_FORMATION_GRID,
  WAVE_FORMATION_INVERTED_VEE,
  WAVE_FORMATION_RING,
  WAVE_FORMATION_ROW,
  WAVE_FORMATION_SCATTER,
  WAVE_FORMATION_VEE,
  WAVE_MOVER_ARC,
  WAVE_MOVER_DASH_PAUSE,
  WAVE_MOVER_DIVE,
  WAVE_MOVER_HOLD,
  WAVE_MOVER_LINEAR,
  type VerticalShooterWaveDef,
  type VerticalShooterWaveScheduleEntry,
} from './VerticalShooterWaveDefs';
import { VERTICAL_SHOOTER_WAVE_MOVERS } from './VerticalShooterWaveMovers';
import {
  VerticalShooterGameLogic,
  type VerticalShooterEvent,
  type VerticalShooterProjectileState,
  type VerticalShooterSnapshot,
  type VerticalShooterTickInput,
} from './VerticalShooterGameLogic';

const WORLD_WIDTH = 1280;
const VIEW_WORLD_HEIGHT = 720;
const SCROLL_START_CAMERA_Y = 1000;
const IDLE_SHIP_X = -5000;
const IDLE_SHIP_Y = 5000;

function input(cameraY: number, shipX = IDLE_SHIP_X, shipY = IDLE_SHIP_Y, fire = false): VerticalShooterTickInput {
  return {
    ships: [{ x: shipX, y: shipY, fire }],
    cameraY,
    cullMinY: -100000,
    cullMaxY: 100000,
  };
}

function eventsOf(snapshot: VerticalShooterSnapshot, kind: VerticalShooterEvent['kind']): VerticalShooterEvent[] {
  const found: VerticalShooterEvent[] = [];
  for (let i = 0; i < snapshot.eventCount; i++) {
    if (snapshot.events[i].kind === kind) found.push({ ...snapshot.events[i] });
  }
  return found;
}

function makeWaveDef(id: number, overrides: Partial<VerticalShooterWaveDef> = {}): VerticalShooterWaveDef {
  return {
    id,
    moverId: WAVE_MOVER_LINEAR,
    formationId: WAVE_FORMATION_COLUMN,
    variant: 0,
    leadVariant: -1,
    count: 1,
    spawnEdge: WAVE_EDGE_TOP,
    spawnStaggerMs: 0,
    speed: 100,
    headingDeg: 90,
    amplitude: 0,
    frequencyHz: 0,
    holdMs: 0,
    spacingPx: 100,
    lateralPx: 100,
    anchorFractionX: 0.5,
    gridColumns: 0,
    mirrorSplit: false,
    seed: 0,
    clearBonus: 0,
    ...overrides,
  };
}

function addTestWaveDef(def: VerticalShooterWaveDef): () => void {
  VERTICAL_SHOOTER_WAVE_LIBRARY.push(def);
  return function removeTestWaveDef(): void {
    for (let i = VERTICAL_SHOOTER_WAVE_LIBRARY.length - 1; i >= 0; i--) {
      if (VERTICAL_SHOOTER_WAVE_LIBRARY[i] === def) {
        VERTICAL_SHOOTER_WAVE_LIBRARY.splice(i, 1);
        return;
      }
    }
  };
}

function register(logic: VerticalShooterGameLogic, schedule: readonly VerticalShooterWaveScheduleEntry[]): void {
  logic.registerWaveSchedule(schedule, WORLD_WIDTH, VIEW_WORLD_HEIGHT, SCROLL_START_CAMERA_Y);
}

function tickWith(logic: VerticalShooterGameLogic, cameraY: number, deltaMs = 16, shipX = IDLE_SHIP_X, shipY = IDLE_SHIP_Y): VerticalShooterSnapshot {
  return logic.tick(deltaMs, input(cameraY, shipX, shipY));
}

function activeWaveEnemyCount(snapshot: VerticalShooterSnapshot): number {
  let count = 0;
  for (let i = 0; i < snapshot.waveEnemies.length; i++) {
    if (snapshot.waveEnemies[i].active) count++;
  }
  return count;
}

function activeWaveEnemyIndex(snapshot: VerticalShooterSnapshot, ordinal: number): number {
  let found = 0;
  for (let i = 0; i < snapshot.waveEnemies.length; i++) {
    if (!snapshot.waveEnemies[i].active) continue;
    if (found === ordinal) return i;
    found++;
  }
  return -1;
}

function placeProjectileOnWaveEnemy(logic: VerticalShooterGameLogic, enemyIndex: number): void {
  const snapshot = logic.getSnapshot();
  const enemy = snapshot.waveEnemies[enemyIndex];
  const projectile = snapshot.projectiles[0] as VerticalShooterProjectileState;
  projectile.active = true;
  projectile.x = enemy.worldX;
  projectile.y = enemy.worldY;
  projectile.vx = 0;
  projectile.vy = 0;
  projectile.ageMs = 0;
  projectile.ownerShipIndex = 0;
}

describe('VerticalShooter wave attack system', () => {
  it('triggers a wave once the camera crosses its trigger line', () => {
    const def = makeWaveDef(1001, { count: 3 });
    const remove = addTestWaveDef(def);
    try {
      const logic = new VerticalShooterGameLogic();
      register(logic, [{ triggerFraction: 0.1, waveId: def.id }]);
      let snapshot = tickWith(logic, 901, 0);
      expect(activeWaveEnemyCount(snapshot)).toBe(0);
      snapshot = tickWith(logic, 900, 0);
      expect(activeWaveEnemyCount(snapshot)).toBe(3);
      snapshot = tickWith(logic, 900, 0);
      expect(activeWaveEnemyCount(snapshot)).toBe(3);
    } finally {
      remove();
    }
  });

  it('staggers member spawns by spawnStaggerMs', () => {
    const def = makeWaveDef(1002, { count: 5, spawnStaggerMs: 200 });
    const remove = addTestWaveDef(def);
    try {
      const logic = new VerticalShooterGameLogic();
      register(logic, [{ triggerFraction: 0.1, waveId: def.id }]);
      tickWith(logic, 900, 0);
      tickWith(logic, 900, 199);
      tickWith(logic, 900, 1);
      tickWith(logic, 900, 200);
      const snapshot = tickWith(logic, 900, 50);
      expect(activeWaveEnemyCount(snapshot)).toBe(3);
    } finally {
      remove();
    }
  });

  it('moves a linear heading-90 wave straight down', () => {
    const def = makeWaveDef(1003, { speed: 300, headingDeg: 90 });
    const remove = addTestWaveDef(def);
    try {
      const logic = new VerticalShooterGameLogic();
      register(logic, [{ triggerFraction: 0.1, waveId: def.id }]);
      let snapshot = tickWith(logic, 900, 0);
      const index = activeWaveEnemyIndex(snapshot, 0);
      const x0 = snapshot.waveEnemies[index].worldX;
      const y0 = snapshot.waveEnemies[index].worldY;
      snapshot = tickWith(logic, 900, 1000);
      expect(snapshot.waveEnemies[index].worldX).toBeCloseTo(x0, 1);
      expect(snapshot.waveEnemies[index].worldY).toBeCloseTo(y0 + 300, 0);
    } finally {
      remove();
    }
  });

  it('spawns VEE slots symmetrically with the center member leading', () => {
    const def = makeWaveDef(1004, { count: 5, formationId: WAVE_FORMATION_VEE, spacingPx: 120, lateralPx: 170 });
    const remove = addTestWaveDef(def);
    try {
      const logic = new VerticalShooterGameLogic();
      register(logic, [{ triggerFraction: 0.1, waveId: def.id }]);
      const snapshot = tickWith(logic, 900, 0);
      const enemies = snapshot.waveEnemies;
      expect(enemies[0].worldX + enemies[4].worldX).toBeCloseTo(WORLD_WIDTH, 1);
      expect(enemies[1].worldX + enemies[3].worldX).toBeCloseTo(WORLD_WIDTH, 1);
      expect(enemies[2].worldX).toBeCloseTo(WORLD_WIDTH / 2, 1);
      expect(enemies[2].worldY).toBeGreaterThan(enemies[1].worldY);
      expect(enemies[2].worldY).toBeGreaterThan(enemies[3].worldY);
    } finally {
      remove();
    }
  });

  it('destroys a wave enemy with a projectile and drops coins', () => {
    const def = makeWaveDef(1005, { clearBonus: 0 });
    const remove = addTestWaveDef(def);
    try {
      const logic = new VerticalShooterGameLogic();
      register(logic, [{ triggerFraction: 0.1, waveId: def.id }]);
      let snapshot = tickWith(logic, 900, 0);
      const enemyIndex = activeWaveEnemyIndex(snapshot, 0);
      const pointValue = getVerticalShooterEnemyVariant(def.variant).pointValue;
      placeProjectileOnWaveEnemy(logic, enemyIndex);
      snapshot = tickWith(logic, 900, 0);
      expect(snapshot.waveEnemies[enemyIndex].active).toBe(false);
      expect(snapshot.score).toBe(pointValue);
      expect(eventsOf(snapshot, 'waveEnemyDestroyed').length).toBe(1);
      let coinActive = false;
      for (let i = 0; i < snapshot.coins.length; i++) {
        if (snapshot.coins[i].active) coinActive = true;
      }
      expect(coinActive).toBe(true);
    } finally {
      remove();
    }
  });

  it('awards clear bonuses only when no wave members escape', () => {
    const def = makeWaveDef(1006, { count: 2, clearBonus: 777 });
    const remove = addTestWaveDef(def);
    try {
      const logic = new VerticalShooterGameLogic();
      register(logic, [{ triggerFraction: 0.1, waveId: def.id }]);
      let snapshot = tickWith(logic, 900, 0);
      placeProjectileOnWaveEnemy(logic, activeWaveEnemyIndex(snapshot, 0));
      snapshot = tickWith(logic, 900, 0);
      placeProjectileOnWaveEnemy(logic, activeWaveEnemyIndex(snapshot, 0));
      snapshot = tickWith(logic, 900, 0);
      const cleared = eventsOf(snapshot, 'waveCleared');
      expect(cleared.length).toBe(1);
      expect(cleared[0].points).toBe(def.clearBonus);
      expect(snapshot.score).toBe(getVerticalShooterEnemyVariant(def.variant).pointValue * 2 + def.clearBonus);

      const logicWithEscape = new VerticalShooterGameLogic();
      register(logicWithEscape, [{ triggerFraction: 0.1, waveId: def.id }]);
      snapshot = tickWith(logicWithEscape, 900, 0);
      const escapedIndex = activeWaveEnemyIndex(snapshot, 0);
      const escaped = snapshot.waveEnemies[escapedIndex];
      escaped.originY = 900 + VIEW_WORLD_HEIGHT + 400;
      escaped.worldY = escaped.originY;
      tickWith(logicWithEscape, 900, 0);
      snapshot = logicWithEscape.getSnapshot();
      placeProjectileOnWaveEnemy(logicWithEscape, activeWaveEnemyIndex(snapshot, 0));
      snapshot = tickWith(logicWithEscape, 900, 0);
      expect(eventsOf(snapshot, 'waveCleared').length).toBe(0);
      expect(snapshot.score).toBe(getVerticalShooterEnemyVariant(def.variant).pointValue);
    } finally {
      remove();
    }
  });

  it('frees wave capacity after culling so later waves can spawn', () => {
    const first = makeWaveDef(1007, { count: 12 });
    const second = makeWaveDef(1008, { count: 1, anchorFractionX: 0.25 });
    const removeFirst = addTestWaveDef(first);
    const removeSecond = addTestWaveDef(second);
    try {
      const logic = new VerticalShooterGameLogic();
      register(logic, [
        { triggerFraction: 0.1, waveId: first.id },
        { triggerFraction: 0.2, waveId: second.id },
      ]);
      let snapshot = tickWith(logic, 900, 0);
      expect(activeWaveEnemyCount(snapshot)).toBe(12);
      snapshot = tickWith(logic, 900, 31000);
      expect(activeWaveEnemyCount(snapshot)).toBe(0);
      snapshot = tickWith(logic, 800, 0);
      expect(activeWaveEnemyCount(snapshot)).toBe(1);
    } finally {
      removeSecond();
      removeFirst();
    }
  });

  it('keeps the wave enemy snapshot array stable across long runs', () => {
    const first = makeWaveDef(1009, { count: 4 });
    const second = makeWaveDef(1010, { count: 4, anchorFractionX: 0.35 });
    const removeFirst = addTestWaveDef(first);
    const removeSecond = addTestWaveDef(second);
    try {
      const logic = new VerticalShooterGameLogic();
      register(logic, [
        { triggerFraction: 0.1, waveId: first.id },
        { triggerFraction: 0.2, waveId: second.id },
      ]);
      const initial = logic.getSnapshot();
      const waveEnemies = initial.waveEnemies;
      const length = waveEnemies.length;
      for (let i = 0; i < 600; i++) {
        const snapshot = tickWith(logic, 1000 - i, 16);
        expect(snapshot.waveEnemies).toBe(waveEnemies);
        expect(snapshot.waveEnemies.length).toBe(length);
        expect(activeWaveEnemyCount(snapshot)).toBeLessThanOrEqual(VERTICAL_SHOOTER_WAVE_ENEMY_CAPACITY);
      }
    } finally {
      removeSecond();
      removeFirst();
    }
  });

  it('reset replays scheduled waves from the start', () => {
    const def = makeWaveDef(1011, { count: 3 });
    const remove = addTestWaveDef(def);
    try {
      const logic = new VerticalShooterGameLogic();
      register(logic, [{ triggerFraction: 0.1, waveId: def.id }]);
      let snapshot = tickWith(logic, 900, 0);
      placeProjectileOnWaveEnemy(logic, activeWaveEnemyIndex(snapshot, 0));
      tickWith(logic, 900, 0);
      logic.reset();
      snapshot = tickWith(logic, 900, 0);
      expect(activeWaveEnemyCount(snapshot)).toBe(3);
    } finally {
      remove();
    }
  });

  it('replays scatter waves deterministically for identical tick sequences', () => {
    const def = makeWaveDef(1012, { count: 4, formationId: WAVE_FORMATION_SCATTER, seed: 0x12345 });
    const remove = addTestWaveDef(def);
    try {
      const a = new VerticalShooterGameLogic();
      const b = new VerticalShooterGameLogic();
      const schedule = [{ triggerFraction: 0.1, waveId: def.id }];
      register(a, schedule);
      register(b, schedule);
      for (let i = 0; i < 20; i++) {
        tickWith(a, 900, 16);
        tickWith(b, 900, 16);
      }
      const snapshotA = a.getSnapshot();
      const snapshotB = b.getSnapshot();
      for (let i = 0; i < def.count; i++) {
        expect(snapshotA.waveEnemies[i].worldX).toBeCloseTo(snapshotB.waveEnemies[i].worldX, 6);
      }
    } finally {
      remove();
    }
  });

  it('keeps the shipped wave library sane', () => {
    const seen: Record<number, boolean> = {};
    expect(VERTICAL_SHOOTER_WAVE_LIBRARY.length).toBe(20);
    for (let i = 0; i < VERTICAL_SHOOTER_WAVE_LIBRARY.length; i++) {
      const def = VERTICAL_SHOOTER_WAVE_LIBRARY[i];
      expect(def.id).toBeGreaterThanOrEqual(1);
      expect(def.id).toBeLessThanOrEqual(20);
      expect(seen[def.id]).toBeUndefined();
      seen[def.id] = true;
      expect(def.count).toBeLessThanOrEqual(12);
      expect(def.moverId).toBeLessThan(VERTICAL_SHOOTER_WAVE_MOVERS.length);
      expect(def.formationId).toBeGreaterThanOrEqual(WAVE_FORMATION_COLUMN);
      expect(def.formationId).toBeLessThanOrEqual(WAVE_FORMATION_SCATTER);
      expect(def.spawnEdge).toBeGreaterThanOrEqual(WAVE_EDGE_TOP);
      expect(def.spawnEdge).toBeLessThanOrEqual(WAVE_EDGE_BOTTOM_RIGHT);
      expect(def.speed).toBeGreaterThan(0);
    }
    expect(seen[1]).toBe(true);
    expect(seen[20]).toBe(true);
    expect(WAVE_EDGE_LEFT).toBe(1);
    expect(WAVE_EDGE_RIGHT).toBe(2);
    expect(WAVE_EDGE_BOTTOM_LEFT).toBe(3);
    expect(WAVE_MOVER_ARC).toBe(2);
    expect(WAVE_MOVER_DIVE).toBe(4);
    expect(WAVE_MOVER_HOLD).toBe(5);
    expect(WAVE_MOVER_DASH_PAUSE).toBe(6);
    expect(WAVE_FORMATION_ROW).toBe(1);
    expect(WAVE_FORMATION_INVERTED_VEE).toBe(3);
    expect(WAVE_FORMATION_ECHELON).toBe(4);
    expect(WAVE_FORMATION_GRID).toBe(5);
    expect(WAVE_FORMATION_DIAMOND).toBe(6);
    expect(WAVE_FORMATION_RING).toBe(7);
  });

  it('lets homing missiles target and destroy wave enemies', () => {
    const def = makeWaveDef(1013, { count: 1, speed: 100 });
    const remove = addTestWaveDef(def);
    try {
      const logic = new VerticalShooterGameLogic();
      register(logic, [{ triggerFraction: 0.1, waveId: def.id }]);
      let fired = false;
      let killed = false;
      for (let elapsed = 0; elapsed < 3000 && !killed; elapsed += 16) {
        const snapshot = tickWith(logic, 900, 16, WORLD_WIDTH / 2, 2000);
        if (eventsOf(snapshot, 'missileFired').length > 0) fired = true;
        if (eventsOf(snapshot, 'waveEnemyDestroyed').length > 0) killed = true;
      }
      expect(fired).toBe(true);
      expect(killed).toBe(true);
    } finally {
      remove();
    }
  });
});
