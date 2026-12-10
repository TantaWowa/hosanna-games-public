import { describe, expect, it, vi } from 'vitest';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import { GameUiNode } from '@hs-src/hosanna-game/ui';
import { SoundRigController } from './SoundRigController';
import type { GameExampleContext } from '../types';

function input(button: string): GameInput {
  return new GameInput({ buttonCode: 0, button: button as never, press: true });
}

function context(): GameExampleContext {
  return {
    screenWidth: 1280,
    screenHeight: 720,
    targetProfile: 'roku',
    assetBundles: [],
    audioManager: {
      playMusic: vi.fn(() => true),
      pauseMusic: vi.fn(() => true),
      stopMusic: vi.fn(),
      playSfx: vi.fn(() => true),
      stopSfx: vi.fn(),
      getSfxMaxStreams: vi.fn(() => 8),
      getPlaybackSnapshot: vi.fn(() => ({ activeSfx: 3, maxSfx: 40, lastPlayedSfx: 'audio.sfx1' })),
    } as unknown as GameExampleContext['audioManager'],
    settings: { musicVolume: 0.7, sfxVolume: 1, fps: 60 },
    navigateToGame: vi.fn(),
    navigateToMenu: vi.fn(),
    updateSetting: () => undefined,
  navigateToSettings: vi.fn(),
  };
}

function screen() {
  return {
    Clear: vi.fn(),
    DrawObject: vi.fn(() => true),
    DrawScaledObject: vi.fn(() => true),
    DrawRotatedObject: vi.fn(() => true),
    DrawText: vi.fn(() => true),
    DrawRect: vi.fn(() => true),
  };
}

function focusableTexts(controller: SoundRigController): string[] {
  const root = (controller as unknown as { root: GameUiNode }).root;
  return root.getFocusableNodes().map((node) => {
    return (node.props as { text?: string }).text ?? '';
  });
}

function stubCreateObject() {
  const created: Array<{
    DrawText: ReturnType<typeof vi.fn>;
    DrawRect: ReturnType<typeof vi.fn>;
  }> = [];
  vi.stubGlobal('hs_native_roku', vi.fn());
  vi.stubGlobal('CreateObject', vi.fn(() => {
    const drawable = {
      GetWidth: vi.fn(() => 160),
      GetHeight: vi.fn(() => 48),
      Clear: vi.fn(),
      DrawText: vi.fn(() => true),
      DrawRect: vi.fn(() => true),
      DrawObject: vi.fn(() => true),
      DrawScaledObject: vi.fn(() => true),
      DrawRotatedObject: vi.fn(() => true),
      SetDrawTo: vi.fn(),
      Draw: vi.fn(),
      DrawAll: vi.fn(),
      NewSprite: vi.fn(() => ({
        MoveTo: vi.fn(),
        GetX: vi.fn(() => 0),
        GetY: vi.fn(() => 0),
        SetZ: vi.fn(),
        GetZ: vi.fn(() => 0),
        SetDrawableFlag: vi.fn(),
        GetDrawableFlag: vi.fn(() => true),
        SetMemberFlags: vi.fn(),
        GetMemberFlags: vi.fn(() => 0),
        SetCollidableFlags: vi.fn(),
        GetCollidableFlags: vi.fn(() => 0),
        SetRegion: vi.fn(),
        GetRegion: vi.fn(),
        OffsetRegion: vi.fn(),
        SetData: vi.fn(),
        GetData: vi.fn(),
        CheckCollision: vi.fn(),
        CheckMultipleCollisions: vi.fn(),
        Remove: vi.fn(),
      })),
      NewAnimatedSprite: vi.fn(),
      AnimationTick: vi.fn(),
      ChangeMatchingRegions: vi.fn(),
    };
    created.push(drawable);
    return drawable;
  }));
  return created;
}

describe('SoundRigController stress test', () => {
  it('places shooter stress controls above background and sound effects controls', () => {
    const ctx = context();
    const controller = new SoundRigController(ctx);

    const texts = focusableTexts(controller);

    expect(texts.indexOf('Start / Stop')).toBeLessThan(texts.indexOf('Play'));
    expect(texts.indexOf('Rate')).toBeLessThan(texts.indexOf('SFX 1'));
  });

  it('starts visual label stress on screen load', () => {
    const controller = new SoundRigController(context());
    const snapshot = controller.getStressSnapshot();

    expect(snapshot.activeLabels).toBeGreaterThan(0);
    expect(snapshot.maxStreams).toBe(8);
    expect(snapshot.managerActiveSfx).toBe(3);
    expect(snapshot.managerMaxSfx).toBe(40);
    expect(snapshot.labelBounds.left).toBeGreaterThanOrEqual(690);
    expect(snapshot.labelBounds.bottom).toBeLessThanOrEqual(660);
    expect(snapshot.triggersThisSecond).toBe(0);
  });

  it('renders active TextRig labels before sounds trigger', () => {
    const ctx = context();
    const created = stubCreateObject();
    const controller = new SoundRigController(ctx);

    controller.update(16, [input('play')]);
    controller.render({
      Clear: vi.fn(),
      DrawObject: vi.fn(() => true),
      DrawScaledObject: vi.fn(() => true),
      DrawRotatedObject: vi.fn(() => true),
      DrawText: vi.fn(() => true),
      DrawRect: vi.fn(() => true),
    });

    const drawnText = created.flatMap((item) => item.DrawText.mock.calls.map((call) => String(call[0])));
    expect(drawnText).toContain('+100');
    vi.unstubAllGlobals();
  });

  it('plays repeated sound-rig sounds during active windows and enforces a one second silent window', () => {
    const ctx = context();
    const controller = new SoundRigController(ctx);

    controller.update(16, [input('play')]);
    controller.update(1000, []);

    expect(ctx.audioManager.playSfx).toHaveBeenCalled();
    expect(controller.getStressSnapshot().phase).toBe('active');

    controller.update(3000, []);

    const callsAfterActiveWindow = vi.mocked(ctx.audioManager.playSfx).mock.calls.length;
    expect(controller.getStressSnapshot().phase).toBe('silence');
    expect(ctx.audioManager.stopSfx).toHaveBeenCalledWith('audio.sfx1');
    expect(ctx.audioManager.stopSfx).toHaveBeenCalledWith('audio.sfx5');

    controller.update(500, []);

    expect(vi.mocked(ctx.audioManager.playSfx).mock.calls.length).toBe(callsAfterActiveWindow);

    controller.update(500, []);

    expect(controller.getStressSnapshot().phase).toBe('active');
  });

  it('uses sound-rig bundled sfx for stress playback', () => {
    const ctx = context();
    const controller = new SoundRigController(ctx);

    controller.update(16, [input('play')]);
    controller.update(400, []);

    expect(ctx.audioManager.playSfx).toHaveBeenCalledWith('audio.sfx1', expect.any(Number), expect.any(Number));
  });

  it('keeps visual label stress active even when audio resources fail', () => {
    const ctx = context();
    vi.mocked(ctx.audioManager.playSfx).mockReturnValue(false);
    const controller = new SoundRigController(ctx);

    controller.update(16, [input('play')]);
    controller.update(400, []);

    expect(controller.getStressSnapshot().activeLabels).toBeGreaterThan(0);
    expect(ctx.audioManager.playSfx).toHaveBeenCalled();
    expect(controller.getStressSnapshot().triggersThisSecond).toBeGreaterThan(0);
  });

  it('keeps visual label load constant while high-rate audio increases sound triggers', () => {
    const ctx = context();
    const controller = new SoundRigController(ctx);
    const initialLabels = controller.getStressSnapshot().activeLabels;

    controller.update(16, [input('fastForward')]);
    controller.update(16, [input('fastForward')]);
    controller.update(16, [input('play')]);
    controller.update(1000, []);

    expect(controller.getStressSnapshot().rate).toBe('high');
    expect(ctx.audioManager.playSfx).toHaveBeenCalledTimes(12);
    expect(controller.getStressSnapshot().activeLabels).toBe(initialLabels);
  });

  it('shows actual Roku SFX stream capacity in stress telemetry', () => {
    const ctx = context();
    const created = stubCreateObject();
    const target = screen();
    const controller = new SoundRigController(ctx);

    controller.drawHud(target);

    const text = created.flatMap((item) => item.DrawText.mock.calls.map((call) => String(call[0]))).join('\n');
    expect(text).toContain('playing 3/40');
    expect(text).toContain('streams 8');
    expect(ctx.audioManager.getSfxMaxStreams).toHaveBeenCalledWith('audio.sfx1');
    vi.unstubAllGlobals();
  });

  it('does not cover the moving tile layer with the hud panel', () => {
    const created = stubCreateObject();
    const controller = new SoundRigController(context());
    const target = screen();

    controller.render(target);

    const rects = [
      ...target.DrawRect.mock.calls,
      ...created.flatMap((item) => item.DrawRect.mock.calls),
    ];
    expect(rects).not.toContainEqual([672, 70, 556, 588, 0xff020617]);
    vi.unstubAllGlobals();
  });

  it('draws a visible focus treatment for the focused control', () => {
    const created = stubCreateObject();
    const controller = new SoundRigController(context());
    const target = screen();

    controller.render(target);

    const rects = created.flatMap((item) => item.DrawRect.mock.calls);
    expect(rects).toContainEqual([0, 0, 190, 4, 0xfacc15ff]);
    vi.unstubAllGlobals();
  });

  it('keeps active stress labels in the right-side visual lane', () => {
    const ctx = context();
    const controller = new SoundRigController(ctx);

    controller.update(16, [input('play')]);
    controller.update(400, []);

    const snapshot = controller.getStressSnapshot();

    expect(snapshot.activeLabels).toBeGreaterThan(0);
    expect(snapshot.labelBounds.left).toBeGreaterThanOrEqual(690);
    expect(snapshot.labelBounds.bottom).toBeLessThanOrEqual(660);
  });

  it('cycles stress rate with fast-forward and rewind', () => {
    const ctx = context();
    const controller = new SoundRigController(ctx);

    expect(controller.getStressSnapshot().rate).toBe('low');

    controller.update(16, [input('fastForward')]);
    expect(controller.getStressSnapshot().rate).toBe('medium');

    controller.update(16, [input('fastForward')]);
    expect(controller.getStressSnapshot().rate).toBe('high');

    controller.update(16, [input('rewind')]);
    expect(controller.getStressSnapshot().rate).toBe('medium');
  });
});
