import { describe, expect, it } from 'vitest';
import { RampageCityBuildingSnapshot, RampageCityGame, RampageCityInputState, RampageCityWindowSnapshot } from './RampageCityGame';

const idle: RampageCityInputState = {
  direction: '',
  action: false,
};

function tick(game: RampageCityGame, ms: number, input: Partial<RampageCityInputState> = {}): void {
  for (let elapsed = 0; elapsed < ms; elapsed += 16) {
    game.tick(16, { ...idle, ...input });
  }
}

function placeMonsterAtWindow(game: RampageCityGame, building: RampageCityBuildingSnapshot, window: RampageCityWindowSnapshot): void {
  const mutable = game as unknown as {
    player: {
      x: number;
      y: number;
      facing: 1 | -1;
      isClimbing: boolean;
      isGrounded: boolean;
      vx: number;
      vy: number;
    };
    climbingBuildingId: string;
  };
  const isLeftSide = window.x < building.x + building.width / 2;
  mutable.player.x = isLeftSide ? building.x - 68 : building.x + building.width - 2;
  mutable.player.y = window.y - 28;
  mutable.player.facing = isLeftSide ? 1 : -1;
  mutable.player.isClimbing = true;
  mutable.player.isGrounded = false;
  mutable.player.vx = 0;
  mutable.player.vy = 0;
  mutable.climbingBuildingId = building.id;
}

function placeMonsterNextToGroundEnemy(game: RampageCityGame, enemyId: string): void {
  const snapshot = game.getSnapshot();
  const enemy = snapshot.groundEnemies.find((candidate) => candidate.id === enemyId);
  if (!enemy) {
    throw new Error(`Could not find ground enemy ${enemyId}`);
  }
  const mutable = game as unknown as {
    player: {
      x: number;
      y: number;
      facing: 1 | -1;
      isClimbing: boolean;
      isGrounded: boolean;
      health: number;
      vx: number;
      vy: number;
    };
    isGameOverValue: boolean;
  };
  mutable.player.x = enemy.x - snapshot.player.width + 8;
  mutable.player.y = snapshot.player.y;
  mutable.player.facing = 1;
  mutable.player.isClimbing = false;
  mutable.player.isGrounded = true;
  mutable.player.health = 100;
  mutable.player.vx = 0;
  mutable.player.vy = 0;
  mutable.isGameOverValue = false;
}

function placeMonsterInAirForGroundPound(game: RampageCityGame, x: number, y: number): void {
  const mutable = game as unknown as {
    player: {
      x: number;
      y: number;
      facing: 1 | -1;
      isClimbing: boolean;
      isGrounded: boolean;
      isGroundPounding: boolean;
      vx: number;
      vy: number;
    };
  };
  mutable.player.x = x;
  mutable.player.y = y;
  mutable.player.facing = 1;
  mutable.player.isClimbing = false;
  mutable.player.isGrounded = false;
  mutable.player.isGroundPounding = false;
  mutable.player.vx = 70;
  mutable.player.vy = -120;
}

function addGroundEnemyNear(game: RampageCityGame, x: number, kind: 'soldier' | 'tank' = 'soldier'): string {
  const mutable = game as unknown as {
    groundEnemies: Array<{
      id: string;
      kind: 'soldier' | 'tank';
      x: number;
      y: number;
      width: number;
      height: number;
      facing: 1 | -1;
      speed: number;
      shootCooldownMs: number;
      stunnedMs: number;
      isStunned: boolean;
      active: boolean;
    }>;
  };
  const width = kind === 'tank' ? 96 : 42;
  const height = kind === 'tank' ? 46 : 56;
  const id = `test-${kind}-${mutable.groundEnemies.length + 1}`;
  mutable.groundEnemies.push({
    id,
    kind,
    x,
    y: 650 - height,
    width,
    height,
    facing: 1,
    speed: kind === 'tank' ? 82 : 132,
    shootCooldownMs: 0,
    stunnedMs: 0,
    isStunned: false,
    active: true,
  });
  return id;
}

function completeCurrentCity(game: RampageCityGame): void {
  const mutable = game as unknown as {
    buildings: Array<{
      collapseMs: number;
      collapseProgress: number;
      isCollapsed: boolean;
    }>;
  };
  for (let i = 0; i < mutable.buildings.length; i++) {
    mutable.buildings[i].collapseMs = 0;
    mutable.buildings[i].collapseProgress = 1;
    mutable.buildings[i].isCollapsed = true;
  }
  tick(game, 32);
}

function startCity(game: RampageCityGame, city: number): void {
  const mutable = game as unknown as {
    cityValue: number;
    startCurrentLevel: (clearSoundEvents: boolean) => void;
  };
  mutable.cityValue = city;
  mutable.startCurrentLevel(true);
}

function getWindowFloor(window: RampageCityWindowSnapshot): number {
  return Number(window.id.split('-').pop());
}

function jumpIntoFirstBuilding(game: RampageCityGame): void {
  tick(game, 1120, { direction: 'right' });
  for (let elapsed = 0; elapsed < 900 && !game.getSnapshot().player.isClimbing; elapsed += 16) {
    game.tick(16, { direction: 'up', action: false });
  }
}

function climbToRoof(game: RampageCityGame): void {
  jumpIntoFirstBuilding(game);
  for (let elapsed = 0; elapsed < 2200 && game.getSnapshot().player.isClimbing; elapsed += 16) {
    game.tick(16, { direction: 'up', action: false });
  }
}

describe('RampageCityGame', () => {
  it('starts city 1 with three narrow buildings', () => {
    const game = new RampageCityGame();

    const snapshot = game.getSnapshot();
    expect(snapshot.city).toBe(1);
    expect(snapshot.buildings).toHaveLength(3);
    expect(snapshot.buildings.every((building) => building.columns <= 3)).toBe(true);
    expect(snapshot.buildings.every((building) => building.width <= 210)).toBe(true);
  });

  it('advances through five city layouts as buildings are destroyed', () => {
    const game = new RampageCityGame();

    completeCurrentCity(game);
    const cityTwo = game.getSnapshot();
    completeCurrentCity(game);
    const cityThree = game.getSnapshot();
    completeCurrentCity(game);
    completeCurrentCity(game);
    const cityFive = game.getSnapshot();
    completeCurrentCity(game);
    const finished = game.getSnapshot();

    expect(cityTwo.city).toBe(2);
    expect(cityTwo.buildings).toHaveLength(4);
    expect(cityTwo.isWon).toBe(false);
    expect(cityThree.city).toBe(3);
    expect(cityThree.buildings).toHaveLength(5);
    expect(cityThree.buildings.filter((building) => building.floors >= 10)).toHaveLength(2);
    expect(cityFive.city).toBe(5);
    expect(cityFive.isWon).toBe(false);
    expect(finished.city).toBe(5);
    expect(finished.isWon).toBe(true);
  });

  it('scrolls the city when the monster walks across the skyline', () => {
    const game = new RampageCityGame();
    const start = game.getSnapshot();

    tick(game, 4300, { direction: 'right' });

    const moved = game.getSnapshot();
    expect(start.worldWidth).toBeGreaterThan(start.viewportWidth);
    expect(moved.cameraX).toBeGreaterThan(start.cameraX);
  });

  it('walks past buildings at ground level without climbing', () => {
    const game = new RampageCityGame();

    tick(game, 2500, { direction: 'right' });

    const snapshot = game.getSnapshot();
    expect(snapshot.player.isClimbing).toBe(false);
    expect(snapshot.player.isGrounded).toBe(true);
    expect(snapshot.player.x).toBeGreaterThan(snapshot.buildings[0].x + snapshot.buildings[0].width);
  });

  it('climbs only after jumping into a building side', () => {
    const game = new RampageCityGame();

    const groundY = game.getSnapshot().player.y;
    jumpIntoFirstBuilding(game);

    const climbed = game.getSnapshot();
    expect(climbed.player.isClimbing).toBe(true);
    expect(climbed.player.y).toBeLessThan(groundY);
  });

  it('does not climb when jumping away from a building edge', () => {
    const game = new RampageCityGame();

    climbToRoof(game);
    tick(game, 500, { direction: 'right' });
    const roofEdge = game.getSnapshot();
    tick(game, 900, { direction: 'up' });
    const afterJump = game.getSnapshot();

    expect(roofEdge.player.isGrounded).toBe(true);
    expect(roofEdge.player.facing).toBe(1);
    expect(afterJump.player.isClimbing).toBe(false);
    expect(afterJump.player.facing).toBe(1);
  });

  it('jumps in the direction the monster is facing', () => {
    const game = new RampageCityGame();
    tick(game, 16, { direction: 'left' });
    const groundY = game.getSnapshot().player.y;

    tick(game, 260, { direction: 'up' });
    const jumping = game.getSnapshot();
    tick(game, 900);
    const landed = game.getSnapshot();

    expect(jumping.player.isClimbing).toBe(false);
    expect(jumping.player.facing).toBe(-1);
    expect(jumping.player.x).toBeLessThan(42);
    expect(jumping.player.y).toBeLessThan(groundY);
    expect(landed.player.y).toBe(groundY);
    expect(landed.player.isGrounded).toBe(true);
  });

  it('jumps off a climbed building in the facing direction', () => {
    const game = new RampageCityGame();

    jumpIntoFirstBuilding(game);
    const climbing = game.getSnapshot();
    tick(game, 220, { direction: 'right' });
    const jumpedOff = game.getSnapshot();

    expect(climbing.player.isClimbing).toBe(true);
    expect(climbing.player.facing).toBe(1);
    expect(jumpedOff.player.isClimbing).toBe(false);
    expect(jumpedOff.player.isGrounded).toBe(false);
    expect(jumpedOff.player.x).toBeGreaterThan(climbing.player.x);
    expect(jumpedOff.player.vx).toBeGreaterThan(0);
  });

  it('turns around on a building side before jumping off', () => {
    const game = new RampageCityGame();

    jumpIntoFirstBuilding(game);
    const climbing = game.getSnapshot();
    game.tick(16, { direction: 'left', action: false });
    const turned = game.getSnapshot();
    tick(game, 220, { direction: 'left' });
    const jumpedOff = game.getSnapshot();

    expect(climbing.player.isClimbing).toBe(true);
    expect(turned.player.isClimbing).toBe(true);
    expect(turned.player.facing).toBe(-1);
    expect(jumpedOff.player.isClimbing).toBe(false);
    expect(jumpedOff.player.x).toBeLessThan(turned.player.x);
    expect(jumpedOff.player.vx).toBeLessThan(0);
  });

  it('mounts and walks on building roofs instead of climbing past the top', () => {
    const game = new RampageCityGame();

    climbToRoof(game);
    const onRoof = game.getSnapshot();
    const roof = onRoof.buildings.find((building) => onRoof.player.y + onRoof.player.height === building.y);
    tick(game, 400, { direction: 'right' });
    const walked = game.getSnapshot();

    expect(roof).toBeDefined();
    expect(onRoof.player.isClimbing).toBe(false);
    expect(onRoof.player.isGrounded).toBe(true);
    expect(onRoof.player.y + onRoof.player.height).toBe(roof!.y);
    expect(walked.player.isGrounded).toBe(true);
    expect(walked.player.y).toBe(onRoof.player.y);
    expect(walked.player.x).toBeGreaterThan(onRoof.player.x);
  });

  it('damages only the building section the monster is touching', () => {
    const game = new RampageCityGame();

    const before = game.getSnapshot();
    const building = before.buildings[0];
    const targetWindow = before.windows.find((window) => window.buildingId === building.id && getWindowFloor(window) === 1 && window.x < building.x + building.width / 2);
    expect(targetWindow).toBeDefined();
    const remoteWindowsBrokenBefore = before.windows.filter((window) => window.buildingId !== 'tower-a' && window.isBroken).length;
    placeMonsterAtWindow(game, building, targetWindow!);
    game.tick(16, { direction: '', action: true });
    tick(game, 260);
    placeMonsterAtWindow(game, building, targetWindow!);
    game.tick(16, { direction: '', action: true });

    const snapshot = game.getSnapshot();
    expect(snapshot.buildings[0].damage).toBe(1);
    expect(snapshot.buildings[1].damage).toBe(0);
    expect(snapshot.windows.filter((window) => window.buildingId !== 'tower-a' && window.isBroken)).toHaveLength(remoteWindowsBrokenBefore);
    expect(snapshot.score).toBeGreaterThanOrEqual(50);
    expect(snapshot.soundEvents.length).toBeGreaterThan(0);
  });

  it('requires smashing each side-window row instead of repeating one punch spot', () => {
    const game = new RampageCityGame();
    const start = game.getSnapshot();
    const building = start.buildings[0];
    const leftWindow = start.windows.find((window) => window.buildingId === building.id && getWindowFloor(window) === 1 && window.x < building.x + building.width / 2);
    const rightSameRow = start.windows.find((window) => window.buildingId === building.id && window.y === leftWindow?.y && window.x > building.x + building.width / 2);
    expect(leftWindow).toBeDefined();
    expect(rightSameRow).toBeDefined();

    placeMonsterAtWindow(game, building, leftWindow!);
    game.tick(16, { direction: '', action: true });
    tick(game, 260);
    placeMonsterAtWindow(game, building, leftWindow!);
    game.tick(16, { direction: '', action: true });
    tick(game, 260);
    const afterRepeatedHit = game.getSnapshot();
    placeMonsterAtWindow(game, building, rightSameRow!);
    game.tick(16, { direction: '', action: true });

    const afterOtherSide = game.getSnapshot();
    expect(afterRepeatedHit.buildings[0].damage).toBe(1);
    expect(afterOtherSide.buildings[0].damage).toBe(2);
  });

  it('breaks top windows without counting them toward building damage', () => {
    const game = new RampageCityGame();
    const start = game.getSnapshot();
    const building = start.buildings[0];
    const topWindow = start.windows.find((window) => window.buildingId === building.id && getWindowFloor(window) === 0 && window.x < building.x + building.width / 2);
    expect(topWindow).toBeDefined();

    placeMonsterAtWindow(game, building, topWindow!);
    game.tick(16, { direction: '', action: true });

    const snapshot = game.getSnapshot();
    expect(snapshot.buildings[0].damage).toBe(0);
    expect(snapshot.windows.find((window) => window.id === topWindow!.id)?.isBroken).toBe(true);
  });

  it('breaks bottom windows with a standing punch while walking past them', () => {
    const game = new RampageCityGame();
    const start = game.getSnapshot();
    const building = start.buildings[0];
    const bottomFloor = building.floors - 1;
    const bottomWindow = start.windows.find((window) => window.buildingId === building.id && getWindowFloor(window) === bottomFloor && window.x < building.x + building.width / 2);
    const mutable = game as unknown as {
      player: {
        x: number;
        y: number;
        facing: 1 | -1;
        isClimbing: boolean;
        isGrounded: boolean;
        vx: number;
        vy: number;
      };
    };
    expect(bottomWindow).toBeDefined();
    mutable.player.x = building.x - start.player.width + 2;
    mutable.player.y = start.player.y;
    mutable.player.facing = 1;
    mutable.player.isClimbing = false;
    mutable.player.isGrounded = true;
    mutable.player.vx = 0;
    mutable.player.vy = 0;

    game.tick(16, { direction: '', action: true });

    const snapshot = game.getSnapshot();
    expect(snapshot.player.punchMs).toBeGreaterThan(0);
    expect(snapshot.buildings[0].damage).toBe(0);
    expect(snapshot.windows.find((window) => window.id === bottomWindow!.id)?.isBroken).toBe(true);
  });

  it('does not punch while ducking', () => {
    const game = new RampageCityGame();

    game.tick(16, { direction: 'down', action: true });

    const snapshot = game.getSnapshot();
    expect(snapshot.player.isDucking).toBe(true);
    expect(snapshot.player.punchMs).toBe(0);
    expect(snapshot.soundEvents).not.toContain('punch');
  });

  it('collapses a building after enough punches', () => {
    const game = new RampageCityGame();
    let heardCrumble = false;

    const start = game.getSnapshot();
    const building = start.buildings[0];
    const reachableWindows = start.windows.filter((window) => window.buildingId === building.id && getWindowFloor(window) > 0 && getWindowFloor(window) < building.floors - 1 && (window.x < building.x + building.width / 3 || window.x > building.x + (building.width * 2) / 3));
    for (let i = 0; i < reachableWindows.length && game.getSnapshot().buildings[0].collapseProgress === 0; i++) {
      placeMonsterAtWindow(game, building, reachableWindows[i]);
      const snapshot = game.tick(16, { direction: '', action: true });
      heardCrumble = heardCrumble || snapshot.soundEvents.includes('crumble');
      tick(game, 260);
    }

    const crumbling = game.getSnapshot();
    const middleWindows = crumbling.windows.filter((window) => window.buildingId === 'tower-a' && window.x > crumbling.buildings[0].x + 60 && window.x < crumbling.buildings[0].x + 120);
    expect(crumbling.buildings[0].isCollapsed).toBe(false);
    expect(crumbling.buildings[0].collapseProgress).toBeGreaterThan(0);
    // City 1 collapses at half of the damage-credit windows.
    expect(crumbling.buildings[0].maxDamage).toBe(Math.ceil(reachableWindows.length / 2));
    expect(middleWindows.some((window) => !window.isBroken)).toBe(true);
    expect(crumbling.debris.length).toBeGreaterThan(0);
    tick(game, 950);

    const collapsed = game.getSnapshot();
    expect(collapsed.buildings[0].isCollapsed).toBe(true);
    expect(collapsed.buildings[0].collapseProgress).toBe(1);
    expect(collapsed.windows.some((window) => window.buildingId === building.id && getWindowFloor(window) === 0 && window.isBroken)).toBe(false);
    expect(collapsed.windows.some((window) => window.buildingId === building.id && getWindowFloor(window) === building.floors - 1 && window.isBroken)).toBe(false);
    expect(heardCrumble).toBe(true);
  });

  it('raises the collapse threshold in later cities (50% -> 60% -> 80% of credit windows)', () => {
    const game = new RampageCityGame();
    const expectedRatios: Record<number, number> = { 1: 0.5, 2: 0.5, 3: 0.6, 4: 0.6, 5: 0.8 };
    for (let city = 1; city <= 5; city++) {
      startCity(game, city);
      const snapshot = game.getSnapshot();
      for (const building of snapshot.buildings) {
        const creditWindows = Math.max(1, (building.floors - 2) * Math.min(2, building.columns));
        expect(building.maxDamage).toBe(Math.max(1, Math.ceil(creditWindows * expectedRatios[city])));
        // Punching every credit window must always be able to reach the threshold.
        expect(building.maxDamage).toBeLessThanOrEqual(creditWindows);
      }
    }
  });

  it('soldiers fire shots that can hurt the monster', () => {
    const game = new RampageCityGame();
    const startHealth = game.getSnapshot().player.health;
    addGroundEnemyNear(game, 10, 'soldier');

    game.tick(16, idle);
    tick(game, 300);

    expect(game.getSnapshot().player.health).toBeLessThan(startHealth);
  });

  it('shows helicopters as projectile sources', () => {
    const game = new RampageCityGame();

    const start = game.getSnapshot();
    tick(game, 5700);
    const snapshot = game.getSnapshot();

    expect(start.helicopters).toHaveLength(2);
    expect(snapshot.helicopters[0].x).not.toBe(start.helicopters[0].x);
    expect(snapshot.projectiles.some((projectile) => projectile.id.startsWith('heli-shot-'))).toBe(true);
  });

  it('spawns ground soldiers and tanks from the screen edges', () => {
    const game = new RampageCityGame();

    tick(game, 1920);
    const firstSpawn = game.getSnapshot();
    tick(game, 8500);
    let laterSpawn = game.getSnapshot();
    for (let elapsed = 0; elapsed < 6000 && !laterSpawn.projectiles.some((projectile) => projectile.id.startsWith('ground-shot-')); elapsed += 16) {
      game.tick(16, idle);
      laterSpawn = game.getSnapshot();
    }

    expect(firstSpawn.groundEnemies.some((enemy) => enemy.kind === 'soldier')).toBe(true);
    expect(firstSpawn.groundEnemies[0].x).toBeLessThan(firstSpawn.cameraX + 80);
    expect(laterSpawn.groundEnemies.some((enemy) => enemy.kind === 'tank')).toBe(true);
    expect(laterSpawn.projectiles.some((projectile) => projectile.id.startsWith('ground-shot-'))).toBe(true);
  });

  it('destroys soldiers and tanks when punched at close range', () => {
    const game = new RampageCityGame();

    tick(game, 1920);
    const soldier = game.getSnapshot().groundEnemies.find((enemy) => enemy.kind === 'soldier');
    expect(soldier).toBeDefined();
    placeMonsterNextToGroundEnemy(game, soldier!.id);
    tick(game, 16, { action: true });
    const afterSoldierPunch = game.getSnapshot();

    tick(game, 8500);
    const tank = game.getSnapshot().groundEnemies.find((enemy) => enemy.kind === 'tank');
    expect(tank).toBeDefined();
    placeMonsterNextToGroundEnemy(game, tank!.id);
    tick(game, 16);
    tick(game, 16, { action: true });
    const afterTankPunch = game.getSnapshot();

    expect(afterSoldierPunch.groundEnemies.every((enemy) => enemy.id !== soldier!.id)).toBe(true);
    expect(afterTankPunch.groundEnemies.every((enemy) => enemy.id !== tank!.id)).toBe(true);
    expect(afterTankPunch.score).toBeGreaterThan(afterSoldierPunch.score);
  });

  it('destroys helicopters when punched during a jump', () => {
    const game = new RampageCityGame();
    const start = game.getSnapshot();
    const helicopter = start.helicopters[0];
    const mutable = game as unknown as {
      player: {
        x: number;
        y: number;
        facing: 1 | -1;
        isClimbing: boolean;
        isGrounded: boolean;
        vx: number;
        vy: number;
      };
    };
    mutable.player.x = helicopter.x - 62;
    mutable.player.y = helicopter.y - 4;
    mutable.player.facing = 1;
    mutable.player.isClimbing = false;
    mutable.player.isGrounded = false;
    mutable.player.vx = 0;
    mutable.player.vy = -40;

    game.tick(16, { direction: '', action: true });
    const afterPunch = game.getSnapshot();

    expect(afterPunch.helicopters.some((candidate) => candidate.id === helicopter.id)).toBe(false);
    expect(afterPunch.score).toBeGreaterThan(start.score);
  });

  it('ground pounds from the air to stun nearby ground enemies', () => {
    const game = new RampageCityGame();
    const start = game.getSnapshot();
    const enemyId = addGroundEnemyNear(game, 230);
    placeMonsterInAirForGroundPound(game, 112, start.player.y - 190);

    game.tick(16, { direction: 'down', action: false });
    const started = game.getSnapshot();
    for (let elapsed = 0; elapsed < 420 && !game.getSnapshot().player.isGrounded; elapsed += 16) {
      game.tick(16, idle);
    }
    const landed = game.getSnapshot();
    const stunned = landed.groundEnemies.find((enemy) => enemy.id === enemyId);

    expect(started.player.isGroundPounding).toBe(true);
    expect(started.player.vy).toBeGreaterThan(900);
    expect(landed.player.isGrounded).toBe(true);
    expect(stunned?.isStunned).toBe(true);
    expect(landed.groundEnemies.some((enemy) => enemy.id === enemyId)).toBe(true);
  });

  it('kills a ground enemy when ground pounding directly onto it', () => {
    const game = new RampageCityGame();
    const start = game.getSnapshot();
    const enemyId = addGroundEnemyNear(game, 160);
    placeMonsterInAirForGroundPound(game, 148, start.player.y - 190);

    game.tick(16, { direction: 'down', action: false });
    for (let elapsed = 0; elapsed < 420 && !game.getSnapshot().player.isGrounded; elapsed += 16) {
      game.tick(16, idle);
    }
    const landed = game.getSnapshot();

    expect(landed.player.isGrounded).toBe(true);
    expect(landed.groundEnemies.some((enemy) => enemy.id === enemyId)).toBe(false);
    expect(landed.score).toBeGreaterThan(0);
  });

  it('ground pound impact damages the bottom floor of nearby buildings once', () => {
    const game = new RampageCityGame();
    const start = game.getSnapshot();
    const building = start.buildings[0];
    const bottomFloor = building.floors - 1;
    const bottomWindow = start.windows.find((window) => window.buildingId === building.id && getWindowFloor(window) === bottomFloor);
    expect(bottomWindow).toBeDefined();
    placeMonsterInAirForGroundPound(game, building.x - 55, start.player.y - 180);

    game.tick(16, { direction: 'down', action: false });
    for (let elapsed = 0; elapsed < 420 && !game.getSnapshot().player.isGrounded; elapsed += 16) {
      game.tick(16, idle);
    }
    const landed = game.getSnapshot();

    expect(landed.buildings[0].damage).toBe(1);
    expect(landed.windows.some((window) => window.buildingId === building.id && getWindowFloor(window) === bottomFloor && window.isBroken)).toBe(true);
    expect(landed.windows.some((window) => window.buildingId === building.id && getWindowFloor(window) === 0 && window.isBroken)).toBe(false);
  });

  it('limits ground pound building damage to the bottom two floors without collapsing the whole building', () => {
    const game = new RampageCityGame();
    const start = game.getSnapshot();
    const building = start.buildings[0];
    const mutable = game as unknown as {
      buildings: Array<{
        damage: number;
        maxDamage: number;
      }>;
    };
    mutable.buildings[0].damage = mutable.buildings[0].maxDamage - 1;
    placeMonsterInAirForGroundPound(game, building.x + 24, start.player.y - 180);

    game.tick(16, { direction: 'down', action: false });
    for (let elapsed = 0; elapsed < 420 && !game.getSnapshot().player.isGrounded; elapsed += 16) {
      game.tick(16, idle);
    }
    const landed = game.getSnapshot();
    const brokenFloors = landed.windows
      .filter((window) => window.buildingId === building.id && window.isBroken)
      .map((window) => getWindowFloor(window));

    expect(landed.buildings[0].isCollapsed).toBe(false);
    expect(landed.buildings[0].collapseProgress).toBe(0);
    expect(landed.buildings[0].damage).toBe(landed.buildings[0].maxDamage - 1);
    expect(brokenFloors.length).toBeLessThanOrEqual(2);
    expect(brokenFloors.every((floor) => floor >= building.floors - 2)).toBe(true);
  });

  it('ground pound never breaks the damage-credit side windows, so a pounded building can still collapse', () => {
    const game = new RampageCityGame();
    const start = game.getSnapshot();
    const building = start.buildings[0];
    // Pound repeatedly right next to the building side — before the fix this
    // consumed side windows on floors-2 without crediting damageBuilding,
    // leaving maxDamage unreachable forever.
    for (let pound = 0; pound < 6; pound++) {
      placeMonsterInAirForGroundPound(game, building.x + 24, start.player.y - 180);
      game.tick(16, { direction: 'down', action: false });
      for (let elapsed = 0; elapsed < 420 && !game.getSnapshot().player.isGrounded; elapsed += 16) {
        game.tick(16, idle);
      }
    }
    const pounded = game.getSnapshot();
    const damagingBroken = pounded.windows.filter((window) => {
      if (window.buildingId !== building.id || !window.isBroken) return false;
      const floor = getWindowFloor(window);
      const isSideColumn = window.x < building.x + building.width / 3 || window.x > building.x + (building.width * 2) / 3;
      return floor > 0 && floor < building.floors - 1 && isSideColumn;
    });
    expect(damagingBroken).toHaveLength(0);

    // Punch every damage-credit window — the building must still collapse.
    const reachableWindows = pounded.windows.filter((window) => window.buildingId === building.id && getWindowFloor(window) > 0 && getWindowFloor(window) < building.floors - 1 && (window.x < building.x + building.width / 3 || window.x > building.x + (building.width * 2) / 3));
    for (let i = 0; i < reachableWindows.length && game.getSnapshot().buildings[0].collapseProgress === 0; i++) {
      placeMonsterAtWindow(game, building, reachableWindows[i]);
      game.tick(16, { direction: '', action: true });
      tick(game, 260);
    }
    tick(game, 950);
    expect(game.getSnapshot().buildings[0].isCollapsed).toBe(true);
  });

  it('releases the climb when the building starts collapsing instead of hanging in mid air', () => {
    const game = new RampageCityGame();
    const start = game.getSnapshot();
    const building = start.buildings[0];
    const sideWindow = start.windows.find((window) => window.buildingId === building.id && getWindowFloor(window) === 2 && window.x < building.x + building.width / 3);
    expect(sideWindow).toBeDefined();
    placeMonsterAtWindow(game, building, sideWindow!);
    const mutable = game as unknown as { buildings: Array<{ collapseMs: number; collapseProgress: number }> };
    mutable.buildings[0].collapseMs = 900;
    mutable.buildings[0].collapseProgress = 0.01;

    const startY = game.getSnapshot().player.y;
    tick(game, 160);
    const falling = game.getSnapshot();
    expect(falling.player.isClimbing).toBe(false);
    expect(falling.player.y).toBeGreaterThan(startY);

    tick(game, 1400);
    const landed = game.getSnapshot();
    expect(landed.player.isGrounded).toBe(true);
    expect(landed.player.y + landed.player.height).toBe(650);
  });

  it('cannot stand on a roof once the building starts collapsing', () => {
    const game = new RampageCityGame();
    const start = game.getSnapshot();
    const building = start.buildings[0];
    const mutable = game as unknown as {
      player: { x: number; y: number; isClimbing: boolean; isGrounded: boolean; vx: number; vy: number };
      buildings: Array<{ collapseMs: number; collapseProgress: number }>;
    };
    mutable.player.x = building.x + 40;
    mutable.player.y = building.y - start.player.height;
    mutable.player.isClimbing = false;
    mutable.player.isGrounded = true;
    mutable.player.vx = 0;
    mutable.player.vy = 0;
    mutable.buildings[0].collapseMs = 900;
    mutable.buildings[0].collapseProgress = 0.01;

    // The roof must stop being solid as soon as the collapse starts — not
    // after the 900ms animation finishes.
    tick(game, 200);
    const falling = game.getSnapshot();
    expect(falling.player.y + falling.player.height).toBeGreaterThan(building.y);

    tick(game, 1400);
    const landed = game.getSnapshot();
    expect(landed.player.isGrounded).toBe(true);
    expect(landed.player.y + landed.player.height).toBe(650);
  });

  it('ground pound impact on a roof blows out both top side windows', () => {
    const game = new RampageCityGame();
    const start = game.getSnapshot();
    const building = start.buildings[0];
    const mutable = game as unknown as {
      player: {
        x: number;
        y: number;
        facing: 1 | -1;
        isClimbing: boolean;
        isGrounded: boolean;
        isGroundPounding: boolean;
        vx: number;
        vy: number;
      };
    };
    const topSideWindows = start.windows.filter((window) => window.buildingId === building.id && getWindowFloor(window) === 0 && (window.x < building.x + building.width / 3 || window.x > building.x + (building.width * 2) / 3));
    expect(topSideWindows).toHaveLength(2);
    mutable.player.x = building.x + building.width / 2 - start.player.width / 2;
    mutable.player.y = building.y - start.player.height - 96;
    mutable.player.facing = 1;
    mutable.player.isClimbing = false;
    mutable.player.isGrounded = false;
    mutable.player.isGroundPounding = false;
    mutable.player.vx = 0;
    mutable.player.vy = -80;

    game.tick(16, { direction: 'down', action: false });
    for (let elapsed = 0; elapsed < 420 && !game.getSnapshot().player.isGrounded; elapsed += 16) {
      game.tick(16, idle);
    }
    const landed = game.getSnapshot();

    expect(landed.player.isGrounded).toBe(true);
    expect(landed.player.y + landed.player.height).toBe(building.y);
    expect(landed.buildings[0].damage).toBe(0);
    expect(topSideWindows.every((topWindow) => landed.windows.find((window) => window.id === topWindow.id)?.isBroken)).toBe(true);
  });

  it('keeps window soldier shots in readable fixed lanes', () => {
    const game = new RampageCityGame();

    tick(game, 7040);
    const firstVolley = game.getSnapshot();
    const soldierWindows = firstVolley.windows.filter((window) => window.kind === 'soldier' && !window.isBroken);
    const windowShots = firstVolley.projectiles.filter((projectile) => projectile.id.startsWith('shot-'));

    expect(windowShots.length).toBeGreaterThanOrEqual(1);
    expect(windowShots.every((projectile) => soldierWindows.some((window) => Math.abs(projectile.x - (window.x + window.width / 2)) <= 6))).toBe(true);
    expect(windowShots.every((projectile) => projectile.y === 554 || projectile.y === 610)).toBe(true);
    expect(windowShots.every((projectile) => projectile.width > 10 && projectile.height > 10)).toBe(true);
  });

  it('uses city enemy intensity for firing cooldowns', () => {
    const game = new RampageCityGame();
    const levelOneEnemyId = addGroundEnemyNear(game, 220, 'soldier');
    game.tick(16, idle);
    const levelOneCooldown = (game as unknown as { groundEnemies: Array<{ id: string; shootCooldownMs: number }> }).groundEnemies.find((enemy) => enemy.id === levelOneEnemyId)?.shootCooldownMs;

    startCity(game, 5);
    const levelFiveEnemyId = addGroundEnemyNear(game, 220, 'soldier');
    game.tick(16, idle);
    const levelFiveCooldown = (game as unknown as { groundEnemies: Array<{ id: string; shootCooldownMs: number }> }).groundEnemies.find((enemy) => enemy.id === levelFiveEnemyId)?.shootCooldownMs;

    expect(levelOneCooldown).toBeGreaterThan(5000);
    expect(levelFiveCooldown).toBeLessThan(2200);
  });

  it('uses city spawn pressure for ground enemy cadence', () => {
    const game = new RampageCityGame();

    tick(game, 1800);
    expect(game.getSnapshot().groundEnemies).toHaveLength(0);
    tick(game, 120);
    expect(game.getSnapshot().groundEnemies).toHaveLength(1);

    completeCurrentCity(game);
    tick(game, 920);
    expect(game.getSnapshot().groundEnemies).toHaveLength(1);
  });

  it('spawns ground enemy shots from the soldier or tank muzzle', () => {
    const game = new RampageCityGame();
    const soldierId = addGroundEnemyNear(game, 220, 'soldier');
    const tankId = addGroundEnemyNear(game, 340, 'tank');

    game.tick(16, idle);
    const snapshot = game.getSnapshot();
    const soldier = snapshot.groundEnemies.find((enemy) => enemy.id === soldierId);
    const tank = snapshot.groundEnemies.find((enemy) => enemy.id === tankId);
    const groundShots = snapshot.projectiles.filter((projectile) => projectile.id.startsWith('ground-shot-'));

    expect(soldier).toBeDefined();
    expect(tank).toBeDefined();
    expect(groundShots.some((projectile) => Math.abs(projectile.y - (soldier!.y + 24)) <= 1)).toBe(true);
    expect(groundShots.some((projectile) => Math.abs(projectile.y - (tank!.y + 18)) <= 1)).toBe(true);
  });

  it('lets the monster duck high shots and jump low shots', () => {
    const game = new RampageCityGame();
    const startHealth = game.getSnapshot().player.health;

    tick(game, 3020, { direction: 'down' });
    const afterDuck = game.getSnapshot();
    tick(game, 700);
    tick(game, 260, { direction: 'up' });
    tick(game, 800);

    expect(afterDuck.player.health).toBe(startHealth);
    expect(game.getSnapshot().player.health).toBe(startHealth);
  });
});
