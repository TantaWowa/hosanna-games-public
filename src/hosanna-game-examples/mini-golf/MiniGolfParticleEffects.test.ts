import { describe, expect, it } from 'vitest';
import type { Hs2dParticleLayer } from '@hs-src/hosanna-game/hosanna2d';
import type { CompositorParticleCamera, NativeRigParticleEmitter } from '@hs-src/hosanna-game/particles';
import { MiniGolfGame } from './MiniGolfGame';
import { MiniGolfParticleEffects, classifyMiniGolfSurface } from './MiniGolfParticleEffects';

interface RecordedBurst {
  kind: string;
  burstSize: number;
  x: number;
  y: number;
}

function fakeLayer(bursts: RecordedBurst[], name: string): Hs2dParticleLayer {
  return {
    emitForEmitter(emitter: NativeRigParticleEmitter) {
      bursts.push({ kind: `${name}:${emitter.kind}`, burstSize: emitter.burstSize, x: emitter.x, y: emitter.y });
    },
    update() { /* not exercised */ },
  } as unknown as Hs2dParticleLayer;
}

const CAMERA: CompositorParticleCamera = { x: 0, y: 0, viewportWidth: 1280, viewportHeight: 720, scale: 1 };

function effectsWithRecorder(): { effects: MiniGolfParticleEffects; bursts: RecordedBurst[] } {
  const bursts: RecordedBurst[] = [];
  const effects = new MiniGolfParticleEffects({
    ground: fakeLayer(bursts, 'ground'),
    impact: fakeLayer(bursts, 'impact'),
    celebrate: fakeLayer(bursts, 'celebrate'),
  });
  return { effects, bursts };
}

function snapshotWithEvents(events: string[], isFire = false) {
  const snapshot = new MiniGolfGame(0).getSnapshot();
  snapshot.soundEvents.length = 0;
  for (const event of events) {
    snapshot.soundEvents.push(event as (typeof snapshot.soundEvents)[number]);
  }
  snapshot.ball.isFire = isFire;
  return snapshot;
}

describe('classifyMiniGolfSurface', () => {
  it('groups tiles into grass, sand, water and hard surfaces', () => {
    expect(classifyMiniGolfSurface('fairway')).toBe('grass');
    expect(classifyMiniGolfSurface('rough')).toBe('grass');
    expect(classifyMiniGolfSurface('green')).toBe('grass');
    expect(classifyMiniGolfSurface('tee')).toBe('grass');
    expect(classifyMiniGolfSurface('flower')).toBe('grass');
    expect(classifyMiniGolfSurface('sand')).toBe('sand');
    expect(classifyMiniGolfSurface('honey')).toBe('sand');
    expect(classifyMiniGolfSurface('water')).toBe('water');
    expect(classifyMiniGolfSurface('flumeN')).toBe('water');
    expect(classifyMiniGolfSurface('flumeS')).toBe('water');
    expect(classifyMiniGolfSurface('flumeE')).toBe('water');
    expect(classifyMiniGolfSurface('flumeW')).toBe('water');
    expect(classifyMiniGolfSurface('wall')).toBe('hard');
    expect(classifyMiniGolfSurface('bridge')).toBe('hard');
    expect(classifyMiniGolfSurface('bumper')).toBe('hard');
    expect(classifyMiniGolfSurface('tunnel')).toBe('hard');
    expect(classifyMiniGolfSurface('ice')).toBe('hard');
    expect(classifyMiniGolfSurface('road')).toBe('hard');
  });
});

describe('MiniGolfParticleEffects', () => {
  it('lands on grass with green chips from the ground layer', () => {
    const { effects, bursts } = effectsWithRecorder();
    effects.emitForSoundEvents(snapshotWithEvents(['land']), CAMERA, 'grass');
    expect(bursts).toHaveLength(1);
    expect(bursts[0].kind).toBe('ground:firework');
  });

  it('lands on sand with a sand puff and on hard tiles with stone dust', () => {
    const { effects, bursts } = effectsWithRecorder();
    effects.emitForSoundEvents(snapshotWithEvents(['land']), CAMERA, 'sand');
    effects.emitForSoundEvents(snapshotWithEvents(['land']), CAMERA, 'hard');
    expect(bursts.map((burst) => burst.kind)).toEqual(['ground:explosion', 'impact:explosion']);
  });

  it('splashes with water droplets from the impact layer', () => {
    const { effects, bursts } = effectsWithRecorder();
    effects.emitForSoundEvents(snapshotWithEvents(['splash']), CAMERA, 'water');
    expect(bursts).toHaveLength(1);
    expect(bursts[0].kind).toBe('impact:firework');
  });

  it('celebrates the hole with gold confetti and marks the putt with surface chips', () => {
    const { effects, bursts } = effectsWithRecorder();
    effects.emitForSoundEvents(snapshotWithEvents(['putt', 'hole']), CAMERA, 'grass');
    expect(bursts.map((burst) => burst.kind)).toEqual(['ground:firework', 'celebrate:firework']);
  });

  it('torches enemies with embers only when the fire ball is active', () => {
    const { effects, bursts } = effectsWithRecorder();
    effects.emitForSoundEvents(snapshotWithEvents(['enemy'], true), CAMERA, 'grass');
    effects.emitForSoundEvents(snapshotWithEvents(['enemy'], false), CAMERA, 'grass');
    expect(bursts.map((burst) => burst.kind)).toEqual(['celebrate:fire', 'impact:explosion']);
  });

  it('emits themed bursts for M6 juice events', () => {
    const { effects, bursts } = effectsWithRecorder();
    const cases = [
      { event: 'teleport', kind: 'celebrate:firework', count: 12 },
      { event: 'car', kind: 'impact:explosion', count: 14 },
      { event: 'cannon', kind: 'celebrate:fire', count: 16 },
      { event: 'perfect', kind: 'celebrate:firework', count: 10 },
    ];
    for (let i = 0; i < cases.length; i++) {
      const testCase = cases[i];
      effects.emitForSoundEvents(snapshotWithEvents([testCase.event]), CAMERA, 'grass');
    }
    expect(bursts.map((burst) => burst.kind)).toEqual(cases.map((testCase) => testCase.kind));
    expect(bursts.map((burst) => burst.burstSize)).toEqual(cases.map((testCase) => testCase.count));
  });
});
