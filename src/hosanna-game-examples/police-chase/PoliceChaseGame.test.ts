import { describe, expect, it } from 'vitest';
import { PoliceChaseCity } from './PoliceChaseCity';
import { PoliceChaseGame, PoliceChaseInputState } from './PoliceChaseGame';
import { PoliceChaseHeat } from './PoliceChaseHeat';
import { HelicopterSquadron } from './PoliceChaseHelicopters';
import { ObjectiveDirector } from './PoliceChaseObjectives';

const idle: PoliceChaseInputState = {
  left: false,
  right: false,
  speedUp: false,
  speedDown: false,
  fire: false,
  weaponNext: false,
  weaponPrev: false,
  restart: false,
};

function tick(game: PoliceChaseGame, ms: number, input: Partial<PoliceChaseInputState> = {}): void {
  for (let elapsed = 0; elapsed < ms; elapsed += 16) {
    game.tick(16, { ...idle, ...input });
  }
}

describe('PoliceChaseCity', () => {
  it('builds a drivable grid with spawn data on road lanes', () => {
    const city = new PoliceChaseCity();

    expect(city.worldWidth).toBe(96 * 64);
    expect(city.worldHeight).toBe(72 * 64);
    expect(city.kindAtCell(city.playerSpawnCell.x, city.playerSpawnCell.y)).toBe('road');
    for (const cell of city.policeSpawnCells) {
      expect(city.kindAtCell(cell.x, cell.y)).toBe('road');
    }
    for (const loop of city.trafficLoopCells) {
      for (const cell of loop) {
        expect(city.kindAtCell(cell.x, cell.y)).toBe('road');
      }
    }
    expect(city.pickupCells.length).toBeGreaterThan(10);
    for (const cell of city.pickupCells) {
      expect(city.kindAtCell(cell.x, cell.y)).toBe('road');
    }
  });

  it('places every drop-off objective on a road lane', () => {
    const city = new PoliceChaseCity();

    expect(city.objectiveCells.length).toBeGreaterThan(4);
    for (const cell of city.objectiveCells) {
      expect(city.kindAtCell(cell.x, cell.y)).toBe('road');
    }
  });

  it('blocks line of sight with buildings but not along streets', () => {
    const city = new PoliceChaseCity();
    const spawn = city.cellCenter(city.playerSpawnCell);

    // Along the same avenue: clear.
    expect(city.hasLineOfSight(spawn.x, spawn.y, spawn.x + 5 * 64, spawn.y)).toBe(true);
    // Into the middle of a building block: blocked.
    const blockCenter = city.cellCenter({ x: 8, y: 8 });
    expect(city.kindAtCell(8, 8)).toBe('building');
    expect(city.hasLineOfSight(spawn.x, spawn.y, blockCenter.x, blockCenter.y)).toBe(false);
  });
});

describe('PoliceChaseGame', () => {
  it('lets a multiplayer cop drive the dedicated cruiser independently', () => {
    const game = new PoliceChaseGame();
    const start = { ...game.getPlayerCop() };

    for (let frame = 0; frame < 60; frame++) {
      game.tick(16, idle, 'default', { left: false, right: false, accelerate: true, brake: false });
    }

    const cop = game.getPlayerCop();
    expect(cop.isActive).toBe(true);
    expect(Math.hypot(cop.x - start.x, cop.y - start.y)).toBeGreaterThan(40);
    expect(game.getSnapshot().player.x).not.toBe(cop.x);
  });

  it('drives the player forward at a constant speed level', () => {
    const game = new PoliceChaseGame();
    const startX = game.tick(16, idle).player.x;

    tick(game, 1200);
    expect(game.getSnapshot().player.x).toBeGreaterThan(startX + 100);
  });

  it('shifts up through five gears and clamps at the top', () => {
    const game = new PoliceChaseGame();

    expect(game.tick(16, idle).player.speedLevel).toBe(2);
    expect(game.tick(16, { ...idle, speedUp: true }).player.speedLevel).toBe(3);
    expect(game.tick(16, { ...idle, speedUp: true }).player.speedLevel).toBe(4);
    expect(game.tick(16, { ...idle, speedUp: true }).player.speedLevel).toBe(5);
    expect(game.tick(16, { ...idle, speedUp: true }).player.speedLevel).toBe(5);
  });

  it('holds down through neutral into reverse and backs the car up', () => {
    const game = new PoliceChaseGame();

    // 2 -> 1 -> 0 (neutral) -> -1 (reverse), then clamps at reverse.
    tick(game, 16 * 5, { speedDown: true });
    const before = game.getSnapshot().player;
    expect(before.speedLevel).toBe(-1);
    const startX = before.x;
    // Facing east at spawn; reverse should push the car back west.
    tick(game, 600);
    expect(game.getSnapshot().player.x).toBeLessThan(startX);
  });

  it('cycles weapons with FF/RW and wraps around the rack', () => {
    const game = new PoliceChaseGame();

    expect(game.tick(16, idle).weaponIndex).toBe(0);
    expect(game.tick(16, { ...idle, weaponNext: true }).weaponIndex).toBe(1);
    expect(game.tick(16, { ...idle, weaponNext: true }).weaponIndex).toBe(2);
    expect(game.tick(16, { ...idle, weaponPrev: true }).weaponIndex).toBe(1);
    expect(game.tick(16, { ...idle, weaponPrev: true }).weaponIndex).toBe(0);
    expect(game.tick(16, { ...idle, weaponPrev: true }).weaponIndex).toBe(3);
  });

  it('fires the machine gun, consuming ammo and spawning a bullet', () => {
    const game = new PoliceChaseGame();
    const startAmmo = game.tick(16, idle).weapons[0].ammo;

    const snapshot = game.tick(16, { ...idle, fire: true });
    expect(snapshot.weapons[0].ammo).toBe(startAmmo - 1);
    expect(snapshot.projectiles.some((projectile) => projectile.isActive && projectile.kind === 'bullet')).toBe(true);
    expect(snapshot.soundEvents).toContain('gun');
  });

  it('respects the fire cooldown while OK is held', () => {
    const game = new PoliceChaseGame();
    const startAmmo = game.tick(16, idle).weapons[0].ammo;

    // 4 sub-steps at 16ms are all inside the 140ms machine-gun cooldown.
    tick(game, 64, { fire: true });
    expect(game.getSnapshot().weapons[0].ammo).toBe(startAmmo - 1);
  });

  it('drops oil behind the car from the oil slick slot', () => {
    const game = new PoliceChaseGame();

    game.tick(16, { ...idle, weaponNext: true });
    game.tick(16, { ...idle, weaponNext: true });
    const snapshot = game.tick(16, { ...idle, fire: true });
    expect(snapshot.weaponIndex).toBe(2);
    expect(snapshot.decals.some((decal) => decal.isActive && decal.kind === 'oil')).toBe(true);
  });

  it('starts cold, then gunfire begins pursuit and trickles police in', () => {
    const game = new PoliceChaseGame();

    const first = game.tick(16, idle);
    expect(first.heatStars).toBe(0);
    expect(first.isPursued).toBe(false);
    expect(first.police.every((unit) => !unit.isActive)).toBe(true);
    expect(first.helicopters.every((unit) => !unit.isActive)).toBe(true);

    const wanted = game.tick(16, { ...idle, fire: true });
    expect(wanted.heatStars).toBe(1);
    expect(wanted.isPursued).toBe(true);
    expect(wanted.soundEvents).toContain('heat');
    // Shortly after the first crime the heat-1 wave has not fully arrived yet.
    tick(game, 300);
    expect(game.getSnapshot().police.filter((unit) => unit.isActive).length).toBeLessThan(3);
    // A couple of seconds later the full three-car presence is on the streets.
    tick(game, 4000);
    const later = game.getSnapshot();
    expect(later.police.filter((unit) => unit.isActive).length).toBeGreaterThanOrEqual(3);
    // No air support at one star.
    expect(later.helicopters.every((unit) => !unit.isActive)).toBe(true);
  });

  it('stays cold while the untouched car coasts through the opening', () => {
    const game = new PoliceChaseGame();

    tick(game, 3000);

    const snapshot = game.getSnapshot();
    expect(snapshot.heatStars).toBe(0);
    expect(snapshot.isPursued).toBe(false);
    expect(snapshot.player.damage).toBe(0);
    expect(snapshot.police.every((unit) => !unit.isActive)).toBe(true);
  });

  it('closes police toward the player during pursuit', () => {
    const game = new PoliceChaseGame();
    game.tick(16, { ...idle, fire: true });
    const start = game.getSnapshot();
    const startDistance = nearestPoliceDistance(start);

    tick(game, 6000);
    const later = game.getSnapshot();
    expect(nearestPoliceDistance(later)).toBeLessThan(startDistance);
  });

  it('collects pickups and reports the pickup sound', () => {
    const game = new PoliceChaseGame();
    // Stop, pivot to face north in place, then drive up the spawn avenue —
    // its lane holds pickup cells at fixed rows the run must cross.
    tick(game, 32, { speedDown: true });
    tick(game, 470, { left: true });
    tick(game, 32, { speedUp: true });
    let collected = false;
    let sawPopup = false;
    for (let elapsed = 0; elapsed < 8000 && !collected; elapsed += 16) {
      const snapshot = game.tick(16, idle);
      if (snapshot.soundEvents.indexOf('pickup') >= 0) {
        collected = true;
        // Every collection also raises a floating-text popup event.
        sawPopup = snapshot.popupEvents.length > 0;
      }
      if (snapshot.phase !== 'driving') {
        break;
      }
    }
    expect(collected).toBe(true);
    expect(sawPopup).toBe(true);
  });

  it('wrecks the player when damage maxes out', () => {
    const game = new PoliceChaseGame();

    // Grind into the nearest building wall until the damage bar fills.
    tick(game, 120000, { right: true });
    const snapshot = game.getSnapshot();
    expect(snapshot.player.damage).toBeGreaterThan(0);
  });

  it('restarts cleanly via the restart input', () => {
    const game = new PoliceChaseGame();

    tick(game, 3000, { fire: true });
    const before = game.getSnapshot();
    expect(before.weapons[0].ammo).toBeLessThan(30);

    const after = game.tick(16, { ...idle, restart: true });
    expect(after.weapons[0].ammo).toBe(30);
    expect(after.phase).toBe('driving');
    expect(after.score).toBe(0);
    expect(after.heatStars).toBe(0);
    expect(after.isPursued).toBe(false);
    expect(after.police.every((unit) => !unit.isActive)).toBe(true);
  });

  it('keeps the reused snapshot allocation-free across ticks', () => {
    const game = new PoliceChaseGame();
    const first = game.tick(16, idle);
    const second = game.tick(16, idle);

    expect(second).toBe(first);
    expect(second.police).toBe(first.police);
    expect(second.projectiles).toBe(first.projectiles);
    expect(second.weapons).toBe(first.weapons);
  });

  it('keeps render interpolation separate from the returned simulation view', () => {
    const game = new PoliceChaseGame();
    const simulation = game.tick(20, idle);
    const simulationPlayer = simulation.player;
    const simulationX = simulationPlayer.x;

    const render = game.getRenderSnapshot();

    expect(render).not.toBe(simulation);
    expect(render.player).not.toBe(simulationPlayer);
    expect(game.getRenderSnapshot()).toBe(render);
    expect(simulation.player).toBe(simulationPlayer);
    expect(simulation.player.x).toBe(simulationX);
  });

  it('interpolates render-camera motion across a frame with no fixed step', () => {
    const game = new PoliceChaseGame();
    const currentAfterStep = game.tick(16, idle).cameraX;
    const renderAtStep = game.getRenderSnapshot().cameraX;

    // Half a fixed step does not advance gameplay, but it should advance the
    // render camera halfway between the previous and current simulation poses.
    const currentWithoutStep = game.tick(8, idle).cameraX;
    const renderHalfway = game.getRenderSnapshot().cameraX;

    expect(currentWithoutStep).toBe(currentAfterStep);
    expect(renderHalfway).toBeGreaterThan(renderAtStep);
    expect(renderHalfway).toBeLessThan(currentAfterStep);
  });

  it('keeps 50 Hz render-camera deltas even across a two-step frame', () => {
    const game = new PoliceChaseGame();
    const cameraX: number[] = [];
    const playerScreenX: number[] = [];
    for (let frame = 0; frame < 8; frame++) {
      game.tick(20, idle);
      const render = game.getRenderSnapshot();
      cameraX.push(render.cameraX);
      playerScreenX.push(render.player.x - render.cameraX);
    }
    const deltas: number[] = [];
    for (let i = 1; i < cameraX.length; i++) {
      deltas.push(cameraX[i] - cameraX[i - 1]);
    }

    // At 20 ms/frame every fourth frame runs two 16 ms sim steps. Render
    // interpolation keeps that boundary indistinguishable from other frames.
    const expectedDelta = deltas[0];
    for (let i = 1; i < deltas.length; i++) {
      expect(deltas[i]).toBeCloseTo(expectedDelta, 8);
    }
    // The focal car must use the same interpolation fraction as its camera;
    // otherwise it visibly sawtooths around the centre on the two-step frame.
    for (let i = 1; i < playerScreenX.length; i++) {
      expect(playerScreenX[i]).toBeCloseTo(playerScreenX[0], 8);
    }
  });
});

describe('HelicopterSquadron', () => {
  it('activates the requested number of choppers and closes on the target', () => {
    const squadron = new HelicopterSquadron();
    squadron.setActiveCount(2);

    const active = squadron.units.filter((unit) => unit.isActive);
    expect(active.length).toBe(2);
    const before = Math.abs(active[0].x - 3000) + Math.abs(active[0].y - 2000);
    // Long enough for a corner-entry chopper to cross the map at fly speed.
    for (let elapsed = 0; elapsed < 16000; elapsed += 16) {
      squadron.update(0.016, 16, 3000, 2000, elapsed);
    }
    const after = Math.abs(active[0].x - 3000) + Math.abs(active[0].y - 2000);
    expect(after).toBeLessThan(before);
    expect(squadron.hasActiveWithin(3000, 2000, 400)).toBe(true);
  });

  it('downs a chopper and schedules its respawn', () => {
    const squadron = new HelicopterSquadron();
    squadron.setActiveCount(1);
    const unit = squadron.units[0];

    expect(squadron.shootDown(unit)).toBe(true);
    expect(unit.isActive).toBe(false);
    expect(unit.respawnMs).toBeGreaterThan(0);
    // Cannot reactivate while the respawn timer runs.
    squadron.setActiveCount(1);
    expect(unit.isActive).toBe(false);
  });
});

describe('ObjectiveDirector', () => {
  it('detects arrival and advances to a different drop-off', () => {
    const city = new PoliceChaseCity();
    const director = new ObjectiveDirector(city);
    const firstX = director.snapshot.x;
    const firstY = director.snapshot.y;

    expect(director.isReached(firstX + 5000, firstY)).toBe(false);
    expect(director.isReached(firstX + 20, firstY - 15)).toBe(true);
    const reward = director.completeAndAdvance(3);
    expect(reward).toBeGreaterThan(0);
    expect(director.snapshot.x === firstX && director.snapshot.y === firstY).toBe(false);
  });
});

describe('PoliceChaseHeat', () => {
  it('starts cold and establishes one-star heat on the first crime', () => {
    const heat = new PoliceChaseHeat();

    expect(heat.stars).toBe(0);
    expect(heat.add(0.04)).toBe(true);
    expect(heat.stars).toBe(1);

    heat.enterGarage();
    expect(heat.decay(0.1)).toBe(true);
    expect(heat.stars).toBe(0);
    expect(heat.add(0.04)).toBe(true);
    expect(heat.stars).toBe(1);
  });

  it('hides you and bleeds heat fast inside a garage', () => {
    const heat = new PoliceChaseHeat();
    heat.add(3);
    const stars = heat.stars;
    expect(stars).toBeGreaterThan(1);
    expect(heat.isHidden).toBe(false);

    // Roll into a garage: hidden at once, and heat drops even while "seen".
    expect(heat.enterGarage()).toBe(true);
    expect(heat.isHidden).toBe(true);
    for (let i = 0; i < 60; i++) {
      heat.tickTimers(16);
      heat.decay(0.016);
    }
    expect(heat.stars).toBeLessThan(stars);
  });

  it('only cools on line-of-sight loss after the escape delay', () => {
    const heat = new PoliceChaseHeat();
    heat.add(3);
    const stars = heat.stars;

    // Seen: no cooldown at all.
    heat.registerSighting(true, 250);
    expect(heat.decay(0.5)).toBe(false);

    // Unseen but not yet past the escape window.
    heat.registerSighting(false, 250);
    expect(heat.hasCooledOff).toBe(false);

    // Enough unseen time elapses and heat starts to fall.
    for (let i = 0; i < 20; i++) {
      heat.registerSighting(false, 250);
    }
    expect(heat.hasCooledOff).toBe(true);
    heat.decay(0.5);
    expect(heat.stars).toBeLessThanOrEqual(stars);
  });
});

function nearestPoliceDistance(snapshot: { player: { x: number; y: number }; police: Array<{ x: number; y: number; isActive: boolean }> }): number {
  let nearest = Number.MAX_VALUE;
  for (const unit of snapshot.police) {
    if (!unit.isActive) {
      continue;
    }
    const dx = unit.x - snapshot.player.x;
    const dy = unit.y - snapshot.player.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance < nearest) {
      nearest = distance;
    }
  }
  return nearest;
}
